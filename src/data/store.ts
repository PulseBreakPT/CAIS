// Dados da aplicação: vivem no aparelho e, com conta, seguem para a equipa.
import {useSyncExternalStore} from 'react';
import {fold} from '../cargo/importer';
import type {Goods, Load, LoadState, Vehicle} from '../cargo/types';
import {seed} from './seed';

export interface Offer { id: string; loadId: string; from: string; to: string; date: string; m3: number; kg: number; price: number; contact: string; note: string; open: boolean }
export interface Settings { id: 'main'; company: string; contact: string; depot: string; lat: number | null; lon: number | null; fuelPrice: number; kmCost: number; base: number; m3: number; km: number; floor: number; vat: number }
export interface Data { vehicles: Vehicle[]; goods: Goods[]; loads: Load[]; offers: Offer[]; settings: Settings[] }
export type Kind = keyof Data;
export type Item<K extends Kind> = Data[K][number];
export const KINDS: Kind[] = ['vehicles','goods','loads','offers','settings'];
const KEY = 'cais-carga.v1';
export const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date());
export const SETTINGS: Settings = {id:'main',company:'',contact:'',depot:'',lat:null,lon:null,fuelPrice:1.6,kmCost:.18,base:90,m3:14,km:.9,floor:20,vat:23};
const fresh = (): Data => ({...seed(today()),offers:[],settings:[{...SETTINGS}]});
export const blank = (): Data => ({vehicles:seed(today()).vehicles,goods:[],loads:[],offers:[],settings:[{...SETTINGS}]});
// Completa registos de versões anteriores ou de ficheiros editados à mão.
export function normal(raw: Partial<Data>): Data {
  if (!raw || !Array.isArray(raw.vehicles) || !Array.isArray(raw.goods) || !Array.isArray(raw.loads)) throw new Error('Este ficheiro não tem dados do Cais Carga.');
  return {
    vehicles:raw.vehicles,goods:raw.goods.map(g => ({...g,family:g.family ?? 'geral'})),
    loads:raw.loads.map(l => ({...l,aside:l.aside ?? [],loaded:l.loaded ?? [],photos:l.photos ?? [],dispatched:l.dispatched ?? {},km:l.km ?? 0,before:l.before ?? 0})),
    offers:raw.offers ?? [],settings:[{...SETTINGS,...raw.settings?.[0]}]
  };
}
let kept = true;
function read(): Data {
  try { const text = localStorage.getItem(KEY); if (text) return normal(JSON.parse(text)); } catch { /* começa de novo */ }
  return fresh();
}
let data = read(), timer = 0;
const watchers = new Set<() => void>(), listeners = new Set<(kind: Kind, id: string) => void>();
export const onChange = (run: (kind: Kind, id: string) => void) => { listeners.add(run); return () => { listeners.delete(run); }; };
function publish(next: Data) {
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
// Ao sair, a mercadoria desce no armazém; ao voltar atrás, regressa.
export function moveLoad(load: Load, state: LoadState) {
  const gone = state === 'out' || state === 'done', was = load.state === 'out' || load.state === 'done';
  let dispatched = load.dispatched;
  if (gone && !was) {
    dispatched = {};
    for (const b of load.plan?.placed ?? []) dispatched[b.goodsId] = (dispatched[b.goodsId] ?? 0) + 1;
    for (const [id,n] of Object.entries(dispatched)) { const g = data.goods.find(x => x.id === id); if (g) save('goods',{...g,stock:g.stock - n}); }
  } else if (was && !gone) {
    for (const [id,n] of Object.entries(dispatched)) { const g = data.goods.find(x => x.id === id); if (g) save('goods',{...g,stock:g.stock + n}); }
    dispatched = {};
  }
  save('loads',{...load,state,dispatched});
}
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
export async function shrinkPhoto(file: Blob, side = 1280): Promise<string> {
  const image = await createImageBitmap(file,{imageOrientation:'from-image'}), k = Math.min(1,side / Math.max(image.width,image.height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * k); canvas.height = Math.round(image.height * k);
  canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',.78);
}
