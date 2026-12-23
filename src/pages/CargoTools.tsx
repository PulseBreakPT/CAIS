import {findPlace, readSpot, type Found} from '../cargo/route';
// Diálogos de uma carga: juntar mercadoria, importar, comparar veículos, dividir, partilhar.
import {lateOn} from '../data/due';
import {useEffect, useState} from 'react';
import readXlsx from 'read-excel-file/browser';
import {ask} from '../cargo/client';
import {saving} from '../cargo/costs';
import {HEADERS, parseText, readRows, type Row} from '../cargo/importer';
import type {Fit, Split} from '../cargo/solve';
import type {Goods, Load, Placed, Vehicle} from '../cargo/types';
import {go} from '../data/router';
import {copy, encode, linkTo, shrink} from '../data/share';
import {findGoods, fold, getData, matches, newLoad, nextNumber, patchLoad, save, uid, useData} from '../data/store';
import {close, Form, pop, toast} from '../ui/dialogs';
import {Btn, dims, euro, Field, Icon, kg, n0, plural, Search, Select, Stepper} from '../ui/kit';
import {IsoView} from '../view/IsoView';
import {GoodsForm, newGoods} from './GoodsForm';
import {readCode} from './scan';

export function addUnits(loadId: string, picks: {goodsId: string; qty: number; stopId: string}[]) {
  patchLoad(loadId,load => {
    const lines = load.lines.map(l => ({...l}));
    for (const p of picks) { const row = lines.find(l => l.goodsId === p.goodsId && l.stopId === p.stopId); if (row) row.qty += p.qty; else lines.push({id:uid(),...p}); }
    return {lines};
  });
}
export function AddGoods({loadId}: {loadId: string}) {
  const goods = useData(d => d.goods), load = useData(d => d.loads.find(l => l.id === loadId))!, [q,setQ] = useState(''), [stop,setStop] = useState(load.stops[0].id), [picks,setPicks] = useState<Record<string,number>>({});
  const list = goods.filter(g => matches(q,g.name,g.code)), total = Object.values(picks).reduce((a,b) => a + b,0), add = (id: string, n = 1) => setPicks(p => ({...p,[id]:Math.max(0,(p[id] ?? 0) + n)}));
  const create = (code = '') => pop('Novo artigo',<GoodsForm isNew goods={newGoods({code})} onDone={g => { addUnits(loadId,[{goodsId:g.id,qty:1,stopId:stop}]); toast(`«${g.name}» criado e junto à carga.`); }}/>,'record-dialog');
  return <Form label={total ? `Juntar ${plural(total,'volume','volumes')}` : 'Juntar'} onSubmit={() => { if (!total) return 'Escolha a quantidade de pelo menos um artigo.'; addUnits(loadId,Object.entries(picks).filter(([,n]) => n > 0).map(([goodsId,qty]) => ({goodsId,qty,stopId:stop}))); close(); }}>
    {load.stops.length > 1 && <Select label="Para que entrega" value={stop} onChange={e => setStop(e.target.value)} options={load.stops.map((s,i) => [s.id,`${i + 1}. ${s.name}`] as const)}/>}
    <div className="with-button"><Search value={q} onValue={setQ} label="Procurar mercadoria" placeholder="Nome ou código"/><Btn icon="ScanBarcode" onClick={() => readCode('Juntar à carga',code => { const g = findGoods(code); if (!g) { setTimeout(() => create(code),0); return {ok:false,title:'Artigo novo',detail:'Preencha as medidas uma vez.',close:true}; } add(g.id); return {ok:true,title:g.name,detail:'Mais uma unidade'}; },'Cada leitura junta uma unidade.')}>Ler</Btn></div>
    <ul className="pick-list">{list.map(g => <li key={g.id}><i style={{background:g.color}}/><span><strong>{g.name}</strong><small>{dims(g)}, {kg(g.weight)}. {plural(g.stock,'em armazém','em armazém')}</small></span><Stepper label={g.name} value={picks[g.id] ?? 0} onValue={n => setPicks(p => ({...p,[g.id]:n}))}/></li>)}
      {!list.length && <li className="muted">Não há artigos com esse nome.</li>}</ul>
    <Btn icon="Plus" onClick={() => create()}>Criar artigo novo</Btn>
  </Form>;
}

