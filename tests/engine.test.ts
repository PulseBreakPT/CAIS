import {expect, test} from 'vitest';
import {learn, roadMinutes, toMin, toTime} from '../src/cargo/clock';
import {planDay, type DayInput} from '../src/cargo/day';
import {lashings, slide, topple} from '../src/cargo/lashing';
import {inspect, measure, orientations, pack, solids, volume, zonesOf} from '../src/cargo/pack';
import {BASES, buildPallets, contentOf, layersOf, piecesOf, placedOf} from '../src/cargo/pallets';
import {fitted, signature, unitsOf} from '../src/cargo/plan';
import {solve} from '../src/cargo/solve';
import type {Goods, Load, Order, Placed, Unit, Vehicle} from '../src/cargo/types';

const VAN: Vehicle = {id:'v',name:'Carrinha',plate:'',body:'van',l:400,w:200,h:200,payload:1500,fuel:9,gap:1,door:'rear',doorW:0,doorH:0,arches:null,front:{x:-95,tare:0,max:0},rear:{x:300,tare:0,max:0}};
const many = (n: number, u: Partial<Unit> & {name: string}): Unit[] => Array.from({length:n},(_,i) => ({goodsId:u.name,stop:0,stopId:'s0',weight:10,maxTop:null,turn:true,tip:false,l:60,w:40,h:40,...u,key:`${u.name}-${i}`}));
const good = (id: string, more: Partial<Goods> = {}): Goods => ({id,name:id,code:'',kind:'caixa',family:'geral',l:60,w:40,h:40,weight:10,color:'#d9a066',turn:true,tip:false,fragile:false,maxTop:null,stock:0,min:0,...more});
const load = (more: Partial<Load> = {}): Load => ({id:'c',number:'C1',name:'',vehicleId:'v',date:'2026-05-04',driver:'',state:'prep',stops:[{id:'a',name:'A',address:''},{id:'b',name:'B',address:''}],lines:[],respect:true,aside:[],loaded:[],plan:null,km:0,before:0,photos:[],dispatched:{},...more});
function valid(placed: Placed[], v: Vehicle) { const under: Placed[] = []; for (const b of [...placed].sort((a,c) => a.z - c.z)) { expect(inspect(b,under,v).reason,b.key).toBe(''); under.push(b); } }

