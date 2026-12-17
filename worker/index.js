// Worker à frente dos ficheiros estáticos:
// - redireciona www.afcleiria.pt para afcleiria.pt;
// - serve o Passaporte Filarmónico (API em /api/passaporte/*, administração em /passaporte/admin);
// - todo o resto é servido tal e qual a partir de dist/ (com as regras de "assets" do wrangler.jsonc).
import { admin } from './passaporte/admin.js';
import { api, tarefa } from './passaporte/api.js';
import { json } from './passaporte/util.js';

const DOMINIO = 'afcleiria.pt';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === `www.${DOMINIO}`) {
      url.hostname = DOMINIO;
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    const passaporte = url.pathname.startsWith('/api/passaporte') || url.pathname === '/passaporte/admin' || url.pathname.startsWith('/passaporte/admin/');
    if (passaporte) {
      if (!env.PASSAPORTE_DB || !env.PASSAPORTE_SEGREDO) return json({ erro: 'indisponivel' }, 503);
      try {
        return url.pathname.startsWith('/api/') ? await api(request, env, url) : await admin(request, env, url);
      } catch (e) {
        console.error('[passaporte]', e);
        return json({ erro: 'interno' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },

  // Tarefa de hora a hora: envia códigos adiados, apaga contas paradas há 2 anos e limpa o que expirou.
  async scheduled(_evento, env, ctx) {
    if (env.PASSAPORTE_DB && env.PASSAPORTE_SEGREDO) ctx.waitUntil(tarefa(env));
  },
};
