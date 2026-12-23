// A porta vista de trás: que volumes se veem, e onde cairiam numa fotografia tirada do cais.
import {homography, type Pt} from './ruler';
import type {Placed, Vehicle} from './types';

export interface Seen { box: Placed; share: number }
const CELL = 5;
// Volumes que se veem com as portas abertas. share = parte da traseira à vista.
export function seenFromDoor(placed: Placed[], v: Pick<Vehicle,'w' | 'h'>): Seen[] {
  const n = new Map<string,number>(), order = [...placed].sort((a,b) => b.x + b.l - a.x - a.l);
  for (let y = CELL / 2; y < v.w; y += CELL) for (let z = CELL / 2; z < v.h; z += CELL) { const b = order.find(p => y >= p.y && y < p.y + p.w && z >= p.z && z < p.z + p.h); if (b) n.set(b.key,(n.get(b.key) ?? 0) + 1); }
  return order.flatMap(box => { const share = (n.get(box.key) ?? 0) * CELL * CELL / (box.w * box.h); return share > .12 ? [{box,share:Math.min(1,share)}] : []; });
}
// Câmara a partir dos quatro cantos da abertura (de cima à esquerda, no sentido dos ponteiros). f = distância focal assumida de um telemóvel.
export function camera(corners: Pt[], v: Pick<Vehicle,'l' | 'w' | 'h'>, size: {w: number; h: number}) {
  const inv = homography(corners,v.w,v.h); if (!inv) return null;
  // A função dá imagem para centímetros; aqui precisa-se do contrário.
  const [a,b,c,d,e,f,g,h] = inv, m = [e - f * h,c * h - b,b * f - c * e,f * g - d,a - c * g,c * d - a * f,d * h - e * g,b * g - a * h,a * e - b * d], focal = Math.max(size.w,size.h) * .75, cx = size.w / 2, cy = size.h / 2;
  const col = (i: number) => { const z = m[6 + i]; return [(m[i] - cx * z) / focal,(m[3 + i] - cy * z) / focal,z]; }, sign = m[8] < 0 ? -1 : 1, r1 = col(0).map(x => x * sign), r2 = col(1).map(x => x * sign), t = col(2).map(x => x * sign), len = (Math.hypot(...r1) + Math.hypot(...r2)) / 2;
  if (!len) return null;
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1],r1[2] * r2[0] - r1[0] * r2[2],r1[0] * r2[1] - r1[1] * r2[0]].map(x => x / len);
  // side = cm da esquerda de quem olha, down = cm a contar do topo, deep = cm para dentro da caixa.
  return (side: number, down: number, deep: number): Pt | null => { const p = [0,1,2].map(i => r1[i] * side + r2[i] * down + r3[i] * deep + t[i]); return p[2] <= 1e-9 ? null : [p[0] / p[2] * focal + cx,p[1] / p[2] * focal + cy]; };
}
export function outlines(seen: Seen[], corners: Pt[], v: Vehicle, size: {w: number; h: number}): {key: string; points: Pt[]; middle: Pt}[] {
  const at = camera(corners,v,size); if (!at) return [];
  // De trás para a cabina, o lado esquerdo do plano fica à esquerda.
  return seen.flatMap(({box:b}) => { const deep = v.l - b.x - b.l, pts = [[b.y,v.h - b.z - b.h],[b.y + b.w,v.h - b.z - b.h],[b.y + b.w,v.h - b.z],[b.y,v.h - b.z]].map(([s,d]) => at(s,d,deep)); return pts.some(p => !p) ? [] : [{key:b.key,points:pts as Pt[],middle:[pts.reduce((s,p) => s + p![0],0) / 4,pts.reduce((s,p) => s + p![1],0) / 4] as Pt}]; });
}
