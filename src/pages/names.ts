import type {Goods, Kind, Vehicle} from '../cargo/types';
export const KIND_NAMES: [Kind,string][] = [['caixa','Caixa'],['palete','Palete'],['bidao','Bidão'],['saco','Saco'],['movel','Móvel'],['sofa','Sofá ou poltrona'],['colchao','Colchão'],['eletro','Eletrodoméstico']];
export const FAMILIES: [Goods['family'],string][] = [['geral','Geral'],['alimentos','Alimentos'],['quimicos','Químicos']];
export const BODIES: [Vehicle['body'],string][] = [['van','Furgão'],['truck','Camião ou caixa fechada'],['semi','Semirreboque']];
export const kindName = (k: Kind) => KIND_NAMES.find(x => x[0] === k)?.[1] ?? 'Caixa';