test('os tubos encaixam nos vales e levam mais do que se fossem caixas',() => {
  const v = {...VAN,l:310,w:106,h:115,payload:5000}, tube = {name:'Tubo',l:300,w:20,h:20,weight:8,turn:false};
  const round = pack({vehicle:v,units:many(60,{...tube,round:0})}), square = pack({vehicle:v,units:many(60,tube)});
  valid(round.placed,v);
  expect(round.placed.some(b => b.z > 1 && Math.abs(b.z % 20) > 1)).toBe(true);
  expect(round.placed.length).toBeGreaterThan(square.placed.length);
  // Nenhum par de tubos se atravessa.
  for (const a of round.placed) for (const b of round.placed) if (a.key < b.key) expect(Math.hypot(a.y - b.y,a.z - b.z)).toBeGreaterThan(19.85);
});
test('um tubo sozinho em cima de outro não conta como apoiado',() => {
  const [a,b] = many(2,{name:'Tubo',l:300,w:20,h:20,round:0}).map(u => ({...u,axes:[0,1,2] as [number,number,number],x:0,y:0,z:0}));
  expect(inspect({...b,z:20},[a],VAN).ok).toBe(false);
});
test('uma peça em L deixa usar o canto que falta',() => {
  const v = {...VAN,l:202,w:202,h:90}, sofa = {name:'Canto',l:200,w:200,h:80,cut:{l:110,w:110},maxTop:0};
  const {placed,left} = pack({vehicle:v,units:[...many(1,sofa),...many(1,{name:'Mesa',l:100,w:100,h:70})]});
  expect(left).toHaveLength(0); valid(placed,v);
  expect(volume(sofa)).toBe((200 * 200 - 110 * 110) * 80);
  expect(measure(placed,v).volumePct).toBeLessThan(100);
  // As quatro voltas ocupam sempre a mesma área e ficam dentro da caixa.
  for (const o of orientations({...sofa,turn:true,tip:true})) { const s = solids({key:'k',name:'',x:0,y:0,z:0,l:200,w:200,h:80,weight:1,maxTop:0,cut:sofa.cut,...o}); expect(s.reduce((n,b) => n + b.l * b.w,0)).toBe(200 * 200 - 110 * 110); expect(s.every(b => b.x >= 0 && b.y >= 0 && b.x + b.l <= 200 && b.y + b.w <= 200)).toBe(true); }
});
test('o frio fica na zona de frio e ninguém atravessa a divisória',() => {
  const v: Vehicle = {...VAN,zones:[{to:150,temp:'congelado'},{to:400,temp:'seco'}]};
  const {placed,left} = pack({vehicle:v,units:[...many(12,{name:'Gelado',temp:'congelado'}),...many(20,{name:'Arroz'})]});
  expect(left).toHaveLength(0); valid(placed,v);
  for (const b of placed) if (b.temp) expect(b.x + b.l).toBeLessThanOrEqual(148.01); else expect(b.x).toBeGreaterThanOrEqual(151.99);
  expect(pack({vehicle:VAN,units:many(1,{name:'Gelado',temp:'congelado'})}).left[0].reason).toBe('temp');
  expect(zonesOf({...VAN,zones:[{to:100,temp:'fresco'},{to:300,temp:'seco'}]}).at(-1)!.to).toBe(400);
});
test('a divisória móvel vai para onde o frio precisa',() => {
  const goods = [good('gelo',{temp:'congelado'}),good('seco')], l = load({lines:[{id:'n1',goodsId:'gelo',qty:10,stopId:'a'},{id:'n2',goodsId:'seco',qty:20,stopId:'a'}]});
  const zones = solve({type:'wall',load:l,vehicle:VAN,goods})!;
  expect(zones.map(z => z.temp)).toEqual(['congelado','seco']); expect(zones[0].to).toBeLessThan(230);
  const plan = solve({type:'plan',load:{...l,zones},vehicle:VAN,goods,keep:'none'});
  expect(plan.left).toHaveLength(0); valid(plan.placed,fitted(VAN,{zones}));
  const map = new Map(goods.map(g => [g.id,g])); expect(signature({...l,zones},VAN,map)).not.toBe(signature(l,VAN,map));
});
test('uma recolha usa o espaço que a entrega libertou, sem tapar as seguintes',() => {
  const goods = [good('g',{l:100,w:95,h:180,maxTop:0,weight:50})];
  const l = load({lines:[{id:'n1',goodsId:'g',qty:4,stopId:'a'},{id:'n2',goodsId:'g',qty:4,stopId:'b'},{id:'n3',goodsId:'g',qty:2,stopId:'a',pick:true},{id:'n4',goodsId:'g',qty:3,stopId:'b',pick:true}]});
  const plan = solve({type:'plan',load:l,vehicle:{...VAN,l:410},goods,keep:'none'});
  expect(plan.placed).toHaveLength(8); expect(plan.stages).toHaveLength(2);
  const [a,b] = plan.stages!; expect(a.left).toHaveLength(0); expect(b.left).toHaveLength(0);
  const aboard = [...plan.placed.filter(p => p.stop > 0),...a.placed]; valid(aboard,{...VAN,l:410});
  // À saída da primeira paragem não há lugar atrás da carga da segunda: diz que é preciso mexer.
  expect(a.moves).toBe(true); expect(b.moves).toBe(false);
  expect(unitsOf(l,new Map(goods.map(g => [g.id,g])))).toHaveLength(8);
});
test('paletes: respeita altura e peso, junta as iguais e guarda as camadas',() => {
  const {pallets,left} = buildPallets(many(100,{name:'Caixa',l:40,w:30,h:30,weight:9}),BASES[0],150,1000);
  expect(left).toHaveLength(0); expect(pallets.reduce((s,p) => s + p.count * p.placed.length,0)).toBe(100);
  for (const p of pallets) { expect(p.height).toBeLessThanOrEqual(150); expect(p.weight).toBeLessThanOrEqual(1000); expect(p.layers.reduce((s,l) => s + l.boxes.length,0)).toBe(p.placed.length); }
  expect(pallets[0].placed).toHaveLength(32); expect(pallets[0].count).toBe(3); expect(pallets[0].layers).toHaveLength(4);
  const g = good('Caixa',{l:40,w:30,h:30}), again = placedOf(piecesOf(pallets[0].placed),new Map([[g.id,g]]));
  expect(layersOf(again)).toHaveLength(4); expect(contentOf(piecesOf(pallets[0].placed)).get('Caixa')).toBe(32);
});
test('cintas: dá os valores do exemplo do guia CARING para a EN 12195-1',() => {
  // Atrito 0,4, tensão 400 daN, 75°: cada cinta segura 2,9 t de lado e 0,63 t para a frente.
  expect(1 / slide({mass:1000},'curve',.4,75,400)).toBeCloseTo(2.9,1); expect(1 / slide({mass:1000},'brake',.4,75,400)).toBeCloseTo(.63,2);
  expect(slide({mass:1000},'curve',.6,90,300)).toBe(0);
  const low = {mass:500,length:120,width:80,height:60,centre:30,rows:1}, tall = {...low,height:200,centre:100};
  expect(topple(low,'curve',90,300,2000)).toBe(0); expect(topple(tall,'curve',90,300,2000)).toBeGreaterThan(0); expect(topple(tall,'brake',90,300,2000)).toBeGreaterThan(0);
});
test('cintas: um tapete antiderrapante pede menos',() => {
  const {placed} = pack({vehicle:VAN,units:many(1,{name:'Máquina',l:100,w:80,h:70,weight:900})}), box = {...placed[0],x:150,y:60};
  const [n] = lashings([box],VAN,{mu:.3,stf:300,lc:2000});
  expect(n.why).toBe('deslizar'); expect(n.count).toBeGreaterThan(n.mats); expect(n.angle).toBeLessThan(90);
  // 900 kg, 0,8 g, atrito 0,3: conta feita à mão.
  expect(n.ways.find(w => w.push === 'brake')!.slide).toBeCloseTo(900 * 9.81 * .5 * 1.25 / (2 * .3 * Math.sin(n.angle * Math.PI / 180) * 3000),5);
});

