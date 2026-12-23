// Cópias de segurança. Dentro: o estado de cada empresa, todos os dias, para desfazer enganos. Fora: a base inteira, cifrada, para sobreviver ao servidor.
import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes} from 'node:crypto';
import {createReadStream, createWriteStream, mkdirSync, mkdtempSync, openSync, readdirSync, readSync, closeSync, rmSync, statSync, renameSync} from 'node:fs';
import {request as plain} from 'node:http';
import {request as safe} from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGunzip, createGzip, gunzipSync, gzipSync} from 'node:zlib';
import type {Db} from './db';
import {Wrong} from './plan-api';
import {meta} from './push';
import {lisbonDay} from './watch';

type Query = Db['query'];
const sum = (text: string) => createHash('sha256').update(text).digest('hex'), KEEP = 14, SAFE = 5;
interface Row { kind: string; id: string; data: Record<string,unknown> }
const alive = (q: Query, org: string) => q<Row>('select kind,id,data from records where org_id=$1 and data is not null order by kind,id',[org]);
const label = (rows: Row[]) => Object.fromEntries(['loads','orders','goods','vehicles','drivers'].map(k => [k,rows.filter(r => r.kind === k).length]));
export async function snapshot(q: Query, org: string, id: string, why: 'dia' | 'manual' | 'antes') {
  const rows = await alive(q,org), text = JSON.stringify(rows), data = gzipSync(text).toString('base64');
  // Só vale o que se consegue voltar a ler.
  if (sum(gunzipSync(Buffer.from(data,'base64')).toString('utf8')) !== sum(text)) throw new Error('A cópia não ficou legível.');
  await q('insert into backups(org_id,id,why,counts,sum,data) values($1,$2,$3,$4,$5,$6) on conflict(org_id,id) do nothing',[org,id,why,JSON.stringify(label(rows)),sum(text),data]);
  // Ficam 14 dias, as segundas-feiras das últimas 8 semanas e as últimas cópias feitas antes de repor.
  await q(`delete from backups where org_id=$1 and why='dia' and at<now()-interval '${KEEP} days' and (extract(isodow from at)<>1 or at<now()-interval '8 weeks')`,[org]);
  await q(`delete from backups where org_id=$1 and why<>'dia' and id not in (select id from backups where org_id=$1 and why<>'dia' order by at desc limit ${SAFE})`,[org]);
  return {id,counts:label(rows)};
}
export const listCopies = (q: Query, org: string) => q('select id,why,at,counts,length(data) as size from backups where org_id=$1 order by at desc',[org]);
// Repor passa pela troca de dados normal: todos os aparelhos recebem o que mudou. Antes, guarda-se o que está.
export async function restoreCopy(db: Db, org: string, id: string, put: (q: Query, org: string, kind: string, id: string, data: unknown) => Promise<unknown>) {
  return db.tx(async q => {
    await q('select id from orgs where id=$1 for update',[org]);
    const [b] = await q<{data: string; sum: string}>('select data,sum from backups where org_id=$1 and id=$2',[org,id]); if (!b) throw new Wrong('Esta cópia já não existe.',404);
    const text = gunzipSync(Buffer.from(b.data,'base64')).toString('utf8'); if (sum(text) !== b.sum) throw new Wrong('Esta cópia está estragada. Escolha outra.',409);
    await snapshot(q,org,'antes-' + new Date().toISOString().replace(/\D/g,'').slice(0,17),'antes');
    const then = JSON.parse(text) as Row[], now = new Map((await alive(q,org)).map(r => [r.kind + ':' + r.id,JSON.stringify(r.data)])), kept = new Set(then.map(r => r.kind + ':' + r.id)); let changed = 0, removed = 0;
    for (const r of then) if (now.get(r.kind + ':' + r.id) !== JSON.stringify(r.data)) { await put(q,org,r.kind,r.id,r.data); changed++; }
    for (const key of now.keys()) if (!kept.has(key)) { const at = key.indexOf(':'); await put(q,org,key.slice(0,at),key.slice(at + 1),null); removed++; }
    return {changed,removed};
  });
}
// Ficheiro de fora: CAIS1, 12 bytes de início, linhas JSON comprimidas e cifradas (AES-256-GCM), 16 bytes de selo.
const MAGIC = Buffer.from('CAIS1'), TABLES: [string,string][] = [['meta','key'],['orgs','id'],['users','id'],['api_keys','id'],['links','org_id'],['records','org_id,kind,id'],['photos','org_id,id']];
const secret = () => process.env.CAIS_SECRET ?? '', key = () => { if (secret().length < 16) throw new Error('Falta a variável CAIS_SECRET, com pelo menos 16 caracteres.'); return createHash('sha256').update('copia:' + secret()).digest(); };
async function* dump(q: Query): AsyncGenerator<string> {
  const counts: Record<string,number> = {};
  yield JSON.stringify({cais:1,at:new Date().toISOString()}) + '\n';
  for (const [t,by] of TABLES) { const step = t === 'photos' ? 20 : 500; counts[t] = 0; for (let at = 0;; at += step) { const rows = await q<{r: unknown}>(`select row_to_json(x) as r from ${t} x order by ${by} limit ${step} offset ${at}`); for (const {r} of rows) { counts[t]++; yield JSON.stringify([t,r]) + '\n'; } if (rows.length < step) break; } }
  yield JSON.stringify({end:counts}) + '\n';
}
export async function writeFile(db: Db, path: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm',key(),iv), out = createWriteStream(path,{mode:0o600}); out.write(MAGIC); out.write(iv);
  // Tudo do mesmo instante, para nenhum registo ficar a meio.
  await db.tx(async q => { await q('set transaction isolation level repeatable read'); await pipeline(Readable.from(dump(q)),createGzip(),c,out,{end:false} as never); });
  await new Promise<void>((ok,fail) => { out.on('error',fail); out.end(c.getAuthTag(),() => ok()); });
  return readFile(path);
}
// Lê o ficheiro até ao fim e confirma o selo e as contas; com `each`, entrega cada linha.
export async function readFile(path: string, each?: (table: string, rows: unknown[]) => Promise<void>) {
  const size = statSync(path).size, head = Buffer.alloc(17), tag = Buffer.alloc(16), f = openSync(path,'r'); readSync(f,head,0,17,0); readSync(f,tag,0,16,Math.max(0,size - 16)); closeSync(f);
  if (size < 40 || !head.subarray(0,5).equals(MAGIC)) throw new Error('Este ficheiro não é uma cópia do Cais Carga.');
  const d = createDecipheriv('aes-256-gcm',key(),head.subarray(5)); d.setAuthTag(tag);
  const source = createReadStream(path,{start:17,end:size - 17}), gz = createGunzip(); let broken: Error | null = null, mine: Error | null = null; const flow = pipeline(source,d,gz).catch(e => { broken = e as Error; gz.destroy(e as Error); });
  const got: Record<string,number> = {}; let end: Record<string,number> | null = null, table = '', batch: unknown[] = []; const flush = async () => { try { if (batch.length && each) await each(table,batch); } catch (e) { mine = e as Error; throw e; } batch = []; };
  try { for await (const line of createInterface({input:gz})) { const v = JSON.parse(line); if (Array.isArray(v)) { if (v[0] !== table || batch.length >= (table === 'photos' ? 10 : 200)) { await flush(); table = v[0]; } batch.push(v[1]); got[table] = (got[table] ?? 0) + 1; } else if (v.end) end = v.end; } await flush(); await flow; } catch { source.destroy(); throw mine ?? new Error('A cópia está estragada ou foi feita com outro CAIS_SECRET.'); }
  if (broken || !end || Object.entries(end as Record<string,number>).some(([t,n]) => (got[t] ?? 0) !== n)) throw new Error('A cópia está incompleta ou foi feita com outro CAIS_SECRET.');
  return got;
}
// Só para uma base vazia: nunca se mistura uma cópia com dados que já lá estão.
export async function restoreFile(db: Db, path: string) {
  await readFile(path);
  return db.tx(async q => {
    if ((await q('select 1 from orgs limit 1')).length) throw new Error('A base já tem dados. Reponha numa base nova.');
    await q('delete from meta');
    const got = await readFile(path,async (t,rows) => { if (!TABLES.some(x => x[0] === t)) throw new Error('Tabela desconhecida: ' + t); await q(`insert into ${t} select * from json_populate_recordset(null::${t},$1::json)`,[JSON.stringify(rows)]); });
    await q(`select setval('record_seq',greatest((select coalesce(max(seq),1) from records),1))`);
    return got;
  });
}
// Assinatura AWS v4, que também serve para Cloudflare R2, Backblaze e outros armazenamentos compatíveis.
const mac = (k: string | Buffer, t: string) => createHmac('sha256',k).update(t).digest();
export function sign({method,url,region,id,secret:s,hash,at,headers = {}}: {method: string; url: URL; region: string; id: string; secret: string; hash: string; at: string; headers?: Record<string,string>}) {
  const all: Record<string,string> = {host:url.host,'x-amz-content-sha256':hash,'x-amz-date':at,...headers}, names = Object.keys(all).sort(), day = at.slice(0,8), scope = `${day}/${region}/s3/aws4_request`;
  const ask = [method,url.pathname,url.search.slice(1),...names.map(n => `${n}:${all[n]}`),'',names.join(';'),hash].join('\n'), text = ['AWS4-HMAC-SHA256',at,scope,sum(ask)].join('\n');
  return {...all,Authorization:`AWS4-HMAC-SHA256 Credential=${id}/${scope},SignedHeaders=${names.join(';')},Signature=${mac(mac(mac(mac(mac('AWS4' + s,day),region),'s3'),'aws4_request'),text).toString('hex')}`};
}
const s3 = () => { const {S3_ENDPOINT:endpoint,S3_BUCKET:bucket,S3_KEY:id,S3_SECRET:pass,S3_REGION:region} = process.env; return endpoint && bucket && id && pass ? {endpoint:endpoint.replace(/\/+$/,''),bucket,id,pass,region:region || 'auto'} : null; };
export const outsideOn = () => Boolean(process.env.BACKUP_DIR || s3());
async function upload(path: string, name: string) {
  const c = s3()!, url = new URL(`${c.endpoint}/${c.bucket}/${name}`), h = createHash('sha256'); for await (const part of createReadStream(path)) h.update(part as Buffer);
  const size = statSync(path).size, headers = sign({method:'PUT',url,region:c.region,id:c.id,secret:c.pass,hash:h.digest('hex'),at:new Date().toISOString().replace(/[-:]|\.\d+/g,'')});
  await new Promise<void>((ok,fail) => { const r = (url.protocol === 'https:' ? safe : plain)(url,{method:'PUT',timeout:120_000,headers:{...headers,'Content-Length':size}},res => { let t = ''; res.on('data',x => { if (t.length < 2000) t += x; }); res.on('end',() => res.statusCode === 200 ? ok() : fail(new Error(`O armazenamento respondeu ${res.statusCode} ${/<Code>(\w+)/.exec(t)?.[1] ?? ''}`.trim()))); }); r.on('timeout',() => r.destroy(new Error('O armazenamento não respondeu a tempo.'))); r.on('error',fail); createReadStream(path).pipe(r); });
}
export async function copyOutside(db: Db, name = `cais-${new Date().toISOString().slice(0,19).replace(/\D/g,'-')}.cais`) {
  const folder = process.env.BACKUP_DIR, tmp = mkdtempSync(join(tmpdir(),'cais-')), path = join(tmp,name);
  try {
    const counts = await writeFile(db,path), size = statSync(path).size;
    if (s3()) await upload(path,name);
    if (folder) {
      mkdirSync(folder,{recursive:true}); await pipeline(createReadStream(path),createWriteStream(join(folder,name + '.parte'),{mode:0o600})); renameSync(join(folder,name + '.parte'),join(folder,name)); await readFile(join(folder,name));
      readdirSync(folder).filter(f => /^cais-[\d-]+\.cais$/.test(f)).sort().slice(0,-30).forEach(f => rmSync(join(folder,f)));
    }
    return {name,size,counts};
  } finally { rmSync(tmp,{recursive:true,force:true}); }
}
export async function outsideState(q: Query) { const s = await meta(q,'copia'); return {on:outsideOn(),...(s ? JSON.parse(s) as {day: string; at: string; size: number; error: string} : {day:'',at:'',size:0,error:''})}; }
// Corre muitas vezes e faz uma por dia. Num servidor que adormece, a do dia faz-se quando acorda.
export async function daily(db: Db, now = new Date()) {
  const day = lisbonDay(now);
  for (const {id} of await db.query<{id: string}>(`select id from orgs o where not exists(select 1 from backups b where b.org_id=o.id and b.id=$1) and exists(select 1 from records r where r.org_id=o.id)`,['dia-' + day])) await snapshot(db.query,id,'dia-' + day,'dia').catch(e => console.error('Cópia diária:',e));
  if (!outsideOn()) return;
  const before = await outsideState(db.query); if (before.day === day && !before.error) return;
  if (before.error && before.day === day && now.getTime() - Date.parse(before.at) < 3600_000) return;
  // Quem grava primeiro o dia é que faz a cópia, se houver mais do que um servidor.
  const claim = JSON.stringify({day,at:now.toISOString(),size:before.size,error:'Em curso.'}); await db.query(`insert into meta(key,value) values('copia','{}') on conflict do nothing`);
  if (!(await db.query(`update meta set value=$1 where key='copia' and value=$2 returning key`,[claim,await meta(db.query,'copia')])).length) return;
  let state; try { const r = await copyOutside(db); state = {day,at:now.toISOString(),size:r.size,error:''}; } catch (e) { console.error('Cópia para fora:',e); state = {day,at:now.toISOString(),size:before.size,error:(e as Error).message.slice(0,200)}; }
  await db.query(`update meta set value=$1 where key='copia'`,[JSON.stringify(state)]);
}
