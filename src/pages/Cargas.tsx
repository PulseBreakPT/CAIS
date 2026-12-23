import {useRole} from '../data/role';
import {useState} from 'react';
import {matches, newLoad, save, today, useData} from '../data/store';
import {whole} from '../cargo/decks';
import {fitted} from '../cargo/plan';
import type {Load, LoadState} from '../cargo/types';
import {go} from '../data/router';
import {pop} from '../ui/dialogs';
import {Badge, Btn, dateLabel, Empty, Heading, Icon, n0, plural, Search} from '../ui/kit';
import {Importer} from './CargoTools';
import {STATES, Thumb, unitCount, usePending} from './shared';

export const createLoad = () => { const l = newLoad(); save('loads',l); go('carga-' + l.id); };
export function LoadRow({load}: {load: Load}) {
  const vehicle = useData(d => d.vehicles.find(v => v.id === load.vehicleId)), m = load.plan && vehicle ? whole(load.plan.placed,fitted(vehicle,load)) : null, out = load.plan?.left.length ?? 0, s = STATES[load.state], late = load.date < today() && (load.state === 'prep' || load.state === 'ready');
  return <a className="load-row" href={'#carga-' + load.id} data-testid={'load-' + load.id}><Thumb load={load} vehicle={vehicle}/>
    <span className="load-name"><small>{load.number}</small><strong>{load.name || (vehicle?.name ?? 'Carga sem nome')}</strong><small>{vehicle?.name ?? 'Sem veículo'}{load.driver && ` · ${load.driver}`}</small></span>
    <span className="load-when"><strong className={late ? 'is-late' : ''}>{dateLabel(load.date)}</strong><small>{load.routineId && 'Volta fixa, '}{plural(load.stops.length,'entrega','entregas')}, {plural(unitCount(load),'volume','volumes')}</small></span>
    <span className="load-fill">{m ? <><b>{n0(m.volumePct)}<small>%</small></b><i><u style={{width:Math.min(100,m.volumePct) + '%'}}/></i><small>{out ? <em>{plural(out,'volume de fora','volumes de fora')}</em> : `${n0(m.weight)} kg`}</small></> : <small>{load.lines.length ? 'A calcular…' : 'Vazia'}</small>}</span>
    <Badge tone={s.tone}>{s.title}</Badge><Icon name="ChevronRight" size={18}/></a>;
}
export function Cargas() {
  usePending();
  const {loads,vehicles} = useData(d => d), [q,setQ] = useState(''), [state,setState] = useState<LoadState | 'all'>('all');
  const {office} = useRole(), names = new Map(vehicles.map(v => [v.id,v.name])), list = loads.filter(l => (state === 'all' ? true : l.state === state) && matches(q,l.number,l.name,l.driver,names.get(l.vehicleId),...l.stops.map(s => s.name))).sort((a,b) => Number(a.state === 'done') - Number(b.state === 'done') || (a.state === 'done' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || a.number.localeCompare(b.number));
  const tabs: [LoadState | 'all',string][] = [['all','Todas'],...(Object.entries(STATES) as [LoadState,{title: string}][]).map(([k,v]) => [k,v.title] as [LoadState,string])];
  return <main id="main" data-page="cargas"><Heading title="Cargas" scene="entregas" note="Escolha o veículo, indique a mercadoria e receba a melhor arrumação." actions={office && <><Btn icon="Upload" onClick={() => pop('Importar uma carga',<Importer onLoad={id => go('carga-' + id)}/>,'record-dialog')}>Importar</Btn><Btn look="primary" icon="Plus" onClick={createLoad} data-testid="new-load">Nova carga</Btn></>}
    rail={<div className="flow-tabs" role="group" aria-label="Estado">{tabs.map(([k,t]) => <button type="button" key={k} aria-pressed={state === k} onClick={() => setState(k)}>{t}<b>{k === 'all' ? loads.length : loads.filter(l => l.state === k).length}</b></button>)}</div>}/>
    <div className="lookup"><Search value={q} onValue={setQ} label="Procurar cargas" placeholder="Número, nome, motorista ou entrega"/></div>
    {list.length ? <div className="load-list">{list.map(l => <LoadRow key={l.id} load={l}/>)}</div> : <Empty icon="Truck" title={q || state !== 'all' ? 'Nada com este filtro' : 'Ainda não há cargas'} text={q || state !== 'all' ? 'Mude a pesquisa ou o estado.' : 'Crie a primeira e veja-a arrumada em 3D.'}>{office && !q && state === 'all' && <Btn look="primary" icon="Plus" onClick={createLoad}>Nova carga</Btn>}</Empty>}</main>;
}
