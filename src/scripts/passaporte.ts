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
  filarmonicas: { slug: string; nome: string; logo: string }[];
  concertos: { slug: string; filarmonica: string | null; titulo: string; local: string | null; abre: string; inicio: string | null; data: string | null }[];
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

  const filsDe = (p: Perfil) => new Set(p.carimbos.filter((c) => c.ano === D.edicao && c.filarmonica).map((c) => c.filarmonica));

  // ——— Ecrã de sucesso (depois de carimbar) ———
  function mostrarSucesso(estado: string, slug: string, p: Perfil) {
    const c = concerto(slug);
    const f = filarmonica(c?.filarmonica ?? null);
    $<HTMLImageElement>('[data-pp-selo-img]').src = f?.logo ?? D.logoAfcl;
    $('[data-pp-sucesso-t]').textContent = estado === 'repetido' ? T.repetido : T.carimbado;
    $('[data-pp-sucesso-c]').textContent = c?.titulo ?? '';
    const tem = filsDe(p);
    $('[data-pp-sucesso-p]').textContent = (f ? '' : `${T.especial} · `) + preencher(T.progresso, { n: tem.size });
    const lista = $('[data-pp-proximos]');
    lista.replaceChildren();
    const agora = new Date().toISOString();
    const proximos = D.concertos.filter((x) => x.filarmonica && !tem.has(x.filarmonica) && x.abre > agora).slice(0, 4);
    if (tem.size >= D.filarmonicas.length || proximos.length === 0) {
      const li = document.createElement('li');
      li.className = 'pp__m';
      li.textContent = tem.size >= D.filarmonicas.length ? T.semFaltas : T.semProximos;
      lista.append(li);
    }
    for (const x of proximos) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = D.urls.evento + x.slug;
      const b = document.createElement('b');
      b.textContent = `${filarmonica(x.filarmonica)?.nome} — ${x.titulo}`;
      const s = document.createElement('small');
      s.textContent = [fmtQuando.format(new Date(x.inicio ? new Date(x.abre).getTime() + 3600_000 : x.abre)), x.local].filter(Boolean).join(' · ');
      a.append(b, s);
      li.append(a);
      lista.append(li);
    }
    mostrar('sucesso', $('[data-pp-sucesso-t]'));
  }

  // ——— O meu passaporte ———
  function mostrarMeu(p: Perfil) {
    $('[data-pp-ola]').textContent = p.nome ? preencher(T.ola, { nome: p.nome }) : T.olaSemNome;
    const tem = filsDe(p);
    $('[data-pp-progresso]').textContent = `${preencher(T.edicao, { ano: D.edicao })} · ${preencher(T.progresso, { n: tem.size })}`;
    document.querySelectorAll<HTMLElement>('[data-pp-fil]').forEach((li) => li.classList.toggle('tem', tem.has(li.dataset.ppFil!)));

    const especiais = $('[data-pp-especiais]');
    especiais.replaceChildren();
    const esp = p.carimbos.filter((c) => c.ano === D.edicao && !c.filarmonica);
    if (!esp.length) {
      const li = document.createElement('li');
      li.className = 'vazio';
      li.textContent = T.semEspeciais;
      especiais.append(li);
    }
    for (const c of esp) {
      const li = document.createElement('li');
      const img = document.createElement('img');
      img.src = D.logoAfcl;
      img.alt = '';
      li.append(img, concerto(c.slug)?.titulo ?? c.slug);
      especiais.append(li);
    }

    const hist = $('[data-pp-historico]');
    hist.replaceChildren();
    if (!p.carimbos.length) {
      const li = document.createElement('li');
      li.className = 'vazio';
      li.textContent = T.semHistorico;
      hist.append(li);
    }
    for (const c of [...p.carimbos].reverse()) {
      const li = document.createElement('li');
      const t = document.createElement('time');
      t.dateTime = c.lidoEm;
      t.textContent = fmtDia.format(new Date(c.lidoEm));
      const span = document.createElement('span');
      const f = filarmonica(c.filarmonica);
      span.textContent = `${f ? `${f.nome} — ` : ''}${concerto(c.slug)?.titulo ?? c.slug}`;
      if (c.origem === 'manual') {
        const s = document.createElement('small');
        s.textContent = ` (${T.manual})`;
        span.append(s);
      }
      li.append(t, span);
      hist.append(li);
    }

    const form = $<HTMLFormElement>('[data-pp-perfil]');
    $('[data-pp-email]').textContent = p.email;
    (form.elements.namedItem('nome') as HTMLInputElement).value = p.nome ?? '';
    (form.elements.namedItem('novidades') as HTMLInputElement).checked = p.novidades;
    mostrar('meu', $('[data-pp-ola]'));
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
