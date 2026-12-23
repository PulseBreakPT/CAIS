import {expect, test} from 'vitest';
import {readPlace, tour, walk, whereTo, moveHints, LAYOUT} from '../src/cargo/aisles';
import {outsource, parcelOf, quote, quotes} from '../src/cargo/carriers';
import {loose, troubles} from '../src/cargo/claims';
import {accuracy, learn, roadRate, stopRate} from '../src/cargo/clock';
import {planDay} from '../src/cargo/day';
import {hoursOf, shiftOf, wouldBreak, type Shift} from '../src/cargo/hours';
import {liveOf, type World} from '../src/cargo/live';
import {withWaits} from '../src/cargo/places';
import {outcome} from '../src/cargo/receipts';
import {planWeek} from '../src/cargo/week';
import type {Carrier, Claim, Goods, Load, Move, Order, Place, Receipt, Stop} from '../src/cargo/types';
import {seed} from '../src/data/seed';

const {vehicles,goods,loads} = seed('2026-01-05'), van = vehicles.find(v => v.id === 'v3')!, truck = vehicles.find(v => v.id === 'v6')!, map = new Map(goods.map(g => [g.id,g]));
const depot = {lat:38.75,lon:-9.15}, pace = learn([]), world: World = {depot,pace,places:[],end:'18:00'};
const load = (id: string, more: Partial<Load> = {}): Load => ({...loads[0],id,number:id,plan:null,...more}), stop = (id: string, more: Partial<Stop> = {}): Stop => ({id,name:id,address:'38.76, -9.16',...more});
const day0 = Math.round(Date.parse('2026-01-05T12:00:00Z') / 864e5) * 1440, shift = (n: number, from: number, to: number, drive: number, heavy = true): Shift => ({loadId:'x' + n,date:new Date(Date.parse('2026-01-05T12:00:00Z') + n * 864e5).toISOString().slice(0,10),from:day0 + n * 1440 + from,to:day0 + n * 1440 + to,drive,heavy,real:true});
const order = (id: string, address: string, more: Partial<Order> = {}): Order => ({id,number:id,name:id,phone:'',address,date:'2026-01-05',from:'',to:'',service:null,note:'',loadId:'',source:'',lines:[{id:'l',goodsId:'g4',qty:6}],...more});

