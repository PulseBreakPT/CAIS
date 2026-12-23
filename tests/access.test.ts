import type {AddressInfo} from 'node:net';
import {createServer, type Server} from 'node:http';
import {afterAll, beforeAll, expect, test} from 'vitest';
import {openDb, type Db} from '../server/db';
import {isPrivate, pump, readUrl, seal, unseal} from '../server/woobzy';
import {seed} from '../src/data/seed';

const {vehicles,goods,loads} = seed('2026-01-05');
let db: Db, server: Server, roads: Server, woobzy: Server, base = '', wUrl = '', calls = 0, mode: 'ok' | 'review' | 'down' = 'ok';
const got: Record<string,any>[] = []; // eslint-disable-line
const port = (s: Server) => (s.address() as AddressInfo).port, body = async (r: AsyncIterable<unknown>) => { let t = ''; for await (const c of r) t += c; return t ? JSON.parse(t) : null; };
beforeAll(async () => {
  roads = createServer(async (req,res) => { const b = await body(req); calls += b.sources.length * b.targets.length; expect(b.costing_options.truck.height).toBe(3.4); res.end(JSON.stringify({sources_to_targets:b.sources.map((s: {lat: number}) => b.targets.map((t: {lat: number}) => t.lat === 9 ? {distance:null,time:null} : {distance:Math.abs(s.lat - t.lat) * 100,time:600}))})); }).listen(0);
  woobzy = createServer(async (req,res) => { if (req.headers.authorization !== 'Bearer ' + 'k'.repeat(30)) { res.statusCode = 404; return void res.end('{}'); } if (req.method === 'GET') return void res.end('{"service":"woobzy"}'); const b = await body(req); if (mode === 'down') { res.statusCode = 503; return void res.end('{}'); } got.push(b); res.end(JSON.stringify(mode === 'review' ? {result:'review',reason:'Falta receber artigos.'} : {result:'done'})); }).listen(0);
  process.env.ROADS_URL = `http://127.0.0.1:${port(roads)}`; process.env.CAIS_SECRET = 'segredo-so-para-testes'; process.env.CAIS_ALLOW_LOCAL = '1'; wUrl = `http://127.0.0.1:${port(woobzy)}/`;
  const {createApp} = await import('../server/app'); db = await openDb('','memory'); server = createApp(db).listen(0); base = `http://127.0.0.1:${port(server)}/api`;
},30000);
afterAll(async () => { for (const k of ['ROADS_URL','CAIS_SECRET','CAIS_ALLOW_LOCAL']) delete process.env[k]; server.close(); roads.close(); woobzy.close(); await db.close(); });
function person() { let cookie = ''; return async (path: string, data?: unknown, method = data === undefined ? 'GET' : 'POST') => { const r = await fetch(base + path,{method,headers:{...(data === undefined ? {} : {'Content-Type':'application/json'}),cookie},body:data === undefined ? undefined : JSON.stringify(data)}), set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]; return {status:r.status,data:await r.json() as any}; }; } // eslint-disable-line
const ana = person(), rui = person(), zé = person(), up = (kind: string, data: object, base = 0) => ({kind,id:(data as {id: string}).id,base,data});
const van = vehicles.find(v => v.id === 'v3')!, g = goods.find(x => !x.build)!, stop = (id: string, orderId?: string) => ({id,name:'Loja ' + id,address:'',...(orderId ? {orderId} : {})});
const mine = {...loads[0],id:'l1',number:'C1',vehicleId:van.id,driverId:'d1',state:'ready' as const,stops:[stop('s1','p-woobzy-enc7'),stop('s2')],lines:[{id:'a',goodsId:g.id,qty:3,stopId:'s1'},{id:'b',goodsId:g.id,qty:1,stopId:'s2'}],plan:null,before:4,photos:[]}, other = {...mine,id:'l2',number:'C2',driverId:'d2'};
const order = {id:'p-woobzy-enc7',number:'ENC-7',name:'Loja s1',phone:'',address:'',date:'2026-01-05',from:'',to:'',service:null,note:'',lines:[],loadId:'l1',source:'woobzy'};
const pull = async (p: ReturnType<typeof person>, changes: unknown[] = [], since = 0, as?: string) => (await p('/sync',{since,changes,...(as ? {as} : {})})).data, of = (r: {rows: {kind: string; id: string; data: any; version: number}[]}, kind: string) => r.rows.filter(x => x.kind === kind && x.data); // eslint-disable-line

