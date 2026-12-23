// O veículo à medida: caixa transparente do lado de quem olha, cabina, rodas nos eixos indicados e portas abertas.
import {useLayoutEffect, useMemo} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {zonesOf} from '../cargo/pack';
import type {Vehicle} from '../cargo/types';
import {floorOf} from './Stage';

const M = .01, RED = '#c7102e', DARK = '#2b2628', GLASS = '#1a2329';
function profile(points: [number,number][], width: number) {
  const s = new THREE.Shape(points.map(([x,y]) => new THREE.Vector2(x,y))), g = new THREE.ExtrudeGeometry(s,{depth:width - .1,bevelEnabled:true,bevelSize:.05,bevelThickness:.05,bevelSegments:3,steps:1});
  g.translate(0,0,-(width - .1) / 2);
  return g;
}
function Wheel({x, z, r, w = .22}: {x: number; z: number; r: number; w?: number}) {
  return <group position={[x,r,z]} rotation-x={Math.PI / 2}>
    <mesh castShadow><cylinderGeometry args={[r,r,w,36]}/><meshStandardMaterial color="#191617" roughness={.9}/></mesh>
    <mesh><cylinderGeometry args={[r * .58,r * .58,w + .012,28]}/><meshStandardMaterial color="#b9bdc2" roughness={.35} metalness={.6}/></mesh>
    <mesh><cylinderGeometry args={[r * .2,r * .2,w + .03,18]}/><meshStandardMaterial color="#5f5a5d" roughness={.5}/></mesh>
  </group>;
}
const Block = ({size, at, color, rough = .6}: {size: [number,number,number]; at: [number,number,number]; color: string; rough?: number}) => <mesh position={at} castShadow receiveShadow><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={rough}/></mesh>;
function Frame({l, h, w}: {l: number; h: number; w: number}) {
  const geometry = useMemo(() => { const b = new THREE.BoxGeometry(l,h,w), e = new THREE.EdgesGeometry(b); b.dispose(); return e; },[l,h,w]);
  useLayoutEffect(() => () => geometry.dispose(),[geometry]);
  return <lineSegments geometry={geometry}><lineBasicMaterial color="#d9d3d5" transparent opacity={.7}/></lineSegments>;
}
export function Truck({vehicle:v}: {vehicle: Vehicle}) {
  const L = v.l * M, W = v.w * M, H = v.h * M, floor = floorOf(v), front = -L / 2, rear = L / 2, {invalidate} = useThree();
  const axle = (x: number) => front + x * M, big = v.body !== 'van', r = big ? (v.l < 500 ? .36 : .48) : .34, out = W / 2 + (big ? -.14 : .04);
  const body = useMemo(() => v.body === 'van'
    ? profile([[-1.62,-.28],[.0,-.28],[.0,H + .06],[-.16,H + .06],[-.86,H * .52 + .16],[-1.5,H * .4],[-1.68,H * .2]],W + .06)
    : v.body === 'truck' ? profile([[-1.75,-.45],[-.18,-.45],[-.18,Math.min(H * .82,1.75)],[-1.3,Math.min(H * .82,1.75)],[-1.68,Math.min(H * .4,.85)],[-1.78,.1]],Math.min(W,2.35))
    : profile([[-2.1,-.55],[-.45,-.55],[-.45,H * .92],[-1.75,H * .92],[-2.08,H * .42],[-2.14,0]],2.42),[v.body,W,H]);
  useLayoutEffect(() => { invalidate(); return () => body.dispose(); },[body,invalidate]);
  // Para-brisas assente na inclinação da frente.
  const glass = v.body === 'van' ? {x:-.55,y:H * .77 + .1,h:Math.hypot(.62,H * .42),a:Math.atan2(.7,H * .48)} : v.body === 'truck' ? {x:-1.53,y:Math.min(H * .61,1.3),h:Math.min(H * .38,.78),a:Math.atan2(.38,Math.min(H * .42,.9))} : {x:-1.96,y:H * .67,h:H * .42,a:Math.atan2(.33,H * .5)};
  const doorW = v.door === 'rear' ? W / 2 : 0;
  return <group>
    {/* reboque: lança até ao engate, em vez de cabina */}
    {v.body === 'trailer' && <group>
      {[-1,1].map(s => <mesh key={s} position={[front - .62,floor - .34,s * .2]} rotation-y={s * .3} castShadow><boxGeometry args={[1.35,.1,.1]}/><meshStandardMaterial color={DARK} roughness={.6}/></mesh>)}
      <mesh position={[front - 1.3,floor - .34,0]} rotation-x={Math.PI / 2}><torusGeometry args={[.09,.035,12,28]}/><meshStandardMaterial color="#8a8587" metalness={.6} roughness={.35}/></mesh>
      <Block size={[.06,H * .98,W]} at={[front - .03,floor + H / 2,0]} color={RED}/>
      {v.front.x < 0 && <Block size={[.07,floor - .34,.07]} at={[front - .85,(floor - .34) / 2,.12]} color="#6d6467"/>}
    </group>}
    {v.body !== 'trailer' && <group position={[front,floor,0]}>
      <mesh geometry={body} castShadow receiveShadow><meshStandardMaterial color={RED} roughness={.42} metalness={.12}/></mesh>
      <mesh position={[glass.x,glass.y,0]} rotation-z={-glass.a}><boxGeometry args={[.05,glass.h,Math.min(W,2.35) * .86]}/><meshStandardMaterial color={GLASS} roughness={.12} metalness={.5}/></mesh>
      {[-1,1].map(s => <group key={s} position-z={s * (v.body === 'van' ? W / 2 + .035 : v.body === 'truck' ? Math.min(W,2.35) / 2 + .002 : 1.212)}>
        <mesh position={v.body === 'van' ? [-.42,H * .5,0] : v.body === 'truck' ? [-.82,Math.min(H * .58,1.2),0] : [-1.2,H * .62,0]}><boxGeometry args={v.body === 'van' ? [.62,H * .28,.012] : [.8,Math.min(H * .3,.62),.012]}/><meshStandardMaterial color={GLASS} roughness={.15} metalness={.4}/></mesh>
      </group>)}
      {[-1,1].map(s => <mesh key={s} position={v.body === 'van' ? [-1.72,H * .16,s * (W / 2 - .22)] : v.body === 'truck' ? [-1.83,-.12,s * .85] : [-2.18,-.2,s * .9]}><boxGeometry args={[.05,.13,.26]}/><meshStandardMaterial color="#fff6d6" emissive="#ffe9a0" emissiveIntensity={.5}/></mesh>)}
      <Block size={[.14,.2,Math.min(W + .04,2.4)]} at={v.body === 'van' ? [-1.7,-.22,0] : v.body === 'truck' ? [-1.82,-.42,0] : [-2.16,-.52,0]} color={DARK}/>
    </group>}
    {/* piso e chassis */}
    <mesh position={[0,floor - .045,0]} receiveShadow castShadow><boxGeometry args={[L,.09,W + .04]}/><meshStandardMaterial color="#b99c70" roughness={.9}/></mesh>
    {big && [-1,1].map(s => <Block key={s} size={[L + (v.body === 'semi' ? -.6 : .6),.18,.1]} at={[v.body === 'semi' ? .3 : -.25,floor - .2,s * .42]} color={DARK}/>)}
    {!big && <Block size={[L,.22,W]} at={[0,floor - .2,0]} color="#8f0d22"/>}
    {/* paredes: só se vê o lado de dentro das que ficam atrás da carga */}
    <mesh position={[0,floor + H / 2,0]}><boxGeometry args={[L,H,W]}/><meshStandardMaterial color="#eceaf0" side={THREE.BackSide} transparent opacity={.2} depthWrite={false} roughness={1}/></mesh>
    <group position={[0,floor + H / 2,0]}><Frame l={L} h={H} w={W}/></group>
    {v.arches && [-1,1].map(s => <mesh key={s} position={[axle(v.arches!.x + v.arches!.l / 2),floor + v.arches!.h * M / 2,s * (W / 2 - v.arches!.w * M / 2)]} castShadow receiveShadow><boxGeometry args={[v.arches!.l * M,v.arches!.h * M,v.arches!.w * M]}/><meshStandardMaterial color="#6d6467" roughness={.8}/></mesh>)}
    {/* zonas de frio e divisórias */}
    {zonesOf(v).map((z,i,all) => <group key={i}>
      {z.temp !== 'seco' && <mesh position={[axle((z.from + z.to) / 2),floor + .006,0]} rotation-x={-Math.PI / 2}><planeGeometry args={[(z.to - z.from) * M - .04,W - .02]}/><meshStandardMaterial color={z.temp === 'fresco' ? '#a8d8f0' : '#5aa9e6'} roughness={.6}/></mesh>}
      {i < all.length - 1 && <mesh position={[axle(z.to),floor + H / 2,0]}><boxGeometry args={[.04,H,W]}/><meshStandardMaterial color="#dfeaf2" transparent opacity={.34} roughness={.4} depthWrite={false}/></mesh>}
    </group>)}
    {/* portas de trás abertas */}
    {doorW > 0 && [-1,1].map(s => <group key={s} position={[rear,floor + H / 2,s * W / 2]} rotation-y={s * -2.75}>
      <mesh position={[0,0,-s * doorW / 2]} castShadow><boxGeometry args={[.035,H,doorW - .02]}/><meshStandardMaterial color={v.body === 'van' ? RED : '#e9e7ea'} roughness={.5} transparent opacity={.9}/></mesh>
      <mesh position={[.03,-H * .1,-s * doorW * .82]}><boxGeometry args={[.03,H * .5,.03]}/><meshStandardMaterial color="#8a8587" metalness={.5} roughness={.4}/></mesh>
    </group>)}
    {v.door === 'side' && <mesh position={[0,floor + H - .05,-W / 2 - .05]}><boxGeometry args={[L,.22,.09]}/><meshStandardMaterial color={RED} roughness={.7}/></mesh>}
    {/* rodas */}
    {[-1,1].map(s => <group key={s}>
      {!(v.body === 'trailer' && v.front.x < 0) && <Wheel x={v.body === 'semi' ? front - 1.35 : axle(v.front.x)} z={s * (big ? .98 : out)} r={r} w={.26}/>}
      {v.body === 'semi' ? <>
        <Wheel x={axle(v.front.x)} z={s * .92} r={r} w={.5}/>
        {[-1.31,0,1.31].map(d => <Wheel key={d} x={axle(v.rear.x) + d} z={s * .98} r={r} w={.38}/>)}
      </> : v.body === 'trailer' && v.front.x < 0 ? [-.66,.66].map(d => <Wheel key={d} x={axle(v.rear.x) + d} z={s * .94} r={r} w={.38}/>) : <Wheel x={axle(v.rear.x)} z={s * (big ? .94 : out)} r={r} w={v.l > 550 ? .48 : .26}/>}
    </group>)}
    {v.body === 'semi' && <Block size={[2.9,.2,.9]} at={[front - .1,floor - .42,0]} color={DARK}/>}
    <Block size={[.08,.16,W]} at={[rear + .02,floor - .22,0]} color={DARK}/>
    {[-1,1].map(s => <mesh key={s} position={[rear + .07,floor - .2,s * (W / 2 - .16)]}><boxGeometry args={[.02,.09,.24]}/><meshStandardMaterial color="#ff4152" emissive="#c7102e" emissiveIntensity={.7}/></mesh>)}
  </group>;
}
