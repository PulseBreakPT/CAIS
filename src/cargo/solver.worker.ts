import {solve, type Job} from './solve';
self.onmessage = (event: MessageEvent<{id: number; job: Job}>) => {
  try { self.postMessage({id:event.data.id,result:solve(event.data.job)}); }
  catch (error) { self.postMessage({id:event.data.id,error:String(error)}); }
};
