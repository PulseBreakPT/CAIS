// Plano dentro da própria ligação: quem a recebe vê a carga em 3D sem conta e sem nada passar por um servidor.
import {roundOf} from '../cargo/plan';
import type {Goods, Load, Placed, Vehicle} from '../cargo/types';

const b64 = (bytes: Uint8Array) => { let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
const bytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c => c.charCodeAt(0));
const through = async (data: Uint8Array, stream: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream)).arrayBuffer());
export const encode = async (value: unknown) => b64(await through(new TextEncoder().encode(JSON.stringify(value)),new CompressionStream('deflate-raw')));
export async function decode<T>(text: string): Promise<T> { return JSON.parse(new TextDecoder().decode(await through(bytes(text),new DecompressionStream('deflate-raw')))) as T; }

export interface Shared { vehicle: Vehicle; goods: Goods[]; load: Load; order: Placed[] }
type Packed = {v: 1; c: Vehicle; g: Goods[]; l: Pick<Load,'number' | 'name' | 'date' | 'driver' | 'stops'>; p: number[][]};
export function shrink(load: Load, vehicle: Vehicle, goods: Goods[], order: Placed[]): Packed {
  const used = goods.filter(g => order.some(b => b.goodsId === g.id)).map(({build: _b,spot: _s,adr: _a,...g}) => ({...g,stock:0,min:0}));
  const {papers: _p,odo: _o,...plain} = vehicle;
  return {v:1,c:plain,g:used,l:{number:load.number,name:load.name,date:load.date,driver:load.driver,stops:load.stops.map(({id,name,address}) => ({id,name,address}))},
    p:order.map(b => [used.findIndex(g => g.id === b.goodsId),b.stop,b.x,b.y,b.z,b.axes[0] * 100 + b.axes[1] * 10 + b.axes[2],...(b.spin === undefined && !b.deck ? [] : [b.spin ?? -1]),...(b.deck ? [1] : [])])};
}
export function expand(data: Packed): Shared {
  if (data?.v !== 1 || !Array.isArray(data.p)) throw new Error('Esta ligação não é válida.');
  const order = data.p.map(([gi,stop,x,y,z,a,spin,deck],i): Placed => {
    const g = data.g[gi], axes: Placed['axes'] = [Math.floor(a / 100),Math.floor(a / 10) % 10,a % 10], size = [g.l,g.w,g.h];
    return {key:'u' + i,goodsId:g.id,name:g.name,stopId:data.l.stops[stop]?.id ?? '',stop,weight:g.weight,maxTop:g.maxTop,turn:g.turn,tip:g.tip,cut:g.kind === 'canto' ? g.cut : null,round:roundOf(g),...(spin === undefined || spin < 0 ? {} : {spin}),...(deck ? {deck:1 as const} : {}),x,y,z,l:size[axes[0]],w:size[axes[1]],h:size[axes[2]],axes};
  });
  const load: Load = {id:'ver',vehicleId:data.c.id,state:'ready',lines:[],respect:true,aside:[],loaded:[],plan:null,km:0,before:0,photos:[],dispatched:{},...data.l};
  return {vehicle:data.c,goods:data.g,load,order};
}
export const linkTo = (hash: string) => location.href.split('#')[0] + '#' + hash;
export async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
