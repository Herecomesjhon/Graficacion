const TZ = 'America/Mexico_City';

const fecha = (d) =>
  d instanceof Date ? d.toLocaleDateString('es-MX', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }) : d ?? '';

const fechaHora = (d) =>
  d instanceof Date ? d.toLocaleString('es-MX', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }) : d ?? '';

const dinero = (n) => (typeof n === 'number' ? n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' }) : n ?? '');

const isoFecha = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : '');

function valor(d) {
  if (d instanceof Date) return fecha(d);
  if (typeof d === 'boolean') return d ? 'Sí' : 'No';
  if (d === null || d === undefined) return '—';
  return d;
}

const bytes = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`);

module.exports = { fecha, fechaHora, dinero, isoFecha, valor, bytes };
