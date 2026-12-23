// Entregas enviadas por outro programa numa ligação: mostram-se primeiro, só entram com o acordo de quem está aqui.
import {useMemo} from 'react';
import {readOrders} from '../cargo/intake';
import {go} from '../data/router';
import {getData, orderState, save, today, uid} from '../data/store';
import {toast} from '../ui/dialogs';
import {Badge, Btn, dateLabel, Empty, Heading, plural} from '../ui/kit';

const read = (code: string) => { const s = atob(code.replace(/-/g,'+').replace(/_/g,'/')); return JSON.parse(new TextDecoder().decode(Uint8Array.from(s,c => c.charCodeAt(0)))) as unknown; };
export function Receber({code}: {code: string}) {
  const got = useMemo(() => { try { return {...readOrders(read(code),getData().goods,uid,today()),error:''}; } catch (e) { return {orders:[],goods:[],rough:0,error:e instanceof SyntaxError || e instanceof DOMException ? 'A ligação veio incompleta. Envie outra vez a partir do outro programa.' : (e as Error).message}; } },[code]);
  if (got.error) return <main id="main"><Heading title="Receber entregas" scene="entregas"/><Empty icon="TriangleAlert" title="Não foi possível ler as entregas" text={got.error}><Btn onClick={() => go('dia')}>Ir para o dia</Btn></Empty></main>;
  const {orders,loads,goods} = getData(), names = new Map([...goods,...got.goods].map(g => [g.id,g])), before = (id: string) => orders.find(o => o.id === id), locked = (id: string) => { const o = before(id); return Boolean(o && orderState(o,loads) !== 'open'); }, fresh = got.orders.filter(o => !locked(o.id));
  const accept = () => {
    const used = new Set(fresh.flatMap(o => o.lines.map(l => l.goodsId))); got.goods.filter(g => used.has(g.id)).forEach(g => save('goods',g));
    fresh.forEach(o => { const old = before(o.id); save('orders',old ? {...o,address:o.address || old.address,service:old.service} : o); });
    toast(`${plural(fresh.length,'entrega recebida','entregas recebidas')}.`); history.replaceState(null,'','#dia'); window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
  return <main id="main" data-page="receber"><Heading title={plural(got.orders.length,'entrega para receber','entregas para receber')} scene="entregas" note={`Vêm de ${got.orders[0].source === 'woobzy' ? 'WoobzY' : got.orders[0].source}. Confirme antes de juntar ao dia.`}/>
    {got.orders.map(o => <section className="page-section" key={o.id}><div className="section-heading"><h2>{o.name}</h2>{locked(o.id) ? <Badge tone="amber">Já está numa carga</Badge> : before(o.id) ? <Badge>Atualiza a que cá está</Badge> : <Badge tone="green">Nova</Badge>}</div><p className="muted">{[o.number,dateLabel(o.date),o.address,o.phone].filter(Boolean).join(' · ')}</p>{o.note && <p>{o.note}</p>}
      <ul className="left-list">{o.lines.map(l => { const g = names.get(l.goodsId)!; return <li key={l.id}><span><strong>{l.qty} × {g.name}</strong><small>{g.code}</small></span>{l.pick && <Badge>Recolher</Badge>}{g.rough && <Badge tone="amber">Sem medidas</Badge>}</li>; })}</ul></section>)}
    {got.rough > 0 && <p className="state-caption" data-tone="amber">{plural(got.rough,'artigo vem','artigos vêm')} sem medidas. Entram com medidas provisórias, para confirmar em Mercadoria antes de carregar.</p>}
    <div className="record-buttons"><Btn look="primary" icon="Check" disabled={!fresh.length} onClick={accept} data-testid="accept-orders">Receber {plural(fresh.length,'entrega','entregas')}</Btn><Btn onClick={() => go('dia')}>Não receber</Btn></div></main>;
}
