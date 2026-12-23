// Fills the console with realistic activity: plays sample conversations against
// real NDRs in OUR sandbox tenant, through the same code path as live customers.
//   npm run demo -- 20     (each conversation costs about 5 TMS calls; the limit is 30/min)
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { config } from '../config/config.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { DatabaseService } from '../database/database.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import { TmsService } from '../tms/tms.service.js';
import { readSamples } from './samples.js';

const count = Number(process.argv[2]) || 20;
config.runJobs = false; // we call the jobs ourselves, once
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const conversations = app.get(ConversationsService, { strict: false });
const db = app.get(DatabaseService);
const tenant = await app.get(TmsService, { strict: false }).registerTenant(config.tmsApiKey);
await app.get(JobsService, { strict: false }).tick();
let played = 0;
for (const sample of readSamples()) {
  if (played >= count) break;
  const [row] = await db.query(
    `select n.awb from ndrs n where n.tenant=$1 and n.reason_code=$2 and not exists (select 1 from conversations c where c.tenant=n.tenant and c.awb=n.awb)
     order by (n.data->'customer'->>'preferred_language') is not distinct from $3 desc, n.awb limit 1`, [tenant, sample.reason_code, sample.language]);
  if (!row) continue;
  const { id } = await conversations.start(tenant, row.awb, { source: 'pilot' });
  for (const turn of sample.customer_turns) await conversations.receive(id, turn);
  console.log(`${++played}/${count} ${row.awb} ${sample.language} ${sample.gold.action}`);
}
await app.close();
