// Runs the end-to-end tests through the `pg` driver, as production does, by
// putting a network socket in front of an empty in-memory Postgres.
import { spawn } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const server = new PGLiteSocketServer({ db: await PGlite.create(), port: 5544, host: '127.0.0.1' });
await server.start();
const child = spawn(process.execPath, ['--test', 'dist-test/test/service.test.js'], {
  stdio: 'inherit', env: { ...process.env, TEST_DATABASE_URL: 'postgres://postgres:postgres@127.0.0.1:5544/postgres', DATABASE_POOL: '1' },
});
child.on('exit', (code) => process.exit(code ?? 1));
