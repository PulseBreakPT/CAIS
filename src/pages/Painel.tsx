import {saving} from '../cargo/costs';
import {go} from '../data/router';
import {today, useData} from '../data/store';
import {Btn, Empty, euro, Heading, Icon, IconBtn, n0, plural} from '../ui/kit';
import {createLoad, LoadRow} from './Cargas';
import {isOpen, usePending} from './shared';

export function Painel() {
  usePending();
  const {loads,vehicles,goods,settings,offers} = useData(d => d), open = loads.filter(isOpen).sort((a,b) => a.date.localeCompare(b.date)), next = open.slice(0,5), low = goods.filter(g => g.min > 0 && g.stock < g.min), month = today().slice(0,7);
  const shipped = loads.filter(l => l.dispatched && (l.state === 'out' || l.state === 'done') && l.date.startsWith(month)), won = shipped.map(l => { const v = vehicles.find(x => x.id === l.vehicleId); return v ? saving(l,v,settings[0]) : null; }).filter(x => x !== null), sum = (k: 'euros' | 'co2' | 'trips') => won.reduce((s,x) => s + x[k],0);
  const hour = new Date().getHours();
  return <main id="main" data-page="painel"><Heading title={hour < 12 ? 'Bom dia' : hour < 20 ? 'Boa tarde' : 'Boa noite'} scene="painel" note={open.length ? `${plural(open.filter(l => l.date <= today()).length,'carga para sair','cargas para sair')} até hoje, ${n0(open.length)} no total.` : 'Não há cargas por sair.'} actions={<Btn look="primary" icon="Plus" onClick={createLoad}>Nova carga</Btn>}/>
    <div className="home-grid"><section className="home-loads"><div className="section-heading"><h2>A preparar</h2><Btn look="text-btn" onClick={() => go('cargas')}>Ver todas</Btn></div>{next.length ? <div className="load-list">{next.map(l => <LoadRow key={l.id} load={l}/>)}</div> : <Empty icon="Truck" title="Tudo despachado" text="Quando criar uma carga, ela aparece aqui."><Btn look="primary" icon="Plus" onClick={createLoad}>Nova carga</Btn></Empty>}</section>
      <aside className="home-side">
        <section className="page-section saved"><h2>Poupança deste mês</h2><p className="saved-value">{euro(sum('euros'))}</p>{sum('trips') > 0 ? <p>{plural(sum('trips'),'viagem evitada','viagens evitadas')} e menos {n0(sum('co2'))} kg de CO₂.</p> : <p>Indique em cada carga, no Registo, as viagens que fazia antes e a distância.</p>}</section>
        <section className="page-section"><div className="section-heading"><h2>Mercadoria em falta</h2><IconBtn icon="ArrowRight" label="Abrir mercadoria" onClick={() => go('mercadoria')}/></div>{low.length ? <ul className="left-list">{low.slice(0,6).map(g => <li key={g.id}><span><strong>{g.name}</strong><small>Mínimo {n0(g.min)}</small></span><b>{n0(g.stock)}</b></li>)}</ul> : <p className="all-good"><Icon name="CircleCheck"/>Tudo acima do mínimo.</p>}</section>
        <section className="page-section"><h2>Atalhos</h2><div className="quick-links"><a href="#mudancas"><Icon name="House"/>Orçamento de mudança</a><a href="#espaco"><Icon name="Tag"/>{offers.some(o => o.open) ? plural(offers.filter(o => o.open).length,'anúncio de espaço','anúncios de espaço') : 'Anunciar espaço livre'}</a><a href="#veiculos"><Icon name="Truck"/>{plural(vehicles.length,'veículo','veículos')}</a></div></section>
      </aside></div></main>;
}