export function Importer({loadId, onLoad}: {loadId?: string; onLoad?: (id: string) => void}) {
  const [rows,setRows] = useState<Row[] | null>(null), [error,setError] = useState(''), [text,setText] = useState('');
  const take = (table: unknown[][]) => { const r = readRows(table); if (r.missing.length) { setError(`Faltam colunas: ${r.missing.join(', ')}.`); setRows(null); } else if (!r.rows.length) setError('A folha não tem linhas com artigos.'); else { setError(''); setRows(r.rows); } };
  const file = async (f?: File) => { if (!f) return; try { if (/\.xlsx$/i.test(f.name)) { const data = await readXlsx(f) as unknown; const first = Array.isArray(data) && data[0] && !Array.isArray(data[0]) && typeof data[0] === 'object' && 'data' in data[0] ? (data[0] as {data: unknown[][]}).data : data as unknown[][]; take(first); } else if (/\.xls$/i.test(f.name)) setError('Guarde o ficheiro como .xlsx ou .csv e tente de novo.'); else { const bytes = await f.arrayBuffer(); let t = new TextDecoder().decode(bytes); if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(bytes); take(parseText(t.replace(/^\ufeff/,''))); } } catch { setError('Não foi possível ler este ficheiro.'); } };
  const good = rows?.filter(r => !r.errors.length) ?? [], units = good.reduce((s,r) => s + r.qty,0);
  const run = () => {
    if (!good.length) return 'Não há linhas certas para importar.';
    const known = getData().goods, made: Goods[] = [], ids = good.map(r => {
      const same = [...known,...made].find(g => r.code ? g.code === r.code : fold(g.name) === fold(r.name) && g.l === r.l && g.w === r.w && g.h === r.h);
      if (same) return same.id;
      const g = newGoods({name:r.name,code:r.code,l:r.l,w:r.w,h:r.h,weight:r.weight || .1,turn:r.turn,tip:r.tip,fragile:r.fragile,maxTop:r.fragile ? 0 : r.maxTop,family:r.family,kind:/palet/i.test(r.name) ? 'palete' : 'caixa',color:['#d9a066','#338ced','#00a888','#e76624','#9887ef','#d28e05','#e24d8b'][made.length % 7]});
      made.push(g); return g.id;
    });
    made.forEach(g => save('goods',g));
    if (!loadId && !onLoad) { close(); toast(`${plural(made.length,'artigo criado','artigos criados')}.`); return; }
    const load = loadId ? getData().loads.find(l => l.id === loadId)! : newLoad({name:'Carga importada',stops:[]}), stops = [...load.stops];
    if (stops.length === 1 && !load.lines.length && good.some(r => r.stop)) stops.length = 0;
    const lines = [...load.lines.map(l => ({...l}))];
    good.forEach((r,i) => {
      let stop = stops.find(s => fold(s.name) === fold(r.stop)) ?? (!r.stop ? stops[0] : undefined);
      if (!stop) { stop = {id:uid(),name:r.stop || 'Entrega 1',address:''}; stops.push(stop); }
      const same = lines.find(l => l.goodsId === ids[i] && l.stopId === stop!.id);
      if (same) same.qty += r.qty; else lines.push({id:uid(),goodsId:ids[i],qty:r.qty,stopId:stop.id});
    });
    save('loads',{...load,stops,lines}); close(); toast(`${plural(units,'volume importado','volumes importados')}.`); if (!loadId) onLoad!(load.id);
  };
  const model = () => { const csv = '\ufeff' + [HEADERS,['Caixa média','2000000000046',60,40,40,14,10,'Loja do centro','sim','não','não',90,'geral']].map(r => r.join(';')).join('\r\n'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv],{type:'text/csv'})); a.download = 'modelo-carga.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href),1000); };
  return <Form label={rows ? `Importar ${plural(good.length,'linha','linhas')}` : 'Importar'} onSubmit={run} extra={<Btn look="text-btn" icon="FileDown" onClick={model}>Descarregar modelo</Btn>}>
    <label>Ficheiro Excel (.xlsx) ou CSV<input type="file" accept=".xlsx,.csv,.txt,.xls" onChange={e => file(e.target.files?.[0])} data-testid="import-file"/></label>
    {!rows && <label>Ou cole aqui as linhas da folha, com os títulos<textarea rows={5} value={text} onChange={e => { setText(e.target.value); if (e.target.value.trim()) take(parseText(e.target.value)); else setError(''); }} placeholder={'Artigo\tComprimento\tLargura\tAltura\tPeso\tQuantidade\tEntrega'} data-testid="import-text"/></label>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {rows && <><p className="state-caption" role="status"><b>{plural(good.length,'linha certa','linhas certas')}</b>, {plural(units,'volume','volumes')}. {rows.length > good.length && `${plural(rows.length - good.length,'linha tem erros e fica de fora','linhas têm erros e ficam de fora')}.`}</p>
      <div className="table-scroll"><table className="plain-table"><thead><tr><th>Linha</th><th>Artigo</th><th>Medidas</th><th>Peso</th><th>Qtd.</th><th>Entrega</th></tr></thead><tbody>{rows.slice(0,200).map(r => <tr key={r.row} className={r.errors.length ? 'is-wrong' : ''}><td>{r.row}</td><td>{r.name || '—'}{r.errors.length > 0 && <small>{r.errors.join('. ')}</small>}</td><td>{dims(r)}</td><td>{kg(r.weight)}</td><td>{r.qty || '—'}</td><td>{r.stop}</td></tr>)}</tbody></table></div></>}
  </Form>;
}

