import { log } from './common/log.js';
import { config } from './config/config.js';
import { createApp } from './create-app.js';

const app = await createApp();
await app.listen(config.port);
log('server.started', { port: config.port });
