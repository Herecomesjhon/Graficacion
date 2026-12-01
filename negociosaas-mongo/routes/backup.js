const express = require('express');
const { EJSON } = require('mongodb').BSON;
const { getDb, DB_NAME } = require('../lib/db');
const { requirePermiso } = require('../lib/auth');

const router = express.Router();
// Datos de sesión vivos no se respaldan (contienen identificadores de sesión).
const EXCLUIR = new Set(['sessions']);

router.get('/backup', requirePermiso('backup:crear'), async (req, res) => {
  const backups = await getDb().collection('backups').find().sort({ fecha: -1 }).limit(50).toArray();
  res.render('backup', { backups });
});

router.post('/backup', requirePermiso('backup:crear'), async (req, res, next) => {
  const db = getDb();
  const fecha = new Date();
  const sello = fecha.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const nombre = `backup-${DB_NAME}-${sello}.zip`;
  try {
    const colecciones = (await db.listCollections({}, { nameOnly: true }).toArray())
      .map((c) => c.name)
      .filter((n) => !EXCLUIR.has(n) && !n.startsWith('system.'))
      .sort();

    // archiver es solo ESM: import() funciona en cualquier Node >= 18, require() no.
    const { ZipArchive } = await import('archiver');
    const zip = new ZipArchive({ zlib: { level: 9 } });
    let bytes = 0;
    zip.on('data', (chunk) => (bytes += chunk.length));
    zip.on('warning', (e) => console.warn('backup:', e));
    zip.on('error', next);

    res.attachment(nombre);
    res.type('application/zip');
    zip.pipe(res);

    const detalle = [];
    for (const col of colecciones) {
      const docs = await db.collection(col).find().toArray();
      const indices = await db.collection(col).indexes();
      zip.append(EJSON.stringify(docs, null, 2, { relaxed: false }), { name: `${col}.json` });
      detalle.push({ coleccion: col, documentos: docs.length, indices: indices.map((i) => ({ key: i.key, unique: !!i.unique, name: i.name })) });
    }
    const manifiesto = {
      base: DB_NAME,
      fecha,
      generado_por: req.usuario.correo,
      formato: 'MongoDB Extended JSON (canonical) - restaurable con mongoimport --jsonArray',
      colecciones: detalle,
    };
    zip.append(JSON.stringify(manifiesto, null, 2), { name: 'manifiesto.json' });
    await zip.finalize();

    await db.collection('backups').insertOne({
      fecha,
      archivo: nombre,
      usuario: req.usuario.correo,
      colecciones: detalle.length,
      documentos: detalle.reduce((s, d) => s + d.documentos, 0),
      bytes,
    });
  } catch (e) {
    if (!res.headersSent) return next(e);
    console.error('Fallo de backup:', e);
    res.destroy(e);
  }
});

module.exports = router;
