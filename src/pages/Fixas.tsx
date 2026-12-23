// Voltas que se repetem: criam-se sozinhas com uma semana de avanço.
import {useEffect, useState} from 'react';
import {AHEAD, DAY_NAMES, dueDays, routineLoadId} from '../cargo/routines';
import type {Load, Routine} from '../cargo/types';
import {useCloud} from '../data/cloud';
import {useRole} from '../data/role';
import {getData, newLoad, remove, save, today, uid, useData} from '../data/store';
import {close, confirm, Form, pop, toast} from '../ui/dialogs';
import {Badge, Btn, Check, dateLabel, Empty, Field, Icon, IconBtn, plural, Select, Stepper} from '../ui/kit';
import {Address} from './CargoTools';

export function runRoutines() {
  let made = 0; const day = today();
  for (const r of getData().routines) {
    const days = dueDays(r,day); if (!days.length) continue;
    const v = getData().vehicles.find(x => x.id === r.vehicleId), driver = getData().drivers.find(x => x.id === r.driverId); if (!v) continue;
    for (const date of days) { const id = routineLoadId(r,date); if (getData().loads.some(l => l.id === id)) continue; save('loads',newLoad({id,name:r.name,date,vehicleId:v.id,driver:driver?.name ?? '',driverId:driver?.id,start:r.start,stops:r.stops.map(s => ({...s})),lines:r.lines.map(l => ({...l})),routineId:r.id})); made++; }
    save('routines',{...r,last:days.at(-1)!});
  }
  return made;
}
// Corre em qualquer aparelho do escritório. O número da carga é o mesmo em todos, por isso não há repetidas.
export function useRoutines() {
  const cloud = useCloud(), {office} = useRole(), routines = useData(d => d.routines), ready = office && (cloud.mode === 'device' || cloud.mode === 'guest' || cloud.mode === 'in' && cloud.ready && !cloud.offline);
  useEffect(() => { if (!ready) return; const run = () => { const n = runRoutines(); if (n) toast(`${plural(n,'carga criada','cargas criadas')} pelas voltas fixas.`); }; run(); const t = setInterval(run,30 * 60_000); return () => clearInterval(t); },[ready,routines]);
}
const blank = (): Routine => ({id:uid(),name:'',days:[1],every:1,since:today(),until:'',holidays:true,on:true,last:'',vehicleId:getData().vehicles[0]?.id ?? '',driverId:'',start:'08:30',stops:[{id:uid(),name:'',address:''}],lines:[]});
export const fromLoad = (l: Load): Routine => ({...blank(),name:l.name,vehicleId:l.vehicleId,driverId:l.driverId ?? '',start:l.start ?? '08:30',stops:l.stops.map(({id,name,address,phone,note,from,to}) => ({id,name,address,phone,note,from,to})),lines:l.lines.map(x => ({...x}))});
export function RoutineForm({routine, isNew}: {routine: Routine; isNew: boolean}) {
  const {goods,vehicles,drivers} = useData(d => d), [r,setR] = useState(routine), put = (m: Partial<Routine>) => setR(x => ({...x,...m})), stop = (id: string, m: Partial<Routine['stops'][number]>) => put({stops:r.stops.map(s => s.id === id ? {...s,...m} : s)}), usable = goods.filter(g => !g.build), names = new Map(goods.map(g => [g.id,g.name]));
  return <Form label={isNew ? 'Criar volta fixa' : 'Guardar'} onSubmit={() => {
    if (!r.name.trim()) return 'Dê um nome à volta.'; if (!r.days.length) return 'Escolha pelo menos um dia.'; if (!r.vehicleId) return 'Escolha o veículo.'; if (!r.stops.length || r.stops.some(s => !s.name.trim())) return 'Indique o nome de cada paragem.'; if (r.until && r.until < r.since) return 'A data de fim é antes da de início.';
    save('routines',{...r,name:r.name.trim(),stops:r.stops.map(s => ({...s,name:s.name.trim()}))}); close(); toast(isNew ? 'Volta fixa criada.' : 'Guardado. As cargas já criadas não mudam.');
  }}><Field label="Nome" required autoFocus={isNew} value={r.name} maxLength={80} placeholder="Por exemplo, Volta do Oeste" onChange={e => put({name:e.target.value})} data-testid="routine-name"/>
    <fieldset><legend>Quando</legend><div className="day-chips" role="group" aria-label="Dias da semana">{DAY_NAMES.map((n,i) => <button type="button" key={n} aria-pressed={r.days.includes(i + 1)} onClick={() => put({days:r.days.includes(i + 1) ? r.days.filter(d => d !== i + 1) : [...r.days,i + 1].sort()})}>{n}</button>)}</div>
      <div className="form-grid"><Select label="Repete" value={String(r.every)} onChange={e => put({every:Number(e.target.value) as 1 | 2})} options={[['1','Todas as semanas'],['2','Semana sim, semana não']]}/><Field label="Hora de saída" type="time" value={r.start} onChange={e => put({start:e.target.value})}/><Field label="Desde" type="date" required value={r.since} onChange={e => put({since:e.target.value})}/><Field label="Até" type="date" value={r.until} onChange={e => put({until:e.target.value})} hint="Vazio: sem fim."/></div><Check label="Saltar feriados nacionais" hint="Os municipais e o Carnaval ficam por sua conta." checked={r.holidays} onValue={holidays => put({holidays})}/></fieldset>
    <div className="form-grid"><Select label="Veículo" value={r.vehicleId} onChange={e => put({vehicleId:e.target.value})} options={vehicles.map(v => [v.id,v.name] as const)}/><Select label="Motorista" value={r.driverId} onChange={e => put({driverId:e.target.value})} options={[['','Por escolher'],...drivers.map(d => [d.id,d.name] as const)]}/></div>
    {r.stops.map((s,i) => <fieldset key={s.id}><legend>{i + 1}. {s.name || 'Paragem'}</legend><div className="form-grid"><Field label="Cliente ou local" required value={s.name} maxLength={80} onChange={e => stop(s.id,{name:e.target.value})}/><Field label="Telefone" type="tel" value={s.phone ?? ''} maxLength={30} onChange={e => stop(s.id,{phone:e.target.value})}/></div><Address value={s.address} onValue={address => stop(s.id,{address})}/><div className="form-grid"><Field label="Receber a partir de" type="time" value={s.from ?? ''} onChange={e => stop(s.id,{from:e.target.value})}/><Field label="Receber até" type="time" value={s.to ?? ''} onChange={e => stop(s.id,{to:e.target.value})}/></div>
      <ul className="line-list">{r.lines.filter(l => l.stopId === s.id).map(l => <li key={l.id}><span><strong>{names.get(l.goodsId) ?? 'Artigo eliminado'}</strong></span><Stepper label={names.get(l.goodsId) ?? 'Artigo'} min={1} value={l.qty} onValue={qty => put({lines:r.lines.map(x => x.id === l.id ? {...x,qty} : x)})}/><IconBtn icon="Trash2" tone="danger" label="Tirar artigo" onClick={() => put({lines:r.lines.filter(x => x.id !== l.id)})}/></li>)}</ul>
      <Select label="Juntar artigo habitual" value="" onChange={e => e.target.value && put({lines:[...r.lines,{id:uid(),goodsId:e.target.value,qty:1,stopId:s.id}]})} options={[['','Escolher…'],...usable.map(g => [g.id,g.name] as const)]}/>{r.stops.length > 1 && <Btn icon="Trash2" onClick={() => put({stops:r.stops.filter(x => x.id !== s.id),lines:r.lines.filter(l => l.stopId !== s.id)})}>Tirar esta paragem</Btn>}</fieldset>)}
    <Btn icon="Plus" onClick={() => put({stops:[...r.stops,{id:uid(),name:'',address:''}]})}>Juntar paragem</Btn></Form>;
}
export function Routines() {
  const {routines,vehicles,loads} = useData(d => d), day = today(), add = () => pop('Nova volta fixa',<RoutineForm isNew routine={blank()}/>,'record-dialog');
  return <><div className="lookup"><p className="state-caption">As cargas aparecem {AHEAD} dias antes, prontas a ajustar.</p>{routines.length > 0 && <Btn look="primary" icon="Plus" onClick={add} data-testid="new-routine">Nova volta fixa</Btn>}</div>
    {routines.length ? <ul className="run-list">{[...routines].sort((a,b) => a.name.localeCompare(b.name,'pt')).map(r => { const next = loads.filter(l => l.routineId === r.id && l.date >= day && l.state !== 'done').sort((a,b) => a.date.localeCompare(b.date))[0], over = r.until !== '' && r.until < day; return <li key={r.id}><button type="button" onClick={() => pop(r.name,<RoutineForm isNew={false} routine={r}/>,'record-dialog')}><Icon name="CalendarClock" size={24}/><span><strong>{r.name}</strong><small>{r.days.map(d => DAY_NAMES[d - 1]).join(', ')}{r.every === 2 && ', semana sim, semana não'}{r.start && `, às ${r.start}`}</small><small>{vehicles.find(v => v.id === r.vehicleId)?.name ?? 'Sem veículo'}, {plural(r.stops.length,'paragem','paragens')}{next && `. Próxima: ${dateLabel(next.date)}`}</small></span><Badge tone={over || !r.on ? 'neutral' : 'green'}>{over ? 'Terminada' : r.on ? 'Ativa' : 'Parada'}</Badge></button><IconBtn icon={r.on ? 'Pause' : 'Play'} label={r.on ? `Parar ${r.name}` : `Retomar ${r.name}`} onClick={() => save('routines',{...r,on:!r.on})}/><IconBtn icon="Trash2" tone="danger" label={`Eliminar ${r.name}`} onClick={() => confirm({title:`Eliminar «${r.name}»?`,text:'Deixa de criar cargas. As que já existem ficam.',label:'Eliminar volta fixa',tone:'danger',run:() => remove('routines',r.id)})}/></li>; })}</ul>
      : <Empty icon="CalendarClock" title="Ainda sem voltas fixas" text="Para as entregas de todas as semanas: mesmo dia, mesmos clientes, mesma mercadoria."><Btn look="primary" icon="Plus" onClick={add}>Nova volta fixa</Btn></Empty>}</>;
}
