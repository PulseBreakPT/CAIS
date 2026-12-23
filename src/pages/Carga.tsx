import {useEffect, useMemo, useState} from 'react';
import {PUSHES, risks, straps, type Push} from '../cargo/forces';
import {carries, inspect, measure as measureOf} from '../cargo/pack';
import {deckOf, hasTrailer, onDeck} from '../cargo/decks';
import {adrOf} from '../cargo/adr';
import {allNotices, axleNames, fitted, groups, leftGroups, poseText, REASONS, TEMP_NAMES, where} from '../cargo/plan';
import {labelsPdf, pickPdf, setNames, sheetPdf} from '../cargo/pdf';
import {bestRoute, readSpot, routeKm} from '../cargo/route';
import {saving} from '../cargo/costs';
import {spentName, trueCost} from '../cargo/spend';
import {useRole} from '../data/role';
import {roadsFor} from '../data/roads';
import {legOf} from '../cargo/roads';
import {AdrCard} from './Adr';
import {openDoor, Options, seenText, STYLE} from './Comparar';
import {addExpense} from './Despesas';
import {fromLoad, RoutineForm} from './Fixas';
import {LoadLots} from './Lotes';
import {depart} from './Verificar';
import type {Load, LoadState, Placed, Vehicle} from '../cargo/types';
import {go} from '../data/router';
import {fetchPhoto, sendPhoto} from '../data/cloud';
import {getData, getPhoto, moveLoad, newLoad, patchLoad, remove, save, shrinkPhoto, uid, useData} from '../data/store';
import {close, confirm, pop, toast} from '../ui/dialogs';
import {Badge, Btn, Check, dateLabel, dims, Empty, euro, Heading, Icon, IconBtn, kg, m3, Meter, n0, n1, Num, plural, Select, Stepper} from '../ui/kit';
import {Stage, type Shift, type View} from '../view/Stage';
import {AddGoods, Compare, Divide, EditLoad, EditStop, Importer, shareLoad} from './CargoTools';
import {OfferForm} from './Espaco';
import {pickRows} from './Armazem';
import {LoadZones, MakePallets, openGuides, SeePallet, StageList, Straps} from './LoadTools';
import {colorer, DeckPick, isOpen, STATES, stepsOf, stopColor, unitCount, usePlan, type ColorBy} from './shared';

