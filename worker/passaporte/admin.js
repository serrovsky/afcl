// Administração do Passaporte Filarmónico: /passaporte/admin (atrás do Cloudflare Access).
// A AFCL vê tudo e pode juntar/retirar carimbos; cada filarmónica vê só os seus concertos.
import qrcode from 'qrcode-generator';
import { emailAccess } from './access.js';
import { carimbar, concertos } from './api.js';
import { agora, codigoConcerto, esc, iso, normalizarEmail } from './util.js';

const TZ = 'Europe/Lisbon';
const fmtData = (d) => new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(d);
const fmtHora = (d) => new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(d);
const fmtCurta = (d) => new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(d);

const html = (corpo, status = 200) =>
  new Response(corpo, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

const pagina = (titulo, corpo) => `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(titulo)} · Passaporte Filarmónico</title>
<style>
body{margin:0;background:#faf9f6;color:#16252a;font:16px/1.5 system-ui,sans-serif}
main{max-width:1040px;margin:0 auto;padding:32px 20px 64px}
h1{font-family:Georgia,serif;font-weight:400;font-size:32px;margin:4px 0 4px}
h2{font-family:Georgia,serif;font-weight:400;font-size:22px;margin:40px 0 12px}
.k{font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#0b7383;margin:0}
.m{color:#4f5d62}
table{width:100%;border-collapse:collapse;background:#fff}
th,td{text-align:left;padding:10px 12px;border-bottom:1px solid #e1e5e3;vertical-align:top}
th{font-size:13px;color:#4f5d62;font-weight:600}
td.n{font-variant-numeric:tabular-nums;text-align:right}
.box{overflow-x:auto;border:1px solid #e1e5e3;border-radius:4px}
.nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.num{background:#fff;border:1px solid #e1e5e3;border-radius:4px;padding:16px}
.num b{display:block;font-family:Georgia,serif;font-weight:400;font-size:32px;color:#0b7383}
a{color:#0b7383}
form{display:flex;flex-wrap:wrap;gap:12px;align-items:end;background:#fff;border:1px solid #e1e5e3;border-radius:4px;padding:16px}
label{display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:600}
input,select{font:inherit;padding:8px 10px;border:1px solid #b9c6c4;border-radius:4px;min-height:44px;box-sizing:border-box}
button{font:inherit;font-weight:600;min-height:44px;padding:0 18px;border-radius:4px;border:1px solid #0b7383;background:#0b7383;color:#fff;cursor:pointer}
button.sec{background:#fff;color:#0b7383}
.aviso{padding:12px 16px;border-radius:4px;background:#e7f4f5;margin:16px 0}
.erro{background:#fbe9e7}
:focus-visible{outline:3px solid #3db5c6;outline-offset:2px}
</style></head><body><main>${corpo}</main></body></html>`;

async function quemEntrou(request, env) {
  const email = await emailAccess(request, env);
  if (!email) return null;
  const a = await env.PASSAPORTE_DB.prepare('SELECT email, filarmonica FROM administradores WHERE email = ?').bind(email).first();
  return a ? { email, filarmonica: a.filarmonica, afcl: !a.filarmonica } : null;
}

export async function admin(request, env, url) {
  const quem = await quemEntrou(request, env);
  if (!quem) return html(pagina('Sem acesso', '<p class="k">Passaporte Filarmónico</p><h1>Sem acesso</h1><p>Esta conta não tem acesso à administração do passaporte. Fale com a direção da AFCL.</p>'), 403);

  const dados = await concertos(env);
  // Os concertos de edições anteriores só servem para juntar carimbos à mão (pedidos tardios).
  const visiveis = dados.concertos.filter((c) => c.ano === dados.edicao && (quem.afcl || c.filarmonica === quem.filarmonica));
  const caminho = url.pathname.replace(/\/$/, '');

  const cartaz = caminho.match(/^\/passaporte\/admin\/cartaz\/([a-z0-9-]+)$/);
  if (cartaz && request.method === 'GET') {
    const c = visiveis.find((x) => x.slug === cartaz[1]);
    if (!c) return html(pagina('Não encontrado', '<h1>Concerto não encontrado</h1>'), 404);
    return html(await paginaCartaz(env, url, c, url.searchParams.get('formato') === 'a5' ? 'a5' : 'a4'));
  }

  if (caminho === '/passaporte/admin/carimbo' && request.method === 'POST') {
    if (!quem.afcl) return html(pagina('Sem acesso', '<h1>Só a AFCL pode alterar carimbos</h1>'), 403);
    if (request.headers.get('Origin') !== url.origin) return html(pagina('Pedido inválido', '<h1>Pedido inválido</h1>'), 403);
    const f = await request.formData();
    const msg = await carimboManual(env, quem, dados, f);
    return Response.redirect(`${url.origin}/passaporte/admin?msg=${encodeURIComponent(msg)}`, 303);
  }

  if (caminho === '/passaporte/admin' && request.method === 'GET') return html(await paginaInicio(env, quem, dados, visiveis, url));
  return html(pagina('Não encontrado', '<h1>Página não encontrada</h1>'), 404);
}

async function carimboManual(env, quem, dados, f) {
  const db = env.PASSAPORTE_DB;
  const email = normalizarEmail(f.get('email'));
  const c = dados.concertos.find((x) => x.slug === f.get('slug'));
  const acao = f.get('acao') === 'retirar' ? 'retirar' : 'juntar';
  if (!email || !c) return 'erro:Indique um email válido e um concerto.';
  const p = await db.prepare('SELECT id FROM pessoas WHERE email = ?').bind(email).first();
  if (!p) return 'erro:Não há nenhum passaporte com esse email.';
  let mudou;
  if (acao === 'juntar') {
    mudou = await carimbar(env, p.id, c, iso(agora()), 'manual');
  } else {
    const r = await db.prepare('DELETE FROM carimbos WHERE pessoa_id = ? AND slug = ?').bind(p.id, c.slug).run();
    mudou = r.meta.changes > 0;
    if (mudou) await db.prepare('UPDATE contagens SET total = MAX(total - 1, 0) WHERE slug = ?').bind(c.slug).run();
  }
  if (!mudou) return `erro:Nada a fazer: o carimbo ${acao === 'juntar' ? 'já existia' : 'não existia'}.`;
  // Na auditoria fica o id do passaporte, não o email (desaparece se a conta for apagada).
  await db.prepare('INSERT INTO auditoria (quando, quem, acao, detalhe) VALUES (?, ?, ?, ?)')
    .bind(iso(agora()), quem.email, `carimbo-${acao}`, JSON.stringify({ pessoa: p.id, slug: c.slug }))
    .run();
  return `ok:Carimbo ${acao === 'juntar' ? 'juntado' : 'retirado'}: ${c.titulo.pt}.`;
}

async function paginaInicio(env, quem, dados, visiveis, url) {
  const db = env.PASSAPORTE_DB;
  const { results: cont } = await db.prepare('SELECT slug, total FROM contagens WHERE ano = ?').bind(dados.edicao).all();
  const porSlug = Object.fromEntries(cont.map((r) => [r.slug, r.total]));
  const nomeFil = Object.fromEntries(dados.filarmonicas.map((f) => [f.slug, f.nomeCurto]));
  const ambito = quem.afcl ? 'AFCL — todas as filarmónicas' : nomeFil[quem.filarmonica] ?? quem.filarmonica;

  const msg = url.searchParams.get('msg');
  const aviso = msg ? `<p class="aviso${msg.startsWith('erro:') ? ' erro' : ''}" role="status">${esc(msg.replace(/^(ok|erro):/, ''))}</p>` : '';

  const linhas = visiveis.map((c) => {
    const abre = new Date(c.abre);
    return `<tr><td><b>${esc(c.titulo.pt)}</b><br><span class="m">${esc(c.filarmonica ? nomeFil[c.filarmonica] : 'Carimbo especial')}${c.local ? ` · ${esc(c.local)}` : ''}</span></td>
<td>${esc(fmtCurta(abre))} – ${esc(fmtHora(new Date(c.fecha)))}</td>
<td class="n">${porSlug[c.slug] ?? 0}</td>
<td><a href="/passaporte/admin/cartaz/${esc(c.slug)}?formato=a4">A4</a> · <a href="/passaporte/admin/cartaz/${esc(c.slug)}?formato=a5">A5</a></td></tr>`;
  }).join('');

  let estatisticas = '';
  if (quem.afcl) {
    const part = await db.prepare('SELECT COUNT(DISTINCT pessoa_id) AS n FROM carimbos WHERE ano = ?').bind(dados.edicao).first();
    const niveis = await db
      .prepare(`SELECT SUM(n >= 3) AS n3, SUM(n >= 6) AS n6, SUM(n >= 11) AS n11 FROM
                (SELECT pessoa_id, COUNT(DISTINCT filarmonica) AS n FROM carimbos WHERE ano = ? AND filarmonica IS NOT NULL GROUP BY pessoa_id)`)
      .bind(dados.edicao)
      .first();
    const total = cont.reduce((s, r) => s + r.total, 0);
    const opcoes = dados.concertos.map((c) => `<option value="${esc(c.slug)}">${esc(c.titulo.pt)} (${esc(fmtCurta(new Date(c.abre)))})</option>`).join('');
    estatisticas = `<h2>Edição ${dados.edicao}</h2>
<div class="nums">
<div class="num"><b>${total}</b>carimbos</div>
<div class="num"><b>${part.n}</b>participantes</div>
<div class="num"><b>${niveis?.n3 ?? 0}</b>com 3+ filarmónicas</div>
<div class="num"><b>${niveis?.n6 ?? 0}</b>com 6+ filarmónicas</div>
<div class="num"><b>${niveis?.n11 ?? 0}</b>com as 11</div>
</div>
<h2>Juntar ou retirar um carimbo</h2>
<p class="m">Para quem esteve no concerto mas não conseguiu carimbar (por exemplo, telemóvel sem bateria). Fica registado quem o fez e quando.</p>
<form method="post" action="/passaporte/admin/carimbo">
<label>Email do passaporte<input type="email" name="email" required autocomplete="off"></label>
<label>Concerto<select name="slug" required>${opcoes}</select></label>
<button type="submit" name="acao" value="juntar">Juntar carimbo</button>
<button type="submit" name="acao" value="retirar" class="sec">Retirar carimbo</button>
</form>`;
  }

  return pagina('Administração', `<p class="k">Passaporte Filarmónico ${dados.edicao}</p>
<h1>Administração</h1>
<p class="m">${esc(quem.email)} · ${esc(ambito)}</p>
${aviso}
${estatisticas}
<h2>Concertos com QR</h2>
<p class="m">Imprima o cartaz de cada concerto e afixe-o num sítio visível à entrada e à saída. O QR só funciona de 1 hora antes do início até 3 horas depois.</p>
${visiveis.length ? `<div class="box"><table><thead><tr><th>Concerto</th><th>QR válido</th><th style="text-align:right">Carimbos</th><th>Cartaz</th></tr></thead><tbody>${linhas}</tbody></table></div>` : '<p>Ainda não há concertos com QR.</p>'}`);
}

async function paginaCartaz(env, url, c, formato) {
  const codigo = await codigoConcerto(env.PASSAPORTE_SEGREDO, c.ano, c.slug);
  const ligacao = `${url.origin}/passaporte/carimbo?e=${encodeURIComponent(c.slug)}&k=${codigo}`;
  const qr = qrcode(0, 'M');
  qr.addData(ligacao);
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  const abre = new Date(c.abre);
  const fecha = new Date(c.fecha);
  // Dia do concerto: o início (1 h depois da abertura do QR) ou, sem hora, o próprio dia.
  const dia = c.inicio ? new Date(abre.getTime() + 3600_000) : abre;
  const a5 = formato === 'a5';
  return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<title>Cartaz QR — ${esc(c.titulo.pt)}</title>
<style>
@page{size:${a5 ? 'A5' : 'A4'};margin:0}
*{box-sizing:border-box}
body{margin:0;background:#e1e5e3;font-family:system-ui,sans-serif;color:#16252a}
.folha{width:${a5 ? '148mm' : '210mm'};height:${a5 ? '210mm' : '297mm'};margin:24px auto;background:#fff;padding:${a5 ? '12mm' : '18mm'};display:flex;flex-direction:column;align-items:center;text-align:center}
.k{font-size:${a5 ? '9pt' : '12pt'};font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#0b7383;margin:0}
h1{font-family:Georgia,serif;font-weight:400;font-size:${a5 ? '24pt' : '36pt'};line-height:1.1;margin:${a5 ? '3mm' : '5mm'} 0 1mm}
.en{font-size:${a5 ? '11pt' : '15pt'};color:#4f5d62;margin:0}
.qr{width:${a5 ? '70mm' : '105mm'};margin:${a5 ? '7mm' : '11mm'} 0;padding:4mm;border:1px solid #e1e5e3}
.qr svg{display:block;width:100%;height:auto}
ol{list-style:none;padding:0;margin:0;display:flex;gap:${a5 ? '4mm' : '7mm'};font-size:${a5 ? '9pt' : '12pt'};line-height:1.35}
ol li{flex:1}
ol b{display:block;font-family:Georgia,serif;font-size:${a5 ? '16pt' : '22pt'};font-weight:400;color:#0b7383}
.c{margin-top:auto;padding-top:${a5 ? '5mm' : '8mm'};border-top:1px solid #e1e5e3;width:100%;font-size:${a5 ? '9pt' : '12pt'};line-height:1.45}
.c b{font-family:Georgia,serif;font-weight:400;font-size:${a5 ? '13pt' : '17pt'}}
.m{color:#4f5d62}
.acoes{text-align:center;margin:16px}
.acoes button{font:inherit;font-weight:600;min-height:44px;padding:0 20px;border-radius:4px;border:1px solid #0b7383;background:#0b7383;color:#fff;cursor:pointer}
@media print{body{background:#fff}.folha{margin:0}.acoes{display:none}}
</style></head><body>
<div class="acoes"><button type="button" onclick="print()">Imprimir</button> <a href="/passaporte/admin">Voltar</a></div>
<div class="folha">
<p class="k">Passaporte Filarmónico ${c.ano}</p>
<h1>Carimbe o seu passaporte</h1>
<p class="en">Stamp your Band Passport</p>
<div class="qr" role="img" aria-label="Código QR do passaporte">${svg}</div>
<ol>
<li><b>1</b>Aponte a câmara do telemóvel para o código</li>
<li><b>2</b>Entre com o seu email</li>
<li><b>3</b>Fica com o carimbo deste concerto</li>
</ol>
<div class="c"><b>${esc(c.titulo.pt)}</b><br>${esc(fmtData(dia))}${c.local ? ` · ${esc(c.local)}` : ''}<br>
<span class="m">Código válido das ${esc(fmtHora(abre))} às ${esc(fmtHora(fecha))} · afcleiria.pt/passaporte</span></div>
</div></body></html>`;
}
