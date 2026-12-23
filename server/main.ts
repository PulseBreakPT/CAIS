import {isMainThread} from 'node:worker_threads';
import {createApp} from './app';
import {openDb} from './db';
import {copyOutside, daily, readFile, restoreFile} from './backup';
import {check} from './check';
import {pumpAlerts} from './push';
import {watch} from './watch';
import {pump, sendRuns} from './woobzy';

const [task,file] = process.argv.slice(2), say = (n: Record<string,number>) => `${n.orgs ?? 0} empresas, ${n.users ?? 0} pessoas, ${n.records ?? 0} registos e ${n.photos ?? 0} fotografias`;
if (isMainThread && !process.env.CAIS_WORKER && task) {
  // Tarefas para quem trata do servidor: verificar, copiar, ler <ficheiro>, repor <ficheiro>.
  try {
    if (task === 'ler' && file) console.log(`Cópia boa: ${say(await readFile(file))}.`);
    else if (task === 'verificar') process.exitCode = await check() ? 0 : 1;
    else if (task === 'copiar' || task === 'repor' && file) { const db = await openDb(); try { if (task === 'copiar') { const r = await copyOutside(db); console.log(`Cópia ${r.name} feita e lida até ao fim: ${say(r.counts)}.`); } else console.log(`Reposto: ${say(await restoreFile(db,file!))}.`); } finally { await db.close(); } }
    else { console.log('Tarefas: verificar | copiar | ler <ficheiro> | repor <ficheiro>'); process.exitCode = 1; }
  } catch (e) { console.error((e as Error).message); process.exitCode = 1; }
} else if (isMainThread && !process.env.CAIS_WORKER) {
  const port = Number(process.env.PORT) || 8080, db = await openDb();
  const server = createApp(db).listen(port,() => console.log(`Cais Carga em http://localhost:${port}`));
  const every = (ms: number, run: () => Promise<unknown>) => { const go = () => { run().catch(e => console.error(e)); }; setTimeout(go,5000).unref(); setInterval(go,ms).unref(); };
  every(10_000,() => pump(db)); every(5_000,() => pumpAlerts(db)); every(60_000,() => watch(db,(org,runs) => sendRuns(db.query,org,runs))); every(10 * 60_000,() => daily(db));
  const stop = () => server.close(() => db.close().then(() => process.exit(0)));
  process.on('SIGTERM',stop); process.on('SIGINT',stop);
}
