import type { APIRoute } from 'astro';
import { eventos } from '../lib/dados';
import { calendario } from '../lib/ics';

export const GET: APIRoute = async ({ site }) =>
  new Response(calendario(await eventos(), site ?? new URL('https://afcleiria.pt')), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
  });
