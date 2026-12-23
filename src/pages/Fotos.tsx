// Fotografias que não são de uma carga: receções e reclamações.
import {sendPhoto} from '../data/cloud';
import {shrinkPhoto, uid} from '../data/store';
import {toast} from '../ui/dialogs';
import {Icon} from '../ui/kit';
import {Photo} from './Carga';

export function Shots({ids, owner, onValue, label = 'Fotografar', max = 6}: {ids: string[]; owner: string; onValue: (ids: string[]) => void; label?: string; max?: number}) {
  return <>{ids.length > 0 && <div className="photo-grid">{ids.map((id,i) => <Photo key={id} id={id} label={`Fotografia ${i + 1}`} onRemove={() => onValue(ids.filter(x => x !== id))}/>)}</div>}
    {ids.length < max && <label className="btn secondary photo-btn"><Icon name="Camera"/>{ids.length ? 'Juntar fotografia' : label}<input className="sr-only" type="file" accept="image/*" capture="environment" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const id = uid() + uid(), url = await shrinkPhoto(f); await sendPhoto(owner,id,url); onValue([...ids,id]); } catch { toast('Não foi possível ler a fotografia.'); } }}/></label>}</>;
}
