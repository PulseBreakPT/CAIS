// A semana: que entregas podem esperar um dia para os veículos saírem mais cheios. Só muda o que o cliente aceitar.
import {useMemo, useState} from 'react';
import {ask} from '../cargo/client';
import {learn, toTime} from '../cargo/clock';
import {addDays, isHoliday, weekday} from '../cargo/routines';
import {readSpot} from '../cargo/route';
import {measured} from '../cargo/spend';
import {withWaits} from '../cargo/places';
import type {WeekPlan, WeekSum} from '../cargo/week';
import {lateOn} from '../data/due';
import {roadsFor} from '../data/roads';
import {go} from '../data/router';
import {orderState, save, today, useData} from '../data/store';
import {toast} from '../ui/dialogs';
import {Badge, Btn, Check, dateLabel, Empty, euro, Icon, n0, plural, Segments, Stepper} from '../ui/kit';
import {useDepotSpot} from './Transportadoras';

const Change = ({label, a, b, show}: {label: string; a: number; b: number; show: (n: number) => string}) => <div><dt>{label}</dt><dd>{show(b)}</dd><p>{Math.abs(a - b) < .5 ? 'igual' : `em vez de ${show(a)}`}</p></div>;
export function Week() {
  const {orders,loads,vehicles,goods,settings,places,expenses} = useData(d => d), s = settings[0], depot = useDepotSpot(), [n,setN] = useState<'3' | '5' | '10'>('5'), [sat,setSat] = useState(false), [slack,setSlack] = useState(1), [busy,setBusy] = useState(false), [plan,setPlan] = useState<{key: string; w: WeekPlan} | null>(null), [yes,setYes] = useState<string[]>([]);
  const days = useMemo(() => { const out: string[] = []; for (let d = today(), i = 0; out.length < Number(n) && i < 30; i++, d = addDays(d,1)) if (!isHoliday(d) && weekday(d) <= (sat ? 6 : 5)) out.push(d); return out; },[n,sat]), last = days.at(-1)!, open = orders.filter(o => orderState(o,loads) === 'open' && o.date <= last), map = new Map(orders.map(o => [o.id,o]));
  const fleet = days.map(date => ({date,vehicles:vehicles.filter(v => !lateOn(v.papers,date,v.odo).length && !loads.some(l => l.vehicleId === v.id && l.date === date && l.state !== 'done')).map(v => measured(v,expenses))})), key = JSON.stringify([open,fleet.map(f => f.vehicles.map(v => v.id)),days,slack]), w = plan?.key === key ? plan.w : null;
  const run = () => {
    setBusy(true);
    roadsFor([depot,...open.map(o => readSpot(o.address))],vehicles.map(v => ({v,hazmat:false}))).catch(() => undefined).then(roads => ask({type:'week',input:{orders:open,days:fleet,goods,depot,start:s.dayStart,end:s.dayEnd,pace:learn(loads),fuelPrice:s.fuelPrice,kmCost:s.kmCost,hour:s.hour,trips:2,places:withWaits(places,loads),roads,slack}})).then(r => { setPlan({key,w:r}); setYes(r.moved.filter(m => { const o = map.get(m.orderId)!; return Boolean(o.last && o.last >= m.to); }).map(m => m.orderId)); }).catch(e => toast((e as Error).message)).finally(() => setBusy(false));
  };
  const apply = () => { const go_ = w!.moved.filter(m => yes.includes(m.orderId)); go_.forEach(m => save('orders',{...map.get(m.orderId)!,date:m.to})); setPlan(null); toast(`${plural(go_.length,'entrega mudou','entregas mudaram')} de dia.`); };
  const cells: [string,keyof WeekSum,(n: number) => string][] = [['Voltas','trips',n0],['Quilómetros','km',x => n0(x) + ' km'],['Custo','cost',euro],['Ocupação média','full',x => n0(x) + '%']];
  return <><section className="page-section week-set"><div className="lookup"><Segments label="Quantos dias" value={n} onValue={setN} items={[['3','3 dias'],['5','5 dias'],['10','10 dias']]}/><Check label="Também ao sábado" checked={sat} onValue={setSat}/></div>
      <div className="quantity-row"><span>Quantos dias pode esperar uma entrega sem limite escrito</span><Stepper label="Dias que pode esperar" max={5} value={slack} onValue={setSlack}/></div>
      <p className="field-help">Em cada entrega pode escrever até que dia serve ao cliente. Nenhuma é antecipada, porque a mercadoria pode ainda não estar pronta.</p>
      <Btn look="primary" icon="Sparkles" disabled={busy || !open.length} onClick={run} data-testid="plan-week">{busy ? 'A planear…' : `Planear ${plural(open.length,'entrega','entregas')} em ${plural(days.length,'dia','dias')}`}</Btn></section>
    {busy && <p className="waiting" role="status"><span className="spinner"/>A experimentar outros dias para cada entrega…</p>}
    {!open.length && <Empty icon="CalendarDays" title="Nada por planear nestes dias" text="As entregas por fazer aparecem aqui assim que as juntar."><Btn onClick={() => go('dia')}>Ver o dia</Btn></Empty>}
    {w && <><dl className="report-tiles" data-testid="week-result">{cells.map(([label,k,show]) => <Change key={k} label={label} a={w.before[k]} b={w.after[k]} show={show}/>)}</dl>
      {w.moved.length ? <section className="page-section"><div className="section-heading"><span><h2>{plural(w.moved.length,'entrega a combinar','entregas a combinar')}</h2><p className="muted">Se todas mudarem, poupa cerca de {euro(w.before.cost - w.after.cost)}.</p></span><Btn look="primary" icon="Check" disabled={!yes.length} onClick={apply} data-testid="apply-week">Mudar {plural(yes.length,'entrega','entregas')}</Btn></div>
          <ul className="warn-list is-pick">{w.moved.map(m => { const o = map.get(m.orderId)!, on = yes.includes(o.id), tel = o.phone.replace(/[^\d+]/g,''); return <li key={o.id} data-ok={on || undefined}><label><input type="checkbox" checked={on} onChange={() => setYes(y => on ? y.filter(i => i !== o.id) : [...y,o.id])} aria-label={`${o.name} aceita mudar`}/><span><strong>{o.name}</strong><small>{dateLabel(m.from)} passa a {dateLabel(m.to)}{o.last && o.last >= m.to ? `. Serve até ${dateLabel(o.last)}` : '. Confirme com o cliente'}</small></span></label>{tel ? <a className="btn icon-btn" href={'tel:' + tel} aria-label={`Ligar a ${o.name}`} title="Ligar"><Icon name="Phone"/></a> : <small>Sem telefone</small>}</li>; })}</ul></section>
        : <p className="all-good"><Icon name="CircleCheck"/>As entregas já estão nos melhores dias. Nenhuma mudança compensa.</p>}
      {w.after.out > 0 && <ul className="notice-list"><li data-tone="red"><Icon name="TriangleAlert"/><span><strong>{plural(w.after.out,'entrega não cabe em nenhum dia','entregas não cabem em nenhum dia')}</strong><small>{w.days.flatMap(d => d.plan.out).map(o => map.get(o.orderId)?.name).join(', ')}</small></span></li></ul>}
      <div className="trip-grid">{w.days.map((d,i) => <article key={d.date} className="page-section trip"><header><span><strong>{dateLabel(d.date)}</strong><small>{d.orders.length ? `${plural(d.orders.length,'entrega','entregas')}, ${n0(d.plan.km)} km, ${euro(d.plan.cost)}` : 'Sem saídas'}</small></span>{!d.orders.length && w.was[i].orders.length > 0 && <Badge tone="green">Dia livre</Badge>}</header>{d.plan.trips.map((t,k) => <p key={k}><b>{vehicles.find(v => v.id === t.vehicleId)?.name}</b>, {toTime(t.start)} às {toTime(t.back)}, {n0(t.volumePct)}% cheio<small className="muted">{t.stops.map(x => map.get(x.orderId)?.name).join(', ')}</small></p>)}</article>)}</div>
      <p className="field-help">As cargas criam-se em «Planear», dia a dia, depois de combinar as mudanças.</p></>}</>;
}
