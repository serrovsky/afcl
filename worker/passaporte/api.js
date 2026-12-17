// API do Passaporte Filarmónico: /api/passaporte/*
import { emailCodigo, enviar } from './email.js';
import {
  agora, codigoConcerto, codigoSeisDigitos, hashComSegredo, iguais, idAleatorio, iso, json, lerCookie,
  normalizarEmail, normalizarNome, sha256, somarHoras,
} from './util.js';

const COOKIE = 'pp_sessao';
const SESSAO_DIAS = 365;
const LEITURA_HORAS = 24;
const LEITURA_HORAS_ADIADO = 48;
const CODIGO_MINUTOS = 30;
const CODIGO_MINUTOS_ADIADO = 24 * 60;
const MAX_TENTATIVAS = 5;
const MAX_PEDIDOS_EMAIL_HORA = 5;
const MAX_PEDIDOS_IP_HORA = 20;

// ——— Concertos (lidos de /passaporte/concertos.json, gerado na compilação) ———

let cache = { em: 0, dados: null };

export async function concertos(env) {
  if (cache.dados && Date.now() - cache.em < 5 * 60_000) return cache.dados;
  const r = await env.ASSETS.fetch(new Request('https://afcleiria.pt/passaporte/concertos.json'));
  if (!r.ok) throw new Error(`concertos.json: ${r.status}`);
  cache = { em: Date.now(), dados: await r.json() };
  return cache.dados;
}

/** Valida o par slug/código de um QR e a janela de tempo. */
export async function validarLeitura(env, slug, codigo, quando = agora()) {
  const { concertos: lista } = await concertos(env);
  const c = lista.find((x) => x.slug === slug);
  if (!c || typeof codigo !== 'string' || !iguais(codigo, await codigoConcerto(env.PASSAPORTE_SEGREDO, c.ano, c.slug))) {
    return { erro: 'invalido' };
  }
  if (quando < new Date(c.abre)) return { erro: 'cedo', concerto: c };
  if (quando > new Date(c.fecha)) return { erro: 'tarde', concerto: c };
  return { concerto: c };
}

// ——— Sessão ———

async function sessao(env, request) {
  const token = lerCookie(request, COOKIE);
  if (!token) return null;
  const db = env.PASSAPORTE_DB;
  const p = await db
    .prepare(`SELECT p.* FROM sessoes s JOIN pessoas p ON p.id = s.pessoa_id WHERE s.token_hash = ? AND s.expira_em > ?`)
    .bind(await sha256(token), iso(agora()))
    .first();
  if (p && p.atividade_em < iso(somarHoras(agora(), -24))) {
    await db.prepare('UPDATE pessoas SET atividade_em = ? WHERE id = ?').bind(iso(agora()), p.id).run();
  }
  return p;
}

