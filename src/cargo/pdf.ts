// Documentos em PDF: folha de carga, etiquetas numeradas e orçamento de mudanças.
import type {jsPDF as Doc} from 'jspdf';
import {encodeEan13} from '../ui/ean13.js';
import {isoScene} from './iso';
import {deckOf, onDeck, whole} from './decks';
import {measure, type Box} from './pack';
import {adrOf, adrText} from './adr';
import {axleNames, groups, leftGroups, poseText, REASONS, where} from './plan';
import type {Goods, Load, Placed, Vehicle} from './types';

type RGB = [number,number,number];
const hex = (c: string): RGB => [1,3,5].map(i => parseInt(c.slice(i,i + 2),16)) as RGB;
const INK: RGB = [31,27,28], SOFT: RGB = [95,90,93], RED: RGB = [199,16,46], LINE: RGB = [221,221,226];
const nf = (n: number, d = 0) => new Intl.NumberFormat('pt-PT',{maximumFractionDigits:d,useGrouping:'always' as never}).format(n).replace(/[\u00a0\u202f]/g,' ');
export const eur = (n: number) => nf(Math.round(n * 100) / 100,2).replace(/^(-?[\d ]+)$/,'$1,00').replace(/,(\d)$/,',$10') + ' €';
const day = (d: string) => d ? d.split('-').reverse().join('/') : 'sem data';
async function open(orientation: 'p' | 'l' = 'p'): Promise<Doc> { const {jsPDF} = await import('jspdf'); return new jsPDF({orientation,unit:'mm',format:'a4',compress:true}); }
function text(doc: Doc, value: string, x: number, y: number, {size = 10, bold = false, color = INK, align = 'left', max = 0}: {size?: number; bold?: boolean; color?: RGB; align?: 'left' | 'right' | 'center'; max?: number} = {}) {
  doc.setFont('helvetica',bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color);
  let lines = max ? doc.splitTextToSize(value,max) as string[] : [value];
  if (lines.length > 3) lines = [...lines.slice(0,2),lines[2].slice(0,-1) + '…'];
  doc.text(lines,x,y,{align});
  return lines.length * size * .42;
}
function drawing(doc: Doc, v: Vehicle, boxes: Box[], color: (b: Box) => string, x: number, y: number, w: number, h: number) {
  const {shapes,box} = isoScene(v,boxes,color), k = Math.min(w / box.w,h / box.h), ox = x + (w - box.w * k) / 2, oy = y + (h - box.h * k) / 2;
  for (const s of shapes) {
    const pts = s.points.map(([a,b]) => [ox + (a - box.x) * k,oy + (b - box.y) * k]), rel = pts.slice(1).map((p,i) => [p[0] - pts[i][0],p[1] - pts[i][1]]);
    doc.setDrawColor(...hex(s.stroke)); doc.setLineWidth(.12 * s.width);
    if (s.fill) doc.setFillColor(...hex(s.fill));
    doc.lines(rel,pts[0][0],pts[0][1],[1,1],s.fill ? 'FD' : 'S',true);
  }
}
function head(doc: Doc, title: string, right: string, W: number) {
  doc.setFillColor(...INK); doc.rect(0,0,W,20,'F'); doc.setFillColor(...RED); doc.rect(0,20,W,1.2,'F');
  text(doc,'Cais Carga',12,12.8,{size:15,bold:true,color:[255,255,255]}); text(doc,title,W / 2,12.6,{size:11,color:[230,224,226],align:'center'}); text(doc,right,W - 12,12.6,{size:11,bold:true,color:[255,218,8],align:'right'});
}
export async function sheetPdf(load: Load, v: Vehicle, order: Placed[], color: (b: Box) => string, goods: Goods[] = []) {
  const doc = await open(), W = 210, m = whole(order,v), stop = (id: string) => load.stops.findIndex(s => s.id === id), danger = adrOf(load,new Map(goods.map(g => [g.id,g])));
  head(doc,'Folha de carga',load.number,W);
  text(doc,load.name || 'Carga ' + load.number,12,33,{size:17,bold:true,max:186});
  text(doc,[v.name,v.plate,day(load.date),load.driver && 'Motorista: ' + load.driver].filter(Boolean).join('   ·   '),12,40,{size:10,color:SOFT});
  const sides = (v.trailer ? [0,1] as const : [0] as const).map(d => { const at = deckOf(v,d,order), mine = onDeck(order,d); return {at,mine,m:measure(mine,at),name:d ? 'Reboque' : 'Camião'}; });
  sides.forEach((s,i) => { drawing(doc,s.at,s.mine,color,12 + i * 61,44,sides.length > 1 ? 57 : 118,82); if (sides.length > 1) text(doc,`${s.name}${s.at.plate ? `, ${s.at.plate}` : ''}`,12 + i * 61,50,{size:8.5,bold:true}); });
  const facts: [string,string][] = [['Volumes',nf(order.length)],['Peso da carga',`${nf(m.weight)} de ${nf(v.payload + (v.trailer?.payload ?? 0))} kg`],['Espaço ocupado',`${nf(m.volumePct)}%  (${nf(m.volume,1)} m³)`],...(sides.length < 2 ? [['Comprimento usado',`${nf(m.length)} de ${nf(v.l)} cm`] as [string,string]] : []),...sides.flatMap(s => axleNames(s.at).map((n,i): [string,string] => { const a = i ? s.m.axles.rear : s.m.axles.front; return [sides.length > 1 ? `${s.name}: ${n.toLowerCase()}` : n,a.max ? `${nf(a.total)} de ${nf(a.max)} kg` : `+${nf(a.load)} kg`]; }))], gap = Math.min(11.5,76 / facts.length);
  facts.forEach(([k,val],i) => { const y = 50 + i * gap; text(doc,k,138,y,{size:8.5,color:SOFT}); text(doc,val,138,y + 5,{size:11.5,bold:true}); });
  let y = 134;
  const room = (need: number) => { if (y + need > 283) { doc.addPage(); head(doc,'Folha de carga',load.number,W); y = 32; } };
  text(doc,'Entregas, pela ordem do percurso',12,y,{size:11.5,bold:true}); y += 6;
  load.stops.forEach((s,i) => { room(7); const n = order.filter(b => b.stopId === s.id).length; text(doc,`${i + 1}.`,12,y,{bold:true,color:RED}); text(doc,s.name + (s.address ? `  (${s.address})` : ''),19,y,{max:150}); text(doc,`${nf(n)} vol.`,198,y,{align:'right',color:SOFT}); y += 6; });
  if (danger) { y += 3; room(18); text(doc,`Matérias perigosas: ${Number.isFinite(danger.points) ? nf(danger.points) + ' pontos' : 'sem isenção'}${danger.full ? ', com ADR completo' : ', abaixo do limite de 1000'}`,12,y,{size:11.5,bold:true,color:danger.full ? RED : INK}); y += 6; for (const r of danger.rows) { room(6); text(doc,`${r.units} × ${r.goods.name}   ${adrText(r.goods.adr!)}`,12,y,{size:9,max:186}); y += 5; } text(doc,'A confirmar pelo conselheiro de segurança.',12,y,{size:8,color:SOFT}); y += 3; }
  y += 4; room(20); text(doc,'Ordem de carregamento',12,y,{size:11.5,bold:true}); y += 3;
  const columns = () => { doc.setFillColor(243,243,246); doc.rect(12,y,186,7,'F'); (['Feito',14,'N.º',27,'Artigo',47,'Entrega',104,'Onde fica',122] as (string | number)[]).forEach((c,i,a) => { if (i % 2 === 0) text(doc,String(c),a[i + 1] as number,y + 4.8,{size:8,bold:true,color:SOFT}); }); y += 7; };
  columns();
  for (const g of groups(order)) {
    const place = where(g.first,order,v) + (g.count > 1 ? '. Seguir pelos números.' : '.') + (poseText(g.first) === 'Ao comprido' ? '' : ` ${poseText(g.first)}.`), lines = doc.setFontSize(8.5) && (doc.splitTextToSize(place,74) as string[]), high = Math.max(9,Math.min(3,lines.length) * 3.8 + 4.5);
    if (y + high > 283) { doc.addPage(); head(doc,'Folha de carga',load.number,W); y = 28; columns(); }
    doc.setDrawColor(...SOFT); doc.setLineWidth(.3); doc.rect(15,y + 2.4,4.2,4.2);
    text(doc,g.from === g.to ? String(g.from) : `${g.from}–${g.to}`,27,y + 5.8,{size:10,bold:true}); text(doc,`${g.count > 1 ? g.count + ' × ' : ''}${g.name}`,47,y + 5.8,{size:9.5,max:54});
    text(doc,String(stop(g.stopId) + 1),108,y + 5.8,{size:10,bold:true,color:RED}); text(doc,place,122,y + 5.4,{size:8.5,color:SOFT,max:74});
    y += high; doc.setDrawColor(...LINE); doc.setLineWidth(.2); doc.line(12,y,198,y);
  }
  const left = leftGroups(load.plan?.left ?? []);
  if (left.length) { y += 8; room(16); text(doc,'Não vai nesta carga',12,y,{size:11.5,bold:true,color:RED}); y += 6; for (const g of left) { room(7); text(doc,`${g.count} × ${load.plan ? nameOf(g.goodsId) : ''}: ${REASONS[g.reason]}`,12,y,{size:9,max:186}); y += 6; } }
  room(24); y += 10; doc.setDrawColor(...SOFT); doc.line(12,y + 8,88,y + 8); doc.line(110,y + 8,198,y + 8); text(doc,'Carregado por',12,y + 12,{size:8,color:SOFT}); text(doc,'Conferido pelo motorista',110,y + 12,{size:8,color:SOFT});
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); text(doc,'Esta folha ajuda a carregar. Não substitui a amarração nem a verificação dos limites legais de peso.',12,292,{size:7.5,color:SOFT}); text(doc,`${i} / ${pages}`,198,292,{size:7.5,color:SOFT,align:'right'}); }
  doc.save(`folha-de-carga-${load.number}.pdf`);
  function nameOf(id: string) { return names.get(id) ?? 'Artigo'; }
}
const names = new Map<string,string>();
export const setNames = (goods: Goods[]) => goods.forEach(g => names.set(g.id,g.name));

