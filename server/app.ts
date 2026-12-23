// Servidor da empresa: contas, dados partilhados, fotografias, anúncios e API de planos. Também serve a aplicação.
import {createReadStream, existsSync, statSync} from 'node:fs';
import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';
import {extname, join, normalize} from 'node:path';
import type {Carrier, Check, Goods, Load, Order, Vehicle} from '../src/cargo/types';
import {isOffice, mayWrite, ROLES, sight, type Rec, type Role} from './access';
import {matrix, roadConf} from './roads';
import {listCopies, outsideState, restoreCopy, snapshot} from './backup';
import {alertsOf, checkAlert, readSubscription, sendTo, tell, vapid} from './push';
import {lisbonDay} from './watch';
import {enqueue, link, linkState, noticesOf, pump, shippedNotices, unlink} from './woobzy';
import {digest, hash, limiter, NOBODY, token, verify} from './auth';
import type {Db} from './db';
import {readOrders} from '../src/cargo/intake';
import {answer, jobOf, readRequest, Wrong} from './plan-api';
import {planJob} from './solver';

const KINDS = new Set(['vehicles','goods','loads','offers','settings','drivers','orders','moves','swaps','places','routines','slots','lots','checks','expenses','carriers','receipts','claims']), DAYS = 30, MIME: Record<string,string> = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8'};
interface User { id: string; org_id: string; name: string; email: string; role: Role; driver_id: string | null }
interface Ctx { req: IncomingMessage; res: ServerResponse; body: Record<string,unknown>; user: User; id: string; ip: string }
const str = (x: unknown, name: string, max: number, min = 1) => { const t = typeof x === 'string' ? x.trim() : ''; if (t.length < min || t.length > max) throw new Wrong(`Preencha «${name}».`); return t; };
const email = (x: unknown) => { const t = str(x,'Email',160).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) throw new Wrong('O email não é válido.'); return t; };
const secret = (x: unknown) => { if (typeof x !== 'string' || x.length < 10 || x.length > 200) throw new Wrong('A palavra-passe tem de ter pelo menos 10 caracteres.'); return x; };
async function read(req: IncomingMessage, max: number): Promise<Record<string,unknown>> {
  if (!/^application\/json/i.test(req.headers['content-type'] ?? '')) throw new Wrong('Envie o pedido em JSON.',415);
  const parts: Buffer[] = []; let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > max) throw new Wrong('O pedido é demasiado grande.',413); parts.push(c as Buffer); }
  try { const v = JSON.parse(Buffer.concat(parts).toString('utf8')); if (typeof v === 'object' && v && !Array.isArray(v)) return v; } catch { /* responde abaixo */ }
  throw new Wrong('O JSON não está bem formado.');
}
export function createApp(db: Db, folder = join(import.meta.dirname,'..','dist')) {
  const tries = limiter(12,15 * 60_000), opens = limiter(20,60 * 60_000), calls = limiter(60,60_000), admin = (u: User) => { if (u.role !== 'admin') throw new Wrong('Só a administração da empresa pode fazer isto.',403); };
  const me = (u: User) => ({id:u.id,name:u.name,email:u.email,role:u.role,org:u.org_id,driverId:u.driver_id});
  const office = (u: User) => { if (!isOffice(u)) throw new Wrong('A sua função não dá acesso a isto.',403); }, roadCalls = limiter(120,60 * 60_000), fixes = limiter(8,60_000), conf = roadConf();
  // Função pedida num convite ou numa mudança; o motorista precisa da sua ficha.
  const roleOf = async (org: string, b: Record<string,unknown>): Promise<[Role,string | null]> => { const role = (b.role ?? 'member') as Role; if (!ROLES.includes(role)) throw new Wrong('Escolha a função.'); if (role !== 'driver') return [role,null]; const id = str(b.driverId,'Ficha do motorista',80); if (!(await db.query(`select 1 from records where org_id=$1 and kind='drivers' and id=$2 and data is not null`,[org,id])).length) throw new Wrong('A ficha do motorista não existe.',404); return [role,id]; };
  const put = (q: Db['query'], org: string, kind: string, id: string, data: unknown) => q(`insert into records(org_id,kind,id,data,version,seq) values($1,$2,$3,$4,1,nextval('record_seq')) on conflict(org_id,kind,id) do update set data=excluded.data,version=records.version+1,seq=excluded.seq`,[org,kind,id,data === null ? null : JSON.stringify(data)]);
  const who = async (req: IncomingMessage) => { const t = /(?:^|;\s*)cais_carga=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]; return t ? (await db.query<User>('select u.id,u.org_id,u.name,u.email,u.role,u.driver_id from sessions s join users u on u.id=s.user_id where s.token=$1 and s.expires_at>now()',[digest(t)]))[0] : undefined; };
  const cookie = (c: Ctx, value: string, age: number) => c.res.setHeader('Set-Cookie',`cais_carga=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${c.req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
  const start = async (c: Ctx, id: string) => { const t = token(); await db.query('delete from sessions where expires_at<now()'); await db.query(`insert into sessions(token,user_id,expires_at) values($1,$2,now()+interval '${DAYS} days')`,[digest(t),id]); cookie(c,t,DAYS * 86400); return me((await db.query<User>('select * from users where id=$1',[id]))[0]); };
  const taken = async (mail: string) => { if ((await db.query('select 1 from users where email=$1',[mail])).length) throw new Wrong('Já há uma conta com este email.',409); };
  const data = async <T>(org: string, kind: string) => (await db.query<{data: T}>('select data from records where org_id=$1 and kind=$2 and data is not null order by id',[org,kind])).map(r => r.data);

  const open: Record<string,(c: Ctx) => Promise<unknown>> = {
    'GET /api/me':async c => { const u = await who(c.req); return {ok:true,me:u ? me(u) : null,signup:process.env.CAIS_SIGNUP !== '0'}; },
    'POST /api/signup':async c => {
      if (process.env.CAIS_SIGNUP === '0') throw new Wrong('As contas novas estão fechadas neste servidor. Peça um convite.',403);
      if (!opens(c.ip)) throw new Wrong('Muitas contas criadas a partir daqui. Tente mais tarde.',429);
      const org = token(9), id = token(9), mail = email(c.body.email), company = str(c.body.company,'Empresa',80), name = str(c.body.name,'O seu nome',80), pass = await hash(secret(c.body.password));
      await taken(mail);
      await db.tx(async q => { await q('insert into orgs(id,name) values($1,$2)',[org,company]); await q(`insert into users(id,org_id,name,email,password,role) values($1,$2,$3,$4,$5,'admin')`,[id,org,name,mail,pass]); });
      return start(c,id);
    },
    'POST /api/login':async c => {
      const mail = email(c.body.email);
      if (!tries(mail) || !tries('ip:' + c.ip)) throw new Wrong('Muitas tentativas. Espere uns minutos.',429);
      const u = (await db.query<User & {password: string}>('select * from users where email=$1',[mail]))[0], ok = await verify(typeof c.body.password === 'string' ? c.body.password.slice(0,200) : '',u?.password ?? NOBODY);
      if (!u || !ok) throw new Wrong('Email ou palavra-passe errados.',401);
      return start(c,u.id);
    },
    'POST /api/join':async c => {
      if (!tries('ip:' + c.ip)) throw new Wrong('Muitas tentativas. Espere uns minutos.',429);
      const code = str(c.body.code,'Convite',80), mail = email(c.body.email), name = str(c.body.name,'O seu nome',80), pass = await hash(secret(c.body.password)), id = token(9);
      await taken(mail);
      await db.tx(async q => { const [i] = await q<{org_id: string; role: string; driver_id: string | null}>('delete from invites where code=$1 and expires_at>now() returning org_id,role,driver_id',[digest(code)]); if (!i) throw new Wrong('O convite já foi usado ou passou do prazo.',410); await q('insert into users(id,org_id,name,email,password,role,driver_id) values($1,$2,$3,$4,$5,$6,$7)',[id,i.org_id,name,mail,pass,i.role,i.driver_id]); });
      return start(c,id);
    },
    'GET /api/health':async () => ({ok:true})
  };
  // O motorista só chega às fotografias das suas cargas e dos veículos que leva.
  const sees = async (u: User, id: string) => u.role !== 'driver' || Boolean(u.driver_id) && (await db.query(`select 1 from records where org_id=$1 and kind='loads' and data->>'driverId'=$2 and (id=$3 or data->>'vehicleId'=$3) limit 1`,[u.org_id,u.driver_id,id])).length > 0;
  const priv: Record<string,(c: Ctx) => Promise<unknown>> = {
    'POST /api/logout':async c => { const t = /cais_carga=([\w-]+)/.exec(c.req.headers.cookie ?? '')?.[1]; if (t) await db.query('delete from sessions where token=$1',[digest(t)]); cookie(c,'',0); return {ok:true}; },
    // Troca de alterações: quem partia de uma versão antiga recebe a que está no servidor, sem a apagar.
    'POST /api/sync':async ({body,user}) => {
      const changes = Array.isArray(body.changes) ? body.changes as {kind: string; id: string; base: number; data: unknown}[] : [], as = user.role + ':' + (user.driver_id ?? ''), since = typeof body.as === 'string' && body.as !== as ? 0 : Number(body.since) || 0, free = isOffice(user);
      if (changes.length > 200) throw new Wrong('Demasiadas alterações de uma vez.',413);
      return db.tx(async q => {
        // Uma empresa de cada vez, para ninguém saltar por cima de números ainda por gravar.
        await q('select id from orgs where id=$1 for update',[user.org_id]);
        const everything = () => q<Rec>('select kind,id,data,version from records where org_id=$1 and data is not null order by seq',[user.org_id]);
        const asked: [string,string][] = []; let known: Rec[] | null = free ? null : await everything();
        const notify = (await q('select 1 from links where org_id=$1',[user.org_id])).length > 0, alerts = (await q('select 1 from pushes where org_id=$1 limit 1',[user.org_id])).length > 0;
        for (const c of changes) {
          if (!KINDS.has(c.kind) || typeof c.id !== 'string' || !c.id || c.id.length > 80 || c.data !== null && (typeof c.data !== 'object' || (c.data as {id?: string}).id !== c.id)) throw new Wrong('Há uma alteração que não é válida.');
          asked.push([c.kind,c.id]);
          const [now] = await q<{version: number; data: Rec['data']}>('select version,data from records where org_id=$1 and kind=$2 and id=$3',[user.org_id,c.kind,c.id]);
          if ((now?.version ?? 0) !== (Number(c.base) || 0)) continue;
          const next = mayWrite(user,c.kind,now?.data ?? null,c.data as Rec['data'],known ?? []);
          if (next === undefined) continue;
          await put(q,user.org_id,c.kind,c.id,next);
          if (known) { known = known.filter(r => r.kind !== c.kind || r.id !== c.id); if (next) known.push({kind:c.kind,id:c.id,data:next,version:0}); }
          if (alerts && c.kind === 'loads') await tell(q,user.org_id,user.id,alertsOf(now?.data as unknown as Load | null ?? null,next as unknown as Load | null,lisbonDay()));
          if (alerts && c.kind === 'checks' && next && !now) await tell(q,user.org_id,user.id,checkAlert(next as unknown as Check,(await q<{name: string}>(`select data->>'name' as name from records where org_id=$1 and kind='vehicles' and id=$2`,[user.org_id,next.vehicleId]))[0]?.name ?? ''));
          if (notify && c.kind === 'orders' && next?.ship) { const o = next as unknown as Order, get = async <T extends {id: string}>(kind: string, ids: string[]) => (await q<{data: T}>('select data from records where org_id=$1 and kind=$2 and id=any($3::text[]) and data is not null',[user.org_id,kind,ids])).map(r => r.data); await enqueue(q,user.org_id,shippedNotices(now?.data as unknown as Order | null ?? null,o,new Map((await get<Goods>('goods',o.lines.map(l => l.goodsId))).map(g => [g.id,g])),(await get<Carrier>('carriers',[o.ship!.carrierId]))[0]?.name ?? 'Transportadora')); }
          if (c.kind !== 'loads' || !next) continue;
          const load = next as unknown as Load, was = now?.data as unknown as Load | null, get = async <T extends {id: string}>(kind: string, ids: string[]) => new Map((await q<{data: T}>('select data from records where org_id=$1 and kind=$2 and id=any($3::text[]) and data is not null',[user.org_id,kind,ids])).map(r => [r.data.id,r.data]));
          // Quem não vê as entregas não as pode devolver ao planeamento: faz-se aqui.
          if (!free && load.state === 'done' && was?.state !== 'done') for (const o of (await get<Order>('orders',load.stops.filter(s => s.proof && !s.proof.by && s.orderId).map(s => s.orderId!))).values()) if (o.loadId === load.id) await put(q,user.org_id,'orders',o.id,{...o,loadId:''});
          if (notify && load.stops.some(s => s.orderId?.startsWith('p-woobzy-'))) await enqueue(q,user.org_id,noticesOf(was ?? null,load,await get<Order>('orders',load.stops.map(s => s.orderId ?? '')),await get<Goods>('goods',load.lines.map(l => l.goodsId)),(await get<Vehicle>('vehicles',[load.vehicleId])).get(load.vehicleId)));
        }
        if (!free) {
          // Funções com vista parcial recebem sempre o conjunto inteiro do que veem, para o que deixou de ser delas desaparecer.
          const [{top}] = await q<{top: string | number | null}>('select max(seq) as top from records where org_id=$1',[user.org_id]), now = Number(top ?? 0);
          if (now === since && !asked.length) return {rows:[],now,as,me:me(user)};
          const rows = await everything(), see = sight(user,rows), out = rows.map(r => ({kind:r.kind,id:r.id,version:r.version,data:see(r.kind,r.data!)})).filter(r => r.data), has = new Set(out.map(r => r.kind + ':' + r.id));
          return {rows:[...out,...asked.filter(([k,i]) => !has.has(k + ':' + i)).map(([kind,id]) => ({kind,id,version:0,data:null}))],now,as,full:true,me:me(user)};
        }
        const rows = await q<{kind: string; id: string; data: unknown; version: number; seq: string | number}>('select kind,id,data,version,seq from records where org_id=$1 and (seq>$2 or (kind,id) in (select * from unnest($3::text[],$4::text[]))) order by seq',[user.org_id,since,asked.map(a => a[0]),asked.map(a => a[1])]);
        return {rows:rows.map(({kind,id,data,version}) => ({kind,id,data,version})),now:rows.reduce((m,r) => Math.max(m,Number(r.seq)),since),as,me:me(user)};
      });
    },
    'GET /api/team':async ({user}) => (office(user),{members:await db.query('select id,name,email,role,driver_id as "driverId" from users where org_id=$1 order by role,name',[user.org_id]),keys:user.role === 'admin' ? await db.query('select id,name,hint,used_at as used from api_keys where org_id=$1 order by name',[user.org_id]) : []}),
    'DELETE /api/team/:id':async ({user,id}) => { admin(user); if (id === user.id) throw new Wrong('Não pode retirar-se a si.'); await db.query('delete from users where id=$1 and org_id=$2',[id,user.org_id]); return {ok:true}; },
    'POST /api/team/:id':async ({user,id,body}) => { admin(user); if (id === user.id) throw new Wrong('Não pode mudar a sua própria função.'); const [role,driver] = await roleOf(user.org_id,body); await db.query('update users set role=$3,driver_id=$4 where id=$1 and org_id=$2',[id,user.org_id,role,driver]); return {ok:true}; },
    'POST /api/invites':async ({user,body}) => { admin(user); const code = token(15), [role,driver] = await roleOf(user.org_id,body); await db.query(`insert into invites(code,org_id,role,driver_id,expires_at) values($1,$2,$3,$4,now()+interval '7 days')`,[digest(code),user.org_id,role,driver]); return {code}; },
    'POST /api/keys':async ({user,body}) => { admin(user); const key = 'cais_' + token(24); await db.query('insert into api_keys(id,org_id,name,hint,hash) values($1,$2,$3,$4,$5)',[token(9),user.org_id,str(body.name,'Nome',60),key.slice(0,9),digest(key)]); return {key}; },
    'DELETE /api/keys/:id':async ({user,id}) => { admin(user); await db.query('delete from api_keys where id=$1 and org_id=$2',[id,user.org_id]); return {ok:true}; },
    // Posição do veículo: só a última, só enquanto a volta dura, e só porque o motorista a ligou.
    'POST /api/position':async ({user,body}) => { const id = str(body.loadId,'Carga',80), lat = Number(body.lat), lon = Number(body.lon), acc = Number(body.acc) || null; if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new Wrong('A posição não é válida.'); if (user.role === 'warehouse' || !(await sees(user,id))) throw new Wrong('Esta carga não é sua.',403); if (!fixes(user.id)) return {ok:true}; const out = (await db.query(`select 1 from records where org_id=$1 and kind='loads' and id=$2 and data->>'state'='out'`,[user.org_id,id])).length > 0; if (!out) return {ok:false}; await db.query('insert into positions(org_id,load_id,lat,lon,acc) values($1,$2,$3,$4,$5) on conflict(org_id,load_id) do update set lat=excluded.lat,lon=excluded.lon,acc=excluded.acc,at=now()',[user.org_id,id,lat,lon,acc]); return {ok:true}; },
    'DELETE /api/position/:id':async ({user,id}) => { if (!(await sees(user,id))) throw new Wrong('Esta carga não é sua.',403); await db.query('delete from positions where org_id=$1 and load_id=$2',[user.org_id,id]); return {ok:true}; },
    'GET /api/position':async ({user}) => { office(user); return {fixes:(await db.query<{id: string; lat: number; lon: number; acc: number | null; at: string}>(`select p.load_id as id,p.lat,p.lon,p.acc,p.at from positions p join records r on r.org_id=p.org_id and r.kind='loads' and r.id=p.load_id where p.org_id=$1 and r.data->>'state'='out' and p.at>now()-interval '3 hours'`,[user.org_id]))}; },
    'GET /api/push':async () => ({key:(await vapid(db.query)).publicKey}),
    'POST /api/push':async ({user,body}) => { const s = readSubscription(body); await db.query('insert into pushes(endpoint,org_id,user_id,p256dh,auth) values($1,$2,$3,$4,$5) on conflict(endpoint) do update set org_id=excluded.org_id,user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth',[s.endpoint,user.org_id,user.id,s.p256dh,s.auth]); await db.query('delete from pushes where user_id=$1 and endpoint not in (select endpoint from pushes where user_id=$1 order by at desc limit 8)',[user.id]); return {ok:true}; },
    'POST /api/pushoff':async ({user,body}) => { await db.query('delete from pushes where user_id=$1 and endpoint=$2',[user.id,String(body.endpoint ?? '')]); return {ok:true}; },
    'POST /api/pushtest':async ({user}) => { if (!tries('push:' + user.id)) throw new Wrong('Espere uns minutos.',429); return {sent:await sendTo(db.query,user.id,{title:'Avisos ligados',body:'É assim que os avisos do Cais Carga aparecem.',url:'#',tag:'teste'})}; },
    'GET /api/backups':async ({user}) => { admin(user); return {copies:await listCopies(db.query,user.org_id),outside:await outsideState(db.query)}; },
    'POST /api/backups':async ({user}) => { admin(user); if (!tries('copy:' + user.org_id)) throw new Wrong('Já fez várias cópias agora. Espere uns minutos.',429); return snapshot(db.query,user.org_id,'manual-' + new Date().toISOString().replace(/\D/g,'').slice(0,17),'manual'); },
    'POST /api/backups/:id':async ({user,id}) => { admin(user); return restoreCopy(db,user.org_id,id,put); },
    'GET /api/roads':async () => ({on:Boolean(conf),limits:conf?.kind === 'valhalla'}),
    'POST /api/roads':async ({user,body}) => { office(user); if (!conf) throw new Wrong('Não há serviço de estradas ligado.',409); if (!roadCalls(user.org_id)) throw new Wrong('Muitos pedidos de estradas. Tente daqui a pouco.',429); return matrix(db,conf,body); },
    'GET /api/woobzy':async ({user}) => { admin(user); return linkState(db.query,user.org_id); },
    'POST /api/woobzy':async ({user,body}) => { admin(user); if (!tries('link:' + user.org_id)) throw new Wrong('Muitas tentativas. Espere uns minutos.',429); return link(db.query,user.org_id,body); },
    'DELETE /api/woobzy':async ({user}) => { admin(user); return unlink(db.query,user.org_id); },
    'POST /api/woobzy/send':async ({user}) => { admin(user); await db.query(`update outbox set next_at=now() where org_id=$1 and state='wait'`,[user.org_id]); await pump(db); return linkState(db.query,user.org_id); },
    'DELETE /api/woobzy/:id':async ({user,id}) => { admin(user); await db.query(`delete from outbox where org_id=$1 and id=$2 and state='review'`,[user.org_id,id]); return {ok:true}; },
    'PUT /api/photos/:id':async ({user,id,body}) => { const url = str(body.url,'Fotografia',4_000_000); if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) throw new Wrong('A fotografia não é válida.'); if (!(await sees(user,str(body.loadId,'Carga',80)))) throw new Wrong('Esta carga não é sua.',403); await db.query('insert into photos(org_id,id,load_id,url) values($1,$2,$3,$4) on conflict do nothing',[user.org_id,id,str(body.loadId,'Carga',80),url]); return {ok:true}; },
    'GET /api/photos/:id':async ({user,id}) => { const [p] = await db.query<{url: string; load_id: string}>('select url,load_id from photos where org_id=$1 and id=$2',[user.org_id,id]); if (!p || !(await sees(user,p.load_id))) throw new Wrong('Fotografia não encontrada.',404); return {url:p.url}; },
    'GET /api/offers':async ({user}) => { office(user); const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date()); const rows = await db.query<{org_id: string; company: string; data: Record<string,unknown>}>(`select r.org_id,o.name as company,r.data from records r join orgs o on o.id=r.org_id where r.kind='offers' and r.data is not null and r.data->>'open'='true' and r.data->>'date'>=$1 order by r.data->>'date' limit 200`,[day]); return {offers:rows.map(({org_id,company,data:d}) => ({id:d.id,from:d.from,to:d.to,date:d.date,m3:d.m3,kg:d.kg,price:d.price,contact:d.contact,note:d.note,company,mine:org_id === user.org_id}))}; }
  };
  async function api(req: IncomingMessage, res: ServerResponse, path: string, ip: string) {
    const c = {req,res,body:{},id:'',ip} as unknown as Ctx, method = req.method ?? 'GET';
    if (path === '/api/v1/plan' || path === '/api/v1/orders') {
      if (method !== 'POST') throw new Wrong('Use POST.',405);
      const key = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
      if (!key) throw new Wrong('Falta a chave da API no cabeçalho Authorization.',401);
      if (!calls(digest(key))) throw new Wrong('Passou o limite de 60 pedidos por minuto.',429);
      const [k] = await db.query<{org_id: string}>('update api_keys set used_at=now() where hash=$1 returning org_id',[digest(key)]);
      if (!k) throw new Wrong('A chave da API não é válida.',401);
      if (path === '/api/v1/orders') {
        const body = await read(req,1_000_000), day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date());
        return db.tx(async q => {
          await q('select id from orgs where id=$1 for update',[k.org_id]);
          const rows = async <T>(kind: string) => (await q<{data: T}>('select data from records where org_id=$1 and kind=$2 and data is not null',[k.org_id,kind])).map(r => r.data);
          let got; try { got = readOrders(body,await rows<Goods>('goods'),() => token(9),day); } catch (e) { throw new Wrong((e as Error).message); }
          const before = new Map((await rows<Order>('orders')).map(o => [o.id,o]));
          const keep = (kind: string, x: {id: string}) => put(q,k.org_id,kind,x.id,x);
          // O que já está numa carga não muda por fora: quem planeou tem de saber.
          const orders = got.orders.map(o => ({o,planned:Boolean(before.get(o.id)?.loadId),isNew:!before.has(o.id)}));
          for (const g of got.goods) await keep('goods',g);
          for (const {o,planned} of orders) if (!planned) await keep('orders',o);
          return {orders:orders.map(({o,planned,isNew}) => ({number:o.number,result:planned ? 'planned' : isNew ? 'created' : 'updated'})),newGoods:got.goods.map(g => ({code:g.code || undefined,name:g.name,needsSize:Boolean(g.rough)}))};
        });
      }
      const ask = readRequest(await read(req,1_000_000),await data<Vehicle>(k.org_id,'vehicles'),await data<Goods>(k.org_id,'goods'));
      return answer(ask,await planJob(jobOf(ask)));
    }
    const parts = path.split('/'), wild = parts.length === 4 ? `${method} ${parts.slice(0,3).join('/')}/:id` : '', name = `${method} ${path}`, free = open[name], run = free ?? priv[name] ?? priv[wild];
    if (!run) throw new Wrong('Esta morada não existe.',404);
    if (!free) { const u = await who(req); if (!u) throw new Wrong('Inicie sessão.',401); c.user = u; }
    if (wild && !priv[name] && !free) { c.id = decodeURIComponent(parts[3]); if (!/^[\w-]{1,180}$/.test(c.id)) throw new Wrong('Identificador inválido.'); }
    if (method === 'POST' || method === 'PUT') c.body = await read(req,method === 'PUT' ? 4_200_000 : 8_000_000);
    return run(c);
  }
  return createServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','no-referrer'); res.setHeader('X-Frame-Options','DENY');
    const path = (req.url ?? '/').split('?')[0], ip = (process.env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() : '') || req.socket.remoteAddress || '';
    if (path.startsWith('/api/')) {
      let status = 200, out: unknown;
      try { out = await api(req,res,path,ip); } catch (e) { if (e instanceof Wrong) { status = e.status; out = {error:e.message}; } else { console.error(e); status = 500; out = {error:'O servidor teve um problema. Tente de novo.'}; } }
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(out));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
    let file = '';
    try { file = join(folder,normalize(decodeURIComponent(path))); } catch { /* caminho mal escrito */ }
    if (!file.startsWith(folder) || !existsSync(file) || !statSync(file).isFile()) { if (extname(path)) return void res.writeHead(404).end(); file = join(folder,'index.html'); }
    if (!existsSync(file)) return void res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'}).end('Falta construir a aplicação: npm run build');
    res.writeHead(200,{'Content-Type':MIME[extname(file)] ?? 'application/octet-stream','Cache-Control':/-[\w-]{8}\.\w+$/.test(file) ? 'public,max-age=31536000,immutable' : 'no-cache'});
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  });
}
