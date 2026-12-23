// Medir numa fotografia: uma folha A4 (ou um cartão) encostada à face dá a escala e corrige a perspetiva.
import {useEffect, useRef, useState, type PointerEvent as Pointer} from 'react';
import {homography, length, REFERENCES, type Pt} from '../cargo/ruler';
import {Btn, n1, Segments, Select} from '../ui/kit';

type Face = 'frente' | 'lado';
interface Shot { url: string; w: number; h: number; ref: Pt[]; ends: Pt[] }
const START = (w: number, h: number): Pick<Shot,'ref' | 'ends'> => ({ref:[[.4,.4],[.55,.4],[.55,.6],[.4,.6]].map(([x,y]) => [x * w,y * h]),ends:[[.2,.8],[.8,.8],[.2,.2]].map(([x,y]) => [x * w,y * h])});
export function PhotoRuler({onDone, onCancel}: {onDone: (r: {l?: number; w?: number; h?: number}) => void; onCancel: () => void}) {
  const [face,setFace] = useState<Face>('frente'), [shots,setShots] = useState<Partial<Record<Face,Shot>>>({}), [ref,setRef] = useState('a4'), drag = useRef<{list: 'ref' | 'ends'; i: number} | null>(null), svg = useRef<SVGSVGElement>(null), [error,setError] = useState('');
  const shot = shots[face], size = REFERENCES.find(r => r.id === ref)!;
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)),[]);
  const sizes = (s?: Shot) => { if (!s) return null; const H = homography(s.ref,size.w,size.h); if (!H) return null; const wide = length(H,s.ends[0],s.ends[1]), high = length(H,s.ends[0],s.ends[2]); return wide < 2000 && high < 2000 ? {wide,high} : null; };
  const front = sizes(shots.frente), side = sizes(shots.lado), now = face === 'frente' ? front : side, round = (n: number) => Math.round(n * 2) / 2;
  const pick = async (file?: File) => {
    if (!file) return;
    try { const b = await createImageBitmap(file,{imageOrientation:'from-image'}), url = URL.createObjectURL(file); urls.current.push(url); setShots(s => ({...s,[face]:{url,w:b.width,h:b.height,...START(b.width,b.height)}})); setError(''); } catch { setError('Não foi possível abrir esta fotografia.'); }
  };
  const move = (e: Pointer) => {
    const d = drag.current, box = svg.current?.getBoundingClientRect();
    if (!d || !box || !shot) return;
    const p: Pt = [Math.max(0,Math.min(shot.w,(e.clientX - box.left) / box.width * shot.w)),Math.max(0,Math.min(shot.h,(e.clientY - box.top) / box.height * shot.h))];
    setShots(s => ({...s,[face]:{...shot,[d.list]:shot[d.list].map((q,i) => i === d.i ? p : q)}}));
  };
  const nudge = (list: 'ref' | 'ends', i: number, dx: number, dy: number) => setShots(s => ({...s,[face]:{...shot!,[list]:shot![list].map((q,j) => j === i ? [q[0] + dx,q[1] + dy] : q)}}));
  const k = shot ? Math.max(shot.w,shot.h) / 480 : 1;
  const dot = (list: 'ref' | 'ends', i: number, p: Pt, name: string) => <g key={list + i} className={`dot is-${list}`} tabIndex={0} role="button" aria-label={name} onPointerDown={e => { (e.target as Element).setPointerCapture(e.pointerId); drag.current = {list,i}; }} onPointerUp={() => { drag.current = null; }}
    onKeyDown={e => { const s = k * (e.shiftKey ? 10 : 1.5), m: Record<string,[number,number]> = {ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,-s],ArrowDown:[0,s]}; if (m[e.key]) { e.preventDefault(); nudge(list,i,...m[e.key]); } }}><circle cx={p[0]} cy={p[1]} r={22 * k} fill="transparent"/><circle cx={p[0]} cy={p[1]} r={8 * k}/><circle className="core" cx={p[0]} cy={p[1]} r={2 * k}/></g>;
  return <div className="ruler">
    <Segments label="Face a medir" value={face} onValue={setFace} items={[['frente','Frente: comprimento e altura'],['lado','Lado: largura']]}/>
    <Select label="Objeto de referência, encostado à face" value={ref} onChange={e => setRef(e.target.value)} options={REFERENCES.map(r => [r.id,`${r.name} (${n1(r.w)} × ${n1(r.h)} cm)`] as const)}/>
    {shot ? <div className="ruler-photo" style={{aspectRatio:`${shot.w}/${shot.h}`}}><img src={shot.url} alt="Fotografia a medir"/><svg ref={svg} viewBox={`0 0 ${shot.w} ${shot.h}`} onPointerMove={move}>
      <polygon points={shot.ref.map(p => p.join()).join(' ')} style={{strokeWidth:2 * k}}/><path d={`M${shot.ends[2].join()}L${shot.ends[0].join()}L${shot.ends[1].join()}`} style={{strokeWidth:2.5 * k}}/>
      {shot.ref.map((p,i) => dot('ref',i,p,`Canto ${i + 1} da referência`))}{shot.ends.map((p,i) => dot('ends',i,p,['Canto de baixo','Ponta da largura','Ponta da altura'][i]))}</svg></div>
      : <label className="ruler-pick">Fotografia da face<input type="file" accept="image/*" capture="environment" onChange={e => pick(e.target.files?.[0])}/><span className="field-help">Encoste a referência à face do volume e fotografe de frente, com a face inteira à vista.</span></label>}
    {shot && <p className="state-caption" role="status">{now ? <><b>{n1(round(now.wide))} × {n1(round(now.high))} cm.</b> Leve os pontos amarelos aos cantos da referência, começando em cima à esquerda, e os vermelhos às pontas do volume.</> : 'Leve os pontos amarelos aos quatro cantos da referência.'}</p>}
    <p className="field-help">É uma estimativa e depende da fotografia. Confirme com fita quando o espaço for justo. A fotografia não sai deste aparelho.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="actions">{shot && <Btn onClick={() => setShots(s => ({...s,[face]:undefined}))}>Outra fotografia</Btn>}<Btn onClick={onCancel}>Voltar</Btn><Btn look="primary" disabled={!front && !side} onClick={() => onDone({...(front ? {l:round(front.wide),h:round(front.high)} : {}),...(side ? {w:round(side.wide),...(front ? {} : {h:round(side.high)})} : {})})}>Usar medidas</Btn></div>
  </div>;
}
