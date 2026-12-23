// Modo carregador: um volume de cada vez, letras grandes, para usar no cais com o telemóvel ou um tablet.
import {useEffect, useMemo, useState} from 'react';
import {deckOf, onDeck} from '../cargo/decks';
import {fitted, poseText, where} from '../cargo/plan';
import {go} from '../data/router';
import type {Placed} from '../cargo/types';
import {getData, moveLoad, patchLoad, useData} from '../data/store';
import {confirm, pop, toast} from '../ui/dialogs';
import {Btn, dims, Empty, Icon, IconBtn, kg, plural} from '../ui/kit';
import {Stage} from '../view/Stage';
import {AddGoods} from './CargoTools';
import {openDoor} from './Comparar';
import {canHear, canTalk, useVoice} from './voz';
import {readCode} from './scan';
import {colorer, isOpen, stepsOf, stopColor, usePlan} from './shared';

export function Carregar({id}: {id: string}) {
  const {loads,vehicles,goods} = useData(d => d), load = loads.find(l => l.id === id), own = vehicles.find(x => x.id === load?.vehicleId), zones = load?.zones, solo = load?.solo, v = useMemo(() => own && fitted(own,{zones,solo}),[own,zones,solo]), {busy} = usePlan(load,own,goods), [turn,setTurn] = useState(0);
  const order = useMemo(() => load ? stepsOf(load,v) : [],[load?.plan,load?.loaded,v]), color = useMemo(() => load ? colorer(load.stops.length > 1 ? 'entrega' : 'artigo',goods,load) : () => '#fff',[load,goods]); // eslint-disable-line
  const at = load?.loaded.filter(k => order.some(b => b.key === k)).length ?? 0, now = order[at], started = Boolean(load && v), deck = (now ?? order.at(-1))?.deck ?? 0, num = useMemo(() => new Map(order.map((b,i) => [b.key,i + 1])),[order]);
  const pose = now ? poseText(now) : '', spoken = busy ? '' : now && v ? `${now.name}. ${where(now,order,v)}.${pose !== 'Ao comprido' ? ` ${pose}.` : ''}` : order.length ? 'Está tudo carregado.' : '', voice = useVoice(spoken,o => { if (o === 'done') done(); else if (o === 'back') undo(); else if (o === 'missing' && now) missing(); });
  // Declaradas antes da voz, que também as chama. Lê-se sempre a carga guardada, porque a ordem pode chegar atrasada.
  function done() { if (!now || busy) return; navigator.vibrate?.(30); patchLoad(id,l => l.loaded.includes(now.key) ? {} : {loaded:[...l.loaded,now.key]}); }
  function undo() { patchLoad(id,l => ({loaded:l.loaded.slice(0,-1)})); }
  function missing() { if (now) confirm({title:`Falta «${now.name}»?`,text:'O volume sai desta carga e o resto é arrumado de novo. O que já está carregado não muda.',label:'Falta, recalcular',run:() => { patchLoad(id,l => ({aside:[...l.aside,now.key]})); toast('A recalcular o que falta carregar.'); }}); }
  // O ecrã não se apaga a meio do carregamento.
  useEffect(() => { let lock: {release(): Promise<void>} | undefined, on = true; const take = () => (navigator as unknown as {wakeLock?: {request(t: string): Promise<typeof lock>}}).wakeLock?.request('screen').then(l => { if (on) lock = l; else l?.release(); }).catch(() => {}); take(); const seen = () => { if (!document.hidden) take(); }; document.addEventListener('visibilitychange',seen); return () => { on = false; lock?.release().catch(() => {}); document.removeEventListener('visibilitychange',seen); }; },[]);
  useEffect(() => { if (load?.state === 'prep' && started && order.length) moveLoad(load,'ready'); },[load?.state,started,order.length]); // eslint-disable-line
  if (!load || !v || !isOpen(load)) return <main id="main" className="loader"><Empty icon="Package" title="Esta carga não está a ser carregada" text="Abra uma carga em preparação ou pronta."><Btn onClick={() => go(load ? 'carga-' + load.id : 'cargas')}>Voltar</Btn></Empty></main>;
  const scan = () => readCode('Confirmar volume',code => {
    const g = goods.find(x => x.code === code), step = load && order[loadedNow(id,order)];
    if (!g) return {ok:false,title:'Código desconhecido',detail:code};
    if (!step) return {ok:false,title:'Já está tudo carregado',close:true};
    if (g.id !== step.goodsId) return {ok:false,title:`Agora é ${step.name}`,detail:`Leu ${g.name}`};
    patchLoad(id,l => ({loaded:[...l.loaded,step.key]})); const next = order[loadedNow(id,order)];
    return {ok:true,title:`${g.name} carregado`,detail:next ? `A seguir: ${next.name}` : 'Era o último.',close:!next};
  },'Leia o código do volume que vai pousar.');
  return <main id="main" className="loader" data-page="carregar">
    <header><IconBtn icon="X" label="Sair do modo carregador" onClick={() => go('carga-' + id)}/><span><strong>{load.name || load.number}</strong><small>{v.name}</small></span>{canTalk() && <IconBtn icon={voice.on ? 'Volume2' : 'VolumeX'} label={voice.on ? 'Desligar a voz' : 'Ligar a voz'} aria-pressed={voice.on} onClick={voice.toggle} data-testid="voice"/>}<b data-testid="loader-count">{at}<small> de {order.length}</small></b><i style={{width:(order.length ? at / order.length * 100 : 0) + '%'}}/></header>
    <Stage vehicle={deckOf(v,deck,order)} goods={goods} order={onDeck(order,deck)} step={onDeck(order.slice(0,at + (busy ? 0 : 1)),deck).length} colorOf={color} mark={b => String(num.get(b.key))} selected={now && !busy ? now.key : null} turn={turn} label={now ? `Lugar do volume ${at + 1}` : 'Carga completa'}/>
    <section className="loader-card" aria-live="polite">
      {busy ? <p className="loader-wait"><span className="spinner"/>A arrumar o que falta…</p> : now ? <>
        <div className="loader-what"><b>{at + 1}</b><span><strong>{now.name}</strong><small>{dims(now)}, {kg(now.weight)}{goods.find(g => g.id === now.goodsId)?.fragile ? ', frágil' : ''}</small></span>{load.stops.length > 1 && <em style={{background:stopColor(now.stop)}}>Entrega {now.stop + 1}</em>}</div>
        <p className="loader-where">{where(now,order,v)}.{poseText(now) !== 'Ao comprido' && <mark>{poseText(now)}</mark>}</p>
        {voice.on && <p className="voice-line" role="status"><Icon name={voice.state === 'ouvir' ? 'Mic' : 'Volume2'} size={17}/>{voice.state === 'ouvir' ? voice.last ? `Ouvi «${voice.last}». ` : 'Diga «feito», «repete», «anterior» ou «falta». ' : voice.state === 'negado' ? 'Sem acesso ao microfone: só fala, não ouve. ' : canHear() ? '' : 'Este navegador fala mas não ouve. '}</p>}
        <button type="button" className="loader-done" onClick={done} data-testid="loader-done"><Icon name="Check" size={30}/>Feito</button>
        <div className="loader-tools"><Btn icon="RotateCcw" disabled={!at} onClick={undo}>Anterior</Btn><Btn icon="ScanBarcode" onClick={scan}>Ler</Btn><Btn icon="TriangleAlert" onClick={missing} data-testid="loader-missing">Falta</Btn><Btn icon="Plus" onClick={() => pop('Apareceu mais um volume',<AddGoods loadId={id}/>,'record-dialog')}>Mais um</Btn><Btn icon="Maximize" onClick={() => setTurn(t => t + 1)}>Centrar</Btn></div>
      </> : <><div className="loader-end"><Icon name="CircleCheck" size={44}/><span><strong>{order.length ? 'Está tudo carregado' : 'Não há nada para carregar'}</strong><small>{load.plan?.left.length ? `${plural(load.plan.left.length,'volume ficou','volumes ficaram')} de fora.` : 'Confirme a amarração antes de fechar a porta.'}</small></span></div>
        <div className="loader-tools"><Btn icon="RotateCcw" disabled={!at} onClick={undo}>Anterior</Btn><Btn icon="Camera" onClick={() => openDoor(id)} data-testid="loader-door">{load.seen ? 'Porta conferida' : 'Conferir pela porta'}</Btn><Btn look="primary" icon="Truck" onClick={() => { go('carga-' + id); toast('Confirme e marque a carga como a caminho.'); }}>Concluir</Btn></div></>}
    </section>
  </main>;
}
const loadedNow = (id: string, order: Placed[]) => { const l = getData().loads.find(x => x.id === id); return l ? l.loaded.filter(k => order.some(b => b.key === k)).length : 0; };
