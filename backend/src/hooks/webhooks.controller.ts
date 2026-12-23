import { Body, Controller, HttpCode, Post, Query, UnauthorizedException } from '@nestjs/common';
import { sameSecret } from '../common/secrets.js';
import { config } from '../config/config.js';
import { ShipmentsService } from '../conversations/shipments.service.js';
import { TmsService } from '../tms/tms.service.js';

interface NdrHint { awb?: unknown; ndr?: { awb?: unknown }; data?: { awb?: unknown } }

/**
 * The TMS calls this when a delivery fails. The payload is unsigned, so it is
 * only a hint: we take the tracking number and read the real record ourselves.
 */
@Controller('api/webhooks/tms')
export class WebhooksController {
  constructor(private readonly tms: TmsService, private readonly shipments: ShipmentsService) {}

  @Post()
  @HttpCode(200)
  async receive(@Query('token') token: unknown, @Body() body: NdrHint | undefined) {
    if (!sameSecret(token, config.webhookToken)) throw new UnauthorizedException('Bad webhook token');
    const awb = body?.awb || body?.ndr?.awb || body?.data?.awb;
    if (typeof awb !== 'string') return { ignored: true };
    const tenant = await this.tms.registerTenant(config.tmsApiKey);
    const ndr = await (await this.tms.clientFor(tenant, { deadlineMs: 20_000 })).getNdr(awb);
    if (ndr) await this.shipments.save(tenant, ndr);
    return { ok: Boolean(ndr) };
  }
}
