// Mongo guarda todo en UTC. Dos tipos de fecha:
// - Fechas de calendario (columnas `date` de PostgreSQL, campos tipo date de los formularios): medianoche UTC exacta,
//   se muestran tal cual para que no se recorran un día.
// - Instantes (ventas, bajas, sesiones, respaldos...): se muestran en la hora de México (Michoacán usa America/Mexico_City).
const TZ = 'America/Mexico_City';
const ZONA = 'hora del centro de México, UTC−6';

const esSoloFecha = (d) =>
  d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;

const fecha = (d) =>
  d instanceof Date
    ? d.toLocaleDateString('es-MX', { timeZone: esSoloFecha(d) ? 'UTC' : TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    : d ?? '';

const fechaHora = (d) =>
  d instanceof Date ? (esSoloFecha(d) ? fecha(d) : d.toLocaleString('es-MX', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' })) : d ?? '';

// Para títulos/tooltips: fecha y hora completas con zona.
const fechaHoraLarga = (d) => {
  if (!(d instanceof Date)) return '';
  if (esSoloFecha(d)) return d.toLocaleDateString('es-MX', { timeZone: 'UTC', dateStyle: 'full' });
  return `${d.toLocaleString('es-MX', { timeZone: TZ, dateStyle: 'full', timeStyle: 'medium' })} (${ZONA})`;
};

const dinero = (n) => (typeof n === 'number' ? n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' }) : n ?? '');

const isoFecha = (d) =>
  d instanceof Date ? (esSoloFecha(d) ? d.toISOString().slice(0, 10) : d.toLocaleDateString('en-CA', { timeZone: TZ })) : '';

// Sello local para nombres de archivo: 2026-12-02_22-30-05-123
function selloLocal(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}_${p.hour}-${p.minute}-${p.second}-${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function valor(d) {
  if (d instanceof Date) return fecha(d);
  if (typeof d === 'boolean') return d ? 'Sí' : 'No';
  if (d === null || d === undefined) return '—';
  return d;
}

const bytes = (n) => {
  if (typeof n !== 'number') return '—';
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
};

function duracion(seg) {
  const s = Math.max(0, Math.round(Math.abs(seg)));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) {
    const h = Math.floor(s / 3600);
    const m = Math.round((s % 3600) / 60);
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
}

// "hace 2 h" / "en 5 h"
function relativo(d) {
  if (!(d instanceof Date)) return '—';
  const diff = (d.getTime() - Date.now()) / 1000;
  if (Math.abs(diff) < 30) return 'ahora';
  return diff < 0 ? `hace ${duracion(diff)}` : `en ${duracion(diff)}`;
}

module.exports = { TZ, ZONA, esSoloFecha, fecha, fechaHora, fechaHoraLarga, dinero, isoFecha, selloLocal, valor, bytes, duracion, relativo };
