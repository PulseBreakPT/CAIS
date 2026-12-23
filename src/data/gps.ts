// Posição do veículo, só enquanto o motorista a partilha e só durante a volta. O navegador deixa de a dar com o ecrã apagado, por isso pede-se para o manter ligado.
import {useEffect, useState, useSyncExternalStore} from 'react';
import {api, isIn, useCloud} from './cloud';

interface Share { loadId: string; at: number; error: string }
const KEY = 'cais-carga.gps', none: Share = {loadId:'',at:0,error:''};
let share = none, watcher = 0, sent = 0, awake: {release(): Promise<void>} | null = null;
const watchers = new Set<() => void>(), set = (m: Partial<Share>) => { share = {...share,...m}; watchers.forEach(w => w()); };
export const useShare = () => useSyncExternalStore(run => { watchers.add(run); return () => { watchers.delete(run); }; },() => share);
export const wasSharing = (id: string) => { try { return localStorage.getItem(KEY) === id; } catch { return false; } };
const light = async () => { try { awake = await (navigator as unknown as {wakeLock?: {request(k: 'screen'): Promise<typeof awake>}}).wakeLock?.request('screen') ?? null; } catch { /* o aparelho não deixa */ } };
document.addEventListener('visibilitychange',() => { if (share.loadId && !document.hidden) light(); });
export function startShare(loadId: string) {
  if (!('geolocation' in navigator)) return set({error:'Este aparelho não dá a posição.'});
  if (watcher) navigator.geolocation.clearWatch(watcher);
  sent = 0; set({loadId,at:0,error:''}); try { localStorage.setItem(KEY,loadId); } catch { /* só nesta sessão */ } light();
  watcher = navigator.geolocation.watchPosition(async p => {
    if (Date.now() - sent < 45_000 || !share.loadId) return;
    const was = sent; sent = Date.now();
    try { const r = await api<{ok: boolean}>('/position',{loadId,lat:p.coords.latitude,lon:p.coords.longitude,acc:p.coords.accuracy}); if (!share.loadId) return; if (r.ok) set({at:Date.now(),error:''}); else sent = was; } catch (e) { sent = Date.now() - 30_000; set({error:(e as Error).message}); }
  },e => { if (e.code === 1) { stopShare(false); set({error:'O navegador não autorizou a posição. Pode mudar isso nas permissões do site.'}); } else set({error:'À procura de sinal de GPS.'}); },{enableHighAccuracy:true,maximumAge:20_000,timeout:60_000});
}
export function stopShare(tell = true) {
  const id = share.loadId; if (watcher) navigator.geolocation.clearWatch(watcher); watcher = 0; awake?.release().catch(() => {}); awake = null; try { localStorage.removeItem(KEY); } catch { /* nada a limpar */ }
  set(none); if (tell && id && isIn()) api('/position/' + id,undefined,'DELETE').catch(() => { /* o servidor apaga-a no fim da volta */ });
}
export interface Fixed { id: string; lat: number; lon: number; acc: number | null; at: string }
export function useFixes(): Map<string,Fixed> {
  const cloud = useCloud(), [list,setList] = useState<Fixed[]>([]);
  useEffect(() => { if (cloud.mode !== 'in') return setList([]); let on = true; const load = () => { if (!document.hidden) api<{fixes: Fixed[]}>('/position').then(r => { if (on) setList(r.fixes); }).catch(() => { /* fica a última */ }); }; load(); const t = setInterval(load,45_000); return () => { on = false; clearInterval(t); }; },[cloud.mode]);
  return new Map(list.map(f => [f.id,f]));
}
