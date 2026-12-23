// Cada volume com a forma do que é: caixa com fita, palete com estrado, bidão, sofá, eletrodoméstico…
import {useFrame, useThree, type ThreeEvent} from '@react-three/fiber';
import {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {shade} from '../cargo/iso';
import {lying} from '../cargo/pack';
import type {Cut, Goods, Kind, Placed, Vehicle} from '../cargo/types';

const M = .01, WOOD = '#b98a55';
const textures = new Map<string,THREE.CanvasTexture>();
// Rótulo pintado na face: nome, número de ordem e fita. Reutilizado por todos os volumes iguais.
function face(name: string, mark: string, color: string, w: number, h: number, look: 'carton' | 'film' | 'plain', fragile: boolean) {
  const id = [name,mark,color,Math.round(w),Math.round(h),look,fragile].join('|'), found = textures.get(id);
  if (found) return found;
  const c = document.createElement('canvas'), k = 256 / Math.max(w,h), W = c.width = Math.max(48,Math.round(w * k)), H = c.height = Math.max(48,Math.round(h * k)), g = c.getContext('2d')!;
  g.fillStyle = color; g.fillRect(0,0,W,H);
  if (look === 'carton') { g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(W * .44,0,W * .12,H * .26); g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(0,H - 6,W,6); }
  if (look === 'film') { g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 5; for (let i = -H; i < W + H; i += 34) { g.beginPath(); g.moveTo(i,0); g.lineTo(i + H * .5,H); g.stroke(); } g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 2; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0,H * i / 4); g.lineTo(W,H * i / 4); g.stroke(); } }
  const lw = W * .84, size = Math.min(H * .2,34), top = Math.max(H * .3,H - size * 3.1);
  if (H > 60) {
    g.fillStyle = '#fffdf8'; g.beginPath(); g.roundRect((W - lw) / 2,top,lw,Math.min(H - top - 8,size * 2.5),7); g.fill();
    g.fillStyle = '#1f1b1c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let text = name, px = size * .8;
    g.font = `650 ${px}px "DM Sans",sans-serif`;
    while (g.measureText(text).width > lw - 14 && px > 11) g.font = `650 ${px -= 1}px "DM Sans",sans-serif`;
    while (g.measureText(text).width > lw - 14 && text.length > 4) text = text.slice(0,-2).trimEnd() + '…';
    g.fillText(text,W / 2,top + size * .75);
    g.font = `600 ${size * 1.05}px "Barlow Condensed",sans-serif`;
    g.fillText([mark,fragile ? 'FRÁGIL' : ''].filter(Boolean).join('  ·  '),W / 2,top + size * 1.75);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (textures.size > 400) { textures.forEach(x => x.dispose()); textures.clear(); }
  textures.set(id,t);
  return t;
}
const std = (color: string, rough = .8, map: THREE.Texture | null = null) => new THREE.MeshStandardMaterial({color:map ? '#fff' : color,map,roughness:rough});
type Part = {geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; at: [number,number,number]};
const cube = (l: number, h: number, w: number, material: Part['material'], at: Part['at']): Part => ({geometry:new THREE.BoxGeometry(l,h,w),material,at});
const soft = (l: number, h: number, w: number, r: number, material: Part['material'], at: Part['at']): Part => ({geometry:new RoundedBoxGeometry(l,h,w,3,Math.min(r,l / 2.1,h / 2.1,w / 2.1)),material,at});

