import {useState} from 'react';
import {FAMILIES, KIND_NAMES, TEMPS} from './names';
import {ArButton} from './ArButton';
import type {Goods, Kind, Temp} from '../cargo/types';
import {COLORS, TEMPLATES} from '../data/seed';
import {getData, save, uid} from '../data/store';
import {close, Form, toast} from '../ui/dialogs';
import {Btn, Check, dims, Field, Icon, Num, Select} from '../ui/kit';
import {validEan13} from '../ui/ean13.js';
import {readCode} from './scan';
import {PhotoRuler} from './PhotoRuler';
import {AdrFields, adrWrong} from './Adr';

export const newGoods = (more: Partial<Goods> = {}): Goods => ({id:uid(),name:'',code:'',kind:'caixa',family:'geral',l:60,w:40,h:40,weight:10,color:COLORS[0],turn:true,tip:false,fragile:false,maxTop:null,stock:0,min:0,...more});
type Draft = Omit<Goods,'l' | 'w' | 'h' | 'weight' | 'stock' | 'min'> & Record<'l' | 'w' | 'h' | 'weight' | 'stock' | 'min',number | null>;
export function GoodsForm({goods, isNew, onDone}: {goods: Goods; isNew: boolean; onDone?: (g: Goods) => void}) {
  const [g,setG] = useState<Draft>(goods), [limit,setLimit] = useState(goods.fragile || goods.maxTop === 0 ? 'none' : goods.maxTop === null ? 'free' : 'limit'), [ruler,setRuler] = useState(false), [adr,setAdr] = useState(goods.adr ?? null), [seen,setSeen] = useState(!isNew || Boolean(goods.name));
  const put = (more: Partial<Draft>) => setG(x => ({...x,...more})), twin = g.code && getData().goods.find(x => x.code === g.code && x.id !== g.id);
  const tube = g.kind === 'tubo', roll = g.kind === 'rolo', corner = g.kind === 'canto', cut = g.cut ?? {l:0,w:0};
  const submit = () => {
    if (!g.name.trim()) return 'Dê um nome ao artigo.';
    if (corner && !(cut.l > 0 && cut.w > 0 && cut.l < g.l! && cut.w < g.w!)) return 'O canto que falta tem de ser mais pequeno do que a peça.';
    const fragile = g.fragile, next: Goods = {...g as Goods,adr:adr ? {...adr,un:adr.un.trim(),name:adr.name.trim()} : null,rough:undefined,cut:corner ? cut : null,tip:corner ? false : g.tip,spot:g.spot?.trim(),name:g.name.trim(),code:g.code.trim(),stock:g.stock ?? 0,min:g.min ?? 0,fragile,maxTop:limit === 'free' && !fragile ? null : limit === 'none' || fragile ? 0 : g.maxTop ?? 0};
    if (/^\d{13}$/.test(next.code) && !validEan13(next.code)) return 'O EAN tem um algarismo errado. Confirme os 13 números.';
    if (adr && adrWrong(adr)) return adrWrong(adr);
    save('goods',next); close(); toast(isNew ? `«${next.name}» guardado.` : 'Alterações guardadas.'); onDone?.(next);
  };
  if (!seen) return <div className="template-list"><p className="muted">Escolha um ponto de partida. Pode mudar tudo a seguir.</p>
    {TEMPLATES.map(group => <section key={group.title}><h3>{group.title}</h3><div>{group.items.map(t => <button type="button" key={t.name} onClick={() => { put(t); setLimit(t.fragile || t.maxTop === 0 ? 'none' : t.maxTop === null ? 'free' : 'limit'); setSeen(true); }}><i style={{background:t.color}}/><span><strong>{t.name}</strong><small>{dims(t)}, {t.weight} kg</small></span></button>)}</div></section>)}
    <div className="actions"><Btn icon="Plus" onClick={() => setSeen(true)} data-testid="template-blank">Começar em branco</Btn></div></div>;
  if (ruler) return <PhotoRuler onCancel={() => setRuler(false)} onDone={r => { put(r); setRuler(false); }}/>;
  return <Form label={isNew ? 'Guardar artigo' : 'Guardar'} onSubmit={submit}>
    <div className="with-button"><Field label="Código ou EAN" value={g.code} maxLength={40} autoComplete="off" onChange={e => put({code:e.target.value})} hint={twin ? `Já existe em «${twin.name}».` : undefined}/><Btn icon="ScanBarcode" onClick={() => readCode('Ler o código do artigo',code => { put({code}); return {ok:true,title:'Código lido',detail:code,close:true}; })}>Ler</Btn></div>
    <Field label="Nome" value={g.name} maxLength={80} required autoFocus={isNew} onChange={e => put({name:e.target.value})} data-testid="goods-name"/>
    <div className="form-grid"><Select label="Forma" value={g.kind} onChange={e => { const kind = e.target.value as Kind; put({kind,...(kind === 'tubo' ? {h:g.w} : kind === 'rolo' ? {w:g.l} : kind === 'canto' && !g.cut ? {l:Math.max(g.l ?? 0,240),w:Math.max(g.w ?? 0,200),h:Math.max(g.h ?? 0,80),cut:{l:145,w:105}} : {})}); }} options={KIND_NAMES}/><Select label="Família" value={g.family} onChange={e => put({family:e.target.value as Goods['family']})} options={FAMILIES}/></div>
    <div className="form-grid"><Select label="Temperatura no transporte" value={g.temp ?? 'seco'} onChange={e => put({temp:e.target.value as Temp})} options={TEMPS}/><Field label="Lugar no armazém" value={g.spot ?? ''} maxLength={20} placeholder="Por exemplo, A-03" onChange={e => put({spot:e.target.value.toUpperCase()})}/></div>
    <AdrFields value={adr} onValue={setAdr}/>
    <fieldset><legend>Medidas e peso</legend>
      {goods.rough && <p className="state-caption" data-tone="amber">Este artigo chegou sem medidas. Confirme-as antes de o carregar.</p>}
      <div className={`size-grid${tube || roll ? ' is-3' : ''}`}>{tube ? <><Num label="Comprimento" unit="cm" min={1} max={1500} value={g.l} onValue={l => put({l})}/><Num label="Diâmetro" unit="cm" min={1} max={300} value={g.w} onValue={w => put({w,h:w})}/></> : roll ? <><Num label="Diâmetro" unit="cm" min={1} max={300} value={g.l} onValue={l => put({l,w:l})}/><Num label="Altura de pé" unit="cm" min={1} max={600} value={g.h} onValue={h => put({h})}/></>
        : <><Num label="Comprimento" unit="cm" min={1} max={1500} value={g.l} onValue={l => put({l})}/><Num label="Largura" unit="cm" min={1} max={300} value={g.w} onValue={w => put({w})}/><Num label="Altura" unit="cm" min={1} max={300} value={g.h} onValue={h => put({h})}/></>}<Num label="Peso" unit="kg" min={0.01} max={30000} value={g.weight} onValue={weight => put({weight})}/></div>
      {corner && <><p className="field-help">Meça a peça por fora e indique o canto vazio do L. Esse espaço fica livre para outra mercadoria.</p><div className="form-grid"><Num label="Canto vazio, no comprimento" unit="cm" min={1} max={1500} value={cut.l} onValue={l => put({cut:{...cut,l:l ?? 0}})}/><Num label="Canto vazio, na largura" unit="cm" min={1} max={300} value={cut.w} onValue={w => put({cut:{...cut,w:w ?? 0}})}/></div></>}
      <div className="record-buttons">{!tube && !roll && <Btn icon="Camera" onClick={() => setRuler(true)}>Medir numa fotografia</Btn>}{g.l && g.w && g.h ? <ArButton real={{name:g.name || 'Volume',color:g.color,l:g.l,w:g.w,h:g.h}}/> : null}</div></fieldset>
    <fieldset><legend>Como se pode arrumar</legend>
      <div className="check-grid"><Check label="Pode rodar no chão" checked={g.turn} onValue={turn => put({turn})}/>{!corner && <Check label={tube ? 'Pode ir ao alto' : 'Pode ir deitado'} checked={g.tip} onValue={tip => put({tip})}/>}<Check label="Frágil" hint="Nada em cima" checked={g.fragile} onValue={fragile => { put({fragile}); if (fragile) setLimit('none'); }}/></div>
      <div className="form-grid"><Select label="Peso em cima" value={limit} disabled={g.fragile} onChange={e => { setLimit(e.target.value); if (e.target.value === 'limit') put({maxTop:g.maxTop || 50}); }} options={[['free','Aguenta volumes parecidos'],['limit','Até um limite'],['none','Não leva nada em cima']]}/>
        {limit === 'limit' && !g.fragile && <Num label="Limite em cima" unit="kg" min={1} max={30000} value={g.maxTop} onValue={maxTop => put({maxTop})}/>}</div></fieldset>
    <div className="form-grid"><Num label="Quantidade em armazém" min={-9999} value={g.stock} onValue={stock => put({stock})}/><Num label="Avisar abaixo de" value={g.min} onValue={min => put({min})}/></div>
    <fieldset className="swatches"><legend>Cor na vista 3D</legend><div>{COLORS.map((c,i) => <label key={c} title={`Cor ${i + 1}`}><input type="radio" name="color" checked={g.color === c} onChange={() => put({color:c})} aria-label={`Cor ${i + 1}`}/><i style={{background:c}}>{g.color === c && <Icon name="Check" size={16}/>}</i></label>)}</div></fieldset>
  </Form>;
}
