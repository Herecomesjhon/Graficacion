const { GridFSBucket, ObjectId } = require('mongodb');
const { EJSON } = require('mongodb').BSON;
const { getDb, DB_NAME } = require('./db');
const { selloLocal } = require('./formato');

const BUCKET = 'respaldos';
// Datos de sesión vivos y los propios respaldos no se incluyen en el zip.
const EXCLUIR = new Set(['sessions', 'locks', `${BUCKET}.files`, `${BUCKET}.chunks`]);

const INTERVALO_HORAS = Number(process.env.BACKUP_INTERVALO_HORAS || 8);
const RETENCION = Number(process.env.BACKUP_RETENCION || 10);
const INTERVALO_MS = INTERVALO_HORAS * 3600 * 1000;

const bucket = () => new GridFSBucket(getDb(), { bucketName: BUCKET });

async function generarZip(usuario) {
  const db = getDb();
  const colecciones = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((n) => !EXCLUIR.has(n) && !n.startsWith('system.'))
    .sort();

  // archiver es solo ESM: import() funciona en cualquier Node >= 18, require() no.
  const { ZipArchive } = await import('archiver');
  const zip = new ZipArchive({ zlib: { level: 9 } });
  const partes = [];
  const fin = new Promise((resolve, reject) => {
    zip.on('data', (c) => partes.push(c));
    zip.on('end', resolve);
    zip.on('error', reject);
  });

  const detalle = [];
  for (const col of colecciones) {
    const docs = await db.collection(col).find().toArray();
    const indices = await db.collection(col).indexes();
    zip.append(EJSON.stringify(docs, null, 2, { relaxed: false }), { name: `${col}.json` });
    detalle.push({ coleccion: col, documentos: docs.length, indices: indices.map((i) => ({ key: i.key, unique: !!i.unique, name: i.name })) });
  }
  const fecha = new Date();
  zip.append(
    JSON.stringify({ base: DB_NAME, fecha, generado_por: usuario, formato: 'MongoDB Extended JSON (canonical) - restaurable con mongoimport --jsonArray', colecciones: detalle }, null, 2),
    { name: 'manifiesto.json' }
  );
  await zip.finalize();
  await fin;
  return { buffer: Buffer.concat(partes), detalle, fecha };
}

// Genera el zip, lo guarda en GridFS (persistente en Atlas) y registra el historial.
async function crearRespaldo({ tipo, usuario }) {
  const db = getDb();
  const { buffer, detalle, fecha } = await generarZip(usuario);
  const sello = selloLocal(fecha);
  const archivo = `backup-${DB_NAME}-${tipo}-${sello}.zip`;
  const fileId = await new Promise((resolve, reject) => {
    const up = bucket().openUploadStream(archivo, { metadata: { tipo, usuario }, contentType: 'application/zip' });
    up.on('finish', () => resolve(up.id));
    up.on('error', reject);
    up.end(buffer);
  });
  const registro = {
    fecha,
    tipo,
    archivo,
    usuario,
    colecciones: detalle.length,
    documentos: detalle.reduce((s, d) => s + d.documentos, 0),
    bytes: buffer.length,
    file_id: fileId,
  };
  const { insertedId } = await db.collection('backups').insertOne(registro);
  await aplicarRetencion(tipo);
  return { ...registro, _id: insertedId, buffer };
}

async function aplicarRetencion(tipo) {
  const db = getDb();
  const sobrantes = await db.collection('backups').find({ tipo, file_id: { $ne: null } }).sort({ fecha: -1 }).skip(RETENCION).toArray();
  for (const b of sobrantes) {
    await bucket().delete(b.file_id).catch(() => {});
    await db.collection('backups').updateOne({ _id: b._id }, { $set: { file_id: null, depurado: new Date() } });
  }
}

function abrirDescarga(fileId) {
  return bucket().openDownloadStream(new ObjectId(String(fileId)));
}

async function ultimoAutomatico() {
  return getDb().collection('backups').find({ tipo: 'automatico' }).sort({ fecha: -1 }).limit(1).next();
}

// Candado en Mongo para que dos instancias (o cron + intervalo) no respalden a la vez.
async function tomarCandado(nombre, ms) {
  const ahora = new Date();
  try {
    const r = await getDb().collection('locks').findOneAndUpdate(
      { _id: nombre, $or: [{ hasta: { $lt: ahora } }, { hasta: { $exists: false } }] },
      { $set: { hasta: new Date(ahora.getTime() + ms), desde: ahora } },
      { upsert: true, returnDocument: 'after' }
    );
    return !!r;
  } catch (e) {
    if (e.code === 11000) return false;
    throw e;
  }
}

async function liberarCandado(nombre) {
  await getDb().collection('locks').deleteOne({ _id: nombre });
}

const estado = { activo: false, ultimaRevision: null, ultimoError: null };

// Ejecuta un respaldo automático si ya pasó el intervalo (o si force=true).
async function ejecutarSiToca({ force = false, origen = 'intervalo' } = {}) {
  estado.ultimaRevision = new Date();
  const ultimo = await ultimoAutomatico();
  const toca = force || !ultimo || Date.now() - ultimo.fecha.getTime() >= INTERVALO_MS;
  if (!toca) return { ejecutado: false, motivo: 'aún no toca', siguiente: proximo(ultimo) };
  if (!(await tomarCandado('backup-automatico', 10 * 60 * 1000))) return { ejecutado: false, motivo: 'otro respaldo en curso' };
  try {
    const r = await crearRespaldo({ tipo: 'automatico', usuario: `sistema (${origen})` });
    estado.ultimoError = null;
    console.log(`Respaldo automático ${r.archivo} (${r.documentos} docs, ${r.bytes} bytes)`);
    return { ejecutado: true, archivo: r.archivo, documentos: r.documentos, bytes: r.bytes };
  } catch (e) {
    estado.ultimoError = { fecha: new Date(), mensaje: e.message };
    throw e;
  } finally {
    await liberarCandado('backup-automatico');
  }
}

const proximo = (ultimo) => (ultimo ? new Date(ultimo.fecha.getTime() + INTERVALO_MS) : new Date());

function iniciarProgramador() {
  const revisar = () => ejecutarSiToca().catch((e) => console.error('Respaldo automático falló:', e.message));
  estado.activo = true;
  setTimeout(revisar, 30 * 1000).unref();
  setInterval(revisar, 15 * 60 * 1000).unref();
  console.log(`Respaldos automáticos cada ${INTERVALO_HORAS} h (retención ${RETENCION}).`);
}

module.exports = {
  crearRespaldo, abrirDescarga, ultimoAutomatico, ejecutarSiToca, iniciarProgramador, proximo,
  estado, INTERVALO_HORAS, RETENCION,
};
