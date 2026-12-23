// Resposta ao WoobzY: quando uma encomenda de lá sai ou é entregue, avisa-se lá com a prova. O que falha fica à espera.
import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto';
import {lookup as find} from 'node:dns';
import {request as plain} from 'node:http';
import {request as safe} from 'node:https';
import {BlockList, isIP, type LookupFunction} from 'node:net';
import type {Goods, Load, Order, Vehicle} from '../src/cargo/types';
import type {Db} from './db';
import {Wrong} from './plan-api';
import {sumOf, type Run} from './watch';

const secret = () => process.env.CAIS_SECRET ?? '', local = () => process.env.CAIS_ALLOW_LOCAL === '1', key = () => createHash('sha256').update('woobzy:' + secret()).digest();
export const linkReady = () => secret().length >= 16;
export function seal(text: string) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm',key(),iv), out = Buffer.concat([c.update(text,'utf8'),c.final()]); return Buffer.concat([iv,c.getAuthTag(),out]).toString('base64'); }
export function unseal(text: string) { const b = Buffer.from(text,'base64'), d = createDecipheriv('aes-256-gcm',key(),b.subarray(0,12)); d.setAuthTag(b.subarray(12,28)); return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'); }
// O endereço é escrito por pessoas: nunca pode apontar para dentro da rede do servidor.
const inside = new BlockList();
for (const [ip,n] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.168.0.0',16],['198.18.0.0',15],['224.0.0.0',3]] as const) inside.addSubnet(ip,n,'ipv4');
for (const [ip,n] of [['::',128],['::1',128],['64:ff9b::',96],['fc00::',7],['fe80::',10],['ff00::',8]] as const) inside.addSubnet(ip,n,'ipv6');
export const isPrivate = (ip: string) => { const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1] ?? ip, kind = isIP(v4); return !kind || inside.check(v4,kind === 4 ? 'ipv4' : 'ipv6') || kind === 6 && /^::ffff:/i.test(ip); };
export function readUrl(text: unknown) {
  let u: URL; try { u = new URL(String(text ?? '').trim()); } catch { throw new Wrong('O endereço do WoobzY não é válido.'); }
  const host = u.hostname.replace(/^\[|\]$/g,'');
  if (u.username || u.password || u.protocol !== 'https:' && !(local() && u.protocol === 'http:') || !local() && (isIP(host) && isPrivate(host) || !host.includes('.') && !isIP(host))) throw new Wrong('Use o endereço público do WoobzY, começado por https://.');
  return (u.origin + u.pathname).replace(/\/+$/,'');
}
class Refused extends Error {}
// A morada verificada é a mesma a que se liga: um nome que mude a meio não passa.
const pinned: LookupFunction = (host,options,done) => find(host,{...options,all:true},(e,list) => { if (e) return done(e,'',4); if (!local() && list.some(a => isPrivate(a.address))) return done(new Error('morada privada'),'',4); if (options.all) (done as unknown as (e: null, l: typeof list) => void)(null,list); else done(null,list[0].address,list[0].family); });
function call(base: string, token: string, body?: unknown, path = ''): Promise<Record<string,unknown>> {
  const url = new URL(base + '/api/integration/cargo' + path), text = body === undefined ? '' : JSON.stringify(body);
  return new Promise((ok,fail) => {
    const req = (url.protocol === 'https:' ? safe : plain)(url,{method:body === undefined ? 'GET' : 'POST',lookup:pinned,timeout:15000,headers:{Authorization:'Bearer ' + token,...(text ? {'Content-Type':'application/json','Content-Length':Buffer.byteLength(text)} : {})}},res => {
      let out = ''; res.setEncoding('utf8'); res.on('data',c => { out += c; if (out.length > 100_000) req.destroy(new Error('grande')); });
      res.on('end',() => { if (res.statusCode === 401 || res.statusCode === 403 || res.statusCode === 404) return fail(new Refused('O WoobzY não aceitou a chave. Confirme se ainda é válida e se pode atualizar encomendas.')); if (res.statusCode !== 200) return fail(new Error(`O WoobzY respondeu com o erro ${res.statusCode}.`)); try { ok(JSON.parse(out)); } catch { fail(new Error('A resposta não veio do WoobzY.')); } });
    });
    req.on('timeout',() => req.destroy(new Error('tempo'))); req.on('error',() => fail(new Error('Não foi possível chegar ao WoobzY.'))); req.end(text || undefined);
  });
}
type Query = Db['query'];
const when = (x: unknown) => typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? new Date(x).toISOString() : null;
export async function link(q: Query, org: string, body: Record<string,unknown>) {
  if (!linkReady()) throw new Wrong('O servidor ainda não tem a variável CAIS_SECRET.',409);
  const url = readUrl(body.url), token = typeof body.key === 'string' ? body.key.trim() : ''; if (!/^[\w.-]{20,200}$/.test(token)) throw new Wrong('Cole a chave completa.');
  let hello; try { hello = await call(url,token); } catch (e) { throw new Wrong((e as Error).message,502); }
  if (hello.service !== 'woobzy') throw new Wrong('Este endereço não é de um WoobzY com esta ligação.',502);
  await q(`insert into links(org_id,url,secret,expires_at,checked_at) values($1,$2,$3,$4,now()) on conflict(org_id) do update set url=excluded.url,secret=excluded.secret,expires_at=excluded.expires_at,checked_at=now(),runs_sum=null,error=''`,[org,url,seal(token),when(hello.expires_at)]);
  await q(`update outbox set next_at=now() where org_id=$1 and state='wait'`,[org]);
  return {ok:true};
}
export async function linkState(q: Query, org: string) {
  const [l] = await q<{url: string; error: string; last_at: string | null; expires_at: string | null}>('select url,error,last_at,expires_at from links where org_id=$1',[org]), rows = await q<{id: string; state: string; payload: {order: string; type: string}; reason: string}>(`select id,state,payload,reason from outbox where org_id=$1 and state in ('wait','review') order by at`,[org]);
  return {ready:linkReady(),on:Boolean(l),url:l?.url ?? '',error:l?.error ?? '',last:l?.last_at ?? null,expires:l?.expires_at ?? null,waiting:rows.filter(r => r.state === 'wait').length,review:rows.filter(r => r.state === 'review').map(r => ({id:r.id,title:`Encomenda ${r.payload.order}`,reason:r.reason}))};
}
export const unlink = async (q: Query, org: string) => { await q('delete from links where org_id=$1',[org]); await q('delete from outbox where org_id=$1',[org]); return {ok:true}; };
export interface Notice { order: string; type: 'out' | 'delivered' | 'failed'; at: string; vehicle: string; driver: string; receiver: string; note: string; signature: string; items: {code: string; name: string; qty: number}[]; damaged: string; photoId: string }
// O que há de novo para contar entre a versão antiga e a nova desta carga.
export function noticesOf(was: Load | null, now: Load, orders: Map<string,Order>, goods: Map<string,Goods>, vehicle?: Vehicle): {id: string; notice: Notice}[] {
  const gone = (l: Load | null) => l?.state === 'out' || l?.state === 'done', out: {id: string; notice: Notice}[] = [];
  for (const s of now.stops) {
    const o = s.orderId?.startsWith('p-woobzy-') ? orders.get(s.orderId) : undefined; if (!o) continue;
    const p = s.proof, lines = now.lines.filter(l => l.stopId === s.id && !l.pick), lost = (id: string) => (p?.issues ?? []).filter(i => i.lineId === id && i.why !== 'danificado').reduce((n,i) => n + i.qty,0), went = (id: string, qty: number) => now.plan ? now.plan.placed.filter(b => b.key.slice(0,b.key.lastIndexOf('-')) === id).length : qty;
    const base = {order:o.number,vehicle:vehicle ? [vehicle.name,vehicle.plate].filter(Boolean).join(', ') : '',driver:now.driver,receiver:'',note:'',signature:'',damaged:'',photoId:'',items:lines.map(l => ({code:goods.get(l.goodsId)?.code ?? '',name:goods.get(l.goodsId)?.name ?? '',qty:Math.max(0,went(l.id,l.qty) - (p ? lost(l.id) : 0))}))};
    const add = (type: Notice['type'], at: string, more: Partial<Notice> = {}) => out.push({id:`${now.id}-${s.id}-${type}`.slice(0,170),notice:{...base,type,at,...more}});
    if (gone(now) && !gone(was)) add('out',now.left ?? new Date().toISOString());
    if (p && !was?.stops.find(x => x.id === s.id)?.proof) add(p.by ? 'delivered' : 'failed',p.at,{receiver:p.by,note:p.note,signature:p.strokes ?? '',photoId:p.photos[0] ?? '',damaged:p.issues.filter(i => i.why === 'danificado').map(i => `${i.qty} × ${goods.get(lines.find(l => l.id === i.lineId)?.goodsId ?? '')?.name ?? 'artigo'}`).join(', ')});
  }
  return out;
}
// Entrega dada a uma transportadora: sai quando se marca, e fica entregue quando ela confirma.
export function shippedNotices(was: Order | null, now: Order, goods: Map<string,Goods>, carrier: string): {id: string; notice: Notice}[] {
  const s = now.ship; if (!s || !now.id.startsWith('p-woobzy-')) return [];
  const base = {order:now.number,vehicle:carrier,driver:'',receiver:'',note:s.ref ? `Referência ${s.ref}` : '',signature:'',damaged:'',photoId:'',items:now.lines.filter(l => !l.pick).map(l => ({code:goods.get(l.goodsId)?.code ?? '',name:goods.get(l.goodsId)?.name ?? '',qty:l.qty}))}, key = `${now.id}-${s.at.replace(/\D/g,'')}`;
  return [...(was?.ship?.at !== s.at ? [{id:key + '-out',notice:{...base,type:'out' as const,at:s.at}}] : []),...(s.done && !was?.ship?.done ? [{id:key + '-delivered',notice:{...base,type:'delivered' as const,at:s.done,receiver:s.by ?? ''}}] : [])];
}
// As voltas dos próximos dias, com a hora prevista de cada encomenda. Só segue quando muda, ou de meia em meia hora para se saber que está em dia.
export async function sendRuns(q: Query, org: string, runs: Run[]) {
  if (!linkReady()) return;
  const [l] = await q<{url: string; secret: string; runs_sum: string | null; fresh: boolean; checked: boolean}>(`select url,secret,runs_sum,coalesce(runs_at>now()-interval '30 minutes',false) as fresh,coalesce(checked_at>now()-interval '12 hours',false) as checked from links where org_id=$1`,[org]); if (!l) return;
  const token = unseal(l.secret), sum = sumOf(runs);
  if (!l.checked) { const hello = await call(l.url,token); await q('update links set checked_at=now(),expires_at=$2 where org_id=$1',[org,when(hello.expires_at)]); }
  if (l.runs_sum === sum && l.fresh) return;
  // Um WoobzY mais antigo não tem esta parte: marca-se a tentativa, para não insistir a cada minuto.
  await q('update links set runs_at=now(),runs_sum=$2 where org_id=$1',[org,sum]);
  try { await call(l.url,token,{runs},'/runs'); } catch (e) { if (!(e instanceof Refused)) await q('update links set runs_sum=null where org_id=$1',[org]); }
}
export async function enqueue(q: Query, org: string, list: {id: string; notice: Notice}[]) { for (const {id,notice} of list) await q('insert into outbox(org_id,id,payload) values($1,$2,$3) on conflict do nothing',[org,id,JSON.stringify(notice)]); }
let busy = false;
// Envia o que está à espera. Cada aviso só sai uma vez de cada servidor e o WoobzY reconhece repetidos pelo número.
export async function pump(db: Db) {
  if (busy || !linkReady()) return 0;
  busy = true; let sent = 0;
  try {
    const rows = await db.query<{org_id: string; id: string; payload: Notice; tries: number; url: string; secret: string}>(`update outbox o set tries=o.tries+1,next_at=now()+least(interval '1 hour',interval '30 seconds'*power(2,least(o.tries,10))) from links l where l.org_id=o.org_id and (o.org_id,o.id) in (select org_id,id from outbox where state='wait' and next_at<=now() and org_id in (select org_id from links) order by at limit 20 for update skip locked) returning o.org_id,o.id,o.payload,o.tries,l.url,l.secret`);
    rows.sort((a,b) => a.payload.at.localeCompare(b.payload.at));
    for (const r of rows) {
      const {photoId,...notice} = r.payload; let photo = '', error = '';
      if (photoId) {
        const got = await db.query<{id: string; url: string}>('select id,url from photos where org_id=$1 and id=any($2::text[]) order by length(url)',[r.org_id,[photoId,photoId + '-p']]); photo = got.find(p => p.url.length <= 130_000)?.url ?? '';
        // A fotografia chega depois dos dados. Espera-se por ela, mas não para sempre.
        if (!photo && r.tries <= 5) { await db.query(`update outbox set next_at=now()+interval '20 seconds' where org_id=$1 and id=$2`,[r.org_id,r.id]); continue; }
      }
      try {
        const a = await call(r.url,unseal(r.secret),{...notice,id:r.id,photo}), review = a.result === 'review';
        await db.query('update outbox set state=$3,reason=$4 where org_id=$1 and id=$2',[r.org_id,r.id,review ? 'review' : 'sent',review ? String(a.reason ?? '').slice(0,300) : '']); sent++;
      } catch (e) { error = e instanceof Refused || (e as Error).message.includes('WoobzY') ? (e as Error).message : 'A chave guardada já não se consegue ler. Volte a ligar.'; }
      await db.query(error ? 'update links set error=$2 where org_id=$1' : `update links set error=$2,last_at=now() where org_id=$1`,[r.org_id,error]);
    }
    await db.query(`delete from outbox where state='sent' and at<now()-interval '30 days'`);
  } finally { busy = false; }
  return sent;
}
