import {useEffect, useState} from 'react';
import {useCloud} from './data/cloud';
import {go, useHash} from './data/router';
import {isFresh, matches, useData} from './data/store';
import {close, DialogHost, pop, toast} from './ui/dialogs';
import {Btn, dims, Icon, IconBtn} from './ui/kit';
import {useRole} from './data/role';
import {Acompanhar} from './pages/Acompanhar';
import {useRoutines} from './pages/Fixas';
import {Armazem} from './pages/Armazem';
import {Carga} from './pages/Carga';
import {Comecar} from './pages/Comecar';
import {Reclamacoes} from './pages/Reclamacoes';
import {Cargas, createLoad} from './pages/Cargas';
import {Carregar} from './pages/Carregar';
import {Access, Definicoes} from './pages/Definicoes';
import {Dia, newOrder, OrderForm} from './pages/Dia';
import {Espaco} from './pages/Espaco';
import {createGoods, Mercadoria} from './pages/Mercadoria';
import {ListaCliente, Mudancas} from './pages/Mudancas';
import {Motorista} from './pages/Motorista';
import {Painel} from './pages/Painel';
import {Receber} from './pages/Receber';
import {Relatorios} from './pages/Relatorios';
import {isOpen} from './pages/shared';
import {Veiculos} from './pages/Veiculos';
import {Ver} from './pages/Ver';

