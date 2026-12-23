// Prazos e motoristas: inspeção, seguro, revisões, cartas.
import {useState} from 'react';
import type {Driver, Paper, Vehicle} from '../cargo/types';
import {allDue, DRIVER_PAPERS, dueText, VEHICLE_PAPERS} from '../data/due';
import {remove, save, today, uid, useData} from '../data/store';
import {close, confirm, Form, pop, toast} from '../ui/dialogs';
import {Badge, Btn, Empty, Field, Icon, IconBtn, n0, Num, plural} from '../ui/kit';

const TONE = {late:['Fora de prazo','red'],soon:['A acabar','amber'],ok:['Em dia','green']} as const;
function Papers({list, onValue, names, withKm}: {list: Paper[]; onValue: (p: Paper[]) => void; names: string[]; withKm: boolean}) {
  const set = (id: string, m: Partial<Paper>) => onValue(list.map(p => p.id === id ? {...p,...m} : p)), rest = names.filter(n => !list.some(p => p.name === n));
  return <fieldset><legend>Prazos</legend>{list.map(p => <div className="paper-row" key={p.id}><Field label="Documento ou revisão" value={p.name} maxLength={60} onChange={e => set(p.id,{name:e.target.value})}/><Field label="Até" type="date" value={p.until} onChange={e => set(p.id,{until:e.target.value})}/>{withKm && <Num label="Ou aos" unit="km" max={3000000} blank value={p.km} onValue={km => set(p.id,{km})}/>}<IconBtn icon="Trash2" tone="danger" label={`Tirar ${p.name}`} onClick={() => onValue(list.filter(x => x.id !== p.id))}/></div>)}
    <div className="chip-row">{rest.map(n => <button type="button" key={n} onClick={() => onValue([...list,{id:uid(),name:n,until:'',km:null}])}><Icon name="Plus" size={15}/>{n}</button>)}<button type="button" onClick={() => onValue([...list,{id:uid(),name:'',until:'',km:null}])}><Icon name="Plus" size={15}/>Outro</button></div></fieldset>;
}
const wrong = (list: Paper[]) => list.some(p => !p.name.trim()) ? 'Dê um nome a cada documento.' : list.some(p => !p.until && !p.km) ? 'Indique a data ou os quilómetros de cada um.' : '';
export function VehiclePapers({vehicle}: {vehicle: Vehicle}) {
  const [papers,setPapers] = useState(vehicle.papers ?? []), [odo,setOdo] = useState<number | null>(vehicle.odo ?? null);
  return <Form label="Guardar" onSubmit={() => { const w = wrong(papers); if (w) return w; save('vehicles',{...vehicle,papers,odo:odo ?? undefined}); close(); toast('Prazos guardados.'); }}><Num label="Conta-quilómetros atual" unit="km" max={3000000} blank value={odo} onValue={setOdo} hint="O motorista acerta-o no fim de cada volta."/><Papers list={papers} onValue={setPapers} names={VEHICLE_PAPERS} withKm/></Form>;
}
export function DriverForm({driver, isNew}: {driver: Driver; isNew: boolean}) {
  const [d,setD] = useState(driver);
  return <Form label="Guardar" onSubmit={() => { if (!d.name.trim()) return 'Escreva o nome.'; const w = wrong(d.papers); if (w) return w; save('drivers',{...d,name:d.name.trim(),phone:d.phone.trim()}); close(); toast(isNew ? 'Motorista guardado.' : 'Alterações guardadas.'); }}><div className="form-grid"><Field label="Nome" required autoFocus={isNew} value={d.name} maxLength={60} onChange={e => setD({...d,name:e.target.value})} data-testid="driver-name"/><Field label="Telefone" type="tel" value={d.phone} maxLength={30} onChange={e => setD({...d,phone:e.target.value})}/></div><Papers list={d.papers} onValue={papers => setD({...d,papers})} names={DRIVER_PAPERS} withKm={false}/></Form>;
}
export const addDriver = () => pop('Novo motorista',<DriverForm isNew driver={{id:uid(),name:'',phone:'',papers:[]}}/>,'record-dialog');
export function Drivers() {
  const {drivers,loads} = useData(d => d), due = allDue([],drivers,today());
  return drivers.length ? <ul className="run-list">{drivers.map(d => { const mine = due.filter(x => x.ownerId === d.id), worst = mine.find(x => x.state === 'late') ?? mine.find(x => x.state === 'soon'), n = loads.filter(l => l.driverId === d.id && l.state === 'done').length; return <li key={d.id}><button type="button" onClick={() => pop(d.name,<DriverForm isNew={false} driver={d}/>,'record-dialog')}><Icon name="User" size={24}/><span><strong>{d.name}</strong><small>{[d.phone,n ? plural(n,'volta feita','voltas feitas') : ''].filter(Boolean).join(' · ') || 'Sem voltas ainda'}</small>{worst && <small>{worst.paper.name}: {dueText(worst).toLowerCase()}</small>}</span><Badge tone={worst ? TONE[worst.state][1] : mine.length ? 'green' : 'neutral'}>{worst ? TONE[worst.state][0] : mine.length ? 'Em dia' : 'Sem prazos'}</Badge></button><IconBtn icon="Trash2" tone="danger" label={`Eliminar ${d.name}`} onClick={() => confirm({title:`Eliminar ${d.name}?`,text:'As voltas já feitas mantêm o nome.',label:'Eliminar motorista',tone:'danger',run:() => remove('drivers',d.id)})}/></li>; })}</ul>
    : <Empty icon="User" title="Ainda não há motoristas" text="Junte-os para os escolher nas voltas e saber quando acabam as cartas."><Btn look="primary" icon="Plus" onClick={addDriver}>Novo motorista</Btn></Empty>;
}
export function Deadlines() {
  const {vehicles,drivers} = useData(d => d), all = allDue(vehicles,drivers,today()), without = vehicles.filter(v => !v.papers?.length);
  const open = (id: string, kind: string) => { const v = vehicles.find(x => x.id === id), d = drivers.find(x => x.id === id); if (kind === 'vehicle' && v) pop(`Prazos de ${v.name}`,<VehiclePapers vehicle={v}/>,'record-dialog'); else if (d) pop(d.name,<DriverForm isNew={false} driver={d}/>,'record-dialog'); };
  return <>{all.length ? <section className="page-section"><ul className="due-list">{all.map(d => <li key={d.ownerId + d.paper.id}><button type="button" onClick={() => open(d.ownerId,d.kind)}><Icon name={d.kind === 'vehicle' ? 'Truck' : 'User'}/><span><strong>{d.paper.name}</strong><small>{d.owner}</small></span><span><strong>{dueText(d)}</strong><small>{[d.paper.until && new Date(d.paper.until + 'T12:00:00').toLocaleDateString('pt-PT'),d.paper.km !== null && `${n0(d.paper.km)} km`].filter(Boolean).join(' ou ')}</small></span><Badge tone={TONE[d.state][1]}>{TONE[d.state][0]}</Badge></button></li>)}</ul></section> : <Empty icon="CalendarDays" title="Sem prazos registados" text="Junte a inspeção, o seguro e as revisões de cada veículo. Avisamos 30 dias antes."/>}
    {without.length > 0 && <section className="page-section"><h2>Veículos sem prazos</h2><div className="chip-row">{without.map(v => <button type="button" key={v.id} onClick={() => open(v.id,'vehicle')}><Icon name="Plus" size={15}/>{v.name}</button>)}</div></section>}</>;
}
