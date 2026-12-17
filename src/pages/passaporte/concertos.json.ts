import type { APIRoute } from 'astro';
import { eventos, filarmonicas } from '../../lib/dados';
import { EDICAO, concertosPassaporte } from '../../lib/passaporte';

/**
 * Lista pública dos concertos com QR do Passaporte Filarmónico (sem segredos).
 * O Worker lê-a para validar leituras e montar a administração; é refeita na compilação diária.
 */
export const GET: APIRoute = async () => {
  const fils = await filarmonicas();
  const corpo = {
    edicao: EDICAO,
    filarmonicas: fils.map((f) => ({ slug: f.slug, nomeCurto: f.nomeCurto, nome: f.nome })),
    concertos: concertosPassaporte(await eventos({ incluirPassados: true })),
  };
  return new Response(JSON.stringify(corpo), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
