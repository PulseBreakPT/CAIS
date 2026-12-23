// Distâncias por estrada para pesados, a partir de um serviço de mapas escolhido por quem trata do servidor.
// Só saem daqui coordenadas e medidas do veículo.
import type {Db} from './db';
import {digest} from './auth';
import {Wrong} from './plan-api';

interface Size { tall: number; wide: number; long: number; gross: number; axle: number; hazmat: boolean }
type Pair = [number | null, number | null];
export interface RoadConf { kind: 'valhalla' | 'ors'; url: string; key: string }
export function roadConf(env = process.env): RoadConf | null {
  const kind = env.ROADS_KIND === 'ors' || !env.ROADS_KIND && !env.ROADS_URL && env.ROADS_KEY ? 'ors' : 'valhalla', url = (env.ROADS_URL || (kind === 'ors' && env.ROADS_KEY ? 'https://api.heigit.org/openrouteservice' : '')).replace(/\/+$/,'');
  return url ? {kind,url,key:env.ROADS_KEY ?? ''} : null;
}
const num = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
class TooFar extends Error {}
const straight = (a: number[], b: number[]) => { const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
async function ask(c: RoadConf, from: number[][], to: number[][], v: Size): Promise<Pair[][]> {
  const send = async (url: string, body: unknown, headers: Record<string,string> = {}) => {
    let r: Response; try { r = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)}); } catch { throw new Wrong('O serviço de estradas não respondeu.',502); }
    // Muitos serviços só fazem tabelas até uma certa distância (154 no Valhalla). Trata-se à parte.
    if (r.status === 400) { const why = await r.json().catch(() => null) as {error_code?: number; error?: unknown} | null; if (why?.error_code === 154) throw new TooFar(); if (why?.error_code === 442 || why?.error_code === 171 || why?.error_code === 170) return {none:true}; throw new Wrong(`O serviço de estradas recusou o pedido${typeof why?.error === 'string' ? `: ${why.error.slice(0,120)}` : '.'}`,502); }
    if (!r.ok) throw new Wrong(r.status === 401 || r.status === 403 ? 'O serviço de estradas recusou a chave.' : r.status === 429 ? 'O serviço de estradas atingiu o limite de pedidos.' : 'O serviço de estradas devolveu um erro.',502);
    return await r.json() as Record<string,unknown>;
  }, pair = (km: unknown, sec: unknown): Pair => typeof km === 'number' && typeof sec === 'number' ? [Math.round(km * 10) / 10,Math.round(sec / 6) / 10] : [null,null];
  if (c.kind === 'ors') {
    const all = [...from,...to].map(([lat,lon]) => [lon,lat]), idx = (a: number, n: number) => Array.from({length:n},(_,i) => String(a + i));
    const r = await send(c.url + '/v2/matrix/driving-hgv',{locations:all,sources:idx(0,from.length),destinations:idx(from.length,to.length),metrics:['distance','duration'],units:'km'},{Authorization:c.key}), d = r.distances as (number | null)[][], t = r.durations as (number | null)[][];
    return from.map((_,i) => to.map((_,j) => pair(d?.[i]?.[j],t?.[i]?.[j])));
  }
  const spot = ([lat,lon]: number[]) => ({lat,lon}), truck = {height:v.tall,width:v.wide,length:v.long,...(v.gross ? {weight:v.gross} : {}),...(v.axle ? {axle_load:v.axle} : {}),hazmat:v.hazmat};
  const more = {costing:'truck',costing_options:{truck},units:'kilometers'}, head: Record<string,string> = c.key ? {Authorization:'Bearer ' + c.key} : {}, table = async (a: number[][], b: number[][]) => (await send(c.url + '/sources_to_targets',{sources:a.map(spot),targets:b.map(spot),...more},head)).sources_to_targets as {distance: number | null; time: number | null}[][] | undefined;
  let m: Awaited<ReturnType<typeof table>>; try { m = await table(from,to); } catch (e) {
    if (!(e instanceof TooFar)) throw e;
    // Os pares longe demais para a tabela pedem-se um a um, como caminhos; os outros seguem em tabelas por origem.
    const out: Pair[][] = from.map(() => to.map(() => [null,null] as Pair)), far: [number,number][] = [], near = from.map((a,i) => to.flatMap((b,j) => straight(a,b) > 70 ? (far.push([i,j]),[]) : [j]));
    if (far.length > 150) throw new Wrong('Há demasiadas distâncias longas para este serviço de estradas. Planeie menos entregas de cada vez ou use um serviço próprio.',502);
    const one = async ([i,j]: [number,number]) => { if (from[i].join() === to[j].join()) { out[i][j] = [0,0]; return; } const r = await send(c.url + '/route',{locations:[spot(from[i]),spot(to[j])],...more,directions_type:'none'},head), s = (r.trip as {summary?: {length: number; time: number}} | undefined)?.summary; out[i][j] = pair(s?.length,s?.time); };
    for (const [i,js] of near.entries()) if (js.length) { const row = (await table([from[i]],js.map(j => to[j])))?.[0]; js.forEach((j,k) => { out[i][j] = pair(row?.[k]?.distance,row?.[k]?.time); }); }
    for (let at = 0; at < far.length; at += 4) await Promise.all(far.slice(at,at + 4).map(one));
    return out;
  }
  return from.map((_,i) => to.map((_,j) => pair(m?.[i]?.[j]?.distance,m?.[i]?.[j]?.time)));
}
export async function matrix(db: Db, c: RoadConf, body: Record<string,unknown>) {
  const pts = body.points as number[][], v = body.vehicle as Size;
  if (!Array.isArray(pts) || pts.length < 2 || pts.length > 120 || !pts.every(p => Array.isArray(p) && num(p[0],-90,90) && num(p[1],-180,180))) throw new Wrong('Envie entre 2 e 120 pontos com coordenadas.');
  if (!v || !num(v.tall,.5,6) || !num(v.wide,.5,4) || !num(v.long,1,30) || !num(v.gross,0,80) || !num(v.axle,0,30)) throw new Wrong('As medidas do veículo não são válidas.');
  // Guarda-se cada par durante 60 dias: as moradas repetem-se e o serviço costuma ter limites.
  const size = c.kind === 'ors' ? 'hgv' : [v.tall,v.wide,v.long,v.gross,v.axle,Boolean(v.hazmat)].join(), name = (p: number[]) => p[0].toFixed(5) + ',' + p[1].toFixed(5), id = (a: number[], b: number[]) => digest([c.url,size,name(a),name(b)].join('|')), keys = pts.map(a => pts.map(b => id(a,b)));
  const got = new Map((await db.query<{key: string; km: number | null; min: number | null}>(`select key,km,min from roads where key=any($1::text[]) and at>now()-interval '60 days'`,[keys.flat()])).map(r => [r.key,[r.km,r.min] as Pair]));
  // Um ponto novo pede só a sua linha e a sua coluna, não a tabela inteira.
  const miss = (i: number, j: number) => i !== j && !got.has(keys[i][j]), all = pts.map((_,i) => i), fresh = all.filter(i => all.every(j => i === j || miss(i,j))), rest = all.filter(i => !fresh.includes(i) && all.some(j => miss(i,j)));
  for (const need of [fresh,rest]) {
    const cols = all.filter(j => need.some(i => miss(i,j))), step = Math.max(1,Math.floor(2400 / Math.max(1,cols.length)));
    for (let at = 0; at < need.length; at += step) {
      const part = need.slice(at,at + step), m = await ask(c,part.map(i => pts[i]),cols.map(j => pts[j]),v), once = [...new Map(part.flatMap((i,a) => cols.map((j,b): [string,Pair] => [keys[i][j],m[a][b]])))];
      once.forEach(([k,p]) => got.set(k,p));
      await db.query('insert into roads(key,km,min) select * from unnest($1::text[],$2::float8[],$3::float8[]) on conflict(key) do update set km=excluded.km,min=excluded.min,at=now()',[once.map(r => r[0]),once.map(r => r[1][0]),once.map(r => r[1][1])]);
    }
  }
  const cell = (k: 0 | 1) => pts.map((_,i) => pts.map((_,j) => i === j ? 0 : got.get(keys[i][j])?.[k] ?? null));
  return {km:cell(0),min:cell(1),limits:c.kind === 'valhalla'};
}
