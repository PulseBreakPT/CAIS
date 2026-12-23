// O que se mexe numa travagem, numa curva ou num arranque. Acelerações de cálculo da EN 12195-1.
// É uma indicação para decidir onde amarrar; não substitui o cálculo da amarração.
import {carries, obstacles, type Box} from './pack';
import type {Placed, Vehicle} from './types';

export type Push = 'brake' | 'curve' | 'start';
export const PUSHES: Record<Push,{title: string; g: number; text: string}> = {
  brake:{title:'Travagem',g:.8,text:'0,8 g para a frente'}, curve:{title:'Curva',g:.5,text:'0,5 g para os lados'}, start:{title:'Arranque',g:.5,text:'0,5 g para trás'}
};
export const FRICTION = .3; // madeira ou cartão sobre piso de contraplacado
const NEAR = 8;             // até esta folga, o vizinho segura
export interface Risk { key: string; name: string; slide: number; tip: boolean; dx: number; dy: number }

// Distância livre até ao que trava a peça nessa direção, no mesmo nível.
function free(b: Box, others: Box[], v: Vehicle, dx: number, dy: number) {
  let room = dx ? (dx < 0 ? b.x : v.l - b.x - b.l) : dy < 0 ? b.y : v.w - b.y - b.w;
  for (const o of others) {
    if (o.key === b.key || Math.min(b.z + b.h,o.z + o.h) - Math.max(b.z,o.z) < Math.min(b.h,o.h) * .3) continue;
    const across = dx ? Math.min(b.y + b.w,o.y + o.w) - Math.max(b.y,o.y) : Math.min(b.x + b.l,o.x + o.l) - Math.max(b.x,o.x);
    if (across < 1) continue;
    const gap = dx ? (dx < 0 ? b.x - o.x - o.l : o.x - b.x - b.l) : dy < 0 ? b.y - o.y - o.w : o.y - b.y - b.w;
    if (gap > -1) room = Math.min(room,Math.max(0,gap));
  }
  return room;
}
export function risks(placed: Placed[], v: Vehicle, push: Push): Risk[] {
  const {g} = PUSHES[push], all: Box[] = [...obstacles(v),...placed], out: Risk[] = [];
  for (const b of placed) for (const [dx,dy] of push === 'brake' ? [[-1,0]] : push === 'start' ? [[1,0]] : [[0,-1],[0,1]]) {
    const room = free(b,all,v,dx,dy);
    if (room <= NEAR) continue;
    // Tomba quando a base, nessa direção, é estreita para a altura.
    const tip = (dx ? b.l : b.w) / b.h < g;
    if (g > FRICTION || tip) { out.push({key:b.key,name:b.name,slide:Math.min(room,120),tip,dx,dy}); break; }
  }
  return out;
}
export interface Strap { x: number; reason: string; keys: string[] }
// Cintas por cima ou barras atrás dos volumes que ficam sem nada a segurá-los.
export function straps(placed: Placed[], v: Vehicle): Strap[] {
  const all = new Map<string,{box: Placed; why: Set<string>}>();
  for (const push of ['brake','curve','start'] as Push[]) for (const r of risks(placed,v,push)) {
    const box = placed.find(b => b.key === r.key)!, row = all.get(r.key) ?? {box,why:new Set<string>()};
    row.why.add(r.tip ? 'pode tombar' : 'pode deslizar'); all.set(r.key,row);
  }
  // Quem está por baixo de outro fica preso pela cinta que passa por cima da pilha.
  const loose = [...all.values()].filter(({box}) => !carries(box,placed).some(t => all.has(t.key))).sort((a,b) => a.box.x - b.box.x), out: (Strap & {end: number})[] = [];
  for (const {box,why} of loose) {
    const middle = box.x + box.l / 2, last = out.at(-1);
    if (last && Math.max(box.x,last.end - 20) <= last.end && middle - last.x < 90) { last.keys.push(box.key); if (why.has('pode tombar')) last.reason = 'pode tombar'; }
    else out.push({x:Math.round(middle),end:box.x + box.l,reason:why.has('pode tombar') ? 'pode tombar' : 'pode deslizar',keys:[box.key]});
  }
  return out.map(({x,reason,keys}) => ({x,reason,keys}));
}