// Construído na posição original (comprimento X, altura Y, largura Z), com o centro na origem.
function parts(kind: Kind, l: number, w: number, h: number, color: string, name: string, mark: string, fragile: boolean, cut: Cut | null): Part[] {
  const cm = 100, tex = (a: number, b: number, look: 'carton' | 'film' | 'plain') => std(color,look === 'film' ? .45 : .85,face(name,mark,color,a * cm,b * cm,look,fragile));
  const six = (a: number, b: number, c: number, look: 'carton' | 'film' | 'plain', lid: THREE.Material) => { const end = tex(c,b,look), side = tex(a,b,look); return [end,end,lid,lid,side,side]; };
  const out: Part[] = [];
  if (kind === 'palete') {
    const base = Math.min(.144,h * .3), top = h - base, wood = std(WOOD,.9), dark = std(shade(WOOD,-.25),.95);
    for (const s of [-1,0,1]) out.push(cube(l,.022,.1,dark,[0,-h / 2 + .011,s * (w / 2 - .05)]));
    for (const s of [-1,0,1]) for (const e of [-1,0,1]) out.push(cube(.12,base - .06,.1,dark,[e * (l / 2 - .06),-h / 2 + base / 2 - .005,s * (w / 2 - .05)]));
    out.push(cube(l,.035,w,wood,[0,-h / 2 + base - .018,0]),cube(l - .03,top - .005,w - .03,six(l,top,w,'film',std(shade(color,.22),.4)),[0,base / 2,0]));
  } else if (kind === 'bidao') {
    const r = Math.min(l,w) / 2, metal = std(color,.38), rim = std(shade(color,-.25),.4);
    metal.metalness = .35;
    out.push({geometry:new THREE.CylinderGeometry(r * .97,r * .97,h,36),material:[std(color,.5,face(name,mark,color,r * 300,h * cm,'plain',fragile)),std(shade(color,.2),.4),metal],at:[0,0,0]});
    for (const y of [-h / 2 + .015,-h / 6,h / 6,h / 2 - .015]) out.push({geometry:new THREE.CylinderGeometry(r,r,.022,36),material:rim,at:[0,y,0]});
  } else if (kind === 'tubo') {
    // Deitado ao longo do comprimento, com a boca aberta nas pontas.
    const r = Math.min(w,h) / 2, skin = std(color,.45), end = std('#2b2628',.9), rim = std(shade(color,.3),.5), g = (a: number, len: number) => { const c = new THREE.CylinderGeometry(a,a,len,30); c.rotateZ(Math.PI / 2); return c; };
    out.push({geometry:g(r,l),material:[skin,rim,rim],at:[0,0,0]},{geometry:g(r * .78,l + .004),material:end,at:[0,0,0]});
  } else if (kind === 'rolo') {
    const r = Math.min(l,w) / 2, cloth = std(color,.95), side = std(shade(color,.25),.95), core = std('#8f6b42',.8);
    out.push({geometry:new THREE.CylinderGeometry(r,r,h,36),material:[cloth,side,side],at:[0,0,0]},{geometry:new THREE.CylinderGeometry(r * .22,r * .22,h + .006,20),material:core,at:[0,0,0]});
    for (const k of [.5,.75]) for (const s of [-1,1]) { const ring = new THREE.TorusGeometry(r * k,.004,6,36); ring.rotateX(Math.PI / 2); out.push({geometry:ring,material:std(shade(color,-.2),.9),at:[0,s * h / 2,0]}); }
  } else if (kind === 'canto' && cut) {
    // Vazio no fim do comprimento (+X) e da largura (-Z). As costas seguem os dois lados de fora.
    const cl = cut.l * M, cw = cut.w * M, cloth = std(color,.95), pillow = std(shade(color,.18),.95), back = Math.min(.24,(w - cw) * .28,(l - cl) * .28), seat = h * .45;
    out.push(soft(l,seat,w - cw,.05,cloth,[0,-h / 2 + seat / 2,cw / 2]),soft(l - cl,seat,w,.05,cloth,[-cl / 2,-h / 2 + seat / 2,0]));
    out.push(soft(l,h,back,.06,cloth,[0,0,w / 2 - back / 2]),soft(back,h,w,.06,cloth,[-l / 2 + back / 2,0,0]));
    out.push(soft(l - back - .04,h * .18,w - cw - back - .03,.05,pillow,[back / 2,-h / 2 + seat + h * .07,(cw - back) / 2]),soft(l - cl - back - .03,h * .18,cw - .02,.05,pillow,[-cl / 2 + back / 2,-h / 2 + seat + h * .07,-w / 2 + cw / 2]));
  } else if (kind === 'saco') out.push(soft(l,h,w,.06,std(color,.95),[0,0,0]),cube(l * .5,.004,w * .5,std('#fffdf8',.9),[0,h / 2 - .001,0]));
  else if (kind === 'colchao') out.push(soft(l,h,w,.07,std('#f3f0ea',.95),[0,0,0]),soft(l + .003,h * .16,w + .003,.03,std(color,.9),[0,0,0]));
  else if (kind === 'sofa') {
    // Costas do lado -Z, assento à frente.
    const cloth = std(color,.95), pillow = std(shade(color,.18),.95), arm = Math.min(.2,l * .16), back = w * .28;
    out.push(soft(l,h * .3,w,.04,cloth,[0,-h * .35,0]),soft(l,h,back,.07,cloth,[0,0,-w / 2 + back / 2]));
    for (const s of [-1,1]) out.push(soft(arm,h * .68,w,.06,cloth,[s * (l / 2 - arm / 2),-h * .16,0]));
    const seats = Math.max(1,Math.round((l - arm * 2) / .6)), each = (l - arm * 2) / seats;
    for (let i = 0; i < seats; i++) out.push(soft(each - .02,h * .2,w - back - .02,.05,pillow,[-l / 2 + arm + each * (i + .5),-h * .1,back / 2]));
  } else if (kind === 'eletro') {
    const white = std('#f2f3f5',.3), steel = std('#8a939c',.35);
    out.push(soft(l,h,w,.025,white,[0,0,0]));
    if (h > l * 1.6) out.push(cube(.004,.012,w * .98,std('#9aa0a6'),[l / 2,h * .16,0]),cube(.03,h * .22,.025,steel,[l / 2 + .001,-h * .02,w * .36]),cube(.03,h * .16,.025,steel,[l / 2 + .001,h * .28,w * .36]));
    else { const ring = new THREE.TorusGeometry(Math.min(w,h) * .3,.03,14,36); ring.rotateY(Math.PI / 2); out.push({geometry:ring,material:steel,at:[l / 2,-h * .04,0]},cube(.006,h * .1,w * .8,std('#d5d9dd'),[l / 2,h * .4,0])); }
  } else if (kind === 'movel') {
    const wood = tex(l,h,'plain'), plain = std(color,.7), line = std(shade(color,-.4),.7), knob = std('#ffda08',.4);
    out.push(cube(l,h,w,[plain,plain,plain,plain,plain,wood],[0,0,0]));
    const doors = Math.max(1,Math.round(l / .5));
    for (let i = 1; i < doors; i++) out.push(cube(.008,h * .92,.004,line,[-l / 2 + l * i / doors,0,w / 2]));
    for (let i = 0; i < doors; i++) out.push(cube(.02,.09,.015,knob,[-l / 2 + l * (i + (i % 2 ? .12 : .88)) / doors,0,w / 2]));
  } else {
    const lid = std(shade(color,.12),.85), tape = std(shade(color,.4),.6);
    out.push(cube(l,h,w,six(l,h,w,'carton',lid),[0,0,0]),cube(l * 1.001,.003,Math.min(.06,w * .16),tape,[0,h / 2,0]));
  }
  return out;
}
// Leva a peça da posição original para a posição escolhida.
function pose(axes: Placed['axes']) {
  // axes[i] = medida original (0 comprimento, 1 largura, 2 altura) que ficou no eixo i. Em cena: comprimento X, altura Y, largura -Z.
  const from = [new THREE.Vector3(1,0,0),new THREE.Vector3(0,0,-1),new THREE.Vector3(0,1,0)], m = new THREE.Matrix4(), cols = [0,1,2].map(o => from[axes.indexOf(o)].clone());
  m.makeBasis(cols[0],cols[2],cols[1].clone().negate());
  if (m.determinant() < 0) m.makeBasis(cols[0].negate(),cols[2],cols[1].clone().negate());
  return new THREE.Quaternion().setFromRotationMatrix(m);
}
interface Props { box: Placed; vehicle: Vehicle; goods?: Goods; color: string; mark: string; enter: boolean; selected: boolean; bad: boolean; shift: {dx: number; dy: number; tip: boolean} | null; onDown: (e: ThreeEvent<PointerEvent>) => void; onPick?: () => void }
export function Cargo({box:b, vehicle:v, goods, color, mark, enter, selected, bad, shift, onDown, onPick}: Props) {
  const group = useRef<THREE.Group>(null), t = useRef(enter ? 0 : 1), slid = useRef(0), {invalidate} = useThree();
  const kind = goods?.kind ?? 'caixa', size = [b.l,b.w,b.h], o = [0,1,2].map(k => size[b.axes.indexOf(k)] * M), upright = b.axes[2] === 2, cut = b.cut ?? null;
  const list = useMemo(() => parts(kind,o[0],o[1],o[2],color,b.name,mark,Boolean(goods?.fragile),cut),[cut?.l,cut?.w,kind,o[0],o[1],o[2],color,b.name,mark,goods?.fragile]); // eslint-disable-line
  useLayoutEffect(() => () => list.forEach(p => p.geometry.dispose()),[list]);
  const turn = useMemo(() => b.spin === undefined ? pose(b.axes) : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),b.spin * Math.PI / 2),[b.axes.join(),b.spin]); // eslint-disable-line
  const home = new THREE.Vector3((b.x + b.l / 2 - v.l / 2) * M,(b.z + b.h / 2) * M,(v.w / 2 - b.y - b.w / 2) * M), side = v.door === 'side';
  useLayoutEffect(() => { invalidate(); });
  useFrame((_,dt) => {
    const g = group.current;
    if (!g) return;
    const step = Math.min(dt,.05);
    // Entra pela porta à altura certa, avança até ao lugar e só depois pousa.
    if (t.current < 1) { t.current = Math.min(1,t.current + step / .85); invalidate(); }
    const e = 1 - (1 - Math.min(1,t.current / .78)) ** 3, down = Math.max(0,(t.current - .78) / .22), lift = t.current < 1 ? .16 * (1 - down * down) : 0;
    const gapX = side ? 0 : (v.l - b.x) * M + .7, gapZ = side ? -((v.w - b.y) * M + .7) : 0;
    const want = shift ? 1 : 0;
    if (slid.current !== want) { slid.current = want ? Math.min(1,slid.current + step / .9) : Math.max(0,slid.current - step / .35); invalidate(); }
    const k = slid.current ** 2, s = shift ?? {dx:0,dy:0,tip:false};
    g.position.set(home.x + gapX * (1 - e) + s.dx * M * k,home.y + lift,home.z + gapZ * (1 - e) - s.dy * M * k);
    g.rotation.set(0,0,0);
    if (s.tip) { const a = .32 * k; if (s.dx) g.rotation.z = -Math.sign(s.dx) * a; else g.rotation.x = -Math.sign(s.dy) * a; }
  });
  const edge = bad ? '#ff4d63' : selected ? '#ffda08' : null;
  return <group ref={group} position={home}>
    <group quaternion={turn} onPointerDown={onDown} onClick={e => { e.stopPropagation(); if (e.delta < 6) onPick?.(); }}>
      {list.map((p,i) => <mesh key={i} geometry={p.geometry} material={p.material} position={p.at} castShadow={i === list.length - 1 || i < 2} receiveShadow/>)}
    </group>
    <Outline l={b.l * M} h={b.h * M} w={b.w * M} color={edge ?? '#1f1b1c'} strong={Boolean(edge)} quiet={!upright && !edge || !['caixa','palete','movel'].includes(kind) && !edge || Boolean(lying(b)) && !edge}/>
  </group>;
}
function Outline({l, h, w, color, strong, quiet}: {l: number; h: number; w: number; color: string; strong: boolean; quiet: boolean}) {
  const geometry = useMemo(() => { const box = new THREE.BoxGeometry(l + .004,h + .004,w + .004), e = new THREE.EdgesGeometry(box); box.dispose(); return e; },[l,h,w]);
  useLayoutEffect(() => () => geometry.dispose(),[geometry]);
  if (quiet) return null;
  return <>
    <lineSegments geometry={geometry} renderOrder={strong ? 9 : 0}><lineBasicMaterial color={color} transparent opacity={strong ? 1 : .32} depthTest={!strong}/></lineSegments>
    {strong && <mesh raycast={() => null}><boxGeometry args={[l + .012,h + .012,w + .012]}/><meshBasicMaterial color={color} transparent opacity={.22} depthWrite={false}/></mesh>}
  </>;
}
