// Verificação do veículo antes de sair, e o travão que ela põe.
import {useState} from 'react';
import {adrOf} from '../cargo/adr';
import {hold, isSerious, itemsFor} from '../cargo/checks';
import {goodsMap} from '../cargo/plan';
import type {Check, Grade, Load, Vehicle} from '../cargo/types';
import {sendPhoto} from '../data/cloud';
import {useRole} from '../data/role';
import {getData, person, save, shrinkPhoto, uid, useData} from '../data/store';
import {close, Form, pop, toast} from '../ui/dialogs';
import {Badge, Btn, Empty, Field, Icon, n0, Num, plural, Segments} from '../ui/kit';
import {Photo} from './Carga';

const GRADES: [Grade,string][] = [['ok','Bem'],['light','Ligeiro'],['serious','Grave']];
const when = (iso: string) => new Date(iso).toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
export function CheckForm({vehicle:v, load, onDone}: {vehicle: Vehicle; load?: Load; onDone?: (c: Check) => void}) {
  const goods = getData().goods, map = goodsMap(goods), cold = load?.lines.map(l => map.get(l.goodsId)?.temp).find(t => t && t !== 'seco');
  const [items,setItems] = useState<Check['items']>(() => itemsFor(load?.solo ? {...v,trailer:null} : v,{adr:Boolean(load && adrOf(load,map)?.full),temp:cold}).map(([id,name]) => ({id,name,grade:'ok',note:''}))), [shots,setShots] = useState<Record<string,string>>({}), [odo,setOdo] = useState<number | null>(null), [sure,setSure] = useState(false);
  const put = (id: string, m: Partial<Check['items'][number]>) => setItems(x => x.map(i => i.id === id ? {...i,...m} : i)), bad = items.filter(i => i.grade !== 'ok');
  const shoot = async (id: string, f?: File) => { if (!f) return; try { const url = await shrinkPhoto(f,1000); setShots(s => ({...s,[id]:url})); } catch { toast('Não foi possível ler a fotografia.'); } };
  return <Form label="Guardar verificação" onSubmit={async () => {
    if (bad.some(i => !i.note.trim())) return 'Escreva o que viu em cada problema.';
    if (!bad.length && !sure) return 'Confirme que deu a volta ao veículo.';
    if (odo && v.odo && odo < v.odo) return `O conta-quilómetros marcava ${n0(v.odo)} km. Confirme o número.`;
    const done = [...items]; for (const [id,url] of Object.entries(shots)) { const i = done.findIndex(x => x.id === id); if (done[i].grade === 'ok') continue; const photoId = uid() + uid(); await sendPhoto(load?.id ?? v.id,photoId,url); done[i] = {...done[i],photoId}; }
    const check: Check = {id:uid(),at:new Date().toISOString(),by:load?.driver || person(),vehicleId:v.id,loadId:load?.id ?? '',odo,items:done.map(i => ({...i,note:i.note.trim()}))};
    save('checks',check); if (odo) save('vehicles',{...getData().vehicles.find(x => x.id === v.id)!,odo});
    close(); toast(isSerious(check) ? 'Verificação guardada. O veículo fica parado até se resolver.' : 'Verificação guardada.'); onDone?.(check);
  }}><p className="paragraph">Dê a volta ao veículo e mude só o que não estiver bem.</p>
    <ul className="check-list">{items.map(i => <li key={i.id} data-grade={i.grade}><div className="check-row"><strong>{i.name}</strong><Segments label={i.name} value={i.grade} onValue={grade => put(i.id,{grade})} items={GRADES}/></div>
      {i.grade !== 'ok' && <div className="check-more"><Field label="O que viu" value={i.note} maxLength={160} onChange={e => put(i.id,{note:e.target.value})}/><label className="btn secondary photo-btn"><Icon name="Camera"/>{shots[i.id] ? 'Outra fotografia' : 'Fotografar'}<input className="sr-only" type="file" accept="image/*" capture="environment" onChange={e => { shoot(i.id,e.target.files?.[0]); e.target.value = ''; }}/></label>{shots[i.id] && <img src={shots[i.id]} alt={`Fotografia: ${i.name}`}/>}</div>}</li>)}</ul>
    {bad.some(i => i.grade === 'serious') && <p className="state-caption" data-tone="red">Um problema grave impede a saída até o escritório o dar por resolvido.</p>}
    <Num label="Conta-quilómetros" unit="km" max={3000000} blank value={odo} onValue={setOdo} hint={v.odo ? `Último: ${n0(v.odo)} km.` : undefined}/>
    {!bad.length && <label className="check-line"><input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} data-testid="check-sure"/><span><strong>Vi tudo e está em condições</strong></span></label>}
  </Form>;
}
// Só deixa sair com o veículo verificado e sem problemas graves por resolver.
export function depart(load: Load, run: () => void) {
  const d = getData(), v = d.vehicles.find(x => x.id === load.vehicleId), why = hold(load,d.checks,d.settings[0].mustCheck);
  if (!v || !why) return run();
  if (why === 'missing') return pop(`Verificar ${v.name}`,<CheckForm vehicle={v} load={load} onDone={() => setTimeout(() => depart({...load},run),0)}/>,'record-dialog');
  pop('Este veículo não pode sair',<><p className="state-caption" data-tone="red"><b>{why}.</b> Ficou registado como problema grave.</p><p className="paragraph">Quem gere a frota resolve-o em Frota, Verificações. Em alternativa, passe a carga para outro veículo.</p><div className="actions"><Btn onClick={close}>Voltar</Btn></div></>);
}
function Solve({check:c}: {check: Check}) {
  const [note,setNote] = useState('');
  return <Form label="Dar por resolvido" onSubmit={() => { if (!note.trim()) return 'Escreva o que foi feito.'; save('checks',{...c,fixed:{at:new Date().toISOString(),by:person(),note:note.trim()}}); close(); toast('Problema resolvido. O veículo já pode sair.'); }}><ul className="plain-list">{c.items.filter(i => i.grade === 'serious').map(i => <li key={i.id}><b>{i.name}</b>: {i.note}</li>)}</ul><Field label="O que foi feito" value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder="Por exemplo, pneu trocado"/></Form>;
}
export function Checks() {
  const {checks,vehicles} = useData(d => d), {office} = useRole(), name = (id: string) => vehicles.find(v => v.id === id)?.name ?? 'Veículo eliminado', list = [...checks].sort((a,b) => Number(isSerious(b)) - Number(isSerious(a)) || b.at.localeCompare(a.at)), stopped = list.filter(isSerious).length;
  const pick = () => pop('Que veículo vai verificar',<div className="tool-choices">{vehicles.map(v => <Btn key={v.id} icon="Truck" onClick={() => pop(`Verificar ${v.name}`,<CheckForm vehicle={v}/>,'record-dialog')}>{v.name}</Btn>)}</div>,'tools-dialog');
  return <><div className="lookup"><p className="state-caption">{stopped ? <><b>{plural(stopped,'veículo parado','veículos parados')}</b> por problema grave.</> : 'Nenhum veículo parado.'}</p><Btn look="primary" icon="ListChecks" onClick={pick} data-testid="new-check">Verificar um veículo</Btn></div>
    {list.length ? <section className="page-section"><ul className="log-list">{list.slice(0,100).map(c => { const bad = c.items.filter(i => i.grade !== 'ok'); return <li key={c.id}><header><span><strong>{name(c.vehicleId)}</strong><small>{when(c.at)}{c.by && `, ${c.by}`}{c.odo ? `, ${n0(c.odo)} km` : ''}</small></span><Badge tone={isSerious(c) ? 'red' : c.fixed ? 'green' : bad.length ? 'amber' : 'green'}>{isSerious(c) ? 'Parado' : c.fixed ? 'Resolvido' : bad.length ? 'Com reparos' : 'Em condições'}</Badge></header>
        {bad.length > 0 && <ul className="plain-list">{bad.map(i => <li key={i.id}><b>{i.name.split(':')[0]}</b>, {i.grade === 'serious' ? 'grave' : 'ligeiro'}: {i.note}</li>)}</ul>}{bad.some(i => i.photoId) && <div className="photo-grid">{bad.filter(i => i.photoId).map(i => <Photo key={i.id} id={i.photoId!} label={i.name}/>)}</div>}{c.fixed && <p className="muted">{c.fixed.note}. {c.fixed.by}, {when(c.fixed.at)}.</p>}{isSerious(c) && office && <Btn icon="Check" onClick={() => pop('Resolver problema',<Solve check={c}/>)}>Dar por resolvido</Btn>}</li>; })}</ul></section> : <Empty icon="ListChecks" title="Ainda sem verificações" text="O motorista verifica o veículo antes de sair. Também pode começar aqui."/>}</>;
}
