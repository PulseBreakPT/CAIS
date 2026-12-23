// Matérias perigosas: a ficha do artigo e o resumo da carga.
import {adrOf, adrText, COMMON, duties, guessCat, LABELS, LIMIT} from '../cargo/adr';
import {goodsMap} from '../cargo/plan';
import type {Adr, Load, Vehicle} from '../cargo/types';
import {useData} from '../data/store';
import {Badge, Check, Field, Icon, kg, Meter, n0, Num, plural, Select} from '../ui/kit';

export const adrWrong = (a: Adr) => !/^\d{4}$/.test(a.un.trim()) ? 'O número ONU tem 4 algarismos.' : !a.lq && a.cat !== 0 && !(a.qty > 0) ? 'Indique a quantidade de matéria em cada volume.' : '';
export function AdrFields({value:a, onValue}: {value: Adr | null; onValue: (a: Adr | null) => void}) {
  const put = (m: Partial<Adr>) => onValue({...a!,...m});
  // Ao reconhecer o número, preenche o resto. A pessoa confirma na ficha de segurança.
  const un = (t: string) => { const n = t.replace(/\D/g,'').slice(0,4), k = COMMON.find(c => c.un === n); onValue({...a!,un:n,...(k ?? {})}); };
  return <fieldset><legend>Transporte</legend><Check label="É matéria perigosa (ADR)" hint="Tem número ONU na embalagem ou na ficha de segurança." checked={Boolean(a)} onValue={on => onValue(on ? {un:'',name:'',label:'3',sub:[],group:'III',cat:3,qty:0} : null)}/>
    {a && <><div className="form-grid"><Field label="Número ONU" value={a.un} inputMode="numeric" list="onu" autoComplete="off" onChange={e => un(e.target.value)} data-testid="adr-un"/><datalist id="onu">{COMMON.map(c => <option key={c.un} value={c.un}>{c.name}</option>)}</datalist><Field label="Nome da matéria" value={a.name} maxLength={80} onChange={e => put({name:e.target.value})}/></div>
      <div className="form-grid"><Select label="Etiqueta de perigo" value={a.label} onChange={e => put({label:e.target.value,cat:guessCat(e.target.value,a.group)})} options={LABELS}/><Select label="Segunda etiqueta" value={a.sub[0] ?? ''} onChange={e => put({sub:e.target.value ? [e.target.value] : []})} options={[['','Não tem'],...LABELS]}/></div>
      <div className="size-grid"><Select label="Grupo de embalagem" value={a.group} onChange={e => put({group:e.target.value as Adr['group'],cat:guessCat(a.label,e.target.value as Adr['group'])})} options={[['','Sem grupo'],['I','I'],['II','II'],['III','III']]}/><Select label="Categoria" value={String(a.cat)} onChange={e => put({cat:Number(e.target.value) as Adr['cat']})} options={['0','1','2','3','4'].map(x => [x,x] as const)}/><Num label="Por volume" unit="kg ou L" max={5000} value={a.qty || null} onValue={qty => put({qty:qty ?? 0})}/><Field label="Túneis" value={a.tunnel ?? ''} maxLength={8} placeholder="D/E" onChange={e => put({tunnel:e.target.value.toUpperCase()})}/></div>
      <Check label="Embalado em quantidade limitada" hint="Tem o losango preto e branco sem número." checked={Boolean(a.lq)} onValue={lq => put({lq:lq || undefined})}/>
      <p className="field-help">Copie estes dados da secção 14 da ficha de segurança. A categoria é a da coluna 15 da tabela A do ADR.</p></>}</fieldset>;
}
export function AdrCard({load, vehicle}: {load: Load; vehicle: Vehicle}) {
  const goods = useData(d => d.goods), driver = useData(d => d.drivers.find(x => x.id === load.driverId)), sum = adrOf(load,goodsMap(goods));
  if (!sum) return null;
  const paper = driver?.papers.find(p => p.name.startsWith('ADR')), able = paper && (!paper.until || paper.until >= load.date), tunnels = [...new Set(sum.rows.map(r => r.goods.adr!.tunnel).filter(t => t && t !== '-'))];
  return <section className="page-section" data-testid="adr-card"><div className="section-heading"><h2>Matérias perigosas</h2><Badge tone={sum.full || sum.clashes.length ? 'red' : 'green'}>{sum.full ? 'ADR completo' : sum.points ? 'Abaixo do limite' : 'Quantidade limitada'}</Badge></div>
    {sum.points > 0 && (Number.isFinite(sum.points) ? <Meter label="Pontos" pct={sum.points / LIMIT * 100} text={`${n0(sum.points)} de ${n0(LIMIT)} sem ADR completo`}/> : <p className="state-caption" data-tone="red">Há matéria da categoria 0: não tem isenção por quantidade.</p>)}
    {sum.clashes.length > 0 && <ul className="notice-list">{sum.clashes.map(c => <li key={c} data-tone="red"><Icon name="TriangleAlert"/><span><strong>Não podem ir juntos</strong><small>{c}.{vehicle.trailer && ' O plano separa-os entre camião e reboque.'}</small></span></li>)}</ul>}
    {sum.full && !able && <ul className="notice-list"><li data-tone="red"><Icon name="TriangleAlert"/><span><strong>{load.driver || 'O motorista'} sem certificado ADR em dia</strong><small>Registe-o nos prazos do motorista ou escolha outro.</small></span></li></ul>}
    <ul className="left-list">{sum.rows.map(r => <li key={r.goods.id}><span><strong>{r.units} × {r.goods.name}</strong><small>{adrText(r.goods.adr!)}</small></span>{Number.isFinite(r.points) && r.points > 0 && <b>{n0(r.points)}</b>}</li>)}</ul>
    <details><summary>O que é preciso levar</summary><ul className="plain-list">{duties(sum,vehicle).map(d => <li key={d}>{d}</li>)}{tunnels.length > 0 && <li>Códigos de túnel: {tunnels.join(', ')}</li>}{sum.lqWeight > 0 && <li>{kg(sum.lqWeight)} em quantidades limitadas</li>}</ul></details>
    <p className="field-help">Contas do ponto 1.1.3.6 e regras de carga em comum do 7.5.2 e 7.5.4. São uma ajuda: o conselheiro de segurança tem de as confirmar com a edição em vigor. {vehicle.trailer && `O limite soma o camião e o reboque. `}{plural(sum.rows.length,'matéria','matérias')} nesta carga.</p></section>;
}
