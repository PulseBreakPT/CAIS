import {isoScene} from '../cargo/iso';
import type {Box} from '../cargo/pack';
import type {Vehicle} from '../cargo/types';

export function IsoView({vehicle, boxes, colorOf, label}: {vehicle: Vehicle; boxes: Box[]; colorOf: (b: Box) => string; label?: string}) {
  const {shapes,box} = isoScene(vehicle,boxes,colorOf), k = Math.max(box.w,box.h) / 220;
  return <svg className="iso" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {shapes.map((s,i) => <polygon key={i} points={s.points.map(p => p.map(n => n.toFixed(1)).join()).join(' ')} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.width * k * .55} strokeLinejoin="round"/>)}
  </svg>;
}
