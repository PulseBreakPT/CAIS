// O dia inteiro: junta as entregas por fazer, escolhe veículos, ordem e horas, e cria as cargas.
import {useEffect, useMemo, useState} from 'react';
import {ask} from '../cargo/client';
import {ENOUGH, learn, toTime} from '../cargo/clock';
import type {DayPlan, DayTrip} from '../cargo/day';
import {adrOf} from '../cargo/adr';
import {goodsMap} from '../cargo/plan';
import {measured} from '../cargo/spend';
import {roadsFor, roadState, type RoadState} from '../data/roads';
import {useCloud} from '../data/cloud';
import {Routines} from './Fixas';
import {Places} from './Locais';
import {readSpot, type Spot} from '../cargo/route';
import type {Order} from '../cargo/types';
import {outsource} from '../cargo/carriers';
import {tripShift, wouldBreak} from '../cargo/hours';
import {withWaits, waitsAt, placeOf} from '../cargo/places';
import {ship} from '../data/ship';
import {lateOn} from '../data/due';
import {go} from '../data/router';
import {findGoods, getData, matches, newLoad, orderState, remove, save, today, uid, useData, type OrderState} from '../data/store';
import {close, confirm, Form, pop, toast} from '../ui/dialogs';
import {Badge, Btn, Check, dateLabel, dims, Empty, euro, Field, Heading, Icon, IconBtn, kg, n0, Num, plural, Search, Select, Stepper} from '../ui/kit';
import {Address} from './CargoTools';
import {useShifts} from './Horas';
import {Week} from './Semana';
import {askShip, openShipped} from './Transportadoras';
import {readCode} from './scan';
import {stopColor} from './shared';

