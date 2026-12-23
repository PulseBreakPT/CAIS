import {createECDH, createDecipheriv, createHash, hkdfSync, randomBytes} from 'node:crypto';
import {createServer, type Server} from 'node:http';
import {mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll, beforeAll, expect, test} from 'vitest';
import {copyOutside, daily, outsideState, readFile, restoreFile, sign} from '../server/backup';
import {openDb, type Db} from '../server/db';
import {alertsOf, pumpAlerts, readSubscription} from '../server/push';
import {lisbonDay, postOf, runsOf, watch, type Run} from '../server/watch';
import {pump, sendRuns} from '../server/woobzy';
import type {Load, Order} from '../src/cargo/types';
import {seed} from '../src/data/seed';
import {SETTINGS} from '../src/data/store';

const today = lisbonDay(), {vehicles,goods,loads} = seed(today), van = vehicles.find(v => v.id === 'v3')!, g = goods.find(x => x.id === 'g4')!;
let db: Db, server: Server, inbox: Server, base = '', folder = ''; const pushed: {url: string; body: Buffer; auth: string}[] = [], told: {path: string; body: any}[] = [], stored = new Map<string,Buffer>(); // eslint-disable-line
const port = (s: Server) => (s.address() as AddressInfo).port;
beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(),'cais-teste-'));
  inbox = createServer((req,res) => { const parts: Buffer[] = []; req.on('data',c => parts.push(c)); req.on('end',() => { const body = Buffer.concat(parts), path = req.url!; if (path.startsWith('/push')) { pushed.push({url:path,body,auth:String(req.headers.authorization)}); res.statusCode = path.endsWith('morto') ? 410 : 201; return void res.end(); } if (path.startsWith('/balde')) { stored.set(path,body); res.statusCode = createHash('sha256').update(body).digest('hex') === req.headers['x-amz-content-sha256'] ? 200 : 400; return void res.end(); } if (req.method === 'POST') told.push({path,body:JSON.parse(body.toString())}); res.end(JSON.stringify(req.method === 'GET' ? {service:'woobzy',expires_at:'2030-01-02T03:04:05+00:00'} : {result:'done'})); }); }).listen(0);
  process.env.CAIS_SECRET = 'segredo-so-para-testes'; process.env.CAIS_ALLOW_LOCAL = '1';
  const {createApp} = await import('../server/app'); db = await openDb('','memory'); server = createApp(db).listen(0); base = `http://127.0.0.1:${port(server)}/api`;
},30000);
afterAll(async () => { for (const k of ['CAIS_SECRET','CAIS_ALLOW_LOCAL','BACKUP_DIR','S3_ENDPOINT','S3_BUCKET','S3_KEY','S3_SECRET']) delete process.env[k]; server.close(); inbox.close(); await db.close(); rmSync(folder,{recursive:true,force:true}); });
function person() { let cookie = ''; return async (path: string, data?: unknown, method = data === undefined ? 'GET' : 'POST') => { const r = await fetch(base + path,{method,headers:{...(data === undefined ? {} : {'Content-Type':'application/json'}),cookie},body:data === undefined ? undefined : JSON.stringify(data)}), set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]; return {status:r.status,data:await r.json() as any}; }; } // eslint-disable-line
const ana = person(), zé = person(), up = (kind: string, data: object, base = 0) => ({kind,id:(data as {id: string}).id,base,data}), send = (who: typeof ana, ...changes: object[]) => who('/sync',{since:0,changes});
// Navegador a fingir: tem as chaves e sabe abrir o aviso cifrado (RFC 8291).
function browser(path: string) {
  const ec = createECDH('prime256v1'); ec.generateKeys(); const auth = randomBytes(16), pub = ec.getPublicKey();
  return {sub:{endpoint:`http://127.0.0.1:${port(inbox)}/push/${path}`,keys:{p256dh:pub.toString('base64url'),auth:auth.toString('base64url')}},open:(b: Buffer) => { const salt = b.subarray(0,16), n = b[20], from = b.subarray(21,21 + n), text = b.subarray(21 + n), ikm = Buffer.from(hkdfSync('sha256',ec.computeSecret(from),auth,Buffer.concat([Buffer.from('WebPush: info\0'),pub,from]),32)), k = Buffer.from(hkdfSync('sha256',ikm,salt,'Content-Encoding: aes128gcm\0',16)), iv = Buffer.from(hkdfSync('sha256',ikm,salt,'Content-Encoding: nonce\0',12)), d = createDecipheriv('aes-128-gcm',k,iv); d.setAuthTag(text.subarray(-16)); const out = Buffer.concat([d.update(text.subarray(0,-16)),d.final()]); return JSON.parse(out.subarray(0,out.lastIndexOf(2)).toString()); }};
}
const run: Load = {...loads[0],id:'c1',driver:'Zé',driverId:'d1',date:today,start:'09:00',plan:null,lines:[{id:'n',goodsId:g.id,qty:4,stopId:'s1'}],stops:[{id:'s1',name:'Loja',address:'38.80, -9.10',orderId:'p-woobzy-e1',eta:'09:20'},{id:'s2',name:'Outra',address:'Rua A, 4000-123 Porto',eta:'10:00'}]};

