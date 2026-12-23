// Verificação antes de sair. Um problema grave segura o veículo até alguém o dar por resolvido.
import type {Check, Load, Temp, Vehicle} from './types';

export const ITEMS: [string,string][] = [['pneus','Pneus: pressão, piso e cortes'],['luzes','Luzes, piscas e travagem'],['travoes','Travões e travão de mão'],['vidros','Espelhos, vidros e escovas'],['fugas','Sem fugas de óleo, água ou gasóleo'],['portas','Portas, fechos e plataforma'],['carga','Carga amarrada e encostada'],['cintas','Cintas e barras sem cortes'],['carrocaria','Carroçaria sem danos novos'],['papeis','Documentos, colete, triângulo e extintor']];
export function itemsFor(v: Vehicle, more: {adr: boolean; temp?: Temp}): [string,string][] {
  return [...ITEMS,...(v.trailer ? [['engate','Engate, cabos e luzes do reboque'] as [string,string]] : []),...(more.adr ? [['adr','Painéis cor de laranja e equipamento ADR'] as [string,string]] : []),...(more.temp && more.temp !== 'seco' ? [['frio','Caixa já à temperatura certa'] as [string,string]] : [])];
}
export const isSerious = (c: Check) => !c.fixed && c.items.some(i => i.grade === 'serious');
export const openIssues = (checks: Check[], vehicleId: string) => checks.filter(c => c.vehicleId === vehicleId && isSerious(c)).sort((a,b) => b.at.localeCompare(a.at));
// '' = pode sair; 'missing' = falta verificar; outro texto = problema grave por resolver.
export function hold(load: Pick<Load,'id' | 'vehicleId'>, checks: Check[], must: boolean): '' | 'missing' | string {
  const bad = openIssues(checks,load.vehicleId)[0];
  if (bad) return bad.items.filter(i => i.grade === 'serious').map(i => i.name.split(':')[0] + (i.note ? ` (${i.note})` : '')).join(', ');
  return must && !checks.some(c => c.loadId === load.id) ? 'missing' : '';
}