test('horas: limites de um dia, da semana e de duas semanas',() => {
  const ok = hoursOf([0,1,2,3,4].map(n => shift(n,480,1080,420)),'2026-01-07');
  expect(ok.week).toBe(2100); expect(ok.alerts).toEqual([]); expect(ok.days[0]).toMatchObject({from:480,to:1080,drive:420});
  const long = hoursOf([0,1,2].map(n => shift(n,480,1140,570)),'2026-01-05');
  expect(long.long).toBe(3); expect(long.alerts[0]).toMatchObject({level:'over',date:'2026-01-07'});
  expect(hoursOf([shift(0,300,1100,620)],'2026-01-05').alerts[0].text).toContain('10 h 20');
  const two = hoursOf([...[0,1,2,3,4].map(n => shift(n,420,1080,560)),...[7,8,9,10,11].map(n => shift(n,420,1080,540))],'2026-01-12');
  expect(two.fortnight).toBe(5500); expect(two.alerts.some(a => a.level === 'over' && a.text.includes('90 h'))).toBe(true);
});
test('horas: descansos e ligeiros',() => {
  const short = hoursOf([shift(0,480,1380,400),shift(1,420,1000,300)],'2026-01-05');
  expect(short.alerts).toEqual([{level:'over',date:'2026-01-06',text:expect.stringContaining('Só 8 h')}]);
  expect(hoursOf([shift(0,480,1320,400),shift(1,480,1000,300)],'2026-01-05').alerts[0]).toMatchObject({level:'near'});
  expect(hoursOf([0,1,2,3,4,5,6].map(n => shift(n,480,900,200)),'2026-01-05').alerts.some(a => a.text.includes('seis dias'))).toBe(true);
  expect(hoursOf([0,1,2,3,4,5].map(n => shift(n,480,900,200)),'2026-01-05').alerts).toEqual([]);
  expect(hoursOf([0,1,2].map(n => shift(n,480,1300,700,false)),'2026-01-05').alerts).toEqual([]);
  expect(wouldBreak([0,1,2,3,4].map(n => shift(n,360,1000,595)),[shift(5,360,1000,500)]).some(a => a.text.includes('56 h'))).toBe(true);
  expect(wouldBreak([],[shift(0,480,900,300)])).toEqual([]);
});
test('horas: de uma carga, o real e o previsto; as pausas não contam',() => {
  const real = load('r',{left:'2026-01-05T08:00:00Z',back:'2026-01-05T16:00:00Z',state:'done',stops:[stop('a',{arrived:'2026-01-05T13:15:00Z',left:'2026-01-05T14:00:00Z'})]}), s = shiftOf(world,real,truck)!;
  expect(s).toMatchObject({drive:315 - 45 + 120,heavy:true,real:true,from:day0 + 480,to:day0 + 960});
  const plan = shiftOf(world,load('p',{start:'09:00',date:'2026-01-06'}),van)!; expect(plan.real).toBe(false); expect(plan.from).toBe(day0 + 1440 + 540); expect(plan.drive).toBeGreaterThan(20);
});
test('aprende por hora do dia e por tamanho, e mede quanto melhora',() => {
  const make = (d: number): Load => load('t' + d,{date:`2026-01-${String(d).padStart(2,'0')}`,left:`2026-01-${String(d).padStart(2,'0')}T08:00:00Z`,lines:[{id:'1',goodsId:'g4',qty:4,stopId:'a'},{id:'2',goodsId:'g4',qty:40,stopId:'b'}],
    stops:[stop('a',{drive:20,service:10,arrived:`2026-01-${String(d).padStart(2,'0')}T08:40:00Z`,left:`2026-01-${String(d).padStart(2,'0')}T08:50:00Z`}),stop('b',{drive:20,service:30,arrived:`2026-01-${String(d).padStart(2,'0')}T09:30:00Z`,left:`2026-01-${String(d).padStart(2,'0')}T10:30:00Z`})]});
  const p = learn([5,6,7,8,9].map(make)); expect(roadRate(p,500)).toBe(2); expect(roadRate(p,1000)).toBe(p.road); expect(stopRate(p,4)).toBe(1); expect(stopRate(p,40)).toBe(2);
  const a = accuracy([5,6,7,8,9,12,13].map(make))!; expect(a.raw).toBeGreaterThan(15); expect(a.learned).toBeLessThan(3);
  expect(accuracy([make(5)])).toBeNull();
});
test('espera do local: aprende-se e não se conta duas vezes',() => {
  const place: Place = {id:'p',name:'Loja',address:'38.76, -9.16',phone:'',gate:null,long:null,heavy:null,dock:false,floors:0,lift:false,code:'',wait:null,note:''}, visit = (hold?: number): Load => load('v',{stops:[stop('Loja',{service:10 + (hold ?? 0),hold,arrived:'2026-01-05T09:00:00Z',left:'2026-01-05T09:30:00Z'})]});
  expect(withWaits([place],[visit(),visit(),visit()])[0].wait).toBe(20); expect(withWaits([place],[visit(20),visit(20),visit(20)])[0].wait).toBe(20); expect(withWaits([place],[visit()])[0].wait).toBeNull();
});
test('a posição partilhada acerta a hora de chegada, enquanto é recente',() => {
  const far = load('g',{state:'out',left:'2026-01-05T09:00:00Z',stops:[stop('a',{address:'39.20, -9.15',eta:'10:00'})]}), blind = liveOf(world,far,van,560), fix = {spot:{lat:39.18,lon:-9.15},at:'2026-01-05T09:18:00Z'}, near = liveOf(world,far,van,560,fix);
  expect(near.gps).toBe(true); expect(near.next[0].eta).toBeLessThan(blind.next[0].eta); expect(liveOf(world,far,van,620,fix).gps).toBeUndefined();
});
test('semana: junta entregas vizinhas e nunca antecipa',() => {
  const list = [order('a','38.90, -9.05'),order('b','38.91, -9.05',{date:'2026-01-06'}),order('c','38.60, -9.10',{date:'2026-01-06'}),order('d','38.61, -9.10',{date:'2026-01-07'}),order('e','38.92, -9.06',{date:'2026-01-05',last:'2026-01-05'})];
  const input = {orders:list,days:['2026-01-05','2026-01-06','2026-01-07'].map(date => ({date,vehicles:[van]})),goods,depot,start:'08:00',end:'18:00',pace,fuelPrice:1.6,kmCost:.2,hour:14,trips:2,budget:250}, w = planWeek({...input,slack:2});
  expect(w.after.cost).toBeLessThan(w.before.cost); expect(w.after.trips).toBeLessThan(w.before.trips); expect(w.moved.length).toBeGreaterThan(0); expect(w.moved.every(m => m.to > m.from)).toBe(true); expect(w.moved.some(m => m.orderId === 'e')).toBe(false);
  expect(w.days.flatMap(d => d.orders).sort()).toEqual(['a','b','c','d','e']); expect(planWeek({...input,slack:0}).moved).toEqual([]);
},20000);
const carrier = (more: Partial<Carrier> = {}): Carrier => ({id:'t',name:'Rápida',phone:'',email:'',base:5,kg:.1,m3:0,pallet:0,km:0,min:9,fuel:10,maxKg:500,maxKm:null,days:1,adr:false,cold:false,note:'',...more});
test('transportadoras: preço, limites e voltas que compensa entregar',() => {
  const o = order('a','39.70, -8.80'), p = parcelOf(o,map,depot), g = map.get('g4')!; expect(p.kg).toBe(g.weight * 6); expect(quote(carrier(),{...p,kg:10}).price).toBe(9.9); expect(quote(carrier(),{...p,kg:100}).price).toBe(16.5);
  expect(quote(carrier(),{...p,kg:600}).no).toContain('500 kg'); expect(quote(carrier(),{...p,cold:true}).no).toContain('frio'); expect(quote(carrier({km:1}),{...p,km:null}).no).toContain('distância'); expect(quotes([carrier({base:50}),carrier({id:'u'})],p)[0].carrier.id).toBe('u');
  const day = planDay({orders:[o],vehicles:[van],goods,depot,start:'08:00',end:'19:00',pace,fuelPrice:1.6,kmCost:.2,hour:14,trips:1},400), s = outsource(day,new Map([[o.id,o]]),map,depot,[carrier()]); expect(s[0].saves).toBeGreaterThan(20); expect(outsource(day,new Map([[o.id,o]]),map,depot,[carrier({maxKg:1})])).toEqual([]);
});
test('armazém: lugares, caminho certo e onde arrumar',() => {
  const m = LAYOUT, p = readPlace('B-12',m)!; expect(p).toMatchObject({aisle:1,bay:6,side:1,x:4}); expect(readPlace('b3-2',m)).toMatchObject({aisle:1,bay:2,side:-1}); expect(readPlace('Z-1',m)).toBeNull(); expect(readPlace('A-99',m)).toBeNull();
  expect(walk(m,readPlace('A-19',m)!,readPlace('B-19',m)!)).toBeCloseTo(4 + 1.2); expect(walk({...m,back:false},readPlace('A-19',m)!,readPlace('B-19',m)!)).toBeCloseTo(4 + 2 * 11.4);
  const spots = ['C-19','A-1','B-20','A-19',undefined,'C-1'], t = tour(spots,m); expect([...t.order].sort()).toEqual([0,1,2,3,5]); expect(t.lost).toEqual([4]);
  let best = Infinity; const pts = [0,1,2,3,5].map(i => readPlace(spots[i],m)!), dock = {x:m.dock * m.gap,y:-2,aisle:-1}, turn = (done: number[]) => { if (done.length === 5) { let s = 0, a = dock; for (const i of done) { s += walk(m,a,pts[i]); a = pts[i]; } best = Math.min(best,s + walk(m,a,dock)); } else for (let i = 0; i < 5; i++) if (!done.includes(i)) turn([...done,i]); }; turn([]); expect(t.metres).toBeCloseTo(best);
  const many = tour(Array.from({length:18},(_,i) => 'ABC'[i % 3] + '-' + (i + 1)),m); expect(many.order.length).toBe(18); expect(many.metres).toBeLessThan(100);
  const food: Goods = {...goods[3],id:'f',family:'alimentos',spot:'B-1'}, chem: Goods = {...goods[3],id:'q',family:'quimicos',spot:''}; expect(whereTo(chem,[food],m).every(s => !/^B-[1-6]$/.test(s))).toBe(true); expect(whereTo({...chem,spot:'A-7'},[food],m)).toEqual(['A-7']);
  const hot: Goods = {...goods[3],id:'h',spot:'C-20'}, cold: Goods = {...goods[3],id:'k',spot:'B-1'}, moves = Array.from({length:12},(_,i): Move => ({id:'m' + i,at:new Date().toISOString(),goodsId:'h',delta:-1,after:0,why:'saida',by:'',note:'',loadId:'c' + i})); expect(moveHints([hot,cold],moves,m,new Date(Date.now() - 30 * 864e5).toISOString())[0]).toMatchObject({goods:{id:'h'}}); expect(moveHints([hot,cold],[],m,'2026-01-01')).toEqual([]);
});
test('receção: só o que está bom entra, e as falhas ficam ditas',() => {
  const line = (id: string, goodsId: string, want: number, got: number | null, bad = 0, code = '') => ({id,goodsId,want,got,bad,note:'',code,until:'',spot:''}), r: Receipt = {id:'r',number:'R001',date:'2026-01-05',supplier:'',doc:'',done:'',by:'',note:'',lines:[line('1','g4',10,9,2,'L1'),line('2','g3',5,5),line('3','g5',5,null),line('4','g3',2,3)]}, o = outcome(r,map);
  expect(o.stock).toEqual([{goodsId:'g4',qty:7},{goodsId:'g3',qty:8}]); expect(o.lots).toEqual([{goodsId:'g4',code:'L1',until:'',qty:7}]); expect(o.faults.map(f => [f.line.id,f.missing,f.extra,f.bad])).toEqual([['1',1,0,2],['4',0,1,0]]);
});
test('reclamações: por tratar e o que dá mais problemas',() => {
  const mine = load('c',{name:'Volta das 08:30',state:'done',lines:[{id:'n',goodsId:'g4',qty:10,stopId:'a'}],stops:[stop('a',{proof:{at:'2026-01-05T10:00:00Z',by:'Rita',signature:'',photos:['f'],note:'',issues:[{lineId:'n',qty:2,why:'danificado'}]}})]}), free = loose([mine],[],'2026-01-01'); expect(free[0].draft).toMatchObject({goodsId:'g4',qty:2,why:'danificado',photos:['f']});
  const claim: Claim = {...free[0].draft,id:'x',number:'R001',at:'2026-01-05T11:00:00Z',by:'',from:'cliente',where:'estrada',cost:30,end:'credito',closed:'2026-01-07T11:00:00Z',result:''}; expect(loose([mine],[claim],'2026-01-01')).toEqual([]);
  const t = troubles([claim],[mine,{...mine,id:'d',name:'Volta das 14:00'}],goods,'2026-01-01'); expect(t.goods[0]).toMatchObject({qty:2,sent:20,rate:10,cost:30}); expect(t.routes).toHaveLength(1); expect(t.routes[0].sent).toBe(20); expect(t.days).toBe(2); expect(troubles([{...claim,end:'recusada'}],[mine],goods,'2026-01-01').goods).toEqual([]);
});