test('convite com função: o motorista só vê o que é dele e sem preços',async () => {
  await ana('/signup',{company:'A',name:'Ana',email:'a@x.pt',password:'palavra-longa'});
  await pull(ana,[up('vehicles',van),up('vehicles',{...van,id:'v9'}),up('goods',g),up('goods',{...g,id:'outro'}),up('drivers',{id:'d1',name:'Rui',papers:[]}),up('drivers',{id:'d2',name:'Eva',papers:[]}),up('settings',{id:'main',fuelPrice:1.7,hour:14,doors:[],mustCheck:true}),up('loads',mine),up('loads',other),up('orders',order),up('expenses',{id:'x1',loadId:'l2',amount:9}),up('places',{id:'p1',name:'Loja s1',address:'',code:'12#'}),up('places',{id:'p2',name:'Longe',address:''})]);
  expect((await ana('/invites',{role:'driver'})).status).toBe(400); expect((await ana('/invites',{role:'driver',driverId:'nada'})).status).toBe(404); expect((await ana('/invites',{role:'dono'})).status).toBe(400);
  expect((await rui('/join',{code:(await ana('/invites',{role:'driver',driverId:'d1'})).data.code,name:'Rui',email:'r@x.pt',password:'palavra-longa'})).data).toMatchObject({role:'driver',driverId:'d1'});
  expect((await zé('/join',{code:(await ana('/invites',{role:'warehouse'})).data.code,name:'Zé',email:'z@x.pt',password:'palavra-longa'})).data.role).toBe('warehouse');
  const r = await pull(rui); expect(r.full).toBe(true); expect(of(r,'loads').map(x => x.id)).toEqual(['l1']); expect(of(r,'loads')[0].data.before).toBe(0); expect(of(r,'vehicles').map(x => x.id)).toEqual([van.id]); expect(of(r,'goods').map(x => x.id)).toEqual([g.id]); expect(of(r,'places').map(x => x.id)).toEqual(['p1']); expect(of(r,'drivers').map(x => x.id)).toEqual(['d1']);
  expect(of(r,'orders')).toHaveLength(0); expect(of(r,'expenses')).toHaveLength(0); expect(of(r,'settings')[0].data).toMatchObject({fuelPrice:0,hour:0,mustCheck:true});
  const z = await pull(zé); expect(of(z,'loads')).toHaveLength(2); expect(of(z,'expenses')).toHaveLength(0); expect(of(z,'orders')).toHaveLength(0);
  for (const p of [rui,zé]) for (const path of ['/team','/offers','/woobzy']) expect((await p(path)).status).toBe(403);
  expect((await pull(rui,[],r.now,r.as)).rows).toEqual([]);
});
test('cada um só muda o que é do seu trabalho',async () => {
  const seen = of(await pull(rui),'loads')[0];
  const r = await pull(rui,[up('loads',{...seen.data,name:'Mudado',driverId:'d2',realKm:80,stops:seen.data.stops.map((s: object) => ({...s,name:'Outro',arrived:'2026-01-05T09:00:00Z'}))},seen.version),up('loads',{...other,name:'Alheia'},1),up('goods',{...g,name:'Trocado',stock:7},1),up('settings',{id:'main',fuelPrice:0},1),up('expenses',{id:'x2',loadId:'l1',amount:5}),up('expenses',{id:'x3',loadId:'l2',amount:5})]);
  const l = of(r,'loads')[0].data; expect(l).toMatchObject({realKm:80,driverId:'d1',name:mine.name}); expect(l.stops[0]).toMatchObject({name:'Loja s1',arrived:'2026-01-05T09:00:00Z'}); expect(r.rows.find((x: {id: string}) => x.id === 'l2').data).toBeNull();
  const all = await pull(ana); expect(all.rows.find((x: {id: string}) => x.id === 'l2').data.name).toBe(mine.name); expect(of(all,'goods').find(x => x.id === g.id)!.data).toMatchObject({name:g.name,stock:7}); expect(of(all,'settings')[0].data.fuelPrice).toBe(1.7); expect(of(all,'loads').find(x => x.id === 'l1')!.data.before).toBe(4); expect(of(all,'expenses').map(x => x.id).sort()).toEqual(['x1','x2']);
  // O armazém prepara, mas não dá por entregue nem resolve problemas do veículo.
  const w = of(await pull(zé),'loads').find(x => x.id === 'l2')!; await pull(zé,[up('loads',{...w.data,loaded:['a-0'],name:'X'},w.version)]); const w2 = of(await pull(zé),'loads').find(x => x.id === 'l2')!; expect(w2.data).toMatchObject({loaded:['a-0'],name:mine.name}); await pull(zé,[up('loads',{...w2.data,state:'done'},w2.version)]);
  const bad = {id:'c1',at:'2026-01-05T06:00:00Z',by:'Rui',vehicleId:van.id,loadId:'l1',odo:null,items:[{id:'pneus',name:'Pneus',grade:'serious',note:'Furado'}]}; await pull(rui,[up('checks',bad)]);
  const c = of(await pull(zé,[up('checks',{...bad,fixed:{at:'',by:'',note:''}},1)]),'checks')[0]; expect(c.data.fixed).toBeUndefined(); expect(of(await pull(ana),'loads').find(x => x.id === 'l2')!.data.state).toBe('ready');
});
test('problema grave trava a saída e fotografias alheias não se abrem',async () => {
  const v = of(await pull(rui),'loads')[0]; await pull(rui,[up('loads',{...v.data,state:'out',left:'2026-01-05T08:00:00Z'},v.version)]); expect(of(await pull(ana),'loads').find(x => x.id === 'l1')!.data.state).toBe('ready');
  const url = 'data:image/jpeg;base64,AAAA'; await ana('/photos/f2',{loadId:'l2',url},'PUT'); expect((await rui('/photos/f2')).status).toBe(404); expect((await rui('/photos/f3',{loadId:'l2',url},'PUT')).status).toBe(403); expect((await rui('/photos/f1',{loadId:'l1',url},'PUT')).status).toBe(200); expect((await zé('/photos/f2')).status).toBe(200);
  const c = of(await pull(ana),'checks')[0]; await pull(ana,[up('checks',{...c.data,fixed:{at:'2026-01-05T07:00:00Z',by:'Ana',note:'Trocado'}},c.version)]);
});
test('WoobzY: liga, avisa da saída e da entrega com prova, insiste e assinala o que falta',async () => {
  expect((await ana('/woobzy',{url:wUrl,key:'x'.repeat(30)})).status).toBe(502); expect((await ana('/woobzy',{url:wUrl,key:'k'.repeat(30)})).status).toBe(200); expect((await db.query<{secret: string}>('select secret from links'))[0].secret).not.toContain('kkkk');
  let v = of(await pull(rui),'loads')[0]; await pull(rui,[up('loads',{...v.data,state:'out',left:'2026-01-05T08:00:00Z'},v.version)]);
  mode = 'down'; await pump(db); expect((await ana('/woobzy')).data).toMatchObject({on:true,waiting:1}); expect((await ana('/woobzy')).data.error).toContain('503'); mode = 'ok'; expect((await ana('/woobzy/send',{})).data).toMatchObject({waiting:0,error:''});
  expect(got).toHaveLength(1); expect(got[0]).toMatchObject({order:'ENC-7',type:'out',driver:mine.driver,items:[{name:g.name,qty:3}]});
  v = of(await pull(rui),'loads')[0]; const proof = {at:'2026-01-05T10:00:00Z',by:'Dona Rosa',signature:'z',strokes:'1,2 3,4',photos:['f9'],note:'',issues:[{lineId:'a',qty:1,why:'recusado'}]}; await pull(rui,[up('loads',{...v.data,stops:v.data.stops.map((s: {id: string}) => s.id === 's1' ? {...s,proof} : s)},v.version)]);
  await pump(db); expect(got).toHaveLength(1); await rui('/photos/f9-p',{loadId:'l1',url:'data:image/jpeg;base64,BBBB'},'PUT'); mode = 'review';
  const st = (await ana('/woobzy/send',{})).data; expect(got[1]).toMatchObject({type:'delivered',receiver:'Dona Rosa',signature:'1,2 3,4',photo:'data:image/jpeg;base64,BBBB',items:[{qty:2}]}); expect(st.review).toHaveLength(1); expect(st.review[0]).toMatchObject({title:'Encomenda ENC-7',reason:'Falta receber artigos.'});
  await ana('/woobzy/' + st.review[0].id,undefined,'DELETE'); expect((await ana('/woobzy')).data.review).toHaveLength(0);
});
test('entrega falhada por motorista volta ao planeamento, que ele não vê',async () => {
  const all = await pull(ana), l = of(all,'loads').find(x => x.id === 'l1')!; await pull(ana,[up('loads',{...l.data,stops:l.data.stops.map((s: object) => ({...s,proof:{at:'2026-01-05T10:00:00Z',by:'',signature:'',photos:[],note:'Fechado',issues:[]}}))},l.version)]);
  const v = of(await pull(rui),'loads')[0]; await pull(rui,[up('loads',{...v.data,state:'done',back:'2026-01-05T12:00:00Z'},v.version)]); expect(of(await pull(ana),'orders')[0].data.loadId).toBe('');
});
test('mudar de função chega ao aparelho mesmo sem dados novos',async () => {
  const r = await pull(rui), id = (await ana('/team')).data.members.find((m: {name: string}) => m.name === 'Rui').id;
  await ana('/team/' + id,{role:'member'}); const n = await pull(rui,[],r.now,r.as); expect(n.me.role).toBe('member'); expect(of(n,'loads')).toHaveLength(2); expect(n.full).toBeUndefined();
  await ana('/team/' + id,{role:'driver',driverId:'d2'}); expect(of(await pull(rui,[],n.now,n.as),'loads').map(x => x.id)).toEqual(['l2']);
  const me = (await ana('/me')).data.me.id; expect((await ana('/team/' + me,{role:'driver',driverId:'d1'})).status).toBe(400);
});
test('estradas: pares guardados, sem caminho e só para o escritório',async () => {
  const size = {tall:3.4,wide:2.5,long:9,gross:12,axle:7,hazmat:false}, ask = (points: number[][]) => ana('/roads',{points,vehicle:size});
  expect((await ana('/roads')).data).toEqual({on:true,limits:true}); expect((await rui('/roads',{points:[[1,1],[2,2]],vehicle:size})).status).toBe(403); expect((await ask([[1,1],[200,2]])).status).toBe(400);
  const a = (await ask([[1,1],[2,2],[9,9]])).data; expect(a.km[0]).toEqual([0,100,null]); expect(a.min[0][1]).toBe(10); const n = calls; await ask([[1,1],[2,2],[9,9]]); expect(calls).toBe(n); await ask([[1,1],[2,2],[3,3]]); expect(calls - n).toBeLessThan(9);
});
test('a chave fica cifrada e moradas internas não passam',() => {
  expect(unseal(seal('abc'))).toBe('abc'); for (const ip of ['10.1.1.1','127.0.0.1','169.254.169.254','::1','::ffff:10.0.0.1','fd00::1','172.20.0.1']) expect(isPrivate(ip)).toBe(true); expect(isPrivate('8.8.8.8')).toBe(false);
  delete process.env.CAIS_ALLOW_LOCAL; for (const u of ['http://x.pt','https://localhost','https://10.0.0.1','https://[::1]','https://a:b@x.pt','ftp://x.pt']) expect(() => readUrl(u)).toThrow(); expect(readUrl(' https://encomendas.exemplo.pt/ ')).toBe('https://encomendas.exemplo.pt'); process.env.CAIS_ALLOW_LOCAL = '1';
});