test('contas, avisos ao motorista e ao escritório',async () => {
  await ana('/signup',{company:'Teste',name:'Ana',email:'ana@exemplo.pt',password:'palavra-passe-1'});
  await send(ana,up('settings',{...SETTINGS,lat:38.75,lon:-9.15}),up('vehicles',van),up('goods',g),up('drivers',{id:'d1',name:'Zé',phone:'',papers:[]}),up('orders',{id:'p-woobzy-e1',number:'E1',name:'Loja',address:'Rua B, 1100-200 Lisboa',source:'woobzy',date:today,lines:[],loadId:'c1'} as unknown as Order));
  const {data:{code}} = await ana('/invites',{role:'driver',driverId:'d1'}); await zé('/join',{code,name:'Zé',email:'ze@exemplo.pt',password:'palavra-passe-2'});
  expect((await ana('/push')).data.key).toMatch(/^[\w-]{80,}$/);
  const boss = browser('ana'), driver = browser('ze'), dead = browser('morto'); for (const [who,b] of [[ana,boss],[zé,driver],[zé,dead]] as const) expect((await who('/push',b.sub)).status).toBe(200);
  await send(ana,up('loads',run)); expect(await pumpAlerts(db)).toBe(0); // espera um minuto, para juntar mudanças
  await send(ana,up('loads',{...run,start:'08:30'},1)); await db.query(`update alerts set send_at=now()`); expect(await pumpAlerts(db)).toBe(1);
  const note = driver.open(pushed.find(p => p.url.endsWith('/ze'))!.body); expect(note).toMatchObject({title:'Tem uma volta nova',url:'#motorista-c1'}); expect(note.body).toContain('08:30'); expect(pushed[0].auth).toContain('vapid');
  expect(await db.query('select 1 from pushes')).toHaveLength(2); // o aparelho que já não existe sai da lista
  pushed.length = 0; const now = new Date().toISOString(); await send(zé,up('loads',{...run,start:'08:30',state:'out',left:now},2)); await send(zé,up('loads',{...run,start:'08:30',state:'out',left:now,stops:[{...run.stops[0],arrived:now,left:now,proof:{at:now,by:'',signature:'',photos:[],note:'Fechado',issues:[]}},run.stops[1]]},3));
  await pumpAlerts(db); expect(boss.open(pushed.find(p => p.url.endsWith('/ana'))!.body)).toMatchObject({title:'Entrega falhada: Loja'}); expect((await zé('/pushtest',{})).data.sent).toBe(1);
},20000);
test('avisos: só o que interessa',() => {
  const a = (was: Load | null, now: Load | null) => alertsOf(was,now,today).map(x => x.title); expect(a(null,{...run,driverId:undefined})).toEqual([]); expect(a(run,{...run,loaded:['x']})).toEqual([]); expect(a(run,{...run,driverId:'d2'})).toEqual(['Tem uma volta nova','Já não faz esta volta']); expect(a(run,null)).toEqual(['Já não faz esta volta']); expect(a(null,{...run,date:'2020-01-01'})).toEqual([]);
  process.env.CAIS_ALLOW_LOCAL = ''; expect(() => readSubscription(browser('x').sub)).toThrow(); expect(() => readSubscription({...browser('x').sub,endpoint:'https://fcm.googleapis.com.mau.pt/x'})).toThrow(); expect(readSubscription({...browser('x').sub,endpoint:'https://fcm.googleapis.com/fcm/send/x'}).endpoint).toContain('fcm'); process.env.CAIS_ALLOW_LOCAL = '1';
});
test('posição: só da sua volta, só na estrada, e apaga-se',async () => {
  expect((await zé('/position',{loadId:'c1',lat:38.8,lon:-9.1,acc:12})).data.ok).toBe(true); expect((await ana('/position')).data.fixes[0]).toMatchObject({id:'c1',lat:38.8}); expect((await zé('/position')).status).toBe(403); expect((await zé('/position',{loadId:'outra',lat:1,lon:1})).status).toBe(403); expect((await zé('/position',{loadId:'c1',lat:200,lon:1})).status).toBe(400);
  await zé('/position/c1',undefined,'DELETE'); expect((await ana('/position')).data.fixes).toEqual([]);
});
test('WoobzY: estado das voltas, só quando muda; prazo da chave; transportadora',async () => {
  const url = `http://127.0.0.1:${port(inbox)}`; expect((await ana('/woobzy',{url,key:'k'.repeat(30)})).status).toBe(200); expect((await ana('/woobzy')).data.expires).toContain('2030-01-02');
  let runs: Run[] = []; const go = () => watch(db,async (org,r) => { runs = r; await sendRuns(db.query,org,r); }); await go(); await go(); const mine = told.filter(t => t.path.endsWith('/cargo/runs')); expect(mine).toHaveLength(1); expect(runs[0]).toMatchObject({id:'c1',state:'out',open:false}); expect(runs[0].stops.map(s => [s.order,s.post,s.state])).toEqual([['E1','1100-200','failed'],['','4000-123','wait']]);
  told.length = 0; const [{version,data}] = await db.query<{version: number; data: Order}>(`select version,data from records where id='p-woobzy-e1'`); await send(ana,up('orders',{...data,ship:{carrierId:'x',price:9,at:'2026-01-05T10:00:00Z',ref:'AB1'}},version)); await pump(db); expect(told.at(-1)!.body).toMatchObject({order:'E1',type:'out',vehicle:'Transportadora',note:'Referência AB1'});
  expect(postOf('Rua 1234 n 5')).toBe(''); expect(postOf('Av. X, 4000 Porto')).toBe('4000');
});
test('voltas futuras dizem o espaço livre',() => {
  const r = runsOf({loads:[{...run,state:'prep',date:lisbonDay(new Date(Date.now() + 2 * 864e5))},{...run,id:'v',date:'2020-01-01',state:'prep'}],vehicles,goods,places:[],settings:{...SETTINGS,lat:38.75,lon:-9.15},orders:[],fixes:new Map()},today,600).runs; expect(r).toHaveLength(1); expect(r[0].free).toBeGreaterThan(80); expect(r[0].open).toBe(true); expect(r[0].stops[0].eta).toMatch(/^09:/);
});
test('cópia dentro: repõe o que se apagou e desfaz o resto, para todos os aparelhos',async () => {
  const c = (await ana('/backups',{})).data; expect(c.counts.vehicles).toBe(1); const seq = (await ana('/sync',{since:0,changes:[]})).data; const v = seq.rows.find((r: {id: string}) => r.id === van.id).version;
  await send(ana,{kind:'vehicles',id:van.id,base:v,data:null},up('goods',{...g,id:'novo'})); expect((await zé('/backups')).status).toBe(403);
  expect((await ana('/backups/' + c.id,{})).data).toEqual({changed:1,removed:1}); const after = (await ana('/sync',{since:seq.now,changes:[]})).data.rows; expect(after.find((r: {id: string}) => r.id === van.id).data.name).toBe(van.name); expect(after.find((r: {id: string}) => r.id === 'novo').data).toBeNull();
  expect((await ana('/backups')).data.copies.map((x: {why: string}) => x.why)).toEqual(['antes','manual']);
});
test('cópia fora: cifrada, lida até ao fim e reposta numa base nova',async () => {
  await db.query(`insert into photos(org_id,id,load_id,url) select id,'f1','c1','data:image/png;base64,AAAA' from orgs`);
  process.env.BACKUP_DIR = folder; process.env.S3_ENDPOINT = `http://127.0.0.1:${port(inbox)}`; process.env.S3_BUCKET = 'balde'; process.env.S3_KEY = 'a'; process.env.S3_SECRET = 'b';
  await daily(db); await daily(db); const files = readdirSync(folder); expect(files).toHaveLength(1); expect(stored.size).toBe(1); expect(await outsideState(db.query)).toMatchObject({on:true,day:today,error:''}); expect((await ana('/backups')).data.copies.some((x: {why: string}) => x.why === 'dia')).toBe(true);
  const path = join(folder,files[0]), raw = readFileSync(path); expect(raw.includes(Buffer.from('exemplo.pt'))).toBe(false); const got = await readFile(path); expect(got).toMatchObject({orgs:1,users:2,photos:1});
  const fresh = await openDb('','memory'); await restoreFile(fresh,path); const all = (d: Db) => d.query('select kind,id,data,version from records order by kind,id'); expect(await all(fresh)).toEqual(await all(db)); await expect(restoreFile(fresh,path)).rejects.toThrow('já tem dados');
  await fresh.query(`insert into records values((select id from orgs),'goods','z','{}',1,nextval('record_seq'))`); const [{ok}] = await fresh.query<{ok: boolean}>(`select max(seq)=(select seq from records where id='z') as ok from records`); expect(ok).toBe(true); await fresh.close();
  raw[60] ^= 1; const bad = join(folder,'mau.cais'); writeFileSync(bad,raw); await expect(readFile(bad)).rejects.toThrow(/estragada|incompleta/); process.env.CAIS_SECRET = 'outro-segredo-qualquer'; await expect(readFile(path)).rejects.toThrow('CAIS_SECRET'); process.env.CAIS_SECRET = 'segredo-so-para-testes'; expect((await copyOutside(db)).size).toBeGreaterThan(100);
},30000);
test('assinatura igual ao exemplo da AWS',() => {
  const h = sign({method:'GET',url:new URL('https://examplebucket.s3.amazonaws.com/test.txt'),region:'us-east-1',id:'AKIAIOSFODNN7EXAMPLE',secret:'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',hash:createHash('sha256').update('').digest('hex'),at:'20130524T000000Z',headers:{range:'bytes=0-9'}}); expect(h.Authorization).toContain('Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
});
