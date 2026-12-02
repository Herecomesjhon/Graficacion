const crypto = require('crypto');
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('../lib/db');
const { requirePermiso } = require('../lib/auth');
const respaldo = require('../lib/backup');

const router = express.Router();

router.get('/backup', requirePermiso('backup:crear'), async (req, res) => {
  const backups = await getDb().collection('backups').find().sort({ fecha: -1 }).limit(50).toArray();
  const ultimoAuto = await respaldo.ultimoAutomatico();
  res.render('backup', {
    titulo: 'Respaldos',
    backups,
    ultimoAuto,
    proximoAuto: respaldo.proximo(ultimoAuto),
    programador: respaldo.estado,
    intervaloHoras: respaldo.INTERVALO_HORAS,
    retencion: respaldo.RETENCION,
    cronConfigurado: !!process.env.CRON_SECRET,
  });
});

router.post('/backup', requirePermiso('backup:crear'), async (req, res) => {
  const r = await respaldo.crearRespaldo({ tipo: 'manual', usuario: req.usuario.correo });
  res.attachment(r.archivo);
  res.type('application/zip');
  res.send(r.buffer);
});

router.get('/backup/:id/descargar', requirePermiso('backup:crear'), async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Respaldo inexistente.' });
  const b = await getDb().collection('backups').findOne({ _id: new ObjectId(req.params.id) });
  if (!b || !b.file_id) return res.status(404).render('error', { titulo: 'No disponible', mensaje: 'Este respaldo ya fue depurado por la política de retención.' });
  res.attachment(b.archivo);
  res.type('application/zip');
  respaldo.abrirDescarga(b.file_id).on('error', () => res.destroy()).pipe(res);
});

router.post('/backup/automatico/ahora', requirePermiso('backup:crear'), async (req, res) => {
  const r = await respaldo.ejecutarSiToca({ force: true, origen: `manual por ${req.usuario.correo}` });
  res.redirect(`/backup?msg=${encodeURIComponent(r.ejecutado ? `Respaldo automático ejecutado: ${r.archivo}` : `No se ejecutó: ${r.motivo}`)}`);
});

// Endpoint para un cron externo (p. ej. cron-job.org) que además "despierta" la instancia de Render.
// Uso: GET /cron/backup con cabecera "Authorization: Bearer <CRON_SECRET>" (o ?token=<CRON_SECRET>).
const cron = express.Router();
cron.all('/cron/backup', async (req, res) => {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return res.status(404).json({ ok: false, error: 'CRON_SECRET no configurado' });
  const enviado = (req.get('authorization') || '').replace(/^Bearer\s+/i, '') || String(req.query.token || '');
  const a = Buffer.from(enviado);
  const b = Buffer.from(secreto);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ ok: false, error: 'no autorizado' });
  const r = await respaldo.ejecutarSiToca({ force: req.query.forzar === '1', origen: 'cron' });
  res.json({ ok: true, ...r });
});

module.exports = router;
module.exports.cron = cron;
