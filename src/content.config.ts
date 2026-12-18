import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * O conteúdo é editado no Sveltia CMS (/admin) ou à mão, um ficheiro JSON por entrada.
 * O CMS grava campos vazios como "" ou omite-os: estes esquemas tratam isso como «sem valor».
 */
const opcional = z
  .string()
  .nullish()
  .transform((v) => (v && v.trim() ? v.trim() : null));
const lista = <T extends z.ZodTypeAny>(item: T) => z.array(item).nullish().transform((v) => v ?? []);
const texto = z.object({ pt: z.string(), en: opcional });
const textoOpcional = z.object({ pt: opcional, en: opcional }).nullish().transform((v) => (v?.pt ? v : null));

const filarmonicas = defineCollection({
  loader: glob({ pattern: '*.json', base: './conteudo/filarmonicas' }),
  schema: z.object({
    slug: z.string(),
    nome: z.string(),
    nomeCurto: z.string(),
    localidade: z.string(),
    fundacao: z.string(),
    historia: opcional,
    marcos: lista(z.object({ ano: z.string(), texto: z.string() })),
    maestro: opcional,
    presidente: opcional,
    musicos: opcional,
    escola: opcional,
    outrasFormacoes: lista(z.string()),
    sede: opcional,
    email: opcional,
    emailEscola: opcional,
    site: opcional,
    redes: z
      .record(z.string(), z.string().nullish())
      .nullish()
      .transform((r) => Object.fromEntries(Object.entries(r ?? {}).filter(([, u]) => u && u.trim())) as Record<string, string>),
    confirmar: lista(z.string()),
    fontes: lista(z.string()),
    mapa: z.object({ x: z.coerce.number(), y: z.coerce.number(), lado: z.enum(['esquerda', 'direita']) }),
    logo: z.string(),
    /** Versão a preto e branco, usada na página inicial (opcional). */
    logoMono: opcional,
    /** Fotografias em conteudo/fotos/, por ordem de apresentação. */
    fotos: lista(z.object({ ficheiro: z.string(), alt: opcional, legenda: opcional, credito: opcional })),
  }),
});

const valencias = defineCollection({
  loader: glob({ pattern: '*.json', base: './conteudo/valencias' }),
  schema: z.object({
    slug: z.string(),
    ordem: z.coerce.number(),
    publicado: z.boolean(),
    logo: opcional,
    nome: texto,
    kicker: texto,
    resumo: texto,
    corpo: z.object({ pt: lista(z.string()), en: lista(z.string()) }),
    factos: lista(z.object({ valor: z.string(), pt: z.string(), en: z.string() })),
    marcos: lista(z.object({ ano: z.string(), pt: z.string(), en: z.string() })),
    /** Links para ver ou ouvir (vídeos, gravações), mostrados na página da valência. */
    links: lista(z.object({ titulo: texto, url: z.string().url() })),
    /** Fotografias em conteudo/fotos/, por ordem de apresentação. */
    fotos: lista(z.object({ ficheiro: z.string(), alt: textoOpcional, legenda: textoOpcional, credito: opcional })),
    fontes: lista(z.string()),
  }),
});

const eventos = defineCollection({
  loader: glob({ pattern: '*.json', base: './conteudo/eventos' }),
  schema: z
    .object({
      slug: z.string(),
      titulo: texto,
      tipo: z.enum(['afcl', 'filarmonica', 'festival']),
      organizador: z.string(),
      valencia: opcional,
      filarmonica: opcional,
      /** Data e hora de início (hora de Lisboa se não tiver fuso). */
      inicio: opcional,
      fim: opcional,
      /** Dia conhecido sem hora (AAAA-MM-DD). */
      data: opcional,
      /** Só o mês (AAAA-MM), quando o dia ainda não está confirmado. */
      mes: opcional,
      local: opcional,
      morada: opcional,
      preco: opcional,
      link: opcional,
      descricao: texto,
      /** Ficheiro em conteudo/cartazes/ (opcional). */
      cartaz: opcional,
      /** Passaporte Filarmónico: false exclui um evento que não é concerto (por omissão, conta). */
      passaporte: z.boolean().nullish(),
      fontes: lista(z.string()),
    })
    .refine((e) => e.inicio || e.data || (e.mes && /^\d{4}-\d{2}$/.test(e.mes)), {
      message: 'O evento precisa de início, data ou mês (AAAA-MM).',
    })
    .transform((e) => ({ ...e, mes: (e.inicio ?? e.data ?? e.mes)!.slice(0, 7) })),
});

export const collections = { filarmonicas, valencias, eventos };
