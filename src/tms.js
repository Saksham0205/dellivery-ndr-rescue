// Client for the Dellivery TMS: rate limited, retried, paginated, idempotent.
import { config } from './config.js';
import { hash, log, sleep } from './util.js';
import { blockKey, takeSlot } from './rate-limit.js';

export class TmsError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status; // 0 = we ran out of time without a definite answer
    this.code = code;
  }
  /** True when we cannot know whether the TMS applied the call. */
  get uncertain() {
    return this.status === 0;
  }
}

export class TmsClient {
  constructor(apiKey, { background = false, deadlineMs = config.tmsDeadlineMs, fetchImpl = fetch, baseUrl = config.tmsBaseUrl } = {}) {
    this.apiKey = apiKey;
    this.keyHash = hash(apiKey);
    this.limit = background ? config.tmsBackgroundLimit : config.tmsLimit;
    this.deadlineMs = deadlineMs;
    this.fetch = fetchImpl;
    this.baseUrl = baseUrl;
  }

  async request(method, path, { body, idempotencyKey } = {}) {
    // Karan: "If you don't send the header, we don't dedupe." So refuse to try.
    if (method !== 'GET' && !idempotencyKey) throw new Error(`TMS write without an idempotency key: ${path}`);

    const deadline = Date.now() + this.deadlineMs;
    let last = 'no attempt made';
    for (let attempt = 0; ; attempt++) {
      const wait = await takeSlot(this.keyHash, this.limit);
      if (wait) {
        if (Date.now() + wait > deadline) break;
        await sleep(wait);
        attempt--; // waiting for our own limiter is not a failed attempt
        continue;
      }

      let response;
      let text;
      try {
        response = await this.fetch(this.baseUrl + path, {
          method,
          headers: {
            authorization: `Bearer ${this.apiKey}`,
            'content-type': 'application/json',
            ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(config.tmsTimeoutMs),
        });
        text = await response.text();
      } catch (error) {
        last = error.name; // timeout or dropped connection: the write may have landed
      }

      let retryAfter = 0;
      if (text !== undefined) {
        const json = parseJson(text);
        if (response.ok && json) return json;
        const code = json?.error?.code || `HTTP_${response.status}`;
        const retryable = response.ok || response.status >= 500 || response.status === 429 || response.status === 408;
        if (!retryable) throw new TmsError(response.status, code, json?.error?.message || code);
        last = code;
        if (response.status === 429) {
          retryAfter = 1000 * (Number(response.headers.get('retry-after')) || 5);
          await blockKey(this.keyHash, Date.now() + retryAfter);
        }
      }

      const backoff = retryAfter || Math.random() * Math.min(5000, 300 * 2 ** attempt) + 100;
      log('tms.retry', { method, path: path.split('/').slice(0, 3).join('/'), attempt: attempt + 1, reason: last });
      if (Date.now() + backoff > deadline) break;
      await sleep(backoff);
    }
    throw new TmsError(0, 'TMS_UNAVAILABLE', `TMS gave no definite answer (${last})`);
  }

  async getNdr(awb) {
    const page = await this.request('GET', `/v1/ndr?awb=${encodeURIComponent(awb)}`);
    return page.data[0] || null;
  }
  ndrPage(page) {
    return this.request('GET', `/v1/ndr?status=open&page=${page}&per_page=50`);
  }
  async *openNdrs() {
    for (let page = 1; page; ) {
      const result = await this.ndrPage(page);
      yield* result.data;
      page = result.next_page;
    }
  }
  getShipment(awb) {
    return this.request('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
  }
  getPincode(pincode) {
    return this.request('GET', `/v1/pincodes/${encodeURIComponent(pincode)}`);
  }
  /** action: reattempt | address | payment-mode | rto | opt-out */
  write(awb, action, body, idempotencyKey) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/${action}`, { body, idempotencyKey });
  }
  createSandboxNdr(body) {
    return this.request('POST', '/v1/sandbox/ndr', { body, idempotencyKey: `sandbox-${crypto.randomUUID()}` });
  }
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
