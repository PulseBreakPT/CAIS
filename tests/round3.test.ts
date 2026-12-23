import {expect, test} from 'vitest';
import {adrOf, clash, guessCat, points} from '../src/cargo/adr';
import {hold} from '../src/cargo/checks';
import {learn} from '../src/cargo/clock';
import {deckOf, onDeck, packBoth, trailerOf} from '../src/cargo/decks';
import {planDay} from '../src/cargo/day';
import {assignDoors, slotClash} from '../src/cargo/docks';
import {camera, outlines, seenFromDoor} from '../src/cargo/door';
import {chain, liveOf, replan, takeover, urgent, type World} from '../src/cargo/live';
import {allocate, reserve} from '../src/cargo/lots';
import {axleLoad, inspect, pack} from '../src/cargo/pack';
import {barred, placeOf, waitsAt} from '../src/cargo/places';
import {allNotices} from '../src/cargo/plan';
import {outside, spotKey, type Roads} from '../src/cargo/roads';
import {dueDays, isHoliday, runsOn} from '../src/cargo/routines';
import {solve} from '../src/cargo/solve';
import {burnOf, trueCost} from '../src/cargo/spend';
import {aloud, hear} from '../src/cargo/voice';
import type {Adr, Check, Expense, Goods, Load, Lot, Order, Place, Placed, Routine, Slot, Unit, Vehicle} from '../src/cargo/types';
import {seed} from '../src/data/seed';

const {vehicles,goods,loads} = seed('2026-01-05'), truck = vehicles.find(v => v.id === 'v6')!, van = vehicles.find(v => v.id === 'v3')!, map = new Map(goods.map(g => [g.id,g]));
const adr = (label: string, more: Partial<Adr> = {}): Adr => ({un:'1000',name:'',label,sub:[],group:'II',cat:guessCat(label,'II'),qty:20,...more});
const box = (id: string, more: Partial<Unit> = {}): Unit => ({key:id,goodsId:id,name:id,stopId:'s',stop:0,l:60,w:40,h:40,weight:20,maxTop:null,turn:true,tip:false,family:'geral',...more});
const g = (id: string, more: Partial<Goods> = {}): Goods => ({...goods[3],id,name:id,code:id,...more});

