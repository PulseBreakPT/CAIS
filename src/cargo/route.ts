// Ordem das entregas pelo caminho mais curto. Distâncias em linha reta, corrigidas para estrada.
export interface Spot { lat: number; lon: number }
export const ROAD = 1.3;
export function distance(a: Spot, b: Spot) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const routeKm = (depot: Spot, stops: Spot[], back = true) => {
  const all = [depot,...stops,...(back ? [depot] : [])];
  return all.slice(1).reduce((sum,s,i) => sum + distance(all[i],s),0) * ROAD;
};
export function bestRoute<T extends Spot>(depot: Spot, stops: T[], back = true): T[] {
  // Vizinho mais próximo e depois desfaz cruzamentos até não haver melhoria.
  const rest = [...stops], out: T[] = [];
  let from: Spot = depot;
  while (rest.length) { rest.sort((a,b) => distance(from,a) - distance(from,b)); from = rest[0]; out.push(rest.shift()!); }
  let best = routeKm(depot,out,back), better = true;
  while (better) {
    better = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const flipped = [...out.slice(0,i),...out.slice(i,j + 1).reverse(),...out.slice(j + 1)], moved = [...out.slice(0,i),...out.slice(i + 1,j + 1),out[i],...out.slice(j + 1)];
      for (const next of [flipped,moved]) { const km = routeKm(depot,next,back); if (km < best - 1e-6) { best = km; out.splice(0,out.length,...next); better = true; } }
    }
  }
  return out;
}
// Aceita «38,72 -9,14», «38.72, -9.14» ou uma ligação de mapa com as coordenadas.
export function readSpot(text: string): Spot | null {
  const found = text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ?? text.match(/[?&](?:q|ll|query|destination)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i) ?? text.trim().match(/^(-?\d+[.,]\d+)[\s,;]+(-?\d+[.,]\d+)$/);
  if (!found) return null;
  const [lat,lon] = [found[1],found[2]].map(n => Number(n.replace(',','.')));
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? {lat,lon} : null;
}
// Procura uma morada, só quando a pessoa carrega no botão.
export interface Found extends Spot { text: string }
export async function findPlace(text: string): Promise<Found[]> {
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({format:'jsonv2',limit:'5','accept-language':'pt',q:text.trim()}));
  if (!r.ok) throw new Error(String(r.status));
  return ((await r.json()) as {lat: string; lon: string; display_name: string}[]).map(x => ({lat:Number(x.lat),lon:Number(x.lon),text:x.display_name}));
}
