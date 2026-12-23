import type {AddressInfo} from 'node:net';
import type {Server} from 'node:http';
import {afterAll, beforeAll, expect, test} from 'vitest';
import {createApp} from '../server/app';
import {openDb, type Db} from '../server/db';
import {solve} from '../src/cargo/solve';
import {answer, jobOf, readRequest} from '../server/plan-api';

let db: Db, server: Server, base = '';
beforeAll(async () => { db = await openDb('','memory'); server = createApp(db).listen(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; },30000);
afterAll(async () => { server.close(); await db.close(); });
function person() {
  let cookie = '';
  return async (path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', headers: Record<string,string> = {}) => {
    const r = await fetch(base + path,{method,headers:{...(body === undefined ? {} : {'Content-Type':'application/json'}),cookie,...headers},body:body === undefined ? undefined : JSON.stringify(body)});
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return {status:r.status,data:await r.json() as any}; // eslint-disable-line
  };
}
const ana = person(), rui = person(), eva = person(), record = (id: string, name: string) => ({id,name});
test('conta, sessão e palavra-passe',async () => {
  expect((await ana('/me')).data).toEqual({ok:true,me:null,signup:true}); expect((await ana('/sync',{changes:[]})).status).toBe(401);
  expect((await ana('/signup',{company:'A',name:'Ana',email:'ana@exemplo.pt',password:'curta'})).status).toBe(400);
  expect((await ana('/signup',{company:'A',name:'Ana',email:'Ana@exemplo.pt',password:'palavra-longa'})).data).toMatchObject({role:'admin',email:'ana@exemplo.pt'});
  expect((await eva('/signup',{company:'B',name:'Eva',email:'ana@exemplo.pt',password:'palavra-longa'})).status).toBe(409);
  expect((await eva('/signup',{company:'B',name:'Eva',email:'eva@exemplo.pt',password:'palavra-longa'})).status).toBe(200);
  const p = person(); expect((await p('/login',{email:'ana@exemplo.pt',password:'errada-errada'})).status).toBe(401); expect((await p('/login',{email:'ana@exemplo.pt',password:'palavra-longa'})).status).toBe(200);
  await p('/logout',{}); expect((await p('/me')).data.me).toBeNull();
});
test('convite serve uma vez e a equipa vê os mesmos dados; outra empresa não',async () => {
  const {code} = (await ana('/invites',{})).data;
  expect((await rui('/join',{code,name:'Rui',email:'rui@exemplo.pt',password:'palavra-longa'})).data.role).toBe('member');
  expect((await person()('/join',{code,name:'Zé',email:'ze@exemplo.pt',password:'palavra-longa'})).status).toBe(410);
  await ana('/sync',{since:0,changes:[{kind:'goods',id:'g1',base:0,data:record('g1','Caixa')}]});
  expect((await rui('/sync',{since:0,changes:[]})).data.rows).toMatchObject([{id:'g1',version:1,data:{name:'Caixa'}}]);
  expect((await eva('/sync',{since:0,changes:[]})).data.rows).toEqual([]);
  expect((await rui('/invites',{})).status).toBe(403); expect((await rui('/keys',{name:'x'})).status).toBe(403);
});
test('duas pessoas a mexer no mesmo: ninguém apaga o que não viu',async () => {
  await ana('/sync',{since:0,changes:[{kind:'goods',id:'g1',base:1,data:record('g1','Da Ana')}]});
  const late = (await rui('/sync',{since:0,changes:[{kind:'goods',id:'g1',base:1,data:record('g1','Do Rui')}]})).data;
  expect(late.rows.find((r: {id: string}) => r.id === 'g1')).toMatchObject({version:2,data:{name:'Da Ana'}});
  const gone = (await rui('/sync',{since:late.now,changes:[{kind:'goods',id:'g1',base:2,data:null}]})).data;
  expect(gone.rows).toMatchObject([{id:'g1',version:3,data:null}]); expect((await ana('/sync',{since:late.now,changes:[]})).data.rows).toHaveLength(1);
  expect((await ana('/sync',{since:0,changes:[{kind:'users',id:'x',base:0,data:{id:'x'}}]})).status).toBe(400);
});
test('fotografias e anúncios',async () => {
  const url = 'data:image/jpeg;base64,AAAA';
  expect((await ana('/photos/p1',{loadId:'c1',url},'PUT')).status).toBe(200); expect((await rui('/photos/p1')).data.url).toBe(url); expect((await eva('/photos/p1')).status).toBe(404);
  expect((await ana('/photos/p2',{loadId:'c1',url:'data:text/html;base64,AAAA'},'PUT')).status).toBe(400);
  const offer = {id:'o1',loadId:'c1',from:'Porto',to:'Lisboa',date:'2999-01-01',m3:9,kg:500,price:80,contact:'910 000 000',note:'',open:true};
  await ana('/sync',{since:0,changes:[{kind:'offers',id:'o1',base:0,data:offer},{kind:'offers',id:'o2',base:0,data:{...offer,id:'o2',open:false}}]});
  const {offers} = (await eva('/offers')).data; expect(offers).toHaveLength(1); expect(offers[0]).toMatchObject({from:'Porto',company:'A',mine:false}); expect(offers[0].loadId).toBeUndefined();
});
test('API: chave obrigatória, pedido validado e plano possível',async () => {
  expect((await person()('/v1/plan',{})).status).toBe(401); expect((await person()('/v1/plan',{},'POST',{authorization:'Bearer cais_errada'})).status).toBe(401);
  const {key} = (await ana('/keys',{name:'Loja'})).data, bad = await person()('/v1/plan',{vehicle:'Nenhum',items:[{}]},'POST',{authorization:'Bearer ' + key});
  expect(bad.status).toBe(404); expect((await ana('/team')).data.keys[0].hint).toBe(key.slice(0,9));
  const ask = readRequest({vehicle:{length:330,width:178,height:190,payload:1300},stops:['Porto','Braga'],items:[{name:'Caixa',length:60,width:40,height:40,weight:12,quantity:10,stop:2},{name:'Copo',length:40,width:40,height:30,weight:5,quantity:2,fragile:true}]},[],[]), out = answer(ask,solve(jobOf(ask)));
  expect(out).toMatchObject({fits:true,summary:{placed:12,left:0,weight:130}}); expect(out.steps[0]).toMatchObject({step:1,stop:2,z:0});
  expect(() => readRequest({vehicle:{length:330,width:178,height:190,payload:1300},items:[{length:-1}]},[],[])).toThrow(/items\[0\]\.length/);
});
test('API de pedidos: cria, atualiza e não mexe no que já está planeado',async () => {
  const {key} = (await ana('/keys',{name:'WoobzY'})).data, auth = {Authorization:'Bearer ' + key}, call = (body: unknown) => person()('/v1/orders',body,'POST',auth);
  expect((await person()('/v1/orders',{number:'1'})).status).toBe(401);
  const order = {source:'woobzy',number:'E-77',customer:'Loja do centro',address:'38.72, -9.14',items:[{name:'Candeeiro',quantity:2,length:30,width:30,height:60,weight:3},{name:'Tapete',quantity:1}]};
  expect((await call(order)).data).toMatchObject({orders:[{number:'E-77',result:'created'}],newGoods:[{name:'Candeeiro',needsSize:false},{name:'Tapete',needsSize:true}]});
  expect((await call({...order,note:'Tocar à porta'})).data).toMatchObject({orders:[{result:'updated'}],newGoods:[]});
  const rows = (await rui('/sync',{since:0,changes:[]})).data.rows, saved = rows.find((r: any) => r.kind === 'orders'); // eslint-disable-line
  expect(saved.data.note).toBe('Tocar à porta');
  await rui('/sync',{since:0,changes:[{kind:'orders',id:saved.id,base:saved.version,data:{...saved.data,loadId:'c9'}}]});
  expect((await call({...order,note:'outra'})).data.orders[0].result).toBe('planned');
  expect((await call({...order,items:[]})).status).toBe(400);
});
test('API de planos: frio, formas e recolhas',async () => {
  const ask = readRequest({vehicle:{length:400,width:200,height:200,payload:1500,zones:[{until:150,temperature:'frozen'},{until:400,temperature:'dry'}]},items:[{name:'Gelado',length:40,width:30,height:30,weight:5,quantity:5,temperature:'frozen'},{name:'Tubo',length:200,width:20,height:20,weight:5,quantity:9,shape:'tube'},{name:'Vazia',length:120,width:80,height:15,weight:20,quantity:2,pickup:true}]},[],[]);
  const out = answer(ask,solve(jobOf(ask)));
  expect(out.fits).toBe(true); expect(out.pickups).toMatchObject([{stop:1,left:0}]); expect(out.steps.filter(s => s.name === 'Gelado').every(s => s.x + s.length <= 150)).toBe(true);
});
