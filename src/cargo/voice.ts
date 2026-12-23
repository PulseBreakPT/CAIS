// O que se ouve no cais, traduzido em ordens. Curto e tolerante, porque há barulho.
export type Order = 'done' | 'back' | 'missing' | 'repeat' | 'stop' | 'how';
const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim();
const WORDS: [Order,RegExp][] = [['stop',/\b(desliga|parar|para a voz|cala|silencio)\b/],['back',/\b(anterior|desfaz|desfazer|enganei|volta atras|anula)\b/],['missing',/\b(falta|nao esta|nao ha|nao encontro)\b/],['how',/\b(onde|lugar|sitio)\b/],['repeat',/\b(repete|repetir|outra vez|como|o que)\b/],['done',/\b(feito|pronto|ja esta|esta|seguinte|proximo|ok|certo)\b/]];
export const hear = (text: string): Order | null => { const t = plain(text); return WORDS.find(([,r]) => r.test(t))?.[0] ?? null; };
const say = (n: number) => Math.round(n) >= 100 ? `${Math.floor(Math.round(n) / 100)} metro${Math.round(n) >= 200 ? 's' : ''}${Math.round(n) % 100 ? ` e ${Math.round(n) % 100}` : ''}` : `${Math.round(n)} centímetros`;
// Frases para ouvir: sem abreviaturas nem sinais.
export const aloud = (text: string) => text.replace(/(\d+) cm\b/g,(_,n) => say(Number(n))).replace(/\bkg\b/g,'quilos').replace(/×/g,'por').replace(/«|»/g,'');
