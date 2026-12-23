import { mkdirSync } from 'node:fs';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { log, messageOf } from '../common/log.js';
import { config } from '../config/config.js';
import { SCHEMA } from './schema.js';

type Params = unknown[];
interface Connection {
  run(sql: string, params: Params): Promise<unknown[]>;
  close(): Promise<void>;
}
export interface NewEvent {
  tenant: string;
  awb: string;
  conversationId?: string | null;
  type: string;
  actor: string;
  detail?: object;
}

/**
 * One query function over Postgres. Production uses DATABASE_URL; local
 * development and tests use PGlite, which is real Postgres running in-process.
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private ready?: Promise<Connection>;

  async query<T = Record<string, any>>(sql: string, params: Params = []): Promise<T[]> {
    this.ready ??= this.connect().catch((error) => {
      this.ready = undefined; // let the next request try again
      throw error;
    });
    return (await (await this.ready).run(sql, params)) as T[];
  }

  async one<T = Record<string, any>>(sql: string, params: Params = []): Promise<T | undefined> {
    return (await this.query<T>(sql, params))[0];
  }

  async getKv<T>(key: string) {
    return (await this.one<{ value: T }>('select value from kv where key = $1', [key]))?.value;
  }

  async setKv(key: string, value: unknown) {
    await this.query('insert into kv (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value', [key, JSON.stringify(value)]);
  }

  /** The append-only history behind every timeline and chat. */
  async addEvent({ tenant, awb, conversationId = null, type, actor, detail = {} }: NewEvent) {
    await this.query('insert into events (tenant, awb, conversation_id, type, actor, detail) values ($1,$2,$3,$4,$5,$6::jsonb)', [
      tenant, awb, conversationId, type, actor, JSON.stringify(detail),
    ]);
  }

  async onModuleDestroy() {
    await (await this.ready)?.close();
  }

  private async connect(): Promise<Connection> {
    if (config.databaseUrl) {
      const { default: pg } = await import('pg');
      const local = /localhost|127\.0\.0\.1/.test(config.databaseUrl);
      const pool = new pg.Pool({
        connectionString: config.databaseUrl.replace(/[?&]sslmode=[^&]+/, ''),
        max: config.databasePool,
        ssl: local ? false : { rejectUnauthorized: config.databaseSslVerify },
      });
      // Hosted databases drop idle connections. The pool replaces them; without this listener Node would exit.
      pool.on('error', (error) => log('database.connection_lost', { reason: messageOf(error) }));
      await pool.query(SCHEMA);
      return { run: async (sql, params) => (await pool.query(sql, params)).rows, close: () => pool.end() };
    }
    const { PGlite } = await import('@electric-sql/pglite');
    const memory = config.localDbPath === 'memory';
    if (!memory) mkdirSync(config.localDbPath, { recursive: true });
    const lite = memory ? new PGlite() : new PGlite(config.localDbPath);
    await lite.exec(SCHEMA);
    return { run: async (sql, params) => (await lite.query(sql, params)).rows, close: () => lite.close() };
  }
}
