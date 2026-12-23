// Medidas em centímetros, pesos em quilos.
// Eixos: x = comprimento (0 é a cabina), y = largura (0 é o lado esquerdo), z = altura.
export type Kind = 'caixa' | 'palete' | 'bidao' | 'saco' | 'movel' | 'sofa' | 'colchao' | 'eletro';
// Classes que não viajam juntas: ver APART em pack.ts.
export type Family = 'geral' | 'alimentos' | 'quimicos';
export type Axes = [number, number, number];
export interface Axle { x: number; tare: number; max: number }
export interface Vehicle {
  id: string; name: string; plate: string; body: 'van' | 'truck' | 'semi';
  l: number; w: number; h: number; payload: number; gap: number;
  door: 'rear' | 'side'; doorW: number; doorH: number;
  fuel: number; // litros aos 100 km
  arches: {x: number; l: number; w: number; h: number} | null;
  front: Axle; rear: Axle; reference?: boolean;
}
export interface Goods {
  id: string; name: string; code: string; kind: Kind; family: Family; l: number; w: number; h: number; weight: number; color: string;
  turn: boolean; tip: boolean; fragile: boolean; maxTop: number | null; stock: number; min: number;
}
export interface Unit {
  key: string; goodsId: string; name: string; stopId: string; stop: number; family?: Family;
  l: number; w: number; h: number; weight: number; maxTop: number | null; turn: boolean; tip: boolean;
}
export interface Placed extends Unit { x: number; y: number; z: number; axes: Axes }
export type Reason = 'size' | 'door' | 'weight' | 'space' | 'mix' | 'manual';
export interface Left { key: string; goodsId: string; stopId: string; reason: Reason }
export interface Plan { placed: Placed[]; left: Left[]; signature: string; manual: boolean; tries: number; ms: number; free: number }
export interface Stop { id: string; name: string; address: string }
export interface Line { id: string; goodsId: string; qty: number; stopId: string }
export type LoadState = 'prep' | 'ready' | 'out' | 'done';
export interface Load {
  id: string; number: string; name: string; vehicleId: string; date: string; driver: string; state: LoadState;
  stops: Stop[]; lines: Line[]; respect: boolean; aside: string[]; loaded: string[]; plan: Plan | null;
  km: number; before: number; // distância e viagens que se faziam sem o plano
  photos: {id: string; at: string}[]; dispatched: Record<string,number>;
}
