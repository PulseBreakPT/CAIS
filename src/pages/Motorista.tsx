// Modo motorista: uma paragem de cada vez. O que tirar, onde está, o que recolher e a prova de entrega.
import {useEffect, useMemo, useState} from 'react';
import {adrOf} from '../cargo/adr';
import {deckOf, hasTrailer, onDeck} from '../cargo/decks';
import {placeNotes, placeOf} from '../cargo/places';
import {fitted, groups, where} from '../cargo/plan';
import {readSpot} from '../cargo/route';
import type {Load, Placed, Proof, Stop} from '../cargo/types';
import {sendPhoto} from '../data/cloud';
import {go} from '../data/router';
import {getData, moveLoad, patchLoad, save, shrinkPhoto, tinyPhoto, today, uid, useData} from '../data/store';
import {close, confirm, Form, pop, toast} from '../ui/dialogs';
import {Badge, Btn, dateLabel, dims, Empty, Field, Heading, Icon, IconBtn, n0, Num, plural, Segments, Stepper} from '../ui/kit';
import {Stage} from '../view/Stage';
import {SignaturePad} from './Assinar';
import {useRole} from '../data/role';
import {addExpense} from './Despesas';
import {DeckPick, STATES, stopColor} from './shared';
import {depart} from './Verificar';
import {AlertSwitch} from './Servico';
import {startShare, stopShare, useShare, wasSharing} from '../data/gps';
import {useCloud} from '../data/cloud';

type Issue = Proof['issues'][number];
const WHY: [Issue['why'],string][] = [['falta','Faltou'],['danificado','Danificado'],['recusado','Recusado']];
const fresh = (id: string) => getData().loads.find(l => l.id === id)!;
const change = (id: string, stop: string, more: Partial<Stop>) => patchLoad(id,l => ({stops:l.stops.map(s => s.id === stop ? {...s,...more} : s)}));
const clock = (iso?: string) => iso ? new Date(iso).toLocaleTimeString('pt-PT',{hour:'2-digit',minute:'2-digit'}) : '';

