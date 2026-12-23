// Every setting, read once from the environment. See .env.example for what each one does.
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const env = process.env;
const flag = (name: string, fallback = false) => (env[name] ? /^(1|true|yes|on)$/i.test(env[name].trim()) : fallback);
const num = (name: string, fallback: number) => (env[name]?.trim() ? Number(env[name]) : fallback);
const text = (name: string, fallback = '') => env[name]?.trim() || fallback;

export const config = {
  port: num('PORT', 4000),
  databaseUrl: text('DATABASE_URL'),
  databasePool: num('DATABASE_POOL', 5),
  databaseSslVerify: flag('DATABASE_SSL_VERIFY', true),
  localDbPath: text('LOCAL_DB_PATH', join(tmpdir(), 'dellivery-ndr-nest')),
  appSecret: text('APP_SECRET'),

  tmsBaseUrl: text('TMS_BASE_URL', 'https://d2fx6o52qv8n2b.cloudfront.net'),
  tmsApiKey: text('TMS_API_KEY'),
  tmsLimit: num('TMS_RATE_LIMIT', 28), // real limit is 30/min; keep two spare for clock drift
  tmsBackgroundLimit: num('TMS_BACKGROUND_LIMIT', 18), // sync may not starve customer writes
  tmsTimeoutMs: num('TMS_TIMEOUT_MS', 8000),
  tmsDeadlineMs: num('TMS_DEADLINE_MS', 80_000),

  evalHooks: flag('EVAL_HOOKS'),
  consoleUser: text('CONSOLE_USER', 'ops'),
  consolePassword: text('CONSOLE_PASSWORD'),
  cronSecret: text('CRON_SECRET'),
  webhookToken: text('WEBHOOK_TOKEN'),

  retentionDays: num('RETENTION_DAYS', 90), // after this long without activity, personal data is deleted; 0 = never

  autoOutreach: flag('AUTO_OUTREACH'),
  outreachPerTick: num('OUTREACH_PER_TICK', 14), // one TMS call each, inside the background limit
  outreachMaxAgeHours: num('OUTREACH_MAX_AGE_HOURS', 12), // covers failures overnight; the desk is already on older ones
  outreachStartHour: num('OUTREACH_START_HOUR', 9),
  outreachEndHour: num('OUTREACH_END_HOUR', 21),
  reminderMinutes: num('REMINDER_MINUTES', 120),
  handoffMinutes: num('HANDOFF_MINUTES', 120),
  runJobs: flag('RUN_JOBS', true),
  jobIntervalSeconds: num('JOB_INTERVAL_SECONDS', 60),
  keepAwakeUrl: flag('KEEP_AWAKE') ? text('RENDER_EXTERNAL_URL') : '', // Render sets the address itself

  llmEnabled: flag('LLM_ENABLED', Boolean(text('ANTHROPIC_API_KEY'))),
  llmModel: text('LLM_MODEL', 'claude-opus-5-6'),
  llmInputUsdPerM: num('LLM_INPUT_USD_PER_M', 4),
  llmOutputUsdPerM: num('LLM_OUTPUT_USD_PER_M', 20),
  usdInr: num('USD_INR', 93),
  messageInr: num('WHATSAPP_MESSAGE_INR', 0.171),

  opsContact: text('OPS_CONTACT', 'ndr-desk@dellivery.example'),
};
