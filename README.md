# Cais Carga

Gestão de mercadoria e planos de carga em 3D. Escolhe-se o veículo, indica-se a mercadoria (paletes, caixas soltas ou mobília) e a aplicação calcula a arrumação e mostra como carregar, passo a passo.

> A aplicação ajuda a planear. Não substitui a amarração da carga, a pesagem nem a verificação dos limites legais. As medidas, taras e limites dos veículos incluídos são de referência: confirme-os com o livrete.

## O que faz

- **Plano:** nada se sobrepõe, sai da caixa ou fica sem apoio; respeita porta, cavas das rodas, folga, peso máximo, peso por eixo, o que não roda, o que não leva peso em cima, alimentos longe de químicos e a ordem das entregas.
- **3D:** animação do carregamento, vistas, cores por entrega, artigo ou peso, e mudança à mão (arrastar, setas, R para rodar) com as mesmas regras.
- **Cais:** modo carregador em ecrã inteiro, leitura de códigos, recálculo quando falta ou aparece um volume, fotografias de prova, folha de carga e etiquetas em PDF.
- **Escolha:** que veículo serve, divisão por viaturas, quantos cabem, rota mais curta, simulação de travagem, curva e arranque, pontos a amarrar.
- **Negócio:** custo por viagem, poupança em euros e CO₂, orçamento de mudanças, espaço livre para vender, importação de Excel ou CSV, ligação para motorista ou cliente ver o plano sem conta.
- **Dia:** junta as entregas por fazer e propõe as voltas: que veículo leva o quê, por que ordem e a que horas, respeitando horários dos clientes, capacidade, frio, regresso à base e a pausa de 45 minutos dos pesados. Os tempos são estimados sem trânsito e afinam-se com o que o motorista regista.
- **Motorista:** uma paragem de cada vez, com o que tirar e onde está, recolhas, problemas, paletes trocadas, assinatura e fotografia.
- **Armazém:** lista de recolha pela ordem de carregar ou por corredor, contagem com a câmara, movimentos com autor e paletes por devolver.
- **Carga:** paletes montadas camada a camada, tubos, rolos e peças em L, divisórias e frio, recolhas a meio da rota, número de cintas (atrito, EN 12195-1:2010) e volume em tamanho real pela câmara nos telemóveis compatíveis.
- **Acompanhar:** onde vai cada volta segundo o que o motorista marcou e, se ele a partilhar, a posição do telemóvel, a que horas chega à seguinte e quem falha a hora. Refaz a volta com um atraso, uma avaria ou uma entrega urgente, e diz quem avisar.
- **Voltas fixas e locais:** o que se repete cria-se sozinho, saltando feriados nacionais. Cada local guarda portão, comprimento e peso máximos, cais, andar, código e espera medida.
- **Matérias perigosas (ADR):** número ONU, classe, categoria, pontos e misturas proibidas. É uma ajuda: o conselheiro de segurança confirma com a edição em vigor.
- **Camião com reboque:** duas caixas planeadas juntas, com pesos por eixo e peso do conjunto.
- **Comparar e conferir:** três arrumações lado a lado (mais cheia, mais fácil de descarregar, mais estável), fotografia da porta com os contornos do plano por cima, e carregamento por voz.
- **Portas, lotes e verificações:** agenda das portas do cais, lotes que saem pela validade, verificação do veículo antes de sair (um problema grave trava a saída) e despesas com consumo medido.
- **Funções:** administração, planeamento, armazém e motorista. Cada pessoa vê e muda só o que é do seu trabalho, também no servidor.
- **Frota e relatórios:** prazos de documentos e revisões, motoristas, ocupação, custo por entrega, veículos pouco usados e previsto contra real.
- **Guias de transporte:** a aplicação não as emite. Prepara os dados para o programa certificado e guarda o número e o código da AT.
- **Horas de condução:** soma diária, semanal e de duas semanas, com descansos, a partir das voltas ([Regulamento 561/2006](https://eur-lex.europa.eu/eli/reg/2006/561/eng)). Avisa antes de se passar o limite. Não substitui o tacógrafo.
- **Semana e transportadoras:** propõe que entregas mudar de dia para gastar menos voltas, e compara cada volta com a tabela de preços de quem entrega por fora.
- **Receção e mapa do armazém:** confere o que chega, regista danos, diz onde arrumar e desenha o caminho mais curto para recolher.
- **Reclamações:** danos, faltas e recusas com prova, custo e os artigos e voltas onde mais se repetem.
- **Aprende com o real:** tempos de viagem e de descarga por hora do dia, tamanho da entrega e local.
- **Avisos e cópias (com o servidor):** volta nova ou mudada no telemóvel do motorista, problemas no do escritório, cópia diária que se repõe em Definições.
- **Sem rede:** depois da primeira visita abre sem ligação (em `https` ou `localhost`), e o que se fizer segue quando a rede voltar.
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
| `CAIS_SECRET` | Segredo com 16 ou mais caracteres, para cifrar a chave do WoobzY |
| `ROADS_KIND`, `ROADS_URL`, `ROADS_KEY` | Serviço de estradas (abaixo) |

As restantes variáveis e o passo a passo estão em [docs/ALOJAR.md](docs/ALOJAR.md). No Render, `render.yaml` cria o serviço e a base de dados. Alojada só como ficheiros (pasta `dist`), a aplicação funciona na mesma, sem contas.

### Distâncias por estrada

Sem serviço, as distâncias são estimadas a partir da linha reta e a aplicação diz isso. Com um serviço de mapas, o servidor pede distâncias e tempos por estrada e guarda-os 60 dias.

- `ROADS_KIND=valhalla` e `ROADS_URL` com o endereço do seu [Valhalla](https://valhalla.github.io/valhalla/). É o recomendado: recebe a altura, a largura, o comprimento e o peso do veículo, e evita o que o mapa indica que não passa.
- `ROADS_KIND=ors` e `ROADS_KEY` com a chave do [openrouteservice](https://openrouteservice.org/). Usa o perfil de pesados, mas a tabela de distâncias não recebe as medidas do veículo.

São enviadas as coordenadas das paragens e as medidas do veículo, nunca nomes. Os tempos não contam com o trânsito e os limites só existem onde estão no mapa: a sinalização na estrada manda sempre.

### Resposta ao WoobzY

Quando uma encomenda vinda do WoobzY sai, é entregue ou falha, o Cais Carga atualiza-a lá, com nome, assinatura e fotografia. Em Definições, Resposta ao WoobzY, cola-se o endereço e uma chave criada no WoobzY com essa permissão. Sem rede, os avisos esperam e seguem depois. Os dois têm de estar alojados em endereços `https`.

Segue também a lista das voltas, sem nomes de clientes: número das encomendas do WoobzY, código postal e hora de cada paragem, veículo e motorista. É o que permite ao WoobzY dizer a que horas chega uma encomenda e em que dias já passa um veículo perto.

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

`vehicle` é o nome ou a matrícula de um veículo seu, ou `{"length","width","height","payload"}` (e, se quiser, `door: "rear" | "side"` e `gap`). Cada artigo aceita ainda `canTip`, `fragile`, `maxWeightOnTop` `family: "food" | "chemical"`, `temperature: "dry" | "chilled" | "frozen"`, `shape` (`box`, `pallet`, `drum`, `tube`, `roll`, `corner` com `cutLength` e `cutWidth`) e `pickup: true` para recolher nessa paragem. A resposta traz `fits`, `summary`, `steps` (posição e frase para quem carrega), `left` (o que não coube e porquê) e `warnings`.

### Entregar encomendas

`POST /api/v1/orders` põe entregas na página Planear o dia. O mesmo número enviado outra vez atualiza a entrega, enquanto não estiver numa carga.

```bash
curl https://o-seu-endereco/api/v1/orders \
  -H "Authorization: Bearer cais_..." -H "Content-Type: application/json" \
  -d '{"source": "loja", "orders": [{
    "number": "ENC-12", "customer": "Café Central", "phone": "210000000",
    "address": "38.7200, -9.1400", "date": "2027-01-15", "from": "09:00", "to": "12:00",
    "items": [{"code": "2000000000053", "name": "Caixa pequena", "quantity": 3}]
  }]}'
```

Artigos desconhecidos são criados. Sem `length`, `width`, `height` e `weight`, ficam marcados para alguém os medir. Um programa sem servidor pode abrir `#receber-` seguido do mesmo JSON em base64url: a pessoa vê as entregas e aceita-as.

## Como está feito

React, TypeScript e Three.js (React Three Fiber). O cálculo corre num Web Worker no navegador e numa linha própria no servidor, com o mesmo código (`src/cargo`): pontos extremos com muitas ordens de colocação, ficando a melhor. É uma boa solução em segundos, não a prova de que é a melhor possível.

| Pasta | O que tem |
|---|---|
| `src/cargo` | Cálculo, regras, forças e cintas, paletes, rota e dia, custos, PDF e importação |
| `src/data` | Dados do aparelho, sincronização e partilha |
| `src/view` | Desenho 3D |
| `src/pages`, `src/ui`, `src/styles` | Páginas, peças comuns e estilos |
| `server` | Contas, equipa, sincronização, anúncios e API |

Tipos de letra e ícones de terceiros: ver `public/assets/LICENCAS.txt`. Moradas: Nominatim, © colaboradores do OpenStreetMap, só quando se carrega em procurar.
