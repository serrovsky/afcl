# AFCL — site

Site da **Associação das Filarmónicas do Concelho de Leiria** (afcleiria.pt), em português e inglês.

Feito com [Astro](https://astro.build) como site estático: não precisa de servidor nem de base de dados.

## Desenvolvimento

Requer **Node 22.23.4 ou superior** (há um `.nvmrc`: com o nvm basta `nvm use`).

```sh
npm install       # só da primeira vez
npm run dev       # abre http://localhost:4321 e recarrega a cada alteração
```

Outros comandos:

```sh
npm run build     # gera o site final em dist/
npm run preview   # serve dist/ localmente, tal como ficará publicado
```

A versão em inglês está em http://localhost:4321/en/.

O `npm run dev` deixa o servidor a correr em segundo plano. Para o gerir:

```sh
npx astro dev status   # está a correr?
npx astro dev logs     # ver os registos
npx astro dev stop     # parar
```

## Onde está o conteúdo

Todo o conteúdo editável vive em `conteudo/`, num ficheiro JSON por entrada. O código lê estes ficheiros na compilação e valida-os com os esquemas de `src/content.config.ts`. Um ficheiro com um erro faz a compilação falhar e diz qual é o problema.

| Pasta / ficheiro | O que contém |
| --- | --- |
| `conteudo/eventos/` | Agenda e arquivo, um ficheiro por evento. Com `inicio` (data e hora de Lisboa) quando estão confirmadas; com `data` quando só se sabe o dia; ou só com `mes` (`AAAA-MM`), e o evento aparece como «data a confirmar». Os eventos passados passam sozinhos para o arquivo |
| `conteudo/filarmonicas/` | As 11 filarmónicas: história, marcos, direção, escola, contactos, posição no mapa, logótipo e notas internas «a confirmar» |
| `conteudo/valencias/` | Projetos da AFCL. `publicado: false` esconde uma valência do site |
| `conteudo/associacao.json` | Dados institucionais, órgãos sociais, números da página inicial, apoios e redes sociais |
| `conteudo/logos/` | Logótipos das filarmónicas; `conteudo/logos/valencias/` os das valências |
| `conteudo/cartazes/` | Cartazes dos eventos (também usados como imagem de partilha) |

Os textos fixos da interface (menus, botões, etiquetas) estão em `src/i18n/ui.ts`, em PT e EN. Quando um conteúdo não tem versão inglesa, a página em inglês mostra o texto português com um aviso.

## Gestão de conteúdos (Sveltia CMS)

O site inclui o [Sveltia CMS](https://github.com/sveltia/sveltia-cms) em `/admin/`, com formulários em português para a agenda, as filarmónicas, as valências e os dados da associação. Cada gravação faz um commit em `conteudo/` no GitHub; a configuração está em `public/admin/config.yml`.

**Localmente** (Chrome ou Edge):

1. `npm run dev`
2. Abrir http://localhost:4321/admin/index.html
3. Escolher **Work with Local Repository** e selecionar a pasta do projeto

As alterações ficam nos ficheiros locais e aparecem logo no site em http://localhost:4321; o commit faz-se depois, com o git.

**No site publicado** (afcleiria.pt/admin/), cada pessoa entra com a sua conta GitHub, que precisa de acesso de escrita ao repositório:

- **Sign In Using Access Token** — funciona já: criar um *fine-grained personal access token* no GitHub com acesso a este repositório e permissão *Contents: Read and write*.
- **Sign In with GitHub** — precisa de um pequeno serviço de autenticação ([Sveltia CMS Authenticator](https://github.com/sveltia/sveltia-cms-auth), gratuito no Cloudflare Workers) e de `base_url` no `config.yml`. Fica para quando o site estiver publicado.

## Estrutura

- `src/views/` — uma vista por tipo de página, partilhada entre PT e EN
- `src/pages/` — rotas: PT na raiz, EN em `/en/`
- `src/components/` — cabeçalho, rodapé, mapa do concelho, cartões de evento, logótipos
- `src/lib/` — leitura e ordenação do conteúdo, datas e geração de iCalendar
- `src/styles/global.css` — tokens da direção visual «Pauta»

## Funcionalidades

- Agenda com filtros por tipo e por filarmónica, e subscrição em `/agenda.ics`
- Página de evento com «Adicionar ao calendário», partilha no WhatsApp e Facebook, e dados estruturados `MusicEvent` para o Google
- Mapa do concelho com o contorno real (© colaboradores do OpenStreetMap)
- Sitemap em `/sitemap-index.xml`, `hreflang` PT/EN e etiquetas Open Graph
- Sem cookies; tipos de letra servidos pelo próprio site

## Publicação

O site está no Cloudflare, como Worker com ficheiros estáticos (configuração em `wrangler.jsonc`).

- **Site:** https://afcleiria.pt (domínio ligado em *Workers & Pages → afcl → Settings → Domains & Routes*).
- **Publicação automática:** o workflow `.github/workflows/publicar.yml` publica a cada push para o `main` e todos os dias às 00:05 UTC (para a agenda passar os eventos realizados para o arquivo). Precisa do segredo `CLOUDFLARE_API_TOKEN` e da variável `CLOUDFLARE_ACCOUNT_ID` no repositório.
- **Publicar à mão:** `npm run deploy`. Precisa de sessão no Cloudflare: `npx wrangler login`. (`npm run deploy:preview` compila com `noindex`, só para pré-visualizações.)

Variáveis de compilação:

- `PUBLIC_NOINDEX=true` — marca as páginas como `noindex` (pré-visualização)
- `PUBLIC_CF_BEACON_TOKEN` — ativa o Cloudflare Web Analytics (sem cookies)

A compilação gera `pagina.html` em vez de `pagina/index.html` (`build.format: 'file'`), para o Cloudflare servir `/agenda` diretamente, sem redirecionar.

## Passaporte Filarmónico

Programa de incentivo: em cada concerto há um QR; quem o lê fica com o carimbo da filarmónica no seu passaporte digital.

- **Páginas:** `/passaporte` (explicação, entrar, o meu passaporte) e `/passaporte/carimbo` (destino do QR), em PT e EN — `src/views/Passaporte.astro` e `src/scripts/passaporte.ts`.
- **Regras:** `src/lib/passaporte.ts` (edição, piloto, abertura, que eventos contam, janela do QR). A compilação gera `/passaporte/concertos.json`, que o Worker lê. Um evento que não seja concerto marca-se com `"passaporte": false` (campo no CMS).
- **Worker:** `worker/passaporte/` — API (`/api/passaporte/*`), emails (Resend), administração (`/passaporte/admin`, atrás do Cloudflare Access) e tarefa de hora a hora (códigos adiados, contas paradas há 2 anos, limpeza).
- **Dados:** base de dados D1 (`migrations/`). Os emails ficam só no D1, nunca no repositório (que é público).
- **Testes:** `npm test`.
- **Mudar o slug de um concerto invalida os cartazes já impressos** (o código do QR depende do slug).

### Pôr a funcionar (uma vez)

1. Criar a base de dados: `npx wrangler@4 d1 create afcl-passaporte` e juntar ao `wrangler.jsonc`:
   `"d1_databases": [{ "binding": "PASSAPORTE_DB", "database_name": "afcl-passaporte", "database_id": "<id>", "migrations_dir": "migrations" }]`
2. Aplicar as migrações: `npx wrangler@4 d1 migrations apply afcl-passaporte --remote`.
3. Segredos: `npx wrangler@4 secret put PASSAPORTE_SEGREDO` (texto aleatório longo — **não mudar depois**, invalida os QR), `RESEND_API_KEY`, `ACCESS_TEAM` (ex.: `afcl.cloudflareaccess.com`) e `ACCESS_AUD`.
4. Resend: verificar o domínio `afcleiria.pt` (registos SPF/DKIM no DNS do Cloudflare) para enviar de `passaporte@afcleiria.pt`.
5. Cloudflare Access: aplicação para `afcleiria.pt/passaporte/admin*`, com login por código enviado por email, e copiar o AUD.
6. Administradores (AFCL: `filarmonica` = NULL; filarmónica: o seu slug):
   `npx wrangler@4 d1 execute afcl-passaporte --remote --command "INSERT INTO administradores (email, filarmonica) VALUES ('…', NULL)"`

### Testar localmente

```
npm run passaporte:dev
```

Compila o site, prepara uma base D1 local (em `.wrangler/`, nunca a da Cloudflare), regista um administrador de teste, mostra os links dos QR e arranca o Worker em http://localhost:8787 (configuração em `wrangler.dev.jsonc`).

- Na primeira vez cria `.dev.vars` (fora do git) com `AMBIENTE=dev`, um segredo de teste, `DEV_ADMIN_EMAIL` (dispensa o Access na administração) e `AGORA_TESTE`, que simula a hora para o QR estar dentro da janela do concerto. Apague essa linha para usar a hora real.
- Não se enviam emails: os códigos de acesso aparecem no terminal. Qualquer email serve como utilizador de teste.
- Junta concertos fictícios de filarmónicas («[Teste]», em `src/lib/passaporte.ts`), para testar as páginas das 11 filarmónicas. Só entram nesta compilação local (variável `PASSAPORTE_TESTE=true`): a publicação compila sempre sem eles. O terminal indica quais dá para carimbar com a hora simulada.
- `npm run passaporte:demo` simula edições anteriores já preenchidas, para ver «Os meus passaportes»: compila como se tivesse havido passaporte desde 2025 (variável `PASSAPORTE_PRIMEIRA=2025`) e cria a conta `demo@teste.local` com tudo carimbado. Em 2025 há um concerto «[Teste]» por filarmónica (um passaporte completo, com coroa); em 2026, os concertos reais. Mais três carimbos de 2027. Entre com esse email; o código aparece no terminal.
- Se a porta 8787 estiver ocupada: `PORTA=8788 npm run passaporte:dev`.
- Para recomeçar do zero, apague `.wrangler/`.
- No telemóvel é preciso HTTPS (o cookie da sessão é `Secure`): use um túnel, por exemplo `cloudflared tunnel --url http://localhost:8787`, e arranque com o endereço do túnel: `ORIGEM=https://….trycloudflare.com npm run passaporte:dev`.

## Próximos passos

- Publicar no Cloudflare Pages e configurar o início de sessão GitHub no CMS.
- Recolher o conteúdo em falta com o modelo de recolha enviado às filarmónicas (ver `confirmar` em cada entrada).
- Fotografias, logótipos em alta resolução e contactos da AFCL.
