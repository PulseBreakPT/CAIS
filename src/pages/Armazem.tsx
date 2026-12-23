// Armazém: preparar cargas pela ordem certa, contar, ver quem mexeu em quê e paletes por devolver.
import {useMemo, useState} from 'react';
import type {Goods, Move} from '../cargo/types';
import {findGoods, getData, matches, patchLoad, person, namePerson, save, shift, today, uid, useData} from '../data/store';
import {go} from '../data/router';
import {close, confirm, Form, pop, toast} from '../ui/dialogs';
import {Badge, Btn, dateLabel, Empty, Field, Heading, IconBtn, n0, plural, Search, Segments, Select, Stepper} from '../ui/kit';
import {DoorPlan} from './Portas';
import {Lots, usePickLots} from './Lotes';
import {FloorPlan, useLayout, WarehouseMap} from './Planta';
import {Receiving} from './Rececao';
import {tour} from '../cargo/aisles';
import {readCode} from './scan';
import {isOpen, stepsOf, usePending} from './shared';

type Tab = 'recolha' | 'rececao' | 'mapa' | 'portas' | 'lotes' | 'contagem' | 'movimentos' | 'paletes';
const TABS: [Tab,string][] = [['recolha','Recolha'],['rececao','Receção'],['mapa','Mapa'],['portas','Portas'],['lotes','Lotes'],['contagem','Contagem'],['movimentos','Movimentos'],['paletes','Paletes']];
const WHY: Record<Move['why'],string> = {saida:'Saiu numa carga',entrada:'Entrada',contagem:'Contagem',devolucao:'Devolução ou recolha',acerto:'Acerto'};
const natural = (a: string, b: string) => a.localeCompare(b,'pt',{numeric:true});
export function Who() {
  const [name,setName] = useState(person());
  return <Form label="Guardar" onSubmit={() => { if (!name.trim()) return 'Escreva o seu nome.'; namePerson(name); close(); toast('Nome guardado neste aparelho.'); }}><p className="paragraph">Os movimentos do armazém ficam com este nome.</p><Field label="O seu nome" required autoFocus value={name} maxLength={60} onChange={e => setName(e.target.value)}/></Form>;
}
interface Row { goods: Goods; qty: number; first: number; build: boolean }
// Uma linha por artigo, com o número do passo em que entra no veículo. As paletes montadas pedem-se inteiras.
export function pickRows(goods: Goods[], order: {goodsId: string}[]): Row[] {
  const rows = new Map<string,Row>(), map = new Map(goods.map(g => [g.id,g]));
  order.forEach((b,i) => { const g = map.get(b.goodsId); if (!g) return; const r = rows.get(g.id); if (r) r.qty++; else rows.set(g.id,{goods:g,qty:1,first:i + 1,build:Boolean(g.build)}); });
  return [...rows.values()];
}
function Picking() {
  usePending();
  const {loads,vehicles,goods} = useData(d => d), open = loads.filter(l => isOpen(l) && l.plan?.placed.length).sort((a,b) => a.date.localeCompare(b.date)), [id,setId] = useState(''), [by,setBy] = useState<'carga' | 'corredor'>('carga'), load = open.find(l => l.id === id) ?? open[0], v = vehicles.find(x => x.id === load?.vehicleId);
  const rows = useMemo(() => load ? pickRows(goods,stepsOf(load,v)) : [],[load,goods,v]);
  const pick = usePickLots(load), layout = useLayout(), way = useMemo(() => layout && rows.length ? tour(rows.map(r => r.goods.spot),layout) : null,[layout,rows]), turn = new Map(way ? [...way.order,...way.lost].map((k,i) => [rows[k]?.goods.id,i + 1] as const) : []);
  if (!load) return <Empty icon="Package" title="Nada para preparar" text="A lista aparece quando houver uma carga arrumada e por sair."><Btn onClick={() => go('cargas')}>Ver cargas</Btn></Empty>;
  const lots = pick?.uses ?? [], got = (g: string) => load.picked?.[g] ?? 0, put = (g: string, n: number) => patchLoad(load.id,l => ({picked:{...l.picked,[g]:n}})), list = [...rows].sort((a,b) => by === 'carga' ? a.first - b.first : way ? turn.get(a.goods.id)! - turn.get(b.goods.id)! : natural(a.goods.spot || 'zzz',b.goods.spot || 'zzz') || a.first - b.first), total = rows.reduce((s,r) => s + r.qty,0), ready = rows.reduce((s,r) => s + Math.min(r.qty,got(r.goods.id)),0);
  const scan = () => readCode('Recolher mercadoria',code => { const g = findGoods(code), r = g && rows.find(x => x.goods.id === g.id), now = getData().loads.find(l => l.id === load.id)!; if (!g || !r) return {ok:false,title:g ? `${g.name} não vai nesta carga` : 'Código desconhecido',detail:code}; const n = now.picked?.[g.id] ?? 0; if (n >= r.qty) return {ok:false,title:`${g.name} já está completo`,detail:`${r.qty} de ${r.qty}`}; put(g.id,n + 1); return {ok:true,title:g.name,detail:`${n + 1} de ${r.qty}`}; },'Leia cada volume que tira da prateleira.');
  return <><div className="lookup"><Select label="Carga a preparar" value={load.id} onChange={e => setId(e.target.value)} options={open.map(l => [l.id,`${l.number}, ${l.name || 'sem nome'} (${dateLabel(l.date)})`] as const)}/><Segments label="Ordem da lista" value={by} onValue={setBy} items={[['carga','Ordem de carregar'],['corredor',way ? 'Caminho mais curto' : 'Volta ao armazém']]}/><Btn icon="ScanBarcode" onClick={scan}>Ler código</Btn></div>
    {by === 'corredor' && way && layout && way.order.length > 0 && <section className="page-section"><div className="section-heading"><h2>Cerca de {n0(way.metres)} m a andar</h2>{way.lost.length > 0 && <span className="muted">{plural(way.lost.length,'artigo sem lugar na planta','artigos sem lugar na planta')}</span>}</div><FloorPlan layout={layout} goods={[]} path={way.line} label="Caminho para recolher esta carga" marks={new Map(way.order.map((k,i) => [rows[k].goods.spot!,{n:i + 1,ok:got(rows[k].goods.id) >= rows[k].qty}]))}/></section>}
    <section className="page-section"><div className="section-heading"><h2>{ready} de {plural(total,'volume recolhido','volumes recolhidos')}</h2>{ready === total && <Btn look="primary" icon="ListChecks" onClick={() => go('carregar-' + load.id)}>Carregar</Btn>}</div>
      <ul className="pick-rows">{list.map(r => { const n = Math.min(r.qty,got(r.goods.id)), short = !r.build && r.goods.stock < r.qty; return <li key={r.goods.id} data-ok={n === r.qty || undefined}><b className="spot">{r.goods.spot || '—'}</b><span><strong>{by === 'corredor' && way && `${turn.get(r.goods.id)}. `}{r.goods.name}</strong><small>Entra no passo {r.first}{r.goods.code && ` · ${r.goods.code}`}</small>{short && <Badge tone="red">Só há {n0(r.goods.stock)}</Badge>}{r.build && <Badge>Palete montada</Badge>}{lots.filter(u => u.goodsId === r.goods.id).length > 0 && <small className="lot-line">{lots.filter(u => u.goodsId === r.goods.id).map(u => `lote ${u.code}: ${u.qty}`).join(', ')}</small>}</span><em>{n}<small> de {r.qty}</small></em><IconBtn icon={n === r.qty ? 'RotateCcw' : 'Check'} label={n === r.qty ? `Desfazer ${r.goods.name}` : `${r.goods.name}: tudo recolhido`} onClick={() => put(r.goods.id,n === r.qty ? 0 : r.qty)}/></li>; })}</ul>
      <p className="field-help">A «ordem de carregar» põe primeiro o que entra primeiro no veículo. O lugar de cada artigo escreve-se na ficha dele, em Mercadoria.</p></section></>;
}
function Counting() {
  const goods = useData(d => d.goods).filter(g => !g.build), [counts,setCounts] = useState<Record<string,number>>({}), [q,setQ] = useState(''), seen = Object.keys(counts), diff = seen.map(id => ({g:goods.find(x => x.id === id)!,n:counts[id]})).filter(x => x.g && x.n !== x.g.stock);
  const set = (id: string, n: number) => setCounts(c => ({...c,[id]:n})), list = [...goods].filter(g => q ? matches(q,g.name,g.code,g.spot) : true).sort((a,b) => Number(b.id in counts) - Number(a.id in counts) || natural(a.spot || 'zzz',b.spot || 'zzz') || a.name.localeCompare(b.name,'pt'));
  const scan = () => readCode('Contar mercadoria',code => { const g = findGoods(code); if (!g) return {ok:false,title:'Código desconhecido',detail:code}; setCounts(c => ({...c,[g.id]:(c[g.id] ?? 0) + 1})); return {ok:true,title:g.name,detail:'Mais uma unidade contada'}; },'Cada leitura conta uma unidade.');
  const accept = () => confirm({title:'Acertar o armazém?',text:`${plural(diff.length,'artigo muda','artigos mudam')} para o que contou. A diferença fica nos movimentos.`,label:'Acertar',run:() => { diff.forEach(({g,n}) => shift(g.id,n - (getData().goods.find(x => x.id === g.id)?.stock ?? g.stock),'contagem')); setCounts({}); toast('Armazém acertado.'); }});
  return <><div className="lookup"><Search value={q} onValue={setQ} label="Procurar artigo" placeholder="Nome, código ou lugar"/><Btn icon="ScanBarcode" onClick={scan}>Contar com a câmara</Btn></div>
    <section className="page-section"><div className="section-heading"><h2>{seen.length ? `${plural(seen.length,'artigo contado','artigos contados')}, ${plural(diff.length,'diferença','diferenças')}` : 'Contagem nova'}</h2>{seen.length > 0 && <span className="record-buttons"><Btn onClick={() => setCounts({})}>Limpar</Btn><Btn look="primary" icon="Check" disabled={!diff.length} onClick={accept} data-testid="accept-count">Acertar armazém</Btn></span>}</div>
      <ul className="pick-rows">{list.map(g => { const n = counts[g.id], d = n === undefined ? 0 : n - g.stock; return <li key={g.id} data-ok={n !== undefined && !d || undefined}><b className="spot">{g.spot || '—'}</b><span><strong>{g.name}</strong><small>No sistema: {n0(g.stock)}</small>{n !== undefined && d !== 0 && <Badge tone={d < 0 ? 'red' : 'amber'}>{d > 0 ? '+' : '−'}{n0(Math.abs(d))}</Badge>}</span>{n === undefined ? <Btn onClick={() => set(g.id,Math.max(0,g.stock))}>Contar</Btn> : <Stepper label={`Contados: ${g.name}`} max={99999} value={n} onValue={x => set(g.id,x)}/>}</li>; })}</ul></section></>;
}
function Entry() {
  const goods = useData(d => d.goods).filter(g => !g.build), [id,setId] = useState(goods[0]?.id ?? ''), [n,setN] = useState(1), [note,setNote] = useState(''), [way,setWay] = useState<'in' | 'out'>('in');
  return <Form label="Registar" onSubmit={() => { if (!id) return 'Escolha um artigo.'; if (n < 1) return 'Indique a quantidade.'; if (way === 'out' && !note.trim()) return 'Escreva o motivo da saída.'; shift(id,way === 'in' ? n : -n,way === 'in' ? 'entrada' : 'acerto',note.trim()); close(); toast('Movimento registado.'); }}>
    <Segments label="Tipo" value={way} onValue={setWay} items={[['in','Entrada'],['out','Saída sem carga']]}/><Select label="Artigo" value={id} onChange={e => setId(e.target.value)} options={goods.map(g => [g.id,g.name] as const)}/><div className="quantity-row"><span>Quantidade</span><Stepper label="Quantidade" min={1} max={9999} value={n} onValue={setN}/></div><Field label={way === 'in' ? 'Nota (opcional)' : 'Motivo'} value={note} maxLength={120} onChange={e => setNote(e.target.value)}/></Form>;
}
function Moves() {
  const {moves,goods} = useData(d => d), [q,setQ] = useState(''), map = new Map(goods.map(g => [g.id,g.name])), list = moves.filter(m => matches(q,map.get(m.goodsId),m.by,m.note,WHY[m.why])).sort((a,b) => b.at.localeCompare(a.at)), name = person();
  return <><div className="lookup"><Search value={q} onValue={setQ} label="Procurar movimentos" placeholder="Artigo, pessoa ou carga"/><Btn icon="Plus" onClick={() => pop('Novo movimento',<Entry/>)}>Registar movimento</Btn><Btn icon="User" onClick={() => pop('Quem está a usar',<Who/>)}>{name || 'Dizer quem sou'}</Btn></div>
    {list.length ? <section className="page-section"><ul className="move-list">{list.slice(0,200).map(m => <li key={m.id}><time>{new Date(m.at).toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time><span><strong>{map.get(m.goodsId) ?? 'Artigo eliminado'}</strong><small>{WHY[m.why]}{m.note && ` · ${m.note}`}{m.by && ` · ${m.by}`}</small></span><b data-tone={m.delta < 0 ? 'red' : 'green'}>{m.delta > 0 ? '+' : '−'}{n0(Math.abs(m.delta))}</b><small>ficam {n0(m.after)}</small></li>)}</ul>{list.length > 200 && <p className="muted">Mostram-se os 200 mais recentes de {n0(list.length)}.</p>}</section> : <Empty icon="Layers" title={q ? 'Sem resultados' : 'Ainda sem movimentos'} text={q ? 'Experimente outra palavra.' : 'Saídas, devoluções, contagens e acertos ficam aqui, com quem os fez.'}/>}</>;
}
function SwapForm({name}: {name?: string}) {
  const [who,setWho] = useState(name ?? ''), [type,setType] = useState('Europalete'), [out,setOut] = useState(0), [back,setBack] = useState(name ? 1 : 0), [note,setNote] = useState('');
  return <Form label="Registar" onSubmit={() => { if (!who.trim()) return 'Indique o cliente.'; if (!out && !back) return 'Indique quantas ficaram ou voltaram.'; save('swaps',{id:uid(),at:new Date().toISOString(),name:who.trim(),type,out,back,by:person(),note:note.trim()}); close(); toast('Troca registada.'); }}>
    <div className="form-grid"><Field label="Cliente ou local" required value={who} maxLength={80} onChange={e => setWho(e.target.value)}/><Select label="Tipo de palete" value={type} onChange={e => setType(e.target.value)} options={[['Europalete','Europalete'],['Palete de aluguer','Palete de aluguer'],['Palete industrial','Palete industrial'],['Caixa ou grade','Caixa ou grade']]}/></div>
    <div className="quantity-row"><span>Ficaram no cliente</span><Stepper label="Ficaram" value={out} onValue={setOut}/></div><div className="quantity-row"><span>Voltaram</span><Stepper label="Voltaram" value={back} onValue={setBack}/></div><Field label="Nota" value={note} maxLength={120} onChange={e => setNote(e.target.value)}/></Form>;
}
export function debts(swaps: {name: string; type: string; out: number; back: number; at: string}[]) {
  const rows = new Map<string,{name: string; type: string; owed: number; out: number; back: number; last: string}>();
  for (const s of swaps) { const k = s.name.trim().toLowerCase() + '|' + s.type, r = rows.get(k) ?? {name:s.name.trim(),type:s.type,owed:0,out:0,back:0,last:''}; r.out += s.out; r.back += s.back; r.owed += s.out - s.back; if (s.at > r.last) r.last = s.at; rows.set(k,r); }
  return [...rows.values()].sort((a,b) => b.owed - a.owed);
}
function Pallets() {
  const swaps = useData(d => d.swaps), list = debts(swaps), owed = list.reduce((s,r) => s + Math.max(0,r.owed),0);
  return <><div className="lookup"><p className="state-caption">{owed ? <><b>{plural(owed,'palete','paletes')}</b> por devolver.</> : 'Ninguém deve paletes.'}</p><Btn icon="Plus" onClick={() => pop('Registar troca de paletes',<SwapForm/>)}>Registar troca</Btn></div>
    {list.length ? <section className="page-section"><ul className="move-list is-debt">{list.map(r => <li key={r.name + r.type}><span><strong>{r.name}</strong><small>{r.type} · ficaram {n0(r.out)}, voltaram {n0(r.back)} · última em {new Date(r.last).toLocaleDateString('pt-PT')}</small></span><b data-tone={r.owed > 0 ? 'red' : 'green'}>{r.owed > 0 ? n0(r.owed) : r.owed < 0 ? `+${n0(-r.owed)}` : '0'}</b><Btn onClick={() => pop('Registar troca de paletes',<SwapForm name={r.name}/>)}>Registar</Btn></li>)}</ul></section> : <Empty icon="Layers" title="Ainda sem trocas" text="O motorista regista as paletes que ficam e as que voltam em cada entrega. Também pode registar aqui."/>}</>;
}
export function Armazem({tab}: {tab: string}) {
  const now = TABS.some(t => t[0] === tab) ? tab as Tab : 'recolha', {loads,swaps,receipts} = useData(d => d), coming = receipts.filter(r => !r.done).length, waiting = loads.filter(l => isOpen(l) && l.lines.length && l.date <= today()).length, owed = debts(swaps).reduce((s,r) => s + Math.max(0,r.owed),0);
  return <main id="main" data-page="armazem"><Heading title="Armazém" scene="stock" note="Receber, preparar, contar e saber quem mexeu em quê."
      rail={<div className="flow-tabs" role="group" aria-label="Partes do armazém">{TABS.map(([k,t]) => <button type="button" key={k} aria-pressed={now === k} onClick={() => go('armazem-' + k)}>{t}{k === 'recolha' && waiting > 0 && <b>{waiting}</b>}{k === 'rececao' && coming > 0 && <b>{coming}</b>}{k === 'paletes' && owed > 0 && <b>{owed}</b>}</button>)}</div>}/>
    {now === 'recolha' ? <Picking/> : now === 'rececao' ? <Receiving/> : now === 'mapa' ? <WarehouseMap/> : now === 'portas' ? <DoorPlan/> : now === 'lotes' ? <Lots/> : now === 'contagem' ? <Counting/> : now === 'movimentos' ? <Moves/> : <Pallets/>}</main>;
}
