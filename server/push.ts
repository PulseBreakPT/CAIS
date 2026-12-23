// Avisos no telemóvel: o motorista sabe da volta nova ou mudada; o escritório sabe logo do que correu mal.
import * as kit from 'web-push';
import type {Check, Load} from '../src/cargo/types';
import {isSerious} from '../src/cargo/checks';
import type {Db} from './db';
import {Wrong} from './plan-api';

type Query = Db['query'];
const webpush = (kit as unknown as {default?: typeof kit}).default ?? kit;
export const meta = async (q: Query, key: string) => (await q<{value: string}>('select value from meta where key=$1',[key]))[0]?.value;
let keys: {publicKey: string; privateKey: string} | null = null;
// As chaves dos avisos nascem uma vez e ficam na base: trocá-las obrigava toda a gente a voltar a ligar.
export async function vapid(q: Query) {
  if (keys) return keys;
  await q('insert into meta(key,value) values($1,$2) on conflict do nothing',['vapid',JSON.stringify(webpush.generateVAPIDKeys())]);
  return keys = JSON.parse((await meta(q,'vapid'))!) as NonNullable<typeof keys>;
}
export const forgetKeys = () => { keys = null; };
// Só se fala com os serviços de avisos dos navegadores: o endereço vem do aparelho e não pode apontar para outro lado.
const SERVICES = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
export function readSubscription(b: Record<string,unknown>) {
  const k = (b.keys ?? {}) as Record<string,unknown>; let u: URL; try { u = new URL(String(b.endpoint ?? '')); } catch { throw new Wrong('Este navegador não deu um endereço de avisos.'); }
  if (u.protocol !== 'https:' && process.env.CAIS_ALLOW_LOCAL !== '1' || !SERVICES.test(u.hostname) && process.env.CAIS_ALLOW_LOCAL !== '1' || u.href.length > 1000 || !/^[\w-]{80,100}=*$/.test(String(k.p256dh)) || !/^[\w-]{20,30}=*$/.test(String(k.auth))) throw new Wrong('Este navegador não é conhecido para receber avisos.');
  return {endpoint:u.href,p256dh:String(k.p256dh),auth:String(k.auth)};
}
export interface Alert { id: string; to: {driver?: string | null; office?: true}; title: string; body: string; url: string; wait?: number; once?: boolean } // wait = segundos a juntar mudanças seguidas; once = nunca se repete
const when = (l: Load) => new Date(l.date + 'T12:00:00Z').toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long'}) + (l.start ? `, às ${l.start}` : '');
const shape = (l: Load) => JSON.stringify([l.date,l.start ?? '',l.vehicleId,l.stops.map(s => [s.id,s.name,s.address,s.from ?? '',s.to ?? ''])]);
// O que esta mudança numa carga tem para contar, e a quem.
export function alertsOf(was: Load | null, now: Load | null, today: string): Alert[] {
  const out: Alert[] = [], live = (l: Load | null) => l && l.state !== 'done' && (l.date >= today || l.state === 'out') && l.stops.length ? l : null, name = (l: Load) => l.name || l.number, a = live(was), b = live(now);
  if (b?.driverId && b.lines.length) {
    const url = '#motorista-' + b.id, id = b.id + '-volta', text = `${name(b)}: ${when(b)}, ${b.stops.length} ${b.stops.length === 1 ? 'paragem' : 'paragens'}.`;
    if (a?.driverId !== b.driverId || !a.lines.length) out.push({id,to:{driver:b.driverId},title:'Tem uma volta nova',body:text,url,wait:60});
    else if (shape(a) !== shape(b)) out.push({id,to:{driver:b.driverId},title:'A sua volta mudou',body:text,url,wait:b.state === 'out' ? 5 : 60});
  }
  if (a?.driverId && a.driverId !== b?.driverId) out.push({id:a.id + '-saiu',to:{driver:a.driverId},title:'Já não faz esta volta',body:`${name(a)}, ${when(a)}.`,url:'#motorista',wait:60});
  if (now) for (const s of now.stops) { const p = s.proof; if (!p || was?.stops.find(x => x.id === s.id)?.proof) continue;
    if (!p.by) out.push({id:`${now.id}-${s.id}-falha`,to:{office:true},title:`Entrega falhada: ${s.name}`,body:`${p.note || 'Sem motivo escrito'}. ${name(now)}${now.driver && `, ${now.driver}`}`,url:'#acompanhar',once:true});
    else if (p.issues.length) out.push({id:`${now.id}-${s.id}-problema`,to:{office:true},title:`Problema na entrega: ${s.name}`,body:p.issues.map(i => `${i.qty} ${{falta:'em falta',danificado:'com danos',recusado:'recusado(s)'}[i.why]}`).join(', ') + `. ${name(now)}`,url:'#reclamacoes',once:true}); }
  return out;
}
export const checkAlert = (c: Check, vehicle: string): Alert[] => isSerious(c) ? [{id:`${c.id}-grave`,to:{office:true},title:`Veículo parado: ${vehicle}`,body:c.items.filter(i => i.grade === 'serious').map(i => i.note || i.name).join('; ').slice(0,200),url:'#veiculos-verificacoes',once:true}] : [];
// Guarda para enviar a quem tem os avisos ligados, menos a quem fez a mudança.
export async function tell(q: Query, org: string, by: string, list: Alert[]) {
  for (const a of list) {
    const users = await q<{id: string}>(`select distinct u.id from users u join pushes p on p.user_id=u.id where u.org_id=$1 and u.id<>$2 and ${a.to.office ? `u.role in ('admin','member')` : 'u.driver_id=$3'}`,a.to.office ? [org,by] : [org,by,a.to.driver]);
    // Uma volta nova que muda antes de o aviso sair continua a ser uma volta nova.
    for (const u of users) await q(`insert into alerts(org_id,id,user_id,title,body,url,send_at) values($1,$2,$3,$4,$5,$6,now()+$7*interval '1 second') on conflict(org_id,id,user_id) do ${a.once ? 'nothing' : `update set title=case when alerts.sent_at is null and alerts.title like 'Tem uma volta nova%' and excluded.title like 'A sua volta%' then alerts.title else excluded.title end,body=excluded.body,url=excluded.url,send_at=excluded.send_at,sent_at=null`}`,[org,a.id,u.id,a.title.slice(0,120),a.body.slice(0,300),a.url,a.wait ?? 0]);
  }
}
async function deliver(q: Query, s: {endpoint: string; p256dh: string; auth: string}, message: object) {
  const k = await vapid(q);
  try { const r = webpush.generateRequestDetails({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},JSON.stringify(message),{vapidDetails:{subject:process.env.PUBLIC_URL?.startsWith('https://') ? process.env.PUBLIC_URL : 'https://github.com/PulseBreakPT/CAIS',...k},TTL:3 * 3600,urgency:'high'}); const {'Content-Length':_,...headers} = r.headers as Record<string,string>, got = await fetch(r.endpoint,{method:'POST',headers,body:new Uint8Array(r.body as Buffer),redirect:'error',signal:AbortSignal.timeout(15000)}); await got.body?.cancel(); if ([403,404,410].includes(got.status)) await q('delete from pushes where endpoint=$1',[s.endpoint]); return got.ok; }
  catch (e) { console.error('Aviso por enviar:',(e as Error).message); return false; }
}
export async function sendTo(q: Query, user: string, message: {title: string; body: string; url: string; tag: string}) { let n = 0; for (const s of await q<{endpoint: string; p256dh: string; auth: string}>('select endpoint,p256dh,auth from pushes where user_id=$1',[user])) if (await deliver(q,s,message)) n++; return n; }
let busy = false;
export async function pumpAlerts(db: Db) {
  if (busy) return 0;
  busy = true;
  try {
    // Marca-se antes de enviar: mais vale perder um aviso do que repeti-lo sem fim.
    const rows = await db.query<{id: string; user_id: string; title: string; body: string; url: string}>(`update alerts set sent_at=now() where (org_id,id,user_id) in (select org_id,id,user_id from alerts where sent_at is null and send_at<=now() order by send_at limit 50 for update skip locked) returning id,user_id,title,body,url`); let n = 0;
    for (const r of rows) n += await sendTo(db.query,r.user_id,{title:r.title,body:r.body,url:r.url,tag:r.id});
    await db.query(`delete from alerts where sent_at<now()-interval '7 days'`);
    return n;
  } finally { busy = false; }
}
