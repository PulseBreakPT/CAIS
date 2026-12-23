// Relatórios: ocupação, custo por entrega, veículos parados e o previsto contra o que aconteceu.
import {useMemo, useState} from 'react';
import {accuracy, ENOUGH, learn, toMin} from '../cargo/clock';
import {whole} from '../cargo/decks';
import {fitted} from '../cargo/plan';
import {trueCost} from '../cargo/spend';
import type {Load} from '../cargo/types';
import {go} from '../data/router';
import {today, useData} from '../data/store';
import {Badge, Btn, dateLabel, Empty, euro, Heading, n0, n1, plural, Segments} from '../ui/kit';

type Span = '30' | '90' | '365';
const back = (n: number) => new Date(Date.parse(today() + 'T12:00:00Z') - n * 864e5).toISOString().slice(0,10);
const minutes = (iso: string) => { const [h,m] = new Date(iso).toLocaleTimeString('pt-PT',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit'}).split(':').map(Number); return h * 60 + m; };
interface Bar { id: string; name: string; value: number; text: string; detail: string }
// Barras de uma só série: o valor está escrito ao lado, por isso não há eixo nem legenda.
function Bars({title, note, rows, max, line, lineText}: {title: string; note: string; rows: Bar[]; max: number; line?: number; lineText?: string}) {
  const [on,setOn] = useState<string | null>(null), [table,setTable] = useState(false);
  return <section className="page-section chart"><div className="section-heading"><span><h2>{title}</h2><p className="muted">{note}</p></span><Btn look="text-btn" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Ver barras' : 'Ver tabela'}</Btn></div>
    {table ? <div className="table-scroll"><table className="plain-table"><tbody>{rows.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.text}</td><td>{r.detail}</td></tr>)}</tbody></table></div>
      : <ul className="bars">{rows.map(r => <li key={r.id} tabIndex={0} onPointerEnter={() => setOn(r.id)} onPointerLeave={() => setOn(null)} onFocus={() => setOn(r.id)} onBlur={() => setOn(null)} aria-label={`${r.name}: ${r.text}. ${r.detail}`}><span>{r.name}</span><i>{line !== undefined && <s style={{left:line / max * 100 + '%'}}/>}<u style={{width:Math.max(r.value ? .8 : 0,r.value / max * 100) + '%'}}/></i><b>{r.text}</b>{on === r.id && <em role="tooltip"><strong>{r.text}</strong>{r.detail}</em>}</li>)}</ul>}
    {line !== undefined && !table && <p className="chart-key"><s/>{lineText}</p>}</section>;
}
export function Relatorios() {
  const {loads,vehicles,settings,expenses} = useData(d => d), [span,setSpan] = useState<Span>('90'), from = back(Number(span)), s = settings[0], unit = useMemo(() => new Map(vehicles.map(v => [v.id,v])),[vehicles]);
  const list = useMemo(() => loads.filter(l => (l.state === 'done' || l.state === 'out') && l.date >= from && unit.has(l.vehicleId)).map(l => { const v = unit.get(l.vehicleId)!, m = whole(l.plan?.placed ?? [],fitted(v,l)), km = l.realKm ?? l.km; return {l,v,m,km,cost:km ? trueCost(l,v,s,expenses).total : null}; }),[loads,from,unit,s,expenses]);
  const priced = list.filter(x => x.cost !== null), drops = priced.reduce((n,x) => n + x.l.stops.length,0), cost = priced.reduce((n,x) => n + x.cost!,0), room = list.reduce((n,x) => n + x.m.room,0), full = room ? list.reduce((n,x) => n + x.m.volume,0) / room * 100 : 0;
  const timed = list.flatMap(x => x.l.stops.filter(t => t.arrived && t.to).map(t => minutes(t.arrived!) <= toMin(t.to)! + 5)), issues = list.flatMap(x => x.l.stops.flatMap(t => t.proof?.issues ?? [])).length;
  const per = vehicles.map(v => { const mine = list.filter(x => x.v.id === v.id), r = mine.reduce((n,x) => n + x.m.room,0), days = new Set(mine.map(x => x.l.date)).size; return {v,n:mine.length,days,pct:r ? mine.reduce((n,x) => n + x.m.volume,0) / r * 100 : 0,weight:mine.length ? mine.reduce((n,x) => n + x.m.weightPct,0) / mine.length : 0}; });
  const used = per.filter(p => p.n).sort((a,b) => b.pct - a.pct), idle = per.filter(p => p.n < 2).sort((a,b) => a.n - b.n), pace = learn(loads), sure = useMemo(() => accuracy(loads),[loads]);
  const compared = list.filter(x => x.l.realKm || x.l.stops.some(t => t.arrived && t.eta)).sort((a,b) => b.l.date.localeCompare(a.l.date)).slice(0,12), gap = (l: Load) => { const g = l.stops.filter(t => t.arrived && t.eta).map(t => minutes(t.arrived!) - toMin(t.eta)!); return g.length ? g.reduce((a,b) => a + b,0) / g.length : null; };
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${n0(Math.abs(n))}`;
  return <main id="main" data-page="relatorios"><Heading title="Relatórios" scene="painel" note="O que as suas cargas mostram, sem ter de fazer contas." actions={<Segments label="Período" value={span} onValue={setSpan} items={[['30','30 dias'],['90','90 dias'],['365','1 ano']]}/>}/>
    {!list.length ? <Empty icon="Layers" title="Ainda não há viagens neste período" text="Os números aparecem quando as cargas saírem e forem entregues."><Btn onClick={() => go('cargas')}>Ver cargas</Btn></Empty> : <>
      <dl className="report-tiles"><div><dt>Ocupação média</dt><dd>{n0(full)}<small>%</small></dd><p>do espaço de {plural(list.length,'viagem','viagens')}</p></div><div><dt>Custo por entrega</dt><dd>{drops ? euro(cost / drops) : '—'}</dd><p>{drops ? `${euro(cost)} em ${plural(drops,'entrega','entregas')}, com despesas` : 'Indique a distância das cargas'}</p></div><div><dt>Dentro da hora</dt><dd>{timed.length ? n0(timed.filter(Boolean).length / timed.length * 100) : '—'}{timed.length > 0 && <small>%</small>}</dd><p>{timed.length ? `de ${plural(timed.length,'paragem','paragens')} com hora marcada` : 'Sem paragens com hora marcada'}</p></div><div><dt>Problemas na entrega</dt><dd>{n0(issues)}</dd><p>faltas, danos e recusas</p></div></dl>
      <div className="report-grid"><Bars title="Ocupação por veículo" note="Parte do espaço que vai cheia, em média." rows={used.map(p => ({id:p.v.id,name:p.v.name,value:p.pct,text:n0(p.pct) + '%',detail:`${plural(p.n,'viagem','viagens')}, ${n0(p.weight)}% do peso`}))} max={100} line={full} lineText={`Média de todos: ${n0(full)}%`}/>
        <Bars title="Viagens por veículo" note="Quantas vezes saiu no período." rows={[...per].sort((a,b) => b.n - a.n).map(p => ({id:p.v.id,name:p.v.name,value:p.n,text:n0(p.n),detail:p.n ? plural(p.days,'dia de trabalho','dias de trabalho') : 'Esteve parado'}))} max={Math.max(1,...per.map(p => p.n))}/></div>
      {idle.length > 0 && <section className="page-section"><h2>Veículos pouco usados</h2><p className="muted">{idle.map(p => `${p.v.name} (${p.n ? plural(p.n,'viagem','viagens') : 'nenhuma viagem'})`).join(', ')}. Têm na mesma seguro, imposto e inspeção.</p></section>}
      <section className="page-section"><div className="section-heading"><h2>Previsto e real</h2><Badge tone={pace.roads >= ENOUGH || pace.stops >= ENOUGH ? 'green' : 'neutral'}>{pace.roads >= ENOUGH || pace.stops >= ENOUGH ? 'A corrigir as previsões' : 'A juntar dados'}</Badge></div>
        <p className="muted">{pace.roads >= ENOUGH || pace.stops >= ENOUGH ? `Pelo que já aconteceu, a estrada demora ${n1(pace.road)} vezes o previsto, as paragens ${n1(pace.stop)} vezes e a distância real é ${n1(pace.km)} vezes a calculada. O planeamento do dia já usa estes valores, por hora do dia e por tamanho da entrega.` : `São precisas ${ENOUGH} paragens registadas no modo motorista. Há ${n0(Math.max(pace.roads,pace.stops))}.`}</p>
        {sure && <p className="state-caption" data-tone={sure.learned < sure.raw ? 'green' : undefined}>{sure.learned < sure.raw ? `Em ${plural(sure.n,'paragem','paragens')}, o erro médio das horas baixou de ${n0(sure.raw)} para ${n0(sure.learned)} min por aprender com as voltas anteriores.` : `O erro médio das horas é de ${n0(sure.raw)} min. As voltas anteriores ainda não ajudam a acertar melhor.`}</p>}
        {compared.length > 0 && <div className="table-scroll"><table className="plain-table"><thead><tr><th>Carga</th><th>Dia</th><th>Km previstos</th><th>Km reais</th><th>Chegadas</th></tr></thead><tbody>{compared.map(({l}) => { const g = gap(l); return <tr key={l.id}><td><a href={'#carga-' + l.id}>{l.name || l.number}</a></td><td>{dateLabel(l.date)}</td><td>{l.km ? n0(l.km) : '—'}</td><td>{l.realKm ? n0(l.realKm) : '—'}</td><td>{g === null ? '—' : Math.abs(g) < 3 ? 'À hora' : `${signed(g)} min`}</td></tr>; })}</tbody></table></div>}</section></>}
  </main>;
}
