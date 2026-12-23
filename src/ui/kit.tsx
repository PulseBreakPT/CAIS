// Peças partilhadas por todas as páginas.
import {useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes} from 'react';
import {num} from '../cargo/importer';

export const Icon = ({name, size = 20}: {name: string; size?: number}) => <svg className="icon" aria-hidden="true" width={size} height={size}><use href={`#i-${name}`}/></svg>;
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {icon?: string; look?: 'primary' | 'secondary' | 'text-btn'; tone?: 'danger' | 'success' | 'warning'; id?: string};
export const Btn = ({icon, look = 'secondary', tone, children, className = '', ...rest}: BtnProps) =>
  <button type="button" {...rest} className={`btn ${look} ${className}`} data-action-tone={tone}>{icon && <Icon name={icon}/>}{children}</button>;
export const IconBtn = ({icon, label, className = '', tone, ...rest}: BtnProps & {icon: string; label: string}) =>
  <button type="button" {...rest} className={`btn icon-btn ${className}`} aria-label={label} title={label} data-action-tone={tone}><Icon name={icon}/></button>;
export const Badge = ({tone = 'neutral', children}: {tone?: string; children: ReactNode}) => <span className={`badge ${tone}`}><i/>{children}</span>;
export function Heading({title, note, actions, scene, rail, meta}: {title: ReactNode; note?: ReactNode; actions?: ReactNode; scene?: string; rail?: ReactNode; meta?: ReactNode}) {
  return <header className="page-heading" data-scene={scene}>
    <div className="page-title"><h1 data-testid="page-title">{title}</h1>{note && <p>{note}</p>}{meta}</div>
    {actions && <div className="heading-actions">{actions}</div>}{rail}
  </header>;
}
export const Empty = ({icon, title, text, children}: {icon: string; title: string; text: string; children?: ReactNode}) => <div className="empty"><span className="empty-icon"><Icon name={icon} size={32}/></span><h3>{title}</h3><p>{text}</p>{children}</div>;
export const Field = ({label, hint, wide, ...rest}: InputHTMLAttributes<HTMLInputElement> & {label: string; hint?: string; wide?: boolean}) => <label className={wide ? 'is-wide' : undefined}>{label}<input {...rest}/>{hint && <span className="field-help">{hint}</span>}</label>;
export function Num({label, value, onValue, unit, min = 0, max = 99999, hint, blank, ...rest}: {label: string; value: number | null; onValue: (n: number | null) => void; unit?: string; min?: number; max?: number; hint?: string; blank?: boolean} & Omit<InputHTMLAttributes<HTMLInputElement>,'value' | 'min' | 'max'>) {
  const show = (n: number | null) => n === null || Number.isNaN(n) ? '' : String(n).replace('.',','), [text,setText] = useState(show(value)), id = useId();
  useEffect(() => { if (num(text) !== value && !(text.trim() === '' && value === null)) setText(show(value)); },[value]); // eslint-disable-line
  const n = num(text), wrong = text.trim() === '' ? !blank : !Number.isFinite(n) || n < min || n > max;
  return <label>{label}<span className="unit-field"><input {...rest} inputMode="decimal" autoComplete="off" value={text} aria-invalid={wrong || undefined} aria-describedby={hint || wrong ? id : undefined}
    ref={el => el?.setCustomValidity(wrong ? text.trim() === '' ? 'Preencha este campo.' : `Escreva um número entre ${show(min)} e ${show(max)}.` : '')}
    onChange={e => { setText(e.target.value); const next = num(e.target.value); onValue(e.target.value.trim() === '' ? null : next); }}/>{unit && <i>{unit}</i>}</span>
    {hint && <span className="field-help" id={id}>{hint}</span>}</label>;
}
export const Select = ({label, options, className, ...rest}: SelectHTMLAttributes<HTMLSelectElement> & {label: string; options: (readonly [string,string])[]}) =>
  <label className={className}>{label}<span className="select"><select {...rest}>{options.map(([v,t]) => <option key={v} value={v}>{t}</option>)}</select><Icon name="ChevronDown" size={16}/></span></label>;
export const Check = ({label, checked, onValue, hint}: {label: string; checked: boolean; onValue: (v: boolean) => void; hint?: string}) => <label className="check-line"><input type="checkbox" checked={checked} onChange={e => onValue(e.target.checked)}/><span>{label}{hint && <small>{hint}</small>}</span></label>;
export function Stepper({value, onValue, label, min = 0, max = 999}: {value: number; onValue: (n: number) => void; label: string; min?: number; max?: number}) {
  const [text,setText] = useState(String(value));
  useEffect(() => setText(String(value)),[value]);
  const commit = () => { const n = Math.round(Number(text)); if (Number.isFinite(n) && text.trim()) onValue(Math.max(min,Math.min(max,n))); setText(String(value)); };
  return <span className="stepper" role="group" aria-label={label}>
    <button type="button" aria-label={`Menos: ${label}`} disabled={value <= min} onClick={() => onValue(value - 1)}><Icon name="Minus" size={16}/></button>
    <input value={text} inputMode="numeric" aria-label={label} onFocus={e => e.target.select()} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}/>
    <button type="button" aria-label={`Mais: ${label}`} disabled={value >= max} onClick={() => onValue(value + 1)}><Icon name="Plus" size={16}/></button>
  </span>;
}
export const Segments = <T extends string>({label, value, onValue, items}: {label: string; value: T; onValue: (v: T) => void; items: (readonly [T,string,string?])[]}) =>
  <div className="segments" role="group" aria-label={label}>{items.map(([v,t,ic]) => <button type="button" key={v} className={`btn segment${v === value ? ' active' : ''}`} aria-pressed={v === value} onClick={() => onValue(v)}>{ic && <Icon name={ic} size={17}/>}{t}</button>)}</div>;
export function Meter({label, pct, text, tone}: {label: string; pct: number; text: string; tone?: 'red' | 'amber' | 'green'}) {
  return <div className="meter" data-tone={tone ?? (pct > 100.05 ? 'red' : undefined)}><span>{label}</span><b>{Math.round(pct)}<small>%</small></b><i role="presentation"><u style={{width:Math.max(0,Math.min(100,pct)) + '%'}}/></i><small>{text}</small></div>;
}
export const Search = ({value, onValue, label, placeholder}: {value: string; onValue: (v: string) => void; label: string; placeholder: string}) => <span className="find-box"><Icon name="Search" size={18}/><input type="search" value={value} aria-label={label} placeholder={placeholder} onChange={e => onValue(e.target.value)}/></span>;

const f = (digits: number) => new Intl.NumberFormat('pt-PT',{maximumFractionDigits:digits,useGrouping:'always' as never});
export const n0 = (n: number) => f(0).format(n), n1 = (n: number) => f(1).format(n);
export const kg = (n: number) => (Math.abs(n) < 10 ? n1(n) : n0(n)) + ' kg', m3 = (n: number) => f(2).format(n) + ' m³';
export const euro = (n: number) => new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(n);
export const plural = (n: number, one: string, many: string) => `${n0(n)} ${n === 1 ? one : many}`;
export const dims = (x: {l: number; w: number; h: number}) => [x.l,x.w,x.h].map(n1).join(' × ') + ' cm';
export const dateLabel = (date: string) => { if (!date) return 'Sem data'; const t = new Date(date + 'T12:00:00Z').toLocaleDateString('pt-PT',{weekday:'short',day:'numeric',month:'short'}).replace(/\./g,''); return t[0].toUpperCase() + t.slice(1); };
