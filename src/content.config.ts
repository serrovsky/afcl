import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';

const texto = z.object({ pt: z.string(), en: z.string().optional().default('') });
const marco = z.object({ ano: z.string(), texto: z.string() });

/** Lê um ficheiro de conteúdo { chave: [ ... ] } e devolve as entradas com id = slug. */
const lista = (chave: string) => (raw: string) =>
  (JSON.parse(raw)[chave] as Array<Record<string, unknown>>).map((e) => ({ id: e.slug as string, ...e }));

const filarmonicas = defineCollection({
  loader: file('conteudo/filarmonicas.json', { parser: lista('filarmonicas') }),
  schema: z.object({
    slug: z.string(),
    nome: z.string(),
    nomeCurto: z.string(),
    localidade: z.string(),
    fundacao: z.string(),
    historia: z.string().nullable(),
    marcos: z.array(marco).default([]),
    maestro: z.string().nullable().optional(),
    presidente: z.string().nullable().optional(),
    musicos: z.string().nullable().optional(),
    escola: z.string().nullable().optional(),
    outrasFormacoes: z.array(z.string()).default([]),
    sede: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    emailEscola: z.string().nullable().optional(),
    telefone: z.string().nullable().optional(),
    telefoneEscola: z.string().nullable().optional(),
    site: z.string().nullable().optional(),
    redes: z.record(z.string(), z.string()).default({}),
    confirmar: z.array(z.string()).default([]),
    fontes: z.array(z.string()).default([]),
    mapa: z.object({ x: z.number(), y: z.number(), lado: z.enum(['esquerda', 'direita']) }),
    logo: z.string(),
  }),
});

const valencias = defineCollection({
  loader: file('conteudo/valencias.json', { parser: lista('valencias') }),
  schema: z.object({
    slug: z.string(),
    ordem: z.number(),
    publicado: z.boolean(),
    nome: texto,
    kicker: texto,
    resumo: texto,
    corpo: z.object({ pt: z.array(z.string()), en: z.array(z.string()).default([]) }),
    factos: z.array(z.object({ valor: z.string(), pt: z.string(), en: z.string() })).default([]),
    marcos: z.array(z.object({ ano: z.string(), pt: z.string(), en: z.string() })).default([]),
    fontes: z.array(z.string()).default([]),
  }),
});

const eventos = defineCollection({
  loader: file('conteudo/eventos.json', { parser: lista('eventos') }),
  schema: z.object({
    slug: z.string(),
    titulo: texto,
    tipo: z.enum(['afcl', 'filarmonica', 'festival']),
    organizador: z.string(),
    valencia: z.string().nullable(),
    filarmonica: z.string().nullable(),
    inicio: z.string().nullable(),
    fim: z.string().nullable(),
    mes: z.string().regex(/^\d{4}-\d{2}$/),
    local: z.string().nullable(),
    morada: z.string().nullable(),
    preco: z.string().nullable(),
    link: z.string().nullable(),
    descricao: texto,
  }),
});

export const collections = { filarmonicas, valencias, eventos };
