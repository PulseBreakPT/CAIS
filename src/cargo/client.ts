// O cálculo corre à parte, para o ecrã nunca ficar preso.
import SolverWorker from './solver.worker?worker&inline';
import {solve, type Answer, type Job} from './solve';

let worker: Worker | null | undefined, serial = 0;
const waiting = new Map<number,{job: Job; done: (value: never) => void; fail: (error: Error) => void}>();
function local(id: number) {
  const row = waiting.get(id);
  waiting.delete(id);
  if (row) setTimeout(() => { try { row.done(solve(row.job) as never); } catch (error) { row.fail(error as Error); } },30);
}
function start() {
  if (worker !== undefined) return worker;
  try {
    worker = new SolverWorker();
    worker.onmessage = ({data}) => {
      const row = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) row?.fail(new Error(data.error)); else row?.done(data.result as never);
    };
    // Sem permissão para trabalhar à parte, calcula aqui.
    worker.onerror = () => { worker = null; [...waiting.keys()].forEach(local); };
  } catch { worker = null; }
  return worker;
}
export function ask<J extends Job>(job: J): Promise<Answer<J>> {
  return new Promise((done,fail) => {
    const id = ++serial, target = start();
    waiting.set(id,{job,done:done as (value: never) => void,fail});
    if (target) target.postMessage({id,job}); else local(id);
  });
}