const NAV: [string,string,string][] = [['painel','Painel','LayoutGrid'],['dia','Planear o dia','CalendarDays'],['acompanhar','Acompanhar','MapPin'],['cargas','Cargas','Truck'],['motorista','Motorista','Route'],['armazem','Armazém','Package'],['mercadoria','Mercadoria','Box'],['veiculos','Frota','Van'],['reclamacoes','Reclamações','MessageSquareWarning'],['relatorios','Relatórios','ChartNoAxesColumnIncreasing'],['mudancas','Mudanças','House'],['espaco','Espaço livre','Tag']];
const keep = (key: string, value: string) => { try { localStorage.setItem(key,value); } catch { /* só nesta sessão */ } };
const setTheme = (t: string) => { document.documentElement.dataset.theme = t; document.querySelector<HTMLMetaElement>('meta[name=theme-color]')?.setAttribute('content',t === 'dark' ? '#1b1819' : '#1f1b1c'); keep('cais-carga.tema',t); };
function Find() {
  const {loads,goods,vehicles} = useData(d => d), {role,sees} = useRole(), [q,setQ] = useState(''), full = q.trim().length > 0, leave = (hash: string) => { close(); go(hash); };
  const found = full ? [...loads.filter(l => matches(q,l.number,l.name,l.driver,...l.stops.map(s => s.name))).slice(0,6).map(l => ({id:l.id,icon:'Truck',title:l.name || l.number,text:l.number,run:() => leave((role === 'driver' ? 'motorista-' : 'carga-') + l.id)})),...goods.filter(g => sees('mercadoria') && matches(q,g.name,g.code)).slice(0,6).map(g => ({id:g.id,icon:'Box',title:g.name,text:dims(g),run:() => leave('mercadoria')})),...vehicles.filter(v => sees('veiculos') && matches(q,v.name,v.plate)).slice(0,4).map(v => ({id:v.id,icon:'Van',title:v.name,text:v.plate || dims(v),run:() => leave('veiculos')}))] : NAV.filter(n => sees(n[0])).map(([id,title,icon]) => ({id,icon,title,text:'Abrir página',run:() => leave(id)}));
  return <><div className="search-field"><Icon name="Search"/><input type="search" autoFocus value={q} placeholder="Carga, artigo ou veículo" aria-label="Procurar" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && found[0]) found[0].run(); }}/></div><div className="results">{found.length ? found.map(f => <button type="button" key={f.icon + f.id} className="result find-record" onClick={f.run}><Icon name={f.icon}/><span><strong>{f.title}</strong><small>{f.text}</small></span><Icon name="ArrowRight" size={16}/></button>) : <p className="muted">Nada encontrado.</p>}</div></>;
}
const find = () => pop('Procurar',<Find/>,'search-dialog');
function Links({page}: {page: string}) {
  const waiting = useData(d => d.loads.filter(isOpen).length), {sees} = useRole();
  return <>{NAV.filter(n => sees(n[0])).map(([id,title,icon]) => <a key={id} className={`nav-link${page === id ? ' active' : ''}`} href={'#' + id} aria-current={page === id ? 'page' : undefined} title={title}><Icon name={icon}/><span>{title}</span>{id === 'cargas' && waiting > 0 && <b>{waiting}</b>}</a>)}</>;
}
export function App() {
  const hash = useHash(), [name,...rest] = hash.split('-'), arg = rest.join('-'), cloud = useCloud(), {role,office,home,sees} = useRole(), company = useData(d => d.settings[0]?.company), [slim,setSlim] = useState(() => { try { return localStorage.getItem('cais-carga.menu') === '1'; } catch { return false; } }), [theme,showTheme] = useState(document.documentElement.dataset.theme), [large,setLarge] = useState(document.documentElement.dataset.textSize === 'large');
  useRoutines();
  // Primeira vez neste aparelho, sem endereço escolhido: começa-se pelo guia.
  useEffect(() => { if (!hash && isFresh()) history.replaceState(null,'','#comecar'), window.dispatchEvent(new HashChangeEvent('hashchange')); },[]); // eslint-disable-line
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); find(); } }; window.addEventListener('keydown',key); return () => window.removeEventListener('keydown',key); },[]);
  useEffect(() => { if (name === 'convite' && cloud.mode === 'guest') { pop('Juntar-me à empresa',<Access mode="join" code={arg}/>); history.replaceState(null,'','#definicoes'); } else if (name === 'convite' && cloud.mode === 'device') toast('Este convite precisa do servidor da empresa.'); },[name,arg,cloud.mode]);
  const page = name === 'carga' ? 'cargas' : name === 'receber' ? 'dia' : NAV.some(n => n[0] === name) || name === 'definicoes' || name === 'comecar' && office ? name : home, title = page === 'definicoes' ? 'Definições' : page === 'comecar' ? 'Começar' : NAV.find(n => n[0] === page)![1];
  useEffect(() => { document.title = `${name === 'ver' ? 'Plano de carga' : title} · Cais Carga`; },[title,name]);
  // Em ecrãs estreitos o separador aberto pode ficar escondido.
  useEffect(() => { document.querySelector('.flow-tabs [aria-pressed=true]')?.scrollIntoView({inline:'center',block:'nearest'}); },[hash]);
  const flip = () => { const t = theme === 'dark' ? 'light' : 'dark'; setTheme(t); showTheme(t); };
  const isPublic = name === 'ver' || name === 'lista';
  if (name === 'motorista' && arg) return <><Motorista key={arg} id={arg}/><DialogHost/></>;
  if (name === 'carregar') return <><Carregar id={arg}/><DialogHost/></>;
  const view = !isPublic && !sees(page) && page !== 'definicoes' && page !== 'comecar' ? home === 'motorista' ? <Motorista id=""/> : <Painel/> : name === 'carga' ? <Carga key={arg} id={arg}/> : name === 'cargas' ? <Cargas/> : name === 'mercadoria' ? <Mercadoria/> : name === 'acompanhar' ? <Acompanhar/> : name === 'veiculos' ? <Veiculos tab={arg}/> : name === 'dia' ? <Dia tab={arg}/> : name === 'motorista' ? <Motorista id=""/> : name === 'armazem' ? <Armazem tab={arg}/> : name === 'relatorios' ? <Relatorios/> : name === 'receber' ? <Receber code={arg}/> : name === 'mudancas' ? <Mudancas code={arg}/> : name === 'espaco' ? <Espaco/> : name === 'reclamacoes' ? <Reclamacoes tab={arg}/> : page === 'comecar' ? <Comecar step={arg}/> : name === 'definicoes' || name === 'convite' ? <Definicoes/> : home === 'motorista' ? <Motorista id=""/> : <Painel/>;
  const logo = <><img src="./assets/icone.svg" width="36" height="36" alt=""/><span className="brand-name">{company || 'Cais Carga'}<small>{company ? 'Cais Carga' : 'Planos de carga em 3D'}</small></span></>;
  if (isPublic) return <div className="workspace is-public"><div className="workspace-main"><header className="topbar"><div className="top-left"><span className="brand">{logo}</span></div><div className="tools"><IconBtn icon={theme === 'dark' ? 'Sun' : 'Moon'} label="Mudar tema" onClick={flip}/></div></header>{name === 'ver' ? <Ver code={arg}/> : <ListaCliente code={arg}/>}</div><DialogHost/></div>;
  const create = () => pop('Criar',<div className="tool-choices"><Btn icon="Truck" onClick={() => { close(); createLoad(); }}>Nova carga</Btn><Btn icon="CalendarDays" onClick={() => pop('Nova entrega',<OrderForm isNew order={newOrder()}/>,'record-dialog')}>Nova entrega</Btn><Btn icon="Box" onClick={() => createGoods()}>Novo artigo</Btn><Btn icon="House" onClick={() => { close(); go('mudancas'); }}>Orçamento de mudança</Btn></div>,'tools-dialog');
  const menu = () => pop('Menu',<><button type="button" className="menu-search" onClick={find}><Icon name="Search"/>Procurar</button><nav className="links"><div className="group"><Links page={page}/></div><div className="group utility"><a className="nav-link" href="#definicoes"><Icon name="Settings"/>Definições</a><button type="button" className="nav-link" onClick={() => { flip(); close(); }}><Icon name={theme === 'dark' ? 'Sun' : 'Moon'}/>Mudar tema</button></div></nav></>,'drawer');
  return <div className={`workspace${slim ? ' collapsed' : ''}`}><a className="skip" href="#main" onClick={e => { e.preventDefault(); const m = document.getElementById('main'); m?.setAttribute('tabindex','-1'); m?.focus(); }}>Saltar para o conteúdo</a>
    <aside className="sidebar"><a className="brand" href="#painel">{logo}</a><nav className="links" aria-label="Navegação principal"><div className="group"><Links page={page}/></div></nav><div className="links is-end"><div className="group utility"><a className={`nav-link${page === 'definicoes' ? ' active' : ''}`} href="#definicoes" title="Definições" aria-label="Definições"><Icon name="Settings"/></a><button type="button" className="nav-link" aria-label="Mudar tema" title="Mudar tema" onClick={flip}><Icon name={theme === 'dark' ? 'Sun' : 'Moon'}/></button><button type="button" className="nav-link" aria-label="Texto maior" title="Texto maior" aria-pressed={large} onClick={() => { const v = large ? 'normal' : 'large'; document.documentElement.dataset.textSize = v; keep('cais-carga.texto',v); setLarge(!large); }}><b className="text-size">{large ? 'A−' : 'A+'}</b></button></div></div></aside>
    <div className="workspace-main"><header className="topbar"><div className="top-left"><IconBtn icon="PanelLeft" className="collapse" label={slim ? 'Abrir menu' : 'Recolher menu'} onClick={() => { setSlim(!slim); keep('cais-carga.menu',slim ? '' : '1'); }}/><i className="divider"/><span className="location">{name === 'carga' ? <a href="#cargas"><Icon name="ArrowLeft" size={17}/>Todas as cargas</a> : <strong>{title}</strong>}</span><a className="mobile-home" href="#painel">{logo}</a></div><div className="tools"><button type="button" className="search" onClick={find} aria-label="Procurar"><Icon name="Search" size={18}/><span>Procurar</span><kbd>Ctrl K</kbd></button><a className="cloud-state" href="#definicoes" data-mode={cloud.error || cloud.offline ? 'late' : cloud.mode}><i/><span>{cloud.mode === 'in' ? cloud.offline || cloud.error ? cloud.pending ? `Sem rede, ${cloud.pending} por enviar` : 'Sem rede' : cloud.me!.name : 'Só neste aparelho'}</span></a></div></header>{view}</div>
    <nav className="mobile" aria-label="Acessos rápidos">{([['painel','Painel','LayoutGrid'],['cargas','Cargas','Truck'],['motorista','Voltas','Route']] as const).filter(n => sees(n[0]) && (office || n[0] !== 'painel' || role === 'warehouse')).slice(0,2).map(([id,t,ic]) => <a key={id} className={`mobile-link${page === id ? ' active' : ''}`} href={'#' + id} aria-current={page === id ? 'page' : undefined}><Icon name={ic}/>{t}</a>)}{office && <IconBtn icon="Plus" className="fab" label="Criar" onClick={create}/>}{role === 'warehouse' && <a className={`mobile-link${page === 'armazem' ? ' active' : ''}`} href="#armazem"><Icon name="Package"/>Armazém</a>}{role !== 'driver' && <a className={`mobile-link${page === 'mercadoria' ? ' active' : ''}`} href="#mercadoria"><Icon name="Box"/>Mercadoria</a>}<button type="button" className="mobile-link" onClick={menu}><Icon name="Menu"/>Menu</button></nav><DialogHost/></div>;
}
