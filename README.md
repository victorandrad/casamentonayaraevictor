<div align="center">

<img src="apps/shell/public/icon-192.png" width="96" alt="Monograma N & V" />

# Nayara & Victor

**28 de agosto de 2027 · Paróquia São José · Itu, SP**

O site do nosso casamento: convite, confirmação de presença, lista de presentes, álbum de fotos e mural de recados, mais um painel para os noivos cuidarem de tudo.

[**casamentonayaraevictor.com.br**](https://casamentonayaraevictor.com.br) · [Painel dos noivos](https://casamentonayaraevictor.com.br/painel) · [Ver a abertura do mapa](https://casamentonayaraevictor.com.br/#mapa)

![React](https://img.shields.io/badge/React_19-20232a?logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Module Federation](https://img.shields.io/badge/Module_Federation-Rsbuild-ff5733)
![Fastify](https://img.shields.io/badge/Fastify-Node_24-000000?logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_17-4169e1?logo=postgresql&logoColor=white)
![Mercado Pago](https://img.shields.io/badge/Mercado_Pago-Pix_e_cartão_em_12x-00b1ea?logo=mercadopago&logoColor=white)
![Docker](https://img.shields.io/badge/Docker_Compose-2496ed?logo=docker&logoColor=white)

</div>

---

## ✨ O que tem no site

| | Para os convidados | Para os noivos (painel) |
| --- | --- | --- |
| 🗺️ | **Abertura "Mapa do Maroto"**: o folheto se desdobra em sanfona, pegadas com fitas andam pelos corredores até a igreja | |
| 💌 | **Confirmação de presença** pelo código ou QR Code do convite | Convidados, link de WhatsApp, convites e envelopes para imprimir |
| 🎁 | **Lista de presentes** com carrinho, **Pix e cartão em até 12x** pelo Mercado Pago | Presentes e categorias com arrastar e soltar; recebidos com taxa real |
| 📷 | **Álbum de fotos retrô** que abre como um livro, com páginas virando | Envio de fotos, legendas, momentos e ordem |
| 💬 | **Mural de recados** | Moderação dos recados |
| 🚪 | **Check-in na portaria** com leitor de QR | |
| 🤖 | **Assistente** que tira dúvidas e prepara a confirmação de presença, recados e presentes no carrinho (Claude Haiku 5.5) | Chave da API (guardada cifrada), liga/desliga e uso em Configurações |
| ✉️ | Recibo do presente por e-mail | Reenvio de recibos, usuários e convites por e-mail |

---

## 📚 Sumário

- [Começando em 5 minutos](#comecando)
- [Como o projeto é organizado](#organizacao)
- [Recursos em detalhe](#recursos)
- [Pagamentos (Mercado Pago)](#pagamentos)
- [E-mail](#email)
- [Deploy](#deploy)
- [Claude no painel (MCP)](#claude)
- [Referência da API](#api)
- [Antes do grande dia](#checklist)

---

<a id="comecando"></a>

## 🚀 Começando em 5 minutos

Você precisa de **Node 24** e **Docker**.

```bash
cp .env.example .env     # ajuste as senhas
npm install
npm run docker:up        # Postgres + API + Mailpit (as migrations rodam sozinhas)
npm run db:seed          # conta do painel (ADMIN_*) e conteúdo de exemplo
npm run dev              # os 6 frontends
```

| Abra | Endereço |
| --- | --- |
| 🌸 Site | http://localhost:4000 |
| 🔐 Painel | http://localhost:4000/painel (login com `ADMIN_EMAIL` / `ADMIN_PASSWORD` do `.env`) |
| 📬 E-mails de teste (Mailpit) | http://localhost:8025 |
| 🗺️ Rever a abertura | http://localhost:4000/#mapa |

<details>
<summary><b>Todos os comandos</b></summary>

| Comando | O que faz |
| --- | --- |
| `npm run dev` | sobe o shell e os 5 microfrontends com hot reload |
| `npm run dev:api` | API fora do Docker, usando o Postgres do Docker |
| `npm run build` | build de produção de todos os frontends |
| `npm run typecheck` | TypeScript em tudo (`typecheck:backend` / `typecheck:frontend`) |
| `npm run lint` | ESLint em tudo (`lint:backend` / `lint:frontend`) |
| `npm run docker:up` · `docker:down` · `docker:logs` | ciclo de vida dos containers |
| `npm run db:seed` · `db:psql` | seed e console do banco |
| `docker compose --profile site up -d --build` | o site completo igual à produção (Nginx) em http://localhost:8088 |

</details>

---

<a id="organizacao"></a>

## 🧩 Como o projeto é organizado

Microfrontends com **Module Federation**: o `shell` monta a página e carrega cada seção de um app independente. Se um deles cair, só aquela seção mostra um aviso; o resto do site continua no ar.

```mermaid
flowchart LR
    U([Convidado / Noivos]) --> S[shell :4000]
    S --> E[evento :4001]
    S --> R[rsvp :4002]
    S --> P[presentes :4003]
    S --> M[mural :4004]
    S --> PA[painel :4005]
    S -- /api --> A[(API Fastify :4100)]
    A --> DB[(PostgreSQL :5433)]
    A --> MP{{Mercado Pago}}
    A --> ML{{Servidor de e-mail}}
```

| App | Porta | Cuida de | Expõe |
| --- | --- | --- | --- |
| `apps/shell` | 4000 | navegação, capa, contagem regressiva, rodapé, abertura do mapa; `/painel` abre o painel | — |
| `apps/evento` | 4001 | cerimônia e recepção, traje, local | `evento/Evento`, `evento/Traje`, `evento/Local` |
| `apps/rsvp` | 4002 | confirmação de presença, QR Code, check-in e leitor da portaria | `rsvp/Rsvp`, `rsvp/Portaria` |
| `apps/presentes` | 4003 | lista de presentes, carrinho e checkout | `presentes/Presentes` |
| `apps/mural` | 4004 | álbum de fotos e recados | `mural/Galeria`, `mural/Recados` |
| `apps/painel` | 4005 | painel dos noivos | `painel/Painel` |
| `apps/api` | 4100 | API REST, migrations em `apps/api/migrations/*.sql` | — |
| `packages/shared` | — | tema, ornamentos, dados do casamento, cliente da API, tipos, config de federation | — |

React e React DOM são compartilhados como singleton. Os frontends sempre chamam `/api` na própria origem (os dev servers e o Nginx repassam para a API), então o cookie de sessão fica no domínio do site. O design original está em `design/`.

---

<a id="recursos"></a>

## 🌸 Recursos em detalhe

### 🗺️ Abertura "Mapa do Maroto"

Uma homenagem com arte original. O cursor vira uma varinha com o juramento *"Eu juro solenemente que vou celebrar com vocês."*. Ao tocar no folheto, as duas sanfonas se desdobram a partir do painel central, as pegadas dos Marotos e dos noivos andam pelos corredores com os nomes em fitas, e o casal se encontra na igreja. Então aparece *"Com muito amor esse dia será feito."* e a home surge no pergaminho.

- Aparece na **primeira visita** de cada pessoa; reveja com `#mapa` ou pelo botão **✦ Rever o mapa** no rodapé.
- Som opcional (papel e passos), botão **Pular abertura** e versão sem animação para quem reduz movimentos no sistema.
- Código: `apps/shell/src/components/` (`MapaMaroto.tsx`, `CapaMapa.tsx`, `PlantaMapa.tsx`, `Varinha.tsx`, `mapa.css`).

### 📷 Álbum de fotos

Capa de linho rosé com costura, páginas de papel (página dupla com lombada no computador), fotos reveladas com cantoneiras e legenda manuscrita, com paginação. Ao tocar numa foto, o álbum abre como um **livro** com páginas que viram.

No painel, aba **Galeria**: enviar várias fotos de uma vez (com o momento: Nós dois, O pedido, Viagens, Família ou O casamento), editar legenda, momento e imagem, excluir e reordenar arrastando. As imagens são guardadas com até 2000 px. Sem fotos, aparece "Em breve, nossas fotos".

### 🎁 Fotos dos presentes

Upload de JPG, PNG, WebP ou HEIC até 10 MB. A API re-codifica com `sharp` (até 1200 px, WebP, sem metadados como GPS) e guarda no volume `uploads-data`, servindo em `/api/uploads/<arquivo>.webp` com cache longo. Arquivos antigos são apagados ao trocar ou excluir.

### 🔗 Links especiais

| Link | Abre |
| --- | --- |
| `/#convite=NV-A1B2` | o RSVP já com o convite identificado (o painel monta a mensagem de WhatsApp) |
| `/#checkin=NV-A1B2` | a validação na portaria (QR Code mostrado após o RSVP) |
| `/#scanner` | o leitor de QR da portaria (câmera do celular) |
| `/#mapa` | a abertura do mapa de novo |

No painel, cada convidado tem o botão **QR Code** (PNG em alta ou impressão) e a aba Convidados tem **Imprimir convites e envelopes**, que vale para os convites da busca e do filtro atuais:

- **Convites (frente e verso):** um A5 (14,8 × 21 cm) por família, no estilo do site, em duas páginas seguidas: a frente com os noivos, o nome da família e a data; o verso com cerimônia, recepção (só para quem vai), traje e o QR Code do convite. Na gráfica ou na impressora, frente e verso virando na borda longa. Os de **cerimônia e recepção** dizem isso no texto, têm uma faixa rosada “Cerimônia e recepção” e a linha da recepção; os de **só cerimônia** têm a faixa “Cerimônia religiosa”, sem recepção. Opção de sangria de 3 mm e marcas de corte para a gráfica.
- **Quais convites:** todos, só os de cerimônia e recepção ou só os de cerimônia, para imprimir e envelopar cada grupo à parte.
- **Envelopes:** a frente com o nome da família e o remetente, em 22 × 16 cm, C5 ou 25 × 18 cm, para imprimir direto no envelope.
- **Folha de QR Codes:** QR, nome e código de vários convites numa folha A4.

Cada opção abre uma janela de impressão; “Salvar como PDF” gera o arquivo para a gráfica. O PDF sai todo em vetor, inclusive o fundo em aquarela (desenhado em SVG com gradientes opacos multiplicados sobre o creme, porque o Chrome rasteriza gradientes transparentes a ~80 dpi), então imprime na resolução máxima de uma Konica Minolta bizhub ou similar. Ao salvar: margens “Nenhuma”, escala 100% e “Gráficos de plano de fundo” ligado.

O **endereço da recepção** não fica no código do site: a API só o envia junto com convites marcados como **Convidado também para a recepção** (no cadastro do convite). Quem abre o link ou digita um desses códigos vê a recepção na página, e o código fica salvo no navegador para as próximas visitas; os demais veem só a cerimônia.

### 👥 Contas do painel

- **Minha conta** (qualquer usuário): editar nome e trocar senha; os outros aparelhos conectados saem.
- **Usuário master** (a conta do `ADMIN_EMAIL`): o único que vê a aba **Configurações** e gerencia usuários. A API também barra os outros (403).
- **Convidar usuários** (só o master): o convidado recebe "Criar minha senha" com um link de uso único que vale 7 dias. Se o e-mail não sair, o painel mostra o link para copiar.
- **Esqueci minha senha**: link de uso único que vale 1 hora. A resposta é sempre a mesma, exista a conta ou não, com limite de 3 e-mails por endereço e 10 pedidos por IP por hora.

<details>
<summary><b>Criar ou atualizar uma conta pela linha de comando</b></summary>

O seed cria ou atualiza a conta de `ADMIN_EMAIL`, `ADMIN_NOME` e `ADMIN_PASSWORD` (mínimo 10 caracteres). Ele só cria conteúdo de exemplo com as tabelas vazias e nunca apaga nada.

```bash
docker compose exec -e ADMIN_EMAIL=nayara@exemplo.com -e ADMIN_NOME=Nayara -e ADMIN_PASSWORD='uma-senha-forte' api node src/seed.ts
```

Em produção, o `ADMIN_PASSWORD` só é aplicado de novo quando o secret **muda** (guardamos um hash do último valor aplicado), então trocar a senha pelo painel não é desfeito no próximo deploy.

</details>

### 🎨 Tema claro em qualquer celular

O site tem um único visual claro. Ele declara um "tema escuro" que é a mesma paleta (`color-scheme: light dark` em `packages/shared/src/theme.css` e na meta do HTML), que é o sinal que o Samsung Internet e o modo escuro do Chrome usam para não repintar a página. Algumas versões do Samsung Internet forçam o escuro mesmo assim; nesse caso, só o usuário resolve em *Configurações → Labs → Usar tema escuro do site*.

---

<a id="pagamentos"></a>

## 💳 Pagamentos (Mercado Pago)

O convidado paga **dentro do site** (Checkout Transparente do Mercado Pago, com o *Payment Brick*), na conta que os noivos conectam no painel com um clique:

```mermaid
sequenceDiagram
    participant C as Convidado
    participant S as Site
    participant A as API
    participant MP as Mercado Pago
    C->>S: escolhe presentes e clica em Pagar
    S->>A: POST /api/public/pedidos
    C->>S: preenche o cartão no formulário do Mercado Pago (iframe) ou escolhe Pix
    S->>A: POST /api/public/pagamentos (token do cartão, nunca o número)
    A->>A: recalcula o valor pelo banco e confere a disponibilidade
    A->>MP: cria o pagamento (token da conta conectada)
    MP-->>A: cartão aprovado/recusado na hora; Pix devolve o QR Code
    MP-->>A: webhook quando o Pix é pago → API busca o pagamento
    A->>A: pedido pago, recibo por e-mail
```

- **Tudo pelo painel**, sem variáveis de ambiente nem secrets: em *Configurações*, o usuário master cadastra uma vez a aplicação do Mercado Pago (Client ID e Client Secret, conferidos com o Mercado Pago antes de salvar) e clica em **Conectar ao Mercado Pago**: entra no Mercado Pago, autoriza o site e volta (OAuth com PKCE).
- A API guarda o client secret e os tokens da conta **cifrados** (AES-256-GCM, chave derivada da senha do banco, que não fica no banco) e renova a autorização sozinha um mês antes de vencer (ela dura 180 dias). Sem conta conectada, o site não aceita pagamentos. Trocar a senha do banco obriga a cadastrar a aplicação e conectar de novo.
- **O navegador nunca define preço**: a API recalcula tudo pelo banco.
- **Taxa embutida**: cada presente é cadastrado com o valor que os noivos querem receber; o site cobra esse valor **mais 5,99% + R$ 0,39** (acima da taxa de cartão do Mercado Pago, 4,98%; Pix 0,99%; ajustável em Configurações). O preço é calculado de trás para frente, `(valor + fixo) / (1 − percentual)`, para sobrar exatamente o valor cadastrado. Regra única em `packages/shared/src/taxas.ts`, usada no site e na API.
- **Parcelamento**: até 12x no cartão. Os juros ficam com o convidado, a não ser que a conta ofereça parcelas sem juros nas configurações do Mercado Pago.
- **Presente único ou cota**: "Pode ser presenteado" 1 vez, quantas vezes quiserem (ex.: lua de mel) ou uma quantidade definida. Só sai da lista o que foi pago. Enquanto alguém está pagando (um Pix gerado esperando o banco, ou os segundos em que o cartão é processado), o presente continua na lista, mas um segundo convidado que tentar pagar a mesma unidade recebe um erro. A API confere isso numa transação, com as linhas travadas.
- **Segurança**: os dados do cartão ficam no formulário do Mercado Pago (iframe) e o site recebe só um token de uso único; o valor é sempre o do banco; cada pedido é a chave de idempotência do pagamento (não cobra duas vezes); o identificador do dispositivo (`security.js`) vai para o antifraude do Mercado Pago; cartão recusado é respondido na hora (`binary_mode`); limite de 15 tentativas por IP e de 5 cartões recusados por IP ou e-mail por hora (contra teste de cartões roubados); o CPF é conferido e só repassado ao Mercado Pago, nunca guardado nem registrado em log.
- **Pix**: o QR Code aparece no site, fica guardado no pedido enquanto espera (o convidado vê de novo se recarregar) e vence em 30 minutos.
- **Webhook** em `/api/mercadopago/webhook`, informado em cada pagamento (`notification_url`), então não há nada a configurar na aplicação. A notificação só diz "o pagamento X mudou"; a API sempre busca o pagamento no Mercado Pago com o token da conta, nunca confia no corpo.
- **Taxa real**: cada pedido pago guarda a forma de pagamento e a taxa cobrada (`fee_details`). Estorno ou contestação deixa o pedido "estornado" e libera os presentes. Os pedidos antigos, pagos pelo Stripe, continuam no histórico.

<details>
<summary><b>Configurar o Mercado Pago (uma vez)</b></summary>

1. No painel, abra **Configurações → Recebimento dos presentes**. O cartão mostra os passos e a URL de retorno com um botão de copiar.
2. Em https://www.mercadopago.com.br/developers/panel/app, clique em **Criar aplicação**: pagamentos on-line, produto **Checkout Pro**.
3. Nos detalhes da aplicação, em **URLs de redirecionamento**, cadastre `https://casamentonayaraevictor.com.br/api/admin/mercadopago/retorno` e ative o **PKCE**.
4. Em **Credenciais de produção**, copie o **Client ID** e o **Client Secret** para o painel e salve.
5. Clique em **Conectar ao Mercado Pago** com a conta que vai receber.

**Sem OAuth:** o painel também aceita colar a **Public Key** e o **Access Token** das credenciais da aplicação (de teste ou de produção), em "usar a Public Key e o Access Token da aplicação". O token é conferido com o Mercado Pago, guardado cifrado e não vence; o dinheiro cai na conta dona das credenciais. É o jeito mais rápido de testar com as credenciais de teste.

**Teste:** em *Contas de teste*, crie um vendedor de teste e conecte-o no painel (aparece "Conta de teste"). No site, pague com os [cartões de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-payments/integration-test/test-cards) (titular `APRO` aprova, `OTHE` recusa). Em desenvolvimento, o redirecionamento do OAuth e o webhook precisam de uma URL pública (`SITE_URL`); a tela do pedido consulta o pagamento direto no Mercado Pago.

</details>

---

<a id="email"></a>

## ✉️ E-mail

Quando um presente é pago, o convidado recebe um **recibo** no visual do site (itens, total, forma de pagamento, número do pedido e a mensagem dele). O envio acontece uma única vez por pedido, e a aba **Recebidos** mostra o status e tem **Reenviar recibo**. Convites e recuperação de senha do painel também saem por e-mail.

- **Desenvolvimento:** o **Mailpit** recebe tudo em http://localhost:8025. Nada sai da sua máquina.
- **Produção:** servidor de e-mail compartilhado, que **só envia** (não há caixas, IMAP nem webmail). Ele roda em **outro projeto Docker** no mesmo VPS porque atende vários domínios. Remetente: `Nayara & Victor <nao-responder@casamentonayaraevictor.com.br>`.

<details>
<summary><b>Servidor de e-mail compartilhado (@casamentonayaraevictor.com.br)</b></summary>

O servidor é de outro projeto e serve vários domínios. Ele **só envia**: não recebe e-mails, não tem caixas, IMAP nem webmail. Este site só o usa para **enviar recibos, convites e recuperação de senha** (remetente `nao-responder@`) pela porta 25, sem login, entrando na rede Docker do projeto de e-mail.

**No `/opt/casamento/.env` do servidor** (veja [docker/.env.producao.example](docker/.env.producao.example)):

| Variável | Para quê |
| --- | --- |
| `EMAIL_REDE` | rede Docker do projeto de e-mail (padrão `email`), que precisa existir antes do deploy |
| `MAIL_HOSTNAME` | nome do servidor, o mesmo do certificado (padrão `mail.casamentonayaraevictor.com.br`). Precisa ser alias do container nessa rede, porque o STARTTLS confere o nome |

**No projeto de e-mail:** coloque a rede da API em `PERMIT_DOCKER` (ou `connected-networks`) para ela poder enviar sem login. Configure também o DKIM de `casamentonayaraevictor.com.br`.

**DNS do domínio (Registro.br):** SPF autorizando o servidor (ex.: `v=spf1 a:mail.casamentonayaraevictor.com.br -all`; sem `MX`, já que ele não recebe), a chave DKIM gerada no projeto de e-mail e DMARC `v=DMARC1; p=quarantine; adkim=s; aspf=s`.

**Localmente** não há servidor de e-mail: os envios caem no Mailpit.

</details>

---

<a id="deploy"></a>

## 🚢 Deploy (GitHub Actions → VPS)

Produção em **https://casamentonayaraevictor.com.br**, num VPS da Hostinger atrás do Traefik (HTTPS automático). Tudo no mesmo domínio: `/` é o shell, `/mf/<app>/` cada microfrontend e `/api/*` a API.

**Um push na `main` é o deploy.** Dois workflows, cada um disparado só quando a sua parte muda (ou à mão em *Actions → Run workflow*):

- **Backend** ([backend.yml](.github/workflows/backend.yml)): API → `ghcr.io/victorandrad/casamento-api`
- **Frontend** ([frontend.yml](.github/workflows/frontend.yml)): shell e microfrontends → `ghcr.io/victorandrad/casamento-web`

Fora do deploy, o **Monitor** ([monitor.yml](.github/workflows/monitor.yml)) confere a cada 5 minutos a home, `/api/health`, o manifest de cada microfrontend e a validade do certificado. Se algo cair, abre a issue `[monitor] Site fora do ar` (o GitHub avisa por e-mail e no app) e a fecha sozinho quando volta. O GitHub desliga workflows agendados depois de 60 dias sem commits: se o repositório ficar parado, reative em *Actions → Monitor*.

A **página de status** pública, em https://status.casamentonayaraevictor.com.br, mostra para qualquer pessoa se o site, as seções, o servidor com o banco, os pagamentos e o envio de e-mails estão funcionando, com o histórico de cada item. É o [Gatus](https://github.com/TwiN/gatus), configurado em [status/config.yaml](status/config.yaml). Ele roda no VPS em `/opt/status`, separado do site, e checa tudo a cada 2 minutos. Para publicar uma mudança:

```bash
scp status/compose.yaml status/config.yaml root@177.7.36.12:/opt/status/
ssh root@177.7.36.12 'cd /opt/status && docker compose up -d && docker compose restart gatus'
```

Os **erros do frontend** vão para https://erros.casamentonayaraevictor.com.br, um [Bugsink](https://www.bugsink.com) próprio (usa o SDK do Sentry; licença PolyForm Shield, que permite hospedar de graça). Qualquer erro no navegador dos convidados, no shell ou em qualquer microfrontend, aparece lá com a seção onde aconteceu (tag `secao`, como `rsvp/Rsvp`). O envio está em [apps/shell/src/erros.ts](apps/shell/src/erros.ts) e só liga no domínio real. Não vão nome, IP, cookies, cabeçalhos nem corpos de requisição; códigos de convite viram `NV-****` e a parte da URL depois de `#` ou `?` é cortada. O Bugsink roda no VPS em `/opt/erros`, com Postgres próprio, só a conta dos noivos (modo de usuário único) e erros guardados por 90 dias. A chave e a senha do banco ficam só no servidor, em `/opt/erros/.env`. Para atualizar:

```bash
scp erros/compose.yaml root@177.7.36.12:/opt/erros/
ssh root@177.7.36.12 'cd /opt/erros && docker compose up -d'
```

```mermaid
flowchart LR
    I[install<br/>npm ci] --> SE[security<br/>OSV-Scanner]
    SE --> CA[code-analyzing<br/>ESLint, tsc, SonarQube]
    CA --> B[build-app]
    B --> IM[build-image<br/>GHCR]
    IM --> D[deploy<br/>SSH no VPS]
```

<details>
<summary><b>O que cada etapa faz</b></summary>

| Etapa | O que faz |
| --- | --- |
| install | `npm ci` com `node_modules` em cache ([.github/actions/dependencias](.github/actions/dependencias/action.yml)) |
| security | OSV-Scanner no `package-lock.json`: alertas em *Security → Code scanning* e issues `segurança` que fecham sozinhas ([issues-seguranca.mjs](.github/scripts/issues-seguranca.mjs)). Não bloqueia o deploy |
| code-analyzing | ESLint, TypeScript e um SonarQube temporário que vira issues `sonarqube` ([issues-sonarqube.mjs](.github/scripts/issues-sonarqube.mjs)) |
| build-app | frontend: build com as URLs de produção; backend: a API sobe contra um PostgreSQL com as migrations e precisa responder |
| build-image | publica no GitHub Container Registry com a tag do commit e `latest` ([api.Dockerfile](docker/api.Dockerfile), [web.dist.Dockerfile](docker/web.dist.Dockerfile)) |
| deploy | SSH no VPS ([deploy-vps.yml](.github/workflows/deploy-vps.yml)): a chave só pode rodar o `casamento-deploy`, que troca só aquele container e confere a home e `/api/health` |

O VPS não tem o código: em `/opt/casamento` ficam só o `.env`, o `segredos.env` (gravado pelo deploy), o [compose.yaml](compose.yaml) e o [compose.producao.yaml](compose.producao.yaml).

</details>

<details>
<summary><b>Secrets e variables do GitHub</b></summary>

Em *Settings → Secrets and variables → Actions*. A cada deploy o job manda os valores pelo SSH e o `casamento-deploy` grava em `/opt/casamento/segredos.env` (permissão 600). Mudou um valor? Rode *Actions → Backend → Run workflow*.

| Tipo | Nome | Para quê |
| --- | --- | --- |
| Secret | `VPS_SSH_KEY` | chave do deploy (presa ao `casamento-deploy`) |
| Secret | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | login do dono do painel (usuário master) |
| Variable | `ADMIN_NOME`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | nome no painel e remetente dos e-mails |

</details>

<details>
<summary><b>Preparar um servidor novo (uma vez)</b></summary>

1. **DNS:** registros `A` de `casamentonayaraevictor.com.br` e `www` para `177.7.36.12`.
2. **Pasta:** crie `/opt/casamento/.env` a partir de [docker/.env.producao.example](docker/.env.producao.example) (senha do banco com `openssl rand -hex 24`).
3. **Script de deploy:** copie [docker/deploy-vps.sh](docker/deploy-vps.sh) para `/usr/local/bin/casamento-deploy` (`chmod 755`).
4. **Chave do GitHub Actions:**
   ```bash
   ssh-keygen -t ed25519 -f casamento-deploy -C github-actions-deploy@casamento -N ""
   ```
   No servidor, em `/root/.ssh/authorized_keys`, presa ao script:
   ```
   restrict,command="/usr/local/bin/casamento-deploy" ssh-ed25519 AAAA... github-actions-deploy@casamento
   ```
   A privada vai no secret `VPS_SSH_KEY`; crie também o ambiente `producao` em *Settings → Environments*.
5. **Banco:** `cd /opt/casamento && docker compose -f compose.yaml -f compose.producao.yaml up -d --wait db`. O Traefik (`traefik-duis-traefik-1`, rede `host`) acha o container `web` pelos labels.
6. **Painel e Mercado Pago:** preencha os secrets; o deploy roda o seed sozinho. Depois configure o Mercado Pago no painel, em Configurações.

</details>

<details>
<summary><b>Voltar uma versão e backup</b></summary>

- **Voltar uma versão:** no servidor, `casamento-deploy backend <commit>` ou `casamento-deploy frontend <commit>`.
- **Backup do banco:** `docker compose -f compose.yaml -f compose.producao.yaml exec -T db pg_dump -U casamento casamento > backup.sql`.
- **Fotos:** volume `casamento-nv_uploads-data`. Inclua no backup junto com o banco.

</details>

---

<a id="claude"></a>

## 🤖 Claude no painel (MCP)

A API tem um servidor MCP em **`https://casamentonayaraevictor.com.br/api/mcp`**. Com ele, o Claude cuida do painel conversando com vocês, por exemplo:
- "cadastra um jogo de taças de R$ 180 no Chá-Bar";
- "cria o convite da família Silva com 3 acompanhantes, só cerimônia";
- "quais recados chegaram esta semana?".

Ele roda dentro do container da API: não há container novo nem nada para instalar no computador.

**O que o Claude consegue fazer:**

| Área | Ferramentas |
| --- | --- |
| Resumo | `resumo` (convidados, respostas, recados, presentes recebidos e valores) |
| Categorias | `listar_categorias`, `criar_categoria`, `editar_categoria`, `remover_categoria` |
| Presentes | `listar_presentes`, `criar_presente`, `editar_presente`, `remover_presente`, `marcar_dado_fora_do_site`, `botoes_presentear`, `link_para_enviar_fotos` |
| Recebidos | `listar_pedidos` |
| Convidados | `listar_convidados`, `criar_convidado`, `editar_convidado`, `remover_convidado` (devolvem o link do convite) |
| Recados | `listar_recados`, `mostrar_recado`, `remover_recado` |

- **Valores:** em reais, o que vocês recebem. O site soma a taxa do pagamento para o convidado.
- **Foto de um presente:** o site sempre guarda a própria cópia. Ela pode vir de dois lugares:
  - **Da internet:** passe o link da imagem (ou peça ao Claude para procurar uma). O site baixa, converte como num envio do painel e guarda a cópia, então a lista não depende do outro site. Para não ser usado contra a rede interna do servidor (SSRF), o download recusa endereços privados, `localhost`, a rede do Docker e o serviço de metadados da nuvem. A conferência vale para cada endereço resolvido na hora de conectar e também nos redirecionamentos. Limite de 10 MB e 15 s.
  - **Do computador:** `link_para_enviar_fotos` dá um endereço temporário (15 minutos, até 20 fotos) para enviar cada arquivo com `curl -F foto=@arquivo.jpg <endereço>`. O Claude Code faz isso sozinho e usa o `/api/uploads/…` devolvido no presente.

**Conectar:**

1. **Adicione o servidor no Claude.**
   - **Claude Code:**
     ```bash
     claude mcp add --transport http --scope user casamento https://casamentonayaraevictor.com.br/api/mcp
     ```
     Depois, no Claude Code, rode `/mcp`, escolha `casamento` e clique em *Authenticate*.
   - **Claude.ai e Claude Desktop:** em *Settings › Connectors › Add custom connector*, use o mesmo endereço.
2. **Faça o login.** O navegador abre o site. Entrem no painel com a conta do dono, se ainda não estiverem logados, e cliquem em **Permitir**.
3. **Pronto:** o Claude recebe o token sozinho. O acesso aparece em *Configurações › Acesso do Claude*, onde pode ser revogado.

Ainda dá para usar um token criado à mão no painel. Ele serve para clientes sem login, com o cabeçalho `Authorization: Bearer nv_…`.

**Como o login funciona:** é OAuth 2.1, como o MCP pede, em [apps/api/src/routes/oauth.ts](apps/api/src/routes/oauth.ts).

| Passo | Endereço |
| --- | --- |
| O Claude descobre onde fazer login | `/.well-known/oauth-protected-resource` e `/.well-known/oauth-authorization-server` (o Nginx repassa para a API) |
| O Claude se registra sozinho | `POST /api/oauth/registrar` (só endereços de volta `https://` ou `http://localhost`) |
| O dono permite | `/api/oauth/autorizar` (só o dono; quem não estiver logado passa pelo login do painel e volta) |
| O Claude troca o código pelo token | `POST /api/oauth/token` (PKCE S256; código de uso único, válido por 5 minutos) |
| O Claude renova o login sozinho | `POST /api/oauth/token` com `grant_type=refresh_token` |

**Renovação automática:** o token do login vale 7 dias e vem com um token de renovação (`nvr_…`). Quando o token vence, ou o site responde 401, o Claude troca a renovação por um token novo sozinho, sem abrir o navegador. Então o login só é pedido de novo se a conexão for revogada no painel.
- **Uma conexão, uma linha:** a renovação troca o token na mesma linha de *Acesso do Claude*. O token anterior deixa de valer.
- **A renovação não muda a cada uso.** Assim, duas janelas do Claude renovando ao mesmo tempo não derrubam uma à outra.
- **Revogar no painel** corta o token e a renovação juntos.
- **Tokens criados à mão no painel** continuam sem validade e sem renovação.
- **Conexões feitas antes da renovação existir** continuam valendo, mas não têm renovação. Se uma delas pedir login, autentique uma última vez em `/mcp` e a renovação passa a valer.

**Segurança:**
- **O que o token não alcança:** a conta, os usuários do painel, o Mercado Pago e os próprios tokens. A lista fica em `ROTAS_FORA_DO_TOKEN`, em [apps/api/src/routes/admin.ts](apps/api/src/routes/admin.ts).
- **O que é guardado:** só o sha256 do token e da renovação, na tabela `tokens_claude`.
- **Como cada ferramenta age:** chama a rota do painel dentro do próprio processo (`app.inject`), com as mesmas validações. O servidor não guarda sessão: cada chamada é independente.
- **Se o token vazar:** **Revogar** no painel corta o acesso na hora.

---

<a id="api"></a>

## 🔌 Referência da API

| Rota | Acesso | Uso |
| --- | --- | --- |
| `GET /api/public/convites/:codigo` · `PUT …/resposta` · `PUT …/carta-vista` | público | RSVP pelo código do convite; a carta só se abre sozinha na primeira vez de cada convite |
| `GET /api/public/checkin/:codigo` | público | validação na portaria |
| `GET/POST /api/public/recados` | público | mural (POST limitado a 5/hora por IP) |
| `GET /api/public/presentes` · `GET /api/public/pagamento` · `POST /api/public/pagamentos` | público | lista, chave pública do formulário e pagamento dos presentes |
| `GET /api/public/galeria` | público | fotos do álbum |
| `GET/POST /api/public/chat` | público | assistente do site (30 perguntas/hora por IP, 1.000/dia no total) |
| `POST /api/mercadopago/webhook` | Mercado Pago | confirmação de pagamentos |
| `POST /api/auth/login` · `logout` · `GET me` | — | sessão do painel |
| `/api/auth/convite/:token` · `recuperar-senha` · `redefinir/:token` | — | convites e recuperação de senha |
| `/api/admin/*` | noivos | painel (alguns só para o master) |
| `POST /api/mcp` · `/api/admin/*` com `Authorization: Bearer nv_…` · `/api/oauth/*` · `/.well-known/oauth-*` | Claude (login OAuth ou token do painel) | servidor MCP e o painel por trás dele, sem conta, usuários, Mercado Pago e tokens ([Claude](#claude)) |

🤖 **Assistente:** o que ele sabe está em [assistentePrompt.ts](apps/api/src/assistentePrompt.ts). A recepção só entra no texto enviado ao Claude quando o convite aberto a inclui, e cada resposta é conferida antes de sair (nada da recepção para os outros convites, nada da administração do site para ninguém). `npm test -w @nv/api` confere essas regras: rode ao mudar os textos.

Para gastar poucos tokens: as perguntas sugeridas e as mais comuns têm resposta pronta, sem chamar o Claude ([assistentePronto.ts](apps/api/src/assistentePronto.ts)); a lista de presentes só vai quando a conversa é sobre presentes; os links de mapa são postos pelo site, não pelo modelo; e só as últimas mensagens vão a cada pergunta.

O assistente também confirma presença, deixa recado no mural e põe presentes no carrinho (este só com os botões de presentear ligados). Ele **nunca grava nada sozinho**: a ferramenta ([assistenteAcoes.ts](apps/api/src/assistenteAcoes.ts)) só devolve um cartão, e o envio acontece quando a pessoa toca no botão, pelas mesmas rotas dos formulários do site.

🔒 **Segurança:** senhas com scrypt; sessão em cookie `HttpOnly` + `SameSite=Lax` (o banco guarda só o hash do token, validade de 30 dias); escritas de outras origens recusadas (`ALLOWED_ORIGINS`); login limitado a 5 tentativas a cada 15 min. Em produção, HTTPS com `COOKIE_SECURE=true`.

---

<a id="checklist"></a>

## 💍 Antes do grande dia

- [ ] Conta do Mercado Pago conectada no painel (não "Conta de teste") e um pagamento real pequeno de teste
- [ ] Reputação do e-mail em https://www.mail-tester.com
- [ ] Fotos e legendas do álbum no painel
- [ ] Marcar no painel os convites que vão à recepção (só eles veem o endereço)
- [ ] Convites com QR Code impressos (aba Convidados → **Imprimir convites e envelopes**)
- [ ] Testar a portaria (`/#scanner`) num celular, no local
- [ ] Backup do banco e das fotos

<div align="center">

---

Feito com 🤍 para Nayara & Victor

</div>
