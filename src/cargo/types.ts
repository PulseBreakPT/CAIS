// Medidas em centímetros, pesos em quilos.
// Eixos: x = comprimento (0 é a cabina), y = largura (0 é o lado esquerdo), z = altura.
export type Kind = 'caixa' | 'palete' | 'bidao' | 'saco' | 'movel' | 'sofa' | 'colchao' | 'eletro' | 'tubo' | 'rolo' | 'canto';
// Temperatura de que a mercadoria precisa e que cada zona do veículo dá.
export type Temp = 'seco' | 'fresco' | 'congelado';
export interface Zone { to: number; temp: Temp } // do fim da anterior até aqui, a contar da cabina
// Canto que falta numa peça em L, medido a partir do vértice do fim do comprimento e da largura.
export interface Cut { l: number; w: number }
// Classes que não viajam juntas: ver APART em pack.ts.
export type Family = 'geral' | 'alimentos' | 'quimicos';
export type Axes = [number, number, number];
export interface Axle { x: number; tare: number; max: number }
export interface Vehicle {
  id: string; name: string; plate: string; body: 'van' | 'truck' | 'semi' | 'trailer';
  l: number; w: number; h: number; payload: number; gap: number;
  door: 'rear' | 'side'; doorW: number; doorH: number;
  fuel: number; // litros aos 100 km
  arches: {x: number; l: number; w: number; h: number} | null;
  front: Axle; rear: Axle; reference?: boolean;
  temp?: Temp; zones?: Zone[]; papers?: Paper[]; odo?: number; // odo = quilómetros no conta-quilómetros
  trailer?: Trailer | null; train?: number; // train = peso bruto máximo do conjunto, em kg
  tall?: number; wide?: number; long?: number; // medidas por fora, em cm, para as estradas e os portões
  pull?: {x: number; load: number};            // calculado: força do reboque no engate, nunca se guarda
}
// Reboque puxado pelo camião. Com eixos ao centro, a frente dele apoia-se no engate e pesa no camião.
export interface Trailer { plate: string; l: number; w: number; h: number; payload: number; doorW: number; doorH: number; front: Axle; rear: Axle; centre: boolean; hitch: number; temp?: Temp }
// Matéria perigosa: qty é a quantidade por volume, em kg ou litros, como manda o 1.1.3.6 do ADR.
export interface Adr { un: string; name: string; label: string; sub: string[]; group: '' | 'I' | 'II' | 'III'; cat: 0 | 1 | 2 | 3 | 4; qty: number; lq?: boolean; tunnel?: string }
// Documento ou revisão com prazo: por data, por quilómetros ou pelos dois.
export interface Paper { id: string; name: string; until: string; km: number | null }
export interface Driver { id: string; name: string; phone: string; papers: Paper[] }
export interface Goods {
  id: string; name: string; code: string; kind: Kind; family: Family; l: number; w: number; h: number; weight: number; color: string;
  turn: boolean; tip: boolean; fragile: boolean; maxTop: number | null; stock: number; min: number;
  temp?: Temp; cut?: Cut | null; spot?: string; // spot = lugar no armazém
  rough?: boolean;      // medidas por confirmar
  build?: Piece[];      // palete montada: o que leva e onde
  adr?: Adr | null;
}
export interface Piece { goodsId: string; x: number; y: number; z: number; axes: Axes; spin?: number }
export interface Unit {
  key: string; goodsId: string; name: string; stopId: string; stop: number; family?: Family;
  l: number; w: number; h: number; weight: number; maxTop: number | null; turn: boolean; tip: boolean;
  temp?: Temp; cut?: Cut | null; round?: 0 | 2; // round = medida original que é o eixo do cilindro
  pick?: boolean;       // recolha: entra a meio da rota
  adr?: Adr;
}
export interface Placed extends Unit { x: number; y: number; z: number; axes: Axes; spin?: number; deck?: 1 } // deck 1 = vai no reboque
export type Reason = 'temp' | 'size' | 'door' | 'weight' | 'space' | 'mix' | 'adr' | 'manual';
// O que se procura num plano, além de caber tudo.
export type Style = 'normal' | 'cheio' | 'facil' | 'estavel';
export interface Left { key: string; goodsId: string; stopId: string; reason: Reason }
export interface Plan { placed: Placed[]; left: Left[]; signature: string; manual: boolean; tries: number; ms: number; free: number; stages?: Stage[] }
// O que se recolhe numa paragem e onde fica. moves = só cabe mexendo em carga que ainda segue viagem.
export interface Stage { stopId: string; placed: Placed[]; left: Left[]; moves: boolean }
export interface Proof { at: string; by: string; signature: string; strokes?: string; photos: string[]; note: string; issues: {lineId: string; qty: number; why: 'falta' | 'danificado' | 'recusado'}[] }
export interface Stop {
  id: string; name: string; address: string; phone?: string; note?: string; orderId?: string;
  from?: string; to?: string; eta?: string; drive?: number; service?: number; // janela do cliente e horas previstas, em minutos
  hold?: number; // espera habitual do local que já está contada em service
  arrived?: string; left?: string; proof?: Proof | null; guide?: {number: string; code: string; nif: string};
}
// pick: recolhe-se nesta paragem e segue para o armazém.
export interface Line { id: string; goodsId: string; qty: number; stopId: string; pick?: boolean }
export type LoadState = 'prep' | 'ready' | 'out' | 'done';
export interface Load {
  id: string; number: string; name: string; vehicleId: string; date: string; driver: string; state: LoadState;
  stops: Stop[]; lines: Line[]; respect: boolean; aside: string[]; loaded: string[]; plan: Plan | null;
  km: number; before: number; // distância e viagens que se faziam sem o plano
  photos: {id: string; at: string}[]; dispatched: Record<string,number>;
  zones?: Zone[] | null; tie?: Tie; picked?: Record<string,number>;
  driverId?: string; start?: string; left?: string; back?: string; realKm?: number | null; returned?: Record<string,number>;
  style?: Style; solo?: boolean;  // solo = desta vez o reboque fica
  lots?: LotUse[];                // que lote foi para que entrega
  seen?: DoorCheck | null; routineId?: string; from?: string; // from = carga de onde veio depois de uma avaria
}
export interface LotUse { lotId: string; code: string; goodsId: string; stopId: string; qty: number }
// Conferência da fotografia da porta com o desenho.
export interface DoorCheck { at: string; by: string; photoId: string; wrong: string[]; note: string; corners?: [number,number][] }
// Dados das cintas: atrito, tensão da etiqueta (STF) e capacidade (LC), em daN.
export interface Tie { mu: number; stf: number; lc: number }
// Pedido de entrega por planear.
export interface Order {
  id: string; number: string; name: string; phone: string; address: string; date: string; from: string; to: string; service: number | null; note: string;
  lines: {id: string; goodsId: string; qty: number; pick?: boolean}[]; loadId: string; source: string; urgent?: boolean; last?: string; // last = último dia em que ainda serve ao cliente
  ship?: Shipped | null;
}
// Entrega feita por uma transportadora de fora.
export interface Shipped { carrierId: string; price: number; at: string; ref: string; done?: string; by?: string; lots?: LotUse[] }
// Entradas e saídas do armazém: só se acrescenta, nunca se apaga.
export interface Move { id: string; at: string; goodsId: string; delta: number; after: number; why: 'saida' | 'entrada' | 'contagem' | 'devolucao' | 'acerto'; by: string; note: string; loadId?: string }
// Paletes trocadas com um cliente: out ficaram lá, back vieram.
export interface Swap { id: string; at: string; name: string; type: string; out: number; back: number; by: string; note: string; loadId?: string }
// Ficha do local de entrega. gate = altura que passa, em cm; long = comprimento máximo, em cm; heavy = peso máximo, em kg.
export interface Place { id: string; name: string; address: string; phone: string; gate: number | null; long: number | null; heavy: number | null; dock: boolean; floors: number; lift: boolean; code: string; wait: number | null; note: string }
// Volta que se repete. days: 1 = segunda … 7 = domingo; last = até que dia já se criaram cargas.
export interface Routine { id: string; name: string; days: number[]; every: 1 | 2; since: string; until: string; holidays: boolean; on: boolean; last: string; vehicleId: string; driverId: string; start: string; stops: Pick<Stop,'id' | 'name' | 'address' | 'phone' | 'note' | 'from' | 'to'>[]; lines: Line[] }
// Hora marcada numa porta do cais.
export interface Slot { id: string; doorId: string; date: string; from: string; to: string; loadId: string; what: 'carga' | 'descarga'; note: string; by: string }
export interface Lot { id: string; goodsId: string; code: string; until: string; qty: number; got: number; at: string; note: string }
export type Grade = 'ok' | 'light' | 'serious';
export interface Check { id: string; at: string; by: string; vehicleId: string; loadId: string; odo: number | null; items: {id: string; name: string; grade: Grade; note: string; photoId?: string}[]; fixed?: {at: string; by: string; note: string} | null }
export type Spent = 'fuel' | 'toll' | 'park' | 'meal' | 'repair' | 'other';
export interface Expense { id: string; date: string; kind: Spent; vehicleId: string; loadId: string; amount: number; litres: number | null; odo: number | null; full: boolean; note: string; by: string; photoId?: string }
// Tabela de uma transportadora, como ela a deu. Cada envio paga a base e o que se aplicar; min é o mínimo; fuel é a taxa de combustível em %.
export interface Carrier { id: string; name: string; phone: string; email: string; base: number; kg: number; m3: number; pallet: number; km: number; min: number; fuel: number; maxKg: number | null; maxKm: number | null; days: number; adr: boolean; cold: boolean; note: string }
// Chegada de mercadoria: o que se espera, o que veio e em que estado.
export interface ReceiptLine { id: string; goodsId: string; want: number; got: number | null; bad: number; note: string; photoId?: string; code: string; until: string; spot: string }
export interface Receipt { id: string; number: string; date: string; supplier: string; doc: string; lines: ReceiptLine[]; done: string; by: string; note: string }
export type Fault = 'falta' | 'danificado' | 'recusado' | 'atraso' | 'outro';
// Reclamação, do primeiro contacto até ao fecho. where = onde aconteceu, quando já se sabe.
export interface Claim { id: string; number: string; at: string; by: string; from: 'cliente' | 'fornecedor'; name: string; loadId: string; stopId: string; receiptId?: string; goodsId: string; qty: number; why: Fault; note: string; photos: string[]; where: '' | 'armazem' | 'carga' | 'estrada' | 'descarga' | 'fornecedor'; cost: number; end: '' | 'credito' | 'troca' | 'reparado' | 'recusada'; closed: string; result: string }
// Planta do armazém, em metros. As prateleiras de cada corredor contam-se a partir da frente, onde está o cais.
export interface Layout { aisles: {code: string; bays: number}[]; bay: number; gap: number; back: boolean; dock: number }
