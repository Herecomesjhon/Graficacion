const os = require('os');
const { getDb, MONGODB_URI, DB_NAME } = require('./db');
const backup = require('./backup');

const INICIO = new Date();
const TTL_MS = 30 * 1000;
let cache = null;
let cacheEn = 0;

const entorno = () => ({
  produccion: process.env.NODE_ENV === 'production',
  render: !!process.env.RENDER,
  servicio: process.env.RENDER_SERVICE_NAME || 'local',
  instancia: process.env.RENDER_INSTANCE_ID || os.hostname(),
  commit: (process.env.RENDER_GIT_COMMIT || '').slice(0, 7) || null,
  url: process.env.RENDER_EXTERNAL_URL || null,
  atlas: /mongodb\+srv:\/\/.*mongodb\.net/i.test(MONGODB_URI),
  host: MONGODB_URI.replace(/^mongodb(\+srv)?:\/\/([^@]*@)?/, '').split(/[/?]/)[0],
  base: DB_NAME,
  node: process.version,
  inicio: INICIO,
});

async function estadoSistema({ fresco = false } = {}) {
  if (!fresco && cache && Date.now() - cacheEn < TTL_MS) return cache;
  const db = getDb();
  let bd = { ok: false, ms: null, version: null };
  try {
    const t = Date.now();
    await db.command({ ping: 1 });
    const ms = Date.now() - t;
    const info = await db.admin().command({ buildInfo: 1 }).catch(() => ({}));
    bd = { ok: true, ms, version: info.version || null };
  } catch (e) {
    bd = { ok: false, ms: null, error: e.message };
  }
  const [migracion, ultimoBackup, ultimoAuto, sesionesActivas, stats] = await Promise.all([
    db.collection('migraciones').find().sort({ fecha: -1 }).limit(1).next().catch(() => null),
    db.collection('backups').find().sort({ fecha: -1 }).limit(1).next().catch(() => null),
    backup.ultimoAutomatico().catch(() => null),
    db.collection('sesiones').countDocuments({ activa: true }).catch(() => 0),
    db.command({ dbStats: 1 }).catch(() => null),
  ]);
  cache = {
    entorno: entorno(),
    bd,
    migracion,
    ultimoBackup,
    ultimoAuto,
    proximoAuto: backup.proximo(ultimoAuto),
    programador: backup.estado,
    intervaloHoras: backup.INTERVALO_HORAS,
    sesionesActivas,
    almacenamiento: stats ? { datos: stats.dataSize, indices: stats.indexSize, colecciones: stats.collections } : null,
    uptimeSeg: Math.round(process.uptime()),
  };
  cacheEn = Date.now();
  return cache;
}

module.exports = { estadoSistema };
