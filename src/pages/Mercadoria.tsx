import {useEffect, useState} from 'react';
import {ask} from '../cargo/client';
import type {Fit} from '../cargo/solve';
import type {Goods} from '../cargo/types';
import {findGoods, getData, matches, remove, shift, uid, useData} from '../data/store';
import {confirm, pop, toast} from '../ui/dialogs';
import {Badge, Btn, dims, Empty, Heading, Icon, IconBtn, kg, n0, plural, Search, Segments, Stepper} from '../ui/kit';
import {IsoView} from '../view/IsoView';
import {Importer} from './CargoTools';
import {GoodsForm, newGoods} from './GoodsForm';
import {KIND_ICONS, kindName} from './names';
import {SeePallet} from './LoadTools';
import {TEMP_NAMES} from '../cargo/plan';
import {readCode} from './scan';

export const createGoods = (code = '') => pop('Novo artigo',<GoodsForm isNew goods={newGoods({code})}/>,'record-dialog');
function HowMany({goods:g}: {goods: Goods}) {
  const vehicles = useData(d => d.vehicles), [fits,setFits] = useState<Fit[] | null>(null);
  useEffect(() => { let on = true; ask({type:'capacity',goods:g,vehicles}).then(r => { if (on) setFits(r); }).catch(e => toast(e.message)); return () => { on = false; }; },[]); // eslint-disable-line
  return fits ? <ul className="fit-list">{[...fits].sort((a,b) => a.placed - b.placed).map(f => { const v = vehicles.find(x => x.id === f.vehicleId)!; return <li key={v.id}><IsoView vehicle={v} boxes={[]} colorOf={() => g.color}/><span><strong>{v.name}</strong><small>{f.placed ? `${n0(f.volumePct)}% do espaço, ${kg(f.placed * g.weight)}` : 'Não cabe'}</small></span><b>{f.placed >= 500 ? '500+' : f.placed}</b></li>; })}</ul> : <p className="waiting" role="status"><span className="spinner"/>A encher {plural(vehicles.length,'veículo','veículos')}…</p>;
}
export function Mercadoria() {
  const {goods:all,loads} = useData(d => d), goods = all.filter(g => !g.build || g.stock > 0), [q,setQ] = useState(''), [show,setShow] = useState<'todos' | 'falta' | 'medidas'>('todos'), low = goods.filter(g => g.min > 0 && g.stock < g.min), rough = goods.filter(g => g.rough), list = (show === 'falta' ? low : show === 'medidas' ? rough : goods).filter(g => matches(q,g.name,g.code,g.spot,kindName(g.kind))).sort((a,b) => a.name.localeCompare(b.name,'pt'));
  const edit = (g: Goods) => g.build ? pop(g.name,<SeePallet goods={g}/>,'record-dialog') : pop(g.name,<GoodsForm isNew={false} goods={g}/>,'record-dialog'), used = (id: string) => loads.some(l => (l.state === 'prep' || l.state === 'ready') && l.lines.some(x => x.goodsId === id));
  const menu = (g: Goods) => pop(g.name,<div className="tool-choices"><Btn icon="SquarePen" onClick={() => edit(g)}>Editar</Btn><Btn icon="Truck" onClick={() => pop(`Quantos cabem: ${g.name}`,<HowMany goods={g}/>,'record-dialog')}>Quantos cabem em cada veículo</Btn><Btn icon="Copy" onClick={() => pop('Novo artigo',<GoodsForm isNew goods={{...g,id:uid(),code:'',name:g.name + ' (cópia)',stock:0}}/>,'record-dialog')}>Duplicar</Btn><Btn icon="Trash2" tone="danger" onClick={() => used(g.id) ? toast('Está numa carga por sair. Tire-o de lá primeiro.') : confirm({title:`Eliminar «${g.name}»?`,text:'O artigo sai do catálogo. As cargas já feitas mantêm o plano.',label:'Eliminar artigo',tone:'danger',run:() => remove('goods',g.id)})}>Eliminar</Btn></div>,'tools-dialog');
  const scan = () => readCode('Procurar mercadoria',code => { const g = findGoods(code); setTimeout(() => g ? edit(g) : createGoods(code),0); return {ok:Boolean(g),title:g ? g.name : 'Artigo novo',detail:code,close:true}; });
  return <main id="main" data-page="mercadoria"><Heading title="Mercadoria" scene="produtos" note="O seu catálogo, com medidas, peso e o que há em armazém." actions={<><Btn icon="Upload" onClick={() => pop('Importar artigos',<Importer/>,'record-dialog')}>Importar</Btn><Btn look="primary" icon="Plus" onClick={() => createGoods()} data-testid="new-goods">Novo artigo</Btn></>}/>
    <div className="lookup"><Search value={q} onValue={setQ} label="Procurar mercadoria" placeholder="Nome, código ou forma"/><Btn icon="ScanBarcode" onClick={scan}>Ler código</Btn>{low.length + rough.length > 0 && <Segments label="Mostrar" value={show} onValue={setShow} items={[['todos','Todos'],...(low.length ? [['falta',`Em falta (${low.length})`] as const] : []),...(rough.length ? [['medidas',`Por medir (${rough.length})`] as const] : [])]}/>}</div>
    {list.length ? <ul className="goods-list">{list.map(g => <li key={g.id}><button type="button" className="goods-main" onClick={() => edit(g)} data-testid={'goods-' + g.id}><i style={{background:g.color}}><Icon name={KIND_ICONS[g.kind] ?? 'Box'} size={22}/></i><span><strong>{g.name}</strong><small>{[g.spot,g.code || kindName(g.kind)].filter(Boolean).join(' · ')}</small></span></button>
      <span className="goods-size"><strong>{dims(g)}</strong><small>{kg(g.weight)}</small></span><span className="goods-tags">{g.rough && <Badge tone="amber">Confirmar medidas</Badge>}{g.temp && g.temp !== 'seco' && <Badge tone="blue">{TEMP_NAMES[g.temp]}</Badge>}{g.adr && <Badge tone="amber">UN {g.adr.un}</Badge>}{g.build && <Badge>Palete montada</Badge>}{g.fragile && <Badge tone="red">Frágil</Badge>}{g.family !== 'geral' && <Badge tone={g.family === 'quimicos' ? 'amber' : 'green'}>{g.family === 'quimicos' ? 'Químicos' : 'Alimentos'}</Badge>}{g.tip && <Badge>Pode deitar</Badge>}{!g.fragile && g.maxTop === 0 && <Badge>Nada em cima</Badge>}</span>
      <span className={`goods-stock${g.min > 0 && g.stock < g.min ? ' is-low' : ''}`}><Stepper label={`Em armazém: ${g.name}`} min={-9999} max={99999} value={g.stock} onValue={stock => { const now = getData().goods.find(x => x.id === g.id); if (now) shift(g.id,stock - now.stock,'acerto'); }}/><small>{g.min > 0 && g.stock < g.min ? `Mínimo ${n0(g.min)}` : 'em armazém'}</small></span><IconBtn icon="Ellipsis" label={`Mais ações: ${g.name}`} aria-haspopup="dialog" onClick={() => menu(g)}/></li>)}</ul>
      : <Empty icon="Box" title={q ? 'Sem resultados' : 'O catálogo está vazio'} text={q ? 'Experimente outra palavra.' : 'Guarde os artigos habituais e crie cargas em segundos.'}>{!q && <Btn look="primary" icon="Plus" onClick={() => createGoods()}>Novo artigo</Btn>}</Empty>}</main>;
}
