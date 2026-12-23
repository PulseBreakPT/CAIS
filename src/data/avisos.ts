// Avisos no aparelho, mesmo com a aplicação fechada. Cada pessoa liga-os no seu.
import {useEffect, useState} from 'react';
import {api, useCloud} from './cloud';

export type AlertState = 'checking' | 'none' | 'install' | 'denied' | 'off' | 'on'; // install = no iPhone só funciona depois de juntar ao ecrã principal
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const sub = async () => { const r = await navigator.serviceWorker.getRegistration(); return r?.pushManager.getSubscription() ?? null; };
const bytes = (t: string) => Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c => c.charCodeAt(0));
export async function alertState(): Promise<AlertState> { if (!can()) return apple() && !matchMedia('(display-mode: standalone)').matches ? 'install' : 'none'; if (Notification.permission === 'denied') return 'denied'; if (!await navigator.serviceWorker.getRegistration()) return 'none'; return await sub() ? 'on' : 'off'; }
export async function alertsOn() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('O navegador não autorizou os avisos.');
  const {key} = await api<{key: string}>('/push'), reg = await navigator.serviceWorker.ready; let s = await reg.pushManager.getSubscription();
  try { s ??= await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(key)}); } catch { await (await reg.pushManager.getSubscription())?.unsubscribe(); s = await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(key)}); }
  await api('/push',s.toJSON());
}
export async function alertsOff() { const s = await sub(); if (!s) return; await api('/pushoff',{endpoint:s.endpoint}).catch(() => { /* o endereço deixa de responder e sai da lista sozinho */ }); await s.unsubscribe(); }
export function useAlerts(): [AlertState,() => void] {
  const cloud = useCloud(), [state,setState] = useState<AlertState>('checking'), look = () => { alertState().then(setState).catch(() => setState('none')); };
  useEffect(look,[cloud.mode]);
  // A ligação entre este aparelho e a pessoa refaz-se ao entrar: quem saiu deixa de receber.
  useEffect(() => { if (cloud.mode === 'in' && state === 'on') sub().then(s => s && api('/push',s.toJSON())).catch(() => {}); },[cloud.mode,state]);
  return [cloud.mode === 'in' ? state : 'none',look];
}
