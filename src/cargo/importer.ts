// Excel, CSV ou texto colado de uma folha. Reconhece as colunas pelo nome e diz o que está errado em cada linha.
export interface Row { row: number; name: string; code: string; l: number; w: number; h: number; weight: number; qty: number; stop: string; turn: boolean; tip: boolean; fragile: boolean; maxTop: number | null; family: 'geral' | 'alimentos' | 'quimicos'; errors: string[] }
export const HEADERS = ['Artigo','Código','Comprimento (cm)','Largura (cm)','Altura (cm)','Peso (kg)','Quantidade','Entrega','Pode rodar','Pode deitar','Frágil','Peso máximo em cima (kg)','Família'];
export const fold = (text: unknown) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const NAMES: [keyof Row, RegExp][] = [
  ['maxTop',/em cima|empilh/],['code',/codigo|ean|barras|referencia|^ref|sku/],['l',/comprimento|^comp|profund|length|^c \(|^c$/],['w',/largura|^larg|width|^l \(|^l$/],['h',/altura|^alt|height|^a \(|^a$/],
  ['weight',/peso|weight|^kg/],['qty',/quant|^qt|^un/],['stop',/entrega|paragem|destino|cliente/],['turn',/rodar/],['tip',/deitar|tombar/],['fragile',/fragil/],['family',/familia|classe|categoria/],['name',/artigo|nome|designa|descri|produto|item/]
];
export function parseText(text: string): string[][] {
  const first = text.split('\n',1)[0], mark = ['\t',';',','].map(c => [c,first.split(c).length] as const).sort((a,b) => b[1] - a[1])[0][0];
  const out: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === mark) { out.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { out.at(-1)!.push(cell); cell = ''; out.push([]); }
    else if (c !== '\r') cell += c;
  }
  out.at(-1)!.push(cell);
  return out.filter(r => r.some(x => x.trim()));
}
export function num(value: unknown): number {
  if (typeof value === 'number') return value;
  let text = String(value ?? '').replace(/\s|cm|kg|un\.?/gi,'');
  if (!text) return NaN;
  if (text.includes(',')) text = text.replace(/\./g,'').replace(',','.');
  return Number(text);
}
const yes = (value: unknown, otherwise: boolean) => { const t = fold(value); return t ? /^(s|sim|x|1|true|verdadeiro|y|yes)$/.test(t) : otherwise; };
export function readRows(table: unknown[][]): {rows: Row[]; missing: string[]} {
  const at = table.findIndex(r => { const f = r.map(fold); return NAMES.filter(([,re]) => f.some(x => re.test(x))).length >= 4; });
  if (at < 0) return {rows:[],missing:['Artigo','Comprimento','Largura','Altura','Peso']};
  const col = new Map<keyof Row,number>();
  table[at].forEach((title,i) => { const hit = NAMES.find(([key,re]) => !col.has(key) && re.test(fold(title))); if (hit) col.set(hit[0],i); });
  const missing = ([['name','Artigo'],['l','Comprimento'],['w','Largura'],['h','Altura'],['weight','Peso']] as const).filter(([k]) => !col.has(k)).map(([,t]) => t);
  if (missing.length) return {rows:[],missing};
  const rows = table.slice(at + 1).map((cells,i) => {
    const get = (k: keyof Row) => col.has(k) ? cells[col.get(k)!] : undefined, errors: string[] = [], family = fold(get('family')), top = num(get('maxTop'));
    const size = (k: 'l' | 'w' | 'h', title: string) => { const n = num(get(k)); if (!(n > 0)) errors.push(`${title} em falta`); else if (n > 2000) errors.push(`${title} acima de 20 m`); return n || 0; };
    const row: Row = {row:at + i + 2,name:String(get('name') ?? '').trim(),code:String(get('code') ?? '').trim(),l:size('l','Comprimento'),w:size('w','Largura'),h:size('h','Altura'),weight:num(get('weight')),
      qty:col.has('qty') ? num(get('qty')) : 1,stop:String(get('stop') ?? '').trim(),turn:yes(get('turn'),true),tip:yes(get('tip'),false),fragile:yes(get('fragile'),false),maxTop:Number.isFinite(top) && top >= 0 ? top : null,
      family:/quim/.test(family) ? 'quimicos' : /alim/.test(family) ? 'alimentos' : 'geral',errors};
    if (!row.name) errors.push('Artigo em falta');
    if (!(row.weight >= 0)) { errors.push('Peso em falta'); row.weight = 0; }
    if (!(row.qty >= 1) || !Number.isInteger(row.qty)) errors.push('Quantidade tem de ser inteira');
    return row;
  }).filter(r => r.name || r.l || r.w || r.h);
  return {rows,missing:[]};
}