function Waiting({text}: {text: string}) { return <p className="waiting" role="status"><span className="spinner"/>{text}</p>; }
const size = (v: Vehicle) => v.l * v.w * v.h;
export function Compare({load}: {load: Load}) {
  const {vehicles,goods} = useData(d => d), [fits,setFits] = useState<Fit[] | null>(null), sorted = [...vehicles].sort((a,b) => size(a) - size(b));
  useEffect(() => { let on = true; ask({type:'compare',load,vehicles:sorted,goods}).then(r => { if (on) setFits(r); }).catch(e => toast(e.message)); return () => { on = false; }; },[]); // eslint-disable-line
  if (!fits) return <Waiting text={`A experimentar a carga em ${plural(vehicles.length,'veículo','veículos')}…`}/>;
  const best = fits.find(f => !f.left);
  return <><p className="state-caption" role="status">{best ? <><b>{vehicles.find(v => v.id === best.vehicleId)!.name}</b> é o mais pequeno que leva tudo.</> : 'Nenhum veículo leva tudo numa viagem. Pode dividir a carga por viaturas.'}</p>
    <ul className="fit-list">{fits.map(f => { const v = vehicles.find(x => x.id === f.vehicleId)!; return <li key={v.id} className={f === best ? 'is-best' : ''}><IsoView vehicle={v} boxes={[]} colorOf={() => '#fff'}/><span><strong>{v.name}{v.id === load.vehicleId && <small> (atual)</small>}</strong><small>{f.left ? `Ficam ${plural(f.left,'volume','volumes')} de fora` : `Cabe tudo, ${n0(f.volumePct)}% ocupado`}</small></span>
      <Btn look={f === best ? 'primary' : 'secondary'} disabled={v.id === load.vehicleId} onClick={() => { patchLoad(load.id,{vehicleId:v.id,plan:null,aside:[]}); close(); toast(`Carga passada para ${v.name}.`); }}>Usar</Btn></li>; })}</ul>
    {!best && <div className="actions"><Btn look="primary" icon="Truck" onClick={() => pop('Dividir por viaturas',<Divide load={load}/>,'record-dialog')}>Dividir por viaturas</Btn></div>}</>;
}
export function Divide({load}: {load: Load}) {
  const {vehicles,goods,settings} = useData(d => d), [on,setOn] = useState<string[]>(vehicles.map(v => v.id)), [result,setResult] = useState<Split | null>(null), [busy,setBusy] = useState(false), names = (id: string) => vehicles.find(v => v.id === id)!;
  const run = () => { setBusy(true); setResult(null); ask({type:'split',load,vehicles:vehicles.filter(v => on.includes(v.id)),goods}).then(setResult).catch(e => toast(e.message)).finally(() => setBusy(false)); };
  const make = () => {
    result!.trips.forEach((t,i) => {
      const count = new Map<string,number>();
      t.keys.forEach(k => { const line = load.lines.find(l => k.startsWith(l.id + '-') && !k.slice(l.id.length + 1).includes('-'))!; count.set(line.id,(count.get(line.id) ?? 0) + 1); });
      const lines = load.lines.filter(l => count.has(l.id)).map(l => ({...l,qty:count.get(l.id)!})), stops = load.stops.filter(s => lines.some(l => l.stopId === s.id)), before = i === 0 && load.before ? Math.max(0,load.before - result!.trips.length + 1) : 0;
      save('loads',i === 0 ? {...load,vehicleId:t.vehicleId,lines,stops,before,plan:null,aside:[],loaded:[]} : newLoad({number:nextNumber(),name:`${load.name || load.number} (${i + 1} de ${result!.trips.length})`,vehicleId:t.vehicleId,date:load.date,km:load.km,lines:lines.map(l => ({...l,id:uid()})),stops}));
    });
    close(); toast(`${plural(result!.trips.length,'carga pronta','cargas criadas')}.`); go('cargas');
  };
  return <><fieldset><legend>Viaturas disponíveis</legend><div className="check-grid">{vehicles.map(v => <label className="check-line" key={v.id}><input type="checkbox" checked={on.includes(v.id)} onChange={e => { setResult(null); setOn(x => e.target.checked ? [...x,v.id] : x.filter(i => i !== v.id)); }}/><span>{v.name}</span></label>)}</div><p className="field-help">Cada viatura pode fazer mais do que uma viagem.</p></fieldset>
    {busy && <Waiting text="A procurar o menor número de viagens…"/>}
    {result && <><p className="state-caption" role="status"><b>{plural(result.trips.length,'viagem','viagens')}</b>{result.left > 0 && `, e ${plural(result.left,'volume não cabe','volumes não cabem')} em nenhuma viatura`}. {load.before > result.trips.length && load.km > 0 && `Poupa ${euro(saving({km:load.km,before:load.before - result.trips.length + 1},names(result.trips[0].vehicleId),settings[0]).euros)} face às ${load.before} viagens de antes.`}</p>
      <ol className="trip-list">{result.trips.map((t,i) => <li key={i}><b>{i + 1}</b><span><strong>{names(t.vehicleId).name}</strong><small>{plural(t.keys.length,'volume','volumes')}, {kg(t.weight)}, {n0(t.volumePct)}% do espaço</small></span></li>)}</ol></>}
    <div className="actions">{result && result.trips.length > 0 ? <><Btn onClick={run}>Repetir</Btn><Btn look="primary" onClick={make} disabled={result.left > 0 || load.loaded.length > 0}>Criar {plural(result.trips.length,'carga','cargas')}</Btn></> : <Btn look="primary" disabled={!on.length || busy} onClick={run} data-testid="divide-run">Calcular viagens</Btn>}</div></>;
}
export function ShareLink({title, make, note}: {title: string; make: () => Promise<string>; note: string}) {
  const [url,setUrl] = useState('');
  useEffect(() => { make().then(setUrl).catch(() => toast('Este navegador não consegue criar a ligação.')); },[]); // eslint-disable-line
  if (!url) return <Waiting text="A preparar a ligação…"/>;
  return <><p className="paragraph">{note}</p><label>Ligação<input readOnly value={url} onFocus={e => e.target.select()} data-testid="share-url"/></label>
    <div className="actions">{'share' in navigator && <Btn icon="Send" onClick={() => navigator.share({title,url}).catch(() => {})}>Enviar</Btn>}<Btn look="primary" icon="Copy" onClick={async () => toast(await copy(url) ? 'Ligação copiada.' : 'Copie a ligação do campo.')}>Copiar</Btn></div></>;
}
export const shareLoad = (load: Load, v: Vehicle, goods: Goods[], order: Placed[]) => pop('Partilhar o plano',<ShareLink title={`Carga ${load.number}`} note="Quem abrir a ligação vê a carga em 3D e os passos, sem conta. O plano vai dentro da ligação: se mudar a carga, envie uma nova." make={async () => linkTo('ver-' + await encode(shrink(load,v,goods,order)))}/>);
export function EditLoad({load}: {load: Load}) {
  const [d,setD] = useState(load), {vehicles,drivers} = useData(x => x), late = drivers.find(p => p.name === d.driver) ? lateOn(drivers.find(p => p.name === d.driver)!.papers,d.date) : [], put = (m: Partial<Load>) => setD(x => ({...x,...m}));
  return <Form label="Guardar" onSubmit={() => { patchLoad(load.id,{name:d.name.trim(),date:d.date,driver:d.driver.trim(),driverId:drivers.find(p => p.name === d.driver.trim())?.id,start:d.start,vehicleId:d.vehicleId,...(d.vehicleId !== load.vehicleId ? {plan:null,aside:[]} : {})}); close(); }}>
    <Field label="Nome da carga" value={d.name} maxLength={80} placeholder="Por exemplo, Volta da manhã" onChange={e => put({name:e.target.value})}/>
    <Select label="Veículo" value={d.vehicleId} disabled={load.loaded.length > 0} onChange={e => put({vehicleId:e.target.value})} options={vehicles.map(v => [v.id,v.name + (v.plate ? ` (${v.plate})` : '')] as const)}/>
    <div className="form-grid"><Field label="Data" type="date" value={d.date} onChange={e => put({date:e.target.value})}/><Field label="Hora de saída" type="time" value={d.start ?? ''} onChange={e => put({start:e.target.value})}/></div>
    <Field label="Motorista" value={d.driver} maxLength={80} list="motoristas" autoComplete="off" onChange={e => put({driver:e.target.value})} hint={late.length ? `Fora de prazo: ${late.join(', ')}` : undefined}/><datalist id="motoristas">{drivers.map(p => <option key={p.id} value={p.name}/>)}</datalist></Form>;
}
// Morada com coordenadas: coladas, lidas de uma ligação de mapa ou procuradas a pedido.
export function Address({value, onValue}: {value: string; onValue: (v: string) => void}) {
  const [found,setFound] = useState<Found[] | null>(null), [looking,setLooking] = useState(false);
  const look = async () => { setLooking(true); try { setFound(await findPlace(value)); } catch { toast('O serviço de moradas não respondeu. Cole as coordenadas.'); } setLooking(false); };
  return <><Field label="Morada ou coordenadas" value={value} maxLength={300} onChange={e => onValue(e.target.value)} hint={readSpot(value) ? 'Coordenadas lidas. Esta entrega já entra na rota.' : 'Para calcular a rota, cole coordenadas ou uma ligação de mapa, ou procure a morada.'}/>
    {!readSpot(value) && value.trim().length > 3 && <div className="record-buttons"><Btn icon="Search" disabled={looking} onClick={look}>{looking ? 'A procurar…' : 'Procurar no OpenStreetMap'}</Btn></div>}
    {found && (found.length ? <div className="results">{found.map(f => <button type="button" className="result" key={f.text} onClick={() => { onValue(`${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}`); setFound(null); }}><Icon name="Route"/><span>{f.text}</span></button>)}<small className="muted">Dados © colaboradores do OpenStreetMap. A morada é enviada a esse serviço.</small></div> : <p className="muted">A morada não foi encontrada. Experimente só a rua e a localidade.</p>)}</>;
}
export function EditStop({load, id}: {load: Load; id: string}) {
  const [d,setD] = useState(load.stops.find(s => s.id === id)!), put = (m: Partial<typeof d>) => setD(x => ({...x,...m}));
  return <Form label="Guardar" onSubmit={() => { if (!d.name.trim()) return 'Dê um nome à entrega.'; if (d.from && d.to && d.to < d.from) return 'A hora de fim é antes da de início.'; patchLoad(load.id,l => ({stops:l.stops.map(s => s.id === id ? {...s,...d,name:d.name.trim()} : s)})); close(); }}>
    <div className="form-grid"><Field label="Cliente ou local" required value={d.name} maxLength={80} onChange={e => put({name:e.target.value})}/><Field label="Telefone" type="tel" value={d.phone ?? ''} maxLength={30} onChange={e => put({phone:e.target.value})}/></div>
    <Address value={d.address} onValue={address => put({address})}/>
    <div className="form-grid"><Field label="Receber a partir de" type="time" value={d.from ?? ''} onChange={e => put({from:e.target.value})}/><Field label="Receber até" type="time" value={d.to ?? ''} onChange={e => put({to:e.target.value})}/></div>
    <Field label="Nota para o motorista" value={d.note ?? ''} maxLength={300} onChange={e => put({note:e.target.value})}/></Form>;
}
