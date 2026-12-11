// Worker à frente dos ficheiros estáticos: só redireciona www.afcleiria.pt para afcleiria.pt.
// Todo o resto é servido tal e qual a partir de dist/ (com as regras de "assets" do wrangler.jsonc).
const DOMINIO = 'afcleiria.pt';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === `www.${DOMINIO}`) {
      url.hostname = DOMINIO;
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    return env.ASSETS.fetch(request);
  },
};
