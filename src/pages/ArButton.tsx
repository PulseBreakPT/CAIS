import {useEffect, useState} from 'react';
import {toast} from '../ui/dialogs';
import {Btn} from '../ui/kit';
import type {Real, Way} from '../view/ar';

// Só aparece nos aparelhos que conseguem mostrar o volume pela câmara.
export function ArButton({real, label = 'Ver em tamanho real no sítio'}: {real: Real; label?: string}) {
  const [way,setWay] = useState<Way>(null), [busy,setBusy] = useState(false);
  useEffect(() => { let on = true; import('../view/ar').then(m => m.arWay()).then(w => { if (on) setWay(w); }); return () => { on = false; }; },[]);
  if (!way) return null;
  return <Btn icon="Box" disabled={busy} onClick={() => { setBusy(true); import('../view/ar').then(m => m.openAr(real,way,() => setBusy(false))).catch(e => { setBusy(false); toast((e as Error).message); }); }}>{label}</Btn>;
}
