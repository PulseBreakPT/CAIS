// Dados da aplicação: vivem no aparelho e, com conta, seguem para a equipa.
import {useSyncExternalStore} from 'react';
import {fold} from '../cargo/importer';
import {allocate} from '../cargo/lots';
import {contentOf} from '../cargo/pallets';
import type {Carrier, Check, Claim, Driver, Expense, Goods, Layout, Load, LoadState, Lot, Move, Order, Place, Receipt, Routine, Slot, Swap, Vehicle} from '../cargo/types';
import {DEPOT_SEED, seed} from './seed';

export interface Offer { id: string; loadId: string; from: string; to: string; date: string; m3: number; kg: number; price: number; contact: string; note: string; open: boolean }
export interface Settings { id: 'main'; company: string; contact: string; depot: string; lat: number | null; lon: number | null; fuelPrice: number; kmCost: number; base: number; m3: number; km: number; floor: number; vat: number; nif: string; hour: number; dayStart: string; dayEnd: string; doors: Door[]; mustCheck: boolean; layout?: Layout | null; ready?: boolean }
export interface Door { id: string; name: string }
export interface Data { vehicles: Vehicle[]; goods: Goods[]; loads: Load[]; offers: Offer[]; settings: Settings[]; drivers: Driver[]; orders: Order[]; moves: Move[]; swaps: Swap[]; places: Place[]; routines: Routine[]; slots: Slot[]; lots: Lot[]; checks: Check[]; expenses: Expense[]; carriers: Carrier[]; receipts: Receipt[]; claims: Claim[] }
export type Kind = keyof Data;
export type Item<K extends Kind> = Data[K][number];
export const KINDS: Kind[] = ['vehicles','goods','loads','offers','settings','drivers','orders','moves','swaps','places','routines','slots','lots','checks','expenses','carriers','receipts','claims'];
const KEY = 'cais-carga.v1';
export const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date());
export const SETTINGS: Settings = {id:'main',company:'',contact:'',depot:'',lat:null,lon:null,fuelPrice:1.6,kmCost:.18,base:90,m3:14,km:.9,floor:20,vat:23,nif:'',hour:14,dayStart:'08:00',dayEnd:'18:00',doors:[],mustCheck:true};
const none = {drivers:[],orders:[],moves:[],swaps:[],places:[],routines:[],slots:[],lots:[],checks:[],expenses:[],carriers:[],receipts:[],claims:[]};
const fresh = (): Data => ({...none,...seed(today()),offers:[],settings:[{...SETTINGS,...DEPOT_SEED}]});
export const blank = (): Data => ({...none,vehicles:seed(today()).vehicles,goods:[],loads:[],offers:[],settings:[{...SETTINGS}]});
// Completa registos de versões anteriores ou de ficheiros editados à mão.
export function normal(raw: Partial<Data>): Data {
  if (!raw || !Array.isArray(raw.vehicles) || !Array.isArray(raw.goods) || !Array.isArray(raw.loads)) throw new Error('Este ficheiro não tem dados do Cais Carga.');
  return {
    vehicles:raw.vehicles,goods:raw.goods.map(g => ({...g,family:g.family ?? 'geral'})),
    loads:raw.loads.map(l => ({...l,aside:l.aside ?? [],loaded:l.loaded ?? [],photos:l.photos ?? [],dispatched:l.dispatched ?? {},km:l.km ?? 0,before:l.before ?? 0})),
    offers:raw.offers ?? [],drivers:raw.drivers ?? [],orders:raw.orders ?? [],moves:raw.moves ?? [],swaps:raw.swaps ?? [],places:raw.places ?? [],routines:raw.routines ?? [],slots:raw.slots ?? [],lots:raw.lots ?? [],checks:raw.checks ?? [],expenses:raw.expenses ?? [],carriers:raw.carriers ?? [],receipts:raw.receipts ?? [],claims:raw.claims ?? [],settings:[{...SETTINGS,...raw.settings?.[0]}]
  };
}
let kept = true;
// fresca = nunca se usou neste aparelho: abre no arranque guiado.
let untouched = false;
export const isFresh = () => untouched;
function read(): Data {
  try { const text = localStorage.getItem(KEY); if (text) return normal(JSON.parse(text)); } catch { /* começa de novo */ }
  untouched = true; return fresh();
}
let data = read(), timer = 0;
const watchers = new Set<() => void>(), listeners = new Set<(kind: Kind, id: string) => void>();
export const onChange = (run: (kind: Kind, id: string) => void) => { listeners.add(run); return () => { listeners.delete(run); }; };
function publish(next: Data) {
  untouched = false;
  data = next; watchers.forEach(w => w());
  clearTimeout(timer); timer = window.setTimeout(flush,150);
}
export function flush() {
  try { localStorage.setItem(KEY,JSON.stringify(data)); kept = true; } catch { kept = false; }
}
export const isKept = () => kept;
export const getData = () => data;
export function useData<T>(pick: (d: Data) => T): T { return useSyncExternalStore(run => { watchers.add(run); return () => { watchers.delete(run); }; },() => pick(data)); }
export function save<K extends Kind>(kind: K, item: Item<K>, quiet = false) {
  const list = data[kind] as Item<K>[], at = list.findIndex(x => x.id === item.id);
  publish({...data,[kind]:at < 0 ? [...list,item] : list.map((x,i) => i === at ? item : x)});
  if (!quiet) listeners.forEach(run => run(kind,item.id));
}
export function remove(kind: Kind, id: string, quiet = false) {
  publish({...data,[kind]:(data[kind] as {id: string}[]).filter(x => x.id !== id)});
  if (!quiet) listeners.forEach(run => run(kind,id));
}
export const replace = (next: Data) => publish(next);
export const resetExamples = () => publish(fresh());
export const startEmpty = () => publish(blank());
export const patchLoad = (id: string, change: Partial<Load> | ((load: Load) => Partial<Load>)) => {
  const load = data.loads.find(l => l.id === id);
  if (load) save('loads',{...load,...(typeof change === 'function' ? change(load) : change)});
};
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)),b => (b % 36).toString(36)).join('');
export const nextNumber = () => 'C' + String(Math.max(0,...data.loads.map(l => Number(l.number.slice(1)) || 0)) + 1).padStart(3,'0');
export function newLoad(more: Partial<Load> = {}): Load {
  return {id:uid(),number:nextNumber(),name:'',vehicleId:data.vehicles[0]?.id ?? '',date:today(),driver:'',state:'prep',stops:[{id:uid(),name:'Entrega 1',address:''}],lines:[],respect:true,aside:[],loaded:[],plan:null,km:0,before:0,photos:[],dispatched:{},...more};
}
// Quem está a usar este aparelho, para os registos dizerem quem mexeu no quê.
let account = '';
export const setPerson = (name: string) => { account = name; };
export const person = () => { if (account) return account; try { return localStorage.getItem('cais-carga.quem') ?? ''; } catch { return ''; } };
export const namePerson = (name: string) => { try { localStorage.setItem('cais-carga.quem',name.trim()); } catch { /* só nesta sessão */ } };
// Toda a mudança de quantidade passa por aqui, para o armazém ter sempre a explicação.
export function shift(goodsId: string, delta: number, why: Move['why'], note = '', loadId?: string) {
  const g = data.goods.find(x => x.id === goodsId);
  if (!g || !delta) return;
  const after = Math.round((g.stock + delta) * 1000) / 1000;
  save('goods',{...g,stock:after});
  save('moves',{id:uid(),at:new Date().toISOString(),goodsId,delta,after,why,by:person(),note,...(loadId ? {loadId} : {})});
}
// Uma palete montada gasta o que leva dentro, não uma «palete».
export function contents(id: string, n: number, into: Record<string,number>) {
  const g = data.goods.find(x => x.id === id);
  if (g?.build) contentOf(g.build).forEach((k,inner) => { into[inner] = (into[inner] ?? 0) + k * n; }); else into[id] = (into[id] ?? 0) + n;
}
const sent = (load: Load) => { const out: Record<string,number> = {}; for (const b of load.plan?.placed ?? []) contents(b.goodsId,1,out); return out; };
// O que voltou ao armazém: recolhas feitas e mercadoria recusada.
function came(load: Load) {
  const out: Record<string,number> = {};
  for (const line of load.lines) {
    const issues = load.stops.find(s => s.id === line.stopId)?.proof?.issues.filter(i => i.lineId === line.id) ?? [], bad = (why: string) => issues.filter(i => i.why === why).reduce((s,i) => s + i.qty,0);
    const n = line.pick ? line.qty - bad('falta') - bad('recusado') : bad('recusado');
    if (n > 0) contents(line.goodsId,n,out);
  }
  return out;
}
// O recusado volta ao lote de onde saiu: numa entrega com dois lotes, conta o que acaba mais tarde.
function refusedLots(load: Load) {
  const out: {lotId: string; qty: number}[] = [];
  for (const s of load.stops) {
    const n: Record<string,number> = {};
    for (const i of s.proof?.issues ?? []) { const line = load.lines.find(l => l.id === i.lineId); if (i.why === 'recusado' && line && !line.pick) contents(line.goodsId,i.qty,n); }
    for (const [id,qty] of Object.entries(n)) { let rest = qty; for (const u of (load.lots ?? []).filter(u => u.stopId === s.id && u.goodsId === id).reverse()) { const take = Math.min(rest,u.qty); if (take > 0) out.push({lotId:u.lotId,qty:take}); rest -= take; } }
  }
  return out;
}
// Ao sair, a mercadoria desce no armazém; ao entregar, entram as recolhas; ao voltar atrás, tudo se desfaz.
export function moveLoad(asked: Load, state: LoadState, more: Partial<Load> = {}) {
  const load = {...asked,...more}, gone = state === 'out' || state === 'done', was = asked.state === 'out' || asked.state === 'done';
  let {dispatched,returned = {},lots} = load;
  const back = (uses: {lotId: string; qty: number}[], sign: 1 | -1) => uses.forEach(u => { const l = data.lots.find(x => x.id === u.lotId); if (l) save('lots',{...l,qty:Math.max(0,l.qty + sign * u.qty)}); });
  const each = (list: Record<string,number>, sign: 1 | -1, why: Move['why'], note: string) => Object.entries(list).forEach(([id,n]) => shift(id,sign * n,why,note,load.id));
  if (asked.state === 'done' && state !== 'done') { each(returned,-1,'acerto',`${load.number} reaberta`); back(refusedLots(load),-1); returned = {}; }
  if (gone && !was) { dispatched = sent(load); each(dispatched,-1,'saida',load.number); lots = allocate(load,data.lots,new Map(data.goods.map(g => [g.id,g])),today()).uses; back(lots,-1); }
  else if (was && !gone) { each(dispatched,1,'acerto',`${load.number} voltou atrás`); back(lots ?? [],1); lots = undefined; dispatched = {}; }
  if (state === 'done' && asked.state !== 'done') { returned = came(load); each(returned,1,'devolucao',load.number); back(refusedLots(load),1); }
  // O que não se conseguiu entregar volta a ficar por planear.
  if (state === 'done' && asked.state !== 'done') for (const s of load.stops) if (s.proof && !s.proof.by) { const o = data.orders.find(x => x.id === s.orderId); if (o) save('orders',{...o,loadId:''}); }
  const now = new Date().toISOString();
  save('loads',{...load,state,dispatched,returned,lots:lots?.length ? lots : undefined,...(gone ? {left:load.left ?? now} : {left:undefined}),...(state === 'done' ? {back:load.back ?? now} : {back:undefined})});
}
export type OrderState = 'open' | 'planned' | 'out' | 'done';
export function orderState(o: Order, loads: Load[]): OrderState { if (o.ship) return o.ship.done ? 'done' : 'out'; const l = o.loadId && loads.find(x => x.id === o.loadId); return !l ? 'open' : l.state === 'done' ? 'done' : l.state === 'out' ? 'out' : 'planned'; }
export const findGoods = (code: string) => data.goods.find(g => g.code && g.code === code);
export const matches = (text: string, ...parts: (string | undefined)[]) => { const all = fold(parts.join(' ')); return fold(text).split(/\s+/).every(w => all.includes(w)); };
export {fold};

