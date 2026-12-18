// Interface do Passaporte Filarmónico no navegador (páginas /passaporte e /passaporte/carimbo).
import type { TextosPassaporte } from '../i18n/passaporte';

interface Carimbo { slug: string; ano: number; filarmonica: string | null; lidoEm: string; origem: 'qr' | 'manual' }
interface Perfil { email: string; nome: string | null; novidades: boolean; carimbos: Carimbo[] }
interface Dados {
  lang: 'pt' | 'en';
  modo: 'passaporte' | 'carimbo';
  edicao: number;
  urls: { passaporte: string; agenda: string; evento: string; outraLingua: string };
  logoAfcl: string;
  logoFilarfest: string;
  filarmonicas: { slug: string; nome: string; completo: string; fundacao: string; localidade: string; logo: string; mono: string; url: string }[];
  concertos: { slug: string; ano: number; filarmonica: string | null; festival: boolean; titulo: string; local: string | null; abre: string; inicio: string | null; data: string | null }[];
  t: TextosPassaporte;
}
interface Resposta { status: number; dados: Record<string, any> }

const $ = <T extends HTMLElement = HTMLElement>(sel: string, raiz: ParentNode = document) => raiz.querySelector<T>(sel)!;
const preencher = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

async function chamar(caminho: string, metodo = 'GET', corpo?: unknown): Promise<Resposta> {
  try {
    const r = await fetch(`/api/passaporte/${caminho}`, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
      credentials: 'same-origin',
    });
    return { status: r.status, dados: await r.json().catch(() => ({})) };
  } catch {
    return { status: 0, dados: {} };
  }
}

