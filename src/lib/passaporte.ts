/**
 * Passaporte Filarmónico — regras partilhadas pela compilação do site.
 * O Worker não repete estas regras: lê o resultado em /passaporte/concertos.json.
 */
import { instante, type Evento } from './dados';

/** Ano da edição em curso (uma edição por ano civil). */
export const EDICAO = 2027;

/** Antes desta data só os concertos do piloto têm QR; a partir dela, todos os concertos da edição. */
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
  titulo: { pt: string; en: string };
  local: string | null;
  inicio: string | null;
  data: string | null;
  abre: string;
  fecha: string;
}

/** Concertos com QR: da edição, com dia conhecido, e do piloto ou a partir da abertura. */
export function concertosPassaporte(eventos: Evento[]): ConcertoPassaporte[] {
  const lista: ConcertoPassaporte[] = [];
  for (const e of eventos) {
    const dia = diaDe(e);
    const j = janela(e);
    if (!dia || !j || !eConcerto(e)) continue;
    if (Number(dia.slice(0, 4)) !== EDICAO) continue;
    if (!PILOTO.includes(e.slug) && dia < ABERTURA) continue;
    lista.push({
      slug: e.slug,
      ano: EDICAO,
      filarmonica: e.tipo === 'filarmonica' && e.filarmonica ? e.filarmonica : null,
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
