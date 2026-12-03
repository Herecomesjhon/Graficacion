const { getDb } = require('./db');
const { registrarFin } = require('./sesiones');

function motivoExpulsion(usuario, registro) {
  if (!usuario) return 'Tu cuenta ya no existe.';
  if (!usuario.activo) return 'Tu cuenta fue desactivada. Contacta al administrador.';
  const motivo = (registro && registro.motivo_fin) || '';
  if (motivo === 'contraseña restablecida') return 'Tu contraseña fue restablecida. Inicia sesión con la nueva contraseña.';
  if (motivo === 'expirada') return 'Tu sesión expiró. Inicia sesión de nuevo.';
  return 'Un administrador cerró tu sesión. Inicia sesión de nuevo.';
}

// Carga usuario y permisos actuales en cada petición, para que un cambio de rol aplique de inmediato.
// Expulsa al usuario si su cuenta está inactiva o si su registro en la bitácora `sesiones` ya fue cerrado
// (forzar cierre, desactivación, contraseña restablecida), aunque la cookie siga siendo válida.
async function cargarUsuario(req, res, next) {
  res.locals.usuario = null;
  res.locals.puede = () => false;
  if (!req.session.usuarioId) return next();
  const db = getDb();
  const [usuario, registro] = await Promise.all([
    db.collection('usuarios').findOne({ _id: req.session.usuarioId }),
    req.session.sesionId ? db.collection('sesiones').findOne({ _id: req.session.sesionId }, { projection: { activa: 1, motivo_fin: 1 } }) : null,
  ]);
  if (!usuario || !usuario.activo || !registro || !registro.activa) {
    const msg = motivoExpulsion(usuario, registro);
    if (registro && registro.activa) await registrarFin(req.session.sesionId, usuario ? 'usuario desactivado' : 'usuario eliminado');
    return req.session.destroy(() => {
      res.clearCookie('negociosaas.sid');
      res.redirect('/login?msg=' + encodeURIComponent(msg));
    });
  }
  const rol = await db.collection('roles').findOne({ _id: usuario.rol });
  const permisos = new Set(rol ? rol.permisos : []);
  req.usuario = { ...usuario, permisos, rolNombre: rol ? rol.nombre : usuario.rol };
  res.locals.usuario = req.usuario;
  res.locals.puede = (p) => permisos.has(p);
  next();
}

function requireLogin(req, res, next) {
  if (!req.usuario) return res.redirect('/login');
  next();
}

function requirePermiso(permiso) {
  return (req, res, next) => {
    if (!req.usuario) return res.redirect('/login');
    if (!req.usuario.permisos.has(permiso)) {
      return res.status(403).render('error', { titulo: 'Acceso denegado', mensaje: `Tu rol no tiene el permiso "${permiso}".` });
    }
    next();
  };
}

module.exports = { cargarUsuario, requireLogin, requirePermiso };
