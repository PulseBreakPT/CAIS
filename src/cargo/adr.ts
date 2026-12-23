// Matérias perigosas em embalagens. Regras lidas no texto do ADR: 1.1.3.6 (quantidades por unidade de transporte),
// 7.5.2 (carga em comum) e 7.5.4 (alimentos). Onde o texto põe condições que daqui não se veem, separa-se.
// É uma ajuda para ver o problema cedo: quem confirma é o conselheiro de segurança.
import type {Adr, Goods, Vehicle} from './types';

export const LABELS: [string,string][] = [['1','1 Explosivos'],['1.4','1.4 Explosivos, risco menor'],['1.4S','1.4S Explosivos, grupo S'],['1.5','1.5 Explosivos'],['1.6','1.6 Explosivos'],['2.1','2.1 Gases inflamáveis'],['2.2','2.2 Gases não inflamáveis'],['2.3','2.3 Gases tóxicos'],['3','3 Líquidos inflamáveis'],['4.1','4.1 Sólidos inflamáveis'],['4.2','4.2 Inflamação espontânea'],['4.3','4.3 Gases inflamáveis com água'],['5.1','5.1 Comburentes'],['5.2','5.2 Peróxidos orgânicos'],['6.1','6.1 Tóxicos'],['6.2','6.2 Infecciosos'],['7','7 Radioativos'],['8','8 Corrosivos'],['9','9 Perigos diversos']];
export const LIMIT = 1000, POINTS: Record<Adr['cat'],number> = {0:Infinity,1:50,2:3,3:1,4:0};
const NOTE_A = ['0081','0082','0084','0241','0331','0332','0482','1005','1017']; // categoria 1, a multiplicar por 20
const WITH_FOOD9 = ['2212','2315','2590','3151','3152','3245'], LIFE = ['2990','3072','3268'];
export const isBlast = (label: string) => label.startsWith('1');
const all = (a: Adr) => [a.label,...a.sub];
export function points(a: Adr, units = 1) { return a.lq || a.cat === 4 ? 0 : a.cat === 0 ? Infinity : a.qty * units * (a.cat === 1 && NOTE_A.includes(a.un) ? 20 : POINTS[a.cat]); }

