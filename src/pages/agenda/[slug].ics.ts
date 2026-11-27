import type { APIRoute, GetStaticPaths } from 'astro';
import { eventos } from '../../lib/dados';
import { calendario } from '../../lib/ics';

export const getStaticPaths: GetStaticPaths = async () =>
  (await eventos({ incluirPassados: true })).filter((e) => e.inicio).map((e) => ({ params: { slug: e.slug }, props: { e } }));

export const GET: APIRoute = ({ props, site }) =>
  new Response(calendario([props.e], site ?? new URL('https://afcleiria.pt'), props.e.titulo.pt), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
  });
