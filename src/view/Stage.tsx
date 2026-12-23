// Vista 3D da carga. Em cena, 1 unidade = 1 metro; o comprimento é X, a altura Y e o lado esquerdo fica em +Z.
import {Canvas, useFrame, useThree, type ThreeEvent} from '@react-three/fiber';
import {Component, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {drop} from '../cargo/pack';
import type {Strap} from '../cargo/forces';
import type {Goods, Placed, Vehicle} from '../cargo/types';
import {Cargo} from './Cargo';
import {IsoView} from './IsoView';
import {Truck} from './Truck';

export type View = 'livre' | 'cima' | 'lado' | 'tras';
export type Shift = Map<string,{dx: number; dy: number; tip: boolean}>;
export interface StageProps {
  vehicle: Vehicle; goods: Goods[]; order: Placed[]; step: number; colorOf: (b: Placed) => string; mark?: (b: Placed, i: number) => string;
  selected?: string | null; onSelect?: (key: string | null) => void; onMove?: (box: Placed, reason: string) => void;
  view?: View; turn?: number; centre?: boolean; straps?: Strap[]; shift?: Shift | null; animate?: boolean; label: string;
}
export const M = .01;

function Camera({vehicle:v, view, turn, free}: {vehicle: Vehicle; view: View; turn: number; free: boolean}) {
  const {camera, gl, invalidate, size} = useThree(), controls = useRef<OrbitControls | null>(null), goal = useRef<{p: THREE.Vector3; t: THREE.Vector3} | null>(null), first = useRef(true);
  useEffect(() => {
    const c = new OrbitControls(camera,gl.domElement);
    c.enableDamping = false; c.maxPolarAngle = Math.PI / 2 - .02; c.minDistance = 1.5; c.maxDistance = 45; c.zoomToCursor = true;
    c.addEventListener('change',() => invalidate()); c.addEventListener('start',() => { goal.current = null; });
    controls.current = c;
    return () => c.dispose();
  },[camera,gl,invalidate]);
  useEffect(() => { if (controls.current) controls.current.enabled = free; },[free]);
  useEffect(() => {
    const cab = v.body === 'semi' ? 2.2 : v.body === 'trailer' ? 1.3 : 1.8, cam = camera as THREE.PerspectiveCamera, L = v.l * M, W = v.w * M, H = v.h * M, floor = floorOf(v), ratio = size.width / size.height;
    const t = new THREE.Vector3(view === 'tras' ? 0 : -cab * .42,view === 'livre' ? (floor + H) * .46 : floor + H * .42,0), half = Math.tan(cam.fov * Math.PI / 360);
    // Distância a que uma largura e uma altura ficam inteiras no ecrã.
    const fit = (wide: number, high: number) => Math.max(high / 2 / half,wide / 2 / half / ratio) * 1.12;
    const dirs: Record<View,[THREE.Vector3,number]> = {
      livre:[new THREE.Vector3(.72,.62,-.86),fit((L + cab) * .8 + W * .75 + .4,H + floor + (L + cab) * .3 + W * .3)],
      cima:[new THREE.Vector3(0,1,.0001),fit(L + cab + 1.6,W + 1.6)], lado:[new THREE.Vector3(0,.08,-1),fit(L + cab + 1.2,H + floor + 1)], tras:[new THREE.Vector3(1,.1,0),fit(W + 1,H + floor + .8) + L / 2]
    };
    const [dir,far] = dirs[view], p = t.clone().add(dir.normalize().multiplyScalar(far));
    if (first.current) { first.current = false; camera.position.copy(p); controls.current!.target.copy(t); controls.current!.update(); }
    else goal.current = {p,t};
    invalidate();
  },[view,turn,v.id,v.l,v.w,v.h,size.width,size.height,camera,invalidate]); // eslint-disable-line
  useFrame((_,dt) => {
    const c = controls.current, g = goal.current;
    if (!c || !g) return;
    const k = 1 - Math.exp(-Math.min(dt,.05) * 9);
    camera.position.lerp(g.p,k); c.target.lerp(g.t,k); c.update();
    if (camera.position.distanceTo(g.p) < .01) goal.current = null; else invalidate();
  });
  return null;
}
export const floorOf = (v: Vehicle) => v.body === 'van' ? .55 : v.body === 'truck' ? (v.l < 500 ? .8 : 1.02) : 1.15;

function Scene(props: StageProps) {
  const {vehicle:v, order, step, selected, onSelect, onMove, centre, straps = [], shift = null} = props, {camera, gl, invalidate} = useThree();
  const [ghost,setGhost] = useState<{box: Placed; ok: boolean; reason: string} | null>(null), drag = useRef<{box: Placed; plane: THREE.Plane; ox: number; oy: number; moved: boolean} | null>(null);
  const visible = order.slice(0,step), X = (x: number) => (x - v.l / 2) * M, Z = (y: number) => (v.w / 2 - y) * M, floor = floorOf(v);
  useEffect(() => { invalidate(); });
  const point = (event: PointerEvent, plane: THREE.Plane) => {
    const r = gl.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(), hit = new THREE.Vector3();
    ray.setFromCamera(new THREE.Vector2((event.clientX - r.left) / r.width * 2 - 1,1 - (event.clientY - r.top) / r.height * 2),camera);
    return ray.ray.intersectPlane(plane,hit) ? {x:hit.x / M + v.l / 2,y:v.w / 2 - hit.z / M} : null;
  };
  const down = (event: ThreeEvent<PointerEvent>, box: Placed) => {
    event.stopPropagation();
    if (!onMove || box.key !== selected) return;
    const plane = new THREE.Plane(new THREE.Vector3(0,1,0),-event.point.y), at = point(event.nativeEvent,plane);
    if (!at) return;
    drag.current = {box,plane,ox:at.x - box.x,oy:at.y - box.y,moved:false};
    setGhost({box,ok:true,reason:''});
    const move = (e: PointerEvent) => {
      const d = drag.current, now = d && point(e,d.plane);
      if (!d || !now) return;
      d.moved = true;
      const next = drop(d.box,now.x - d.ox,now.y - d.oy,visible,v);
      setGhost({box:next.box,ok:next.ok,reason:next.reason});
      last = next;
    };
    let last: {box: Placed; ok: boolean; reason: string} | null = null;
    const up = () => {
      window.removeEventListener('pointermove',move); window.removeEventListener('pointerup',up); window.removeEventListener('pointercancel',up);
      if (drag.current?.moved && last) onMove(last.box,last.ok ? '' : last.reason);
      drag.current = null; setGhost(null);
    };
    window.addEventListener('pointermove',move); window.addEventListener('pointerup',up); window.addEventListener('pointercancel',up);
  };
  const weight = visible.reduce((s,b) => s + b.weight,0), cx = weight ? visible.reduce((s,b) => s + b.weight * (b.x + b.l / 2),0) / weight : 0, cy = weight ? visible.reduce((s,b) => s + b.weight * (b.y + b.w / 2),0) / weight : 0;
  return <>
    <hemisphereLight args={['#ffffff','#6b6164',1.5]}/>
    <directionalLight position={[5,10,-7]} intensity={2.1} castShadow shadow-mapSize={[2048,2048]} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} shadow-bias={-.0006}/>
    <directionalLight position={[-6,5,8]} intensity={.5}/>
    <Camera vehicle={v} view={props.view ?? 'livre'} turn={props.turn ?? 0} free={!ghost}/>
    <mesh rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[80,80]}/><shadowMaterial opacity={.38}/></mesh>
    <gridHelper args={[60,60,'#4a4245','#383133']} position-y={-.002}/>
    <Truck vehicle={v}/>
    <group position={[0,floor,0]} onPointerMissed={() => onSelect?.(null)}>
      {order.map((box,i) => i < step && <Cargo key={box.key} box={ghost?.box.key === box.key ? ghost.box : box} vehicle={v} goods={props.goods.find(g => g.id === box.goodsId)} color={props.colorOf(box)} mark={props.mark?.(box,i) ?? ''}
        enter={props.animate !== false && i === step - 1} selected={selected === box.key} bad={ghost?.box.key === box.key && !ghost.ok} shift={shift?.get(box.key) ?? null}
        onDown={e => down(e,box)} onPick={onSelect && (() => onSelect(box.key))}/>)}
      {centre && weight > 0 && <group position={[X(cx),.012,Z(cy)]}>
        <mesh rotation-x={-Math.PI / 2} renderOrder={5}><ringGeometry args={[.1,.15,40]}/><meshBasicMaterial color="#ffda08" depthTest={false}/></mesh>
        <mesh rotation-x={-Math.PI / 2} renderOrder={5}><circleGeometry args={[.045,24]}/><meshBasicMaterial color="#ffda08" depthTest={false}/></mesh>
        <mesh position-y={v.h * M / 2} renderOrder={5}><cylinderGeometry args={[.008,.008,v.h * M]}/><meshBasicMaterial color="#ffda08" depthTest={false} transparent opacity={.75}/></mesh>
      </group>}
      {straps.map((s,i) => <Belt key={i} vehicle={v} x={X(s.x)} height={Math.max(20,...visible.filter(b => b.x < s.x && b.x + b.l > s.x).map(b => b.z + b.h)) * M}/>)}
    </group>
    {ghost && !ghost.ok && <Say text={ghost.reason}/>}
  </>;
}
function Belt({vehicle:v, x, height}: {vehicle: Vehicle; x: number; height: number}) {
  const w = v.w * M;
  return <group position-x={x}>
    <mesh position-y={height + .012}><boxGeometry args={[.055,.014,w - .04]}/><meshStandardMaterial color="#ffda08" roughness={.6}/></mesh>
    {[-1,1].map(s => <mesh key={s} position={[0,height / 2,s * (w / 2 - .02)]}><boxGeometry args={[.055,height + .02,.014]}/><meshStandardMaterial color="#ffda08" roughness={.6}/></mesh>)}
  </group>;
}
// O motivo da recusa aparece junto ao cursor, fora da cena.
function Say({text}: {text: string}) {
  const {gl} = useThree();
  useEffect(() => {
    const note = document.createElement('p');
    note.className = 'stage-say'; note.textContent = text; gl.domElement.parentElement!.append(note);
    return () => note.remove();
  },[text,gl]);
  return null;
}
class Guard extends Component<{fallback: ReactNode; children: ReactNode},{failed: boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
let webgl: boolean | undefined;
const hasWebgl = () => { try { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return Boolean(gl); } catch { return false; } };
export function Stage(props: StageProps) {
  webgl ??= hasWebgl();
  const flat = <div className="stage-flat"><IsoView vehicle={props.vehicle} boxes={props.order.slice(0,props.step)} colorOf={b => props.colorOf(b as Placed)}/><p>Este aparelho não mostra 3D. Aqui fica o desenho da mesma arrumação.</p></div>;
  const dpr = useMemo(() => [1,2] as [number,number],[]);
  return <div className="stage" role="img" aria-label={props.label} data-testid="stage">
    {webgl ? <Guard fallback={flat}><Canvas shadows="soft" frameloop="demand" dpr={dpr} camera={{fov:32,near:.1,far:120}} gl={{antialias:true,preserveDrawingBuffer:true}} onPointerMissed={() => props.onSelect?.(null)}><Scene {...props}/></Canvas></Guard> : flat}
  </div>;
}