const STATE: Record<OrderState,[string,string]> = {open:['Por planear','amber'],planned:['Numa carga','blue'],out:['A caminho','red'],done:['Entregue','green']};
export const newOrder = (more: Partial<Order> = {}): Order => ({id:uid(),number:'E' + String(Math.max(0,...getData().orders.map(o => /^E\d+$/.test(o.number) ? Number(o.number.slice(1)) : 0)) + 1).padStart(3,'0'),name:'',phone:'',address:'',date:today(),from:'',to:'',service:null,note:'',lines:[],loadId:'',source:'',...more});
export function OrderForm({order, isNew, onDone}: {order: Order; isNew: boolean; onDone?: (o: Order) => void}) {
  const goods = useData(d => d.goods), [o,setO] = useState(order), [q,setQ] = useState(''), put = (m: Partial<Order>) => setO(x => ({...x,...m})), map = new Map(goods.map(g => [g.id,g]));
  const add = (goodsId: string) => { setO(x => { const same = x.lines.find(l => l.goodsId === goodsId && !l.pick); return {...x,lines:same ? x.lines.map(l => l === same ? {...l,qty:l.qty + 1} : l) : [...x.lines,{id:uid(),goodsId,qty:1}]}; }); setQ(''); };
  const found = q.trim() ? goods.filter(g => matches(q,g.name,g.code)).slice(0,6) : [];
  return <Form label={isNew ? 'Guardar entrega' : 'Guardar'} extra={isNew ? undefined : <Btn look="text-btn" icon="Truck" onClick={() => askShip(order)}>Por transportadora</Btn>} onSubmit={() => { if (!o.name.trim()) return 'Indique o cliente ou o local.'; if (!o.lines.length) return 'Junte pelo menos um artigo.'; if (o.from && o.to && o.to < o.from) return 'A hora de fim é antes da de início.'; if (o.last && o.last < o.date) return 'O último dia não pode ser antes do dia da entrega.'; const next = {...o,last:o.last || undefined,name:o.name.trim(),phone:o.phone.trim(),number:o.number.trim() || order.number}; save('orders',next); close(); toast(isNew ? 'Entrega guardada.' : 'Alterações guardadas.'); onDone?.(next); }}>
    <div className="form-grid"><Field label="Cliente ou local" required autoFocus={isNew} value={o.name} maxLength={80} onChange={e => put({name:e.target.value})} data-testid="order-name"/><Field label="Telefone" type="tel" value={o.phone} maxLength={30} onChange={e => put({phone:e.target.value})}/></div>
    <Address value={o.address} onValue={address => put({address})}/>
    <div className="form-grid"><Field label="Dia" type="date" required value={o.date} onChange={e => put({date:e.target.value})}/><Field label="Serve até ao dia" type="date" value={o.last ?? ''} min={o.date} onChange={e => put({last:e.target.value})} hint="Se o cliente puder esperar."/><Field label="Receber a partir de" type="time" value={o.from} onChange={e => put({from:e.target.value})}/><Field label="Receber até" type="time" value={o.to} onChange={e => put({to:e.target.value})}/></div>
    <fieldset><legend>Mercadoria</legend>
      {o.lines.length > 0 && <ul className="line-list">{o.lines.map(l => { const g = map.get(l.goodsId); return <li key={l.id}><i style={{background:g?.color}}/><span><strong>{g?.name ?? 'Artigo eliminado'}</strong><small>{g && `${dims(g)}, ${kg(g.weight)}`}</small></span><Stepper label={g?.name ?? 'Artigo'} min={1} value={l.qty} onValue={qty => put({lines:o.lines.map(x => x === l ? {...x,qty} : x)})}/><IconBtn icon="Trash2" tone="danger" label={`Tirar ${g?.name ?? 'artigo'}`} onClick={() => put({lines:o.lines.filter(x => x !== l)})}/><Check label="É para recolher" checked={Boolean(l.pick)} onValue={pick => put({lines:o.lines.map(x => x === l ? {...x,pick:pick || undefined} : x)})}/></li>; })}</ul>}
      <div className="with-button"><Search value={q} onValue={setQ} label="Juntar artigo" placeholder="Juntar artigo, por nome ou código"/><Btn icon="ScanBarcode" onClick={() => readCode('Juntar à entrega',code => { const g = findGoods(code); if (!g) return {ok:false,title:'Não está no catálogo',detail:code}; add(g.id); return {ok:true,title:g.name,detail:'Mais uma unidade'}; })}>Ler</Btn></div>
      {q.trim() && <div className="results">{found.length ? found.map(g => <button type="button" className="result" key={g.id} onClick={() => add(g.id)}><Icon name="Plus"/><span><strong>{g.name}</strong><small>{dims(g)}</small></span></button>) : <p className="muted">Nenhum artigo com esse nome.</p>}</div>}</fieldset>
    <div className="form-grid"><Num label="Tempo no local" unit="min" max={480} blank value={o.service} onValue={service => put({service})} hint="Vazio: calcula-se pelos volumes."/><Field label="Número" value={o.number} maxLength={40} onChange={e => put({number:e.target.value})}/><Field label="Nota para o motorista" value={o.note} maxLength={300} onChange={e => put({note:e.target.value})}/></div>
  </Form>;
}
// Mapa simples: só posições e sentidos, sem ruas nem pedidos a serviços externos.
function RouteMap({trips, orders, depot}: {trips: DayTrip[]; orders: Map<string,Order>; depot: Spot | null}) {
  const at = (id: string) => readSpot(orders.get(id)?.address ?? ''), all = [...(depot ? [depot] : []),...trips.flatMap(t => t.stops.map(s => at(s.orderId)))].filter(x => x !== null);
  if (all.length < 2) return null;
  const k = Math.cos(all[0].lat * Math.PI / 180), xs = all.map(p => p.lon * k), ys = all.map(p => -p.lat), W = 600, H = 300, pad = 34, w = Math.max(...xs) - Math.min(...xs) || .01, h = Math.max(...ys) - Math.min(...ys) || .01, z = Math.min((W - pad * 2) / w,(H - pad * 2) / h);
  const xy = (p: Spot) => [W / 2 + (p.lon * k - (Math.max(...xs) + Math.min(...xs)) / 2) * z,H / 2 + (-p.lat - (Math.max(...ys) + Math.min(...ys)) / 2) * z] as const;
  return <svg className="route-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Percurso de ${plural(trips.length,'viagem','viagens')}`}>
    {trips.map((t,i) => { const line = [depot,...t.stops.map(s => at(s.orderId)),depot].filter(x => x !== null).map(p => xy(p).join()).join(' '); return <polyline key={i} points={line} fill="none" stroke={stopColor(i)} strokeWidth="3" strokeLinejoin="round" opacity=".85"/>; })}
    {depot && <g transform={`translate(${xy(depot).join()})`}><rect x="-11" y="-11" width="22" height="22" rx="6" fill="var(--ink)"/><path d="M-5 5V-1L0-5 5-1V5z" fill="var(--paper)"/></g>}
    {trips.flatMap((t,i) => t.stops.map((s,n) => { const p = at(s.orderId); if (!p) return null; const [x,y] = xy(p); return <g key={s.orderId} transform={`translate(${x} ${y})`}><title>{`${orders.get(s.orderId)!.name}, ${toTime(s.eta)}`}</title><circle r="12" fill={stopColor(i)} stroke="var(--paper)" strokeWidth="2"/><text textAnchor="middle" dy="5" className="map-n">{n + 1}</text></g>; }))}
  </svg>;
}
function Plan() {
  const {orders,vehicles,goods,loads,drivers,settings,places,expenses,carriers} = useData(d => d), shifts = useShifts(), s = settings[0], [date,setDate] = useState(today()), [skip,setSkip] = useState<string[]>([]), [off,setOff] = useState<Record<string,boolean>>({}), [trips,setTrips] = useState(2), [start,setStart] = useState(s.dayStart), [end,setEnd] = useState(s.dayEnd), [busy,setBusy] = useState(false), [plan,setPlan] = useState<{key: string; day: DayPlan} | null>(null), [who,setWho] = useState<Record<number,string>>({}), [net,setNet] = useState<RoadState | null>(null), cloud = useCloud();
  useEffect(() => { roadState().then(setNet); },[cloud.mode]);
  const map = useMemo(() => new Map(orders.map(o => [o.id,o])),[orders]), depot = s.lat !== null && s.lon !== null ? {lat:s.lat,lon:s.lon} : null, pace = useMemo(() => learn(loads),[loads]);
  const mine = orders.filter(o => o.date === date || o.date < date && date === today() && orderState(o,loads) === 'open').sort((a,b) => a.number.localeCompare(b.number)), open = mine.filter(o => orderState(o,loads) === 'open'), asked = open.filter(o => !skip.includes(o.id));
  const taken = (id: string) => loads.some(l => l.vehicleId === id && l.date === date && l.state !== 'done'), late = (id: string) => { const v = vehicles.find(x => x.id === id)!; return lateOn(v.papers,date,v.odo); };
  const isOn = (id: string) => off[id] === undefined ? !late(id).length && !taken(id) : !off[id], fleet = vehicles.filter(v => isOn(v.id));
  // Se alguma coisa mudar depois do cálculo, o plano deixa de valer.
  const key = JSON.stringify([asked,fleet.map(v => v.id),trips,start,end,date,places]), day = plan?.key === key ? plan.day : null, unit = (id: string) => vehicles.find(v => v.id === id)!;
  const able = drivers.filter(d => !lateOn(d.papers,date).length);
  const run = () => {
    if (!asked.length) return toast('Não há entregas para planear neste dia.');
    if (!fleet.length) return toast('Escolha pelo menos um veículo.');
    if (end <= start) return toast('A hora de fim tem de ser depois da de início.');
    setBusy(true); setWho({});
    const map_ = goodsMap(goods), spots = [depot,...asked.map(o => readSpot(o.address))];
    // Sem resposta do serviço de estradas, planeia-se na mesma com a estimativa.
    roadsFor(spots,fleet.map(v => ({v,hazmat:Boolean(adrOf({lines:asked.flatMap(o => o.lines)},map_)?.full)}))).catch(e => { toast(`Sem distâncias por estrada: ${(e as Error).message}`); return undefined; }).then(roads => ask({type:'day',input:{orders:asked,vehicles:fleet.map(v => measured(v,expenses)),goods,depot,start,end,pace,fuelPrice:s.fuelPrice,kmCost:s.kmCost,hour:s.hour,trips,places:withWaits(places,loads),roads}})).then(d => { setPlan({key,day:d}); const turn = new Map<string,string>(); setWho(Object.fromEntries(d.trips.map((t,i) => { if (!turn.has(t.vehicleId)) turn.set(t.vehicleId,able[turn.size]?.id ?? ''); return [i,turn.get(t.vehicleId)!]; }))); }).catch(e => toast((e as Error).message)).finally(() => setBusy(false));
  };
  // Horas de cada motorista com estas voltas somadas, e o que sairia mais barato por fora.
  const tired = (i: number) => { const id = who[i]; if (!id || !day) return []; const mine = day.trips.flatMap((t,k) => who[k] === id && k <= i ? [tripShift(date,t,unit(t.vehicleId))] : []); return wouldBreak([...shifts.get(id) ?? [],...mine.slice(0,-1)],mine.slice(-1)); }, swaps = day && carriers.length ? outsource(day,map,goodsMap(goods),depot,carriers) : [];
  // Espera habitual do local: fica à parte, para não se aprender duas vezes.
  const hold = (o: Order) => { const p = placeOf(places,o); return p ? p.wait ?? waitsAt(p,places,loads).wait ?? 0 : 0; };
  const make = () => {
    day!.trips.forEach((t,i) => {
      const list = t.stops.map(x => ({x,o:map.get(x.orderId)!,id:uid()})), driver = drivers.find(d => d.id === who[i]);
      const load = newLoad({name:`Volta das ${toTime(t.start)}`,vehicleId:t.vehicleId,date,driver:driver?.name ?? '',driverId:driver?.id,start:toTime(t.start),km:t.km,
        stops:list.map(({x,o,id}) => ({id,name:o.name,address:o.address,phone:o.phone,note:o.note,orderId:o.id,from:o.from,to:o.to,eta:toTime(x.eta),drive:x.drive,service:x.service,...(hold(o) ? {hold:hold(o)} : {})})),
        lines:list.flatMap(({o,id}) => o.lines.map(l => ({id:uid(),goodsId:l.goodsId,qty:l.qty,stopId:id,...(l.pick ? {pick:true} : {})})))});
      save('loads',load); list.forEach(({o}) => save('orders',{...o,loadId:load.id}));
    });
    toast(`${plural(day!.trips.length,'carga criada','cargas criadas')}.`); setPlan(null); go('cargas');
  };
  const edit = (o: Order) => pop(`Entrega ${o.number}`,<OrderForm order={o} isNew={false}/>,'record-dialog'), add = () => pop('Nova entrega',<OrderForm isNew order={newOrder({date})}/>,'record-dialog'), step = (n: number) => { const d = new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5); setDate(d.toISOString().slice(0,10)); };
  return <><div className="lookup day-bar"><div className="day-rail is-plain"><IconBtn icon="ChevronLeft" label="Dia anterior" onClick={() => step(-1)}/><strong>{date === today() ? 'Hoje, ' : ''}{dateLabel(date)}</strong><IconBtn icon="ChevronRight" label="Dia seguinte" onClick={() => step(1)}/><label className="day-pick"><Icon name="CalendarDays" size={18}/><span className="sr-only">Escolher o dia</span><input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)}/></label></div><Btn look="primary" icon="Plus" onClick={add} data-testid="new-order">Nova entrega</Btn></div>
    <div className="day-grid">
      <section className="page-section"><div className="section-heading"><h2>Entregas</h2><span className="muted">{open.length ? `${n0(asked.length)} de ${n0(open.length)} por planear` : 'Nada por planear'}</span></div>
        {mine.length ? <ul className="order-list">{mine.map(o => { const st = orderState(o,loads), n = o.lines.reduce((a,l) => a + l.qty,0), picks = o.lines.some(l => l.pick), rough = o.lines.some(l => goods.find(g => g.id === l.goodsId)?.rough); return <li key={o.id} data-state={st}>
          {st === 'open' ? <label className="tick"><input type="checkbox" checked={!skip.includes(o.id)} onChange={e => setSkip(x => e.target.checked ? x.filter(i => i !== o.id) : [...x,o.id])} aria-label={`Incluir ${o.name}`}/></label> : <Icon name={st === 'done' ? 'CircleCheck' : 'Truck'}/>}
          <button type="button" className="order-main" disabled={st !== 'open'} onClick={() => edit(o)}><strong>{o.name}</strong><small>{o.number} · {plural(n,'volume','volumes')}{(o.from || o.to) && ` · ${o.from && o.to ? `${o.from} às ${o.to}` : o.from ? `depois das ${o.from}` : `até às ${o.to}`}`}{o.source && ` · ${o.source === 'woobzy' ? 'WoobzY' : o.source}`}</small></button>
          <span className="order-tags">{st !== 'open' ? <Badge tone={STATE[st][1]}>{STATE[st][0]}</Badge> : <>{o.date < date && <Badge tone="red">Atrasada</Badge>}{o.last && o.last > o.date && <Badge>Serve até {dateLabel(o.last)}</Badge>}{!readSpot(o.address) && <Badge tone="amber">Sem coordenadas</Badge>}{rough && <Badge tone="amber">Medidas por confirmar</Badge>}{picks && <Badge>Com recolha</Badge>}</>}</span>
          {o.ship ? <IconBtn icon="ArrowRight" label="Abrir o envio" onClick={() => openShipped(o,carriers.find(c => c.id === o.ship!.carrierId)?.name ?? 'transportadora')}/> : st === 'open' ? <IconBtn icon="Trash2" tone="danger" label={`Eliminar entrega ${o.number}`} onClick={() => confirm({title:`Eliminar a entrega ${o.number}?`,text:`${o.name} deixa de estar por entregar.`,label:'Eliminar entrega',tone:'danger',run:() => remove('orders',o.id)})}/> : <IconBtn icon="ArrowRight" label="Abrir a carga" onClick={() => go('carga-' + o.loadId)}/>}</li>; })}</ul> : <Empty icon="Package" title="Sem entregas neste dia" text="Junte entregas aqui, ou receba-as do WoobzY e de outros programas."><Btn look="primary" icon="Plus" onClick={add}>Nova entrega</Btn></Empty>}</section>
      <aside className="page-section day-set"><h2>Com que meios</h2>
        <ul className="fleet-list">{vehicles.map(v => { const old = late(v.id); return <li key={v.id}><Check label={v.name + (v.plate ? ` (${v.plate})` : '')} hint={old.length ? `Fora de prazo: ${old.join(', ')}` : taken(v.id) ? 'Já tem carga neste dia' : kg(v.payload)} checked={isOn(v.id)} onValue={on => setOff(x => ({...x,[v.id]:!on}))}/></li>; })}</ul>
        <div className="form-grid"><Field label="Saída a partir de" type="time" value={start} onChange={e => setStart(e.target.value)}/><Field label="Regresso até" type="time" value={end} onChange={e => setEnd(e.target.value)}/></div>
        <Select label="Viagens por veículo" value={String(trips)} onChange={e => setTrips(Number(e.target.value))} options={[['1','Uma'],['2','Até duas'],['3','Até três']]}/>
        {!depot && <p className="state-caption" data-tone="amber">Falta a base em <a href="#definicoes">Definições</a>. Sem ela, as distâncias são só uma estimativa.</p>}
        <Btn look="primary" icon="Sparkles" disabled={busy || !asked.length} onClick={run} data-testid="plan-day">{busy ? 'A planear…' : `Planear ${plural(asked.length,'entrega','entregas')}`}</Btn>
        <p className="field-help">Tempos sem trânsito{pace.road !== 1 || pace.stop !== 1 ? `, corrigidos pelo que já aconteceu nas suas viagens (estrada × ${String(pace.road).replace('.',',')}, paragem × ${String(pace.stop).replace('.',',')})` : `. Afinam-se sozinhos depois de ${ENOUGH} paragens registadas pelo motorista`}. Nos pesados conta-se a pausa de 45 min a cada 4 h 30.</p></aside>
    </div>
    {busy && <p className="waiting" role="status"><span className="spinner"/>A experimentar veículos, ordens e horas…</p>}
    {day && <section className="day-result" data-testid="day-result"><div className="section-heading"><h2>{day.trips.length ? `${plural(day.trips.length,'volta','voltas')}, ${n0(day.km)} km, cerca de ${euro(day.cost)}` : 'Nenhuma volta possível'}</h2>{day.trips.length > 0 && <Btn look="primary" icon="Check" onClick={make} data-testid="make-loads">Criar {plural(day.trips.length,'carga','cargas')}</Btn>}</div>
      {day.out.length > 0 && <ul className="notice-list">{day.out.map(o => <li key={o.orderId} data-tone="red"><Icon name="TriangleAlert"/><span><strong>{map.get(o.orderId)?.name} fica de fora</strong><small>{o.reason}.</small></span>{carriers.length > 0 && <Btn onClick={() => askShip(map.get(o.orderId)!)}>Por transportadora</Btn>}</li>)}</ul>}
      {day.guessed.length > 0 && <ul className="notice-list"><li data-tone="amber"><Icon name="TriangleAlert"/><span><strong>{plural(day.guessed.length,'entrega sem coordenadas','entregas sem coordenadas')}</strong><small>Contaram-se 12 km para cada uma. As horas são menos certas.</small></span></li></ul>}
      {day.trips.length > 0 && <p className="state-caption" data-tone={day.road === 'none' ? undefined : 'green'}>{day.road === 'none' ? 'Distâncias estimadas a partir da linha reta: não contam com pontes baixas nem limites de peso.' : `${day.road === 'all' ? 'Distâncias e tempos por estrada.' : 'Parte das distâncias é por estrada, o resto é estimado.'} ${net?.limits ? 'Contam com a altura e o peso de cada veículo.' : 'O serviço usado não garante pontes baixas nem limites de peso.'}`}</p>}
      {day.trips.length > 0 && <div className="page-section map-card"><RouteMap trips={day.trips} orders={map} depot={depot}/></div>}
      <div className="trip-grid">{day.trips.map((t,i) => <article key={i} className="page-section trip"><header><i style={{background:stopColor(i)}}/><span><strong>{unit(t.vehicleId).name}</strong><small>{toTime(t.start)} às {toTime(t.back)} · {n0(t.km)} km · {euro(t.cost)}</small></span></header>
        <Select label="Motorista" value={who[i] ?? ''} onChange={e => setWho(x => ({...x,[i]:e.target.value}))} options={[['','Por escolher'],...able.map(d => [d.id,d.name] as const)]}/>
        {tired(i).map((a,k) => <p key={k} className="state-caption" data-tone="red">{a.text}.</p>)}
        <ol className="eta-list">{t.stops.map((x,n) => { const o = map.get(x.orderId)!; return <li key={x.orderId}><time>{toTime(x.eta)}</time><b style={{background:stopColor(i)}}>{n + 1}</b><span><strong>{o.name}</strong><small>{plural(o.lines.reduce((a,l) => a + l.qty,0),'volume','volumes')}, {n0(x.leave - x.eta)} min no local{x.wait > 5 && `, espera ${n0(x.wait)} min`}</small></span></li>; })}</ol>
        <p className="muted">{n0(t.volumePct)}% do espaço, {kg(t.weight)}{t.pause > 0 && `, com ${n0(t.pause)} min de pausa obrigatória`}{t.adr ? `. ADR: ${n0(t.adr)} pontos` : ''}</p>{swaps.filter(x => x.trip === i).map(x => <div key="swap" className="swap-line" data-good={x.saves > 1 || undefined}><span>{x.saves > 1 ? <><b>Por transportadora: {euro(x.price)}</b>, menos {euro(x.saves)}</> : <>Por transportadora ficava em {euro(x.price)}</>}</span>{x.saves > 1 && <Btn onClick={() => confirm({title:'Entregar esta volta a transportadoras?',text:`${plural(x.orders.length,'entrega segue','entregas seguem')} por fora, por ${euro(x.price)} pela tabela: ${[...new Set(x.orders.map(q => carriers.find(c => c.id === q.carrierId)!.name))].join(', ')}. A mercadoria sai já do armazém.`,label:'Entregar',run:() => { x.orders.forEach(q => ship(map.get(q.orderId)!,q.carrierId,q.price,'')); toast('Envios registados. Planeie de novo o resto do dia.'); }})}>Entregar</Btn>}</div>)}</article>)}</div></section>}</>;
}
const TABS = [['plano','Planear'],['semana','Semana'],['fixas','Voltas fixas'],['locais','Locais de entrega']] as const, NOTES = {plano:'Junte as entregas e receba as voltas prontas: veículo, ordem e horas.',semana:'Veja que entregas compensa mudar de dia, e combine com o cliente.',fixas:'O que se repete todas as semanas cria-se sozinho.',locais:'O que cada sítio exige, para o plano e o motorista contarem com isso.'};
export function Dia({tab}: {tab: string}) {
  const now = TABS.find(t => t[0] === tab)?.[0] ?? 'plano';
  return <main id="main" data-page="dia"><Heading title="Planear o dia" scene="entregas" note={NOTES[now]} rail={<div className="flow-tabs" role="group" aria-label="Partes do planeamento">{TABS.map(([k,t]) => <button type="button" key={k} aria-pressed={now === k} onClick={() => go(k === 'plano' ? 'dia' : 'dia-' + k)}>{t}</button>)}</div>}/>
    {now === 'plano' ? <Plan/> : now === 'semana' ? <Week/> : now === 'fixas' ? <Routines/> : <Places/>}</main>;
}
