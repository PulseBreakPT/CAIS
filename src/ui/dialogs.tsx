// Um diálogo de cada vez, avisos curtos e perguntas de confirmação.
import {createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode} from 'react';
import {Btn, IconBtn} from './kit';

interface Open { id: number; title: string; body: ReactNode; look: string }
let open: Open | null = null, note = '', serial = 0, timer = 0;
const watchers = new Set<() => void>(), tell = () => watchers.forEach(w => w());
const use = <T,>(get: () => T) => useSyncExternalStore(run => { watchers.add(run); return () => { watchers.delete(run); }; },get);
export const pop = (title: string, body: ReactNode, look = '') => { open = {id:++serial,title,body,look}; tell(); };
export const close = () => { open = null; tell(); };
export const toast = (text: string) => { note = text; tell(); clearTimeout(timer); timer = window.setTimeout(() => { note = ''; tell(); },4200); };
export function confirm({title, text, label, tone, run}: {title: string; text: string; label: string; tone?: 'danger'; run: () => void}) {
  pop(title,<><p className="paragraph">{text}</p><div className="actions"><Btn onClick={close}>Voltar</Btn><Btn look="primary" tone={tone} data-testid="confirm" onClick={() => { close(); run(); }}>{label}</Btn></div></>);
}
const Dirty = createContext<(dirty: boolean) => void>(() => {});
// Formulário de diálogo: avisa antes de deitar fora o que se escreveu.
export function Form({onSubmit, children, label, icon = 'Check', extra}: {onSubmit: () => void | string | Promise<void | string>; children: ReactNode; label: string; icon?: string; extra?: ReactNode}) {
  const dirty = useContext(Dirty), [error,setError] = useState(''), [busy,setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); if (busy) return; setBusy(true); setError(''); try { const wrong = await onSubmit(); if (wrong) setError(wrong); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } };
  return <form onSubmit={submit} onInput={() => dirty(true)} aria-busy={busy}>{children}<p className="form-error" role="alert">{error}</p>
    <div className="actions">{extra}<Btn onClick={close}>Cancelar</Btn><button className="btn primary" type="submit" data-testid="form-submit">{label}</button></div></form>;
  void icon;
}
export function DialogHost() {
  const now = use(() => open), text = use(() => note), ref = useRef<HTMLDialogElement>(null), dirty = useRef(false), from = useRef<HTMLElement | null>(null), [asking,setAsking] = useState(false);
  useEffect(() => {
    const d = ref.current!;
    dirty.current = false; setAsking(false);
    if (now) { if (!d.open) { from.current = document.activeElement as HTMLElement; d.showModal(); } d.scrollTop = 0; }
    else if (d.open) { d.close(); if (from.current?.isConnected) from.current.focus({preventScroll:true}); }
  },[now?.id]); // eslint-disable-line
  useEffect(() => { const leave = () => close(); window.addEventListener('hashchange',leave); return () => window.removeEventListener('hashchange',leave); },[]);
  const leave = () => dirty.current ? setAsking(true) : close();
  return <>
    <dialog ref={ref} className={now?.look} aria-labelledby="modal-title" onCancel={e => { e.preventDefault(); asking ? setAsking(false) : leave(); }}
      onPointerDown={e => { if (e.target !== ref.current) return; const r = ref.current.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) leave(); }}>
      {now && <><div className="modal-head"><h2 id="modal-title">{now.title}</h2><IconBtn icon="X" label="Fechar" onClick={leave}/></div>
        {asking && <div className="discard" role="alertdialog" aria-label="Alterações por guardar"><span>Tem alterações por guardar.</span><div className="actions"><Btn onClick={() => setAsking(false)}>Continuar a editar</Btn><Btn onClick={close}>Descartar</Btn></div></div>}
        <div className="modal-body" key={now.id} inert={asking}><Dirty.Provider value={v => { dirty.current = v; }}>{now.body}</Dirty.Provider></div></>}
    </dialog>
    <div id="toast" className={text ? 'visible' : ''} role="status" aria-live="polite">{text && <span>{text}</span>}</div>
  </>;
}
