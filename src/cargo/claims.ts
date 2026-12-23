// Reclamações: abrem-se a partir do que o motorista registou e mostram que artigos e que voltas dão mais problemas.
import type {Claim, Fault, Goods, Load, Stop} from './types';

export const FAULTS: [Fault,string][] = [['falta','Faltou'],['danificado','Chegou danificado'],['recusado','Foi recusado'],['atraso','Chegou tarde'],['outro','Outro']];
export const ENDS: [Exclude<Claim['end'],''>,string][] = [['credito','Crédito ou desconto'],['troca','Troca ou reenvio'],['reparado','Reparado'],['recusada','Sem razão']];
export const SPOTS: [Exclude<Claim['where'],''>,string][] = [['fornecedor','Já vinha do fornecedor'],['armazem','No armazém'],['carga','A carregar'],['estrada','Na estrada'],['descarga','A descarregar']];
export const claimKey = (c: Pick<Claim,'loadId' | 'stopId' | 'goodsId' | 'why'>) => [c.loadId,c.stopId,c.goodsId,c.why].join('|');
export type Draft = Pick<Claim,'loadId' | 'stopId' | 'goodsId' | 'qty' | 'why' | 'name' | 'note' | 'photos'>;
// Problemas marcados na entrega que ainda ninguém tratou.
export function loose(loads: Load[], claims: Claim[], since: string): {draft: Draft; load: Load; stop: Stop}[] {
  const seen = new Set(claims.map(claimKey)), out: ReturnType<typeof loose> = [];
  for (const load of loads) if (load.date >= since) for (const stop of load.stops) if (stop.proof?.by) for (const i of stop.proof.issues) {
    const line = load.lines.find(l => l.id === i.lineId); if (!line || line.pick) continue;
    const draft: Draft = {loadId:load.id,stopId:stop.id,goodsId:line.goodsId,qty:i.qty,why:i.why,name:stop.name,note:stop.proof.note,photos:stop.proof.photos};
    if (!seen.has(claimKey(draft))) out.push({draft,load,stop});
  }
  return out.sort((a,b) => b.load.date.localeCompare(a.load.date));
}
export interface Trouble { id: string; name: string; n: number; qty: number; sent: number; rate: number; cost: number } // rate = volumes com problema por cada 100 entregues
const plain = (l: Load) => l.routineId ?? (l.name || l.number).toLowerCase().replace(/\d{1,2}[:h/]\d{2}|\d+/g,'').replace(/\s+/g,' ').trim();
export function troubles(claims: Claim[], loads: Load[], goods: Goods[], since: string): {goods: Trouble[]; routes: Trouble[]; where: {where: Claim['where']; n: number; cost: number}[]; cost: number; days: number | null} {
  const mine = claims.filter(c => c.from === 'cliente' && c.at.slice(0,10) >= since && c.end !== 'recusada'), gone = loads.filter(l => l.date >= since && (l.state === 'done' || l.state === 'out')), by = new Map(loads.map(l => [l.id,l]));
  const group = (rows: {key: string; name: string; sent: number}[], key: (c: Claim) => string): Trouble[] => { const map = new Map<string,Trouble>(); for (const r of rows) { const t = map.get(r.key) ?? {id:r.key,name:r.name,n:0,qty:0,sent:0,rate:0,cost:0}; t.sent += r.sent; map.set(r.key,t); } for (const c of mine) { const t = map.get(key(c)); if (t) { t.n++; t.qty += c.qty; t.cost += c.cost; } } return [...map.values()].filter(t => t.n).map(t => ({...t,rate:t.sent ? t.qty / t.sent * 100 : 0})).sort((a,b) => b.rate - a.rate || b.cost - a.cost); };
  const names = new Map(goods.map(g => [g.id,g.name])), out = (l: Load) => l.lines.filter(x => !x.pick);
  const closed = claims.filter(c => c.closed && c.at.slice(0,10) >= since).map(c => (Date.parse(c.closed) - Date.parse(c.at)) / 864e5), where = [...new Set(mine.map(c => c.where))].map(w => ({where:w,n:mine.filter(c => c.where === w).length,cost:mine.filter(c => c.where === w).reduce((s,c) => s + c.cost,0)})).sort((a,b) => b.n - a.n);
  return {goods:group(gone.flatMap(l => out(l).map(x => ({key:x.goodsId,name:names.get(x.goodsId) ?? 'Artigo eliminado',sent:x.qty}))),c => c.goodsId),routes:group(gone.map(l => ({key:plain(l),name:l.name || l.number,sent:out(l).reduce((n,x) => n + x.qty,0)})),c => { const l = by.get(c.loadId); return l ? plain(l) : ''; }),where,cost:mine.reduce((s,c) => s + c.cost,0),days:closed.length ? closed.reduce((a,b) => a + b,0) / closed.length : null};
}
