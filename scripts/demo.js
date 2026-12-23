// Fills the console with realistic activity: plays sample conversations against
// real NDRs in OUR sandbox tenant, through the same code path as live customers.
//   npm run demo -- 20     (each conversation costs about 5 TMS calls; the limit is 30/min)
import { readFileSync } from 'node:fs';
import { config } from '../src/config.js';
import { receiveMessage, registerTenant, startConversation } from '../src/conversations.js';
import { query } from '../src/db.js';
import { tick } from '../src/jobs.js';

const count = Number(process.argv[2]) || 20;
const samples = readFileSync(new URL('../data/sample_conversations.jsonl', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const tenant = await registerTenant(config.tmsApiKey);
await tick();
let played = 0;
for (const sample of samples) {
  if (played >= count) break;
  const [row] = await query(
    `select n.awb from ndrs n where n.tenant=$1 and n.reason_code=$2 and not exists (select 1 from conversations c where c.tenant=n.tenant and c.awb=n.awb)
     order by (n.data->'customer'->>'preferred_language') is not distinct from $3 desc, n.awb limit 1`, [tenant, sample.reason_code, sample.language]);
  if (!row) continue;
  const { conv } = await startConversation(tenant, row.awb, { source: 'pilot' });
  for (const turn of sample.customer_turns) await receiveMessage(conv.id, turn);
  console.log(`${++played}/${count} ${row.awb} ${sample.language} ${sample.gold.action}`);
}
process.exit(0);
