/**
 * Passaporte Filarmónico — regras partilhadas pela compilação do site.
 * O Worker não repete estas regras: lê o resultado em /passaporte/concertos.json.
 */
import { instante, type Evento } from './dados';

/** Ano da edição em curso (uma edição por ano civil). */
export const EDICAO = 2027;

/** Primeira edição a sério. As edições anteriores à em curso continuam na lista, para «Os meus passaportes». */
const PRIMEIRA_REAL = 2027;

/**
 * Simulação local (`npm run passaporte:demo`, que compila com PASSAPORTE_PRIMEIRA=2026): finge que já houve
 * edições antes da primeira, com todos os concertos desses anos. A publicação compila sempre sem esta variável.
 */
const PRIMEIRA = Math.min(PRIMEIRA_REAL, Number((import.meta.env?.PASSAPORTE_PRIMEIRA ?? process.env.PASSAPORTE_PRIMEIRA) || PRIMEIRA_REAL));

/** Na primeira edição, antes desta data só os concertos do piloto têm QR; a partir dela, todos. */
export const ABERTURA = '2027-02-01';

/** Concertos do piloto (QR disponível mesmo antes da abertura). */
export const PILOTO = ['concerto-ano-novo-2027'];

/** Valências que não são concertos (formações, seminários). */
const VALENCIAS_SEM_CONCERTO = ['formacao'];

const HORA = 3600_000;

/** Um evento conta para o passaporte? Exclui formações e eventos marcados com "passaporte": false. */
export function eConcerto(e: Evento): boolean {
  if (e.passaporte === false) return false;
  return !(e.valencia && VALENCIAS_SEM_CONCERTO.includes(e.valencia));
}

/** Dia (AAAA-MM-DD, hora de Lisboa) do evento, ou null se só se conhece o mês. */
function diaDe(e: Evento): string | null {
  return e.inicio?.slice(0, 10) ?? e.data ?? null;
}

/**
 * Janela em que o QR do concerto é válido: de 1 h antes do início a 3 h depois;
 * sem hora, o dia inteiro (hora de Lisboa); só com mês, não há janela.
 */
export function janela(e: Evento): { abre: Date; fecha: Date } | null {
  if (e.inicio) {
    const t = instante(e.inicio).getTime();
    // Eventos longos (com fim, como um festival) ficam válidos até ao fim, se passar das 3 h.
    const fim = e.fim && e.fim.length >= 16 ? instante(e.fim).getTime() || 0 : 0;
    return { abre: new Date(t - HORA), fecha: new Date(Math.max(t + 3 * HORA, fim)) };
  }
  if (e.data) {
    const seguinte = new Date(`${e.data}T12:00:00Z`);
    seguinte.setUTCDate(seguinte.getUTCDate() + 1);
    return { abre: instante(`${e.data}T00:00`), fecha: instante(`${seguinte.toISOString().slice(0, 10)}T00:00`) };
  }
  return null;
}

export interface ConcertoPassaporte {
  slug: string;
  ano: number;
  /** Filarmónica organizadora; null = carimbo especial (AFCL, FilarFest). */
  filarmonica: string | null;
  /** FilarFest (para o carimbo especial levar o logótipo do festival). */
  festival: boolean;
  titulo: { pt: string; en: string };
  local: string | null;
  inicio: string | null;
  data: string | null;
  abre: string;
  fecha: string;
}

/**
 * Concertos fictícios de filarmónicas, só para testes locais (`npm run passaporte:dev`, que compila
 * com PASSAPORTE_TESTE=true). A publicação compila sempre sem essa variável: nunca chegam ao site.
 * Os três primeiros coincidem com a hora simulada de teste (10 jan. 2027, 11:30 UTC), para se
 * poderem carimbar; os outros dois são futuros, para a lista "próximos concertos das que faltam".
 */
