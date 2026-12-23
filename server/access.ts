// O que cada função pode ver e mudar. Aplica-se a tudo o que entra e sai na troca de dados.
import {isSerious} from '../src/cargo/checks';
import {placeOf} from '../src/cargo/places';
import type {Check, Load, Place, Stop} from '../src/cargo/types';

export type Role = 'admin' | 'member' | 'warehouse' | 'driver';
export const ROLES: Role[] = ['admin','member','warehouse','driver'];
export interface Actor { role: Role; driver_id: string | null }
type Any = Record<string,unknown> & {id: string};
export interface Rec { kind: string; id: string; data: Any | null; version: number }
export const isOffice = (a: Actor) => a.role === 'admin' || a.role === 'member';
const MONEY = ['fuelPrice','kmCost','base','m3','km','floor','vat','hour'], zero = (d: Any) => ({...d,...Object.fromEntries(MONEY.map(k => [k,0]))});
const list = <T>(rows: Rec[], kind: string) => rows.filter(r => r.kind === kind && r.data).map(r => r.data as unknown as T);

// Devolve o registo como essa pessoa o vê, ou null se não o vê.
export function sight(a: Actor, rows: Rec[]): (kind: string, d: Any) => Any | null {
  if (isOffice(a)) return (_,d) => d;
  if (a.role === 'warehouse') return (kind,d) => {
    if (kind === 'settings') return zero(d);
    if (kind === 'drivers') return {...d,papers:[]};
    if (kind === 'loads') return d.state === 'done' ? null : {...d,before:0,realKm:null};
    return ['vehicles','goods','places','slots','lots','checks','moves','swaps','receipts'].includes(kind) ? d : kind === 'claims' ? {...d,cost:0} : null;
  };
  const loads = a.driver_id ? list<Load>(rows,'loads').filter(l => l.driverId === a.driver_id) : [], ids = new Set(loads.map(l => l.id)), cars = new Set(loads.map(l => l.vehicleId)), goods = new Set(loads.flatMap(l => l.lines.map(x => x.goodsId)));
  for (const g of list<Any>(rows,'goods')) if (goods.has(g.id)) for (const b of (g.build as {goodsId: string}[] | null) ?? []) goods.add(b.goodsId);
  const all = list<Place>(rows,'places'), places = new Set(loads.flatMap(l => l.stops.map(s => placeOf(all,s)?.id)).filter(Boolean));
  return (kind,d) => {
    if (kind === 'settings') return zero(d);
    if (kind === 'drivers') return d.id === a.driver_id ? d : null;
    if (kind === 'loads') return ids.has(d.id) ? {...d,before:0} : null;
    if (kind === 'vehicles') return cars.has(d.id) ? d : null;
    if (kind === 'goods') return goods.has(d.id) ? d : null;
    if (kind === 'places') return places.has(d.id) ? d : null;
    if (kind === 'lots') return goods.has(d.goodsId as string) ? d : null;
    if (kind === 'checks') return cars.has(d.vehicleId as string) ? d : null;
    return ['moves','swaps','expenses','slots'].includes(kind) && ids.has(d.loadId as string) ? d : null;
  };
}
const take = (now: Any, next: Any, keys: string[]) => { const out = {...now}; for (const k of keys) if (k in next) out[k] = next[k]; else delete out[k]; return out; };
const STATES = ['prep','ready','out','done'];
// O que fica gravado, ou undefined se a pessoa não o pode fazer. Só passam os campos que são do seu trabalho.
export function mayWrite(a: Actor, kind: string, now: Any | null, next: Any | null, rows: Rec[]): Any | null | undefined {
  if (isOffice(a)) return next;
  const see = sight(a,rows), driver = a.role === 'driver';
  if (now && !see(kind,now)) return undefined;
  if (!next) return !driver && ['slots','lots'].includes(kind) || kind === 'expenses' && now && see(kind,now) ? null : undefined;
  if (kind === 'loads') {
    if (!now) return undefined;
    const from = STATES.indexOf(now.state as string), to = STATES.indexOf(next.state as string);
    if (to < 0 || driver && to < from || !driver && to === 3) return undefined;
    if (!driver) return take(now,next,['state','loaded','picked','aside','plan','photos','seen','dispatched','returned','lots','left','back','style','solo']);
    // Não sai com um problema grave que já estava registado antes da hora de saída.
    if (from < 2 && to >= 2) { const left = String(next.left ?? new Date().toISOString()); if (list<Check>(rows,'checks').some(c => c.vehicleId === now.vehicleId && isSerious(c) && c.at <= left)) return undefined; }
    const mine = new Map(((next.stops as Stop[] | undefined) ?? []).map(s => [s.id,s]));
    return {...take(now,next,['state','loaded','aside','plan','photos','seen','dispatched','returned','lots','left','back','realKm']),stops:(now.stops as Stop[]).map(s => { const m = mine.get(s.id); return m ? {...s,arrived:m.arrived,left:m.left,proof:s.proof ?? m.proof} : s; })};
  }
  if (kind === 'receipts') return driver ? undefined : next;
  // O armazém abre reclamações e diz o que viu; o custo e o fecho são do escritório.
  if (kind === 'claims') return driver ? undefined : now ? take(now,next,['note','photos','where']) : {...next,cost:0,end:'',closed:'',result:''};
  if (kind === 'vehicles') return now ? take(now,next,['odo']) : undefined;
  if (kind === 'goods') return driver ? now ? take(now,next,['stock']) : undefined : next;
  if (kind === 'lots') return driver ? now ? take(now,next,['qty']) : undefined : next;
  if (kind === 'slots') return driver ? undefined : next;
  // Registos do que aconteceu: acrescentam-se, não se mudam. Dar um problema por resolvido é do escritório.
  if (kind === 'checks') return now || next.fixed || !see(kind,next) ? undefined : next;
  if (kind === 'moves' || kind === 'swaps') return now || driver && !see(kind,next) ? undefined : next;
  if (kind === 'expenses') return driver && !now && see(kind,next) ? next : undefined;
  return undefined;
}