async function criarSessao(env, pessoaId) {
  const token = idAleatorio(43);
  const expira = somarHoras(agora(), SESSAO_DIAS * 24);
  await env.PASSAPORTE_DB.prepare('INSERT INTO sessoes (token_hash, pessoa_id, criado_em, expira_em) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), pessoaId, iso(agora()), iso(expira))
    .run();
  return `${COOKIE}=${token}; Path=/api/passaporte; Max-Age=${SESSAO_DIAS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

const apagarCookie = `${COOKIE}=; Path=/api/passaporte; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

// ——— Carimbos ———

/** Regista um carimbo (idempotente). Devolve true se for novo. */
export async function carimbar(env, pessoaId, concerto, lidoEm, origem = 'qr') {
  const db = env.PASSAPORTE_DB;
  const r = await db
    .prepare('INSERT OR IGNORE INTO carimbos (pessoa_id, slug, ano, filarmonica, lido_em, origem) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(pessoaId, concerto.slug, concerto.ano, concerto.filarmonica, lidoEm, origem)
    .run();
  if (!r.meta.changes) return false;
  await db
    .prepare('INSERT INTO contagens (slug, ano, total) VALUES (?, ?, 1) ON CONFLICT(slug) DO UPDATE SET total = total + 1')
    .bind(concerto.slug, concerto.ano)
    .run();
  return true;
}

async function listaCarimbos(env, pessoaId) {
  const { results } = await env.PASSAPORTE_DB
    .prepare('SELECT slug, ano, filarmonica, lido_em AS lidoEm, origem FROM carimbos WHERE pessoa_id = ? ORDER BY lido_em')
    .bind(pessoaId)
    .all();
  return results;
}

const perfil = async (env, p) => ({
  email: p.email,
  nome: p.nome,
  novidades: !!p.novidades,
  carimbos: await listaCarimbos(env, p.id),
});

// ——— Pedidos de código ———

const ligacaoConfirmar = (origem, lingua, pedido, codigo) =>
  `${origem}${lingua === 'en' ? '/en' : ''}/passaporte?p=${pedido}&c=${codigo}`;

/** Gera um código novo para o pedido e envia-o. Usado no pedido e na tarefa que envia os adiados. */
export async function enviarCodigo(env, pedido, origem, adiado = false) {
  const codigo = codigoSeisDigitos();
  const minutos = adiado ? CODIGO_MINUTOS_ADIADO : CODIGO_MINUTOS;
  const msg = emailCodigo({ lingua: pedido.lingua, codigo, ligacao: ligacaoConfirmar(origem, pedido.lingua, pedido.id, codigo), adiado, minutos });
  const estado = await enviar(env, { para: pedido.email, ...msg });
  const hash = await hashComSegredo(env.PASSAPORTE_SEGREDO, `${pedido.id}:${codigo}`);
  // Adiado: o pedido espera no máximo 48 h desde que foi feito (não se renova a cada tentativa).
  const expira = estado === 'enviado'
    ? iso(somarHoras(agora(), minutos / 60))
    : iso(somarHoras(new Date(pedido.criado_em), LEITURA_HORAS_ADIADO));
  await env.PASSAPORTE_DB.prepare('UPDATE pedidos SET codigo_hash = ?, envio = ?, expira_em = ?, tentativas = 0 WHERE id = ?')
    .bind(hash, estado, expira, pedido.id)
    .run();
  return estado;
}

// ——— Rotas ———

export async function api(request, env, url) {
  const rota = url.pathname.replace(/^\/api\/passaporte\/?/, '');
  const metodo = request.method;

  // Pedidos que alteram dados só vêm do próprio site (proteção CSRF).
  if (metodo !== 'GET' && request.headers.get('Origin') !== url.origin) return json({ erro: 'origem' }, 403);

  let corpo = {};
  if (metodo === 'POST' || metodo === 'PATCH') {
    try { corpo = await request.json(); } catch { return json({ erro: 'pedido' }, 400); }
    if (!corpo || typeof corpo !== 'object') return json({ erro: 'pedido' }, 400);
  }
  const db = env.PASSAPORTE_DB;
  const lingua = corpo.lingua === 'en' ? 'en' : 'pt';

  if (rota === 'leitura' && metodo === 'POST') {
    // Só em desenvolvimento: AGORA_TESTE simula a hora, para testar concertos que ainda não começaram.
    const quando = env.AMBIENTE === 'dev' && env.AGORA_TESTE ? new Date(env.AGORA_TESTE) : agora();
    const v = await validarLeitura(env, corpo.e, corpo.k, quando);
    if (v.erro) return json({ erro: v.erro, abre: v.concerto?.abre, fecha: v.concerto?.fecha, slug: v.concerto?.slug }, 400);
    const p = await sessao(env, request);
    if (p) {
      const novo = await carimbar(env, p.id, v.concerto, iso(agora()));
      return json({ estado: novo ? 'carimbado' : 'repetido', slug: v.concerto.slug, perfil: await perfil(env, p) });
    }
    const id = idAleatorio();
    await db.prepare('INSERT INTO leituras (id, slug, lido_em, expira_em) VALUES (?, ?, ?, ?)')
      .bind(id, v.concerto.slug, iso(agora()), iso(somarHoras(agora(), LEITURA_HORAS)))
      .run();
    return json({ estado: 'entrar', leitura: id, slug: v.concerto.slug });
  }

  if (rota === 'entrar' && metodo === 'POST') {
    const email = normalizarEmail(corpo.email);
    if (!email) return json({ erro: 'email' }, 400);
    if (corpo.privacidade !== true) return json({ erro: 'privacidade' }, 400);
    const ipHash = await hashComSegredo(env.PASSAPORTE_SEGREDO, request.headers.get('CF-Connecting-IP') || 'desconhecido');
    const hora = iso(somarHoras(agora(), -1));
    const porEmail = await db.prepare('SELECT COUNT(*) AS n FROM pedidos WHERE email = ? AND criado_em > ?').bind(email, hora).first();
    const porIp = await db.prepare('SELECT COUNT(*) AS n FROM pedidos WHERE ip_hash = ? AND criado_em > ?').bind(ipHash, hora).first();
    if (porEmail.n >= MAX_PEDIDOS_EMAIL_HORA || porIp.n >= MAX_PEDIDOS_IP_HORA) return json({ erro: 'muitos' }, 429);

    let leituraId = null;
    if (typeof corpo.leitura === 'string' && corpo.leitura) {
      const l = await db.prepare('SELECT * FROM leituras WHERE id = ? AND expira_em > ?').bind(corpo.leitura, iso(agora())).first();
      if (!l) return json({ erro: 'leitura' }, 400);
      leituraId = l.id;
    }
    const pedido = {
      id: idAleatorio(), email, lingua, criado_em: iso(agora()),
      nome: normalizarNome(corpo.nome), novidades: corpo.novidades === true ? 1 : 0,
    };
    await db
      .prepare(`INSERT INTO pedidos (id, email, codigo_hash, nome, novidades, lingua, leitura_id, ip_hash, envio, criado_em, expira_em)
                VALUES (?, ?, '', ?, ?, ?, ?, ?, 'adiado', ?, ?)`)
      .bind(pedido.id, email, pedido.nome, pedido.novidades, lingua, leituraId, ipHash, pedido.criado_em, pedido.criado_em)
      .run();
    const estado = await enviarCodigo(env, pedido, url.origin);
    if (estado === 'falhou') return json({ erro: 'envio' }, 502);
    if (estado === 'adiado' && leituraId) {
      // O código só sai mais tarde: a leitura fica válida 48 h em vez de 24 h.
      const l = await db.prepare('SELECT lido_em FROM leituras WHERE id = ?').bind(leituraId).first();
      await db.prepare('UPDATE leituras SET expira_em = ? WHERE id = ?')
        .bind(iso(somarHoras(new Date(l.lido_em), LEITURA_HORAS_ADIADO)), leituraId)
        .run();
    }
    return json({ pedido: pedido.id, adiado: estado === 'adiado' });
  }

  if (rota === 'confirmar' && metodo === 'POST') {
    const pedido = await db.prepare('SELECT * FROM pedidos WHERE id = ?').bind(String(corpo.pedido || '')).first();
    if (!pedido || pedido.usado || pedido.envio !== 'enviado' || pedido.expira_em < iso(agora()) || pedido.tentativas >= MAX_TENTATIVAS) {
      return json({ erro: 'expirado' }, 400);
    }
    const codigo = String(corpo.codigo || '').replace(/\D/g, '');
    if (!iguais(await hashComSegredo(env.PASSAPORTE_SEGREDO, `${pedido.id}:${codigo}`), pedido.codigo_hash)) {
      await db.prepare('UPDATE pedidos SET tentativas = tentativas + 1 WHERE id = ?').bind(pedido.id).run();
      return json({ erro: 'codigo', restantes: MAX_TENTATIVAS - pedido.tentativas - 1 }, 400);
    }
    const usado = await db.prepare('UPDATE pedidos SET usado = 1 WHERE id = ? AND usado = 0').bind(pedido.id).run();
    if (!usado.meta.changes) return json({ erro: 'expirado' }, 400);

    let p = await db.prepare('SELECT * FROM pessoas WHERE email = ?').bind(pedido.email).first();
    const t = iso(agora());
    if (!p) {
      p = { id: idAleatorio(), email: pedido.email, nome: pedido.nome, novidades: pedido.novidades, lingua: pedido.lingua };
      await db
        .prepare('INSERT INTO pessoas (id, email, nome, novidades, lingua, privacidade_em, criado_em, atividade_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(p.id, p.email, p.nome, p.novidades, p.lingua, t, t, t)
        .run();
    } else {
      // Quem já tem conta: o formulário de entrada só acrescenta (nome em falta, adesão às novidades).
      await db
        .prepare('UPDATE pessoas SET nome = COALESCE(nome, ?), novidades = MAX(novidades, ?), lingua = ?, privacidade_em = ?, atividade_em = ? WHERE id = ?')
        .bind(pedido.nome, pedido.novidades, pedido.lingua, t, t, p.id)
        .run();
      p = await db.prepare('SELECT * FROM pessoas WHERE id = ?').bind(p.id).first();
    }
    const cookie = await criarSessao(env, p.id);

    let estado = 'entrou';
    let slug = null;
    if (pedido.leitura_id) {
      const l = await db.prepare('SELECT * FROM leituras WHERE id = ? AND expira_em > ?').bind(pedido.leitura_id, t).first();
      if (l) {
        const { concertos: lista } = await concertos(env);
        const c = lista.find((x) => x.slug === l.slug);
        if (c) {
          estado = (await carimbar(env, p.id, c, l.lido_em)) ? 'carimbado' : 'repetido';
          slug = c.slug;
        }
        await db.prepare('DELETE FROM leituras WHERE id = ?').bind(l.id).run();
      } else {
        estado = 'leitura-expirada';
      }
    }
    return json({ estado, slug, perfil: await perfil(env, p) }, 200, { 'Set-Cookie': cookie });
  }

  if (rota === 'eu') {
    const p = await sessao(env, request);
    if (!p) return json({ erro: 'sessao' }, 401);
    if (metodo === 'GET') return json({ perfil: await perfil(env, p) });
    if (metodo === 'PATCH') {
      const nome = 'nome' in corpo ? normalizarNome(corpo.nome) : p.nome;
      const novidades = 'novidades' in corpo ? (corpo.novidades === true ? 1 : 0) : p.novidades;
      await db.prepare('UPDATE pessoas SET nome = ?, novidades = ? WHERE id = ?').bind(nome, novidades, p.id).run();
      return json({ perfil: await perfil(env, { ...p, nome, novidades }) });
    }
    if (metodo === 'DELETE') {
      // Apagar a conta leva os carimbos; as contagens por concerto ficam (são anónimas).
      await db.batch([
        db.prepare('DELETE FROM carimbos WHERE pessoa_id = ?').bind(p.id),
        db.prepare('DELETE FROM sessoes WHERE pessoa_id = ?').bind(p.id),
        db.prepare('DELETE FROM pedidos WHERE email = ?').bind(p.email),
        db.prepare('DELETE FROM pessoas WHERE id = ?').bind(p.id),
      ]);
      return json({ ok: true }, 200, { 'Set-Cookie': apagarCookie });
    }
  }

  if (rota === 'sair' && metodo === 'POST') {
    const token = lerCookie(request, COOKIE);
    if (token) await db.prepare('DELETE FROM sessoes WHERE token_hash = ?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': apagarCookie });
  }

  if (rota === 'totais' && metodo === 'GET') {
    const { edicao } = await concertos(env);
    const r = await db.prepare('SELECT COALESCE(SUM(total), 0) AS total FROM contagens WHERE ano = ?').bind(edicao).first();
    return json({ edicao, carimbos: r.total }, 200, { 'Cache-Control': 'public, max-age=300' });
  }

  return json({ erro: 'rota' }, 404);
}

// ——— Tarefa periódica (cron) ———

export async function tarefa(env) {
  const db = env.PASSAPORTE_DB;
  const t = iso(agora());
  const origem = env.ORIGEM || 'https://afcleiria.pt';

  // 1. Envia os códigos que ficaram adiados (enquanto houver limite diário).
  const { results: adiados } = await db
    .prepare(`SELECT * FROM pedidos WHERE envio = 'adiado' AND usado = 0 AND expira_em > ? ORDER BY criado_em LIMIT 200`)
    .bind(t)
    .all();
  for (const pedido of adiados) {
    // Limite esgotado outra vez: fica para a próxima execução. Uma falha isolada não trava os restantes.
    if ((await enviarCodigo(env, pedido, origem, true)) === 'adiado') break;
  }

  // 2. Apaga contas sem atividade há 2 anos (os carimbos vão com elas; as contagens ficam).
  const limite = iso(somarHoras(agora(), -2 * 365 * 24));
  const { results: paradas } = await db.prepare('SELECT id, email FROM pessoas WHERE atividade_em < ?').bind(limite).all();
  for (const p of paradas) {
    await db.batch([
      db.prepare('DELETE FROM carimbos WHERE pessoa_id = ?').bind(p.id),
      db.prepare('DELETE FROM sessoes WHERE pessoa_id = ?').bind(p.id),
      db.prepare('DELETE FROM pedidos WHERE email = ?').bind(p.email),
      db.prepare('DELETE FROM pessoas WHERE id = ?').bind(p.id),
    ]);
  }

  // 3. Limpeza: leituras e sessões expiradas, pedidos com mais de 7 dias, contagem de envios antiga.
  const semana = iso(somarHoras(agora(), -7 * 24));
  await db.batch([
    db.prepare('DELETE FROM leituras WHERE expira_em < ?').bind(t),
    db.prepare('DELETE FROM sessoes WHERE expira_em < ?').bind(t),
    db.prepare('DELETE FROM pedidos WHERE criado_em < ?').bind(semana),
    db.prepare('DELETE FROM envios WHERE dia < ?').bind(semana.slice(0, 10)),
  ]);
}
