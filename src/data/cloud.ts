// Ligação ao servidor da empresa. Sem servidor, a aplicação funciona só neste aparelho.
import {useSyncExternalStore} from 'react';
import {getData, getPhoto, KINDS, normal, onChange, putPhoto, remove, replace, save, setPerson, type Kind, type Offer} from './store';

export type Role = 'admin' | 'member' | 'warehouse' | 'driver';
export interface Me { id: string; name: string; email: string; role: Role; org: string; driverId?: string | null }
export interface Cloud { mode: 'checking' | 'device' | 'guest' | 'in'; me: Me | null; pending: number; error: string; offline: boolean; ready: boolean }
let cloud: Cloud = {mode:'checking',me:null,pending:0,error:'',offline:false,ready:false}, timer = 0, since = 0, running = false;
const watchers = new Set<() => void>(), set = (next: Partial<Cloud>) => { cloud = {...cloud,...next}; watchers.forEach(w => w()); };
export const useCloud = () => useSyncExternalStore(run => { watchers.add(run); return () => { watchers.delete(run); }; },() => cloud);
export const isIn = () => cloud.mode === 'in';
class NoNet extends Error {}
export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let answer: Response;
  try { answer = await fetch('/api' + path,{method,credentials:'same-origin',headers:body === undefined ? undefined : {'Content-Type':'application/json'},body:body === undefined ? undefined : JSON.stringify(body)}); }
  catch { if (cloud.mode === 'in') set({offline:true}); throw new NoNet('Sem ligação ao servidor. O que fez fica guardado neste aparelho.'); }
  if (cloud.offline) set({offline:false});
  const data = await answer.json().catch(() => null);
  if (!answer.ok) { if (answer.status === 401 && cloud.mode === 'in') leave(true); throw new Error(data?.error ?? 'O servidor não respondeu como esperado.'); }
  if (data === null) throw new Error('O servidor não respondeu como esperado.');
  return data as T;
}
// Versão conhecida de cada registo e o que falta enviar.
const META = 'cais-carga.sync', dirty = new Set<string>(), versions = new Map<string,number>();
let seenAs = '', account = '', known: Me | null = null, shots: [string,string][] = []; // shots = fotografias por enviar
const keep = () => { try { localStorage.setItem(META,JSON.stringify({since,as:seenAs,account,known,shots,dirty:[...dirty],versions:[...versions]})); } catch { /* sem armazenamento */ } };
function recall() { try { const m = JSON.parse(localStorage.getItem(META) ?? 'null'); if (m) { since = m.since; seenAs = m.as ?? ''; account = m.account; known = m.known ?? null; shots = m.shots ?? []; m.dirty.forEach((x: string) => dirty.add(x)); m.versions.forEach(([k,n]: [string,number]) => versions.set(k,n)); } } catch { /* começa de novo */ } }
interface Change { kind: Kind; id: string; data: unknown; version: number }
onChange((kind,id) => { if (cloud.mode !== 'in' && !account) return; dirty.add(kind + ':' + id); set({pending:dirty.size}); keep(); clearTimeout(timer); timer = window.setTimeout(sync,700); });
async function sendShots() {
  for (const [loadId,id] of [...shots]) { const url = await getPhoto(id); if (url) await api('/photos/' + id,{loadId,url},'PUT'); shots = shots.filter(s => s[1] !== id); keep(); }
}
export async function sync() {
  if (cloud.mode !== 'in' || running) return;
  running = true;
  try {
    const sent = [...dirty].slice(0,200), d = getData();
    const changes = sent.map(key => { const at = key.indexOf(':'), kind = key.slice(0,at) as Kind, id = key.slice(at + 1); return {kind,id,base:versions.get(key) ?? 0,data:(d[kind] as {id: string}[]).find(x => x.id === id) ?? null}; });
    const before = new Map(changes.map(c => [c.kind + ':' + c.id,c.data]));
    const answer = await api<{rows: Change[]; now: number; as?: string; full?: boolean; me?: Me}>('/sync',{since,changes,...(seenAs ? {as:seenAs} : {})});
    for (const row of answer.rows) {
      const key = row.kind + ':' + row.id, mine = (getData()[row.kind] as {id: string}[]).find(x => x.id === row.id) ?? null;
      versions.set(key,row.version);
      // Se entretanto se mexeu outra vez neste registo, segue na próxima volta.
      if (before.has(key) && mine !== before.get(key)) continue;
      dirty.delete(key);
      if (row.data) { if (JSON.stringify(mine) !== JSON.stringify(row.data)) save(row.kind,row.data as never,true); } else if (mine) remove(row.kind,row.id,true);
    }
    // Vista parcial: o que não veio deixou de ser desta pessoa.
    if (answer.full) { const has = new Set(answer.rows.map(r => r.kind + ':' + r.id)); for (const kind of KINDS) if (kind !== 'settings') for (const x of [...getData()[kind]]) { const key = kind + ':' + x.id; if (!has.has(key) && !dirty.has(key)) { versions.delete(key); remove(kind,x.id,true); } } }
    seenAs = answer.as ?? seenAs;
    if (answer.me && cloud.me && (answer.me.role !== cloud.me.role || answer.me.driverId !== cloud.me.driverId)) { known = answer.me; set({me:answer.me}); }
    since = answer.now; keep(); set({pending:dirty.size,error:'',ready:true});
    await sendShots();
    if (dirty.size) { clearTimeout(timer); timer = window.setTimeout(sync,400); }
  } catch (error) { set({error:(error as Error).message}); }
  finally { running = false; }
}
async function enter(me: Me, upload: boolean) {
  if (account && account !== me.org) { since = 0; seenAs = ''; versions.clear(); dirty.clear(); shots = []; }
  const first = account !== me.org;
  account = me.org; known = me; setPerson(me.name); set({mode:'in',me,error:''});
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
  try { const {me} = await api<{ok: true; me: Me | null}>('/me'); if (me) await enter(me,false); else set({mode:'guest'}); }
  // Sem rede no cais: quem já tinha entrado continua a trabalhar e as alterações esperam.
  catch (e) { if (e instanceof NoNet && account && known) { setPerson(known.name); set({mode:'in',me:known,offline:true,pending:dirty.size,error:e.message}); } else set({mode:'device'}); }
  setInterval(() => { if (!document.hidden) sync(); },15000);
  window.addEventListener('online',sync);
}
export const signup = async (body: {company: string; name: string; email: string; password: string}) => enter(await api<Me>('/signup',body),true);
export const login = async (body: {email: string; password: string}) => enter(await api<Me>('/login',body),false);
export const join = async (body: {code: string; name: string; email: string; password: string}) => enter(await api<Me>('/join',body),false);
// Se a sessão acabou sozinha, guarda-se o que falta enviar até a mesma empresa voltar a entrar.
function leave(expired = false) { if (expired) return set({mode:'guest',me:null}); setPerson(''); known = null; shots = []; account = ''; seenAs = ''; since = 0; versions.clear(); dirty.clear(); try { localStorage.removeItem(META); } catch { /* nada a limpar */ } set({mode:'guest',me:null,pending:0}); }
export async function logout() { await sync(); if (!dirty.size && !shots.length) await import('./avisos').then(a => a.alertsOff()).catch(() => { /* sem avisos neste aparelho */ }); if (dirty.size || shots.length) throw new Error('Há alterações por enviar. Ligue-se à rede antes de sair.'); await api('/logout',{}); leave(); }
export async function sendPhoto(loadId: string, id: string, url: string) { await putPhoto(id,url); if (cloud.mode === 'in' || account) { shots.push([loadId,id]); keep(); sendShots().catch(() => { /* segue quando houver rede */ }); } }
export const fetchPhoto = async (id: string) => cloud.mode === 'in' ? (await api<{url: string}>('/photos/' + id)).url : null;
export type Market = Omit<Offer,'loadId' | 'open'> & {company: string; mine: boolean};
