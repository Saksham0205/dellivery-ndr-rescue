import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { SessionGuard, User } from '../auth/session.guard.js';
import { MessageDto } from '../common/message.dto.js';
import { config } from '../config/config.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { DeskService } from '../conversations/desk.service.js';
import { ShipmentsService } from '../conversations/shipments.service.js';
import { TmsService } from '../tms/tms.service.js';
import { DeskActionDto, SandboxNdrDto } from './ops.dto.js';
import { OpsQueries, type ShipmentFilters } from './ops.queries.js';

/** The ops console API. Every route needs a signed-in desk member. */
@Controller('api/ops')
@UseGuards(SessionGuard)
export class OpsController {
  constructor(
    private readonly queries: OpsQueries,
    private readonly conversations: ConversationsService,
    private readonly desk: DeskService,
    private readonly tms: TmsService,
    private readonly shipments: ShipmentsService,
  ) {}

  @Get('metrics')
  metrics(@Query('view') view?: string) {
    return this.queries.metrics(view);
  }

  @Get('shipments')
  list(@Query() filters: Record<string, string>) {
    return this.queries.list(filters as ShipmentFilters);
  }

  @Get('brands')
  brands() {
    return this.queries.brands();
  }

  @Get('shipments/:awb')
  async detail(@Param('awb') awb: string) {
    return this.queries.detail(await this.queries.tenantOf(awb), awb);
  }

  /** The shipment as the TMS sees it right now, including its own timeline. */
  @Get('shipments/:awb/tms')
  async live(@Param('awb') awb: string) {
    const tms = await this.tms.clientFor(await this.queries.tenantOf(awb), { deadlineMs: 20_000 });
    return tms.getShipment(awb);
  }

  @Post('shipments/:awb/start')
  @HttpCode(200)
  async start(@Param('awb') awb: string) {
    const { id } = await this.conversations.start(await this.queries.tenantOf(awb), awb, { source: 'pilot' });
    return { id };
  }

  @Post('conversations/:id/takeover')
  @HttpCode(200)
  async takeOver(@Param('id') id: string, @User() user: string) {
    await this.desk.setMode(id, 'human', user);
    return { ok: true };
  }

  @Post('conversations/:id/release')
  @HttpCode(200)
  async release(@Param('id') id: string, @User() user: string) {
    await this.desk.setMode(id, 'agent', user);
    return { ok: true };
  }

  @Post('conversations/:id/message')
  @HttpCode(200)
  async message(@Param('id') id: string, @Body() { text }: MessageDto, @User() user: string) {
    if (!text) throw new BadRequestException('Write a message first');
    await this.desk.message(id, text, user);
    return { ok: true };
  }

  @Post('conversations/:id/action')
  @HttpCode(200)
  action(@Param('id') id: string, @Body() body: DeskActionDto, @User() user: string) {
    return this.desk.write(id, body.action, body.toBody(), user);
  }

  /** Creates a test failed delivery in the sandbox and opens its chat. */
  @Post('sandbox-ndr')
  @HttpCode(200)
  async sandboxNdr(@Body() body: SandboxNdrDto) {
    if (!config.tmsApiKey) throw new ServiceUnavailableException('Set TMS_API_KEY first');
    const tenant = await this.tms.registerTenant(config.tmsApiKey);
    const tms = await this.tms.clientFor(tenant, { deadlineMs: 25_000 });
    const ndr = await tms.createSandboxNdr({
      reason_code: body.reason_code || 'CUSTOMER_NOT_REACHABLE',
      language: body.language || 'en',
      customer_name: (body.customer_name || 'Test Customer').slice(0, 60),
    });
    await this.shipments.save(tenant, ndr);
    await this.conversations.start(tenant, ndr.awb, { source: 'pilot' });
    return { awb: ndr.awb };
  }
}
