// Prazos de veículos e motoristas: inspeção, seguro, carta… por data ou por quilómetros.
import type {Driver, Paper, Vehicle} from '../cargo/types';

export const VEHICLE_PAPERS = ['Inspeção periódica','Seguro','IUC','Revisão','Pneus','Tacógrafo','Extintor','Certificado ATP (frio)'];
export const DRIVER_PAPERS = ['Carta de condução','CAM (motorista profissional)','Cartão de tacógrafo','Aptidão médica','ADR (matérias perigosas)'];
export interface Due { paper: Paper; owner: string; ownerId: string; kind: 'vehicle' | 'driver'; days: number | null; km: number | null; state: 'late' | 'soon' | 'ok' }
export const SOON = 30, SOON_KM = 1500;
export function dueOf(papers: Paper[] | undefined, day: string, odo?: number): Omit<Due,'owner' | 'ownerId' | 'kind'>[] {
  return (papers ?? []).map(paper => {
    const days = paper.until ? Math.round((Date.parse(paper.until) - Date.parse(day)) / 864e5) : null, km = paper.km !== null && odo ? paper.km - odo : null;
    return {paper,days,km,state:(days !== null && days < 0 || km !== null && km < 0 ? 'late' : days !== null && days <= SOON || km !== null && km <= SOON_KM ? 'soon' : 'ok') as Due['state']};
  });
}
export function allDue(vehicles: Vehicle[], drivers: Driver[], day: string): Due[] {
  const urgency = (d: Due) => Math.min(d.days ?? 9999,d.km === null ? 9999 : d.km / 60);
  return [...vehicles.flatMap(v => dueOf(v.papers,day,v.odo).map(d => ({...d,owner:v.name + (v.plate ? ` (${v.plate})` : ''),ownerId:v.id,kind:'vehicle' as const}))),
    ...drivers.flatMap(p => dueOf(p.papers,day).map(d => ({...d,owner:p.name,ownerId:p.id,kind:'driver' as const})))].sort((a,b) => urgency(a) - urgency(b));
}
export const lateOn = (papers: Paper[] | undefined, day: string, odo?: number) => dueOf(papers,day,odo).filter(d => d.state === 'late').map(d => d.paper.name);
export function dueText(d: Pick<Due,'days' | 'km'>) {
  const parts: string[] = [];
  if (d.days !== null) parts.push(d.days < 0 ? `Passou há ${-d.days} ${d.days === -1 ? 'dia' : 'dias'}` : d.days === 0 ? 'Acaba hoje' : `Faltam ${d.days} ${d.days === 1 ? 'dia' : 'dias'}`);
  if (d.km !== null) parts.push(d.km < 0 ? `passou ${Math.round(-d.km).toLocaleString('pt-PT')} km` : `faltam ${Math.round(d.km).toLocaleString('pt-PT')} km`);
  const text = parts.join(', '); return text ? text[0].toUpperCase() + text.slice(1) : 'Sem prazo';
}