export async function labelsPdf(load: Load, v: Vehicle, order: Placed[], goods: Goods[]) {
  const doc = await open(), w = 95, h = 67, map = new Map(goods.map(g => [g.id,g]));
  order.forEach((b,i) => {
    const slot = i % 8, x = 10 + slot % 2 * w, y = 14 + Math.floor(slot / 2) * h, g = map.get(b.goodsId), stop = load.stops.findIndex(s => s.id === b.stopId);
    if (i && slot === 0) doc.addPage();
    doc.setDrawColor(...LINE); doc.setLineWidth(.2); doc.setLineDashPattern([1.5,1.5],0); doc.rect(x,y,w,h); doc.setLineDashPattern([],0);
    doc.setFillColor(...INK); doc.roundedRect(x + 5,y + 5,30,24,2,2,'F'); text(doc,String(i + 1),x + 20,y + 21,{size:36,bold:true,color:[255,218,8],align:'center'});
    text(doc,`${load.number}  ·  de ${order.length}`,x + 39,y + 9,{size:9,color:SOFT}); text(doc,b.name,x + 39,y + 16,{size:13,bold:true,max:52});
    doc.setFillColor(...RED); doc.circle(x + 9,y + 37,4,'F'); text(doc,String(stop + 1),x + 9,y + 38.7,{size:12,bold:true,color:[255,255,255],align:'center'}); text(doc,load.stops[stop]?.name ?? '',x + 16,y + 38.5,{size:12,bold:true,max:74});
    text(doc,where(b,order,v),x + 5,y + 47,{size:8.5,color:SOFT,max:52}); text(doc,`${nf(b.weight,1)} kg${g?.fragile ? '   FRÁGIL' : ''}`,x + 5,y + 62,{size:11,bold:true,color:g?.fragile ? RED : INK});
    const runs = encodeEan13(g?.code ?? '') as number[] | null;
    if (runs) { let at = x + 59; doc.setFillColor(0,0,0); runs.forEach((r,j) => { if (j % 2 === 0) doc.rect(at,y + 44,r * .32,13,'F'); at += r * .32; }); text(doc,g!.code,x + 74.2,y + 61.5,{size:8,align:'center'}); }
  });
  doc.save(`etiquetas-${load.number}.pdf`);
}
// Lista de recolha: o que tirar das prateleiras, pela ordem em que entra no veículo.
export async function pickPdf(load: Load, v: Vehicle, rows: {goods: Goods; qty: number; first: number}[]) {
  const doc = await open(), W = 210; let y = 48;
  const top = () => { head(doc,'Lista de recolha',load.number,W); };
  top(); text(doc,load.name || 'Carga ' + load.number,12,33,{size:17,bold:true,max:186}); text(doc,[v.name,v.plate,day(load.date)].filter(Boolean).join('   ·   '),12,40,{color:SOFT});
  for (const r of rows) {
    if (y > 276) { doc.addPage(); top(); y = 30; }
    doc.setDrawColor(...SOFT); doc.setLineWidth(.3); doc.rect(13,y + 2,5,5); text(doc,r.goods.spot || 'sem lugar',24,y + 6.4,{size:r.goods.spot ? 13 : 9,bold:true,color:r.goods.spot ? INK : SOFT,max:28});
    text(doc,`${r.qty} ×`,68,y + 6.4,{size:13,bold:true,color:RED,align:'right'}); text(doc,r.goods.name,72,y + 5,{size:11,bold:true,max:80}); text(doc,[r.goods.code,`entra no passo ${r.first}`].filter(Boolean).join('  ·  '),72,y + 9.4,{size:8,color:SOFT});
    y += 12.5; doc.setDrawColor(...LINE); doc.setLineWidth(.2); doc.line(12,y,198,y);
  }
  doc.save(`recolha-${load.number}.pdf`);
}
// Dados para a guia de transporte. Não é um documento fiscal, e a própria folha o diz.
export async function guidePdf(load: Load, v: Vehicle, s: {company: string; nif: string; depot: string}, rows: {stop: Load['stops'][number]; nif: string; items: {code: string; name: string; qty: number}[]}[]) {
  const doc = await open(), W = 210;
  rows.forEach((r,i) => {
    if (i) doc.addPage();
    head(doc,'Dados para a guia de transporte',load.number,W);
    doc.setFillColor(255,243,209); doc.rect(12,27,186,13,'F'); text(doc,'Não é uma guia de transporte nem substitui o documento comunicado à AT. Serve para o preencher no programa certificado.',16,33,{size:9.5,bold:true,color:[122,75,0],max:178});
    let y = 51;
    const fact = (k: string, val: string, x: number, at: number) => { text(doc,k,x,at,{size:8.5,color:SOFT}); text(doc,val || 'por preencher',x,at + 5,{size:11,bold:Boolean(val),color:val ? INK : SOFT,max:88}); };
    fact('Remetente',s.company,12,y); fact('NIF do remetente',s.nif,110,y); y += 14; fact('Destinatário',r.stop.name,12,y); fact('NIF do destinatário',r.nif,110,y); y += 14;
    fact('Local de carga',s.depot,12,y); fact('Local de descarga',r.stop.address,110,y); y += 18; fact('Início do transporte',`${day(load.date)}${load.start ? ', ' + load.start : ''}`,12,y); fact('Matrícula',v.plate,110,y); y += 14; fact('Número da guia emitida',r.stop.guide?.number ?? '',12,y); fact('Código da AT',r.stop.guide?.code ?? '',110,y); y += 18;
    doc.setFillColor(243,243,246); doc.rect(12,y - 5,186,7,'F'); text(doc,'Código',14,y,{size:8,bold:true,color:SOFT}); text(doc,'Designação',52,y,{size:8,bold:true,color:SOFT}); text(doc,'Quantidade',196,y,{size:8,bold:true,color:SOFT,align:'right'}); y += 8;
    for (const x of r.items) { if (y > 280) { doc.addPage(); head(doc,'Dados para a guia de transporte',load.number,W); y = 32; } text(doc,x.code || '-',14,y,{size:9.5}); text(doc,x.name,52,y,{size:10,max:120}); text(doc,nf(x.qty),196,y,{size:10.5,bold:true,align:'right'}); y += 3; doc.setDrawColor(...LINE); doc.setLineWidth(.2); doc.line(12,y,198,y); y += 5.5; }
  });
  doc.save(`dados-guia-${load.number}.pdf`);
}
export interface Quote { customer: string; date: string; from: string; to: string; items: {name: string; qty: number; m3: number}[]; m3: number; vehicle: string; trips: number; lines: {name: string; value: number}[]; net: number; vat: number; vatRate: number; total: number; company: string; contact: string }
export async function quotePdf(q: Quote) {
  const doc = await open(), W = 210;
  head(doc,'Orçamento de mudança',day(q.date),W);
  text(doc,q.customer || 'Orçamento de mudança',12,34,{size:18,bold:true,max:186}); text(doc,[q.from,q.to].filter(Boolean).join('  para  '),12,41,{color:SOFT,max:186});
  if (q.company) text(doc,[q.company,q.contact].filter(Boolean).join('  ·  '),12,47,{size:9,color:SOFT});
  text(doc,`${nf(q.m3,1)} m³`,12,62,{size:24,bold:true}); text(doc,`${q.vehicle}${q.trips > 1 ? `, ${q.trips} viagens` : ''}`,60,61,{size:12,max:130});
  let y = 74;
  const row = (a: string, b: string, bold = false) => { if (y > 278) { doc.addPage(); y = 20; } text(doc,a,12,y,{bold}); text(doc,b,198,y,{align:'right',bold}); y += 3; doc.setDrawColor(...LINE); doc.setLineWidth(.2); doc.line(12,y,198,y); y += 5.5; };
  text(doc,'Lista de mobília',12,y,{size:11.5,bold:true}); y += 8; q.items.forEach(x => row(`${x.qty} × ${x.name}`,`${nf(x.m3 * x.qty,2)} m³`));
  y += 6; if (y > 240) { doc.addPage(); y = 20; } text(doc,'Preço',12,y,{size:11.5,bold:true}); y += 8; q.lines.forEach(x => row(x.name,eur(x.value))); row(`IVA (${nf(q.vatRate)}%)`,eur(q.vat));
  doc.setFillColor(...INK); doc.roundedRect(12,y,186,15,2,2,'F'); text(doc,'Total',18,y + 9.8,{size:12,bold:true,color:[255,255,255]}); text(doc,eur(q.total),192,y + 10,{size:16,bold:true,color:[255,218,8],align:'right'});
  text(doc,'Estimativa calculada a partir da lista indicada. O preço pode mudar se a mobília ou os acessos forem diferentes.',12,y + 23,{size:8,color:SOFT});
  doc.save('orcamento-mudanca.pdf');
}
