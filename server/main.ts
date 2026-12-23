import {isMainThread} from 'node:worker_threads';
import {createApp} from './app';
import {openDb} from './db';
import {pump} from './woobzy';

if (isMainThread && !process.env.CAIS_WORKER) {
  const port = Number(process.env.PORT) || 8080, db = await openDb();
  const server = createApp(db).listen(port,() => console.log(`Cais Carga em http://localhost:${port}`));
  setInterval(() => { pump(db).catch(e => console.error(e)); },10_000).unref();
  const stop = () => server.close(() => db.close().then(() => process.exit(0)));
  process.on('SIGTERM',stop); process.on('SIGINT',stop);
}
