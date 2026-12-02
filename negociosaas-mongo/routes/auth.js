const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { getDb } = require('../lib/db');
const { registrarInicio, registrarFin } = require('../lib/sesiones');

const router = express.Router();
const MAX_INTENTOS = 5;
const BLOQUEO_MIN = 10;

// Sin usuario, cada visita a /login arranca una sesión limpia con token nuevo (descarta restos de sesiones expiradas).
router.get('/login', (req, res, next) => {
  if (req.usuario) return res.redirect('/');
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.csrf = res.locals.csrf = crypto.randomBytes(24).toString('hex');
    req.session.save((err2) => {
      if (err2) return next(err2);
      res.render('login', { error: null, correo: '' });
    });
  });
});

router.post('/login', async (req, res) => {
  const db = getDb();
  const correo = String(req.body.correo || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const desde = new Date(Date.now() - BLOQUEO_MIN * 60 * 1000);
  const fallidos = await db.collection('intentos_login').countDocuments({ correo, exito: false, fecha: { $gt: desde } });
  const fallar = async (error) => {
    await db.collection('intentos_login').insertOne({ correo, fecha: new Date(), ip: req.ip, exito: false, motivo: error });
    res.status(401).render('login', { error, correo });
  };

  if (fallidos >= MAX_INTENTOS) {
    return res.status(429).render('login', { error: `Demasiados intentos fallidos. Espera ${BLOQUEO_MIN} minutos.`, correo });
  }
  const usuario = await db.collection('usuarios').findOne({ correo });
  if (!usuario || !(await bcrypt.compare(password, usuario.passwordHash))) return fallar('Correo o contraseña incorrectos.');
  if (!usuario.activo) return fallar('Usuario desactivado.');

  req.session.regenerate(async (err) => {
    if (err) return res.status(500).render('login', { error: 'No se pudo iniciar sesión.', correo });
    req.session.usuarioId = usuario._id;
    req.session.sesionId = await registrarInicio(req, usuario);
    await db.collection('intentos_login').insertOne({ correo, fecha: new Date(), ip: req.ip, exito: true });
    await db.collection('usuarios').updateOne({ _id: usuario._id }, { $set: { ultimo_acceso: new Date() } });
    req.session.save(() => res.redirect('/'));
  });
});

router.post('/logout', async (req, res) => {
  await registrarFin(req.session.sesionId, 'logout');
  req.session.destroy(() => {
    res.clearCookie('negociosaas.sid');
    res.redirect('/login?msg=Sesi%C3%B3n%20cerrada');
  });
});

module.exports = router;
