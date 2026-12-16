# Irmandade Club Hypegaming

Aplicacao web em Nuxt para a plataforma Irmandade Club, com experiencia de dashboard, autenticacao, area de jogos, mentoria, gestao de banca e fluxo de deposito integrado a API Cactus.

## Tecnologias

- Nuxt 4
- Vue 3
- TypeScript
- Nuxt Icon
- Font Awesome
- Maska

## Requisitos

- Node.js 20 ou superior
- npm

## Instalacao

```bash
npm install
```

## Desenvolvimento

```bash
npm run dev
```

Por padrao, o Nuxt inicia o ambiente local em `http://localhost:3000`.

## Build de producao

```bash
npm run build
```

O script de build atualiza o arquivo de versao antes de gerar a aplicacao.

## Preview local do build

```bash
npm run preview
```

## Start em producao

```bash
npm run start
```

O comando `start` executa a aplicacao na porta `3098`.

## Estrutura principal

```text
app/
  components/      Componentes reutilizaveis
  composables/     Regras de autenticacao, deposito e jogos
  middleware/      Protecao de rotas
  pages/           Paginas da aplicacao
public/            Imagens, manifest, service worker e assets publicos
assets/            Estilos globais
```

## API

A documentacao de integracao com a API Cactus esta em `api.md`.

## Integração com a Velvet (2026-12-16)

O servidor chama `https://api.velvetspin.live` diretamente, sem chave de API.
Usa `https://velvetspin.fun` em Origin e a mesma origem com barra final em Referer.
Para alterar esses padrões, configure respectivamente `NUXT_VELVETSPIN_API_BASE`
e `NUXT_VELVETSPIN_SITE_ORIGIN` no servidor. As variáveis antigas
`NUXT_VELVET_API_KEY` e `NUXT_PUBLIC_ROUTES_API_BASE` (ponte em `127.0.0.1:50493`)
ficaram sem uso.

O login usa e-mail e senha da conta Velvet (`POST /api/session/login`). A sessão
fica em cookie assinado HttpOnly (`mrc_session`), que guarda os tokens para
autenticação Bearer e renovação em `/auth/refresh`; o navegador não recebe token.
O cookie é assinado com `SESSION_SECRET` se existir; senão com uma chave derivada
de `ADMIN_SESSION_SECRET`/`ADMIN_PASSWORD` (trocar esse segredo encerra as
sessões dos jogadores). `GET /api/session` informa se há sessão e
`DELETE /api/session` sai. Logins da versão anterior pedem novo login.
Perfil e saldo vêm de `/user/profile` e `/bonus/balance`; o app recebe centavos.

O PIX é criado em `POST /balance/deposit` em reais. A consulta
`GET /balance/deposit/<tx_id>` (rota nossa `GET /api/routes/deposit/<id>/status`)
considera Approved pago, Expired, Refused e Removed falhas e os demais estados
pendentes. Para abrir o jogo, o servidor envia provedor e slug a
`POST /game/init` e devolve a URL do iframe.

No front, `useAuth` lê a sessão em `GET /api/session` (o middleware global
pergunta antes da primeira navegação) e apaga as chaves antigas
`melyn_velvet_auth`/`irmandade_auth` do `localStorage`. O modal de PIX consulta o
status a cada 5 s por até 10 minutos e confirma sozinho (ou avisa que expirou).
O iframe do jogo usa `referrerpolicy="strict-origin-when-cross-origin"`, que é o
que libera a transmissão ao vivo.

A versão no ar de 23/10/2026 (branch `producao-no-ar-2026-10-23`) foi incorporada à main neste card.

## Deploy com PM2

O projeto inclui `ecosystem.config.cjs` para executar o build gerado com PM2:

```bash
npm run build
pm2 start ecosystem.config.cjs
```
