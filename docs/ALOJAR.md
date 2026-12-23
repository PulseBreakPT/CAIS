# Pôr o Cais Carga a funcionar na empresa

O guia usa o Render porque o projeto já traz o ficheiro `render.yaml`. Qualquer alojamento com Node 22 e PostgreSQL serve: as variáveis são as mesmas. As contas são criadas e pagas por quem vai usar a aplicação.

## 1. Escolher o plano

O plano gratuito do Render serve para experimentar, não para trabalhar ([limites](https://render.com/docs/free)):

- o serviço adormece ao fim de 15 minutos sem visitas. Enquanto dorme não há avisos no telemóvel, nem cópias, nem notícias para o WoobzY;
- a base de dados gratuita acaba 30 dias depois de criada.

Para uso a sério, escolha um plano pago nos dois, serviço e base de dados.

## 2. Criar o serviço

1. No Render: **New → Blueprint**, e escolher este repositório.
2. Mudar `plan: free` para um plano pago no `render.yaml`, no serviço e na base, ou escolhê-lo depois no painel.
3. Confirmar. A base, o `CAIS_SECRET` e o endereço `https` ficam feitos.
4. **Guardar o `CAIS_SECRET` noutro lugar seguro.** Sem ele não se leem as cópias de segurança nem a chave do WoobzY.

## 3. Criar a empresa e fechar a porta

1. Abrir o endereço. O arranque guiado pede a base, os veículos, os motoristas e os artigos.
2. Em **Definições → Conta e equipa**, criar a conta da empresa e convidar as pessoas.
3. No alojamento, pôr `CAIS_SIGNUP` a `0`. A partir daí só entra quem for convidado.

## 4. Cópias de segurança

Todos os dias fica uma cópia dentro da base. Protege contra enganos: repõe-se em Definições. Não protege contra a perda da base, por isso ligue também a cópia para fora, num destes sítios:

| Variável | Para quê |
|---|---|
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_KEY`, `S3_SECRET` | Um armazenamento compatível com S3, de preferência noutro fornecedor |
| `BACKUP_DIR` | Uma pasta noutro disco |

O ficheiro sai cifrado com o `CAIS_SECRET`. Para o usar, na linha de comandos do servidor:

```bash
node dist-server/main.js verificar          # diz o que está bem e o que falta
node dist-server/main.js copiar             # faz já uma cópia para fora
node dist-server/main.js ler ficheiro.cais  # confirma que uma cópia se lê
node dist-server/main.js repor ficheiro.cais  # só numa base vazia
```

Uma vez por trimestre, reponha a última cópia numa base vazia de ensaio. Uma cópia que nunca se repôs não é garantia.

## 5. Estradas

Sem serviço, as distâncias são estimadas em linha reta. Há duas opções:

- **openrouteservice:** criar conta, pôr `ROADS_KIND=ors` e `ROADS_KEY` com a chave. É a mais simples. A tabela de distâncias não considera as medidas do veículo.
- **Valhalla próprio:** `ROADS_KIND=valhalla` e `ROADS_URL`. Considera altura, largura, comprimento e peso. O servidor público de demonstração não é para uso de empresas.

Depois de algumas voltas com quilómetros registados, **Definições → Estradas** compara as contas do serviço com o que os motoristas fizeram.

## 6. Telemóveis

- Os avisos e a posição precisam de `https`.
- No iPhone, os avisos só funcionam depois de juntar a aplicação ao ecrã principal.
- A posição só é partilhada quando o motorista carrega em **Partilhar**, com o ecrã aberto e só durante a volta. O servidor guarda apenas a última posição. Informe a equipa antes de a usar: em Portugal há regras sobre a localização de trabalhadores, e convém confirmá-las com quem trata do trabalho e da proteção de dados na empresa.

## 7. Ligar o WoobzY

O WoobzY aloja-se à parte: ver «Publicação para empresas» no README desse projeto. A demonstração não aceita a ligação. Depois:

1. No WoobzY, **Definições → Módulos → Gerir integrações**, criar uma chave com «Pode atualizar encomendas (Cais Carga)».
2. No Cais Carga, **Definições → Resposta ao WoobzY**, colar o endereço e a chave.

A chave vale 90 dias. Os dois avisam nas duas semanas anteriores.

## Todas as variáveis

| Variável | Obrigatória | Para quê |
|---|---|---|
| `DATABASE_URL` | Sim | Ligação ao PostgreSQL |
| `CAIS_SECRET` | Sim | 16 ou mais caracteres. Cifra cópias e a chave do WoobzY |
| `TRUST_PROXY` | Sim, atrás de um proxy | `1` |
| `CAIS_SIGNUP` | Recomendada | `0` fecha a criação de empresas |
| `PUBLIC_URL` | Recomendada | O endereço `https`, usado nos avisos |
| `S3_*` ou `BACKUP_DIR` | Recomendada | Cópia para fora |
| `ROADS_*` | Não | Distâncias por estrada |
| `DATABASE_CA`, `DATABASE_SSL` | Não | Certificado da base, quando o fornecedor pede |
