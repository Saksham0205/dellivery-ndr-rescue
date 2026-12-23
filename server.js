import { app } from './src/app.js';
import { config } from './src/config.js';
import { tick } from './src/jobs.js';
import { log } from './src/util.js';

app.listen(config.port, () => log('server.started', { port: config.port, url: `http://localhost:${config.port}` }));

if (config.runJobs) {
  const run = () => tick().catch((error) => log('job.failed', { reason: error.message }));
  setTimeout(run, 2000);
  setInterval(run, 60_000);
}
