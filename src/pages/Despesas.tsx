// Combustível e despesas de estrada, por veículo e por viagem.
import {useState} from 'react';
import {burnOf, SPENT, spentName} from '../cargo/spend';
import type {Expense, Load, Spent} from '../cargo/types';
import {sendPhoto} from '../data/cloud';
import {getData, person, remove, save, shrinkPhoto, today, uid, useData} from '../data/store';
import {close, confirm, Form, pop, toast} from '../ui/dialogs';
import {Badge, Btn, Check, dateLabel, Empty, euro, Field, Icon, IconBtn, n0, n1, Num, plural, Segments, Select} from '../ui/kit';

const ICONS: Record<Spent,string> = {fuel:'Fuel',toll:'Receipt',park:'SquareParking',meal:'Utensils',repair:'Wrench',other:'Receipt'};
export function ExpenseForm({load, kind:first = 'fuel'}: {load?: Load; kind?: Spent}) {
  const {vehicles,loads} = useData(d => d), [kind,setKind] = useState<Spent>(first), [vehicleId,setVehicle] = useState(load?.vehicleId ?? vehicles[0]?.id ?? ''), [loadId,setLoad] = useState(load?.id ?? ''), [date,setDate] = useState(today()), [amount,setAmount] = useState<number | null>(null), [litres,setLitres] = useState<number | null>(null), [odo,setOdo] = useState<number | null>(null), [full,setFull] = useState(true), [note,setNote] = useState(''), [shot,setShot] = useState('');
  const v = vehicles.find(x => x.id === vehicleId), runs = loads.filter(l => l.vehicleId === vehicleId && (l.state === 'out' || l.state === 'done')).sort((a,b) => b.date.localeCompare(a.date)).slice(0,12);
  return <Form label="Guardar despesa" onSubmit={async () => {
    if (!v) return 'Escolha o veículo.'; if (!(amount && amount > 0)) return 'Indique o valor pago.';
    if (kind === 'fuel' && !(litres && litres > 0)) return 'Indique os litros.';
    if (kind === 'fuel' && full && !odo) return 'Com o depósito cheio, indique os quilómetros: é assim que se mede o consumo.';
    if (kind === 'fuel' && (amount / litres! < .5 || amount / litres! > 4)) return `Dá ${n1(amount / litres!)} € por litro. Confirme o valor e os litros.`;
    let photoId: string | undefined; if (shot) { photoId = uid() + uid(); await sendPhoto(loadId || v.id,photoId,shot); }
    save('expenses',{id:uid(),date,kind,vehicleId,loadId,amount,litres:kind === 'fuel' ? litres : null,odo,full:kind === 'fuel' && full,note:note.trim(),by:load?.driver || person(),...(photoId ? {photoId} : {})});
    if (odo && odo > (v.odo ?? 0)) save('vehicles',{...getData().vehicles.find(x => x.id === v.id)!,odo});
    close(); toast('Despesa guardada.');
  }}><Select label="O que foi" value={kind} onChange={e => setKind(e.target.value as Spent)} options={SPENT}/>
    {!load && <div className="form-grid"><Select label="Veículo" value={vehicleId} onChange={e => { setVehicle(e.target.value); setLoad(''); }} options={vehicles.map(x => [x.id,x.name] as const)}/><Select label="Viagem" value={loadId} onChange={e => setLoad(e.target.value)} options={[['','Nenhuma em especial'],...runs.map(l => [l.id,`${l.number}, ${dateLabel(l.date)}`] as const)]}/></div>}
    <div className="form-grid"><Field label="Dia" type="date" value={date} max={today()} onChange={e => setDate(e.target.value)}/><Num label="Valor pago" unit="€" max={99999} blank value={amount} onValue={setAmount} data-testid="expense-amount"/></div>
    {kind === 'fuel' && <><div className="form-grid"><Num label="Litros" unit="L" max={2000} blank value={litres} onValue={setLitres}/><Num label="Conta-quilómetros" unit="km" max={3000000} blank value={odo} onValue={setOdo} hint={v?.odo ? `Último: ${n0(v.odo)} km.` : undefined}/></div><Check label="Ficou com o depósito cheio" hint="O consumo mede-se entre dois depósitos cheios." checked={full} onValue={setFull}/></>}
    <Field label="Nota" value={note} maxLength={160} onChange={e => setNote(e.target.value)}/>
    {shot && <div className="photo-grid"><figure><img src={shot} alt="Talão"/></figure></div>}<label className="btn secondary photo-btn"><Icon name="Camera"/>{shot ? 'Outra fotografia' : 'Fotografar o talão'}<input className="sr-only" type="file" accept="image/*" capture="environment" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) try { setShot(await shrinkPhoto(f)); } catch { toast('Não foi possível ler a fotografia.'); } }}/></label></Form>;
}
export const addExpense = (load?: Load, kind?: Spent) => pop('Nova despesa',<ExpenseForm load={load} kind={kind}/>,'record-dialog');
export function Expenses() {
  const {expenses,vehicles,loads} = useData(d => d), [vehicle,setVehicle] = useState(''), [span,setSpan] = useState<'mes' | 'ano'>('mes'), since = today().slice(0,span === 'mes' ? 7 : 4), mine = expenses.filter(e => (!vehicle || e.vehicleId === vehicle) && e.date.startsWith(since)).sort((a,b) => b.date.localeCompare(a.date)), sum = (l: Expense[]) => l.reduce((s,e) => s + e.amount,0);
  const name = (id: string) => vehicles.find(v => v.id === id)?.name ?? 'Veículo eliminado', burns = vehicles.map(v => ({v,b:burnOf(v.id,expenses)})).filter(x => x.b.l100 !== null);
  return <><div className="lookup"><Select label="Veículo" value={vehicle} onChange={e => setVehicle(e.target.value)} options={[['','Todos'],...vehicles.map(v => [v.id,v.name] as const)]}/><Segments label="Período" value={span} onValue={setSpan} items={[['mes','Este mês'],['ano','Este ano']]}/><Btn look="primary" icon="Plus" onClick={() => addExpense()} data-testid="new-expense">Nova despesa</Btn></div>
    {mine.length > 0 && <dl className="report-tiles"><div><dt>Total</dt><dd>{euro(sum(mine))}</dd><p>{plural(mine.length,'registo','registos')}</p></div>{(['fuel','toll'] as Spent[]).map(k => <div key={k}><dt>{spentName(k)}</dt><dd>{euro(sum(mine.filter(e => e.kind === k)))}</dd><p>{k === 'fuel' ? `${n0(mine.reduce((s,e) => s + (e.litres ?? 0),0))} litros` : plural(mine.filter(e => e.kind === k).length,'passagem','passagens')}</p></div>)}<div><dt>Outras</dt><dd>{euro(sum(mine.filter(e => e.kind !== 'fuel' && e.kind !== 'toll')))}</dd><p>Oficina, refeições e resto</p></div></dl>}
    {burns.length > 0 && <section className="page-section"><h2>Consumo medido</h2><p className="muted">Entre depósitos cheios. Os planos e os custos passam a usar este valor.</p><ul className="left-list">{burns.map(({v,b}) => { const off = Math.round((b.l100! / v.fuel - 1) * 100); return <li key={v.id}><span><strong>{v.name}</strong><small>Na ficha: {n1(v.fuel)} L aos 100 km. Medido em {n0(b.km)} km.</small></span>{Math.abs(off) >= 10 && v.fuel > 0 && <Badge tone={off > 0 ? 'red' : 'green'}>{off > 0 ? '+' : '−'}{n0(Math.abs(off))}%</Badge>}<b>{n1(b.l100!)}</b></li>; })}</ul></section>}
    {mine.length ? <section className="page-section"><ul className="move-list is-debt is-spent">{mine.map(e => { const l = loads.find(x => x.id === e.loadId); return <li key={e.id}><span><strong><Icon name={ICONS[e.kind]} size={17}/>{spentName(e.kind)}</strong><small>{dateLabel(e.date)} · {name(e.vehicleId)}{l && ` · ${l.name || l.number}`}{e.litres ? ` · ${n1(e.litres)} L` : ''}{e.note && ` · ${e.note}`}</small></span><b>{euro(e.amount)}</b><IconBtn icon="Trash2" tone="danger" label={`Eliminar despesa de ${euro(e.amount)}`} onClick={() => confirm({title:'Eliminar esta despesa?',text:`${spentName(e.kind)}, ${euro(e.amount)}, ${dateLabel(e.date)}.`,label:'Eliminar despesa',tone:'danger',run:() => remove('expenses',e.id)})}/></li>; })}</ul></section> : <Empty icon="Receipt" title="Sem despesas neste período" text="Registe abastecimentos e portagens aqui, ou no modo motorista."><Btn look="primary" icon="Plus" onClick={() => addExpense()}>Nova despesa</Btn></Empty>}</>;
}
