// O cálculo corre noutra linha de execução, um pedido de cada vez.
import {isMainThread, parentPort, Worker} from 'node:worker_threads';
import {solve, type Job} from '../src/cargo/solve';
import type {Plan} from '../src/cargo/types';
import {Wrong} from './plan-api';

if (!isMainThread && parentPort) parentPort.on('message',({id,job}: {id: number; job: Job}) => { try { parentPort!.postMessage({id,result:solve(job)}); } catch (e) { parentPort!.postMessage({id,error:String(e)}); } });
let worker: Worker | null = null, serial = 0;
const waiting = new Map<number,{done: (p: Plan) => void; fail: (e: Error) => void}>();
export function planJob(job: Job): Promise<Plan> {
  if (waiting.size >= 20) throw new Wrong('Há demasiados pedidos em espera. Tente daqui a uns segundos.',503);
  if (!worker) {
    worker = new Worker(new URL(import.meta.url),{env:{...process.env,CAIS_WORKER:'1'}}); worker.unref();
    const stop = (e: Error) => { worker = null; waiting.forEach(w => w.fail(e)); waiting.clear(); };
    worker.on('message',({id,result,error}) => { const w = waiting.get(id); waiting.delete(id); if (error) w?.fail(new Error(error)); else w?.done(result); });
    worker.on('error',stop); worker.on('exit',() => stop(new Error('O cálculo parou.')));
  }
  return new Promise((done,fail) => { const id = ++serial; waiting.set(id,{done,fail}); worker!.postMessage({id,job}); });
}
