// Fichas dos locais: o que o motorista encontra lá e o tempo que isso custa.
import {outside} from './roads';
import {distance, readSpot} from './route';
import type {Load, Place, Vehicle} from './types';

const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
// A morada manda; sem ela, o nome. Coordenadas a menos de 60 metros são o mesmo sítio.
export function placeOf(places: Place[], at: {name: string; address: string}): Place | undefined {
  const spot = readSpot(at.address), address = plain(at.address), name = plain(at.name);
  const near = spot && places.map(p => ({p,s:readSpot(p.address)})).filter(x => x.s && distance(x.s,spot) < .06).sort((a,b) => distance(a.s!,spot) - distance(b.s!,spot) || Number(plain(b.p.name) === name) - Number(plain(a.p.name) === name))[0];
  if (near) return near.p;
  return address && !spot && places.find(p => plain(p.address) === address) || places.find(p => plain(p.name) === name && (!readSpot(p.address) || !spot));
}
export const ENOUGH_WAITS = 3;
// Espera que não era do trabalho: tempo no local menos o previsto só para descarregar, pela mediana.
export function waitsAt(place: Place, places: Place[], loads: Load[]) {
  const list = loads.flatMap(l => l.stops).filter(s => s.arrived && s.left && s.service && placeOf(places,s)?.id === place.id).map(s => (Date.parse(s.left!) - Date.parse(s.arrived!)) / 6e4 - s.service! + (s.hold ?? 0)).filter(n => n > -60 && n < 300).sort((a,b) => a - b);
  return {visits:list.length,wait:list.length >= ENOUGH_WAITS ? Math.max(0,Math.round(list[Math.floor(list.length / 2)])) : null};
}
// Sem espera escrita à mão, vale a que os motoristas registaram.
export const withWaits = (places: Place[], loads: Load[]): Place[] => places.map(p => p.wait !== null ? p : (w => w && w >= 3 ? {...p,wait:w} : p)(waitsAt(p,places,loads).wait));
const STAIR = .35; // minutos por volume e por andar, à mão
export const extraMinutes = (p: Place, units: number) => (p.wait ?? 0) + (p.floors > 0 ? p.lift ? 3 + units * .15 : p.floors * units * STAIR : 0) - (p.dock ? Math.min(5,units * .2) : 0);
// Porque é que este veículo não chega à porta deste local.
export function barred(p: Place | undefined, v: Vehicle): string {
  if (!p) return '';
  const o = outside(v), m = (n: number) => (n / 100).toLocaleString('pt-PT',{maximumFractionDigits:2}) + ' m';
  if (p.gate && o.tall * 100 > p.gate) return `O portão tem ${m(p.gate)} e o veículo tem ${m(o.tall * 100)} de altura`;
  if (p.long && o.long * 100 > p.long) return `Só entram veículos até ${m(p.long)} e este tem ${m(o.long * 100)}`;
  if (p.heavy && o.gross * 1000 > p.heavy) return `Só entram veículos até ${(p.heavy / 1000).toLocaleString('pt-PT')} t`;
  return '';
}
export function placeNotes(p: Place): string[] {
  const m = (n: number) => (n / 100).toLocaleString('pt-PT') + ' m';
  return [p.code && `Código da porta: ${p.code}`,p.gate && `Portão com ${m(p.gate)} de altura`,p.long && `Veículos até ${m(p.long)}`,p.heavy && `Até ${p.heavy / 1000} t`,p.dock && 'Tem cais',p.floors > 0 && `${p.floors} ${p.floors === 1 ? 'andar' : 'andares'}, ${p.lift ? 'com' : 'sem'} elevador`,p.wait && `Espera habitual de ${p.wait} min`,p.note].filter((x): x is string => Boolean(x));
}
