import {useState} from 'react';
import {axleNames} from '../cargo/plan';
import type {Axle, Temp, Vehicle} from '../cargo/types';
import {vehicleSeed} from '../data/seed';
import {remove, save, today, uid, useData} from '../data/store';
import {close, confirm, Form, pop, toast} from '../ui/dialogs';
import {Badge, Btn, Check, Empty, Field, Heading, IconBtn, kg, m3, n0, n1, Num, Select} from '../ui/kit';
import {IsoView} from '../view/IsoView';
import {Stage} from '../view/Stage';
import {allDue} from '../data/due';
import {go} from '../data/router';
import {Zones, zonesWrong} from './LoadTools';
import {addDriver, Deadlines, Drivers, VehiclePapers} from './Prazos';
import {BODIES, TEMPS} from './names';

type N<T> = {[K in keyof T]: T[K] extends number ? number | null : T[K]};
const fill = <T extends object>(x: N<T>) => Object.fromEntries(Object.entries(x).map(([k,v]) => [k,v === null ? 0 : v])) as T;
function VehicleForm({vehicle, isNew}: {vehicle: Vehicle; isNew: boolean}) {
  const [v,setV] = useState<N<Vehicle>>(vehicle), [arches,setArches] = useState<N<NonNullable<Vehicle['arches']>> | null>(vehicle.arches), [front,setFront] = useState<N<Axle>>(vehicle.front), [rear,setRear] = useState<N<Axle>>(vehicle.rear), [zones,setZones] = useState(vehicle.zones ?? null), [temp,setTemp] = useState(vehicle.temp ?? 'seco'), put = (m: Partial<N<Vehicle>>) => setV(x => ({...x,...m})), names = axleNames(v as Vehicle);
  const submit = () => {
    const a = arches && fill<NonNullable<Vehicle['arches']>>(arches), next: Vehicle = {...fill<Vehicle>({...v,arches:null,front:null,rear:null,zones:null,papers:null} as never),papers:vehicle.papers,odo:vehicle.odo,temp,zones:zones?.map((z,i) => i === zones.length - 1 ? {...z,to:v.l ?? 0} : z),name:v.name.trim(),arches:a,front:fill<Axle>(front),rear:fill<Axle>(rear),reference:false};
    if (!next.name) return 'Dê um nome ao veículo.';
    if (a && (a.x + a.l > next.l || a.w * 2 >= next.w || a.h >= next.h)) return 'As cavas das rodas não cabem dentro das medidas indicadas.';
    if (next.rear.x <= next.front.x) return 'O eixo de trás tem de ficar depois do eixo da frente.';
    if (zones && zonesWrong(next.zones!,next.l)) return zonesWrong(next.zones!,next.l);
    if (next.doorH > next.h) return 'A porta não pode ser mais alta do que o interior.';
    save('vehicles',next); close(); toast(isNew ? 'Veículo guardado.' : 'Alterações guardadas.');
  };
  const axle = (name: string, x: N<Axle>, set: (a: N<Axle>) => void) => <fieldset><legend>{name}</legend><div className="size-grid is-3"><Num label="Distância à cabina" unit="cm" min={-400} max={1500} value={x.x} onValue={n => set({...x,x:n})}/><Num label="Peso em vazio" unit="kg" value={x.tare} onValue={n => set({...x,tare:n})}/><Num label="Máximo" unit="kg" value={x.max} onValue={n => set({...x,max:n})}/></div></fieldset>;
  return <Form label="Guardar" onSubmit={submit}>
    <div className="form-grid"><Field label="Nome" value={v.name} required maxLength={60} autoFocus={isNew} onChange={e => put({name:e.target.value})} data-testid="vehicle-name"/><Field label="Matrícula" value={v.plate} maxLength={12} onChange={e => put({plate:e.target.value.toUpperCase()})}/></div>
    <Select label="Tipo" value={v.body} onChange={e => put({body:e.target.value as Vehicle['body']})} options={BODIES}/>
    <fieldset><legend>Interior da caixa</legend><div className="size-grid"><Num label="Comprimento" unit="cm" min={50} max={1600} value={v.l} onValue={l => put({l})}/><Num label="Largura" unit="cm" min={50} max={300} value={v.w} onValue={w => put({w})}/><Num label="Altura" unit="cm" min={50} max={400} value={v.h} onValue={h => put({h})}/><Num label="Carga máxima" unit="kg" min={1} max={40000} value={v.payload} onValue={payload => put({payload})}/></div></fieldset>
    <div className="form-grid"><Num label="Folga entre volumes" unit="cm" max={10} value={v.gap} onValue={gap => put({gap})} hint="1 a 2 cm evitam planos impossíveis."/><Num label="Consumo" unit="L/100 km" max={99} value={v.fuel} onValue={fuel => put({fuel})}/></div>
    <fieldset><legend>Porta</legend><div className="size-grid is-3"><Select label="Por onde se carrega" value={v.door} onChange={e => put({door:e.target.value as Vehicle['door']})} options={[['rear','Por trás'],['side','Pelo lado direito']]}/><Num label="Largura da porta" unit="cm" max={1600} blank value={v.doorW || null} onValue={doorW => put({doorW})} hint="Vazio: toda a abertura."/><Num label="Altura da porta" unit="cm" max={400} blank value={v.doorH || null} onValue={doorH => put({doorH})}/></div></fieldset>
    <Check label="Tem cavas das rodas dentro da caixa" checked={Boolean(arches)} onValue={on => setArches(on ? {x:200,l:90,w:20,h:30} : null)}/>
    {arches && <div className="size-grid"><Num label="Distância à cabina" unit="cm" value={arches.x} onValue={x => setArches({...arches,x})}/><Num label="Comprimento" unit="cm" min={1} value={arches.l} onValue={l => setArches({...arches,l})}/><Num label="Largura de cada" unit="cm" min={1} value={arches.w} onValue={w => setArches({...arches,w})}/><Num label="Altura" unit="cm" min={1} value={arches.h} onValue={h => setArches({...arches,h})}/></div>}
    <fieldset><legend>Temperatura</legend><Check label="Tem mais do que uma zona" hint="Com divisórias entre seco, fresco e congelado." checked={Boolean(zones)} onValue={on => setZones(on ? [{to:Math.round((v.l ?? 200) / 2),temp:'congelado'},{to:v.l ?? 200,temp:'fresco'}] : null)}/>{zones ? <Zones value={zones} l={v.l ?? 0} onValue={setZones}/> : <Select label="A caixa mantém" value={temp} onChange={e => setTemp(e.target.value as Temp)} options={TEMPS}/>}</fieldset>
    {axle(names[0],front,setFront)}{axle(names[1],rear,setRear)}<p className="field-help">A distância conta-se da parede da cabina para trás; à frente dela é negativa. Pesos e limites estão no livrete. Com o máximo a zero, o limite não é verificado.</p>
  </Form>;
}
const Preview = ({v}: {v: Vehicle}) => <div className="vehicle-stage"><Stage vehicle={v} goods={[]} order={[]} step={0} colorOf={() => '#fff'} label={v.name}/></div>;
export function Veiculos({tab}: {tab: string}) {
  const {vehicles,loads,drivers} = useData(d => d), now = tab === 'motoristas' || tab === 'prazos' ? tab : 'viaturas', due = allDue(vehicles,drivers,today()), late = due.filter(d => d.state !== 'ok').length, state = (id: string) => { const mine = due.filter(d => d.ownerId === id); return mine.some(d => d.state === 'late') ? 'late' : mine.some(d => d.state === 'soon') ? 'soon' : ''; }, add = () => { const base = vehicleSeed(); pop('Novo veículo',<div className="template-list"><p className="muted">Comece por um parecido e acerte as medidas.</p><section><div>{base.map(b => <button type="button" key={b.id} onClick={() => pop('Novo veículo',<VehicleForm isNew vehicle={{...b,id:uid()}}/>,'record-dialog')}><IsoView vehicle={b} boxes={[]} colorOf={() => '#fff'}/><span><strong>{b.name}</strong><small>{n1(b.l)} × {n1(b.w)} × {n1(b.h)} cm</small></span></button>)}</div></section></div>,'record-dialog'); };
  return <main id="main" data-page="veiculos"><Heading title="Frota" scene="stock" note="Viaturas, motoristas e prazos de documentos e revisões." actions={now === 'motoristas' ? <Btn look="primary" icon="Plus" onClick={addDriver} data-testid="new-driver">Novo motorista</Btn> : <Btn look="primary" icon="Plus" onClick={add} data-testid="new-vehicle">Novo veículo</Btn>}
      rail={<div className="flow-tabs" role="group" aria-label="Partes da frota">{([['viaturas','Viaturas',vehicles.length],['motoristas','Motoristas',drivers.length],['prazos','Prazos',late]] as const).map(([k,t,n]) => <button type="button" key={k} aria-pressed={now === k} onClick={() => go(k === 'viaturas' ? 'veiculos' : 'veiculos-' + k)}>{t}{n > 0 && <b>{n}</b>}</button>)}</div>}/>
    {now === 'motoristas' ? <Drivers/> : now === 'prazos' ? <Deadlines/> : <>
    {vehicles.length ? <ul className="vehicle-grid">{[...vehicles].sort((a,b) => a.l * a.w * a.h - b.l * b.w * b.h).map(v => <li key={v.id}><button type="button" className="vehicle-pic" aria-label={`Ver ${v.name} em 3D`} onClick={() => pop(v.name,<Preview v={v}/>,'record-dialog')}><IsoView vehicle={v} boxes={[]} colorOf={() => '#fff'}/></button><header><span><strong>{v.name}</strong><small>{v.plate || BODIES.find(b => b[0] === v.body)![1]}</small></span>{v.reference && <Badge tone="amber">Confirmar medidas</Badge>}{state(v.id) && <Badge tone={state(v.id) === 'late' ? 'red' : 'amber'}>{state(v.id) === 'late' ? 'Prazo passado' : 'Prazo a acabar'}</Badge>}{(v.zones?.length ? v.zones.some(z => z.temp !== 'seco') : v.temp && v.temp !== 'seco') && <Badge tone="blue">Frio</Badge>}</header>
      <dl><div><dt>Interior</dt><dd>{n0(v.l)} × {n0(v.w)} × {n0(v.h)}<small> cm</small></dd></div><div><dt>Volume</dt><dd>{m3(v.l * v.w * v.h / 1e6)}</dd></div><div><dt>Carga máxima</dt><dd>{kg(v.payload)}</dd></div><div><dt>Porta</dt><dd>{v.door === 'rear' ? 'Trás' : 'Lado'}</dd></div></dl>
      <footer><Btn icon="SquarePen" onClick={() => pop(v.name,<VehicleForm isNew={false} vehicle={v}/>,'record-dialog')}>Editar</Btn><Btn icon="CalendarDays" onClick={() => pop(`Prazos de ${v.name}`,<VehiclePapers vehicle={v}/>,'record-dialog')}>Prazos</Btn><IconBtn icon="Trash2" tone="danger" label={`Eliminar ${v.name}`} onClick={() => loads.some(l => l.vehicleId === v.id && l.state !== 'done') ? toast('Há cargas por entregar com este veículo.') : confirm({title:`Eliminar «${v.name}»?`,text:'Deixa de aparecer nas novas cargas.',label:'Eliminar veículo',tone:'danger',run:() => remove('vehicles',v.id)})}/></footer></li>)}</ul> : <Empty icon="Truck" title="Ainda não há veículos" text="Junte a primeira viatura para começar a carregar."><Btn look="primary" icon="Plus" onClick={add}>Novo veículo</Btn></Empty>}</>}</main>;
}
