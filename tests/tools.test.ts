import {expect, test} from 'vitest';
import {movePrice, saving, tripCost} from '../src/cargo/costs';
import {parseText, readRows} from '../src/cargo/importer';
import {bestRoute, readSpot, routeKm} from '../src/cargo/route';
import {homography, length, project, type Pt} from '../src/cargo/ruler';
import {solve} from '../src/cargo/solve';
import {seed} from '../src/data/seed';
import {decode, encode, expand, shrink} from '../src/data/share';

test('lê uma folha colada, com vírgulas decimais e colunas por qualquer ordem',() => {
  const {rows,missing} = readRows(parseText('Lista de março\nDesignação\tQtd\tComp.\tLarg.\tAlt.\tPeso kg\tEAN\tFrágil\tEmpilhar até\tEntrega\nCaixa A\t3\t60\t40\t40,5\t12,5\t2000000000046\tsim\t\tPorto\nCaixa B\t0\t60\t\t40\t1.200,5\t\t\t80\t\n'));
  expect(missing).toEqual([]);
  expect(rows[0]).toMatchObject({name:'Caixa A',qty:3,l:60,w:40,h:40.5,weight:12.5,code:'2000000000046',fragile:true,maxTop:null,stop:'Porto',errors:[]});
  expect(rows[1]).toMatchObject({weight:1200.5,maxTop:80,row:4}); expect(rows[1].errors).toEqual(['Largura em falta','Quantidade tem de ser inteira']);
});
test('CSV com aspas, e diz que colunas faltam',() => {
  expect(parseText('Artigo;Peso\n"Mesa; ""grande""";5')[1]).toEqual(['Mesa; "grande"','5']);
  expect(readRows([['Artigo','Peso','Quantidade','Entrega'],['A',1,1,'x']]).missing).toEqual(['Comprimento','Largura','Altura']);
});
test('a rota escolhida nunca é pior do que a escrita',() => {
  const depot = {lat:38.72,lon:-9.14}, stops = [{lat:41.15,lon:-8.61},{lat:39.74,lon:-8.8},{lat:40.2,lon:-8.41},{lat:39.23,lon:-8.68}];
  const best = bestRoute(depot,stops);
  expect(best).toHaveLength(4); expect(routeKm(depot,best)).toBeLessThan(routeKm(depot,stops));
  expect(readSpot('https://www.google.com/maps/@38.72,-9.14,15z')).toEqual({lat:38.72,lon:-9.14}); expect(readSpot('38,72 -9,14')).toEqual({lat:38.72,lon:-9.14}); expect(readSpot('Rua 5, 12')).toBeNull();
});
test('mede numa fotografia com perspetiva',() => {
  // Face vista de lado: a imagem é uma projeção conhecida dos centímetros.
  const view = ([x,y]: Pt): Pt => { const d = 1 + .004 * x + .002 * y; return [(8 * x + y + 100) / d,(x + 9 * y + 60) / d]; };
  const H = homography([[10,10],[31,10],[31,39.7],[10,39.7]].map(p => view(p as Pt)),21,29.7)!;
  expect(length(H,view([0,0]),view([80,0]))).toBeCloseTo(80,3); expect(length(H,view([80,0]),view([80,60]))).toBeCloseTo(60,3);
  expect(project(H,view([10,10]))[0]).toBeCloseTo(0,6); expect(homography([[0,0],[0,0],[0,0],[0,0]],21,29.7)).toBeNull();
});
test('custos: só poupa quem indicou as viagens de antes',() => {
  const c = {fuelPrice:1.6,kmCost:.2}, v = {fuel:10};
  expect(tripCost(100,v,c)).toMatchObject({litres:10,fuel:16,total:36}); expect(saving({km:100,before:0},v,c).euros).toBe(0); expect(saving({km:100,before:3},v,c)).toMatchObject({trips:2,euros:72});
  expect(movePrice(10,20,2,{base:80,m3:15,km:1,floor:25,vat:23}).net).toBe(300);
});
test('a ligação partilhada devolve o mesmo plano',async () => {
  const {vehicles,goods,loads} = seed('2026-01-05'), vehicle = vehicles[4], plan = solve({type:'plan',load:loads[2],vehicle,goods,keep:'none'});
  const code = await encode(shrink(loads[2],vehicle,goods,plan.placed)), back = expand(await decode(code));
  expect(code).toMatch(/^[\w-]+$/); expect(code.length).toBeLessThan(4000);
  expect(back.order.map(b => [b.x,b.y,b.z,b.l,b.w,b.h,b.name])).toEqual(plan.placed.map(b => [b.x,b.y,b.z,b.l,b.w,b.h,b.name]));
});
