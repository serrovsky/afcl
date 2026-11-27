import { getCollection, type CollectionEntry } from 'astro:content';
import type { ImageMetadata } from 'astro';
import type { Lang } from '../i18n/ui';

export type Filarmonica = CollectionEntry<'filarmonicas'>['data'];
export type Valencia = CollectionEntry<'valencias'>['data'];
export type Evento = CollectionEntry<'eventos'>['data'];

const logos = import.meta.glob<ImageMetadata>('/conteudo/logos/*.png', { eager: true, import: 'default' });

export function logoDe(f: Filarmonica): ImageMetadata {
  const img = logos[`/conteudo/logos/${f.logo}`];
  if (!img) throw new Error(`Logótipo em falta: conteudo/logos/${f.logo}`);
  return img;
}

export const anoDe = (f: Filarmonica) => f.fundacao.slice(0, 4);

/** As filarmónicas por ordem de fundação, numeradas (o número liga a lista ao mapa). */
export async function filarmonicas() {
  const lista = (await getCollection('filarmonicas')).map((e) => e.data);
  return lista
    .sort((a, b) => a.fundacao.localeCompare(b.fundacao))
    .map((f, i) => ({ ...f, n: i + 1 }));
}

export async function valencias() {
  return (await getCollection('valencias'))
    .map((e) => e.data)
    .filter((v) => v.publicado)
    .sort((a, b) => a.ordem - b.ordem);
}

const chaveData = (e: Evento) => e.inicio ?? `${e.mes}-99`;

/** Eventos ainda por acontecer (ou do mês corrente, se sem data), por ordem cronológica. */
export async function eventos({ incluirPassados = false } = {}) {
  const hoje = new Date().toISOString().slice(0, 10);
  const mesAtual = hoje.slice(0, 7);
  return (await getCollection('eventos'))
    .map((e) => e.data)
    .filter((e) => {
      if (incluirPassados) return true;
      if (e.inicio) return (e.fim ?? e.inicio).slice(0, 10) >= hoje;
      return e.mes >= mesAtual;
    })
    .sort((a, b) => chaveData(a).localeCompare(chaveData(b)));
}

const TZ = 'Europe/Lisbon';
const locale = (lang: Lang) => (lang === 'en' ? 'en-GB' : 'pt-PT');

export function dataEvento(e: Evento, lang: Lang) {
  if (e.inicio) {
    const d = new Date(e.inicio);
    const dia = new Intl.DateTimeFormat(locale(lang), { day: 'numeric', timeZone: TZ }).format(d);
    const mes = new Intl.DateTimeFormat(locale(lang), { month: 'short', timeZone: TZ }).format(d).replace('.', '');
    const semana = new Intl.DateTimeFormat(locale(lang), { weekday: 'short', timeZone: TZ }).format(d).replace('.', '');
    const longa = new Intl.DateTimeFormat(locale(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(d);
    const hora = new Intl.DateTimeFormat(locale(lang), { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(d);
    return { confirmada: true, dia, mes, ano: e.inicio.slice(0, 4), semana, longa, hora };
  }
  const d = new Date(`${e.mes}-15T12:00:00Z`);
  const mes = new Intl.DateTimeFormat(locale(lang), { month: 'short', timeZone: TZ }).format(d).replace('.', '');
  const mesLongo = new Intl.DateTimeFormat(locale(lang), { month: 'long', year: 'numeric', timeZone: TZ }).format(d);
  return { confirmada: false, dia: '—', mes, ano: e.mes.slice(0, 4), semana: '', longa: mesLongo, hora: '' };
}

export function mesGrupo(e: Evento, lang: Lang) {
  const d = new Date(`${(e.inicio ?? e.mes).slice(0, 7)}-15T12:00:00Z`);
  const nome = new Intl.DateTimeFormat(locale(lang), { month: 'long', timeZone: TZ }).format(d);
  return { chave: (e.inicio ?? e.mes).slice(0, 7), nome: nome.charAt(0).toUpperCase() + nome.slice(1), ano: d.getUTCFullYear() };
}

export const rotuloRede: Record<string, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
};