const pace = {road:1,stop:1,km:1,roads:0,stops:0,trips:0}, depot = {lat:38.72,lon:-9.14};
const order = (i: number, lat: number, lon: number, more: Partial<Order> = {}): Order => ({id:'o' + i,number:'E' + i,name:'Cliente ' + i,phone:'',address:`${lat}, ${lon}`,date:'2026-05-04',from:'',to:'',service:10,note:'',lines:[{id:'l',goodsId:'g',qty:4}],loadId:'',source:'',...more});
const input = (orders: Order[], more: Partial<DayInput> = {}): DayInput => ({orders,vehicles:[VAN,{...VAN,id:'v2'}],goods:[good('g')],depot,start:'08:00',end:'18:00',pace,fuelPrice:1.6,kmCost:.2,hour:14,trips:2,...more});
function sound(x: DayInput) {
  const day = planDay(x), seen = [...day.trips.flatMap(t => t.stops.map(s => s.orderId)),...day.out.map(o => o.orderId)];
  expect(seen.sort()).toEqual(x.orders.map(o => o.id).sort());
  for (const t of day.trips) for (const s of t.stops) { const o = x.orders.find(q => q.id === s.orderId)!; if (o.to) expect(s.eta - s.wait).toBeLessThanOrEqual(toMin(o.to)! + 1); if (o.from) expect(s.eta).toBeGreaterThanOrEqual(toMin(o.from)!); }
  for (const id of new Set(day.trips.map(t => t.vehicleId))) { const mine = day.trips.filter(t => t.vehicleId === id).sort((a,b) => a.start - b.start); mine.slice(1).forEach((t,i) => expect(t.start).toBeGreaterThanOrEqual(mine[i].back)); expect(mine.at(-1)!.back).toBeLessThanOrEqual(toMin(x.end)! + 1); }
  return day;
}
test('o dia: entregas vizinhas vão juntas num só veículo',() => {
  const day = sound(input([order(1,38.73,-9.15),order(2,38.74,-9.16),order(3,38.735,-9.13),order(4,38.71,-9.12)]));
  expect(day.trips).toHaveLength(1); expect(day.out).toHaveLength(0);
});
test('o dia: cumpre janelas e diz o que não dá e porquê',() => {
  const day = sound(input([order(1,38.73,-9.15,{from:'14:00',to:'15:00'}),order(2,38.9,-9.05,{from:'08:00',to:'10:00'}),order(3,41.15,-8.61,{to:'08:30'}),order(4,38.7,-9.2,{lines:[{id:'l',goodsId:'enorme',qty:1}]})],{goods:[good('g'),good('enorme',{l:600})]}));
  expect(Object.fromEntries(day.out.map(o => [o.orderId,o.reason]))).toEqual({o3:'A hora pedida não dá tempo para lá chegar',o4:'Não cabe numa só viagem em nenhum veículo'});
});
test('o dia: muita carga usa mais viagens e o que é frio só vai em quem tem frio',() => {
  const cold: Vehicle = {...VAN,id:'frio',temp:'fresco'}, goods = [good('g',{l:120,w:80,h:150,weight:200,maxTop:0}),good('peixe',{temp:'fresco'})];
  const day = sound(input([...Array.from({length:6},(_,i) => order(i,38.72 + i * .01,-9.14)),order(9,38.75,-9.1,{lines:[{id:'l',goodsId:'peixe',qty:5}]})],{goods,vehicles:[VAN,cold],trips:3}));
  expect(day.trips.find(t => t.stops.some(s => s.orderId === 'o9'))!.vehicleId).toBe('frio'); expect(day.trips.length).toBeGreaterThan(2);
});
test('aprende com o real só quando há amostras que cheguem',() => {
  const at = (m: number) => new Date(Date.UTC(2026,4,4,8,m)).toISOString();
  const real = (n: number) => load({left:at(0),km:100,realKm:110,stops:Array.from({length:n},(_,i) => ({id:'s' + i,name:'',address:'',drive:10,service:10,arrived:at(i * 35 + 15),left:at(i * 35 + 35)}))});
  expect(learn([real(2)])).toMatchObject({road:1,stop:1,roads:2});
  expect(learn([real(6)])).toMatchObject({road:1.5,stop:2,km:1}); expect(learn(Array(5).fill(real(1))).km).toBe(1.1);
  expect(toTime(485)).toBe('08:05'); expect(roadMinutes(5)).toBeLessThan(roadMinutes(30));
});
