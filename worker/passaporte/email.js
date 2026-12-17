// Envio de emails do Passaporte Filarmónico pelo Resend, respeitando o limite diário do plano.
import { agora, diaUTC, esc } from './util.js';

const REMETENTE = 'Passaporte Filarmónico <passaporte@afcleiria.pt>';

const limite = (env) => Number(env.LIMITE_EMAILS_DIA || 100);
const aviso = (env) => Number(env.AVISO_EMAILS_DIA || 80);

/**
 * Envia um email. Devolve 'enviado', 'adiado' (limite diário esgotado: tenta-se na tarefa
 * diária) ou 'falhou'. Em desenvolvimento, sem chave do Resend, escreve o email na consola.
 */
export async function enviar(env, { para, assunto, html, texto }) {
  const db = env.PASSAPORTE_DB;
  const dia = diaUTC(agora());
  const hoje = await db.prepare('SELECT total FROM envios WHERE dia = ?').bind(dia).first();
  if ((hoje?.total ?? 0) >= limite(env)) return 'adiado';

  if (!env.RESEND_API_KEY) {
    if (env.AMBIENTE !== 'dev') return 'falhou';
    console.log(`[passaporte:email] para ${para} — ${assunto}\n${texto}`);
  } else {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: REMETENTE, to: [para], reply_to: env.RESPONDER_PARA || undefined, subject: assunto, html, text: texto }),
    });
    if (r.status === 429) return 'adiado';
    if (!r.ok) {
      console.error(`[passaporte:email] Resend respondeu ${r.status}: ${await r.text()}`);
      return 'falhou';
    }
  }

  const conta = await db
    .prepare('INSERT INTO envios (dia, total) VALUES (?, 1) ON CONFLICT(dia) DO UPDATE SET total = total + 1 RETURNING total, aviso')
    .bind(dia)
    .first();
  if (conta && conta.total >= aviso(env) && !conta.aviso && env.AVISO_PARA) {
    await db.prepare('UPDATE envios SET aviso = 1 WHERE dia = ?').bind(dia).run();
    await enviar(env, {
      para: env.AVISO_PARA,
      assunto: `Passaporte: ${conta.total} emails enviados hoje (limite ${limite(env)})`,
      texto: `O Passaporte Filarmónico já enviou ${conta.total} emails hoje (${dia}, UTC). O plano do Resend permite ${limite(env)} por dia: a partir daí os códigos ficam adiados para o dia seguinte. Se houver mais concertos hoje, considere passar ao plano pago e atualizar LIMITE_EMAILS_DIA.`,
      html: `<p>O Passaporte Filarmónico já enviou <b>${conta.total}</b> emails hoje (${dia}, UTC). O plano do Resend permite ${limite(env)} por dia: a partir daí os códigos ficam adiados para o dia seguinte.</p><p>Se houver mais concertos hoje, considere passar ao plano pago e atualizar <code>LIMITE_EMAILS_DIA</code>.</p>`,
    });
  }
  return 'enviado';
}

const TEXTOS = {
  pt: {
    assunto: (c) => `${c} é o seu código do Passaporte Filarmónico`,
    intro: 'Use este código para entrar no seu Passaporte Filarmónico:',
    validade: (h) => `O código é válido durante ${h}.`,
    ligacao: 'Também pode entrar abrindo esta ligação:',
    adiado: 'Pedimos desculpa pelo atraso: o código não pôde ser enviado logo. O carimbo do concerto continua guardado até confirmar.',
    ignorar: 'Se não pediu este código, pode ignorar este email.',
    duracao: (m) => (m < 60 ? `${m} minutos` : `${Math.round(m / 60)} horas`),
  },
  en: {
    assunto: (c) => `${c} is your Band Passport code`,
    intro: 'Use this code to sign in to your Band Passport:',
    validade: (h) => `The code is valid for ${h}.`,
    ligacao: 'You can also sign in by opening this link:',
    adiado: 'Sorry for the delay: we could not send the code straight away. Your concert stamp is kept until you confirm.',
    ignorar: 'If you did not ask for this code, you can ignore this email.',
    duracao: (m) => (m < 60 ? `${m} minutes` : `${Math.round(m / 60)} hours`),
  },
};

/** Email com o código de acesso; `minutos` = validade do código. */
export function emailCodigo({ lingua, codigo, ligacao, adiado, minutos }) {
  const t = TEXTOS[lingua === 'en' ? 'en' : 'pt'];
  const validade = t.validade(t.duracao(minutos));
  const texto = [adiado ? t.adiado : null, t.intro, '', codigo, '', validade, '', t.ligacao, ligacao, '', t.ignorar].filter((l) => l !== null).join('\n');
  const html = `<!doctype html><html lang="${lingua === 'en' ? 'en' : 'pt-PT'}"><body style="margin:0;padding:24px;background:#faf9f6;font-family:system-ui,sans-serif;color:#16252a">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:4px;padding:28px">
<p style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#0b7383">${lingua === 'en' ? 'Band Passport' : 'Passaporte Filarmónico'}</p>
${adiado ? `<p style="font-size:15px;line-height:1.5;color:#4f5d62">${esc(t.adiado)}</p>` : ''}
<p style="font-size:16px;line-height:1.5">${esc(t.intro)}</p>
<p style="margin:16px 0;font-size:34px;font-weight:600;letter-spacing:.2em;font-variant-numeric:tabular-nums">${esc(codigo)}</p>
<p style="font-size:15px;line-height:1.5;color:#4f5d62">${esc(validade)}</p>
<p style="font-size:15px;line-height:1.5">${esc(t.ligacao)}<br><a href="${esc(ligacao)}" style="color:#0b7383">${esc(ligacao)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#4f5d62">${esc(t.ignorar)}</p>
</div></body></html>`;
  return { assunto: t.assunto(codigo), texto, html };
}
