import { instante, type Evento } from './dados';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const utc = (iso: string) => instante(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Dobra linhas a 75 octetos, como exige o RFC 5545. */
function dobrar(linha: string) {
  const bytes = new TextEncoder().encode(linha);
  if (bytes.length <= 75) return linha;
  const partes: string[] = [];
  let atual = '';
  for (const ch of linha) {
    if (new TextEncoder().encode(atual + ch).length > (partes.length ? 74 : 75)) {
      partes.push(atual);
      atual = ch;
    } else atual += ch;
  }
  partes.push(atual);
  return partes.join('\r\n ');
}

/** Calendário iCalendar com os eventos que têm data confirmada. */
export function calendario(evs: Evento[], site: URL, nome = 'AFCL — Agenda') {
  const agora = utc(new Date().toISOString());
  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AFCL//Agenda//PT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(nome)}`,
    'X-WR-TIMEZONE:Europe/Lisbon',
  ];
  for (const e of evs) {
    if (!e.inicio) continue;
    const fim = e.fim ?? new Date(instante(e.inicio).getTime() + 2 * 3600e3).toISOString();
    const pagina = new URL(`/agenda/${e.slug}`, site).href;
    linhas.push(
      'BEGIN:VEVENT',
      `UID:${e.slug}@afcleiria.pt`,
      `DTSTAMP:${agora}`,
      `DTSTART:${utc(e.inicio)}`,
      `DTEND:${utc(fim)}`,
      `SUMMARY:${esc(e.titulo.pt)}`,
      `DESCRIPTION:${esc(`${e.descricao.pt}\n\n${pagina}`)}`,
      `LOCATION:${esc([e.local, e.morada].filter(Boolean).join(', '))}`,
      `URL:${pagina}`,
      'END:VEVENT',
    );
  }
  linhas.push('END:VCALENDAR');
  return linhas.map(dobrar).join('\r\n') + '\r\n';
}