const CONCERTOS_TESTE: [slug: string, filarmonica: string, titulo: string, local: string, inicio: string][] = [
  ['teste-maceira', 'maceira', '[Teste] Concerto da Maceirense', 'Casa da Música de Maceira', '2027-01-10T11:00'],
  ['teste-pousos', 'pousos', '[Teste] Concerto da SAMP', 'Igreja Paroquial dos Pousos', '2027-01-10T11:00'],
  ['teste-chas', 'chas', '[Teste] Concerto de Chãs', 'Santuário Senhor Jesus dos Milagres', '2027-01-10T11:00'],
  ['teste-cortes', 'cortes', '[Teste] Concerto de Primavera das Cortes', 'Cortes', '2027-03-14T16:00'],
  ['teste-marrazes', 'marrazes', '[Teste] Concerto de Marrazes', 'Marrazes', '2027-03-21T21:30'],
  // Um por filarmónica em 2025, para a simulação de um passaporte completo (npm run passaporte:demo).
  // Só entram quando a simulação começa em 2025 (PASSAPORTE_PRIMEIRA); nos outros testes ficam de fora.
  ['teste-2025-monte-redondo', 'monte-redondo', '[Teste] Concerto de Reis', 'Monte Redondo', '2025-01-12T16:00'],
  ['teste-2025-pousos', 'pousos', '[Teste] Concerto de Carnaval da SAMP', 'Pousos', '2025-03-02T16:00'],
  ['teste-2025-maceira', 'maceira', '[Teste] Concerto da Primavera', 'Maceira', '2025-03-23T16:00'],
  ['teste-2025-cortes', 'cortes', '[Teste] Concerto do 25 de Abril', 'Cortes', '2025-04-25T17:00'],
  ['teste-2025-marrazes', 'marrazes', '[Teste] Concerto do Dia da Mãe', 'Marrazes', '2025-05-04T16:00'],
  ['teste-2025-chas', 'chas', '[Teste] Festa de Verão', 'Chãs', '2025-06-14T21:30'],
  ['teste-2025-arrabal', 'arrabal', '[Teste] Concerto no Adro', 'Arrabal', '2025-07-20T21:30'],
  ['teste-2025-bidoeira', 'bidoeira', '[Teste] Concerto de Verão', 'Bidoeira de Cima', '2025-08-10T21:30'],
  ['teste-2025-caranguejeira', 'caranguejeira', '[Teste] Concerto de Outono', 'Caranguejeira', '2025-10-12T16:00'],
  ['teste-2025-soutocico', 'soutocico', '[Teste] Concerto de São Martinho', 'Soutocico', '2025-11-09T16:00'],
  ['teste-2025-bajouca', 'bajouca', '[Teste] Concerto de Natal da SAMB', 'Bajouca', '2025-12-14T16:00'],
];

const comTeste = () => (import.meta.env?.PASSAPORTE_TESTE ?? process.env.PASSAPORTE_TESTE) === 'true';

function eventosTeste(): Evento[] {
  return CONCERTOS_TESTE.map(([slug, filarmonica, titulo, local, inicio]) => ({
    slug, filarmonica, local, inicio, tipo: 'filarmonica', titulo: { pt: titulo, en: titulo },
    organizador: filarmonica, valencia: null, fim: null, data: null, mes: null, morada: null, preco: null,
    link: null, descricao: { pt: '', en: null }, cartaz: null, passaporte: true, fontes: [],
  }) as Evento);
}

/**
 * Concertos com QR, da primeira edição até à em curso (cada um com o ano da sua edição): com dia conhecido
 * e, em 2027, do piloto ou a partir da abertura.
 */
export function concertosPassaporte(eventos: Evento[]): ConcertoPassaporte[] {
  const lista: ConcertoPassaporte[] = [];
  const teste = comTeste() ? eventosTeste() : [];
  for (const e of [...eventos, ...teste]) {
    const dia = diaDe(e);
    const j = janela(e);
    if (!dia || !j || !eConcerto(e)) continue;
    const ano = Number(dia.slice(0, 4));
    if (ano < PRIMEIRA || ano > EDICAO) continue;
    const antesDaAbertura = ano === PRIMEIRA_REAL && dia < ABERTURA;
    if (antesDaAbertura && !PILOTO.includes(e.slug) && !teste.includes(e)) continue;
    lista.push({
      slug: e.slug,
      ano,
      filarmonica: e.tipo === 'filarmonica' && e.filarmonica ? e.filarmonica : null,
      festival: e.tipo === 'festival',
      titulo: { pt: e.titulo.pt, en: e.titulo.en || e.titulo.pt },
      local: e.local || null,
      inicio: e.inicio || null,
      data: e.data || null,
      abre: j.abre.toISOString(),
      fecha: j.fecha.toISOString(),
    });
  }
  return lista.sort((a, b) => a.abre.localeCompare(b.abre));
}
