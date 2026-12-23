// Ferramentas de uma carga: montar paletes, zonas de frio, cintas e dados para a guia de transporte.
import {useMemo, useState} from 'react';
import {ask} from '../cargo/client';
import {PUSHES} from '../cargo/forces';
import {FRICTIONS, lashings, TIE} from '../cargo/lashing';
import {zonesOf} from '../cargo/pack';
import {BASES, bench, contentOf, layersOf, piecesOf, placedOf, type Built} from '../cargo/pallets';
import {guidePdf} from '../cargo/pdf';
import {fitted, goodsMap, TEMP_NAMES, unitsOf} from '../cargo/plan';
import type {Goods, Load, Stop, Temp, Unit, Vehicle, Zone} from '../cargo/types';
import {getData, patchLoad, save, uid, useData} from '../data/store';
import {close, Form, pop, toast} from '../ui/dialogs';
import {Btn, Check, Field, Icon, IconBtn, kg, n0, n1, Num, plural, Select} from '../ui/kit';
import {IsoView} from '../view/IsoView';
import {TEMPS} from './names';

const cm = (n: number) => n0(n) + ' cm';
export function PalletView({pallet, base, goods}: {pallet: {placed: Built['placed']; height: number}; base: {l: number; w: number}; goods: Map<string,Goods>}) {
  const [level,setLevel] = useState<number | null>(null), layers = layersOf(pallet.placed), v = bench(base.l,base.w,Math.max(20,...pallet.placed.map(b => b.z + b.h)),1e5), shown = level === null ? pallet.placed : layers.slice(0,level + 1).flatMap(l => l.boxes);
  return <div className="pallet-view"><IsoView vehicle={v} boxes={shown} colorOf={b => goods.get(b.goodsId ?? '')?.color ?? '#d9a066'}/><ol>{layers.map((l,i) => <li key={i}><button type="button" aria-pressed={level === i} onClick={() => setLevel(level === i ? null : i)}><b>{i + 1}</b><span>{l.items.map(x => `${x.count} × ${x.name}`).join(', ')}</span></button></li>)}</ol></div>;
}
export function MakePallets({load}: {load: Load}) {
  const goods = useData(d => d.goods), map = useMemo(() => goodsMap(goods),[goods]), able = load.lines.filter(l => { const g = map.get(l.goodsId); return g && !l.pick && g.kind !== 'palete' && g.l <= 125 && g.w <= 125; });
  const [on,setOn] = useState(() => able.map(l => l.id)), [baseId,setBase] = useState('euro'), [height,setHeight] = useState<number | null>(170), [max,setMax] = useState<number | null>(800), [busy,setBusy] = useState(false), [result,setResult] = useState<{stop: Stop; pallets: Built[]; left: Unit[]}[] | null>(null), base = BASES.find(b => b.id === baseId)!;
  const clear = () => setResult(null), run = async () => {
    setBusy(true);
    try { const out: NonNullable<typeof result> = []; for (const stop of load.stops) { const units = unitsOf({stops:load.stops,lines:able.filter(l => on.includes(l.id) && l.stopId === stop.id)},map); if (units.length) out.push({stop,...await ask({type:'pallets',units,base,height:height ?? 170,max:max ?? 800})}); } setResult(out); } catch (e) { toast((e as Error).message); }
    setBusy(false);
  };
  const total = result?.reduce((n,r) => n + r.pallets.reduce((s,p) => s + p.count,0),0) ?? 0, loose = result?.reduce((n,r) => n + r.left.length,0) ?? 0;
  const use = () => {
    let lines = load.lines.map(l => ({...l})), made = 0; const start = getData().goods.filter(g => g.build).length;
    for (const r of result!) for (const p of r.pallets) {
      const temp = map.get(p.placed[0].goodsId)?.temp, food = p.placed.some(b => map.get(b.goodsId)?.family === 'alimentos'), g: Goods = {id:uid(),name:`Palete montada ${start + ++made}`,code:'',kind:'palete',family:food ? 'alimentos' : p.placed.some(b => map.get(b.goodsId)?.family === 'quimicos') ? 'quimicos' : 'geral',l:base.l,w:base.w,h:Math.ceil(p.height),weight:Math.round(p.weight * 10) / 10,color:'#338ced',turn:true,tip:false,fragile:false,maxTop:0,stock:0,min:0,build:piecesOf(p.placed),...(temp && temp !== 'seco' ? {temp} : {})};
      save('goods',g); lines.push({id:uid(),goodsId:g.id,qty:p.count,stopId:r.stop.id});
      contentOf(g.build!).forEach((n,id) => { let rest = n * p.count; for (const l of lines) if (rest && l.goodsId === id && l.stopId === r.stop.id && !l.pick && on.includes(l.id)) { const take = Math.min(rest,l.qty); l.qty -= take; rest -= take; } });
    }
    lines = lines.filter(l => l.qty > 0); patchLoad(load.id,{lines,aside:[],plan:null}); close(); toast(`${plural(total,'palete montada','paletes montadas')} na carga.`);
  };
  if (!able.length) return <p className="paragraph">Esta carga não tem volumes soltos que caibam numa palete.</p>;
  return <><fieldset><legend>Que volumes vão em palete</legend><div className="check-grid">{able.map(l => <Check key={l.id} label={`${l.qty} × ${map.get(l.goodsId)!.name}`} hint={load.stops.length > 1 ? load.stops.find(s => s.id === l.stopId)?.name : undefined} checked={on.includes(l.id)} onValue={v => { clear(); setOn(x => v ? [...x,l.id] : x.filter(i => i !== l.id)); }}/>)}</div></fieldset>
    <div className="size-grid is-3"><Select label="Palete" value={baseId} onChange={e => { clear(); setBase(e.target.value); }} options={BASES.map(b => [b.id,b.name] as const)}/><Num label="Altura máxima" unit="cm" min={30} max={280} value={height} onValue={n => { clear(); setHeight(n); }}/><Num label="Peso máximo" unit="kg" min={30} max={2000} value={max} onValue={n => { clear(); setMax(n); }}/></div>
    {busy && <p className="waiting" role="status"><span className="spinner"/>A montar camada a camada…</p>}
    {result && <><p className="state-caption" role="status"><b>{plural(total,'palete','paletes')}</b>{loose > 0 && `, e ${plural(loose,'volume fica solto','volumes ficam soltos')}`}. Cada entrega tem as suas.</p>
      {result.map(r => r.pallets.map((p,i) => <section className="built" key={r.stop.id + i}><header><strong>{p.count > 1 && `${p.count} × `}{load.stops.length > 1 ? r.stop.name : `Palete ${i + 1}`}</strong><small>{cm(p.height)} de altura, {kg(p.weight)}, {plural(p.placed.length,'volume','volumes')}</small></header><PalletView pallet={p} base={base} goods={map}/></section>))}</>}
    <div className="actions">{result && total > 0 ? <><Btn onClick={clear}>Mudar</Btn><Btn look="primary" icon="Check" onClick={use} data-testid="use-pallets">Usar na carga</Btn></> : <Btn look="primary" icon="Layers" disabled={busy || !on.length || !height || !max} onClick={run} data-testid="build-pallets">Montar paletes</Btn>}</div></>;
}
export function SeePallet({goods:g}: {goods: Goods}) {
  const map = goodsMap(useData(d => d.goods)), placed = placedOf(g.build ?? [],map);
  return <><p className="paragraph">{plural(placed.length,'volume','volumes')} em {plural(layersOf(placed).length,'camada','camadas')}, {cm(g.h)} de altura e {kg(g.weight)}. Toque numa camada para ver só até ali.</p><PalletView pallet={{placed,height:g.h}} base={g} goods={map}/></>;
}
export function Zones({value, l, onValue}: {value: Zone[]; l: number; onValue: (z: Zone[]) => void}) {
  const list = value.length ? value : [{to:l,temp:'seco' as Temp}], set = (i: number, m: Partial<Zone>) => onValue(list.map((z,k) => k === i ? {...z,...m} : z));
  const split = () => { const last = list.at(-1)!, from = list.at(-2)?.to ?? 0; onValue([...list.slice(0,-1),{to:Math.round((from + l) / 2),temp:last.temp},{to:l,temp:last.temp === 'seco' ? 'fresco' : 'seco'}]); };
  return <><div className="zone-bar" aria-hidden="true">{list.map((z,i) => <i key={i} data-temp={z.temp} style={{flexGrow:Math.max(1,(i === list.length - 1 ? l : z.to) - (list[i - 1]?.to ?? 0))}}>{TEMP_NAMES[z.temp]}</i>)}</div>
    {list.map((z,i) => <div className="zone-row" key={i}><Select label={i ? `Zona ${i + 1}` : 'Zona 1, junto à cabina'} value={z.temp} onChange={e => set(i,{temp:e.target.value as Temp})} options={TEMPS}/>{i < list.length - 1 ? <Num label="Divisória aos" unit="cm" min={(list[i - 1]?.to ?? 0) + 20} max={l - 20} value={z.to} onValue={to => set(i,{to:to ?? 0})}/> : <span/>}{list.length > 1 && <IconBtn icon="Trash2" tone="danger" label={`Tirar a zona ${i + 1}`} onClick={() => { const next = list.filter((_,k) => k !== i); onValue(next.map((x,k) => k === next.length - 1 ? {...x,to:l} : x)); }}/>}</div>)}
    {list.length < 4 && <Btn icon="Plus" onClick={split}>Juntar divisória</Btn>}</>;
}
export const zonesWrong = (z: Zone[], l: number) => z.some((x,i) => x.to <= (z[i - 1]?.to ?? 0) || x.to > l) ? 'As divisórias têm de estar por ordem e dentro do veículo.' : '';
export function LoadZones({load, vehicle}: {load: Load; vehicle: Vehicle}) {
  const goods = useData(d => d.goods), own = zonesOf(vehicle).map(({to,temp}) => ({to,temp})), [z,setZ] = useState<Zone[]>(load.zones ?? own), [busy,setBusy] = useState(false);
  const auto = () => { setBusy(true); ask({type:'wall',load,vehicle,goods}).then(r => { if (r) { setZ(r); toast('Divisória calculada para esta mercadoria.'); } else toast('Toda a mercadoria é seca: não precisa de divisória.'); }).catch(e => toast((e as Error).message)).finally(() => setBusy(false)); };
  return <Form label="Usar nesta carga" extra={load.zones ? <Btn look="text-btn" onClick={() => { patchLoad(load.id,{zones:null}); close(); }}>Voltar às do veículo</Btn> : undefined} onSubmit={() => { const w = zonesWrong(z,vehicle.l); if (w) return w; patchLoad(load.id,{zones:z}); close(); }}>
    <p className="paragraph">Só muda esta carga. As zonas habituais do veículo ficam na ficha dele.</p><Zones value={z} l={vehicle.l} onValue={setZ}/><Btn icon="Sparkles" disabled={busy} onClick={auto} data-testid="auto-wall">{busy ? 'A calcular…' : 'Calcular pela mercadoria'}</Btn><p className="field-help">O veículo tem de conseguir manter cada temperatura. Aqui só se arruma o espaço.</p></Form>;
}
// Cintas necessárias, com as contas à vista.
export function Straps({load, vehicle, belts, setBelts}: {load: Load; vehicle: Vehicle; belts: boolean; setBelts: (v: boolean) => void}) {
  const tie = load.tie ?? TIE, placed = load.plan!.placed, list = useMemo(() => lashings(placed,fitted(vehicle,load),tie),[placed,vehicle,load.zones,tie]), put = (m: Partial<typeof tie>) => patchLoad(load.id,{tie:{...tie,...m}}); // eslint-disable-line
  const sum = list.reduce((n,x) => n + x.count,0), mats = list.reduce((n,x) => n + x.mats,0), beyond = !Number.isFinite(sum);
  return <section className="page-section"><div className="section-heading"><h2>Cintas</h2>{list.length > 0 && <Btn icon="Eye" aria-pressed={belts} onClick={() => setBelts(!belts)}>{belts ? 'Esconder' : 'Ver no desenho'}</Btn>}</div>
    {list.length ? <><p className="strap-sum"><b>{beyond ? '—' : sum}</b><span>{beyond ? 'As cintas por cima não chegam. É preciso escorar ou amarrar em diagonal.' : <>{sum === 1 ? 'cinta por cima' : 'cintas por cima'}, com tensão de {n0(tie.stf)} daN em cada{mats < sum && <small>Com tapetes antiderrapantes bastam {n0(mats)}.</small>}</>}</span></p>
      <Select label="O que toca no piso" value={String(tie.mu)} onChange={e => put({mu:Number(e.target.value)})} options={FRICTIONS.map(([m,t]) => [String(m),t] as const)}/>
      <div className="form-grid"><Num label="Tensão da etiqueta (STF)" unit="daN" min={50} max={2000} value={tie.stf} onValue={stf => stf && put({stf})}/><Num label="Capacidade (LC)" unit="daN" min={200} max={10000} value={tie.lc} onValue={lc => lc && put({lc})}/></div>
      <ol className="belt-list">{list.map((s,i) => <li key={i}><b>{Number.isFinite(s.count) ? s.count : '!'}</b><span><strong>A {cm(s.x)} da cabina</strong><small>{kg(s.block.mass)}, {plural(s.keys.length,'volume','volumes')}, cinta a {s.angle}°</small><small>{s.why && s.push ? `Pior caso: ${s.why} em ${PUSHES[s.push].title.toLowerCase()}` : 'Só para não saltar'}{s.angle < 35 && '. Ângulo baixo: aperta pouco'}</small>
        <details><summary>Ver as contas</summary>{s.ways.map(w => <small key={w.push}>{PUSHES[w.push].title} ({PUSHES[w.push].text}): deslizar {n1(w.slide)}, tombar {Number.isFinite(w.tip) ? n1(w.tip) : 'não chega'}</small>)}</details></span></li>)}</ol></> : <p className="muted">Os volumes seguram-se uns aos outros. Amarre na mesma o último troço junto à porta.</p>}
    <p className="field-help">Contas de amarração por atrito da EN 12195-1:2010. Contam com piso limpo e com pontos de fixação que aguentem. Quem responde pelo carregamento confirma antes de sair.</p></section>;
}
export function Guides({load, vehicle}: {load: Load; vehicle: Vehicle}) {
  const {goods,settings} = useData(d => d), s = settings[0], map = goodsMap(goods), [rows,setRows] = useState(() => load.stops.map(x => ({id:x.id,number:x.guide?.number ?? '',code:x.guide?.code ?? '',nif:x.guide?.nif ?? ''}))), put = (id: string, m: Partial<typeof rows[number]>) => setRows(r => r.map(x => x.id === id ? {...x,...m} : x));
  const items = (id: string) => { const out = new Map<string,number>(); for (const l of load.lines) if (l.stopId === id && !l.pick) { const g = map.get(l.goodsId); if (!g) continue; if (g.build) contentOf(g.build).forEach((n,k) => out.set(k,(out.get(k) ?? 0) + n * l.qty)); else out.set(g.id,(out.get(g.id) ?? 0) + l.qty); } return [...out].map(([k,n]) => ({code:map.get(k)?.code ?? '',name:map.get(k)?.name ?? '',qty:n})); };
  const store = () => patchLoad(load.id,l => ({stops:l.stops.map(x => { const r = rows.find(y => y.id === x.id)!; return {...x,guide:{number:r.number.trim(),code:r.code.trim(),nif:r.nif.trim()}}; })}));
  const csv = () => { const cell = (x: string | number) => { const t = String(x); return /[;"\n]/.test(t) ? `"${t.replace(/"/g,'""')}"` : /^[=+\-@]/.test(t) ? "'" + t : t; }, lines = [['Carga','Data','Hora','Matrícula','Remetente','NIF remetente','Local de carga','Destinatário','NIF destinatário','Local de descarga','Código','Designação','Quantidade'],...load.stops.flatMap(x => items(x.id).map(i => [load.number,load.date,load.start ?? '',vehicle.plate,s.company,s.nif,s.depot,x.name,rows.find(r => r.id === x.id)!.nif,x.address,i.code,i.name,i.qty]))], a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map(r => r.map(cell).join(';')).join('\r\n')],{type:'text/csv'})); a.download = `guia-${load.number}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href),1000); };
  const missing = [!s.company && 'o nome da empresa',!s.nif && 'o NIF',!vehicle.plate && 'a matrícula'].filter(Boolean);
  return <Form label="Guardar números" onSubmit={() => { store(); close(); toast('Guardado com a carga.'); }}><p className="state-caption" data-tone="amber">O Cais Carga não emite guias. Prepara os dados para o seu programa de faturação certificado, que comunica à AT e devolve o código. Guarde-o aqui.</p>
    {missing.length > 0 && <p className="field-help">Falta {missing.join(', ')}. Preencha em Definições e na ficha do veículo.</p>}
    <div className="record-buttons"><Btn icon="FileDown" onClick={csv}>Dados em CSV</Btn><Btn icon="Printer" onClick={() => guidePdf(load,vehicle,s,load.stops.map(x => ({stop:x,nif:rows.find(r => r.id === x.id)!.nif,items:items(x.id)})))}>Dados em PDF</Btn></div>
    {load.stops.map((x,i) => { const r = rows[i], n = items(x.id).length; return <fieldset key={x.id}><legend>{i + 1}. {x.name}</legend><div className="size-grid is-3"><Field label="NIF do cliente" value={r.nif} maxLength={20} inputMode="numeric" onChange={e => put(x.id,{nif:e.target.value})}/><Field label="Número da guia" value={r.number} maxLength={40} onChange={e => put(x.id,{number:e.target.value})}/><Field label="Código da AT" value={r.code} maxLength={40} onChange={e => put(x.id,{code:e.target.value})}/></div><p className="field-help">{plural(n,'artigo','artigos')} para esta guia.</p></fieldset>; })}</Form>;
}
export const openGuides = (load: Load, vehicle: Vehicle) => pop('Guia de transporte',<Guides load={load} vehicle={vehicle}/>,'record-dialog');
// Paragem a paragem: o que sai, o que entra e se cabe.
export function StageList({load}: {load: Load}) {
  const map = goodsMap(useData(d => d.goods)), stages = load.plan?.stages ?? [];
  if (!stages.length) return null;
  return <section className="page-section"><h2>Recolhas pelo caminho</h2><ul className="notice-list">{stages.map(s => { const stop = load.stops.find(x => x.id === s.stopId), n = new Map<string,number>(); s.placed.forEach(b => n.set(b.goodsId,(n.get(b.goodsId) ?? 0) + 1)); return <li key={s.stopId} data-tone={s.left.length ? 'red' : s.moves ? 'amber' : 'green'}><Icon name={s.left.length || s.moves ? 'TriangleAlert' : 'CircleCheck'}/><span><strong>{stop?.name}</strong><small>{s.placed.length ? `Entram ${[...n].map(([id,k]) => `${k} × ${map.get(id)?.name}`).join(', ')}.` : 'Não entra nada.'} {s.left.length > 0 && `Não há lugar para ${plural(s.left.length,'volume','volumes')}.`} {s.moves && 'É preciso desviar carga que ainda segue viagem.'}</small></span></li>; })}</ul></section>;
}
