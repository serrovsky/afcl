import { getCollection, type CollectionEntry } from 'astro:content';
import type { ImageMetadata } from 'astro';
import type { Lang } from '../i18n/ui';
import logoAfcl from '../assets/logo-afcl.png';

export type Filarmonica = CollectionEntry<'filarmonicas'>['data'];
export type Valencia = CollectionEntry<'valencias'>['data'];
export type Evento = CollectionEntry<'eventos'>['data'];

const logos = import.meta.glob<ImageMetadata>('/conteudo/logos/*.{png,jpg,jpeg,webp,svg,avif}', { eager: true, import: 'default' });

/** O CMS pode gravar o caminho completo; só interessa o nome do ficheiro. */
const nomeFicheiro = (p: string) => p.split('/').pop() ?? p;

/**
 * Converte uma data/hora ISO num instante. Sem fuso indicado (como grava o CMS),
 * interpreta-a como hora de Lisboa, tendo em conta a hora de verão.
 */
export function instante(iso: string): Date {
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(iso)) return new Date(iso);
  const comoUtc = new Date(`${iso.length === 16 ? `${iso}:00` : iso}Z`);
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(comoUtc)
      .map((p) => [p.type, p.value]),
  );
  const lisboaComoUtc = Date.UTC(+partes.year, +partes.month - 1, +partes.day, +partes.hour, +partes.minute, +partes.second);
  return new Date(comoUtc.getTime() - (lisboaComoUtc - comoUtc.getTime()));
}

/** Logótipo a preto e branco (página inicial); se não houver, o logótipo normal. */
export function logoMonoDe(f: Filarmonica): ImageMetadata {
  const img = f.logoMono ? logos[`/conteudo/logos/${nomeFicheiro(f.logoMono)}`] : undefined;
  return img ?? logoDe(f);
}

export function logoDe(f: Filarmonica): ImageMetadata {
  const img = logos[`/conteudo/logos/${nomeFicheiro(f.logo)}`];
  if (!img) {
    console.warn(`[conteúdo] Logótipo não encontrado para «${f.nomeCurto}»: conteudo/logos/${nomeFicheiro(f.logo)}. A usar o símbolo da AFCL.`);
    return logoAfcl;
  }
  return img;
}

const logosValencias = import.meta.glob<ImageMetadata>('/conteudo/logos/valencias/*.{png,jpg,jpeg,webp,svg,avif}', { eager: true, import: 'default' });

export function logoValencia(v: Valencia): ImageMetadata | null {
  return v.logo ? logosValencias[`/conteudo/logos/valencias/${nomeFicheiro(v.logo)}`] ?? null : null;
}

const cartazes = import.meta.glob<ImageMetadata>('/conteudo/cartazes/*.{png,jpg,jpeg,webp,avif}', { eager: true, import: 'default' });

export function cartazDe(e: Evento): ImageMetadata | null {
  if (!e.cartaz) return null;
  const img = cartazes[`/conteudo/cartazes/${nomeFicheiro(e.cartaz)}`];
  if (!img) console.warn(`[conteúdo] Cartaz não encontrado para «${e.slug}»: conteudo/cartazes/${nomeFicheiro(e.cartaz)}.`);
  return img ?? null;
}

const fotos = import.meta.glob<ImageMetadata>('/conteudo/fotos/*.{png,jpg,jpeg,webp,avif}', { eager: true, import: 'default' });

function fotosDaLista(dono: string, lista: { ficheiro: string; alt: string | null; legenda: string | null; credito: string | null }[]) {
  return lista.flatMap((foto) => {
    const img = fotos[`/conteudo/fotos/${nomeFicheiro(foto.ficheiro)}`];
    if (!img) {
      console.warn(`[conteúdo] Fotografia não encontrada para «${dono}»: conteudo/fotos/${nomeFicheiro(foto.ficheiro)}.`);
      return [];
    }
    return [{ img, alt: foto.alt ?? `${dono} — fotografia`, legenda: foto.legenda, credito: foto.credito }];
  });
}

export function fotosDe(f: Filarmonica) {
  return fotosDaLista(f.nomeCurto, f.fotos);
}

export function fotosValencia(v: Valencia, lang: Lang) {
  const em = (t: { pt: string | null; en: string | null } | null) => (t ? (lang === 'en' && t.en) || t.pt : null);
  return fotosDaLista(
    lang === 'en' && v.nome.en ? v.nome.en : v.nome.pt,
    v.fotos.map((f) => ({ ficheiro: f.ficheiro, alt: em(f.alt), legenda: em(f.legenda), credito: f.credito })),
  );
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

const chaveData = (e: Evento) => e.inicio ?? e.data ?? `${e.mes}-99`;

// Data de hoje em Lisboa (AAAA-MM-DD); en-CA formata as datas assim.
const hojeISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date());

/** Um evento já aconteceu? Sem dia conhecido, conta como passado só depois do fim do mês. */
export function realizado(e: Evento, hoje = hojeISO()) {
  if (e.inicio) return (e.fim ?? e.inicio).slice(0, 10) < hoje;
  if (e.data) return e.data < hoje;
  return e.mes < hoje.slice(0, 7);
}

/** Eventos por acontecer, por ordem cronológica (ou todos, com incluirPassados). */
export async function eventos({ incluirPassados = false } = {}) {
  return (await getCollection('eventos'))
    .map((e) => e.data)
    .filter((e) => incluirPassados || !realizado(e))
    .sort((a, b) => chaveData(a).localeCompare(chaveData(b)));
}

/** Eventos já realizados, do mais recente para o mais antigo. */
export async function eventosPassados() {
  return (await getCollection('eventos'))
    .map((e) => e.data)
    .filter((e) => realizado(e))
    .sort((a, b) => chaveData(b).localeCompare(chaveData(a)));
}

const TZ = 'Europe/Lisbon';
const locale = (lang: Lang) => (lang === 'en' ? 'en-GB' : 'pt-PT');

export function dataEvento(e: Evento, lang: Lang) {
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(lang), { ...o, timeZone: TZ }).format(d).replace('.', '');
  if (e.inicio || e.data) {
    const d = e.inicio ? instante(e.inicio) : new Date(`${e.data}T12:00:00Z`);
    return {
      confirmada: true,
      dia: fmt(d, { day: 'numeric' }),
      mes: fmt(d, { month: 'short' }),
      ano: (e.inicio ?? e.data!).slice(0, 4),
      semana: fmt(d, { weekday: 'short' }),
      longa: new Intl.DateTimeFormat(locale(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(d),
      hora: e.inicio ? fmt(d, { hour: '2-digit', minute: '2-digit' }) : '',
    };
  }
  const d = new Date(`${e.mes}-15T12:00:00Z`);
  return {
    confirmada: false,
    dia: '—',
    mes: fmt(d, { month: 'short' }),
    ano: e.mes.slice(0, 4),
    semana: '',
    longa: new Intl.DateTimeFormat(locale(lang), { month: 'long', year: 'numeric', timeZone: TZ }).format(d),
    hora: '',
  };
}

export function mesGrupo(e: Evento, lang: Lang) {
  const d = new Date(`${(e.inicio ?? e.data ?? e.mes).slice(0, 7)}-15T12:00:00Z`);
  const nome = new Intl.DateTimeFormat(locale(lang), { month: 'long', timeZone: TZ }).format(d);
  return { chave: (e.inicio ?? e.data ?? e.mes).slice(0, 7), nome: nome.charAt(0).toUpperCase() + nome.slice(1), ano: d.getUTCFullYear() };
}

export const rotuloRede: Record<string, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
};
