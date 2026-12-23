// O que vê quem recebe a ligação: a carga em 3D e os passos, sem poder mudar nada.
import {useEffect, useState} from 'react';
import {measure} from '../cargo/pack';
import {groups, where} from '../cargo/plan';
import {decode, expand, type Shared} from '../data/share';
import {dateLabel, Empty, Heading, Icon, kg, n0, plural} from '../ui/kit';
import {Stage} from '../view/Stage';
import {colorer, stopColor} from './shared';

export function Ver({code}: {code: string}) {
  const [s,setS] = useState<Shared | null>(null), [bad,setBad] = useState(false), [step,setStep] = useState<number | null>(null), [play,setPlay] = useState(false);
  useEffect(() => { decode<Parameters<typeof expand>[0]>(code).then(d => setS(expand(d))).catch(() => setBad(true)); },[code]);
  const shown = s ? step ?? s.order.length : 0;
  useEffect(() => { if (!play || !s) return; if (shown >= s.order.length) { setPlay(false); return; } const t = setTimeout(() => setStep(shown + 1),900); return () => clearTimeout(t); },[play,shown,s]);
  if (bad) return <main id="main" className="public-page"><Empty icon="TriangleAlert" title="A ligação está incompleta" text="Peça que lhe enviem o plano de novo."/></main>;
  if (!s) return <main id="main" className="public-page"><p className="waiting"><span className="spinner"/>A abrir o plano…</p></main>;
  const m = measure(s.order,s.vehicle);
  return <main id="main" className="public-page"><Heading title={s.load.name || `Carga ${s.load.number}`} note={[s.load.number,s.vehicle.name,s.vehicle.plate,dateLabel(s.load.date),s.load.driver].filter(Boolean).join(' · ')}/>
    <section className="stage-card"><Stage vehicle={s.vehicle} goods={s.goods} order={s.order} step={shown} colorOf={colorer(s.load.stops.length > 1 ? 'entrega' : 'artigo',s.goods,s.load)} mark={(_,i) => String(i + 1)} animate={step !== null} label="Plano de carga em 3D"/>{s.load.stops.length > 1 && <ol className="stage-key">{s.load.stops.map((x,i) => <li key={x.id}><i style={{background:stopColor(i)}}>{i + 1}</i>{x.name}</li>)}</ol>}</section>
    <div className="player"><button type="button" className="play" aria-label={play ? 'Parar' : 'Ver o carregamento'} onClick={() => { if (!play && shown >= s.order.length) setStep(0); setPlay(!play); }}><Icon name={play ? 'Pause' : 'Play'} size={22}/></button><input type="range" min={0} max={s.order.length} value={shown} aria-label="Passo do carregamento" onChange={e => { setPlay(false); setStep(Number(e.target.value)); }}/><output><b>{shown}</b> de {s.order.length}</output></div>
    <section className="page-section"><h2>Ordem de carregamento</h2><p className="muted">{plural(s.order.length,'volume','volumes')}, {kg(m.weight)}, {n0(m.volumePct)}% do espaço.</p><ol className="step-list">{groups(s.order).map(g => <li key={g.from}><button type="button" onClick={() => { setPlay(false); setStep(g.to); }}><b>{g.from === g.to ? g.from : `${g.from}–${g.to}`}</b><span><strong>{g.count > 1 && `${g.count} × `}{g.name}</strong><small>{where(g.first,s.order,s.vehicle)}</small></span><i style={{background:stopColor(g.first.stop)}}>{g.first.stop + 1}</i></button></li>)}</ol></section></main>;
}
