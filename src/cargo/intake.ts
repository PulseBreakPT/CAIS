// Entrada de pedidos vindos de outro programa: WoobzY, loja ou faturação. Serve a API e a ligação #receber.
import type {Goods, Order} from './types';

type Any = Record<string,unknown>;
const isObject = (x: unknown): x is Any => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown, max: number) => typeof x === 'string' ? x.trim().slice(0,max) : typeof x === 'number' ? String(x) : '';
const time = (x: unknown) => { const t = text(x,5); return /^([01]?\d|2[0-3]):[0-5]\d$/.test(t) ? t.padStart(5,'0') : ''; };
const size = (x: unknown, max: number) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= max ? x : null;
export const orderId = (source: string, number: string) => 'p-' + [source,number].map(t => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'')).join('-').slice(0,60);
export interface Intake { orders: Order[]; goods: Goods[]; rough: number }
// Lança um erro com o que falta. O mesmo pedido enviado duas vezes atualiza o primeiro.
export function readOrders(body: unknown, catalog: Goods[], id: () => string, today: string): Intake {
  const list = isObject(body) && Array.isArray(body.orders) ? body.orders : [body];
  if (!list.length || list.length > 100) throw new Error('Envie entre 1 e 100 pedidos de cada vez.');
  const made: Goods[] = [], orders = list.map((raw,i): Order => {
    const at = list.length > 1 ? `orders[${i}].` : '';
    if (!isObject(raw)) throw new Error('Cada pedido tem de ser um objeto.');
    const number = text(raw.number,40), name = text(raw.customer,80), source = text(raw.source ?? (isObject(body) ? body.source : ''),30) || 'api', items = raw.items;
    if (!number) throw new Error(`Falta «${at}number».`);
    if (!name) throw new Error(`Falta «${at}customer».`);
    if (!Array.isArray(items) || !items.length || items.length > 200) throw new Error(`Falta «${at}items», com 1 a 200 artigos.`);
    const date = text(raw.date,10);
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new Error(`«${at}date» tem de ser AAAA-MM-DD.`);
    const lines = items.map((it,k) => {
      if (!isObject(it)) throw new Error(`«${at}items[${k}]» tem de ser um objeto.`);
      const code = text(it.code,40), title = text(it.name,80), qty = it.quantity === undefined ? 1 : it.quantity;
      if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > 600) throw new Error(`«${at}items[${k}].quantity» tem de ser um inteiro entre 1 e 600.`);
      if (!code && !title) throw new Error(`«${at}items[${k}]» precisa de «code» ou «name».`);
      const same = (g: Goods) => code ? g.code === code : g.name.toLowerCase() === title.toLowerCase();
      let goods = catalog.find(same) ?? made.find(same);
      if (!goods) {
        const l = size(it.length,1600), w = size(it.width,1600), h = size(it.height,400), weight = size(it.weight,60000);
        // Sem medidas entra na mesma, marcado para alguém as confirmar.
        goods = {id:id(),name:title || code,code,kind:'caixa',family:'geral',l:l ?? 40,w:w ?? 30,h:h ?? 30,weight:weight ?? 5,color:'#8a939c',turn:true,tip:false,fragile:false,maxTop:null,stock:0,min:0,...(l && w && h && weight ? {} : {rough:true})};
        made.push(goods);
      }
      return {id:'l' + k,goodsId:goods.id,qty,...(it.pickup === true ? {pick:true} : {})};
    });
    const from = time(raw.from), to = time(raw.to);
    return {id:orderId(source,number),number,name,phone:text(raw.phone,30),address:text(raw.address,300),date:date || today,from,to:from && to && to < from ? '' : to,service:null,note:text(raw.note,300),lines,loadId:'',source};
  });
  return {orders,goods:made,rough:made.filter(g => g.rough).length};
}
