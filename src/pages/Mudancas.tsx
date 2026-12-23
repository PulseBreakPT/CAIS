// Orçamento de mudanças: a lista de mobília dá o volume, o veículo certo e o preço.
import {useEffect, useMemo, useState} from 'react';
import {ask} from '../cargo/client';
import {movePrice} from '../cargo/costs';
import {quotePdf} from '../cargo/pdf';
import type {Fit} from '../cargo/solve';
import {go} from '../data/router';
import {COLORS, TEMPLATES} from '../data/seed';
import {copy, decode, encode, linkTo} from '../data/share';
import {getData, newLoad, save, SETTINGS, today, uid, useData} from '../data/store';
import {pop, toast} from '../ui/dialogs';
import {Btn, dims, euro, Field, Heading, Icon, m3, n0, n1, Num, plural, Stepper} from '../ui/kit';
import {ShareLink} from './CargoTools';
import {newGoods} from './GoodsForm';

const FURNITURE = TEMPLATES[2].items, volume = (x: {l: number; w: number; h: number}) => x.l * x.w * x.h / 1e6;
type Own = {id: string; name: string; l: number; w: number; h: number; weight: number};
interface List { qty: Record<string,number>; own: Own[]; customer: string; from: string; to: string; km: number; floors: number }
const EMPTY: List = {qty:{},own:[],customer:'',from:'',to:'',km:20,floors:0};
const rows = (l: List) => [...FURNITURE.map((f,i) => ({...f,id:'f' + i})),...l.own.map(o => ({...FURNITURE[0],kind:'caixa' as const,turn:true,tip:false,fragile:false,maxTop:null,color:COLORS[6],...o}))].map(x => ({...x,qty:l.qty[x.id] ?? 0})).filter(x => x.qty > 0);
function OwnItem({onAdd}: {onAdd: (o: Own) => void}) {
  const [o,setO] = useState<{name: string; l: number | null; w: number | null; h: number | null; weight: number | null}>({name:'',l:null,w:null,h:null,weight:null}), ok = o.name.trim() && [o.l,o.w,o.h,o.weight].every(n => n && n > 0);
  return <details className="own-item"><summary><Icon name="Plus"/>Outra peça<Icon name="ChevronDown" size={16}/></summary><Field label="Nome" value={o.name} maxLength={60} onChange={e => setO({...o,name:e.target.value})}/><div className="size-grid"><Num blank label="Comprimento" unit="cm" max={600} value={o.l} onValue={l => setO({...o,l})}/><Num blank label="Largura" unit="cm" max={300} value={o.w} onValue={w => setO({...o,w})}/><Num blank label="Altura" unit="cm" max={300} value={o.h} onValue={h => setO({...o,h})}/><Num blank label="Peso" unit="kg" max={2000} value={o.weight} onValue={weight => setO({...o,weight})}/></div><Btn icon="Plus" disabled={!ok} onClick={() => { onAdd({...o as Own,id:'o' + uid(),name:o.name.trim()}); setO({name:'',l:null,w:null,h:null,weight:null}); }}>Juntar à lista</Btn></details>;
}
function Furniture({list, put}: {list: List; put: (m: Partial<List>) => void}) {
  const all = [...FURNITURE.map((f,i) => ({...f,id:'f' + i})),...list.own];
  return <section className="page-section"><h2>O que é para levar</h2><ul className="furniture">{all.map(f => <li key={f.id} className={list.qty[f.id] ? 'is-in' : ''}><span><strong>{f.name}</strong><small>{dims(f)}</small></span><Stepper label={f.name} value={list.qty[f.id] ?? 0} onValue={n => put({qty:{...list.qty,[f.id]:n}})}/></li>)}</ul><OwnItem onAdd={o => put({own:[...list.own,o],qty:{...list.qty,[o.id]:1}})}/></section>;
}
export function Mudancas({code}: {code?: string}) {
  const {vehicles,settings} = useData(d => d), rates = settings[0] ?? SETTINGS, [list,setList] = useState<List>(EMPTY), [fits,setFits] = useState<{fits: Fit[]; trips: {vehicleId: string}[] | null} | null>(null), put = (m: Partial<List>) => setList(x => ({...x,...m}));
  useEffect(() => { if (code) decode<List>(code).then(l => { setList({...EMPTY,...l}); toast('Lista do cliente aberta.'); history.replaceState(null,'','#mudancas'); }).catch(() => toast('A lista desta ligação não abriu.')); },[code]);
  const items = useMemo(() => rows(list),[list]), total = items.reduce((s,x) => s + volume(x) * x.qty,0), count = items.reduce((s,x) => s + x.qty,0), sorted = useMemo(() => [...vehicles].sort((a,b) => a.l * a.w * a.h - b.l * b.w * b.h),[vehicles]);
  const make = () => { const goods = items.map(({id,qty,...g}) => { void qty; return newGoods({...g,id:'m' + id}); }), stop = uid(); return {goods,load:newLoad({name:list.customer ? `Mudança de ${list.customer}` : 'Mudança',km:list.km,stops:[{id:stop,name:list.to || 'Casa nova',address:''}],lines:items.map(x => ({id:uid(),goodsId:'m' + x.id,qty:x.qty,stopId:stop}))})}; };
  useEffect(() => {
    setFits(null);
    if (!count) return;
    let on = true;
    const t = setTimeout(async () => { try { const {goods,load} = make(), f = await ask({type:'compare',load,vehicles:sorted,goods}), trips = f.some(x => !x.left) ? null : (await ask({type:'split',load,vehicles:sorted,goods})).trips; if (on) setFits({fits:f,trips}); } catch (e) { toast((e as Error).message); } },450);
    return () => { on = false; clearTimeout(t); };
  },[items,sorted]); // eslint-disable-line
  const best = fits?.fits.find(f => !f.left), vehicle = vehicles.find(v => v.id === (best?.vehicleId ?? fits?.trips?.[0]?.vehicleId)), trips = best ? 1 : fits?.trips?.length ?? 1, price = movePrice(total,list.km * trips,list.floors,rates);
  const create = () => {
    const {goods,load} = make(), known = getData().goods, ids = new Map<string,string>();
    for (const g of goods) { const same = known.find(k => k.name === g.name && k.l === g.l && k.w === g.w && k.h === g.h), id = same?.id ?? uid(); ids.set(g.id,id); if (!same) save('goods',{...g,id}); }
    save('loads',{...load,vehicleId:vehicle?.id ?? load.vehicleId,lines:load.lines.map(l => ({...l,goodsId:ids.get(l.goodsId)!}))}); go('carga-' + load.id);
  };
  return <main id="main" data-page="mudancas"><Heading title="Mudanças" scene="encomendas" note="Liste a mobília e receba o volume, a carrinha certa e um preço." actions={<Btn icon="Send" onClick={() => pop('Pedir a lista ao cliente',<ShareLink title="Lista de mudança" note="O cliente abre a ligação, marca a mobília e devolve-lhe outra ligação já com a lista. Não precisa de conta e não vê os seus preços." make={async () => linkTo('lista-' + await encode({company:rates.company}))}/>)}>Pedir lista ao cliente</Btn>}/>
    <div className="cargo-layout is-quote"><Furniture list={list} put={put}/><div className="cargo-side">
      <section className="page-section"><h2>Mudança</h2><Field label="Cliente" value={list.customer} maxLength={80} onChange={e => put({customer:e.target.value})}/><div className="form-grid"><Field label="De" value={list.from} maxLength={80} onChange={e => put({from:e.target.value})}/><Field label="Para" value={list.to} maxLength={80} onChange={e => put({to:e.target.value})}/></div><div className="form-grid"><Num label="Distância por viagem" unit="km" value={list.km} onValue={km => put({km:km ?? 0})}/><Num label="Andares sem elevador" max={60} value={list.floors} onValue={n => put({floors:n ?? 0})} hint="Somando as duas casas."/></div></section>
      <section className="page-section quote-card" aria-live="polite"><div className="quote-volume"><b>{n1(total)}<small>m³</small></b><span>{plural(count,'peça','peças')}</span></div>
        {count > 0 && (fits ? vehicle ? <p className="quote-vehicle"><Icon name="Truck"/><span><strong>{vehicle.name}{trips > 1 && `, ${trips} viagens`}</strong><small>{best ? `Vai tudo de uma vez, com ${n0(best.volumePct)}% ocupado` : 'Nenhum veículo leva tudo numa viagem'}</small></span></p> : <p className="form-error">Há peças que não cabem em nenhum dos seus veículos.</p> : <p className="waiting"><span className="spinner"/>A experimentar as carrinhas…</p>)}
        <dl className="fact-list">{price.lines.map(l => <div key={l.name}><dt>{l.name}</dt><dd>{euro(l.value)}</dd></div>)}<div><dt>IVA ({n0(rates.vat)}%)</dt><dd>{euro(price.vat)}</dd></div><div className="is-total"><dt>Total</dt><dd>{euro(price.total)}</dd></div></dl>
        <p className="field-help">Os preços por m³, km e andar são seus: mude-os em <a href="#definicoes">Definições</a>.</p>
        <div className="record-buttons"><Btn icon="Printer" disabled={!count || !vehicle} onClick={() => quotePdf({customer:list.customer,date:today(),from:list.from,to:list.to,items:items.map(x => ({name:x.name,qty:x.qty,m3:volume(x)})),m3:total,vehicle:vehicle!.name,trips,lines:price.lines,net:price.net,vat:price.vat,vatRate:rates.vat,total:price.total,company:rates.company,contact:rates.contact})}>PDF</Btn><Btn look="primary" icon="Truck" disabled={!count || !vehicle} onClick={create} data-testid="quote-load">Criar carga</Btn></div></section></div></div></main>;
}
// Página do cliente: só a lista, sem preços e sem acesso à aplicação.
export function ListaCliente({code}: {code: string}) {
  const [list,setList] = useState<List>(EMPTY), [company,setCompany] = useState(''), put = (m: Partial<List>) => setList(x => ({...x,...m})), count = Object.values(list.qty).reduce((a,b) => a + b,0), total = rows(list).reduce((s,x) => s + volume(x) * x.qty,0);
  useEffect(() => { decode<{company: string}>(code).then(d => setCompany(String(d.company ?? ''))).catch(() => {}); },[code]);
  const send = async () => { const url = linkTo('mudancas-' + await encode(list)), text = `Lista da mudança${list.customer ? ' de ' + list.customer : ''}`; if (navigator.share) navigator.share({title:text,url}).catch(() => {}); else toast(await copy(url) ? 'Ligação copiada. Envie-a a quem lhe pediu a lista.' : 'O navegador não deixou copiar.'); };
  return <main id="main" className="public-page"><Heading title="A sua mudança" note={`Marque o que é para levar${company ? ` e devolva a lista a ${company}` : ''}.`} scene="encomendas"/>
    <section className="page-section"><div className="form-grid"><Field label="O seu nome" value={list.customer} maxLength={80} onChange={e => put({customer:e.target.value})}/><Field label="De (localidade)" value={list.from} maxLength={80} onChange={e => put({from:e.target.value})}/><Field label="Para (localidade)" value={list.to} maxLength={80} onChange={e => put({to:e.target.value})}/><Num label="Andares sem elevador" max={60} value={list.floors} onValue={n => put({floors:n ?? 0})} hint="Somando as duas casas."/></div></section>
    <Furniture list={list} put={put}/><div className="public-bar"><span><b>{m3(total)}</b> em {plural(count,'peça','peças')}</span><Btn look="primary" icon="Send" disabled={!count} onClick={send}>Enviar lista</Btn></div></main>;
}
