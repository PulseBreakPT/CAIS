// Receção: do que chegou, o que entra no armazém, o que fica por reclamar ao fornecedor.
import type {Goods, Receipt, ReceiptLine} from './types';

export const good = (l: ReceiptLine) => Math.max(0,(l.got ?? 0) - l.bad);
export interface Outcome { stock: {goodsId: string; qty: number}[]; lots: {goodsId: string; code: string; until: string; qty: number}[]; faults: {line: ReceiptLine; missing: number; extra: number; bad: number}[]; spots: {goodsId: string; spot: string}[] }
export function outcome(r: Receipt, goods: Map<string,Goods>): Outcome {
  const seen = r.lines.filter(l => l.got !== null && goods.has(l.goodsId)), sum = new Map<string,number>();
  seen.forEach(l => sum.set(l.goodsId,(sum.get(l.goodsId) ?? 0) + good(l)));
  return {stock:[...sum].filter(x => x[1] > 0).map(([goodsId,qty]) => ({goodsId,qty})),lots:seen.filter(l => l.code.trim() && good(l) > 0).map(l => ({goodsId:l.goodsId,code:l.code.trim(),until:l.until,qty:good(l)})),
    faults:seen.map(line => ({line,missing:Math.max(0,line.want - line.got!),extra:line.want ? Math.max(0,line.got! - line.want) : 0,bad:line.bad})).filter(f => f.missing || f.extra || f.bad),spots:seen.filter(l => l.spot && l.spot !== goods.get(l.goodsId)!.spot).map(l => ({goodsId:l.goodsId,spot:l.spot}))};
}
export const checked = (r: Receipt) => r.lines.filter(l => l.got !== null).length;
