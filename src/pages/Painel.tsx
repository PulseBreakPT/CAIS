import {saving} from '../cargo/costs';
import {go} from '../data/router';
import {allDue, dueText} from '../data/due';
import {orderState, today, useData} from '../data/store';
import {isSerious} from '../cargo/checks';
import {daysLeft} from '../cargo/lots';
import {useRole} from '../data/role';
import {Btn, Empty, euro, Heading, Icon, IconBtn, n0, plural} from '../ui/kit';
import {createLoad, LoadRow} from './Cargas';
import {isOpen, usePending} from './shared';

export function Painel() {
  usePending();
  const {loads,vehicles,goods,settings,offers,orders,drivers,checks,lots} = useData(d => d), {office} = useRole(), stopped = checks.filter(isSerious), dying = lots.filter(l => l.qty > 0 && (daysLeft(l,today()) ?? 999) <= 14).sort((a,b) => a.until.localeCompare(b.until)), due = allDue(vehicles,drivers,today()).filter(d => d.state !== 'ok'), waiting = orders.filter(o => o.date <= today() && orderState(o,loads) === 'open'), rough = goods.filter(g => g.rough), running = loads.filter(l => l.state === 'out'), open = loads.filter(isOpen).sort((a,b) => a.date.localeCompare(b.date)), next = open.slice(0,5), low = goods.filter(g => g.min > 0 && g.stock < g.min), month = today().slice(0,7);
  const shipped = loads.filter(l => l.dispatched && (l.state === 'out' || l.state === 'done') && l.date.startsWith(month)), won = shipped.map(l => { const v = vehicles.find(x => x.id === l.vehicleId); return v ? saving(l,v,settings[0]) : null; }).filter(x => x !== null), sum = (k: 'euros' | 'co2' | 'trips') => won.reduce((s,x) => s + x[k],0);
  const hour = new Date().getHours();
  return <main id="main" data-page="painel"><Heading title={hour < 12 ? 'Bom dia' : hour < 20 ? 'Boa tarde' : 'Boa noite'} scene="painel" note={open.length ? `${plural(open.filter(l => l.date <= today()).length,'carga para sair','cargas para sair')} até hoje, ${n0(open.length)} no total.` : 'Não há cargas por sair.'} actions={office ? <Btn look="primary" icon="Plus" onClick={createLoad}>Nova carga</Btn> : undefined}/>
    {(stopped.length > 0 || dying.length > 0 || waiting.length > 0 || due.length > 0 || rough.length > 0 || running.length > 0) && <div className="home-now">
      {office && stopped.length > 0 && <a href="#veiculos-verificacoes" data-tone="red"><Icon name="TriangleAlert" size={24}/><span><strong>{plural(stopped.length,'veículo parado','veículos parados')}</strong><small>{vehicles.find(v => v.id === stopped[0].vehicleId)?.name}: {stopped[0].items.find(i => i.grade === 'serious')?.note}</small></span><Icon name="ArrowRight" size={18}/></a>}
      {dying.length > 0 && <a href="#armazem-lotes" data-tone="amber"><Icon name="Layers" size={24}/><span><strong>{plural(dying.length,'lote a acabar o prazo','lotes a acabar o prazo')}</strong><small>{goods.find(g => g.id === dying[0].goodsId)?.name}, lote {dying[0].code}</small></span><Icon name="ArrowRight" size={18}/></a>}
      {office && waiting.length > 0 && <a href="#dia" data-testid="go-day"><Icon name="CalendarDays" size={24}/><span><strong>{plural(waiting.length,'entrega por planear','entregas por planear')}</strong><small>Planear as voltas de hoje</small></span><Icon name="ArrowRight" size={18}/></a>}
      {office && running.length > 0 && <a href="#acompanhar"><Icon name="Truck" size={24}/><span><strong>{plural(running.length,'volta na estrada','voltas na estrada')}</strong><small>{running.map(l => { const n = l.stops.find(s => !s.proof); return n ? `a seguir, ${n.name}` : 'a regressar'; })[0]}</small></span><Icon name="ArrowRight" size={18}/></a>}
      {office && due.length > 0 && <a href="#veiculos-prazos" data-tone={due[0].state === 'late' ? 'red' : 'amber'}><Icon name="TriangleAlert" size={24}/><span><strong>{plural(due.length,'prazo a tratar','prazos a tratar')}</strong><small>{due[0].paper.name}, {due[0].owner}: {dueText(due[0]).toLowerCase()}</small></span><Icon name="ArrowRight" size={18}/></a>}
      {rough.length > 0 && <a href="#mercadoria" data-tone="amber"><Icon name="Box" size={24}/><span><strong>{plural(rough.length,'artigo por medir','artigos por medir')}</strong><small>Chegaram sem medidas de outro programa</small></span><Icon name="ArrowRight" size={18}/></a>}</div>}
    <div className="home-grid"><section className="home-loads"><div className="section-heading"><h2>A preparar</h2><Btn look="text-btn" onClick={() => go('cargas')}>Ver todas</Btn></div>{next.length ? <div className="load-list">{next.map(l => <LoadRow key={l.id} load={l}/>)}</div> : <Empty icon="Truck" title="Tudo despachado" text="Quando criar uma carga, ela aparece aqui.">{office && <Btn look="primary" icon="Plus" onClick={createLoad}>Nova carga</Btn>}</Empty>}</section>
      <aside className="home-side">
        {office && <section className="page-section saved"><h2>Poupança deste mês</h2><p className="saved-value">{euro(sum('euros'))}</p>{sum('trips') > 0 ? <p>{plural(sum('trips'),'viagem evitada','viagens evitadas')} e menos {n0(sum('co2'))} kg de CO₂.</p> : <p>Indique em cada carga, no Registo, as viagens que fazia antes e a distância.</p>}</section>}
        <section className="page-section"><div className="section-heading"><h2>Mercadoria em falta</h2><IconBtn icon="ArrowRight" label="Abrir mercadoria" onClick={() => go('mercadoria')}/></div>{low.length ? <ul className="left-list">{low.slice(0,6).map(g => <li key={g.id}><span><strong>{g.name}</strong><small>Mínimo {n0(g.min)}</small></span><b>{n0(g.stock)}</b></li>)}</ul> : <p className="all-good"><Icon name="CircleCheck"/>Tudo acima do mínimo.</p>}</section>
        {office && <section className="page-section"><h2>Atalhos</h2><div className="quick-links"><a href="#mudancas"><Icon name="House"/>Orçamento de mudança</a><a href="#espaco"><Icon name="Tag"/>{offers.some(o => o.open) ? plural(offers.filter(o => o.open).length,'anúncio de espaço','anúncios de espaço') : 'Anunciar espaço livre'}</a><a href="#veiculos"><Icon name="Truck"/>{plural(vehicles.length,'veículo','veículos')}</a></div></section>}
      </aside></div></main>;
}
