// Vigia as voltas na estrada: avisa dos atrasos e conta ao WoobzY o estado de cada volta e os dias em que passa um veículo.
import {createHash} from 'node:crypto';
import {learn, minuteAt, toMin, toTime} from '../src/cargo/clock';
import {whole} from '../src/cargo/decks';
import {LATE, liveOf, type Fix, type World} from '../src/cargo/live';
import {volume} from '../src/cargo/pack';
import {withWaits} from '../src/cargo/places';
import {fitted, goodsMap} from '../src/cargo/plan';
import {readSpot} from '../src/cargo/route';
import type {Goods, Load, Order, Place, Vehicle} from '../src/cargo/types';
import type {Settings} from '../src/data/store';
import type {Db} from './db';
import {tell} from './push';

export const lisbonDay = (at = new Date()) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(at);
export interface Run { id: string; name: string; date: string; start: string; vehicle: string; driver: string; state: 'planned' | 'out' | 'done'; open: boolean; free: number; kg: number; back: string; late: number; gps: boolean; stops: {order: string; post: string; eta: string; told: string; state: 'wait' | 'here' | 'done' | 'failed'}[] }
export const postOf = (address: string) => /\b(\d{4}-\d{3})\b/.exec(address)?.[1] ?? /\b(\d{4})\b(?=\s+\p{Lu})/u.exec(address)?.[1] ?? '';
const five = (n: number) => toTime(Math.round(n / 5) * 5);
interface All { loads: Load[]; vehicles: Vehicle[]; goods: Goods[]; places: Place[]; settings: Settings | undefined; orders: Order[]; fixes: Map<string,Fix> }
export function runsOf(all: All, today: string, now: number): {runs: Run[]; late: {load: Load; stop: string; name: string; min: number; eta: string; miss: boolean}[]} {
  const s = all.settings, spot = s && s.lat !== null && s.lon !== null ? {lat:s.lat,lon:s.lon} : readSpot(s?.depot ?? ''), world: World = {depot:spot,pace:learn(all.loads),places:withWaits(all.places,all.loads),end:s?.dayEnd ?? '18:00'}, goods = goodsMap(all.goods), late: ReturnType<typeof runsOf>['late'] = [];
  const until = lisbonDay(new Date(Date.parse(today + 'T12:00:00Z') + 21 * 864e5)), numbers = new Map(all.orders.map(o => [o.id,o]));
  const runs = all.loads.filter(l => l.stops.length && (l.state === 'out' || l.date >= today && l.date <= until)).sort((a,b) => a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? '')).slice(0,200).flatMap((l): Run[] => {
    const raw = all.vehicles.find(v => v.id === l.vehicleId); if (!raw) return [];
    const v = fitted(raw,l), live = l.state === 'done' ? null : liveOf(world,l,v,l.state === 'out' ? now : l.date > today ? toMin(l.start) ?? 540 : now,all.fixes.get(l.id)), eta = new Map(live?.next.map(n => [n.stop.id,n]) ?? []);
    if (l.state === 'out') for (const n of live!.next) if (n.miss > 0 || n.late > LATE) { late.push({load:l,stop:n.stop.id,name:n.stop.name,min:Math.round(Math.max(n.miss,n.late)),eta:toTime(n.eta),miss:n.miss > 0}); break; }
    // Espaço livre: conta-se até 85% do volume, que é o que na prática se consegue encher.
    const m = l.plan ? whole(l.plan.placed,v) : null, room = volume(v) + (v.trailer ? volume(v.trailer) : 0), used = m ? m.volume : l.lines.reduce((n,x) => { const g = goods.get(x.goodsId); return g && !x.pick ? n + volume(g) * x.qty : n; },0), weight = l.lines.reduce((n,x) => n + (x.pick ? 0 : (goods.get(x.goodsId)?.weight ?? 0) * x.qty),0), open = l.state === 'prep' && !l.loaded.length && !l.plan?.left.length;
    return [{id:l.id,name:(l.name || l.number).slice(0,80),date:l.date,start:l.start ?? '',vehicle:v.name.slice(0,60),driver:l.driver.slice(0,60),state:l.state === 'out' ? 'out' : l.state === 'done' ? 'done' : 'planned',open,free:Math.max(0,Math.round((.85 - used / room) / .85 * 100)),kg:Math.max(0,Math.round(v.payload + (v.trailer?.payload ?? 0) - weight)),back:live ? five(live.back) : '',late:l.state === 'out' ? Math.round(live!.delay / 5) * 5 : 0,gps:Boolean(live?.gps),
      stops:l.stops.slice(0,60).map(x => { const o = numbers.get(x.orderId ?? ''), n = eta.get(x.id); return {order:o?.source === 'woobzy' ? o.number : '',post:postOf(o?.address || x.address),eta:x.proof ? toTime(minuteAt(x.arrived ?? x.proof.at)) : n ? five(n.eta) : x.eta ?? '',told:x.eta ?? '',state:x.proof ? x.proof.by ? 'done' : 'failed' : x.arrived ? 'here' : 'wait'}; })}];
  });
  return {runs,late};
}
export const sumOf = (runs: Run[]) => createHash('sha256').update(JSON.stringify(runs)).digest('hex').slice(0,32);
let busy = false;
// Só trabalha para empresas com voltas na estrada e avisos ligados, ou com ligação ao WoobzY.
export async function watch(db: Db, send?: (org: string, runs: Run[]) => Promise<void>) {
  if (busy) return;
  busy = true;
  try {
    await db.query(`delete from positions p where p.at<now()-interval '3 hours' or not exists(select 1 from records r where r.org_id=p.org_id and r.kind='loads' and r.id=p.load_id and r.data->>'state'='out')`);
    const orgs = await db.query<{id: string; linked: boolean}>(`select o.id,exists(select 1 from links l where l.org_id=o.id) as linked from orgs o where exists(select 1 from links l where l.org_id=o.id) or exists(select 1 from pushes p where p.org_id=o.id) and exists(select 1 from records r where r.org_id=o.id and r.kind='loads' and r.data->>'state'='out')`);
    for (const {id,linked} of orgs) {
      const rows = await db.query<{kind: string; data: unknown}>(`select kind,data from records where org_id=$1 and data is not null and kind in ('loads','vehicles','goods','places','settings','orders')`,[id]), of = <T>(kind: string) => rows.filter(r => r.kind === kind).map(r => r.data as T);
      const fixes = new Map((await db.query<{load_id: string; lat: number; lon: number; at: string | Date}>('select load_id,lat,lon,at from positions where org_id=$1',[id])).map(p => [p.load_id,{spot:{lat:p.lat,lon:p.lon},at:new Date(p.at).toISOString()}]));
      const {runs,late} = runsOf({loads:of('loads'),vehicles:of('vehicles'),goods:of('goods'),places:of('places'),settings:of<Settings>('settings')[0],orders:of('orders'),fixes},lisbonDay(),minuteAt(new Date().toISOString()));
      await tell(db.query,id,'',late.map(x => ({id:`${x.load.id}-${x.stop}-atraso`,to:{office:true as const},title:x.miss ? `Vai falhar a hora: ${x.name}` : `Atraso de ${x.min} min: ${x.name}`,body:`Chegada perto das ${x.eta}. ${x.load.name || x.load.number}${x.load.driver && `, ${x.load.driver}`}`,url:'#acompanhar',once:true})));
      if (linked && send) await send(id,runs).catch(() => { /* tenta no minuto seguinte */ });
    }
  } finally { busy = false; }
}
