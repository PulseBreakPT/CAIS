// Verifica o alojamento de uma ponta à outra e diz, em português, o que falta. Não muda dados.
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {copyOutside, outsideOn} from './backup';
import {openDb} from './db';
import {matrix, roadConf} from './roads';

export async function check(print = (t: string) => console.log(t)) {
  let fine = true; const say = (ok: boolean | null, t: string) => { print(`${ok === null ? 'AVISO ' : ok ? 'OK    ' : 'FALTA '} ${t}`); if (ok === false) fine = false; };
  const [major] = process.versions.node.split('.').map(Number); say(major >= 22,`Node ${process.versions.node}${major >= 22 ? '' : ': é preciso o 22 ou mais recente'}`);
  say(existsSync(join(import.meta.dirname,'..','dist','index.html')),'Aplicação construída (npm run build)');
  if (!process.env.DATABASE_URL) say(null,'Sem DATABASE_URL: os dados ficam na pasta deste servidor. Num alojamento sem disco fixo, perdem-se ao reiniciar.');
  let db; try { db = await openDb(); const [v] = await db.query<{version: string}>('select version()'); const [n] = await db.query<{n: number}>('select count(*)::int as n from orgs'); say(true,`Base de dados: ${v.version.split(' ').slice(0,2).join(' ')}, ${n.n} ${n.n === 1 ? 'empresa' : 'empresas'}`); if (n.n && process.env.CAIS_SIGNUP !== '0') say(null,'Qualquer pessoa com o endereço pode criar outra empresa. Depois de criar a sua, ponha CAIS_SIGNUP=0.'); } catch (e) { say(false,`Base de dados: ${(e as Error).message}`); }
  say((process.env.CAIS_SECRET ?? '').length >= 16,'CAIS_SECRET com pelo menos 16 caracteres. Guarde-o também fora do servidor: sem ele não se leem as cópias');
  if (process.env.CAIS_ALLOW_LOCAL === '1') say(false,'CAIS_ALLOW_LOCAL está ligado. É só para testes: retire-o');
  if (process.env.TRUST_PROXY !== '1') say(null,'TRUST_PROXY não está ligado. Atrás de um serviço de alojamento, ponha TRUST_PROXY=1');
  const roads = roadConf(); if (!roads) say(null,'Sem serviço de estradas: as distâncias são estimadas'); else if (db) try { const r = await matrix(db,roads,{points:[[38.7223,-9.1393],[41.1496,-8.6110]],vehicle:{tall:2.6,wide:2,long:6,gross:3.5,axle:1.9,hazmat:false}}), km = r.km[0][1]; say(km !== null && km > 280 && km < 360,`Estradas: Lisboa ao Porto, ${km === null ? 'sem caminho' : Math.round(km) + ' km'}${roads.kind === 'valhalla' ? ', com limites de altura e peso' : ''}`); } catch (e) { say(false,`Estradas: ${(e as Error).message}`); }
  if (!outsideOn()) say(null,'Sem cópia para fora do servidor. Há cópias diárias dentro da base, mas não sobrevivem à perda dela'); else if (db) try { const r = await copyOutside(db,'cais-verificacao.cais'); say(true,`Cópia para fora feita e lida até ao fim (${Math.ceil(r.size / 1024)} KB)`); } catch (e) { say(false,`Cópia para fora: ${(e as Error).message}`); }
  await db?.close(); print(fine ? 'Tudo o que é preciso está a funcionar.' : 'Falta tratar do que está marcado com FALTA.'); return fine;
}
