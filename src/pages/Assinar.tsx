import {useEffect, useRef, useState} from 'react';
import {Btn} from '../ui/kit';

// Assinatura com o dedo. Devolve uma imagem e os traços numa grelha de 400 × 140, ou vazio se ninguém assinou.
export function SignaturePad({onValue}: {onValue: (url: string, strokes: string) => void}) {
  const ref = useRef<HTMLCanvasElement>(null), last = useRef<[number,number] | null>(null), lines = useRef<string[][]>([]), [ink,setInk] = useState(false);
  const wipe = () => { const c = ref.current!, g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0,0,c.width,c.height); g.strokeStyle = '#1f1b1c'; g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; };
  useEffect(() => { const c = ref.current!, r = c.getBoundingClientRect(); c.width = Math.round(r.width * 2) || 800; c.height = Math.round(r.height * 2) || 360; wipe(); },[]);
  const at = (e: React.PointerEvent): [number,number] => { const c = ref.current!, r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * c.width,(e.clientY - r.top) / r.height * c.height]; };
  const mark = (p: [number,number]) => { const c = ref.current!, t = `${Math.max(0,Math.min(400,Math.round(p[0] / c.width * 400)))},${Math.max(0,Math.min(140,Math.round(p[1] / c.height * 140)))}`, line = lines.current.at(-1); if (line && line.at(-1) !== t && lines.current.reduce((n,l) => n + l.length,0) < 1100) line.push(t); };
  return <div className="sign"><span>Assinatura de quem recebe</span>
    <canvas ref={ref} aria-label="Assine aqui com o dedo" data-testid="signature" onPointerDown={e => { e.preventDefault(); ref.current!.setPointerCapture(e.pointerId); last.current = at(e); lines.current.push([]); mark(last.current); }}
      onPointerMove={e => { if (!last.current) return; const g = ref.current!.getContext('2d')!, p = at(e); g.beginPath(); g.moveTo(...last.current); g.lineTo(...p); g.stroke(); last.current = p; mark(p); if (!ink) setInk(true); }}
      onPointerUp={() => { last.current = null; if (ink) onValue(ref.current!.toDataURL('image/png'),lines.current.filter(l => l.length > 1).map(l => l.join(' ')).join(';')); }} onPointerCancel={() => { last.current = null; }}/>
    <Btn icon="RotateCcw" disabled={!ink} onClick={() => { wipe(); lines.current = []; setInk(false); onValue('',''); }}>Limpar assinatura</Btn></div>;
}
