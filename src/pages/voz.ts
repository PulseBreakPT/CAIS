// Voz no cais: o telemóvel fala sempre que o navegador souber, e ouve onde houver reconhecimento.
import {useEffect, useRef, useState} from 'react';
import {aloud, hear, type Order} from '../cargo/voice';

interface Heard { results: ArrayLike<ArrayLike<{transcript: string}> & {isFinal: boolean}>; resultIndex: number }
interface Ear { lang: string; continuous: boolean; interimResults: boolean; start(): void; abort(): void; onresult: ((e: Heard) => void) | null; onend: (() => void) | null; onerror: ((e: {error: string}) => void) | null }
const Maker = () => { const w = window as unknown as {SpeechRecognition?: new () => Ear; webkitSpeechRecognition?: new () => Ear}; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
export const canTalk = () => 'speechSynthesis' in window, canHear = () => Boolean(Maker());
export function useVoice(text: string, run: (o: Order) => void) {
  const [on,setOn] = useState(false), [state,setState] = useState<'' | 'ouvir' | 'negado'>(''), [last,setLast] = useState(''), act = useRef(run), ear = useRef<Ear | null>(null), live = useRef(false), busy = useRef(false), words = useRef(text);
  act.current = run; words.current = text;
  // Enquanto fala não ouve, para não obedecer a si próprio.
  const listen = () => {
    const M = Maker(); if (!M || !live.current || busy.current || ear.current) return;
    const e = new M(); ear.current = e; e.lang = 'pt-PT'; e.continuous = true; e.interimResults = false;
    e.onresult = r => { for (let i = r.resultIndex; i < r.results.length; i++) if (r.results[i].isFinal) { const t = r.results[i][0].transcript.trim(), o = hear(t); setLast(t); if (o === 'stop') return stop(); if (o === 'repeat' || o === 'how') say(words.current); else if (o) act.current(o); } };
    e.onerror = x => { if (x.error === 'not-allowed' || x.error === 'service-not-allowed') { setState('negado'); live.current = true; ear.current = null; } };
    e.onend = () => { if (ear.current === e) { ear.current = null; if (live.current && !busy.current) setTimeout(listen,300); } };
    try { e.start(); setState('ouvir'); } catch { ear.current = null; }
  };
  const say = (t: string) => {
    if (!canTalk() || !live.current) return;
    ear.current?.abort(); ear.current = null; busy.current = true; speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(aloud(t)), voices = speechSynthesis.getVoices(); u.lang = 'pt-PT'; u.voice = voices.find(v => v.lang === 'pt-PT') ?? voices.find(v => v.lang.startsWith('pt')) ?? null; u.rate = 1.02;
    const done = () => { if (!busy.current) return; busy.current = false; listen(); }; u.onend = done; u.onerror = done; setTimeout(done,2500 + t.length * 110); speechSynthesis.speak(u);
  };
  function stop() { live.current = false; busy.current = false; ear.current?.abort(); ear.current = null; if (canTalk()) speechSynthesis.cancel(); setOn(false); setState(''); }
  useEffect(() => { if (on) say(text); },[text,on]); // eslint-disable-line
  useEffect(() => stop,[]); // eslint-disable-line
  return {on,state,last,toggle:() => { if (on) return stop(); live.current = true; setState(''); setOn(true); },say};
}
