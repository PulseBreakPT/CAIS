// Desenho isométrico em polígonos simples: serve as listas, o PDF e os aparelhos sem 3D.
import {obstacles, solids, type Box} from './pack';
import type {Vehicle} from './types';

export interface Shape { points: [number, number][]; fill: string | null; stroke: string; width: number }
const C = Math.cos(Math.PI / 6), S = .5;
// Vista de trás e da direita: a cabina fica ao fundo, em cima à direita.
const at = (x: number, y: number, z: number): [number, number] => [(y - x) * C,(x + y) * S - z];
export function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1),16), to = amount < 0 ? 0 : 255, k = Math.abs(amount);
  return '#' + [n >> 16,n >> 8 & 255,n & 255].map(c => Math.round(c + (to - c) * k).toString(16).padStart(2,'0')).join('');
}
function faces(b: Box, color: string): Shape[] {
  const {x,y,z,l,w,h} = b, X = x + l, Y = y + w, Z = z + h, stroke = shade(color,-.45);
  return [
    {points:[at(X,y,z),at(X,Y,z),at(X,Y,Z),at(X,y,Z)],fill:color,stroke,width:1},
    {points:[at(x,Y,z),at(X,Y,z),at(X,Y,Z),at(x,Y,Z)],fill:shade(color,-.22),stroke,width:1},
    {points:[at(x,y,Z),at(X,y,Z),at(X,Y,Z),at(x,Y,Z)],fill:shade(color,.28),stroke,width:1}
  ];
}
// Do mais longe para o mais perto: ninguém é desenhado antes de quem está atrás.
export function depthOrder<T extends Box>(boxes: T[]): T[] {
  const e = .01, cut = (a1: number, a2: number, b1: number, b2: number) => Math.min(a2,b2) - Math.max(a1,b1) > e;
  const overlaps = (a: Box, b: Box) => {
    // As silhuetas só se cruzam se coincidirem nas três direções do desenho.
    const u = (k: Box) => [k.y - k.x - k.l,k.y + k.w - k.x], p = (k: Box) => [k.x - k.z - k.h,k.x + k.l - k.z], q = (k: Box) => [k.y - k.z - k.h,k.y + k.w - k.z];
    return [u,p,q].every(f => { const [a1,a2] = f(a), [b1,b2] = f(b); return cut(a1,a2,b1,b2); });
  };
  const behind = (a: Box, b: Box) => a.x + a.l <= b.x + e || a.y + a.w <= b.y + e || a.z + a.h <= b.z + e;
  const seen = new Set<T>(), out: T[] = [];
  const visit = (b: T) => { if (seen.has(b)) return; seen.add(b); for (const a of boxes) if (a !== b && !seen.has(a) && overlaps(a,b) && behind(a,b)) visit(a); out.push(b); };
  [...boxes].sort((a,b) => a.x + a.y + a.z - b.x - b.y - b.z).forEach(visit);
  return out;
}
export function isoScene(v: Vehicle, boxes: Box[], colorOf: (b: Box) => string, ink = '#8d8587') {
  const {l,w,h} = v, fixed = obstacles(v), frame = (...points: [number, number][]): Shape => ({points,fill:null,stroke:ink,width:1.4});
  const wall = (points: [number, number][], fill: string): Shape => ({points,fill,stroke:ink,width:1.2});
  const shapes: Shape[] = [
    wall([at(0,0,0),at(l,0,0),at(l,w,0),at(0,w,0)],'#c9b796'),
    wall([at(0,0,0),at(0,w,0),at(0,w,h),at(0,0,h)],'#dddde2'),
    wall([at(0,0,0),at(l,0,0),at(l,0,h),at(0,0,h)],'#ececf0')
  ];
  for (const b of fixed.filter(o => o.wall)) shapes.push(wall([at(b.x,0,0),at(b.x,w,0),at(b.x,w,h),at(b.x,0,h)],'#d3e4f1'));
  for (const b of depthOrder([...fixed.filter(o => !o.wall),...boxes.flatMap(solids)])) shapes.push(...faces(b,b.fixed ? '#6d6467' : colorOf(b)));
  shapes.push(frame(at(l,0,h),at(l,w,h),at(l,w,0)),frame(at(l,w,h),at(0,w,h)));
  const all = shapes.flatMap(s => s.points), xs = all.map(p => p[0]), ys = all.map(p => p[1]), pad = 6;
  const box = {x:Math.min(...xs) - pad,y:Math.min(...ys) - pad,w:Math.max(...xs) - Math.min(...xs) + pad * 2,h:Math.max(...ys) - Math.min(...ys) + pad * 2};
  return {shapes,box};
}
