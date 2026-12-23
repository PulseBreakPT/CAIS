import {expect, test} from 'vitest';
import {axleLoad, blocked, carries, drop, inspect, measure, pack, sequence} from '../src/cargo/pack';
import {depthOrder} from '../src/cargo/iso';
import type {Placed, Unit, Vehicle} from '../src/cargo/types';

const base: Vehicle = {id:'t',name:'Semirreboque',plate:'',body:'semi',l:1360,w:248,h:270,payload:24000,fuel:30,gap:1,door:'rear',doorW:0,doorH:0,arches:null,front:{x:160,tare:0,max:0},rear:{x:950,tare:0,max:0}};
const VAN: Vehicle = {...base,name:'Carrinha',body:'van',l:370,w:177,h:189,payload:1300,arches:{x:210,l:90,w:19,h:30},doorW:156,doorH:179,front:{x:-95,tare:0,max:0},rear:{x:255,tare:0,max:0}};
const many = (n: number, u: Partial<Unit> & {name: string}): Unit[] => Array.from({length:n},(_,i) => ({goodsId:u.name,stop:0,stopId:'s0',weight:10,maxTop:null,turn:true,tip:false,l:60,w:40,h:40,...u,key:`${u.name}-${i}`}));
const PALLET = {name:'Palete',l:120,w:80,h:150,weight:500,maxTop:0};
// Confirma cada posição pelas regras, sem confiar no que o motor diz.
function valid(placed: Placed[], v: Vehicle) {
  const under: Placed[] = [];
  for (const b of [...placed].sort((a,c) => a.z - c.z)) { const r = inspect(b,under,v); expect(r.reason,b.key).toBe(''); under.push(b); }
  for (const b of placed) for (const c of placed) if (b.key < c.key && b.z < c.z + c.h && c.z < b.z + b.h) {
    const dx = Math.max(b.x - c.x - c.l,c.x - b.x - b.l), dy = Math.max(b.y - c.y - c.w,c.y - b.y - b.w);
    expect(Math.max(dx,dy),`folga entre ${b.key} e ${c.key}`).toBeGreaterThanOrEqual(v.gap - .02);
  }
}
test('um semirreboque leva 33 europaletes, com folga e sem empilhar',() => {
  const {placed,left} = pack({vehicle:base,units:many(33,PALLET)});
  expect(left).toHaveLength(0); expect(placed.every(b => b.z === 0)).toBe(true); valid(placed,base);
});
test('as cavas das rodas ficam livres e nada fica no ar',() => {
  const {placed} = pack({vehicle:VAN,units:[...many(30,{name:'Caixa'}),...many(6,{name:'Grande',l:80,w:60,h:60,weight:25})]});
  expect(placed.length).toBeGreaterThanOrEqual(32); valid(placed,VAN);
});
test('respeita peso, tamanho e porta, e diz porquê',() => {
  const heavy = pack({vehicle:VAN,units:many(4,{name:'Motor',l:80,w:60,h:60,weight:500})});
  expect(heavy.placed).toHaveLength(2); expect(heavy.left.map(x => x.reason)).toEqual(['weight','weight']);
  expect(pack({vehicle:VAN,units:many(1,{name:'Viga',l:500,w:10,h:10})}).left[0].reason).toBe('size');
  expect(pack({vehicle:VAN,units:many(1,{name:'Armário',l:60,w:60,h:185})}).left[0].reason).toBe('door');
  expect(pack({vehicle:VAN,units:many(1,{name:'Armário',l:60,w:60,h:185,tip:true})}).left).toHaveLength(0);
});
test('o frágil nunca leva nada em cima',() => {
  const {placed} = pack({vehicle:VAN,units:[...many(8,{name:'Frágil',h:30,maxTop:0,weight:5}),...many(12,{name:'Caixa',weight:20})]});
  expect(placed).toHaveLength(20); valid(placed,VAN);
  placed.filter(b => b.name === 'Frágil').forEach(b => expect(carries(b,placed)).toHaveLength(0));
});
test('o limite em cima conta a pilha inteira',() => {
  const {placed} = pack({vehicle:{...base,l:62,w:42,payload:900},units:many(6,{name:'Caixa',weight:20,maxTop:50})});
  expect(placed).toHaveLength(3);
});
test('os pesados ficam em baixo',() => {
  const {placed} = pack({vehicle:{...base,l:125,w:85,h:200,payload:3000},units:[...many(8,{name:'Leve',weight:4}),...many(4,{name:'Pesada',weight:40})]});
  expect(placed).toHaveLength(12); valid(placed,base);
  for (const b of placed.filter(p => p.name === 'Leve')) expect(carries(b,placed).every(t => t.name === 'Leve')).toBe(true);
});
test.each(['rear','side'] as const)('a primeira entrega sai sem mexer nas outras (porta %s)',door => {
  const v = {...base,l:610,w:245,h:240,payload:2800,door};
  const units = [...many(12,{name:'A',l:80,w:60,h:60,stop:0}),...many(12,{name:'B',l:80,w:60,h:60,stop:1}),...many(6,{name:'C',stop:2})];
  const {placed,left} = pack({vehicle:v,units});
  expect(left).toHaveLength(0); expect(blocked(placed,v)).toHaveLength(0); valid(placed,v);
  const axis = door === 'side' ? 'y' : 'x', mean = (s: number) => { const list = placed.filter(b => b.stop === s); return list.reduce((n,b) => n + b[axis],0) / list.length; };
  expect(mean(0)).toBeGreaterThan(mean(2));
});
test('os dois lados ficam equilibrados',() => {
  const {placed} = pack({vehicle:base,units:many(11,{name:'P',l:120,w:100,h:150,weight:800,maxTop:0})});
  expect(Math.abs(measure(placed,base).y! / base.w - .5)).toBeLessThan(.08);
});
test('peso por eixo: soma a carga toda e segue a posição',() => {
  const v = {...base,front:{x:0,tare:1000,max:2000},rear:{x:400,tare:500,max:3000}}, box = {key:'a',name:'a',x:50,y:0,z:0,l:100,w:50,h:50,weight:800,maxTop:null};
  const {front,rear} = axleLoad([box],v);
  expect([front.load,rear.load]).toEqual([600,200]); expect([front.total,front.pct]).toEqual([1600,80]);
});
test('a ordem de carregamento é possível de cumprir',() => {
  const {placed} = pack({vehicle:VAN,units:many(30,{name:'Caixa'})}), order = sequence(placed,VAN), done: Placed[] = [];
  for (const b of order) {
    expect(inspect(b,done,VAN).ok).toBe(true);
    expect(done.some(a => a.x >= b.x + b.l && a.y < b.y + b.w && b.y < a.y + a.w && a.z < b.z + b.h && b.z < a.z + a.h)).toBe(false);
    done.push(b);
  }
});
test('à mão: encosta com folga, assenta e recusa o impossível',() => {
  const ground = {key:'a',name:'Base',x:0,y:0,z:0,l:100,w:100,h:50,weight:50,maxTop:10}, box = {key:'b',name:'Caixa',x:0,y:0,z:0,l:50,w:50,h:50,weight:9,maxTop:null};
  const next = drop(box,104,2,[ground],base);
  expect([next.ok,next.box.x,next.box.z]).toEqual([true,101,0]);
  expect(drop(box,20,20,[ground],base).box.z).toBe(50);
  expect(drop({...box,weight:20},20,20,[ground],base).reason).toMatch(/só aguenta 10 kg/);
  expect(drop(box,75,20,[ground],base).reason).toMatch(/sem apoio/);
});
test('o mesmo pedido dá sempre a mesma arrumação',() => {
  const run = () => JSON.stringify(pack({vehicle:VAN,units:[...many(9,{name:'A'}),...many(7,{name:'B',l:50,w:35,h:30})],tries:20,budget:1e6}).placed);
  expect(run()).toBe(run());
});
test('400 volumes diferentes resolvem-se em segundos',() => {
  const units = [...many(150,{name:'A'}),...many(150,{name:'B',l:50,w:35,h:30,stop:1}),...many(100,{name:'C',l:80,w:60,h:60,stop:1,weight:20})];
  const start = performance.now(), {placed,left} = pack({vehicle:base,units});
  expect(performance.now() - start).toBeLessThan(8000); expect(left).toHaveLength(0); valid(placed,base);
},20000);
test('o desenho põe sempre atrás quem está atrás',() => {
  const {placed} = pack({vehicle:VAN,units:many(24,{name:'Caixa'})}), order = depthOrder(placed);
  order.forEach((b,i) => order.slice(i + 1).forEach(a => expect(a.x + a.l <= b.x && a.y + a.w <= b.y && a.z + a.h <= b.z).toBe(false)));
});
test('alimentos e químicos não vão no mesmo veículo',() => {
  const {placed,left} = pack({vehicle:VAN,units:[...many(5,{name:'Fruta',family:'alimentos'}),...many(2,{name:'Lixívia',family:'quimicos'}),...many(3,{name:'Caixa'})]});
  expect(placed).toHaveLength(8); expect(left.map(x => x.reason)).toEqual(['mix','mix']);
});
