import {beforeAll, expect, test} from 'vitest';
import {readOrders} from '../src/cargo/intake';
import type {Goods, Load, Placed} from '../src/cargo/types';
import {allDue, dueText, lateOn} from '../src/data/due';

let s: typeof import('../src/data/store');
beforeAll(async () => { (globalThis as Record<string,unknown>).window = globalThis; s = await import('../src/data/store'); });
const stock = (id: string) => s.getData().goods.find(g => g.id === id)!.stock, last = () => s.getData().loads.find(l => l.id === 'x')!;
test('stock: sai com a carga, voltam as recolhas e o recusado, e tudo se desfaz',() => {
  s.replace(s.blank());
  const g = (id: string, more: Partial<Goods> = {}): Goods => ({id,name:id,code:'',kind:'caixa',family:'geral',l:40,w:30,h:30,weight:5,color:'#d9a066',turn:true,tip:false,fragile:false,maxTop:null,stock:100,min:0,...more});
  s.save('goods',g('a')); s.save('goods',g('b')); s.save('goods',g('p',{kind:'palete',stock:0,build:[{goodsId:'a',x:0,y:0,z:0,axes:[0,1,2]},{goodsId:'a',x:40,y:0,z:0,axes:[0,1,2]}]}));
  const box = (key: string, goodsId: string) => ({key,goodsId} as Placed);
  const load: Load = s.newLoad({id:'x',stops:[{id:'s',name:'S',address:''}],lines:[{id:'n1',goodsId:'b',qty:3,stopId:'s'},{id:'n2',goodsId:'p',qty:1,stopId:'s'},{id:'n3',goodsId:'b',qty:2,stopId:'s',pick:true}],
    plan:{placed:[box('n1-0','b'),box('n1-1','b'),box('n1-2','b'),box('n2-0','p')],left:[],signature:'',manual:false,tries:1,ms:1,free:0}});
  s.save('loads',load); s.moveLoad(load,'out');
  expect([stock('a'),stock('b'),stock('p')]).toEqual([98,97,0]); expect(last().left).toBeTruthy();
  const proof = {at:'',by:'',signature:'',photos:[],note:'',issues:[{lineId:'n1',qty:1,why:'recusado' as const}]};
  s.moveLoad({...last(),stops:[{id:'s',name:'S',address:'',proof}]},'done');
  expect(stock('b')).toBe(100); expect(s.getData().moves.map(m => m.why)).toEqual(['saida','saida','devolucao']);
  s.moveLoad(last(),'out'); expect(stock('b')).toBe(97); s.moveLoad(last(),'ready'); expect([stock('a'),stock('b')]).toEqual([100,100]);
  const sum = s.getData().moves.reduce((m,x) => m + x.delta,0); expect(sum).toBe(0);
});
test('prazos: por data e por quilómetros, o mais urgente primeiro',() => {
  const v = {...s.blank().vehicles[0],odo:49000,papers:[{id:'1',name:'Inspeção periódica',until:'2026-05-20',km:null},{id:'2',name:'Revisão',until:'',km:48000},{id:'3',name:'Seguro',until:'2027-01-01',km:null}]};
  const due = allDue([v],[{id:'d',name:'Rui',phone:'',papers:[{id:'4',name:'Carta de condução',until:'2026-05-03',km:null}]}],'2026-05-04');
  expect(due.map(d => [d.paper.name,d.state])).toEqual([['Revisão','late'],['Carta de condução','late'],['Inspeção periódica','soon'],['Seguro','ok']]);
  expect(dueText(due[1])).toBe('Passou há 1 dia'); expect(dueText(due[2])).toBe('Faltam 16 dias'); expect(lateOn(v.papers,'2026-05-21',40000)).toEqual(['Inspeção periódica']);
});
test('pedidos de fora: usa o catálogo, cria o que falta e recusa o que está mal',() => {
  let n = 0; const id = () => 'novo' + ++n, catalog = [{id:'g1',code:'2000000000015',name:'Caixa'} as Goods];
  const got = readOrders({source:'woobzy',orders:[{number:'E-10',customer:'Loja',from:'9:00',to:'08:00',items:[{code:'2000000000015',quantity:3},{name:'Vaso',quantity:2,pickup:true},{name:'vaso'}]}]},catalog,id,'2026-05-04');
  expect(got.orders[0]).toMatchObject({id:'p-woobzy-e10',from:'09:00',to:'',date:'2026-05-04',lines:[{goodsId:'g1',qty:3},{goodsId:'novo1',qty:2,pick:true},{goodsId:'novo1',qty:1}]});
  expect(got.goods).toHaveLength(1); expect(got.rough).toBe(1);
  expect(() => readOrders({number:'1',customer:'X',items:[{name:'a',quantity:1.5}]},catalog,id,'')).toThrow('inteiro'); expect(() => readOrders({customer:'X'},catalog,id,'')).toThrow('number'); expect(() => readOrders(null,catalog,id,'')).toThrow();
});
test('entrega falhada: a mercadoria volta e a entrega fica outra vez por planear',() => {
  s.replace(s.blank());
  const order = {id:'o1',number:'E1',name:'Loja',phone:'',address:'',date:'2026-05-04',from:'',to:'',service:null,note:'',lines:[],loadId:'y',source:''};
  const proof = {at:'',by:'',signature:'',photos:[],note:'Fechado',issues:[]};
  const load = s.newLoad({id:'y',stops:[{id:'s',name:'Loja',address:'',orderId:'o1',proof}]});
  s.save('orders',order); s.save('loads',load); expect(s.orderState(s.getData().orders[0],s.getData().loads)).toBe('planned');
  s.moveLoad(load,'out'); s.moveLoad(s.getData().loads.find(l => l.id === 'y')!,'done');
  expect(s.orderState(s.getData().orders[0],s.getData().loads)).toBe('open');
});
