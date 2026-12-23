// Horas ao volante e descansos de cada motorista. Avisa antes de passar o limite; o tacógrafo é que manda.
import {useMemo, useState} from 'react';
import {learn, toTime} from '../cargo/clock';
import {hoursOf, monday, RULES, shiftOf, span, type Shift} from '../cargo/hours';
import {withWaits} from '../cargo/places';
import {fitted} from '../cargo/plan';
import {addDays, DAY_NAMES} from '../cargo/routines';
import type {Driver} from '../cargo/types';
import {go} from '../data/router';
import {today, useData} from '../data/store';
import {pop} from '../ui/dialogs';
import {Badge, Btn, dateLabel, Empty, Icon, IconBtn, plural} from '../ui/kit';
import {addDriver} from './Prazos';
import {useDepotSpot} from './Transportadoras';

// As voltas de cada motorista: o que já fez e o que tem marcado.
export function useShifts(): Map<string,Shift[]> {
  const {loads,vehicles,drivers,places,settings} = useData(d => d), depot = useDepotSpot(), end = settings[0].dayEnd, lat = depot?.lat, lon = depot?.lon;
  return useMemo(() => { const from = addDays(today(),-40), world = {depot,pace:learn(loads),places:withWaits(places,loads),end}, unit = new Map(vehicles.map(v => [v.id,v])); return new Map(drivers.map(d => [d.id,loads.filter(l => (l.driverId === d.id || !l.driverId && l.driver === d.name) && l.date >= from && (l.left || l.state !== 'prep' || l.date >= today())).flatMap(l => { const v = unit.get(l.vehicleId), s = v && shiftOf(world,l,fitted(v,l)); return s ? [s] : []; })])); },[loads,vehicles,drivers,places,end,lat,lon]); // eslint-disable-line
}
export const LEGAL = 'https://transport.ec.europa.eu/transport-modes/road/social-provisions/driving-time-and-rest-periods_en';
const pct = (n: number, max: number) => Math.min(100,n / max * 100) + '%';
function Rules() { return <><ul className="plain-list"><li>Por dia, até 9 h ao volante. Duas vezes por semana, até 10 h.</li><li>Por semana, até 56 h. Em duas semanas seguidas, até 90 h.</li><li>Uma pausa de 45 min a cada 4 h 30 ao volante, ou 15 min e depois 30.</li><li>Entre dois dias, 11 h de descanso. Podem ser 9 h, três vezes entre descansos semanais.</li><li>Descanso semanal de 45 h, ou de pelo menos 24 h, no máximo depois de seis dias.</li></ul><p className="field-help">É um resumo do Regulamento (CE) 561/2006, que se aplica a veículos de mercadorias com mais de 3,5 t, reboque incluído. Há exceções. <a href={LEGAL} target="_blank" rel="noreferrer">Ver na Comissão Europeia</a></p></>; }
function Week({driver, shifts, day}: {driver: Driver; shifts: Shift[]; day: string}) {
  const h = hoursOf(shifts,day), over = h.alerts.some(a => a.level === 'over'), names = useData(d => d.loads), top = Math.max(RULES.longDay,...h.days.map(d => d.drive));
  return <article className="page-section hours" data-testid={'hours-' + driver.id}><div className="section-heading"><h2>{driver.name}</h2><Badge tone={over ? 'red' : h.alerts.length ? 'amber' : 'green'}>{over ? 'Passa o limite' : h.alerts.length ? 'Perto do limite' : 'Dentro dos limites'}</Badge></div>
    <ol className="hours-week">{h.days.map((d,i) => { const mine = shifts.filter(s => s.date === d.date); return <li key={d.date} data-today={d.date === today() || undefined} data-over={d.heavy && d.drive > RULES.longDay || undefined}><small>{DAY_NAMES[i]}<br/>{Number(d.date.slice(8))}</small><i role="img" aria-label={`${dateLabel(d.date)}: ${span(d.drive)} ao volante`}><u data-light={!d.heavy || undefined} data-plan={mine.length > 0 && mine.every(s => !s.real) || undefined} style={{height:pct(d.drive,top)}}/>{top > 0 && <s style={{bottom:pct(RULES.day,top)}}/>}</i><strong>{d.drive ? span(d.drive) : '—'}</strong><small>{d.from !== null && `${toTime(d.from)} às ${toTime(d.to!)}`}</small></li>; })}</ol>
    {h.heavy || h.fortnight > 0 ? <div className="hours-sums"><div className="meter" data-tone={h.week > RULES.week ? 'red' : h.week > RULES.week - 360 ? 'amber' : undefined}><span>Esta semana</span><b>{span(h.week)}</b><i><u style={{width:pct(h.week,RULES.week)}}/></i><small>de 56 h ao volante de pesados</small></div><div className="meter" data-tone={h.fortnight > RULES.fortnight ? 'red' : h.fortnight > RULES.fortnight - 480 ? 'amber' : undefined}><span>Com a anterior</span><b>{span(h.fortnight)}</b><i><u style={{width:pct(h.fortnight,RULES.fortnight)}}/></i><small>de 90 h em duas semanas</small></div></div> : <p className="muted">Só ligeiros esta semana: os limites dos pesados não se aplicam.</p>}
    {h.alerts.length > 0 && <ul className="notice-list">{h.alerts.map((a,i) => <li key={i} data-tone={a.level === 'over' ? 'red' : 'amber'}><Icon name="TriangleAlert"/><span><strong>{a.text}</strong><small>{dateLabel(a.date)}{shifts.filter(s => s.date === a.date).map(s => names.find(l => l.id === s.loadId)).filter(Boolean).map(l => `, ${l!.name || l!.number}`)}</small></span></li>)}</ul>}</article>;
}
export function Hours() {
  const drivers = useData(d => d.drivers), all = useShifts(), [day,setDay] = useState(monday(today())), list = drivers.filter(d => all.get(d.id)?.length).sort((a,b) => Number(hoursOf(all.get(b.id)!,day).alerts.some(x => x.level === 'over')) - Number(hoursOf(all.get(a.id)!,day).alerts.some(x => x.level === 'over')) || a.name.localeCompare(b.name,'pt')), rest = drivers.length - list.length;
  if (!drivers.length) return <Empty icon="Clock" title="Faltam os motoristas" text="As horas contam-se por motorista. Junte-os e escolha-os nas voltas."><Btn look="primary" icon="Plus" onClick={addDriver}>Novo motorista</Btn></Empty>;
  return <><div className="lookup day-bar"><div className="day-rail is-plain"><IconBtn icon="ChevronLeft" label="Semana anterior" disabled={day <= addDays(monday(today()),-28)} onClick={() => setDay(addDays(day,-7))}/><strong>{day === monday(today()) ? 'Esta semana' : `${dateLabel(day)} a ${dateLabel(addDays(day,6))}`}</strong><IconBtn icon="ChevronRight" label="Semana seguinte" disabled={day >= addDays(monday(today()),14)} onClick={() => setDay(addDays(day,7))}/></div><Btn icon="CircleHelp" onClick={() => pop('Tempos de condução e descanso',<Rules/>)}>Regras</Btn></div>
    {list.length ? <div className="hours-grid">{list.map(d => <Week key={d.id} driver={d} shifts={all.get(d.id)!} day={day}/>)}</div> : <Empty icon="Clock" title="Sem voltas com motorista" text="Escolha o motorista em cada volta e as horas aparecem aqui."><Btn onClick={() => go('dia')}>Planear o dia</Btn></Empty>}
    {rest > 0 && list.length > 0 && <p className="muted">{plural(rest,'motorista sem voltas','motoristas sem voltas')} nas últimas semanas.</p>}
    <p className="field-help">Barra cheia: o que o motorista marcou. Barra às riscas: previsto. A linha marca as 9 h. Só entram as voltas feitas aqui: não substitui o tacógrafo, nem conta o que o motorista fez noutro lado.</p></>;
}
