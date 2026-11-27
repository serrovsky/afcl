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

Todo o conteúdo editável vive em `conteudo/`. O código lê estes ficheiros na compilação e valida-os com os esquemas definidos em `src/content.config.ts`.

| Ficheiro | O que contém |
| --- | --- |
| `conteudo/filarmonicas.json` | As 11 filarmónicas: história, marcos, direção, escola, contactos, posição no mapa, logótipo e o que falta confirmar |
| `conteudo/eventos.json` | Agenda. Usar `inicio` (ISO 8601, hora de Lisboa) quando a data está confirmada; caso contrário só `mes` (`AAAA-MM`) e o evento aparece como «data a confirmar» |
| `conteudo/valencias.json` | Projetos da AFCL. `publicado: false` esconde uma valência até haver conteúdo confirmado |
| `conteudo/associacao.json` | Dados institucionais, números da página inicial, apoios e redes sociais |
| `conteudo/logos/` | Logótipos das filarmónicas, recortados e centrados |

Os textos fixos da interface (menus, botões, etiquetas) estão em `src/i18n/ui.ts`, em PT e EN. Quando um conteúdo não tem versão inglesa, a página em inglês mostra o texto português com um aviso.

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

Pensado para o Cloudflare Pages:

- comando de compilação: `npm run build`
- pasta de saída: `dist`
- variável opcional `PUBLIC_CF_BEACON_TOKEN` para ativar o Cloudflare Web Analytics (sem cookies)

## Próximos passos

- Ligar um CMS (Sanity) para a equipa da AFCL editar sem mexer em ficheiros. Os ficheiros de `conteudo/` já seguem a estrutura dos futuros tipos de documento.
- Recolher o conteúdo em falta com o modelo de recolha enviado às filarmónicas (ver `confirmar` em cada entrada).
- Fotografias, logótipos em alta resolução e contactos da AFCL.
