// Pedido de plano por outros programas: valida, completa e devolve posições, passos e avisos.
import {allSteps, whole} from '../src/cargo/decks';
import {allNotices, REASONS, where} from '../src/cargo/plan';
import type {Goods, Load, Plan, Temp, Vehicle} from '../src/cargo/types';
import type {Job} from '../src/cargo/solve';

export class Wrong extends Error { constructor(message: string, public status = 400) { super(message); } }
type Any = Record<string,unknown>;
const isObject = (x: unknown): x is Any => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown, max = 120) => typeof x === 'string' ? x.trim().slice(0,max) : typeof x === 'number' ? String(x) : '';
function number(x: unknown, name: string, min: number, max: number, otherwise?: number) {
  if (x === undefined || x === null) { if (otherwise !== undefined) return otherwise; throw new Wrong(`Falta «${name}».`); }
  if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max) throw new Wrong(`«${name}» tem de ser um número entre ${min} e ${max}.`);
  return x;
}
const TEMPS: Record<string,Temp> = {dry:'seco',chilled:'fresco',frozen:'congelado'}, SHAPES: Record<string,Goods['kind']> = {box:'caixa',pallet:'palete',drum:'bidao',tube:'tubo',roll:'rolo',corner:'canto'};
export function readRequest(body: unknown, vehicles: Vehicle[], catalog: Goods[]) {
  if (!isObject(body)) throw new Wrong('O pedido tem de ser um objeto JSON.');
  const items = body.items;
  if (!Array.isArray(items) || !items.length) throw new Wrong('Falta «items», com pelo menos um artigo.');
  let vehicle: Vehicle;
  if (typeof body.vehicle === 'string') {
    const found = vehicles.find(v => v.id === body.vehicle || v.name === body.vehicle || v.plate !== '' && v.plate === body.vehicle);
    if (!found) throw new Wrong(`O veículo «${body.vehicle}» não existe.`,404);
    vehicle = found;
  } else if (isObject(body.vehicle)) {
    const v = body.vehicle, l = number(v.length,'vehicle.length',30,1600);
    vehicle = {id:'pedido',name:text(v.name) || 'Veículo',plate:'',body:l > 1000 ? 'semi' : l > 450 ? 'truck' : 'van',l,w:number(v.width,'vehicle.width',30,300),h:number(v.height,'vehicle.height',30,400),payload:number(v.payload,'vehicle.payload',1,60000),fuel:0,temp:TEMPS[text(v.temperature)] ?? 'seco',
      zones:Array.isArray(v.zones) ? v.zones.slice(0,4).filter(isObject).map((z,i) => ({to:number(z.until,`vehicle.zones[${i}].until`,1,1600),temp:TEMPS[text(z.temperature)] ?? 'seco'})) : undefined,
      gap:number(v.gap,'vehicle.gap',0,10,1),door:v.door === 'side' ? 'side' : 'rear',doorW:0,doorH:0,arches:null,front:{x:0,tare:0,max:0},rear:{x:l,tare:0,max:0}};
  } else throw new Wrong('Falta «vehicle»: o nome de um veículo seu ou as medidas.');
  const goods: Goods[] = [], stops: Load['stops'] = (Array.isArray(body.stops) ? body.stops.slice(0,100) : []).map((s,i) => ({id:'s' + i,name:text(s) || `Entrega ${i + 1}`,address:''}));
  let total = 0;
  const lines = items.map((raw,i): Load['lines'][number] => {
    if (!isObject(raw)) throw new Wrong(`items[${i}] tem de ser um objeto.`);
    const at = `items[${i}]`, code = text(raw.code,40), known = catalog.find(g => code !== '' && g.code === code), qty = number(raw.quantity,`${at}.quantity`,1,600,1);
    if (!Number.isInteger(qty)) throw new Wrong(`«${at}.quantity» tem de ser inteiro.`);
    if ((total += qty) > 600) throw new Wrong('Cada plano leva até 600 volumes.');
    if (code && !known && raw.length === undefined) throw new Wrong(`O código «${code}» não está no catálogo. Envie as medidas.`,404);
    const flag = (k: string, d: boolean) => typeof raw[k] === 'boolean' ? raw[k] as boolean : d;
    goods.push({id:'g' + i,name:text(raw.name) || known?.name || code || `Artigo ${i + 1}`,code,kind:SHAPES[text(raw.shape)] ?? known?.kind ?? 'caixa',temp:TEMPS[text(raw.temperature)] ?? known?.temp,cut:raw.cutLength !== undefined ? {l:number(raw.cutLength,`${at}.cutLength`,1,1600),w:number(raw.cutWidth,`${at}.cutWidth`,1,1600)} : known?.cut,color:known?.color ?? '#d9a066',l:number(raw.length,`${at}.length`,1,1600,known?.l),w:number(raw.width,`${at}.width`,1,1600,known?.w),h:number(raw.height,`${at}.height`,1,400,known?.h),weight:number(raw.weight,`${at}.weight`,0,60000,known?.weight),
      turn:flag('canRotate',known?.turn ?? true),tip:flag('canTip',known?.tip ?? false),fragile:flag('fragile',known?.fragile ?? false),maxTop:raw.maxWeightOnTop === undefined ? known?.maxTop ?? null : number(raw.maxWeightOnTop,`${at}.maxWeightOnTop`,0,60000),
      family:raw.family === 'food' ? 'alimentos' : raw.family === 'chemical' ? 'quimicos' : known?.family ?? 'geral',stock:0,min:0,...(known?.adr ? {adr:known.adr} : {})});
    const stop = number(raw.stop,`${at}.stop`,1,100,1);
    if (!Number.isInteger(stop)) throw new Wrong(`«${at}.stop» tem de ser inteiro.`);
    while (stops.length < stop) stops.push({id:'s' + stops.length,name:`Entrega ${stops.length + 1}`,address:''});
    return {id:'n' + i,goodsId:'g' + i,qty,stopId:'s' + (stop - 1),...(raw.pickup === true ? {pick:true} : {})};
  });
  const load: Load = {id:'pedido',number:'',name:'',vehicleId:vehicle.id,date:'',driver:'',state:'prep',stops,lines,respect:body.respectStops !== false,aside:[],loaded:[],plan:null,km:0,before:0,photos:[],dispatched:{}};
  return {load,vehicle,goods};
}
export const jobOf = ({load,vehicle,goods}: ReturnType<typeof readRequest>): Extract<Job,{type: 'plan'}> => ({type:'plan',load,vehicle,goods,keep:'none'});
export function answer({vehicle,goods}: ReturnType<typeof readRequest>, plan: Plan) {
  const order = allSteps(plan.placed,vehicle), m = whole(order,vehicle), item = (id: string) => Number(id.slice(1)), codes = new Map(goods.map(g => [g.id,g]));
  return {
    fits:plan.left.length === 0,vehicle:{name:vehicle.name,length:vehicle.l,width:vehicle.w,height:vehicle.h,payload:vehicle.payload},
    summary:{placed:order.length,left:plan.left.length,weight:Math.round(m.weight * 10) / 10,volumePercent:Math.round(m.volumePct * 10) / 10,lengthUsed:Math.round(m.length)},
    steps:order.map((b,i) => ({step:i + 1,item:item(b.goodsId),name:b.name,code:codes.get(b.goodsId)!.code || undefined,stop:b.stop + 1,x:b.x,y:b.y,z:b.z,length:b.l,width:b.w,height:b.h,lying:b.axes[2] !== 2,...(b.spin === undefined ? {} : {quarterTurns:b.spin}),...(b.deck ? {trailer:true} : {}),where:where(b,order,vehicle)})),
    pickups:plan.stages?.map(s => ({stop:Number(s.stopId.slice(1)) + 1,needsMoving:s.moves,items:s.placed.map(b => ({item:item(b.goodsId),name:b.name,x:b.x,y:b.y,z:b.z})),left:s.left.length})),
    left:plan.left.map(x => ({item:item(x.goodsId),name:codes.get(x.goodsId)!.name,reason:x.reason,text:REASONS[x.reason]})),warnings:allNotices(order,vehicle).map(n => `${n.title}. ${n.text}`)
  };
}
