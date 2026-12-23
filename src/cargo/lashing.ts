// Cintas por cima da carga, pelas fórmulas da EN 12195-1:2010 para amarração por atrito.
// Deslizar: n = m·g·(c − μ·cz)·fs ÷ (2·μ·sen α·FT). Tombar: o momento da carga contra o da cinta.
// É um cálculo de apoio: quem responde pelo carregamento confirma o atrito, as cintas e os pontos de fixação.
import {FRICTION, PUSHES, risks, straps, type Push} from './forces';
import {carries, type Box} from './pack';
import type {Placed, Tie, Vehicle} from './types';

export const G = 9.81;
export const TIE: Tie = {mu:FRICTION,stf:300,lc:2000};
// Atrito da tabela da norma: superfícies limpas, sem gelo, óleo nem gordura.
export const FRICTIONS: [number,string][] = [
  [.2,'Piso por limpar, ou palete de plástico (0,20)'],[.3,'Madeira aplainada em contraplacado, ou película em madeira (0,30)'],[.4,'Madeira serrada em alumínio estriado (0,40)'],
  [.45,'Palete de madeira serrada em contraplacado (0,45)'],[.6,'Tapete antiderrapante de borracha (0,60)']
];
const factor = (push: Push) => push === 'brake' ? 1.25 : 1.1;
export interface Block { mass: number; length: number; width: number; height: number; centre: number; rows: number } // cm e kg
// Número de cintas, com casas decimais, para uma direção. angle em graus, stf e lc em daN.
export function slide(b: Pick<Block,'mass'>, push: Push, mu: number, angle: number, stf: number) {
  const c = PUSHES[push].g;
  return c <= mu ? 0 : b.mass * G * (c - mu) * factor(push) / (2 * mu * Math.sin(angle * Math.PI / 180) * stf * 10);
}
export function topple(b: Block, push: Push, angle: number, stf: number, lc: number) {
  const sin = Math.sin(angle * Math.PI / 180), d = b.centre / 100;
  if (push !== 'curve') {
    const m = b.mass * G * (PUSHES[push].g * d - b.length / 200) * factor(push);
    return m <= 0 ? 0 : m / (stf * 10 * sin * b.length / 100);
  }
  // De lado, a norma pede as duas contas: 0,5 g com a tensão da cinta e 0,6 g com metade da capacidade.
  const w = b.width / 100 / b.rows, arm = sin - .25 * (b.rows - 1);
  return Math.max(...[[.5,stf],[.6,lc / 2]].map(([c,f]) => { const m = b.mass * G * (c * d - w / 2) * 1.1; return m <= 0 ? 0 : arm <= 0 ? Infinity : m / (w * f * 10 * arm); }));
}
export interface Need { x: number; keys: string[]; block: Block; angle: number; count: number; mats: number; push: Push | null; why: 'deslizar' | 'tombar' | null; ways: {push: Push; slide: number; tip: number}[] }
function stack(keys: string[], placed: Placed[]) {
  // A cinta prende a pilha inteira: o que está por baixo e o que está por cima.
  const all = new Set(keys);
  for (let grown = true; grown;) { grown = false; for (const b of placed) if (!all.has(b.key) && (carries(b,placed).some(t => all.has(t.key)) || placed.some(u => all.has(u.key) && carries(u,placed).includes(b)))) { all.add(b.key); grown = true; } }
  return placed.filter(b => all.has(b.key));
}
function rows(list: Box[]) {
  let count = 0, end = -Infinity;
  for (const b of list.filter(b => b.z < 1).sort((a,c) => a.y - c.y)) if (b.y >= end - 1) { count++; end = b.y + b.w; }
  return Math.max(1,count);
}
export function lashings(placed: Placed[], v: Vehicle, tie: Tie = TIE): Need[] {
  const at = (['brake','curve','start'] as Push[]).map(push => ({push,keys:new Set(risks(placed,v,push).map(r => r.key))}));
  return straps(placed,v).map(s => {
    const list = stack(s.keys,placed), lo = (k: 'x' | 'y') => Math.min(...list.map(b => b[k])), hi = (k: 'x' | 'y' | 'z', n: 'l' | 'w' | 'h') => Math.max(...list.map(b => b[k] + b[n])), mass = list.reduce((m,b) => m + b.weight,0);
    const block: Block = {mass,length:hi('x','l') - lo('x'),width:hi('y','w') - lo('y'),height:hi('z','h'),centre:list.reduce((m,b) => m + b.weight * (b.z + b.h / 2),0) / (mass || 1),rows:rows(list)};
    // Ângulo da cinta no lado em que fica mais deitada.
    const side = Math.max(lo('y'),v.w - hi('y','w')), angle = side < 2 ? 90 : Math.round(Math.atan2(block.height,side) * 180 / Math.PI);
    const needs = (mu: number) => at.filter(a => s.keys.some(k => a.keys.has(k))).map(a => ({push:a.push,slide:slide(block,a.push,mu,angle,tie.stf),tip:topple(block,a.push,angle,tie.stf,tie.lc)}));
    const ways = needs(tie.mu), worst = ways.map(w => ({push:w.push,why:w.tip > w.slide ? 'tombar' as const : 'deslizar' as const,n:Math.max(w.slide,w.tip)})).sort((a,b) => b.n - a.n)[0];
    const whole = (n: number) => Number.isFinite(n) ? Math.max(1,Math.ceil(n - 1e-6)) : Infinity;
    return {x:s.x,keys:list.map(b => b.key),block,angle,count:whole(worst?.n ?? 0),mats:whole(Math.max(0,...needs(Math.max(.6,tie.mu)).map(w => Math.max(w.slide,w.tip)))),push:worst?.push ?? null,why:worst?.why ?? null,ways};
  });
}
