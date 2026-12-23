// Creates a TMS sandbox tenant and writes a ready-to-run .env (never overwrites one).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { config } from '../config/config.js';

if (existsSync('.env')) {
  console.error('.env already exists; not touching it.');
  process.exit(1);
}
const response = await fetch(`${config.tmsBaseUrl}/v1/sandbox/tenants`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'ndr-rescue' }),
});
if (!response.ok) throw new Error(`Sandbox said ${response.status}; run this again.`);
const { api_key: key } = (await response.json()) as { api_key: string };
const secret = (bytes = 24) => randomBytes(bytes).toString('base64url');
const values: Record<string, string> = { TMS_API_KEY: key, APP_SECRET: secret(), CONSOLE_PASSWORD: secret(9), CRON_SECRET: secret(), WEBHOOK_TOKEN: secret() };
const text = readFileSync('.env.example', 'utf8').replace(/^([A-Z_]+)=([^\n#]*)(#.*)?$/gm, (_line, name: string, value: string) => `${name}=${values[name] ?? value.trim()}`);
writeFileSync('.env', text);
console.log('Wrote .env. Sign in to the console as "ops" with the CONSOLE_PASSWORD from that file.');