export function iniciar() {
  const el = document.getElementById('pp-dados');
  if (!el) return;
  const D: Dados = JSON.parse(el.textContent || '{}');
  const T = D.t;
  const locale = D.lang === 'en' ? 'en-GB' : 'pt-PT';
  const fmtDia = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'Europe/Lisbon' });
  const fmtQuando = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
  const concerto = (slug: string) => D.concertos.find((c) => c.slug === slug);
  const filarmonica = (slug: string | null) => D.filarmonicas.find((f) => f.slug === slug);

  const ecras = {
    carregar: $('[data-pp-carregar]'),
    erroqr: $('[data-pp-erroqr]'),
    entrar: $<HTMLFormElement>('[data-pp-entrar]'),
    codigo: $<HTMLFormElement>('[data-pp-codigo]'),
    sucesso: $('[data-pp-sucesso]'),
    meu: $('[data-pp-meu]'),
  };
  const info = document.querySelector<HTMLElement>('[data-pp-info]');
  const intro = document.querySelector<HTMLElement>('[data-pp-intro]');

  /** Mostra um ecrã e leva o foco ao seu título (leitores de ecrã). */
  function mostrar(nome: Exclude<keyof typeof ecras, 'carregar'>, foco?: HTMLElement | null) {
    ecras.carregar.textContent = '';
    for (const [k, e] of Object.entries(ecras)) if (k !== 'carregar') e.hidden = k !== nome;
    // A explicação e as perguntas frequentes só fazem sentido para quem ainda não entrou.
    if (info) info.hidden = nome === 'meu' || nome === 'sucesso';
    if (intro) intro.hidden = nome === 'meu';
    (foco ?? ecras[nome].querySelector<HTMLElement>('h2'))?.focus?.();
  }

  function erroGeral(r: Resposta): string {
    if (r.status === 0) return T.erroRede;
    if (r.status === 503) return T.indisponivel;
    const e = r.dados.erro;
    return ({ email: T.erroEmail, privacidade: T.erroPrivacidade, muitos: T.erroMuitos, envio: T.erroEnvio, expirado: T.erroExpirado, leitura: T.erroLeitura } as Record<string, string>)[e]
      ?? (e === 'codigo' ? preencher(T.erroCodigo, { n: r.dados.restantes ?? 0 }) : T.erroGeral);
  }

  const filsDe = (p: Perfil, ano = D.edicao) => new Set(p.carimbos.filter((c) => c.ano === ano && c.filarmonica).map((c) => c.filarmonica));

  // ——— Carimbos ———
  const SVG = 'http://www.w3.org/2000/svg';
  /** Cria um elemento com atributos e filhos (texto entra sempre como texto, nunca como HTML). */
  function cria<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...filhos: (Node | string | null | false)[]) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    for (const f of filhos) if (f) e.append(f);
    return e;
  }
  function svg(tag: string, attrs: Record<string, string>) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  }
  const logo = (url: string) => {
    const s = cria('span', { class: 'pp__lg', 'aria-hidden': 'true' });
    s.style.setProperty('--lg', `url("${url}")`);
    return s;
  };
  // Cada filarmónica tem a sua tinta e um ângulo fixo, para o carimbo parecer feito à mão.
  const TINTAS = ['#0b5e6b', '#24407a', '#2f5a3c', '#5a3a78', '#7a4a12', '#1f4f7a'];
  const semente = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const angulo = (s: string, max: number) => (semente(s) % (2 * max + 1)) - max;
  const fmtLongo = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Lisbon' });
  // Como num carimbo: «06 MAR 2027». O mês vai noutro formatador (com o dia, o pt-PT dá o mês em número).
  const fmtCarimboDia = new Intl.DateTimeFormat('en-GB', { day: '2-digit', year: 'numeric', timeZone: 'Europe/Lisbon' });
  const fmtCarimboMes = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'Europe/Lisbon' });
  const fmtCarimbo = (d: Date) => {
    const p = Object.fromEntries(fmtCarimboDia.formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.day} ${fmtCarimboMes.format(d).replace('.', '').toUpperCase()} ${p.year}`;
  };
  let arcos = 0;

  /** Coroa dourada: marca os passaportes completos (as 11 filarmónicas), num canto da capa. */
  function coroa(classe: string, rotulo?: string) {
    const s = svg('svg', { class: classe, viewBox: '0 0 48 38', ...(rotulo ? { role: 'img', 'aria-label': rotulo } : { 'aria-hidden': 'true' }) });
    const ouro = { fill: '#e2bd63', stroke: '#8a6a1f', 'stroke-width': '1.6', 'stroke-linejoin': 'round' };
    s.append(
      svg('path', { d: 'M5 29 L3 10 L15 19 L24 5 L33 19 L45 10 L43 29 Z', ...ouro }),
      svg('rect', { x: '5', y: '29', width: '38', height: '6', rx: '1.5', ...ouro }),
      svg('circle', { cx: '3', cy: '9', r: '2.6', ...ouro }),
      svg('circle', { cx: '24', cy: '4', r: '2.6', ...ouro }),
      svg('circle', { cx: '45', cy: '9', r: '2.6', ...ouro }),
      svg('circle', { cx: '24', cy: '22', r: '2.4', fill: '#8c2f39' }),
    );
    return s;
  }
  const completo = (p: Perfil, ano: number) => filsDe(p, ano).size >= D.filarmonicas.length;

  function carimboFil(f: Dados['filarmonicas'][number], quando: Date, anima = false, semente = f.slug) {
    const d = cria('div', { class: `pp__carimbo${anima ? ' pp__bate' : ''}`, role: 'img', 'aria-label': preencher(T.carimboAria, { nome: f.nome, data: fmtLongo.format(quando) }) });
    d.style.setProperty('--tinta', TINTAS[D.filarmonicas.indexOf(f) % TINTAS.length]);
    d.style.setProperty('--rot', `${angulo(semente, 12)}deg`);
    d.style.setProperty('--dx', `${angulo(`${semente}x`, 10)}px`);
    d.style.setProperty('--dy', `${angulo(`${semente}y`, 8)}px`);
    const s = svg('svg', { viewBox: '0 0 236 236', width: '236', height: '236', 'aria-hidden': 'true' });
    const id = `pp-arco-${++arcos}`;
    s.append(
      svg('circle', { cx: '118', cy: '118', r: '113', fill: 'none', stroke: 'currentColor', 'stroke-width': '4' }),
      svg('circle', { cx: '118', cy: '118', r: '104', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' }),
      svg('circle', { cx: '118', cy: '118', r: '70', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' }),
      svg('path', { id, d: 'M 118 118 m -86 0 a 86 86 0 1 1 172 0 a 86 86 0 1 1 -172 0', fill: 'none' }),
    );
    const texto = svg('text', { 'font-size': '14', 'font-weight': '700', fill: 'currentColor', 'font-family': 'inherit' });
    const tp = svg('textPath', { href: `#${id}`, textLength: '528', lengthAdjust: 'spacing' });
    tp.textContent = `${f.nome} · ${f.fundacao} · ${T.nome} · `.toUpperCase();
    texto.append(tp);
    s.append(texto);
    d.append(s, logo(f.mono), cria('span', { class: 'pp__data' }, fmtCarimbo(quando)));
    return d;
  }

  function carimboEspecial(c: Dados['concertos'][number] | undefined, slug: string, quando: Date | null, anima = false) {
    // O logótipo do FilarFest tem fundo branco: vai como imagem (multiplicada no papel), não como máscara.
    const marca = () => (c?.festival ? cria('img', { class: 'pp__lgimg', src: D.logoFilarfest, alt: '' }) : logo(D.logoAfcl));
    const titulo = c?.titulo ?? slug;
    if (!quando) {
      const onde = [c ? fmtLongo.format(new Date(c.inicio ? new Date(c.abre).getTime() + 3600_000 : c.abre)) : '', c?.local].filter(Boolean).join(' · ');
      return cria('li', { class: 'falta' }, marca(), cria('div', {}, cria('b', {}, titulo), cria('span', {}, onde), cria('span', {}, T.aCarimbar)));
    }
    const li = cria('li', { class: `tem${anima ? ' pp__bate' : ''}`, role: 'img', 'aria-label': preencher(T.carimboAria, { nome: titulo, data: fmtLongo.format(quando) }) });
    li.style.setProperty('--rot', `${angulo(slug, 5)}deg`);
    li.append(marca(), cria('div', {}, cria('b', {}, titulo), c?.local ? cria('span', {}, c.local) : null, cria('span', { class: 'pp__dataesp' }, fmtCarimbo(quando))));
    return li;
  }

  // ——— Ecrã de sucesso (depois de carimbar) ———
  function mostrarSucesso(estado: string, slug: string, p: Perfil) {
    const c = concerto(slug);
    const f = filarmonica(c?.filarmonica ?? null);
    const meu = p.carimbos.find((x) => x.slug === slug);
    const quando = new Date(meu?.lidoEm ?? Date.now());
    const selo = $('[data-pp-selo]');
    selo.replaceChildren(f ? carimboFil(f, quando, true) : cria('ul', { class: 'pp__especiais' }, carimboEspecial(c, slug, quando, true)));
    $<HTMLAnchorElement>('[data-pp-ver]').href = `${D.urls.passaporte}#${f ? f.slug : 'especiais'}`;
    $('[data-pp-sucesso-t]').textContent = estado === 'repetido' ? T.repetido : T.carimbado;
    $('[data-pp-sucesso-c]').textContent = c?.titulo ?? '';
    const tem = filsDe(p);
    $('[data-pp-sucesso-p]').textContent = (f ? '' : `${T.especial} · `) + preencher(T.progresso, { n: tem.size });
    const lista = $('[data-pp-proximos]');
    lista.replaceChildren();
    const agora = new Date().toISOString();
    const proximos = D.concertos.filter((x) => x.filarmonica && !tem.has(x.filarmonica) && x.abre > agora).slice(0, 4);
    if (tem.size >= D.filarmonicas.length || proximos.length === 0) {
      lista.append(cria('li', { class: 'pp__m' }, tem.size >= D.filarmonicas.length ? T.semFaltas : T.semProximos));
    }
    for (const x of proximos) {
      const quandoX = fmtQuando.format(new Date(x.inicio ? new Date(x.abre).getTime() + 3600_000 : x.abre));
      lista.append(cria('li', {}, cria('a', { href: D.urls.evento + x.slug },
        cria('b', {}, `${filarmonica(x.filarmonica)?.nome} — ${x.titulo}`),
        cria('small', {}, [quandoX, x.local].filter(Boolean).join(' · ')))));
    }
    mostrar('sucesso', $('[data-pp-sucesso-t]'));
  }

  // ——— O meu passaporte: um caderno com capa, identificação, uma página por filarmónica e,
  // no fim, os carimbos especiais. No telemóvel vê-se uma página; no computador, duas. ———
  const TOTAL = D.filarmonicas.length + 2; // identificação + filarmónicas + especiais (a capa não conta)
  const duas = window.matchMedia('(min-width: 960px)');
  let paginas: { el: HTMLElement; nome: string; id: string }[] = [];
  let atual = 1;

  let perfil: Perfil | null = null;
  let anoAberto = D.edicao;
  const cabecalho = (n: number) => cria('p', { class: 'pp__cab', 'aria-hidden': 'true' }, cria('span', {}, `${T.nome} · ${anoAberto}`), cria('span', {}, String(n).padStart(2, '0')));
  const comoMrz = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]+/g, '<');

  /** Monta o caderno de um ano. Os anos anteriores abrem só para consulta (sem «por carimbar»). */
  function construirLivro(p: Perfil, ano: number) {
    anoAberto = ano;
    const emCurso = ano === D.edicao;
    const meus = p.carimbos.filter((c) => c.ano === ano);
    const tem = filsDe(p, ano);
    const esp = meus.filter((c) => !c.filarmonica);
    const agora = new Date().toISOString();
    const lista: typeof paginas = [];

    // Capa
    const abrir = cria('button', { type: 'button', class: 'pp__abrir' }, T.abrir);
    abrir.addEventListener('click', () => ir(1, true));
    const cheio = completo(p, ano);
    const capa = cria('section', { class: 'pp__pag pp__capa', 'aria-label': T.capa },
      cheio ? coroa('pp__coroa', T.completo) : null,
      cria('p', {}, T.capaLinha1), cria('p', {}, T.capaLinha2), logo(D.logoAfcl),
      cria('strong', {}, T.nome), cria('span', { class: 'pp__ano' }, String(ano)), abrir);
    lista.push({ el: capa, nome: T.capa, id: 'capa' });

    // Identificação, com índice
    const indice = cria('ol', { class: 'pp__indice' });
    D.filarmonicas.forEach((f, i) => {
      const b = cria('button', { type: 'button' }, cria('span', {}, f.nome));
      if (tem.has(f.slug)) {
        const v = svg('svg', { width: '16', height: '16', viewBox: '0 0 16 16', role: 'img', 'aria-label': T.carimbado.replace('!', '') });
        v.append(svg('path', { d: 'M3 8.5l3 3 7-7', fill: 'none', stroke: '#0b7383', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
        b.append(v);
      }
      b.append(cria('span', { class: 'pp__n' }, String(i + 2).padStart(2, '0')));
      b.addEventListener('click', () => ir(i + 2, true));
      indice.append(cria('li', {}, b));
    });
    const barra = cria('div', { class: 'pp__barra', 'aria-hidden': 'true' }, ...D.filarmonicas.map((f) => cria('i', tem.has(f.slug) ? { class: 'tem' } : {})));
    const id = cria('section', { class: 'pp__pag pp__papel', 'aria-label': T.identificacao },
      cabecalho(1), cria('h3', { tabindex: '-1' }, T.identificacao),
      cria('dl', { class: 'pp__dl' },
        cria('div', {}, cria('dt', {}, T.titular), cria('dd', {}, p.nome || p.email)),
        cria('div', {}, cria('dt', {}, T.edicaoRot), cria('dd', {}, String(ano))),
        cria('div', {}, cria('dt', {}, T.carimbosRot), cria('dd', {}, esp.length ? `${meus.length} (${esp.length} ${esp.length === 1 ? T.especialMin : T.especiaisMin})` : String(meus.length))),
        cria('div', {}, cria('dt', {}, T.validoAte), cria('dd', {}, new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Lisbon' }).format(new Date(`${ano}-12-31T12:00:00Z`))))),
      cria('div', { class: 'pp__total' }, cria('b', {}, cheio ? coroa('pp__coroa-mini') : null, cheio ? T.completo : preencher(T.progresso, { n: tem.size }))),
      barra,
      cria('p', { class: 'pp__indice-t' }, T.indice), cria('div', { class: 'pp__rolar' }, indice),
      cria('p', { class: 'pp__mrz', 'aria-hidden': 'true' }, `P<AFCL<${comoMrz(p.nome || '')}`.padEnd(30, '<') + `${ano}<<<<<<<<`));
    lista.push({ el: id, nome: T.identificacao, id: 'identificacao' });

    // Uma página por filarmónica
    D.filarmonicas.forEach((f, i) => {
      const dela = meus.filter((c) => c.filarmonica === f.slug).sort((a, b) => a.lidoEm.localeCompare(b.lidoEm));
      const pag = cria('section', { class: 'pp__pag pp__papel', 'aria-label': f.nome, id: `pp-${f.slug}` },
        cabecalho(i + 2), cria('h3', { tabindex: '-1' }, f.nome), cria('p', { class: 'pp__sub' }, f.completo),
        cria('p', { class: 'pp__sub' }, preencher(T.fundada, { ano: f.fundacao, local: f.localidade })));
      const zona = cria('div', { class: 'pp__zona' });
      pag.append(zona);
      if (dela.length) {
        // Como no papel: cada concerto deixa o seu carimbo (mais pequenos quando são vários).
        if (dela.length > 1) zona.classList.add(dela.length > 4 ? 'pp__zona--muitos' : 'pp__zona--varios');
        for (const c of dela) zona.append(carimboFil(f, new Date(c.lidoEm), false, c.slug));
        // A lista de concertos rola dentro da página: o caderno tem sempre o mesmo tamanho.
        const notas = cria('div', { class: 'pp__notas pp__rolar' });
        pag.append(notas);
        for (const c of dela) {
          notas.append(cria('p', { class: 'pp__nota' },
            cria('b', {}, preencher(T.carimbadoA, { data: fmtLongo.format(new Date(c.lidoEm)) })), cria('br'),
            concerto(c.slug)?.titulo ?? c.slug, c.origem === 'manual' ? cria('small', {}, ` (${T.manual})`) : null));
        }
      } else {
        zona.append(cria('div', { class: 'pp__vazio' }, cria('div', {}, logo(f.mono), cria('p', {}, preencher(T.reservado, { nome: f.nome })))));
        if (!emCurso) {
          pag.append(cria('p', { class: 'pp__nota' }, preencher(T.naoCarimbado, { ano })));
          lista.push({ el: pag, nome: f.nome, id: f.slug });
          return;
        }
        pag.append(cria('p', { class: 'pp__nota' }, preencher(T.porCarimbar, { nome: f.nome })));
        const prox = D.concertos.find((x) => x.filarmonica === f.slug && x.abre > agora);
        if (prox) {
          const quando = fmtQuando.format(new Date(prox.inicio ? new Date(prox.abre).getTime() + 3600_000 : prox.abre));
          pag.append(cria('p', { class: 'pp__nota' }, cria('b', {}, `${T.proximoConcerto}: `), prox.titulo, cria('br'), cria('small', {}, [quando, prox.local].filter(Boolean).join(' · '))));
          pag.append(cria('div', {}, cria('a', { class: 'btn btn--primary', href: D.urls.evento + prox.slug }, T.verConcerto)));
        } else {
          pag.append(cria('div', {}, cria('a', { class: 'btn btn--ghost', href: f.url }, preencher(T.verFilarmonica, { nome: f.nome }))));
        }
      }
      lista.push({ el: pag, nome: f.nome, id: f.slug });
    });

    // Última página: carimbos especiais
    const ul = cria('ul', { class: 'pp__especiais pp__rolar' });
    for (const c of esp) ul.append(carimboEspecial(concerto(c.slug), c.slug, new Date(c.lidoEm)));
    if (emCurso) {
      const especiaisDaEdicao = D.concertos.filter((c) => !c.filarmonica && c.ano === ano);
      for (const c of especiaisDaEdicao) if (!esp.some((x) => x.slug === c.slug)) ul.append(carimboEspecial(c, c.slug, null));
      ul.append(cria('li', { class: 'livre' }, T.espacoEspeciais));
    }
    const ultima = cria('section', { class: 'pp__pag pp__papel', 'aria-label': T.especiais, id: 'pp-especiais' },
      cabecalho(TOTAL), cria('h3', { tabindex: '-1' }, T.especiais), cria('p', { class: 'pp__sub' }, esp.length ? T.especiaisLead : T.semEspeciais), ul);
    lista.push({ el: ultima, nome: T.especiais, id: 'especiais' });

    paginas = lista;
    $('[data-pp-folhas]').replaceChildren(...lista.map((x) => x.el));
    construirEstante(p);
  }

  /** «Os meus passaportes»: uma capa por ano com carimbos, mais o ano em curso. */
  function construirEstante(p: Perfil) {
    const anos = [...new Set([...p.carimbos.map((c) => c.ano), D.edicao])].sort((a, b) => a - b);
    const prateleira = $('[data-pp-prateleira]');
    prateleira.hidden = anos.length < 2;
    $('[data-pp-estante]').replaceChildren(...anos.map((ano) => {
      const n = filsDe(p, ano).size;
      const cheio = n >= D.filarmonicas.length;
      const b = cria('button', { type: 'button', 'aria-pressed': String(ano === anoAberto), 'aria-label': preencher(T.estanteAno, { ano, n }) + (cheio ? ` · ${T.completo}` : '') },
        cheio ? coroa('pp__coroa-capa') : null,
        cria('b', {}, String(ano)), cria('small', {}, `${n}/${D.filarmonicas.length}`), ano === D.edicao ? cria('span', {}, T.emCurso) : null);
      b.addEventListener('click', () => { location.hash = ano === D.edicao ? 'identificacao' : String(ano); });
      return b;
    }));
  }

  /** No computador, as páginas vão aos pares: capa+identificação, 2+3, … */
  const parDe = (n: number) => { const e = n - (n % 2); return [e, e + 1].filter((x) => x < paginas.length); };

  function ir(n: number, foco = false) {
    atual = Math.max(0, Math.min(paginas.length - 1, n));
    const visiveis = duas.matches ? parDe(atual) : [atual];
    paginas.forEach((x, i) => {
      x.el.hidden = !visiveis.includes(i);
      x.el.classList.toggle('esq', duas.matches && i === visiveis[0] && visiveis.length > 1);
      x.el.classList.toggle('dir', duas.matches && i === visiveis[1]);
    });
    $<HTMLButtonElement>('[data-pp-ant]').disabled = visiveis[0] === 0;
    $<HTMLButtonElement>('[data-pp-seg]').disabled = visiveis[visiveis.length - 1] >= paginas.length - 1;
    const nomes = visiveis.map((i) => paginas[i].nome).join(' · ');
    const nums = visiveis.filter((i) => i > 0);
    const onde = nums.length === 2 ? preencher(T.paginasDe, { a: nums[0], b: nums[1], total: TOTAL })
      : nums.length === 1 ? preencher(T.paginaDe, { n: nums[0], total: TOTAL }) : '';
    $('[data-pp-onde]').replaceChildren(cria('b', {}, nomes), onde);
    if (foco) paginas[visiveis.includes(atual) ? atual : visiveis[0]].el.querySelector<HTMLElement>('h3, button')?.focus({ preventScroll: true });
  }
  const avancar = (d: number) => ir(duas.matches ? parDe(atual)[0] + d * 2 : atual + d);

  function ligarNavegacao() {
    $('[data-pp-ant]').addEventListener('click', () => avancar(-1));
    $('[data-pp-seg]').addEventListener('click', () => avancar(1));
    const livro = $('[data-pp-livro]');
    livro.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      if (e.key === 'ArrowLeft') { avancar(-1); e.preventDefault(); }
      if (e.key === 'ArrowRight') { avancar(1); e.preventDefault(); }
    });
    // Deslizar o dedo para folhear (telemóvel).
    let x0: number | null = null;
    const folhas = $('[data-pp-folhas]');
    folhas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') x0 = e.clientX; });
    folhas.addEventListener('pointerup', (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) avancar(dx < 0 ? 1 : -1);
    });
    folhas.addEventListener('pointercancel', () => { x0 = null; });
    duas.addEventListener('change', () => ir(atual));
    window.addEventListener('hashchange', () => abrirNoHash(true));
  }

  /** Endereços: #maceira (ano em curso), #2026 (identificação de 2026), #2026-maceira. */
  function abrirNoHash(foco: boolean) {
    const m = decodeURIComponent(location.hash.slice(1)).match(/^(?:(\d{4})(?:-|$))?(.*)$/)!;
    const anos = new Set([...(perfil?.carimbos.map((c) => c.ano) ?? []), D.edicao]);
    const ano = m[1] && anos.has(Number(m[1])) ? Number(m[1]) : D.edicao;
    if (!m[1] && !m[2]) return false;
    if (perfil && ano !== anoAberto) construirLivro(perfil, ano);
    const i = m[2] ? paginas.findIndex((x) => x.id === m[2]) : 1;
    if (i < 0) return false;
    ir(i, foco);
    const pag = paginas[i].el;
    pag.querySelector('.pp__carimbo, .pp__especiais li.tem')?.classList.add('pp__bate');
    $('[data-pp-livro]').scrollIntoView({ block: 'start', behavior: 'smooth' });
    return true;
  }

  let navegacaoLigada = false;
  function mostrarMeu(p: Perfil) {
    $('[data-pp-ola]').textContent = p.nome ? preencher(T.ola, { nome: p.nome }) : T.olaSemNome;
    const tem = filsDe(p);
    $('[data-pp-progresso]').textContent = `${preencher(T.edicao, { ano: D.edicao })} · ${preencher(T.progresso, { n: tem.size })}`;
    perfil = p;
    construirLivro(p, D.edicao);
    if (!navegacaoLigada) { ligarNavegacao(); navegacaoLigada = true; }

    const form = $<HTMLFormElement>('[data-pp-perfil]');
    $('[data-pp-email]').textContent = p.email;
    (form.elements.namedItem('nome') as HTMLInputElement).value = p.nome ?? '';
    (form.elements.namedItem('novidades') as HTMLInputElement).checked = p.novidades;
    mostrar('meu', $('[data-pp-ola]'));
    if (!abrirNoHash(false)) ir(1);
  }

  // ——— Entrar ———
  let leitura: string | null = null;
  let pedido: string | null = null;

  function mostrarEntrar(paraCarimbar: boolean, aviso?: string) {
    $('[data-pp-entrar-t]').textContent = paraCarimbar ? T.entrarParaCarimbar : T.entrarTitulo;
    $('[data-pp-entrar-m]').textContent = aviso ?? (paraCarimbar ? T.entrarParaCarimbarLead : T.entrarLead);
    $('[data-pp-erro]', ecras.entrar).textContent = '';
    mostrar('entrar');
  }

  ecras.entrar.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ecras.entrar;
    const erro = $('[data-pp-erro]', f);
    const botao = $<HTMLButtonElement>('button[type=submit]', f);
    const email = (f.elements.namedItem('email') as HTMLInputElement).value.trim();
    const privacidade = (f.elements.namedItem('privacidade') as HTMLInputElement).checked;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { erro.textContent = T.erroEmail; return; }
    if (!privacidade) { erro.textContent = T.erroPrivacidade; return; }
    botao.disabled = true;
    botao.textContent = T.aEnviar;
    const r = await chamar('entrar', 'POST', {
      email, privacidade, lingua: D.lang, leitura,
      nome: (f.elements.namedItem('nome') as HTMLInputElement).value,
      novidades: (f.elements.namedItem('novidades') as HTMLInputElement).checked,
    });
    botao.disabled = false;
    botao.textContent = T.enviarCodigo;
    if (r.status !== 200) { erro.textContent = erroGeral(r); return; }
    pedido = r.dados.pedido;
    $('[data-pp-codigo-m]').textContent = r.dados.adiado ? T.codigoAdiado : preencher(T.codigoLead, { email });
    $('[data-pp-erro]', ecras.codigo).textContent = '';
    (ecras.codigo.elements.namedItem('codigo') as HTMLInputElement).value = '';
    $<HTMLButtonElement>('button[type=submit]', ecras.codigo).hidden = !!r.dados.adiado;
    (ecras.codigo.elements.namedItem('codigo') as HTMLInputElement).closest('label')!.hidden = !!r.dados.adiado;
    mostrar('codigo');
    if (!r.dados.adiado) (ecras.codigo.elements.namedItem('codigo') as HTMLInputElement).focus();
  });

  async function confirmar(idPedido: string, codigo: string, erro?: HTMLElement) {
    const r = await chamar('confirmar', 'POST', { pedido: idPedido, codigo });
    if (r.status !== 200) {
      if (erro) erro.textContent = erroGeral(r);
      else mostrarEntrar(false, erroGeral(r));
      return;
    }
    leitura = null;
    const { estado, slug, perfil } = r.dados;
    if ((estado === 'carimbado' || estado === 'repetido') && slug) mostrarSucesso(estado, slug, perfil);
    else {
      mostrarMeu(perfil);
      if (estado === 'leitura-expirada') $('[data-pp-progresso]').textContent = T.leituraExpirada;
    }
  }

  ecras.codigo.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const erro = $('[data-pp-erro]', ecras.codigo);
    const botao = $<HTMLButtonElement>('button[type=submit]', ecras.codigo);
    const codigo = (ecras.codigo.elements.namedItem('codigo') as HTMLInputElement).value.replace(/\D/g, '');
    if (codigo.length !== 6 || !pedido) { erro.textContent = T.erroCodigoCurto; return; }
    botao.disabled = true;
    botao.textContent = T.aConfirmar;
    await confirmar(pedido, codigo, erro);
    botao.disabled = false;
    botao.textContent = T.confirmar;
  });

  $('[data-pp-outro]').addEventListener('click', () => mostrarEntrar(!!leitura));

  // ——— Definições ———
  $<HTMLFormElement>('[data-pp-perfil]').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget as HTMLFormElement;
    const r = await chamar('eu', 'PATCH', {
      nome: (f.elements.namedItem('nome') as HTMLInputElement).value,
      novidades: (f.elements.namedItem('novidades') as HTMLInputElement).checked,
    });
    $('[data-pp-guardado]').textContent = r.status === 200 ? T.guardado : erroGeral(r);
    if (r.status === 200) $('[data-pp-ola]').textContent = r.dados.perfil.nome ? preencher(T.ola, { nome: r.dados.perfil.nome }) : T.olaSemNome;
  });
  $('[data-pp-sair]').addEventListener('click', async () => {
    await chamar('sair', 'POST', {});
    mostrarEntrar(false);
  });
  $('[data-pp-apagar]').addEventListener('click', async () => {
    if (!confirm(T.apagarConfirmar)) return;
    const r = await chamar('eu', 'DELETE', {});
    if (r.status === 200) mostrarEntrar(false, T.apagado);
  });

  // ——— Arranque ———
  (async () => {
    const q = new URLSearchParams(location.search);

    if (D.modo === 'carimbo') {
      // Quem não lê português pode mudar de língua sem perder o QR lido.
      const outra = document.createElement('a');
      outra.href = D.urls.outraLingua + location.search;
      outra.textContent = D.lang === 'pt' ? 'English' : 'Português';
      outra.lang = D.lang === 'pt' ? 'en' : 'pt';
      outra.className = 'pp__ligacao';
      ecras.carregar.after(outra);

      const r = await chamar('leitura', 'POST', { e: q.get('e'), k: q.get('k') });
      if (r.status === 400 && r.dados.erro) {
        const e = r.dados.erro;
        $('[data-pp-erroqr-t]').textContent = e === 'cedo' ? T.qrCedo : e === 'tarde' ? T.qrTarde : T.qrInvalido;
        $('[data-pp-erroqr-m]').textContent = e === 'cedo' ? preencher(T.qrCedoAjuda, { quando: fmtQuando.format(new Date(r.dados.abre)) }) : e === 'tarde' ? T.qrTardeAjuda : T.qrInvalidoAjuda;
        return mostrar('erroqr');
      }
      if (r.status !== 200) {
        $('[data-pp-erroqr-t]').textContent = erroGeral(r);
        $('[data-pp-erroqr-m]').textContent = '';
        return mostrar('erroqr');
      }
      if (r.dados.estado === 'entrar') {
        leitura = r.dados.leitura;
        return mostrarEntrar(true);
      }
      return mostrarSucesso(r.dados.estado, r.dados.slug, r.dados.perfil);
    }

    // /passaporte: ligação do email (?p=&c=) ou sessão já iniciada.
    if (q.get('p') && q.get('c')) {
      history.replaceState(null, '', location.pathname);
      return confirmar(q.get('p')!, q.get('c')!);
    }
    const r = await chamar('eu');
    if (r.status === 200) mostrarMeu(r.dados.perfil);
    else if (r.status === 401) mostrarEntrar(false);
    else mostrarEntrar(false, erroGeral(r));

    const tot = await chamar('totais');
    const elTot = document.querySelector('[data-pp-totais]');
    if (elTot && tot.status === 200 && tot.dados.carimbos > 0) elTot.textContent = preencher(T.totais, { n: tot.dados.carimbos, ano: tot.dados.edicao });
  })();
}
