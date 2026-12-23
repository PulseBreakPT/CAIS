// Ligação ao servidor da empresa. Sem servidor, a aplicação funciona só neste aparelho.
import {useSyncExternalStore} from 'react';
import {getData, KINDS, normal, onChange, putPhoto, remove, replace, save, type Kind, type Offer} from './store';

export interface Me { id: string; name: string; email: string; role: 'admin' | 'member'; org: string }
export interface Cloud { mode: 'checking' | 'device' | 'guest' | 'in'; me: Me | null; pending: number; error: string }
let cloud: Cloud = {mode:'checking',me:null,pending:0,error:''}, timer = 0, since = 0, running = false;
const watchers = new Set<() => void>(), set = (next: Partial<Cloud>) => { cloud = {...cloud,...next}; watchers.forEach(w => w()); };
export const useCloud = () => useSyncExternalStore(run => { watchers.add(run); return () => { watchers.delete(run); }; },() => cloud);
export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let answer: Response;
  try { answer = await fetch('/api' + path,{method,credentials:'same-origin',headers:body === undefined ? undefined : {'Content-Type':'application/json'},body:body === undefined ? undefined : JSON.stringify(body)}); }
  catch { throw new Error('Sem ligação ao servidor. O que fez fica guardado neste aparelho.'); }
  const data = await answer.json().catch(() => null);
  if (!answer.ok) { if (answer.status === 401 && cloud.mode === 'in') leave(); throw new Error(data?.error ?? 'O servidor não respondeu como esperado.'); }
  if (data === null) throw new Error('O servidor não respondeu como esperado.');
  return data as T;
}
// Versão conhecida de cada registo e o que falta enviar.
const META = 'cais-carga.sync', dirty = new Set<string>(), versions = new Map<string,number>();
let account = '';
const keep = () => { try { localStorage.setItem(META,JSON.stringify({since,account,dirty:[...dirty],versions:[...versions]})); } catch { /* sem armazenamento */ } };
function recall() { try { const m = JSON.parse(localStorage.getItem(META) ?? 'null'); if (m) { since = m.since; account = m.account; m.dirty.forEach((x: string) => dirty.add(x)); m.versions.forEach(([k,n]: [string,number]) => versions.set(k,n)); } } catch { /* começa de novo */ } }
interface Change { kind: Kind; id: string; data: unknown; version: number }
onChange((kind,id) => { if (cloud.mode !== 'in' && !account) return; dirty.add(kind + ':' + id); set({pending:dirty.size}); keep(); clearTimeout(timer); timer = window.setTimeout(sync,700); });
export async function sync() {
  if (cloud.mode !== 'in' || running) return;
  running = true;
  try {
    const sent = [...dirty].slice(0,200), d = getData();
    const changes = sent.map(key => { const at = key.indexOf(':'), kind = key.slice(0,at) as Kind, id = key.slice(at + 1); return {kind,id,base:versions.get(key) ?? 0,data:(d[kind] as {id: string}[]).find(x => x.id === id) ?? null}; });
    const before = new Map(changes.map(c => [c.kind + ':' + c.id,c.data]));
    const answer = await api<{rows: Change[]; now: number}>('/sync',{since,changes});
    for (const row of answer.rows) {
      const key = row.kind + ':' + row.id, mine = (getData()[row.kind] as {id: string}[]).find(x => x.id === row.id) ?? null;
      versions.set(key,row.version);
      // Se entretanto se mexeu outra vez neste registo, segue na próxima volta.
      if (before.has(key) && mine !== before.get(key)) continue;
      dirty.delete(key);
      if (row.data) { if (JSON.stringify(mine) !== JSON.stringify(row.data)) save(row.kind,row.data as never,true); } else if (mine) remove(row.kind,row.id,true);
    }
    since = answer.now; keep(); set({pending:dirty.size,error:''});
    if (dirty.size) { clearTimeout(timer); timer = window.setTimeout(sync,400); }
  } catch (error) { set({error:(error as Error).message}); }
  finally { running = false; }
}
async function enter(me: Me, upload: boolean) {
  if (account && account !== me.org) { since = 0; versions.clear(); dirty.clear(); }
  const first = account !== me.org;
  account = me.org; set({mode:'in',me,error:''});
  if (first) {
    since = 0;
    if (upload) for (const kind of KINDS) for (const item of getData()[kind]) dirty.add(kind + ':' + item.id);
    else replace(normal({vehicles:[],goods:[],loads:[],offers:[],settings:[]}));
  }
  keep(); await sync();
}
export async function connect() {
  if (typeof fetch === 'undefined' || !/^https?:$/.test(location.protocol)) return set({mode:'device'});
  recall();
  try { const {me} = await api<{ok: true; me: Me | null}>('/me'); if (me) await enter(me,false); else set({mode:'guest'}); } catch { set({mode:'device'}); }
  setInterval(() => { if (!document.hidden) sync(); },15000);
  window.addEventListener('online',sync);
}
export const signup = async (body: {company: string; name: string; email: string; password: string}) => enter(await api<Me>('/signup',body),true);
export const login = async (body: {email: string; password: string}) => enter(await api<Me>('/login',body),false);
export const join = async (body: {code: string; name: string; email: string; password: string}) => enter(await api<Me>('/join',body),false);
function leave() { account = ''; since = 0; versions.clear(); dirty.clear(); try { localStorage.removeItem(META); } catch { /* nada a limpar */ } set({mode:'guest',me:null,pending:0}); }
export async function logout() { await sync(); await api('/logout',{}); leave(); }
export async function sendPhoto(loadId: string, id: string, url: string) { await putPhoto(id,url); if (cloud.mode === 'in') await api('/photos/' + id,{loadId,url},'PUT'); }
export const fetchPhoto = async (id: string) => cloud.mode === 'in' ? (await api<{url: string}>('/photos/' + id)).url : null;
export type Market = Omit<Offer,'loadId' | 'open'> & {company: string; mine: boolean};
