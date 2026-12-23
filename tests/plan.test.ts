import {expect, test} from 'vitest';
import {risks, straps} from '../src/cargo/forces';
import {inspect} from '../src/cargo/pack';
import {groups, where} from '../src/cargo/plan';
import {solve} from '../src/cargo/solve';
import {seed} from '../src/data/seed';
import type {Load, Placed} from '../src/cargo/types';

const {vehicles,goods,loads} = seed('2026-01-05');
const van = vehicles.find(v => v.body === 'van' && v.l > 300)!;
const plan = (load: Load, keep: 'all' | 'loaded' | 'none' = 'none') => solve({type:'plan',load,vehicle:vehicles.find(v => v.id === load.vehicleId)!,goods,keep});

test('as cargas de exemplo ficam arrumadas e cumprem as regras',() => {
  for (const load of loads) {
    const p = plan(load), v = vehicles.find(x => x.id === load.vehicleId)!;
    expect(p.left,load.number).toHaveLength(0);
    p.placed.forEach(b => expect(inspect(b,p.placed,v).reason).toBe(''));
  }
},20000);
test('replanear ao vivo não mexe no que já está carregado',() => {
  const load = structuredClone(loads[0]); load.plan = plan(load);
  load.loaded = load.plan.placed.filter(b => b.z === 0).slice(0,3).map(b => b.key);
  const gone = load.plan.placed.find(b => !load.loaded.includes(b.key))!, line = load.lines.find(n => gone.key.startsWith(n.id + '-'))!;
  line.qty += 1; load.aside = [gone.key];
  const next = plan(load,'loaded');
  for (const key of load.loaded) expect(next.placed.find(b => b.key === key)).toMatchObject({x:load.plan.placed.find(b => b.key === key)!.x,y:load.plan.placed.find(b => b.key === key)!.y});
  expect(next.placed.some(b => b.key === gone.key)).toBe(false);
  expect(next.placed).toHaveLength(load.plan.placed.length);
},20000);
test('dividir por viaturas leva tudo e não repete volumes',() => {
  const load = {...structuredClone(loads[0]),lines:[{id:'n1',goodsId:goods[0].id,qty:14,stopId:loads[0].stops[0].id}]};
  const {trips,left} = solve({type:'split',load,vehicles:vehicles.filter(v => v.l < 700),goods}), keys = trips.flatMap(t => t.keys);
  expect(left).toBe(0); expect(trips.length).toBeGreaterThan(1); expect(new Set(keys).size).toBe(14); expect(keys).toHaveLength(14);
},20000);
test('diz quem desliza ou tomba e onde pôr a cinta',() => {
  const box = (key: string, x: number, y: number, l: number, w: number, h: number) => ({key,name:key,goodsId:key,stopId:'',stop:0,weight:20,maxTop:null,turn:true,tip:false,axes:[0,1,2],x,y,z:0,l,w,h}) as Placed;
  const tall = box('alto',100,0,40,60,170), tight = box('justo',0,0,90,60,60);
  expect(risks([tight],van,'brake')).toHaveLength(0);
  expect(risks([tall],van,'brake')[0]).toMatchObject({tip:true,slide:100});
  expect(risks([tight,tall],van,'brake').map(r => r.key)).toEqual(['alto']);
  expect(straps([tall],van)[0]).toMatchObject({x:120,reason:'pode tombar'});
});
test('explica o lugar em palavras e junta volumes iguais',() => {
  const p = plan(loads[0]), v = vehicles.find(x => x.id === loads[0].vehicleId)!;
  expect(where({...p.placed[0],x:0.5,y:0.5,z:0},p.placed,v)).toBe('Encostado à cabina, lado esquerdo, no chão');
  expect(groups(p.placed).reduce((n,g) => n + g.count,0)).toBe(p.placed.length);
});
