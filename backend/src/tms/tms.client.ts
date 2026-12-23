// Client for the Dellivery TMS: rate limited, retried, paginated, idempotent.
import crypto from 'node:crypto';
import type { Ndr, Shipment, WriteAction, WriteBody } from '../agent/types.js';
import { log } from '../common/log.js';
import { hash } from '../common/secrets.js';
import { sleep } from '../common/time.js';
import { config } from '../config/config.js';
import type { RateLimitService } from './rate-limit.service.js';

export class TmsError extends Error {
  /** status 0 = we ran out of time without a definite answer */
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
  /** True when we cannot know whether the TMS applied the call. */
  get uncertain() {
    return this.status === 0;
  }
}

export interface TmsOptions {
  /** Background work gets a smaller share of the rate limit than customers. */
  background?: boolean;
  deadlineMs?: number;
}
interface NdrPage { data: Ndr[]; next_page: number | null; total?: number }
export const NDRS_PER_PAGE = 50; // the most the TMS returns

export class TmsClient {
  private readonly keyHash: string;
  private readonly limit: number;
  private readonly deadlineMs: number;

  constructor(private readonly apiKey: string, private readonly limiter: RateLimitService, { background = false, deadlineMs = config.tmsDeadlineMs }: TmsOptions = {}) {
    this.keyHash = hash(apiKey);
    this.limit = background ? config.tmsBackgroundLimit : config.tmsLimit;
    this.deadlineMs = deadlineMs;
  }

  async getNdr(awb: string) {
    const page = await this.request<NdrPage>('GET', `/v1/ndr?awb=${encodeURIComponent(awb)}`);
    return page.data[0] ?? null;
  }
  ndrPage(page: number) {
    return this.request<NdrPage>('GET', `/v1/ndr?status=open&page=${page}&per_page=${NDRS_PER_PAGE}`);
  }
  getShipment(awb: string) {
    return this.request<Shipment>('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
  }
  getPincode(pincode: string) {
    return this.request<{ valid: boolean; serviceable: boolean }>('GET', `/v1/pincodes/${encodeURIComponent(pincode)}`);
  }
  write(awb: string, action: WriteAction, body: WriteBody, idempotencyKey: string) {
    return this.request<Shipment>('POST', `/v1/shipments/${encodeURIComponent(awb)}/${action}`, body, idempotencyKey);
  }
  createSandboxNdr(body: WriteBody) {
    return this.request<Ndr>('POST', '/v1/sandbox/ndr', body, `sandbox-${crypto.randomUUID()}`);
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: WriteBody, idempotencyKey?: string): Promise<T> {
    // Without the header the TMS does not remove duplicates, so refuse to try.
    if (method === 'POST' && !idempotencyKey) throw new Error(`TMS write without an idempotency key: ${path}`);

    const deadline = Date.now() + this.deadlineMs;
    let last = 'no attempt made';
    for (let attempt = 0; ; ) {
      const wait = await this.limiter.takeSlot(this.keyHash, this.limit);
      if (wait) {
        if (Date.now() + wait > deadline) break;
        await sleep(wait); // waiting for our own limiter is not a failed attempt
        continue;
      }

      let retryAfter = 0;
      try {
        const response = await fetch(config.tmsBaseUrl + path, {
          method,
          headers: {
            authorization: `Bearer ${this.apiKey}`,
            'content-type': 'application/json',
            ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
          },
          body: body && JSON.stringify(body),
          signal: AbortSignal.timeout(config.tmsTimeoutMs),
        });
        const json = parseJson(await response.text());
        if (response.ok && json) return json as T;

        const code: string = json?.error?.code || `HTTP_${response.status}`;
        const retryable = response.ok || response.status >= 500 || response.status === 429 || response.status === 408;
        if (!retryable) throw new TmsError(response.status, code, json?.error?.message || code);
        last = code;
        if (response.status === 429) {
          retryAfter = 1000 * (Number(response.headers.get('retry-after')) || 5);
          await this.limiter.block(this.keyHash, Date.now() + retryAfter);
        }
      } catch (error) {
        if (error instanceof TmsError) throw error;
        last = error instanceof Error ? error.name : 'NETWORK'; // timeout or dropped connection: the write may have landed
      }

      const backoff = retryAfter || Math.random() * Math.min(5000, 300 * 2 ** attempt) + 100;
      attempt++;
      log('tms.retry', { method, path: path.split('/').slice(0, 3).join('/').split('?')[0], attempt, reason: last });
      if (Date.now() + backoff > deadline) break;
      await sleep(backoff);
    }
    throw new TmsError(0, 'TMS_UNAVAILABLE', `TMS gave no definite answer (${last})`);
  }
}

function parseJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
