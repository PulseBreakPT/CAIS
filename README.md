# Cais Carga

Gestão de mercadoria e planos de carga em 3D. Escolhe-se o veículo, indica-se a mercadoria (paletes, caixas soltas ou mobília) e a aplicação calcula a arrumação e mostra como carregar, passo a passo.

> A aplicação ajuda a planear. Não substitui a amarração da carga, a pesagem nem a verificação dos limites legais. As medidas, taras e limites dos veículos incluídos são de referência: confirme-os com o livrete.

## O que faz

- **Plano:** nada se sobrepõe, sai da caixa ou fica sem apoio; respeita porta, cavas das rodas, folga, peso máximo, peso por eixo, o que não roda, o que não leva peso em cima, alimentos longe de químicos e a ordem das entregas.
- **3D:** animação do carregamento, vistas, cores por entrega, artigo ou peso, e mudança à mão (arrastar, setas, R para rodar) com as mesmas regras.
- **Cais:** modo carregador em ecrã inteiro, leitura de códigos, recálculo quando falta ou aparece um volume, fotografias de prova, folha de carga e etiquetas em PDF.
- **Escolha:** que veículo serve, divisão por viaturas, quantos cabem, rota mais curta, simulação de travagem, curva e arranque, pontos a amarrar.
- **Negócio:** custo por viagem, poupança em euros e CO₂, orçamento de mudanças, espaço livre para vender, importação de Excel ou CSV, ligação para motorista ou cliente ver o plano sem conta.
- **Equipa e API (com o servidor):** contas, convites, dados partilhados entre aparelhos, anúncios entre empresas e pedidos de plano por outros programas.

## Usar

Precisa de Node 22 ou mais recente.

```bash
npm install
npm run dev      # só a aplicação, dados guardados no aparelho
npm run build    # aplicação (dist) e servidor (dist-server)
npm start        # tudo em http://localhost:8080
npm test
```

Sem `DATABASE_URL`, o servidor guarda numa base local na pasta `data`. Com ela, usa PostgreSQL (Render, Supabase, Neon ou outro) e cria as tabelas no arranque.

| Variável | Para quê |
|---|---|
| `DATABASE_URL` | Ligação ao PostgreSQL |
| `DATABASE_CA` | Certificado da base, quando o fornecedor usa um próprio (é o caso do Supabase) |
| `DATABASE_SSL` | `off` ou `no-verify`, só em redes de confiança |
| `DATA_DIR` | Pasta da base local (por omissão, `./data`) |
| `PORT` | Porta (por omissão, 8080) |
| `TRUST_PROXY` | `1` quando há um proxy à frente, para limitar tentativas por endereço |

Para alojar no Render, `render.yaml` cria o serviço e a base de dados. Alojada só como ficheiros (pasta `dist`), a aplicação funciona na mesma, sem contas.

## API

A administração cria uma chave em Definições. Medidas em centímetros, pesos em quilos.

```bash
curl https://o-seu-endereco/api/v1/plan \
  -H "Authorization: Bearer cais_..." -H "Content-Type: application/json" \
  -d '{
    "vehicle": "Furgão grande",
    "stops": ["Loja do Porto", "Loja de Braga"],
    "items": [
      {"code": "2000000000046", "quantity": 20, "stop": 1},
      {"name": "Mesa", "length": 120, "width": 80, "height": 75, "weight": 30, "quantity": 2, "stop": 2, "canRotate": true}
    ]
  }'
```

`vehicle` é o nome ou a matrícula de um veículo seu, ou `{"length","width","height","payload"}` (e, se quiser, `door: "rear" | "side"` e `gap`). Cada artigo aceita ainda `canTip`, `fragile`, `maxWeightOnTop` e `family: "food" | "chemical"`. A resposta traz `fits`, `summary`, `steps` (posição e frase para quem carrega), `left` (o que não coube e porquê) e `warnings`.

## Como está feito

React, TypeScript e Three.js (React Three Fiber). O cálculo corre num Web Worker no navegador e numa linha própria no servidor, com o mesmo código (`src/cargo`): pontos extremos com muitas ordens de colocação, ficando a melhor. É uma boa solução em segundos, não a prova de que é a melhor possível.

| Pasta | O que tem |
|---|---|
| `src/cargo` | Cálculo, regras, forças, rota, custos, PDF e importação |
| `src/data` | Dados do aparelho, sincronização e partilha |
| `src/view` | Desenho 3D |
| `src/pages`, `src/ui`, `src/styles` | Páginas, peças comuns e estilos |
| `server` | Contas, equipa, sincronização, anúncios e API |

Tipos de letra e ícones de terceiros: ver `public/assets/LICENCAS.txt`. Moradas: Nominatim, © colaboradores do OpenStreetMap, só quando se carrega em procurar.
