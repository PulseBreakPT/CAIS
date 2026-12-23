// Exemplos para começar. As medidas dos veículos são de referência: cada pessoa confirma as do seu.
import type {Goods, Load, Vehicle} from '../cargo/types';

export const COLORS = ['#d9a066','#338ced','#e76624','#00a888','#e24d8b','#9887ef','#0aac23','#d28e05','#eb6263','#8a939c'];
type Template = Omit<Goods,'id' | 'stock' | 'min' | 'code'>;
const t = (name: string, kind: Goods['kind'], l: number, w: number, h: number, weight: number, color: number, more: Partial<Template> = {}): Template =>
  ({name,kind,l,w,h,weight,color:COLORS[color],family:'geral',turn:true,tip:false,fragile:false,maxTop:null,...more});
export const TEMPLATES: {title: string; items: Template[]}[] = [
  {title:'Paletes',items:[
    t('Europalete com carga','palete',120,80,145,380,1,{fragile:false,maxTop:0}), t('Europalete baixa','palete',120,80,95,420,3,{maxTop:450}),
    t('Palete industrial','palete',120,100,150,500,5,{maxTop:0}), t('Meia palete','palete',80,60,120,180,7,{maxTop:0})]},
  {title:'Caixas soltas',items:[
    t('Caixa pequena','caixa',40,30,30,6,0,{tip:true,maxTop:60}), t('Caixa média','caixa',60,40,40,14,0,{maxTop:90}), t('Caixa grande','caixa',80,60,60,22,0,{maxTop:110}),
    t('Loiça embalada','caixa',50,40,40,12,8,{fragile:true}), t('Bidão de 200 L','bidao',60,60,90,210,9,{maxTop:210,family:'quimicos'}), t('Saco de 25 kg','saco',75,45,15,25,7,{maxTop:200,family:'alimentos'})]},
  {title:'Mobília e mudanças',items:[
    t('Sofá de 3 lugares','sofa',205,92,85,62,5,{maxTop:15}), t('Poltrona','sofa',90,85,95,28,5,{maxTop:8}), t('Colchão de casal','colchao',190,140,24,28,9,{tip:true,maxTop:30}),
    t('Roupeiro','movel',120,60,200,85,7,{maxTop:0}), t('Cómoda','movel',110,48,85,42,7,{maxTop:40}), t('Mesa de jantar','movel',160,90,76,38,7,{tip:true,maxTop:20}),
    t('Frigorífico','eletro',66,62,178,70,9,{maxTop:0}), t('Máquina de lavar','eletro',62,60,86,68,9,{maxTop:40}), t('Televisor embalado','caixa',135,20,85,20,8,{fragile:true}),
    t('Caixa de mudança','caixa',60,40,40,16,0,{maxTop:80}), t('Cadeira','movel',48,50,92,6,7,{maxTop:5}), t('Bicicleta','movel',175,55,105,15,3,{fragile:true})]}
];
const v = (id: string, name: string, body: Vehicle['body'], l: number, w: number, h: number, payload: number, fuel: number, front: [number,number,number], rear: [number,number,number], more: Partial<Vehicle> = {}): Vehicle =>
  ({id,name,plate:'',body,l,w,h,payload,fuel,gap:1,door:'rear',doorW:0,doorH:0,arches:null,front:{x:front[0],tare:front[1],max:front[2]},rear:{x:rear[0],tare:rear[1],max:rear[2]},reference:true,...more});
export const vehicleSeed = (): Vehicle[] => [
  v('v1','Furgão compacto','van',180,150,125,750,6.2,[-125,880,1150],[135,560,1200],{arches:{x:95,l:80,w:13,h:28},doorW:125,doorH:112}),
  v('v2','Furgão médio','van',330,178,190,1300,8.8,[-100,1250,1850],[245,850,2000],{arches:{x:200,l:92,w:20,h:30},doorW:156,doorH:180}),
  v('v3','Furgão grande','van',430,178,190,1200,9.8,[-100,1300,1850],[310,1000,2400],{arches:{x:255,l:110,w:20,h:30},doorW:156,doorH:180}),
  v('v4','Caixa fechada de 3,5 t','truck',420,210,215,950,11.5,[-90,1350,1850],[290,1200,2240]),
  v('v5','Camião de 7,5 t','truck',610,245,240,2900,17,[-80,2700,3500],[370,1900,5200]),
  v('v6','Camião de 12 t','truck',720,245,250,5600,21,[-90,3600,4800],[440,2800,8500]),
  v('v7','Camião de lona de 19 t','truck',900,248,265,9800,25,[-90,5200,7500],[500,4000,11500],{door:'side'}),
  v('v8','Semirreboque','semi',1360,248,270,24000,31,[165,1500,16500],[935,5500,24000])
];
export function goodsSeed(): Goods[] {
  const all = TEMPLATES.flatMap(g => g.items), pick = (name: string, id: string, code: string, stock: number, min = 0): Goods => ({...all.find(x => x.name === name)!,id,code,stock,min});
  return [
    pick('Europalete com carga','g1','2000000000015',24,6), pick('Europalete baixa','g2','2000000000022',12,4), pick('Caixa grande','g3','2000000000039',64,20),
    pick('Caixa média','g4','2000000000046',140,40), pick('Caixa pequena','g5','2000000000053',210,60), pick('Loiça embalada','g6','2000000000060',18,10),
    pick('Bidão de 200 L','g7','2000000000077',6,4), pick('Saco de 25 kg','g8','2000000000084',90,30), pick('Sofá de 3 lugares','g9','2000000000091',5), pick('Roupeiro','g10','2000000000107',4),
    pick('Frigorífico','g11','2000000000114',7,3), pick('Colchão de casal','g12','2000000000121',8), pick('Máquina de lavar','g13','2000000000138',9,3)
  ];
}
export function seed(today: string): {vehicles: Vehicle[]; goods: Goods[]; loads: Load[]} {
  const day = (n: number) => new Date(Date.parse(today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0,10);
  const load = (n: number, name: string, vehicleId: string, date: string, stops: string[], lines: [string,number,number][], more: Partial<Load> = {}): Load => ({
    id:'c' + n,number:'C' + String(n).padStart(3,'0'),name,vehicleId,date,driver:'',state:'prep',respect:true,aside:[],loaded:[],plan:null,km:0,before:0,photos:[],dispatched:{},
    stops:stops.map((s,i) => ({id:`c${n}s${i + 1}`,name:s,address:''})),lines:lines.map(([goodsId,qty,s],i) => ({id:`c${n}n${i + 1}`,goodsId,qty,stopId:`c${n}s${s}`})),...more});
  return {vehicles:vehicleSeed(),goods:goodsSeed(),loads:[
    load(1,'Volta da manhã','v3',day(0),['Loja do centro','Armazém norte','Restaurante'],[['g3',8,1],['g4',10,1],['g11',1,2],['g4',14,2],['g3',6,3],['g5',18,3],['g6',4,3]],{km:86}),
    load(2,'Paletes para o norte','v6',day(1),['Plataforma','Cliente final'],[['g1',6,1],['g2',4,2],['g4',20,2]],{km:320}),
    load(3,'Mudança T2','v5',day(2),['Casa nova'],[['g9',1,1],['g10',2,1],['g12',2,1],['g11',1,1],['g13',1,1],['g4',24,1],['g5',16,1]],{km:42})
  ]};
}
