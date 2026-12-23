import { tmpdir } from 'node:os';
import { join } from 'node:path';

const env = process.env;
const flag = (name, fallback = false) => (env[name] === undefined ? fallback : /^(1|true|yes|on)$/i.test(env[name]));
const num = (name, fallback) => (env[name] === undefined || env[name] === '' ? fallback : Number(env[name]));

export const config = {
  port: num('PORT', 3000),
  publicUrl: env.PUBLIC_URL || '',
  databaseUrl: env.DATABASE_URL || '',
  databasePool: num('DATABASE_POOL', 5),
  databaseSslVerify: flag('DATABASE_SSL_VERIFY', true),
  localDbPath: env.LOCAL_DB_PATH || join(tmpdir(), 'dellivery-ndr-pg'),
  appSecret: env.APP_SECRET || '',

  tmsBaseUrl: env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net',
  tmsApiKey: env.TMS_API_KEY || '',
  tmsLimit: num('TMS_RATE_LIMIT', 28), // real limit is 30/min; keep two spare for clock drift
  tmsBackgroundLimit: num('TMS_BACKGROUND_LIMIT', 18), // sync may not starve customer writes
  tmsTimeoutMs: num('TMS_TIMEOUT_MS', 8000),
  tmsDeadlineMs: num('TMS_DEADLINE_MS', 80000),

  evalHooks: flag('EVAL_HOOKS'),
  consoleUser: env.CONSOLE_USER || 'ops',
  consolePassword: env.CONSOLE_PASSWORD || '',
  cronSecret: env.CRON_SECRET || '',
  webhookToken: env.WEBHOOK_TOKEN || '',

  autoOutreach: flag('AUTO_OUTREACH'),
  outreachPerTick: num('OUTREACH_PER_TICK', 5),
  outreachStartHour: num('OUTREACH_START_HOUR', 9),
  outreachEndHour: num('OUTREACH_END_HOUR', 21),
  reminderMinutes: num('REMINDER_MINUTES', 120),
  handoffMinutes: num('HANDOFF_MINUTES', 120),
  runJobs: flag('RUN_JOBS', true),

  llmEnabled: flag('LLM_ENABLED', Boolean(env.ANTHROPIC_API_KEY)),
  llmModel: env.LLM_MODEL || 'claude-opus-5-6',
  llmInputUsdPerM: num('LLM_INPUT_USD_PER_M', 4),
  llmOutputUsdPerM: num('LLM_OUTPUT_USD_PER_M', 20),
  usdInr: num('USD_INR', 93),
  messageInr: num('WHATSAPP_MESSAGE_INR', 0.171),

  opsContact: env.OPS_CONTACT || 'ndr-desk@dellivery.example',
};
