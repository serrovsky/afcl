// Verificação do token do Cloudflare Access (defesa em profundidade: o Access já filtra à entrada,
// mas o Worker confirma a assinatura, o público (AUD) e a validade antes de mostrar dados).

let certs = { em: 0, chaves: null };

async function chaves(env) {
  if (certs.chaves && Date.now() - certs.em < 60 * 60_000) return certs.chaves;
  const r = await fetch(`https://${env.ACCESS_TEAM}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error(`Access certs: ${r.status}`);
  certs = { em: Date.now(), chaves: (await r.json()).keys };
  return certs.chaves;
}

const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** Email de quem entrou pelo Access, ou null se o token faltar ou não for válido. */
export async function emailAccess(request, env) {
  if (env.AMBIENTE === 'dev' && env.DEV_ADMIN_EMAIL) return env.DEV_ADMIN_EMAIL.toLowerCase();
  if (!env.ACCESS_TEAM || !env.ACCESS_AUD) return null;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return null;
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  try {
    const cab = JSON.parse(new TextDecoder().decode(b64url(h)));
    const dados = JSON.parse(new TextDecoder().decode(b64url(p)));
    if (cab.alg !== 'RS256') return null;
    const jwk = (await chaves(env)).find((k) => k.kid === cab.kid);
    if (!jwk) return null;
    const chave = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, b64url(s), new TextEncoder().encode(`${h}.${p}`));
    const aud = Array.isArray(dados.aud) ? dados.aud : [dados.aud];
    if (!ok || !aud.includes(env.ACCESS_AUD) || dados.iss !== `https://${env.ACCESS_TEAM}` || dados.exp * 1000 < Date.now()) return null;
    return typeof dados.email === 'string' ? dados.email.toLowerCase() : null;
  } catch {
    return null;
  }
}