function Problem({name, max, issue, pick, onValue}: {name: string; max: number; issue?: Issue; pick: boolean; onValue: (qty: number, why: Issue['why']) => void}) {
  const [qty,setQty] = useState(issue?.qty ?? max), [why,setWhy] = useState<Issue['why']>(issue?.why ?? 'falta');
  return <Form label="Guardar" onSubmit={() => { onValue(qty,why); close(); }}><p className="paragraph">{name}</p><Segments label="O que se passou" value={why} onValue={setWhy} items={WHY}/><div className="quantity-row"><span>Quantos volumes</span><Stepper label="Volumes com problema" max={max} value={qty} onValue={setQty}/></div><p className="field-help">{pick ? 'O que falta ou é recusado não entra no armazém.' : 'O que for recusado volta ao armazém quando terminar a volta.'}</p></Form>;
}
function Deliver({load, stop, issues, pallets, onDone}: {load: Load; stop: Stop; issues: Issue[]; pallets: number; onDone: () => void}) {
  const [by,setBy] = useState(''), [sign,setSign] = useState(''), [strokes,setStrokes] = useState(''), [photos,setPhotos] = useState<string[]>([]), [note,setNote] = useState(''), [out,setOut] = useState<number | null>(pallets), [back,setBack] = useState<number | null>(0);
  const shoot = async (f?: File) => { if (!f) return; try { const url = await shrinkPhoto(f); setPhotos(p => [...p,url]); } catch { toast('Não foi possível ler a fotografia.'); } };
  return <Form label="Concluir entrega" onSubmit={async () => {
    if (!by.trim()) return 'Escreva o nome de quem recebeu.';
    if (!sign && !photos.length) return 'Falta a assinatura ou uma fotografia.';
    const store = async (url: string) => { const id = uid() + uid(); await sendPhoto(load.id,id,url); return id; }, now = new Date().toISOString();
    const signature = sign ? await store(sign) : '', ids: string[] = []; for (const p of photos) ids.push(await store(p));
    // O WoobzY só guarda fotografias pequenas: segue uma cópia reduzida da primeira.
    if (ids[0] && stop.orderId?.startsWith('p-woobzy-')) await sendPhoto(load.id,ids[0] + '-p',await tinyPhoto(photos[0]));
    change(load.id,stop.id,{arrived:stop.arrived ?? now,left:now,proof:{at:now,by:by.trim(),signature,...(strokes ? {strokes} : {}),photos:ids,note:note.trim(),issues}});
    if (out || back) save('swaps',{id:uid(),at:now,name:stop.name,type:'Europalete',out:out ?? 0,back:back ?? 0,by:load.driver,note:'',loadId:load.id});
    close(); toast(`Entrega em ${stop.name} concluída.`); onDone();
  }}>
    <Field label="Quem recebeu" required value={by} maxLength={80} autoComplete="off" onChange={e => setBy(e.target.value)} data-testid="receiver"/>
    <SignaturePad onValue={(url,lines) => { setSign(url); setStrokes(lines); }}/>
    {photos.length > 0 && <div className="photo-grid">{photos.map((p,i) => <figure key={i}><img src={p} alt={`Fotografia ${i + 1} da entrega`}/><IconBtn icon="Trash2" label={`Eliminar fotografia ${i + 1}`} onClick={() => setPhotos(photos.filter((_,k) => k !== i))}/></figure>)}</div>}
    <label className="btn secondary photo-btn"><Icon name="Camera"/>{photos.length ? 'Juntar fotografia' : 'Fotografar a entrega'}<input className="sr-only" type="file" accept="image/*" capture="environment" onChange={e => { shoot(e.target.files?.[0]); e.target.value = ''; }}/></label>
    <div className="form-grid"><Num label="Paletes que ficam cá" max={99} value={out} onValue={setOut}/><Num label="Paletes vazias que trago" max={99} value={back} onValue={setBack}/></div>
    <Field label="Nota" value={note} maxLength={300} onChange={e => setNote(e.target.value)}/>
  </Form>;
}
function Finish({load}: {load: Load}) {
  const v = useData(d => d.vehicles.find(x => x.id === load.vehicleId)), [km,setKm] = useState<number | null>(load.realKm ?? null), [odo,setOdo] = useState<number | null>(null);
  return <Form label="Terminar volta" onSubmit={() => {
    if (odo && v?.odo && odo < v.odo) return `O conta-quilómetros marcava ${n0(v.odo)} km. Confirme o número.`;
    const real = km ?? (odo && v?.odo ? odo - v.odo : null);
    if (v && odo) save('vehicles',{...v,odo}); else if (v?.odo && real) save('vehicles',{...v,odo:v.odo + real});
    stopShare(); moveLoad(fresh(load.id),'done',{realKm:real}); close(); toast('Volta terminada. Bom trabalho.'); go('motorista');
  }}><p className="paragraph">Os quilómetros são opcionais, mas acertam os custos e as próximas previsões.</p><div className="form-grid"><Num label="Quilómetros feitos" unit="km" max={3000} blank value={km} onValue={setKm} hint={load.km ? `Previstos: ${n0(load.km)} km.` : undefined}/><Num label="Conta-quilómetros" unit="km" max={3000000} blank value={odo} onValue={setOdo} hint={v?.odo ? `Último: ${n0(v.odo)} km.` : undefined}/></div></Form>;
}
export function Motorista({id}: {id: string}) {
  const {loads,vehicles,goods,places} = useData(d => d), [side,setSide] = useState<0 | 1 | null>(null), load = loads.find(l => l.id === id), raw = vehicles.find(v => v.id === load?.vehicleId), v = raw && load ? fitted(raw,load) : raw;
  const [ticked,setTicked] = useState<string[]>([]), [issues,setIssues] = useState<Issue[]>([]), [turn,setTurn] = useState(0), at = load ? load.stops.findIndex(s => !s.proof) : -1, stop = load?.stops[at], map = useMemo(() => new Map(goods.map(g => [g.id,g])),[goods]);
  useEffect(() => { setTicked([]); setIssues([]); setSide(null); },[stop?.id]);
  useEffect(() => { const t = setTimeout(() => scrollTo(0,0),60); return () => clearTimeout(t); },[stop?.id,load?.state]);
  const failed = (i: number) => Boolean(load?.stops[i]?.proof && !load.stops[i].proof!.by);
  // O que segue a bordo: o que ainda não saiu, o que não se conseguiu entregar e o que já se recolheu.
  const aboard = useMemo(() => { if (!load?.plan) return []; const done = new Set(load.stops.filter(s => s.proof?.by).map(s => s.id)); const refused = (b: Placed) => { const i = b.key.lastIndexOf('-'), line = b.key.slice(0,i), x = load.stops[b.stop]?.proof?.issues.find(q => q.lineId === line && q.why === 'recusado'); if (!x) return false; return load.plan!.placed.filter(o => o.key.startsWith(line + '-')).slice(-x.qty).includes(b); };
    return [...load.plan.placed.filter(b => at >= 0 && b.stop >= at || failed(b.stop) || refused(b)),...(load.plan.stages ?? []).filter(s => done.has(s.stopId)).flatMap(s => s.placed)]; },[load,at]); // eslint-disable-line
  if (!id) return <List/>;
  if (!load || !v || load.state === 'done') return <main id="main" className="loader"><Empty icon="Truck" title={load?.state === 'done' ? 'Volta terminada' : 'Volta não encontrada'} text="Escolha outra volta na lista."><Btn onClick={() => go('motorista')}>Ver voltas</Btn></Empty></main>;
  const picks = stop ? load.plan?.stages?.find(s => s.stopId === stop.id) : undefined, lines = stop ? load.lines.filter(l => l.stopId === stop.id) : [], going = (key: string) => Number(key.slice(key.lastIndexOf('-') + 1));
  const inside = (lineId: string) => load.plan?.placed.filter(b => b.key.startsWith(lineId + '-') && going(b.key) >= 0) ?? [], show = [...aboard,...(stop?.arrived && picks ? picks.placed : [])];
  const color = (b: {key?: string; stopId?: string; pick?: boolean}) => b.pick ? '#0aac23' : (b as Placed).stopId === stop?.id ? stopColor(at) : '#8a8285';
  // Mostra a caixa onde está o que se tira aqui; dá para espreitar a outra.
  const both = hasTrailer(v), deck: 0 | 1 = both ? side ?? show.find(b => 'stopId' in b && b.stopId === stop?.id)?.deck ?? 0 : 0, box = deckOf(v,deck,show), place = stop && placeOf(places,stop), notes = place ? placeNotes(place) : [], adr = adrOf(load,map);
  const begin = () => confirm({title:'Sair com esta carga?',text:`${plural(load.plan?.placed.length ?? 0,'volume sai','volumes saem')} do armazém. As horas de cada paragem ficam registadas.`,label:'Começar a volta',run:() => depart(fresh(id),() => { moveLoad(fresh(id),'out'); close(); })});
  const finish = () => { const pallets = lines.filter(l => !l.pick && map.get(l.goodsId)?.kind === 'palete').reduce((n,l) => n + inside(l.id).length,0); pop(`Entrega em ${stop!.name}`,<Deliver load={load} stop={stop!} issues={issues} pallets={pallets} onDone={() => { setTurn(t => t + 1); scrollTo(0,0); }}/>,'record-dialog'); };
  const cannot = () => { let why = ''; pop('Não foi possível entregar',<Form label="Seguir viagem" onSubmit={() => { if (!why.trim()) return 'Escreva o que aconteceu.'; const now = new Date().toISOString(); change(id,stop!.id,{arrived:stop!.arrived ?? now,left:now,proof:{at:now,by:'',signature:'',photos:[],note:why.trim(),issues:lines.map(l => ({lineId:l.id,qty:l.pick ? l.qty : inside(l.id).length,why:'recusado'}))}}); close(); }}><p className="paragraph">A mercadoria segue a bordo e volta ao armazém no fim da volta.</p><Field label="O que aconteceu" maxLength={200} placeholder="Por exemplo, não estava ninguém" onChange={e => { why = e.target.value; }}/></Form>); };
  const spot = stop && readSpot(stop.address), target = spot ? `${spot.lat},${spot.lon}` : stop?.address.trim();
  return <main id="main" className="loader driver" data-page="motorista">
    <header><IconBtn icon="X" label="Sair do modo motorista" onClick={() => go('motorista')}/><span><strong>{load.name || load.number}</strong><small>{v.name}{v.plate && `, ${v.plate}`}</small></span><b data-testid="driver-count">{at < 0 ? load.stops.length : at + (load.state === 'out' ? 1 : 0)}<small> de {load.stops.length}</small></b><i style={{width:(at < 0 ? 1 : at / load.stops.length) * 100 + '%'}}/></header>
    <div className="driver-view"><Stage vehicle={box} goods={goods} order={onDeck(show,deck)} step={onDeck(show,deck).length} colorOf={color} mark={b => 'pick' in b && b.pick ? 'R' : 'E' + (b.stop + 1)} view="livre" turn={turn} animate={false} label={`${plural(show.length,'volume a bordo','volumes a bordo')}`}/>{both && <DeckPick deck={deck} onValue={setSide}/>}</div>
    <section className="loader-card driver-card">{load.state !== 'out' ? <>
        <div className="driver-stop"><span><small>{dateLabel(load.date)}{load.start && `, saída às ${load.start}`}</small><strong>{plural(load.stops.length,'paragem','paragens')}, {plural(load.plan?.placed.length ?? 0,'volume','volumes')}</strong></span></div>
        <ol className="eta-list">{load.stops.map((s,i) => <li key={s.id}><time>{s.eta ?? ''}</time><b style={{background:stopColor(i)}}>{i + 1}</b><span><strong>{s.name}</strong>{(s.from || s.to) && <small>{s.from && `Das ${s.from} `}{s.to && `até às ${s.to}`}</small>}</span></li>)}</ol>
        {adr?.full && <p className="state-caption" data-tone="amber"><b>Transporte ADR.</b> Leve o documento de transporte, as instruções escritas, o equipamento e o certificado de condutor. Confirme com o conselheiro de segurança.</p>}{load.seen?.wrong.length ? <p className="state-caption" data-tone="red">A carga não está como no plano: {load.seen.note}</p> : null}
        <button type="button" className="loader-done" disabled={!load.plan?.placed.length} onClick={begin} data-testid="driver-start"><Icon name="Truck" size={28}/>Começar a volta</button></>
      : stop ? <><Position load={load}/>
        <div className="driver-stop"><b style={{background:stopColor(at)}}>{at + 1}</b><span><small>{stop.arrived ? `Chegou às ${clock(stop.arrived)}` : stop.eta ? `Previsto às ${stop.eta}` : 'Próxima paragem'}{stop.to && `, recebe até às ${stop.to}`}</small><strong>{stop.name}</strong>{stop.address && <small>{stop.address}</small>}</span></div>
        {stop.note && <p className="state-caption" data-tone="amber">{stop.note}</p>}{notes.length > 0 && <ul className="place-notes" aria-label="Sobre este local">{notes.map(n => <li key={n}><Icon name="MapPin" size={16}/>{n}</li>)}</ul>}
        <div className="loader-tools">{target && <a className="btn secondary" href={'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(target)} target="_blank" rel="noreferrer"><Icon name="Route"/>Abrir no mapa</a>}{stop.phone && <a className="btn secondary" href={'tel:' + stop.phone.replace(/[^\d+]/g,'')}><Icon name="Phone"/>Ligar</a>}<Btn icon="Receipt" onClick={() => addExpense(load)} data-testid="driver-expense">Despesa</Btn><Btn icon="Maximize" onClick={() => setTurn(t => t + 1)}>Centrar</Btn></div>
        {!stop.arrived ? <button type="button" className="loader-done" onClick={() => { change(id,stop.id,{arrived:new Date().toISOString()}); navigator.vibrate?.(30); }} data-testid="arrived"><Icon name="Route" size={28}/>Cheguei</button> : null}
        <h2>Tirar do veículo</h2>
        <ul className="unload-list">{lines.filter(l => !l.pick).map(l => { const boxes = inside(l.id), g = map.get(l.goodsId), issue = issues.find(i => i.lineId === l.id), first = boxes[0], ok = ticked.includes(l.id); return <li key={l.id} data-ok={ok || undefined}><label><input type="checkbox" checked={ok} onChange={() => setTicked(t => ok ? t.filter(x => x !== l.id) : [...t,l.id])}/><span><strong>{boxes.length} × {g?.name}</strong><small>{first ? where(first,aboard,v) : 'Não foi carregado'}{boxes.length > 1 && groups(boxes).length > 0 && ', e os vizinhos da mesma cor'}</small>{issue && <Badge tone="red">{issue.qty} · {WHY.find(w => w[0] === issue.why)![1].toLowerCase()}</Badge>}</span></label><Btn icon="TriangleAlert" onClick={() => pop('Houve um problema',<Problem pick={false} name={g?.name ?? ''} max={boxes.length || l.qty} issue={issue} onValue={(qty,why) => setIssues(x => [...x.filter(i => i.lineId !== l.id),...(qty ? [{lineId:l.id,qty,why}] : [])])}/>)}>Problema</Btn></li>; })}{!lines.some(l => !l.pick) && <li className="muted">Nada para entregar aqui.</li>}</ul>
        {lines.some(l => l.pick) && <><h2>Recolher</h2><ul className="unload-list is-pick">{lines.filter(l => l.pick).map(l => { const g = map.get(l.goodsId), put = picks?.placed.filter(b => b.key.startsWith(l.id + '-')) ?? [], ok = ticked.includes(l.id), issue = issues.find(i => i.lineId === l.id); return <li key={l.id} data-ok={ok || undefined}><label><input type="checkbox" checked={ok} onChange={() => setTicked(t => ok ? t.filter(x => x !== l.id) : [...t,l.id])}/><span><strong>{l.qty} × {g?.name}</strong><small>{put.length ? `Pôr: ${where(put[0],show,v).toLowerCase()}` : g && dims(g)}</small>{put.length < l.qty && <Badge tone="red">Só há lugar para {put.length}</Badge>}{issue && <Badge tone="red">{issue.qty} · {WHY.find(w => w[0] === issue.why)![1].toLowerCase()}</Badge>}</span></label><Btn icon="TriangleAlert" onClick={() => pop('Houve um problema',<Problem pick name={g?.name ?? ''} max={l.qty} issue={issue} onValue={(qty,why) => setIssues(x => [...x.filter(i => i.lineId !== l.id),...(qty ? [{lineId:l.id,qty,why}] : [])])}/>)}>Problema</Btn></li>; })}</ul>{picks?.moves && <p className="state-caption" data-tone="amber">Para arrumar a recolha é preciso desviar carga que ainda segue viagem.</p>}</>}
        {stop.arrived && <button type="button" className="loader-done" onClick={() => lines.every(l => ticked.includes(l.id) || issues.some(i => i.lineId === l.id)) ? finish() : confirm({title:'Falta confirmar volumes',text:'Há linhas por marcar nesta paragem. Quer concluir na mesma?',label:'Concluir',run:finish})} data-testid="deliver"><Icon name="Check" size={28}/>Entregar</button>}
        <Btn look="text-btn" onClick={cannot}>Não foi possível entregar</Btn></>
      : <><Position load={load}/><div className="loader-end"><Icon name="CircleCheck" size={44}/><span><strong>Todas as paragens feitas</strong><small>{aboard.length ? `${plural(aboard.length,'volume volta','volumes voltam')} ao armazém.` : 'O veículo volta vazio.'}</small></span></div><div className="loader-tools"><Btn icon="Receipt" onClick={() => addExpense(load)}>Despesa</Btn></div><button type="button" className="loader-done" onClick={() => pop('Terminar volta',<Finish load={load}/>)} data-testid="driver-end"><Icon name="House" size={28}/>Terminar volta</button></>}
    </section></main>;
}
// A posição só se partilha se o motorista quiser, e só enquanto dura a volta.
function Position({load}: {load: Load}) {
  const cloud = useCloud(), share = useShare(), on = share.loadId === load.id, last = load.stops.every(s => s.proof);
  useEffect(() => { if (cloud.mode === 'in' && load.state === 'out' && !on && wasSharing(load.id)) startShare(load.id); },[cloud.mode,load.id]); // eslint-disable-line
  if (cloud.mode !== 'in' || load.state !== 'out') return null;
  return <div className="share-row" data-on={on || undefined}><Icon name="MapPin"/><span><strong>{on ? 'A partilhar a posição' : 'Partilhar a posição'}</strong><small>{share.error || (on ? share.at ? `Enviada às ${new Date(share.at).toLocaleTimeString('pt-PT',{hour:'2-digit',minute:'2-digit'})}. Deixe este ecrã aberto.` : 'À espera do sinal…' : last ? 'O escritório sabe quando regressa.' : 'Só o escritório vê, e só até ao fim desta volta.')}</small></span><Btn onClick={() => on ? stopShare() : startShare(load.id)} data-testid="share-position">{on ? 'Parar' : 'Partilhar'}</Btn></div>;
}
function List() {
  const {loads,vehicles,drivers} = useData(d => d), {role} = useRole(), [who,setWho] = useState(() => { try { return localStorage.getItem('cais-carga.motorista') ?? ''; } catch { return ''; } }), day = today();
  const pick = (n: string) => { setWho(n); try { localStorage.setItem('cais-carga.motorista',n); } catch { /* só agora */ } }, names = [...new Set([...drivers.map(d => d.name),...loads.map(l => l.driver)].filter(Boolean))], name = role !== 'driver' && names.includes(who) ? who : '';
  const list = loads.filter(l => (l.state === 'out' || l.state === 'ready' || l.state === 'prep' && l.date <= day && l.plan?.placed.length) && (!name || l.driver === name)).sort((a,b) => Number(b.state === 'out') - Number(a.state === 'out') || a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? ''));
  return <main id="main" data-page="voltas"><Heading title="Modo motorista" scene="entregas" note="Escolha a volta. O telemóvel guia uma paragem de cada vez, mesmo sem rede."/>
    {role === 'driver' && <AlertSwitch short/>}
    {role !== 'driver' && names.length > 0 && <div className="lookup"><Segments label="Motorista" value={name} onValue={pick} items={[['','Todos'],...names.slice(0,5).map(n => [n,n] as const)]}/></div>}
    {list.length ? <ul className="run-list">{list.map(l => { const v = vehicles.find(x => x.id === l.vehicleId), next = l.stops.find(s => !s.proof), n = l.stops.filter(s => s.proof).length; return <li key={l.id}><a href={'#motorista-' + l.id} data-testid={'run-' + l.id}><Icon name="Truck" size={26}/><span><strong>{l.name || l.number}</strong><small>{v?.name ?? 'Sem veículo'}{l.driver && ` · ${l.driver}`}</small><small>{dateLabel(l.date)}{l.start && `, ${l.start}`} · {l.state === 'out' ? `${n} de ${l.stops.length} feitas${next ? `, a seguir ${next.name}` : ''}` : plural(l.stops.length,'paragem','paragens')}</small></span><Badge tone={STATES[l.state].tone}>{STATES[l.state].title}</Badge><Icon name="ChevronRight" size={18}/></a></li>; })}</ul>
      : <Empty icon="Truck" title="Sem voltas para fazer" text="As cargas prontas a sair aparecem aqui.">{role !== 'driver' && <Btn onClick={() => go('cargas')}>Ver cargas</Btn>}</Empty>}</main>;
}