export interface Mixed { family?: string; adr?: Adr | null }
// Devolve o motivo quando dois volumes não podem ir no mesmo veículo. Camião e reboque contam em separado.
export function clash(x: Mixed, y: Mixed): string {
  const a = x.adr, b = y.adr;
  for (const [d,o] of [[a,y],[b,x]] as const) if (d && !d.lq && o.family === 'alimentos' && (all(d).some(l => l === '6.1' || l === '6.2') || d.label === '9' && WITH_FOOD9.includes(d.un))) return 'Tóxicos e infecciosos não vão junto de alimentos (ADR 7.5.4)';
  if (!a || !b) return '';
  const boomA = !a.lq && all(a).some(isBlast), boomB = !b.lq && all(b).some(isBlast);
  if (!boomA && !boomB) return '';
  // Quantidades limitadas só vão com explosivos da divisão 1.4 (7.5.2.4).
  if (a.lq || b.lq) { const boom = a.lq ? b : a; return boom.label.startsWith('1.4') || ['0161','0499'].includes(boom.un) ? '' : 'Quantidades limitadas não vão com explosivos (ADR 7.5.2.4)'; }
  if (boomA && boomB) {
    if (a.un === b.un || a.label === '1.4S' && isBlast(b.label) || b.label === '1.4S' && isBlast(a.label)) return '';
    return 'Explosivos diferentes: só com os grupos de compatibilidade confirmados (ADR 7.5.2.2)';
  }
  const boom = boomA ? a : b, other = boomA ? b : a;
  if (boom.label === '1.4S' || isBlast(boom.label) && other.label === '9' && LIFE.includes(other.un) || boom.label === '5.2' && other.label === '5.2') return '';
  return 'Explosivos não vão com outras matérias perigosas (ADR 7.5.2.1)';
}
export interface AdrSum { count: number; points: number; full: boolean; lqWeight: number; rows: {goods: Goods; units: number; points: number}[]; clashes: string[] }
// Soma da carga inteira, camião e reboque juntos, porque o limite é da unidade de transporte.
export function adrOf(load: {lines: {goodsId: string; qty: number}[]}, goods: Map<string,Goods>): AdrSum | null {
  const units = new Map<string,number>();
  for (const l of load.lines) { const g = goods.get(l.goodsId); if (!g) continue; const add = (id: string, n: number) => units.set(id,(units.get(id) ?? 0) + n); if (g.build) for (const p of g.build) add(p.goodsId,l.qty); else add(g.id,l.qty); }
  const rows = [...units].flatMap(([id,n]) => { const g = goods.get(id); return g?.adr ? [{goods:g,units:n,points:points(g.adr,n)}] : []; });
  if (!rows.length) return null;
  const list = [...units.keys()].map(id => goods.get(id)).filter(g => g !== undefined), clashes = new Set<string>();
  list.forEach((a,i) => list.slice(i + 1).forEach(b => { const why = clash(a,b); if (why) clashes.add(why); }));
  const total = rows.reduce((s,r) => s + r.points,0);
  return {count:rows.reduce((s,r) => s + r.units,0),points:total,full:total > LIMIT,lqWeight:rows.filter(r => r.goods.adr!.lq).reduce((s,r) => s + r.units * r.goods.weight,0),rows,clashes:[...clashes]};
}
export function duties(sum: AdrSum, v?: Pick<Vehicle,'front' | 'rear'>): string[] {
  if (sum.full) return ['Motorista com certificado ADR válido','Painéis cor de laranja à frente e atrás','Instruções escritas na cabina','Extintores e equipamento do ADR para este veículo','Documento de transporte com todas as matérias','Atenção aos túneis com restrição'];
  if (sum.points > 0) return ['Documento de transporte com as quantidades por categoria','Um extintor de pó de 2 kg','Quem carrega e conduz com a formação do capítulo 1.3'];
  return sum.lqWeight > 8000 && v && v.front.max + v.rear.max > 12000 ? ['Mais de 8 toneladas em quantidades limitadas: o veículo leva a marca à frente e atrás'] : ['Volumes com a marca de quantidade limitada'];
}
// Categoria de transporte habitual. É um ponto de partida: a coluna 15 da tabela A é que manda.
export function guessCat(label: string, group: Adr['group']): Adr['cat'] {
  if (label === '1.4S') return 4;
  if (label.startsWith('1')) return label.startsWith('1.4') || label === '1.6' ? 2 : 1;
  if (label === '2.1') return 2; if (label === '2.2') return 3; if (label === '2.3') return 1;
  if (label === '7') return 0;
  if (label === '4.2' && group === 'I') return 0;
  if (label === '6.1' && group === 'III') return 2;
  return group === 'I' ? 1 : group === 'II' ? 2 : 3;
}
type Known = Omit<Adr,'qty'>;
const k = (un: string, name: string, label: string, group: Adr['group'], cat: Adr['cat'], tunnel: string, sub: string[] = []): Known => ({un,name,label,sub,group,cat,tunnel});
// Matérias frequentes, para não começar do zero.
export const COMMON: Known[] = [
  k('1202','Gasóleo','3','III',3,'D/E'), k('1203','Gasolina','3','II',2,'D/E'), k('1263','Tintas','3','III',3,'D/E'), k('1133','Adesivos inflamáveis','3','III',3,'D/E'), k('1170','Etanol','3','II',2,'D/E'), k('1219','Isopropanol','3','II',2,'D/E'), k('1950','Aerossóis inflamáveis','2.1','',2,'D'), k('1057','Isqueiros','2.1','',2,'D'), k('1965','Mistura de gases de petróleo','2.1','',2,'B/D'), k('1978','Propano','2.1','',2,'B/D'), k('1011','Butano','2.1','',2,'B/D'), k('1001','Acetileno dissolvido','2.1','',2,'B/D'), k('1072','Oxigénio comprimido','2.2','',3,'E',['5.1']), k('1066','Azoto comprimido','2.2','',3,'E'),
  k('1791','Hipoclorito em solução','8','III',3,'E'), k('1824','Hidróxido de sódio em solução','8','II',2,'E'), k('1789','Ácido clorídrico','8','II',2,'E'), k('2794','Baterias com ácido','8','',3,'E'), k('2014','Peróxido de hidrogénio','5.1','II',2,'E',['8']), k('3480','Baterias de lítio','9','',2,'E'), k('3481','Baterias de lítio com equipamento','9','',2,'E'), k('3077','Perigosa para o ambiente, sólida','9','III',3,'-'), k('3082','Perigosa para o ambiente, líquida','9','III',3,'-')
];
// Distintivo curto para listas e desenhos.
export const adrText = (a: Adr) => `UN ${a.un}, ${[a.label,...a.sub].join(' + ')}${a.group ? ', ' + a.group : ''}${a.lq ? ', quantidade limitada' : ''}`;
