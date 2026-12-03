const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb, nextId } = require('../lib/db');
const { requirePermiso } = require('../lib/auth');
const { PERMISOS } = require('../lib/permisos');
const { sincronizarExpiradas, cerrarSesion, cerrarSesionesDeUsuario } = require('../lib/sesiones');

const router = express.Router();
const volver = (res, ruta, msg) => res.redirect(`${ruta}?msg=${encodeURIComponent(msg)}`);

// ---- Usuarios ----
router.get('/admin/usuarios', requirePermiso('usuarios:gestionar'), async (req, res) => {
  const db = getDb();
  const usuarios = await db.collection('usuarios').find().sort({ _id: 1 }).toArray();
  const roles = await db.collection('roles').find().toArray();
  res.render('usuarios', { usuarios, roles, error: null });
});

router.post('/admin/usuarios', requirePermiso('usuarios:gestionar'), async (req, res) => {
  const db = getDb();
  const correo = String(req.body.correo || '').trim().toLowerCase();
  const nombre = String(req.body.nombre || '').trim();
  const password = String(req.body.password || '');
  const rol = String(req.body.rol || '');
  const error =
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) ? 'Correo inválido'
    : password.length < 8 ? 'La contraseña debe tener al menos 8 caracteres'
    : !(await db.collection('roles').findOne({ _id: rol })) ? 'Rol inválido'
    : (await db.collection('usuarios').findOne({ correo })) ? 'Ese correo ya existe'
    : null;
  if (error) {
    const usuarios = await db.collection('usuarios').find().sort({ _id: 1 }).toArray();
    const roles = await db.collection('roles').find().toArray();
    return res.status(400).render('usuarios', { usuarios, roles, error });
  }
  await db.collection('usuarios').insertOne({
    _id: await nextId('usuarios'),
    correo,
    nombre: nombre || correo,
    passwordHash: await bcrypt.hash(password, 10),
    rol,
    activo: true,
    fecha_registro: new Date(),
    origen: 'sistema',
  });
  volver(res, '/admin/usuarios', 'Usuario creado');
});

router.post('/admin/usuarios/:id', requirePermiso('usuarios:gestionar'), async (req, res) => {
  const db = getDb();
  const _id = Number(req.params.id);
  if (_id === req.usuario._id && (req.body.rol !== 'admin' || req.body.activo !== 'on')) {
    return volver(res, '/admin/usuarios', 'No puedes quitarte el rol admin ni desactivarte');
  }
  if (!(await db.collection('roles').findOne({ _id: req.body.rol }))) return volver(res, '/admin/usuarios', 'Rol inválido');
  const antes = await db.collection('usuarios').findOne({ _id });
  if (!antes) return volver(res, '/admin/usuarios', 'Usuario inexistente');
  const set = { rol: req.body.rol, activo: req.body.activo === 'on' };
  if (req.body.password) {
    if (req.body.password.length < 8) return volver(res, '/admin/usuarios', 'La contraseña debe tener al menos 8 caracteres');
    set.passwordHash = await bcrypt.hash(req.body.password, 10);
  }
  await db.collection('usuarios').updateOne({ _id }, { $set: set });

  // Desactivar o restablecer la contraseña expulsa al usuario de inmediato (como "Forzar cierre").
  // Un cambio de rol no cierra sesión: los permisos se recargan en cada petición.
  let cerradas = 0;
  if (!set.activo) cerradas = await cerrarSesionesDeUsuario(_id, 'usuario desactivado');
  else if (set.passwordHash) {
    // Si el admin cambia su propia contraseña conserva la sesión actual y cierra las demás.
    cerradas = await cerrarSesionesDeUsuario(_id, 'contraseña restablecida', { excepto: _id === req.usuario._id ? req.session.sesionId : null });
  }
  const cambios = [];
  if (antes.rol !== set.rol) cambios.push(`rol ${antes.rol} → ${set.rol}`);
  if (antes.activo !== set.activo) cambios.push(set.activo ? 'acceso activado' : 'acceso desactivado');
  if (set.passwordHash) cambios.push('contraseña restablecida');
  if (cerradas) cambios.push(`${cerradas} sesión(es) cerrada(s)`);
  return volver(res, '/admin/usuarios', `${antes.correo}: ${cambios.length ? cambios.join(' · ') : 'sin cambios'}`);
});

// ---- Roles y permisos ----
router.get('/admin/roles', requirePermiso('roles:gestionar'), async (req, res) => {
  const roles = await getDb().collection('roles').find().toArray();
  res.render('roles', { roles, permisos: PERMISOS });
});

router.post('/admin/roles', requirePermiso('roles:gestionar'), async (req, res) => {
  const db = getDb();
  const roles = await db.collection('roles').find().toArray();
  for (const rol of roles) {
    let permisos = Object.keys(PERMISOS).filter((p) => req.body[`${rol._id}__${p}`] === 'on');
    // El rol admin siempre conserva la gestión de roles para no bloquear el sistema.
    if (rol._id === 'admin') permisos = [...new Set([...permisos, 'roles:gestionar', 'usuarios:gestionar', 'dashboard:ver'])];
    await db.collection('roles').updateOne({ _id: rol._id }, { $set: { permisos } });
  }
  const nuevo = String(req.body.nuevo_rol || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (nuevo && !roles.some((r) => r._id === nuevo)) {
    await db.collection('roles').insertOne({ _id: nuevo, nombre: req.body.nuevo_rol.trim(), permisos: ['dashboard:ver'] });
  }
  volver(res, '/admin/roles', 'Permisos guardados');
});

// ---- Sesiones ----
router.get('/admin/sesiones', requirePermiso('sesiones:ver'), async (req, res) => {
  const db = getDb();
  await sincronizarExpiradas();
  const activas = await db.collection('sesiones').find({ activa: true }).sort({ fecha_inicio: -1 }).toArray();
  const historial = await db.collection('sesiones').find({ activa: false }).sort({ fecha_inicio: -1 }).limit(100).toArray();
  const intentos = await db.collection('intentos_login').find().sort({ fecha: -1 }).limit(30).toArray();
  res.render('sesiones', { activas, historial, intentos, actual: req.session.sesionId });
});

router.post('/admin/sesiones/:id/cerrar', requirePermiso('sesiones:cerrar'), async (req, res) => {
  const db = getDb();
  const s = await db.collection('sesiones').findOne({ _id: Number(req.params.id) });
  if (s && s.activa) await cerrarSesion(s, `cerrada por ${req.usuario.correo}`);
  volver(res, '/admin/sesiones', 'Sesión cerrada');
});

module.exports = router;