type Tab = 'carga' | 'entregas' | 'seguranca' | 'registo';
export function Carga({id}: {id: string}) {
  const {loads,vehicles,goods} = useData(d => d), load = loads.find(l => l.id === id), own = vehicles.find(v => v.id === load?.vehicleId), zones = load?.zones, solo = load?.solo, vehicle = useMemo(() => own && fitted(own,{zones,solo}),[own,zones,solo]), {office} = useRole();
  const {busy,error,again} = usePlan(load,own,goods), order = useMemo(() => load ? stepsOf(load,vehicle) : [],[load?.plan,load?.loaded,vehicle]); // eslint-disable-line
  const [step,setStep] = useState<number | null>(null), [play,setPlay] = useState(false), [fast,setFast] = useState(false), [tab,setTab] = useState<Tab>('carga'), [by,setBy] = useState<ColorBy>('entrega'), [view,setView] = useState<View>('livre'), [turn,setTurn] = useState(0);
  const [selected,setSelected] = useState<string | null>(null), [centre,setCentre] = useState(false), [belts,setBelts] = useState(false), [push,setPush] = useState<Push | null>(null), [side,setSide] = useState<0 | 1>(0);
  const shown = step === null ? order.length : Math.min(step,order.length), both = Boolean(vehicle && hasTrailer(vehicle)), deck: 0 | 1 = both ? step !== null && shown > 0 ? order[shown - 1].deck ?? 0 : side : 0, here = useMemo(() => both ? onDeck(order,deck) : order,[order,both,deck]), num = useMemo(() => new Map(order.map((b,i) => [b.key,i + 1])),[order]), color = useMemo(() => load ? colorer(load.stops.length > 1 ? by : by === 'entrega' ? 'artigo' : by,goods,load) : () => '#d9a066',[by,goods,load]);
  const map = useMemo(() => new Map(goods.map(g => [g.id,g])),[goods]), whole = load?.plan?.placed, placed = useMemo(() => whole && (both ? onDeck(whole,deck) : whole),[whole,both,deck]), box = useMemo(() => vehicle && deckOf(vehicle,deck,whole ?? []),[vehicle,deck,whole]);
  const shift = useMemo<Shift | null>(() => push && box && placed ? new Map(risks(placed,box,push).map(r => [r.key,{dx:r.dx * (r.tip ? 8 : r.slide),dy:r.dy * (r.tip ? 8 : r.slide),tip:r.tip}])) : null,[push,box,placed]);
  const tied = useMemo(() => box && placed ? straps(placed,box) : [],[box,placed]);
  useEffect(() => { setNames(goods); },[goods]);
  useEffect(() => {
    if (!play) return;
    if (shown >= order.length) { setPlay(false); return; }
    const t = setTimeout(() => setStep(shown + 1),fast ? 260 : 950);
    return () => clearTimeout(t);
  },[play,shown,order.length,fast]);
  const picked = order.find(b => b.key === selected), editable = Boolean(load && load.state === 'prep' && picked && !load.loaded.includes(picked.key));
  const place = (box: Placed, reason: string) => {
    if (reason) return toast(reason + '.');
    if (carries(here.find(b => b.key === box.key)!,here).length) return toast('Tire primeiro o que está em cima.');
    patchLoad(id,l => ({plan:{...l.plan!,manual:true,placed:l.plan!.placed.map(b => b.key === box.key ? box : b)}}));
  };
  const nudge = (dx: number, dy: number, spin = false) => {
    if (!picked || !box || !load?.plan) return;
    const next: Placed = {...picked,x:picked.x + dx,y:picked.y + dy};
    if (spin) { if (!picked.turn) return toast('Este artigo não pode rodar.'); if (picked.spin !== undefined) next.spin = (picked.spin + 1) % 4; [next.l,next.w] = [picked.w,picked.l]; next.axes = [picked.axes[1],picked.axes[0],picked.axes[2]]; }
    const r = inspect(next,here,box);
    place(next,r.ok ? '' : r.reason);
  };
  const aside = (key: string) => { if (carries(here.find(b => b.key === key)!,here).length && load?.plan?.manual) return toast('Tire primeiro o que está em cima.'); patchLoad(id,l => ({aside:[...l.aside,key]})); setSelected(null); };
  useEffect(() => {
    if (!editable) return;
    const run = (e: KeyboardEvent) => {
      if ((e.target as Element).closest('input,select,textarea,dialog')) return;
      const s = e.shiftKey ? 20 : 5, m: Record<string,() => void> = {ArrowUp:() => nudge(-s,0),ArrowDown:() => nudge(s,0),ArrowLeft:() => nudge(0,-s),ArrowRight:() => nudge(0,s),r:() => nudge(0,0,true),R:() => nudge(0,0,true),Delete:() => aside(picked!.key)};
      if (m[e.key]) { e.preventDefault(); m[e.key](); }
    };
    window.addEventListener('keydown',run);
    return () => window.removeEventListener('keydown',run);
  }); // eslint-disable-line
  if (!load) return <main id="main"><Heading title="Carga não encontrada" scene="entregas"/><Empty icon="Package" title="Esta carga já não existe" text="Pode ter sido eliminada noutro aparelho."><Btn onClick={() => go('cargas')}>Ver cargas</Btn></Empty></main>;
  const open = isOpen(load), edit = open && office, total = unitCount(load), state = STATES[load.state], out = load.plan?.left.length ?? 0;
  const advance = (to: LoadState, label: string) => {
    if (to === 'out') { const uncoded = load.stops.some(s => !s.guide?.code) && load.stops.some(s => s.guide?.number), short = goods.map(g => ({g,n:order.filter(b => b.goodsId === g.id).length})).filter(x => x.n > x.g.stock); return confirm({title:'Marcar como a caminho?',text:`Saem ${plural(order.length,'volume','volumes')} do armazém.${out ? ` Ficam ${plural(out,'volume','volumes')} por levar.` : ''}${short.length ? ` O stock fica negativo em ${short.map(x => x.g.name).join(', ')}.` : ''}${uncoded ? ' Há guias sem código da AT.' : ''}${load.seen?.wrong.length ? ' A fotografia da porta tem diferenças registadas.' : ''}`,label,run:() => depart(load,() => { moveLoad(getData().loads.find(l => l.id === load.id)!,to); close(); })}); }
    if (to === 'ready' && out) return confirm({title:'Avançar sem levar tudo?',text:`${plural(out,'volume não vai','volumes não vão')} nesta viagem.`,label,run:() => moveLoad(load,to)});
    moveLoad(load,to);
  };
  const tidy = () => { const run = () => { setSelected(null); again(); }; load.plan?.manual ? confirm({title:'Arrumar tudo de novo?',text:'As mudanças feitas à mão nesta carga perdem-se.',label:'Arrumar de novo',run}) : run(); };
  const more = () => pop('Mais ações',<div className="tool-choices">
    <Btn icon="SquarePen" onClick={() => pop('Dados da carga',<EditLoad load={load}/>)}>Editar dados da carga</Btn>
    <Btn icon="Printer" disabled={!order.length} onClick={() => { close(); sheetPdf(load,vehicle!,order,color,goods); }}>Folha de carga em PDF</Btn>
    <Btn icon="Camera" disabled={!order.length} onClick={() => openDoor(load.id)}>Conferir pela porta</Btn>
    <Btn icon="CalendarClock" disabled={!total || !office} onClick={() => pop('Nova volta fixa',<RoutineForm isNew routine={fromLoad(load)}/>,'record-dialog')}>Repetir todas as semanas</Btn>
    {own?.trailer && <Btn icon="Truck" disabled={!open || load.loaded.length > 0} onClick={() => { patchLoad(load.id,{solo:load.solo ? undefined : true}); close(); toast(load.solo ? 'O reboque volta a ir.' : 'Esta carga vai sem reboque.'); }}>{load.solo ? 'Levar o reboque' : 'Ir sem reboque'}</Btn>}
    <Btn icon="Package" disabled={!order.length} onClick={() => { close(); pickPdf(load,vehicle!,pickRows(goods,order)); }}>Lista de recolha em PDF</Btn>
    <Btn icon="Receipt" disabled={!vehicle || !total} onClick={() => openGuides(load,vehicle!)}>Guia de transporte</Btn>
    <Btn icon="Barcode" disabled={!order.length} onClick={() => { close(); labelsPdf(load,vehicle!,order,goods); }}>Etiquetas numeradas em PDF</Btn>
    <Btn icon="Send" disabled={!order.length} onClick={() => shareLoad(load,vehicle!,goods,order)}>Partilhar por ligação</Btn>
    <Btn icon="Layers" disabled={!total || !open || load.loaded.length > 0} onClick={() => pop('Montar paletes',<MakePallets load={load}/>,'record-dialog')}>Montar paletes</Btn>
    <Btn icon="Snowflake" disabled={!vehicle || !open || load.loaded.length > 0} onClick={() => pop('Divisórias e frio',<LoadZones load={load} vehicle={own!}/>,'record-dialog')}>Divisórias e frio</Btn>
    <Btn icon="Truck" disabled={!total || !open} onClick={() => pop('Dividir por viaturas',<Divide load={load}/>,'record-dialog')}>Dividir por viaturas</Btn>
    <Btn icon="Tag" disabled={!vehicle} onClick={() => pop('Anunciar espaço livre',<OfferForm load={load}/>,'record-dialog')}>Anunciar espaço livre</Btn>
    <Btn icon="Copy" onClick={() => { const n = newLoad({name:load.name,vehicleId:load.vehicleId,driver:load.driver,km:load.km,before:load.before,respect:load.respect}); const ids = new Map(load.stops.map(s => [s.id,uid()])); save('loads',{...n,zones:load.zones,stops:load.stops.map(({name,address,phone,note,from,to,id}) => ({id:ids.get(id)!,name,address,phone,note,from,to})),lines:load.lines.map(l => ({...l,id:uid(),stopId:ids.get(l.stopId) ?? ''}))}); close(); go('carga-' + n.id); toast('Carga duplicada.'); }}>Duplicar carga</Btn>
    <Btn icon="Trash2" tone="danger" disabled={!open} onClick={() => confirm({title:`Eliminar ${load.number}?`,text:'A carga e o plano desaparecem. A mercadoria em armazém não muda.',label:'Eliminar carga',tone:'danger',run:() => { remove('loads',load.id); go('cargas'); toast('Carga eliminada.'); }})}>Eliminar carga</Btn></div>,'tools-dialog');
  const next: Record<LoadState,[LoadState,string,string]> = {prep:['ready','Marcar pronta','Check'],ready:['out','Marcar a caminho','Truck'],out:['done','Marcar entregue','CircleCheck'],done:['done','','']}, back: Partial<Record<LoadState,LoadState>> = {ready:'prep',out:'ready',done:'out'};
  return <main id="main" data-page="carga">
    <Heading title={load.name || `Carga ${load.number}`} meta={<p className="load-meta"><Badge tone={state.tone}>{state.title}</Badge><span>{load.number}</span><button type="button" disabled={!open} onClick={() => pop('Dados da carga',<EditLoad load={load}/>)}><Icon name="Truck" size={17}/>{vehicle ? vehicle.name + (own?.trailer ? load.solo ? ', sem reboque' : ' com reboque' : '') : 'Escolher veículo'}</button><span><Icon name="CalendarDays" size={17}/>{dateLabel(load.date)}</span>{load.driver && <span>{load.driver}</span>}</p>}
      actions={<>{back[load.state] && <Btn icon="RotateCcw" onClick={() => { const to = back[load.state]!, clean = () => moveLoad({...load,stops:load.stops.map(({proof: _p,arrived: _a,left: _l,...s}) => s)},to); to === 'ready' && load.stops.some(s => s.proof || s.arrived) ? confirm({title:'Voltar atrás com esta volta?',text:'As horas e as provas de entrega já registadas perdem-se.',label:'Voltar atrás',tone:'danger',run:clean}) : moveLoad(load,to); }}>Voltar a «{STATES[back[load.state]!].title.toLowerCase()}»</Btn>}{next[load.state][1] && <Btn icon={next[load.state][2]} disabled={!order.length || busy} onClick={() => advance(next[load.state][0],next[load.state][1])} data-testid="advance">{next[load.state][1]}</Btn>}<IconBtn icon="Ellipsis" className="secondary" label="Mais ações" aria-haspopup="dialog" onClick={more}/>{open && <Btn look="primary" icon="ListChecks" disabled={!order.length || busy} onClick={() => go('carregar-' + load.id)} data-testid="start-loader">Carregar</Btn>}{load.state === 'out' && <Btn look="primary" icon="Route" onClick={() => go('motorista-' + load.id)}>Modo motorista</Btn>}</>}/>
    <div className="cargo-layout">
      <div className="cargo-main">
        <section className="stage-card" aria-label="Vista da carga">
          {vehicle ? <Stage vehicle={box!} goods={goods} order={here} step={both ? onDeck(order.slice(0,shown),deck).length : shown} colorOf={color} mark={b => `${num.get(b.key)}${load.stops.length > 1 ? `  ·  E${b.stop + 1}` : ''}`} selected={selected} onSelect={setSelected} onMove={editable ? place : undefined} view={view} turn={turn} centre={centre} straps={belts ? tied : []} shift={shift} animate={step !== null} label={`${plural(order.length,'volume arrumado','volumes arrumados')} em ${vehicle.name}`}/> : <Empty icon="Truck" title="Falta o veículo" text="Escolha o veículo para arrumar a carga."><Btn onClick={() => pop('Dados da carga',<EditLoad load={load}/>)}>Escolher veículo</Btn></Empty>}
          <div className="stage-top"><div className="stage-pick" role="group" aria-label="Ponto de vista">{([['livre','3D'],['cima','Cima'],['lado','Lado'],['tras','Trás']] as [View,string][]).map(([v,t]) => <button type="button" key={v} aria-pressed={view === v} onClick={() => { setView(v); setTurn(x => x + 1); }}>{t}</button>)}</div>
            {both && <DeckPick deck={deck} onValue={d => { setPlay(false); setStep(null); setSelected(null); setSide(d); }}/>}
            <div className="stage-pick" role="group" aria-label="Cor dos volumes">{([...(load.stops.length > 1 ? [['entrega','Entrega']] : []),['artigo','Artigo'],['peso','Peso']] as [ColorBy,string][]).map(([v,t]) => <button type="button" key={v} aria-pressed={by === v || by === 'entrega' && v === 'artigo' && load.stops.length < 2} onClick={() => setBy(v)}>{t}</button>)}</div></div>
          {by === 'entrega' && load.stops.length > 1 && <ol className="stage-key">{load.stops.map((s,i) => <li key={s.id}><i style={{background:stopColor(i)}}>{i + 1}</i>{s.name}</li>)}</ol>}
          {by === 'peso' && <p className="stage-key is-ramp"><span>Leve</span><i/><span>Pesado</span></p>}
          {busy && <p className="stage-busy" role="status"><span className="spinner"/>A procurar a melhor arrumação…</p>}
          {!busy && !total && vehicle && edit && <div className="stage-empty"><p>O veículo está vazio.</p><Btn look="primary" icon="Plus" onClick={() => pop('Juntar mercadoria',<AddGoods loadId={id}/>,'record-dialog')}>Juntar mercadoria</Btn></div>}
          {picked && <aside className="picked" aria-label="Volume escolhido"><header><b>{order.indexOf(picked) + 1}</b><span><strong>{picked.name}</strong><small>{dims(picked)}, {kg(picked.weight)}</small></span><IconBtn icon="X" label="Fechar" onClick={() => setSelected(null)}/></header><p>{where(picked,order,vehicle!)}. {poseText(picked)}.</p>
            {editable ? <><div className="nudge" role="group" aria-label="Mover volume"><IconBtn icon="ChevronUp" label="Para a cabina" onClick={() => nudge(-5,0)}/><IconBtn icon="ChevronDown" label="Para a porta de trás" onClick={() => nudge(5,0)}/><IconBtn icon="ChevronLeft" label="Para a esquerda" onClick={() => nudge(0,-5)}/><IconBtn icon="ChevronRight" label="Para a direita" onClick={() => nudge(0,5)}/><IconBtn icon="RefreshCw" label="Rodar" onClick={() => nudge(0,0,true)}/><IconBtn icon="Trash2" label="Tirar da carga" onClick={() => aside(picked.key)}/></div><small>Arraste o volume no desenho, ou use as setas do teclado e R para rodar.</small></> : <small>{load.loaded.includes(picked.key) ? 'Já está carregado.' : 'Só se muda à mão em preparação.'}</small>}</aside>}
        </section>
        <div className="player"><button type="button" className="play" aria-label={play ? 'Parar' : 'Ver o carregamento passo a passo'} disabled={!order.length} onClick={() => { if (!play && shown >= order.length) setStep(0); setPlay(!play); setPush(null); }} data-testid="play"><Icon name={play ? 'Pause' : 'Play'} size={22}/></button>
          <IconBtn icon="ChevronLeft" label="Passo anterior" disabled={!shown} onClick={() => { setPlay(false); setStep(shown - 1); }}/><input type="range" min={0} max={order.length} value={shown} aria-label="Passo do carregamento" aria-valuetext={`${shown} de ${order.length}`} onChange={e => { setPlay(false); setStep(Number(e.target.value)); }}/><IconBtn icon="ChevronRight" label="Passo seguinte" disabled={shown >= order.length} onClick={() => { setPlay(false); setStep(shown + 1); }}/>
          <output><b>{shown}</b> de {order.length}</output><button type="button" className="speed" aria-pressed={fast} onClick={() => setFast(!fast)}>{fast ? '4×' : '1×'}</button></div>
        {step !== null && shown > 0 && shown <= order.length && <p className="step-text" aria-live="polite"><b>{shown}</b><span><strong>{order[shown - 1].name}</strong> {where(order[shown - 1],order,vehicle!)}. {poseText(order[shown - 1])}.</span></p>}
        {box && here.length > 0 && <Figures vehicle={box} order={here}/>}
      </div>
      <div className="cargo-side">
        <div className="side-tabs" role="tablist" aria-label="Partes da carga">{([['carga','Mercadoria'],['entregas','Entregas'],['seguranca','Segurança'],['registo','Registo']] as [Tab,string][]).map(([v,t]) => <button type="button" role="tab" key={v} aria-selected={tab === v} onClick={() => setTab(v)}>{t}{v === 'seguranca' && vehicle && whole && (allNotices(whole,vehicle).some(n => n.tone === 'red') || adrOf(load,map)?.full) && <i aria-label="Com avisos"/>}</button>)}</div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {tab === 'carga' && <>
          <section className="page-section"><div className="section-heading"><h2>Mercadoria</h2><span className="muted">{plural(total,'volume','volumes')}</span></div>
            {load.lines.length > 0 && <ul className="line-list">{load.lines.map(l => { const g = map.get(l.goodsId), inside = (l.pick ? load.plan?.stages?.flatMap(s => s.placed) : whole)?.filter(b => b.key.startsWith(l.id + '-')).length ?? 0; return <li key={l.id}><i style={{background:by === 'entrega' && load.stops.length > 1 ? stopColor(load.stops.findIndex(s => s.id === l.stopId)) : g?.color}}/><span><strong>{g?.name ?? 'Artigo eliminado'}</strong><small className={inside < l.qty && !busy ? 'is-short' : ''}>{busy || inside >= l.qty ? (g ? `${dims(g)}, ${kg(g.weight)}${g.temp && g.temp !== 'seco' ? `, ${TEMP_NAMES[g.temp].toLowerCase()}` : ''}` : '') : l.pick ? `Só há lugar para ${inside} de ${l.qty}` : `Vão ${inside} de ${l.qty}`}</small>{l.pick && <Badge>Recolher</Badge>}{g?.rough && <Badge tone="amber">Medidas por confirmar</Badge>}</span>
                            {edit && <><Stepper label={g?.name ?? 'Artigo'} min={1} value={l.qty} onValue={qty => { if (qty < l.qty && load.loaded.some(k => Array.from({length:l.qty - qty},(_,i) => `${l.id}-${qty + i}`).includes(k))) return toast('Esses volumes já estão carregados.'); patchLoad(id,x => ({lines:x.lines.map(y => y.id === l.id ? {...y,qty} : y),aside:x.aside.filter(k => !k.startsWith(l.id + '-') || Number(k.slice(l.id.length + 1)) < qty)})); }}/><IconBtn icon="Trash2" tone="danger" label={`Tirar ${g?.name ?? 'artigo'}`} onClick={() => load.loaded.some(k => k.startsWith(l.id + '-')) ? toast('Já há volumes destes carregados.') : patchLoad(id,x => ({lines:x.lines.filter(y => y.id !== l.id)}))}/></>}{!edit && <b>{l.qty}</b>}
              {load.stops.length > 1 && edit && <Select className="line-stop" label={`Entrega de ${g?.name}`} value={l.stopId} disabled={load.loaded.some(k => k.startsWith(l.id + '-'))} onChange={e => patchLoad(id,x => ({lines:x.lines.map(y => y.id === l.id ? {...y,stopId:e.target.value} : y)}))} options={load.stops.map((s,i) => [s.id,`${i + 1}. ${s.name}`] as const)}/>}{g?.build && <button type="button" className="line-way" onClick={() => pop(g.name,<SeePallet goods={g}/>,'record-dialog')}><Icon name="Layers" size={14}/>Ver por camadas</button>}{edit && !g?.build && !load.loaded.length && <button type="button" className="line-way" onClick={() => patchLoad(id,x => ({lines:x.lines.map(y => y.id === l.id ? {...y,pick:y.pick ? undefined : true} : y)}))}><Icon name="RefreshCw" size={14}/>{l.pick ? 'Passar a entrega' : 'É para recolher lá'}</button>}</li>; })}</ul>}
            {!load.lines.length && <p className="muted">Ainda não há mercadoria. Junte artigos do catálogo ou importe uma folha de Excel.</p>}
            {edit && <div className="record-buttons"><Btn look={total ? 'secondary' : 'primary'} icon="Plus" onClick={() => pop('Juntar mercadoria',<AddGoods loadId={id}/>,'record-dialog')} data-testid="add-goods">Juntar mercadoria</Btn><Btn icon="Upload" onClick={() => pop('Importar mercadoria',<Importer loadId={id}/>,'record-dialog')}>Importar Excel</Btn>{total > 0 && !load.loaded.length && <Btn icon="Layers" onClick={() => pop('Montar paletes',<MakePallets load={load}/>,'record-dialog')} data-testid="make-pallets">Montar paletes</Btn>}</div>}
          </section>
          {out > 0 && !busy && <section className="page-section is-left"><div className="section-heading"><h2>Fora da carga</h2><Badge tone="red">{plural(out,'volume','volumes')}</Badge></div><ul className="left-list">{leftGroups(load.plan!.left).map(g => <li key={g.keys[0]}><span><strong>{g.count} × {map.get(g.goodsId)?.name}</strong><small>{REASONS[g.reason]}.</small></span>{g.reason === 'temp' && edit && <Btn icon="Snowflake" onClick={() => pop('Divisórias e frio',<LoadZones load={load} vehicle={own!}/>,'record-dialog')}>Criar zona</Btn>}{g.reason === 'manual' && open && <Btn onClick={() => patchLoad(id,l => ({aside:l.aside.filter(k => !g.keys.includes(k))}))}>Voltar a pôr</Btn>}</li>)}</ul>
            {load.plan!.free > 0 && <p className="state-caption">Sem a regra da ordem de entrega cabiam mais <b>{load.plan!.free}</b>. Pode desligá-la em Entregas.</p>}
            {edit && load.plan!.left.some(x => x.reason !== 'manual') && <div className="record-buttons"><Btn icon="Truck" onClick={() => pop('Que veículo usar',<Compare load={load}/>,'record-dialog')}>Que veículo serve</Btn><Btn icon="Layers" onClick={() => pop('Dividir por viaturas',<Divide load={load}/>,'record-dialog')}>Dividir por viaturas</Btn></div>}</section>}
          {open && total > 0 && <section className="page-section is-tight"><p className="muted">{load.plan ? `${plural(load.plan.tries,'arrumação experimentada','arrumações experimentadas')} em ${n1(load.plan.ms / 1000)} s.` : ''} {load.plan?.manual && 'Com mudanças à mão.'}{load.style && load.style !== 'normal' && ` Plano escolhido: ${STYLE[load.style][0].toLowerCase()}.`}</p><div className="record-buttons"><Btn icon="Layers" onClick={() => pop('Comparar planos',<Options load={load}/>,'record-dialog is-wide')} disabled={busy} data-testid="compare-plans">Comparar planos</Btn><Btn icon="Sparkles" onClick={tidy} disabled={busy || load.loaded.length > 0}>Arrumar de novo</Btn>{edit && !out && <Btn icon="Truck" onClick={() => pop('Que veículo usar',<Compare load={load}/>,'record-dialog')}>Há um mais pequeno?</Btn>}</div></section>}
          <LoadLots load={load}/>
          {order.length > 0 && <section className="page-section"><h2>Ordem de carregamento</h2><ol className="step-list">{groups(order).map(g => <li key={g.from}><button type="button" onClick={() => { setPlay(false); setStep(g.to); }} aria-current={shown >= g.from && shown <= g.to && step !== null ? 'step' : undefined}><b>{g.from === g.to ? g.from : `${g.from}–${g.to}`}</b><span><strong>{g.count > 1 && `${g.count} × `}{g.name}</strong><small>{where(g.first,order,vehicle!)}</small></span><i style={{background:stopColor(g.first.stop)}} title={load.stops[g.first.stop]?.name}>{g.first.stop + 1}</i></button></li>)}</ol></section>}
        </>}
        {tab === 'entregas' && <><Stops load={load} open={edit}/><StageList load={load}/></>}
        {tab === 'seguranca' && vehicle && <AdrCard load={load} vehicle={vehicle}/>}
        {tab === 'seguranca' && box && (placed?.length ? <><Weights vehicle={vehicle!} load={load} box={box} here={here} centre={centre} setCentre={setCentre}/>
          <section className="page-section"><h2>O que se pode mexer</h2><p className="muted">Veja a carga reagir. Conta com atrito fraco, sem cintas.</p><div className="push-row">{(Object.keys(PUSHES) as Push[]).map(p => { const n = risks(placed,box,p).length; return <button type="button" key={p} aria-pressed={push === p} onClick={() => { setPlay(false); setStep(null); setPush(push === p ? null : p); }} data-testid={'push-' + p}><strong>{PUSHES[p].title}</strong><small>{PUSHES[p].text}</small><Badge tone={n ? 'amber' : 'green'}>{n ? plural(n,'solto','soltos') : 'Tudo seguro'}</Badge></button>; })}</div>
            {push && risks(placed,box,push).length > 0 && <ul className="left-list">{[...new Map(risks(placed,box,push).map(r => [r.name + r.tip,r])).values()].slice(0,8).map(r => <li key={r.key}><span><strong>{r.name}</strong><small>{r.tip ? 'Pode tombar' : `Pode deslizar até ${n0(r.slide)} cm`}</small></span></li>)}</ul>}</section>
          <Straps load={load} vehicle={box} placed={placed} belts={belts} setBelts={setBelts}/></> : <Empty icon="Package" title="Ainda sem carga" text="Os avisos aparecem quando houver mercadoria arrumada."/>)}
        {tab === 'registo' && <Record load={load}/>}
      </div>
    </div>
  </main>;
}
function Figures({vehicle, order}: {vehicle: Vehicle; order: Placed[]}) {
  const m = useMemo(() => measureOf(order,vehicle),[order,vehicle]);
  return <section className="meters" aria-label="Ocupação"><Meter label="Espaço" pct={m.volumePct} text={`${m3(m.volume)} de ${m3(m.room)}`}/><Meter label="Peso" pct={m.weightPct} text={`${kg(m.weight)} de ${kg(vehicle.payload)}`}/><Meter label="Chão" pct={m.floorPct} text="da área do piso"/><Meter label="Usado" pct={m.length / vehicle.l * 100} text={`Sobram ${n0(vehicle.l - m.length)} cm ao comprido`}/></section>;
}
function Weights({load, vehicle, box:v, here, centre, setCentre}: {load: Load; vehicle: Vehicle; box: Vehicle; here: Placed[]; centre: boolean; setCentre: (v: boolean) => void}) {
  const m = measureOf(here,v), list = allNotices(load.plan!.placed,vehicle), [fa,ra] = axleNames(v);
  return <section className="page-section"><div className="section-heading"><h2>Peso e equilíbrio{vehicle.trailer ? v.body === 'trailer' ? ' do reboque' : ' do camião' : ''}</h2><Btn icon="Eye" aria-pressed={centre} onClick={() => setCentre(!centre)}>{centre ? 'Esconder centro' : 'Ver centro'}</Btn></div>
    {list.length ? <ul className="notice-list">{list.map(n => <li key={n.title} data-tone={n.tone}><Icon name="TriangleAlert"/><span><strong>{n.title}</strong><small>{n.text}</small></span></li>)}</ul> : <p className="all-good"><Icon name="CircleCheck"/>Peso dentro dos limites e carga equilibrada.</p>}
    {[[fa,m.axles.front],[ra,m.axles.rear]].map(([name,a]) => { const x = a as typeof m.axles.front; return x.max ? <Meter key={name as string} label={name as string} pct={x.pct} text={`${kg(x.total)} de ${kg(x.max)}, com ${kg(x.load)} da carga`}/> : <p key={name as string} className="fact"><span>{name as string}</span><b>{kg(x.load)} da carga</b></p>; })}
    <div className="balance" aria-label={`Lado esquerdo ${n0(100 - m.y! / v.w * 100)}%, direito ${n0(m.y! / v.w * 100)}%`}><span>Esquerda <b>{n0(100 - m.y! / v.w * 100)}%</b></span><i><u style={{left:m.y! / v.w * 100 + '%'}}/></i><span><b>{n0(m.y! / v.w * 100)}%</b> Direita</span></div>
    {v.pull && <p className="field-help">Inclui {kg(v.pull.load)} que o reboque põe no engate.</p>}{vehicle.reference && <p className="field-help">As medidas, taras e limites de «{vehicle.name}» são de referência. Confirme-os em Veículos com o livrete.</p>}</section>;
}
function Stops({load, open}: {load: Load; open: boolean}) {
  const settings = useData(d => d.settings[0]), locked = !open || load.loaded.length > 0, depot = settings.lat !== null && settings.lon !== null ? {lat:settings.lat,lon:settings.lon} : null;
  const move = (i: number, by: number) => patchLoad(load.id,l => { const s = [...l.stops]; [s[i],s[i + by]] = [s[i + by],s[i]]; return {stops:s.map(x => ({...x,eta:undefined}))}; }), spots = load.stops.map(s => ({s,at:readSpot(s.address)})), ready = spots.every(x => x.at);
  const byRoad = (list: {lat: number; lon: number}[]) => { const v = getData().vehicles.find(x => x.id === load.vehicleId); if (v && depot) roadsFor([depot,...list],[{v,hazmat:false}]).then(r => { const t = r?.[v.id]; if (!t) return; const way = [depot,...list,depot]; let sum = 0; for (let i = 1; i < way.length; i++) { const leg = legOf(t,way[i - 1],way[i]); if (!leg) { if (leg === null) toast('Há uma paragem a que este veículo não chega por estrada.'); return; } sum += leg.km; } patchLoad(load.id,{km:Math.round(sum)}); }).catch(() => { /* fica a estimativa */ }); };
  const route = () => {
    if (!depot) return toast('Indique primeiro as coordenadas da base em Definições.');
    if (!ready) return toast(`Faltam coordenadas em «${spots.find(x => !x.at)!.s.name}».`);
    const best = bestRoute(depot,spots.map(x => ({...x.at!,s:x.s,at_:x.at!}))), km = Math.round(routeKm(depot,best)), was = Math.round(routeKm(depot,spots.map(x => x.at!)));
    patchLoad(load.id,{stops:best.map(x => ({...x.s,eta:undefined})),km}); byRoad(best.map(x => x.at_)); toast(km < was ? `Rota de ${km} km, menos ${was - km} km. A carga foi arrumada de novo.` : `Já estava na melhor ordem: ${km} km.`);
  };
  return <section className="page-section"><div className="section-heading"><h2>Entregas</h2><span className="muted">Pela ordem do percurso</span></div>
    <ol className="stop-list">{load.stops.map((s,i) => <li key={s.id}><b style={{background:stopColor(i)}}>{i + 1}</b><span><strong>{s.name}</strong><small>{plural(load.lines.filter(l => l.stopId === s.id).reduce((n,l) => n + l.qty,0),'volume','volumes')}{s.address && ` · ${s.address}`}</small>{(s.eta || s.from || s.to) && <small>{[s.eta && `Chegada às ${s.eta}`,(s.from || s.to) && `recebe ${s.from ? `das ${s.from} ` : ''}${s.to ? `até às ${s.to}` : 'em diante'}`].filter(Boolean).join(', ')}</small>}{s.guide?.number && <small>Guia {s.guide.number}{!s.guide.code && ', sem código da AT'}</small>}</span>
      {open && <span className="stop-tools"><IconBtn icon="ChevronUp" label={`${s.name}: entregar antes`} disabled={!i || locked} onClick={() => move(i,-1)}/><IconBtn icon="ChevronDown" label={`${s.name}: entregar depois`} disabled={i === load.stops.length - 1 || locked} onClick={() => move(i,1)}/><IconBtn icon="SquarePen" label={`Editar ${s.name}`} onClick={() => pop('Editar entrega',<EditStop load={load} id={s.id}/>)}/><IconBtn icon="Trash2" tone="danger" label={`Eliminar ${s.name}`} disabled={load.stops.length === 1 || locked} onClick={() => { const n = load.lines.filter(l => l.stopId === s.id).length, run = () => { patchLoad(load.id,l => ({stops:l.stops.filter(x => x.id !== s.id),lines:l.lines.filter(x => x.stopId !== s.id)})); const o = getData().orders.find(x => x.id === s.orderId); if (o) save('orders',{...o,loadId:''}); }; n ? confirm({title:`Eliminar «${s.name}»?`,text:'A mercadoria desta entrega também sai da carga.',label:'Eliminar entrega',tone:'danger',run}) : run(); }}/></span>}</li>)}</ol>
    {open && <div className="record-buttons"><Btn icon="Plus" disabled={locked} onClick={() => patchLoad(load.id,l => ({stops:[...l.stops,{id:uid(),name:`Entrega ${l.stops.length + 1}`,address:''}]}))} data-testid="add-stop">Juntar entrega</Btn>{load.stops.length > 1 && <Btn icon="Route" disabled={locked} onClick={route}>Ordenar pela rota mais curta</Btn>}</div>}
    <Check label="Primeira entrega à mão de tirar" hint="Nada fica tapado por mercadoria que sai depois." checked={load.respect} onValue={respect => { if (!locked) patchLoad(load.id,{respect}); }}/>
    {locked && open && <p className="field-help">As entregas não mudam depois de começar a carregar.</p>}</section>;
}
export function Photo({id, onRemove, label = 'Carga fotografada'}: {id: string; label?: string; onRemove?: () => void}) {
  const [url,setUrl] = useState<string | null>(null), [gone,setGone] = useState(false);
  useEffect(() => { let on = true; getPhoto(id).then(async u => u ?? await fetchPhoto(id).catch(() => null)).then(u => { if (on) { setUrl(u); setGone(!u); } }); return () => { on = false; }; },[id]);
  return <figure>{url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={label}/></a> : <span>{gone ? 'Fotografia noutro aparelho' : 'A abrir…'}</span>}{onRemove && <IconBtn icon="Trash2" label="Eliminar fotografia" onClick={onRemove}/>}</figure>;
}
export function PhotoButton({loadId, label = 'Fotografar carga'}: {loadId: string; label?: string}) {
  return <label className="btn secondary photo-btn"><Icon name="Camera"/>{label}<input className="sr-only" type="file" accept="image/*" capture="environment" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const id = uid() + uid(), url = await shrinkPhoto(f); patchLoad(loadId,l => ({photos:[...l.photos,{id,at:new Date().toISOString()}]})); await sendPhoto(loadId,id,url); toast('Fotografia guardada com a carga.'); } catch (x) { toast((x as Error).message || 'Não foi possível guardar a fotografia.'); } }}/></label>;
}
function Proofs({load}: {load: Load}) {
  const map = new Map(useData(d => d.goods).map(g => [g.id,g.name])), done = load.stops.filter(s => s.proof), at = (iso?: string) => iso ? new Date(iso).toLocaleTimeString('pt-PT',{hour:'2-digit',minute:'2-digit'}) : '';
  if (!done.length) return null;
  return <section className="page-section"><h2>Provas de entrega</h2>{done.map(s => <article className="proof" key={s.id}><header><span><strong>{s.name}</strong><small>{s.proof!.by ? `Recebido por ${s.proof!.by}, das ${at(s.arrived)} às ${at(s.left)}` : `Não entregue, às ${at(s.left)}`}</small></span><Badge tone={!s.proof!.by ? 'red' : s.proof!.issues.length ? 'amber' : 'green'}>{!s.proof!.by ? 'Por entregar' : s.proof!.issues.length ? 'Com problemas' : 'Entregue'}</Badge></header>
    {s.proof!.note && <p>{s.proof!.note}</p>}{s.proof!.by && s.proof!.issues.length > 0 && <ul>{s.proof!.issues.map(i => <li key={i.lineId}>{i.qty} × {map.get(load.lines.find(l => l.id === i.lineId)?.goodsId ?? '')}: {i.why}</li>)}</ul>}
    {(s.proof!.signature || s.proof!.photos.length > 0) && <div className="photo-grid">{s.proof!.signature && <Photo id={s.proof!.signature} label="Assinatura"/>}{s.proof!.photos.map(p => <Photo key={p} id={p} label="Fotografia da entrega"/>)}</div>}</article>)}</section>;
}
function Record({load}: {load: Load}) {
  const {vehicles,settings,expenses,checks} = useData(d => d), {office} = useRole(), v = vehicles.find(x => x.id === load.vehicleId), one = v && trueCost(load,v,settings[0],expenses), save_ = v && saving(load,v,settings[0]), check = checks.filter(c => c.loadId === load.id).at(-1);
  return <><Proofs load={load}/>{load.from && <p className="state-caption">Continua a carga <a href={'#carga-' + load.from}>{getData().loads.find(l => l.id === load.from)?.number ?? 'de origem'}</a>, que parou a meio.</p>}
    <section className="page-section"><div className="section-heading"><h2>Conferir pela porta</h2>{load.seen && <Badge tone={load.seen.wrong.length ? 'red' : 'green'}>{load.seen.wrong.length ? 'Com diferenças' : 'Conferida'}</Badge>}</div><p className="muted">{seenText(load)}.</p><div className="record-buttons"><Btn icon="Camera" disabled={!load.plan?.placed.length} onClick={() => openDoor(load.id)} data-testid="door-photo">{load.seen ? 'Ver ou repetir' : 'Comparar com o plano'}</Btn></div>{check && <p className="muted">Veículo verificado {check.by && `por ${check.by} `}em {new Date(check.at).toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}{check.items.some(i => i.grade !== 'ok') && `, com ${plural(check.items.filter(i => i.grade !== 'ok').length,'reparo','reparos')}`}.</p>}</section><section className="page-section"><h2>Prova de carga</h2><p className="muted">Fotografe a carga arrumada antes de fechar a porta. Serve de prova se houver reclamações.</p>{load.photos.length > 0 && <div className="photo-grid">{load.photos.map(p => <Photo key={p.id} id={p.id} onRemove={() => confirm({title:'Eliminar esta fotografia?',text:'Deixa de haver esta prova da carga.',label:'Eliminar fotografia',tone:'danger',run:() => patchLoad(load.id,l => ({photos:l.photos.filter(x => x.id !== p.id)}))})}/>)}</div>}<div className="record-buttons"><PhotoButton loadId={load.id}/></div></section>
    {office && <section className="page-section"><h2>Custo e poupança</h2><div className="form-grid"><Num label="Distância total" unit="km" value={load.km} onValue={km => patchLoad(load.id,{km:km ?? 0})}/><Num label="Quilómetros reais" unit="km" max={3000} blank value={load.realKm ?? null} onValue={realKm => patchLoad(load.id,{realKm})}/><Num label="Viagens que fazia antes" max={99} value={load.before} onValue={n => patchLoad(load.id,{before:n ?? 0})} hint="Para esta mesma mercadoria."/></div>
      {one && one.total > 0 && <dl className="fact-list"><div><dt>Combustível</dt><dd>{n1(one.litres)} L, {euro(one.fuel)}</dd></div><div><dt>Desgaste e seguro</dt><dd>{euro(one.wear)}</dd></div>{one.crew > 0 && <div><dt>Motorista</dt><dd>{euro(one.crew)}</dd></div>}{one.list.filter(e => e.kind !== 'fuel').map(e => <div key={e.id}><dt>{spentName(e.kind)}</dt><dd>{euro(e.amount)}</dd></div>)}<div className="is-total"><dt>Custo da viagem</dt><dd>{euro(one.total)}</dd></div><div><dt>CO₂</dt><dd>{n1(one.co2)} kg</dd></div>{save_ && save_.trips > 0 && <div className="is-total"><dt>Poupança com {plural(save_.trips,'viagem evitada','viagens evitadas')}</dt><dd>{euro(save_.euros)}</dd></div>}</dl>}<div className="record-buttons"><Btn icon="Plus" onClick={() => addExpense(load,'toll')} data-testid="load-expense">Juntar despesa</Btn></div><p className="field-help">{one?.real.fuel ? 'Usa o consumo medido entre depósitos cheios' : 'Usa o consumo da ficha do veículo'}{one?.real.price ? ' e o preço pago nos últimos abastecimentos.' : ' e o preço de Definições.'}</p></section>}</>;
}