// Fotografias à parte, porque são grandes.
const db = () => new Promise<IDBDatabase>((done,fail) => { const r = indexedDB.open('cais-carga',1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
const memory = new Map<string,string>();
export async function putPhoto(id: string, url: string) {
  memory.set(id,url);
  try { const store = (await db()).transaction('photos','readwrite').objectStore('photos'); store.put(url,id); } catch { /* fica só nesta sessão */ }
}
export async function getPhoto(id: string): Promise<string | null> {
  if (memory.has(id)) return memory.get(id)!;
  try { const d = await db(); return await new Promise(done => { const r = d.transaction('photos').objectStore('photos').get(id); r.onsuccess = () => done(r.result ?? null); r.onerror = () => done(null); }); } catch { return null; }
}
export async function tinyPhoto(url: string, limit = 95_000) { const blob = await (await fetch(url)).blob(); let out = url; for (const [side,q] of [[1000,.6],[800,.5],[600,.4],[420,.35]]) { out = await shrinkPhoto(blob,side,q); if (out.length < limit) break; } return out; }
export async function shrinkPhoto(file: Blob, side = 1280, quality = .78): Promise<string> {
  const image = await createImageBitmap(file,{imageOrientation:'from-image'}), k = Math.min(1,side / Math.max(image.width,image.height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * k); canvas.height = Math.round(image.height * k);
  canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',quality);
}
