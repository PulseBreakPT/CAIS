// O que cada função vê. O servidor aplica as mesmas regras aos dados; aqui só se escolhem as páginas.
import {useCloud, type Role} from './cloud';

export const ROLES: [Role,string,string][] = [['admin','Administração','Tudo, mais equipa, chaves e ligações'],['member','Escritório','Tudo menos a gestão da equipa'],['warehouse','Armazém','Cargas a preparar, portas, lotes e mercadoria. Não vê preços nem despesas'],['driver','Motorista','Só as suas voltas, com o que precisa para as fazer']];
export const roleName = (r: Role) => ROLES.find(x => x[0] === r)![1];
const PAGES: Partial<Record<Role,string[]>> = {warehouse:['painel','cargas','armazem','mercadoria'],driver:['motorista']};
export function useRole() { const c = useCloud(), role: Role = c.mode === 'in' && c.me ? c.me.role : 'admin'; return {role,office:role === 'admin' || role === 'member',home:PAGES[role]?.[0] ?? 'painel',sees:(page: string) => !PAGES[role] || PAGES[role]!.includes(page),driverId:c.mode === 'in' ? c.me?.driverId ?? '' : ''}; }
