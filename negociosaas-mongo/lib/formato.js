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

module.exports = { fecha, fechaHora, dinero, isoFecha, valor, bytes, duracion, relativo };
