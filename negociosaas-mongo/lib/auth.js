const { getDb } = require('./db');

// Carga usuario y permisos actuales en cada petición, para que un cambio
// de rol o una desactivación aplique de inmediato.
async function cargarUsuario(req, res, next) {
  res.locals.usuario = null;
  res.locals.puede = () => false;
  if (!req.session.usuarioId) return next();
  const db = getDb();
  const usuario = await db.collection('usuarios').findOne({ _id: req.session.usuarioId });
  if (!usuario || !usuario.activo) {
    return req.session.destroy(() => res.redirect('/login?msg=Sesi%C3%B3n%20finalizada'));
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
