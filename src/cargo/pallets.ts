// Montar paletes: quantas são precisas, o que vai em cada uma e em que camadas.
import {pack} from './pack';
import {roundOf} from './plan';
import type {Goods, Piece, Placed, Unit, Vehicle} from './types';

export interface Base { id: string; name: string; l: number; w: number; h: number; weight: number; max: number }
export const BASES: Base[] = [
  {id:'euro',name:'Europalete 120 × 80',l:120,w:80,h:14.4,weight:25,max:1500}, {id:'industrial',name:'Palete industrial 120 × 100',l:120,w:100,h:14.4,weight:30,max:1200}, {id:'meia',name:'Meia palete 80 × 60',l:80,w:60,h:14.4,weight:10,max:500}
];
// Uma caixa vazia do tamanho pedido, para usar o mesmo motor fora de um veículo.
export const bench = (l: number, w: number, h: number, payload: number): Vehicle => ({id:'bancada',name:'',plate:'',body:'van',l,w,h,payload,gap:0,door:'rear',doorW:0,doorH:0,fuel:0,arches:null,front:{x:0,tare:0,max:0},rear:{x:l,tare:0,max:0}});
export interface Layer { z: number; items: {goodsId: string; name: string; count: number}[]; boxes: Placed[] }
export interface Built { placed: Placed[]; weight: number; height: number; layers: Layer[]; count: number; id: string; pct: number }
export function layersOf(placed: Placed[]): Layer[] {
  const out: Layer[] = [];
  for (const b of [...placed].sort((a,c) => a.z - c.z)) {
    let row = out.find(r => Math.abs(r.z - b.z) < 2);
    if (!row) out.push(row = {z:b.z,items:[],boxes:[]});
    row.boxes.push(b);
    const item = row.items.find(i => i.goodsId === b.goodsId);
    if (item) item.count++; else row.items.push({goodsId:b.goodsId,name:b.name,count:1});
  }
  return out;
}
export function buildPallets(units: Unit[], base: Base, height: number, max: number): {pallets: Built[]; left: Unit[]} {
  const v = bench(base.l,base.w,Math.max(1,height - base.h),Math.min(max,base.max) - base.weight), all: Built[] = [];
  let rest = units.map(u => ({...u,stop:0}));
  const started = performance.now();
  // O frio não se mistura na mesma palete; dentro da bancada a temperatura deixa de contar.
  for (const temp of [...new Set(rest.map(u => u.temp ?? 'seco'))]) {
    let mine = rest.filter(u => (u.temp ?? 'seco') === temp).map(u => ({...u,temp:undefined}));
    while (mine.length && all.length < 120 && performance.now() - started < 25000) {
      const {placed} = pack({vehicle:v,units:mine,respect:false,budget:350,tries:40});
      if (!placed.length) break;
      const keys = new Set(placed.map(b => b.key)), of = (n: number) => mine.filter(u => !keys.has(u.key)).length >= n;
      const count = new Map<string,number>(); placed.forEach(b => count.set(b.goodsId,(count.get(b.goodsId) ?? 0) + 1));
      const add = (list: Placed[]) => {
        const id = [...count].sort().map(([g,n]) => g + 'x' + n).join('+') + '@' + temp, same = all.find(p => p.id === id);
        if (same) same.count++;
        else all.push({placed:list,id,count:1,weight:list.reduce((s,b) => s + b.weight,base.weight),height:Math.max(...list.map(b => b.z + b.h)) + base.h,layers:layersOf(list),pct:list.reduce((s,b) => s + b.l * b.w * b.h,0) / (v.l * v.w * v.h) * 100});
      };
      add(placed); mine = mine.filter(u => !keys.has(u.key));
      // Repete a palete igual enquanto houver mercadoria para isso, sem voltar a calcular.
      while (of(placed.length) && [...count].every(([g,n]) => mine.filter(u => u.goodsId === g).length >= n)) {
        const take = new Map(count), gone = new Set<string>();
        for (const u of mine) { const n = take.get(u.goodsId) ?? 0; if (n > 0) { gone.add(u.key); take.set(u.goodsId,n - 1); } }
        add(placed); mine = mine.filter(u => !gone.has(u.key));
      }
    }
    const left = new Set(mine.map(u => u.key));
    rest = rest.filter(u => (u.temp ?? 'seco') !== temp || left.has(u.key));
  }
  return {pallets:all,left:rest};
}
export const piecesOf = (placed: Placed[]): Piece[] => placed.map(b => ({goodsId:b.goodsId,x:b.x,y:b.y,z:b.z,axes:b.axes,...(b.spin === undefined ? {} : {spin:b.spin})}));
// O caminho inverso, para voltar a desenhar uma palete guardada.
export function placedOf(build: Piece[], goods: Map<string,Goods>): Placed[] {
  return build.flatMap((p,i) => {
    const g = goods.get(p.goodsId);
    if (!g) return [];
    const size = [g.l,g.w,g.h];
    return [{key:'p' + i,goodsId:g.id,name:g.name,stopId:'',stop:0,weight:g.weight,maxTop:g.maxTop,turn:g.turn,tip:g.tip,cut:g.cut,round:roundOf(g),x:p.x,y:p.y,z:p.z,axes:p.axes,...(p.spin === undefined ? {} : {spin:p.spin}),l:size[p.axes[0]],w:size[p.axes[1]],h:size[p.axes[2]]}];
  });
}
export function contentOf(build: Piece[]) { const out = new Map<string,number>(); build.forEach(p => out.set(p.goodsId,(out.get(p.goodsId) ?? 0) + 1)); return out; }
