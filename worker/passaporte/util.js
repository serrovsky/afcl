// Funções utilitárias do Passaporte Filarmónico (sem dependências; WebCrypto do Worker/Node).

const enc = new TextEncoder();
const B32 = 'abcdefghijkmnpqrstuvwxyz23456789'; // sem l, o, 0, 1 (ambíguos)

/** Identificador aleatório (base32, 26 caracteres ≈ 130 bits). */
export function idAleatorio(n = 26) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => B32[b & 31]).join('');
}

/** Código numérico de 6 dígitos, uniforme. */
export function codigoSeisDigitos() {
  const max = 4_294_000_000; // múltiplo de 10^6 abaixo de 2^32, para não enviesar
  for (;;) {
    const [v] = crypto.getRandomValues(new Uint32Array(1));
    if (v < max) return String(v % 1_000_000).padStart(6, '0');
  }
}

export async function sha256(texto) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(texto));
  return hex(new Uint8Array(h));
}

async function hmac(segredo, texto) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', chave, enc.encode(texto)));
}

/** Hash com segredo (para IPs e códigos): não reversível sem o segredo. */
export async function hashComSegredo(segredo, texto) {
  return hex(await hmac(segredo, texto));
}

/**
 * Código do QR de um concerto: depende só do segredo, do ano e do slug,
 * por isso não há nada a registar — e mudar o slug invalida cartazes já impressos.
 */
export async function codigoConcerto(segredo, ano, slug) {
  const h = await hmac(segredo, `passaporte:${ano}:${slug}`);
  return Array.from(h.slice(0, 10), (b) => B32[b & 31]).join('');
}

/** Comparação em tempo constante (para códigos). */
export function iguais(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Email normalizado, ou null se não parecer um email. */
export function normalizarEmail(v) {
  if (typeof v !== 'string') return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}

/** Primeiro nome opcional: texto curto, sem quebras de linha. */
export function normalizarNome(v) {
  if (typeof v !== 'string') return null;
  const n = v.replace(/\s+/g, ' ').trim().slice(0, 40);
  return n || null;
}

export function lerCookie(request, nome) {
  const c = request.headers.get('Cookie') || '';
  for (const parte of c.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function json(corpo, status = 200, cabecalhos = {}) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cabecalhos },
  });
}

export const agora = () => new Date();
export const iso = (d) => d.toISOString();
export const somarHoras = (d, h) => new Date(d.getTime() + h * 3600_000);
export const diaUTC = (d) => d.toISOString().slice(0, 10);

/** Escapa texto para HTML (administração e emails). */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