test('ADR: carga em comum, alimentos e quantidades limitadas',() => {
  expect(clash({adr:adr('3')},{adr:adr('8')})).toBe('');
  expect(clash({adr:adr('1.1' as string)},{adr:adr('3')})).toContain('7.5.2.1');
  expect(clash({adr:adr('1.4S')},{adr:adr('3')})).toBe('');
  expect(clash({adr:adr('1.4')},{adr:adr('9',{un:'3268'})})).toBe(''); expect(clash({adr:adr('1.4')},{adr:adr('9',{un:'3480'})})).not.toBe('');
  expect(clash({adr:adr('5.2',{sub:['1']})},{adr:adr('5.2')})).toBe(''); expect(clash({adr:adr('4.1',{sub:['1']})},{adr:adr('4.1')})).not.toBe('');
  expect(clash({adr:adr('6.1')},{family:'alimentos'})).toContain('7.5.4'); expect(clash({adr:adr('6.1',{lq:true})},{family:'alimentos'})).toBe(''); expect(clash({family:'alimentos'},{adr:adr('9',{un:'3480'})})).toBe('');
  expect(clash({adr:adr('3',{lq:true})},{adr:adr('1.1')})).toContain('7.5.2.4'); expect(clash({adr:adr('3',{lq:true})},{adr:adr('1.4')})).toBe('');
});
test('ADR: pontos do 1.1.3.6 na unidade de transporte',() => {
  expect(points(adr('3',{cat:2}),10)).toBe(600); expect(points(adr('2.3',{cat:1,un:'1017',qty:50}))).toBe(1000); expect(points(adr('2.3',{cat:1,qty:20}))).toBe(1000); expect(points(adr('7',{cat:0,qty:0}))).toBe(Infinity); expect(points(adr('3',{lq:true}),99)).toBe(0);
  const cat = new Map([['a',g('a',{adr:adr('3',{cat:2})})],['b',g('b',{adr:adr('8',{cat:3,qty:25})})],['p',g('p',{build:[{goodsId:'a',x:0,y:0,z:0,axes:[0,1,2]},{goodsId:'a',x:0,y:0,z:0,axes:[0,1,2]}]})]]);
  const sum = (lines: [string,number][]) => adrOf({lines:lines.map(([goodsId,qty]) => ({goodsId,qty}))},cat)!;
  expect(sum([['a',12],['b',11]])).toMatchObject({points:995,full:false}); expect(sum([['a',12],['b',12]])).toMatchObject({points:1020,full:true}); expect(sum([['p',3]]).points).toBe(360);
});
test('ADR: o que não pode ir junto fica de fora, e com reboque vai na outra caixa',() => {
  const units = [...Array.from({length:6},(_,i) => box('a' + i,{goodsId:'a',family:'alimentos'})),...Array.from({length:3},(_,i) => box('t' + i,{goodsId:'t',adr:adr('6.1')}))];
  const alone = pack({vehicle:van,units,tries:8}); expect(alone.left.map(x => x.reason)).toEqual(['adr','adr','adr']);
  const both = packBoth({vehicle:{...truck,trailer:TRAILER},units,tries:8}); expect(both.left).toHaveLength(0); expect(new Set(both.placed.filter(b => b.goodsId === 't').map(b => b.deck ?? 0)).size).toBe(1); expect(both.placed.find(b => b.goodsId === 't')!.deck ?? 0).not.toBe(both.placed.find(b => b.goodsId === 'a')!.deck ?? 0);
});
const TRAILER = {plate:'',l:600,w:245,h:250,payload:6000,doorW:0,doorH:0,front:{x:-180,tare:150,max:1000},rear:{x:340,tare:2850,max:9000},centre:true,hitch:830};
test('reboque: enche as duas caixas e o engate pesa no camião',() => {
  const v: Vehicle = {...truck,trailer:TRAILER,train:20000}, units = Array.from({length:26},(_,i) => box('p' + i,{goodsId:'p',l:120,w:80,h:150,weight:300,maxTop:0,stop:i % 2}));
  const r = packBoth({vehicle:v,units}); expect(r.left).toHaveLength(0); expect(onDeck(r.placed,1).length).toBeGreaterThan(0);
  for (const d of [0,1] as const) { const mine = onDeck(r.placed,d), at = deckOf(v,d,r.placed); mine.forEach(b => expect(inspect(b,mine,at).reason).toBe('')); expect(mine.reduce((s,b) => s + b.weight,0)).toBeLessThanOrEqual(at.payload); }
  const s = axleLoad(onDeck(r.placed,1),trailerOf(v)).front.total, bare = axleLoad(onDeck(r.placed,0),v), full = axleLoad(onDeck(r.placed,0),deckOf(v,0,r.placed));
  expect(full.front.total + full.rear.total).toBeCloseTo(bare.front.total + bare.rear.total + s,3); expect(full.rear.total - bare.rear.total).toBeCloseTo(s * (830 - v.front.x) / (v.rear.x - v.front.x),3); expect(full.front.total).toBeLessThan(bare.front.total);
  expect(allNotices(r.placed,{...v,train:9000})[0].title).toContain('Conjunto');
},20000);
test('planos à escolha: três, todos completos e válidos',() => {
  const load = loads[0], v = vehicles.find(x => x.id === load.vehicleId)!, list = solve({type:'options',load,vehicle:v,goods});
  expect(list.map(o => o.style)).toEqual(['cheio','facil','estavel']);
  for (const o of list) { expect(o.left).toBe(0); o.plan.placed.forEach(b => expect(inspect(b,o.plan.placed,v).reason).toBe('')); }
  const [full,easy,firm] = list; expect(full.free).toBeGreaterThanOrEqual(Math.max(easy.free,firm.free) - .01); expect(firm.high).toBeLessThanOrEqual(Math.min(full.high,easy.high) + .01); expect(easy.reach).toBeLessThanOrEqual(full.reach);
},30000);
const order = (id: string, address: string, more: Partial<Order> = {}): Order => ({id,number:id,name:id,phone:'',address,date:'2026-01-05',from:'',to:'',service:null,note:'',lines:[{id:'l',goodsId:'g4',qty:5}],loadId:'',source:'',...more});
const depot = {lat:38.792,lon:-9.105}, A = '38.80000, -9.20000', B = '38.70000, -9.15000', base = {goods,depot,start:'08:00',end:'18:00',pace:learn([]),fuelPrice:1.6,kmCost:.2,hour:14,trips:1};
test('estradas reais e fichas do local mandam no plano do dia',() => {
  const pts = [depot,{lat:38.8,lon:-9.2},{lat:38.7,lon:-9.15}].map(spotKey), roads: Roads = {points:pts,limits:true,km:[[0,40,20],[40,0,30],[20,30,0]],min:[[0,50,25],[50,0,35],[25,35,0]]}, blocked: Roads = {...roads,km:[[0,null,20],[null,0,null],[20,null,0]],min:[[0,null,25],[null,0,null],[25,null,0]]};
  const one = planDay({...base,orders:[order('a',A),order('b',B)],vehicles:[van],roads:{v3:roads}},1500); expect(one.km).toBe(90); expect(one.road).toBe('all');
  const two = planDay({...base,orders:[order('a',A)],vehicles:[van],roads:{v3:blocked}},800); expect(two.out[0].reason).toContain('pontes baixas');
  const low: Place = {id:'p',name:'a',address:A,phone:'',gate:240,long:null,heavy:null,dock:false,floors:2,lift:false,code:'12',wait:30,note:''}, van1 = vehicles.find(v => v.id === 'v1')!;
  const three = planDay({...base,orders:[order('a',A)],vehicles:[truck,van1],places:[low]},1500); expect(three.trips[0].vehicleId).toBe('v1'); expect(three.trips[0].stops[0].service).toBeGreaterThan(40);
  expect(planDay({...base,orders:[order('a',A)],vehicles:[truck],places:[low]},800).out[0].reason).toContain('portão');
  expect(barred(low,truck)).toContain('2,4 m'); expect(placeOf([low],{name:'outro',address:'38.80010, -9.20010'})?.id).toBe('p'); expect(placeOf([low],{name:'A',address:''})?.id).toBe('p'); expect(placeOf([low],{name:'x',address:B})).toBeUndefined();
  expect(outside({...truck,trailer:TRAILER}).long).toBeGreaterThan(15); expect(outside(van).tall).toBeCloseTo(2.57,1);
  const seen = {arrived:'2026-01-05T10:00:00Z',left:'2026-01-05T10:40:00Z',service:15,id:'s',name:'a',address:A}; expect(waitsAt(low,[low],[{stops:[seen,seen,seen]} as unknown as Load])).toEqual({visits:3,wait:25});
},20000);
test('dia com ADR: não junta duas cargas perigosas numa volta se houver outra maneira',() => {
  const cat = [...goods,g('x',{adr:adr('3',{cat:2,qty:20})})], o = (id: string, at: string) => order(id,at,{lines:[{id:'l',goodsId:'x',qty:10}]});
  const r = planDay({...base,goods:cat,trips:2,orders:[o('a',A),o('b',B)],vehicles:[van]},2500); expect(r.trips).toHaveLength(2); expect(r.trips.map(t => t.adr)).toEqual([600,600]);
},20000);
const world: World = {depot,pace:learn([]),places:[],end:'18:00'};
const run = (more: Partial<Load> = {}): Load => ({...loads[0],state:'out',vehicleId:'v3',left:'2026-01-05T09:00:00Z',plan:null,lines:[{id:'n1',goodsId:'g4',qty:4,stopId:'a'},{id:'n2',goodsId:'g4',qty:4,stopId:'b'}],stops:[{id:'a',name:'A',address:A,eta:'09:25',to:'12:00'},{id:'b',name:'B',address:B,eta:'10:15',to:'10:40'}],...more});
test('acompanhar: horas novas pelo que o motorista já marcou',() => {
  const ok = liveOf(world,run(),van,9 * 60 + 5); expect(ok.state).not.toBe('waiting'); expect(ok.next).toHaveLength(2); expect(ok.done).toBe(0);
  const late = liveOf(world,run(),van,11 * 60); expect(late.state).toBe('risk'); expect(late.next[0].eta).toBeGreaterThanOrEqual(11 * 60); expect(late.next[1].miss).toBeGreaterThan(0);
  const proof = {at:'',by:'x',signature:'',photos:[],note:'',issues:[]}, back = liveOf(world,run({stops:run().stops.map(s => ({...s,proof,arrived:'2026-01-05T09:20:00Z',left:'2026-01-05T09:30:00Z'}))}),van,600); expect(back.state).toBe('back');
  const here = liveOf(world,run({stops:run().stops.map((s,i) => i ? s : {...s,arrived:'2026-01-05T09:20:00Z'})}),van,9 * 60 + 22); expect(here.at).toBe('stop'); expect(here.last).toContain('09:20'); expect(here.next[0].eta).toBe(560);
});
test('refazer: muda a ordem quando salva uma hora marcada e diz quem avisar',() => {
  const l = run({stops:[{id:'a',name:'A',address:A,eta:'09:25'},{id:'b',name:'B',address:B,eta:'10:15',to:'10:40'}]}), r = replan(world,l,van,9 * 60 + 40,40);
  expect(r.same.warn.some(w => w.stop.id === 'b' && w.miss > 0)).toBe(true); expect(r.better!.stops.map(s => s.id)).toEqual(['b','a']); expect(r.better!.next[0].miss).toBe(0);
  const away = takeover(world,l,truck,map,600,{lat:38.8,lon:-9.2}); expect(away.fits).toBe(true); expect(away.plan.next[0].eta).toBeGreaterThan(away.meet); expect(away.stops).toHaveLength(2);
  const best = urgent(() => world,order('u','38.79000, -9.10000',{to:'12:00'}),[{load:l,v:van}],map,9 * 60 + 5); expect(best[0].room).toBe(true); expect(best[0].plan.stops.map(s => s.id)).toContain('urgente');
  expect(chain(world,l,van,l.stops,{spot:depot,at:540},0).next[0].eta).toBeGreaterThan(chain(world,l,van,l.stops,{spot:depot,at:540}).next[0].eta);
},20000);
test('voltas fixas: dias certos, quinzenas, feriados e sem repetir',() => {
  const r: Routine = {id:'r',name:'',days:[1,3],every:1,since:'2026-01-01',until:'',holidays:true,on:true,last:'',vehicleId:'',driverId:'',start:'',stops:[],lines:[]};
  expect(dueDays(r,'2026-01-05')).toEqual(['2026-01-05','2026-01-07','2026-01-12']); expect(dueDays({...r,last:'2026-01-07'},'2026-01-05')).toEqual(['2026-01-12']);
  expect(dueDays({...r,every:2,since:'2026-01-05'},'2026-01-05',14)).toEqual(['2026-01-05','2026-01-07','2026-01-19']);
  expect(['2026-04-03','2026-04-05','2026-06-04','2026-12-25','2027-03-26'].every(isHoliday)).toBe(true); expect(isHoliday('2026-04-06')).toBe(false); expect(runsOn({...r,days:[5]},'2026-04-03')).toBe(false);
});
test('portas do cais: sem sobreposições e a tempo da saída',() => {
  const l = (id: string, start: string, vehicleId = id): Load => ({...loads[0],id,number:id,vehicleId,date:'2026-01-05',start,state:'prep',lines:[{id:'n',goodsId:'g4',qty:40,stopId:'s'}]}), list = [l('a','09:00'),l('b','09:00'),l('c','09:00'),l('d','')]; let n = 0;
  const {made,left} = assignDoors('2026-01-05',list,[{id:'1'},{id:'2'}],[],'07:00',() => 'x' + ++n,''); expect(left).toHaveLength(0); expect(made).toHaveLength(4);
  made.forEach(s => expect(slotClash(s,made,list)).toBe('')); expect(made.filter(s => s.loadId !== 'd').every(s => s.to <= '08:50')).toBe(true);
  const s: Slot = {...made[0],id:'n'}; expect(slotClash(s,made,list)).toContain('ocupada'); expect(slotClash({...s,doorId:'9'},made,list)).toContain('outra porta'); expect(slotClash({...s,doorId:'9',loadId:'',to:s.from},made,list)).not.toBe('');
});
test('lotes: sai primeiro o que acaba primeiro, o que passou não sai',() => {
  const lot = (id: string, until: string, qty: number): Lot => ({id,goodsId:'g4',code:id,until,qty,got:qty,at:'',note:''}), lots = [lot('c','2026-03-01',10),lot('a','2026-01-01',5),lot('b','2026-02-01',3)], l = (id: string, date: string): Load => ({...loads[0],id,number:id,date,plan:null,stops:[{id:'s1',name:'',address:''},{id:'s2',name:'',address:''}],lines:[{id:'1',goodsId:'g4',qty:2,stopId:'s1'},{id:'2',goodsId:'g4',qty:4,stopId:'s2'}]});
  expect(allocate(l('x','2026-01-05'),lots,map,'2026-01-05').uses.map(u => [u.lotId,u.stopId,u.qty])).toEqual([['b','s1',2],['b','s2',1],['c','s2',3]]);
  expect(reserve(l('y','2026-01-06'),[l('x','2026-01-05'),l('y','2026-01-06')],lots,map,'2026-01-05')).toMatchObject({uses:[{lotId:'c',qty:2},{lotId:'c',qty:4}],loose:[]}); expect(allocate(l('x','2026-01-05'),[lots[1]],map,'2026-01-05').loose[0]).toMatchObject({qty:2,expired:5});
});
test('verificação: o problema grave segura o veículo até ser resolvido',() => {
  const c = (grade: 'ok' | 'serious', more: Partial<Check> = {}): Check => ({id:'1',at:'2',by:'',vehicleId:'v3',loadId:'x',odo:null,items:[{id:'p',name:'Pneus: piso',grade,note:'corte'}],...more});
  const l = {id:'x',vehicleId:'v3'}; expect(hold(l,[],true)).toBe('missing'); expect(hold(l,[],false)).toBe(''); expect(hold(l,[c('ok')],true)).toBe(''); expect(hold({...l,id:'y'},[c('serious')],false)).toBe('Pneus (corte)'); expect(hold(l,[c('serious',{fixed:{at:'',by:'',note:''}})],true)).toBe('');
});
test('combustível: consumo de cheio a cheio e custo verdadeiro',() => {
  const e = (odo: number | null, litres: number, full = true, more: Partial<Expense> = {}): Expense => ({id:String(odo),date:'2026-01-0' + (odo ? odo % 9 : 1),kind:'fuel',vehicleId:'v3',loadId:'',amount:litres * 1.5,litres,odo,full,note:'',by:'',...more});
  const list = [e(1000,60),e(1300,20,false),e(1500,30),e(2000,55)], b = burnOf('v3',list); expect(b).toMatchObject({l100:10.5,price:1.5,km:1000,fills:2}); expect(burnOf('v3',[e(1000,60),e(1010,50)]).l100).toBeNull();
  const cost = trueCost(run({km:80,realKm:100}),van,{fuelPrice:2,kmCost:.2,hour:0},[...list,e(null,0,false,{kind:'toll',amount:7,loadId:loads[0].id}),e(null,40,true,{loadId:loads[0].id})]); expect(cost.fuel).toBeCloseTo(15.75); expect(cost.total).toBeCloseTo(15.75 + 20 + 7);
});
test('voz: percebe as ordens e lê medidas por extenso',() => {
  expect(['Feito!','já está','não está cá','falta este','anterior','repete lá','onde é que vai','desliga a voz','batata'].map(hear)).toEqual(['done','done','missing','missing','back','repeat','how','stop',null]);
  expect(aloud('A 245 cm da cabina, 14 kg')).toBe('A 2 metros e 45 da cabina, 14 quilos'); expect(aloud('a 40 cm')).toBe('a 40 centímetros');
});
test('fotografia da porta: os contornos caem no sítio certo',() => {
  const v = {l:400,w:200,h:200} as Vehicle, f = 750, cx = 500, cy = 375, look = (x: number, y: number, z: number): [number,number] => [(x - 100) / (z + 300) * f + cx,(y - 100) / (z + 300) * f + cy], corners = [look(0,0,0),look(200,0,0),look(200,200,0),look(0,200,0)];
  const at = camera(corners,v,{w:1000,h:750})!; for (const [x,y,z] of [[0,0,0],[50,160,0],[100,100,200],[20,30,350]]) { const [a,b] = at(x,y,z)!, [c,d] = look(x,y,z); expect(a).toBeCloseTo(c,1); expect(b).toBeCloseTo(d,1); }
  const p = (key: string, x: number, y: number, z: number) => ({key,x,y,z,l:100,w:100,h:100} as Placed), all = [p('perto',300,0,0),p('tapado',150,0,0),p('fundo',0,100,0)], seen = seenFromDoor(all,v); expect(seen.map(s => s.box.key)).toEqual(['perto','fundo']);
  expect(outlines(seen,corners,v,{w:1000,h:750})[0].points[3][0]).toBeCloseTo(look(0,200,0)[0],1);
});
