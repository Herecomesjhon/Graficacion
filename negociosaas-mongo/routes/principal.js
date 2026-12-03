const express = require('express');
const { getDb } = require('../lib/db');
const { requireLogin, requirePermiso } = require('../lib/auth');
const { estadoSistema } = require('../lib/estado');

const router = express.Router();

router.get('/', requireLogin, requirePermiso('dashboard:ver'), async (req, res) => {
  const db = getDb();
  const cols = ['productos', 'clientes', 'ventas', 'empleados', 'proveedores', 'insumos', 'usuarios'];
  const conteos = {};
  for (const c of cols) conteos[c] = await db.collection(c).countDocuments();
  const [totales] = await db.collection('ventas').aggregate([{ $group: { _id: null, total: { $sum: '$total' } } }]).toArray();
  const bajoStock = await db
    .collection('productos')
    .find({ $expr: { $lte: ['$inventario.stock_actual', '$inventario.stock_minimo'] } })
    .project({ nombre: 1, inventario: 1 })
    .toArray();
  const migracion = await db.collection('migraciones').find().sort({ fecha: -1 }).limit(1).next();
  res.render('dashboard', { conteos, totalVentas: totales ? totales.total : 0, bajoStock, migracion });
});

router.get('/estado', requirePermiso('sistema:ver'), async (req, res) => {
  const sistema = await estadoSistema({ fresco: true });
  res.locals.sistema = sistema;
  const db = getDb();
  const colecciones = [];
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (name.startsWith('system.')) continue;
    colecciones.push({ nombre: name, documentos: await db.collection(name).estimatedDocumentCount() });
  }
  colecciones.sort((a, b) => a.nombre.localeCompare(b.nombre));
  res.render('estado', { titulo: 'Estado del sistema', s: sistema, colecciones });
});

const FILTROS_EMPLEADOS = { activos: { fecha_baja: null }, baja: { fecha_baja: { $ne: null } }, todos: {} };

router.get('/empleados', requirePermiso('rh:ver'), async (req, res) => {
  const db = getDb();
  const filtro = FILTROS_EMPLEADOS[req.query.estado] ? req.query.estado : 'todos';
  const [empleados, activos, total, usuarios] = await Promise.all([
    db.collection('empleados').find(FILTROS_EMPLEADOS[filtro]).sort({ _id: 1 }).toArray(),
    db.collection('empleados').countDocuments({ fecha_baja: null }),
    db.collection('empleados').countDocuments(),
    db.collection('usuarios').find({}, { projection: { correo: 1, activo: 1 } }).toArray(),
  ]);
  const acceso = Object.fromEntries(usuarios.map((u) => [String(u.correo).toLowerCase(), u.activo]));
  res.render('empleados', { empleados, filtro, activos, total, acceso });
});

// Baja = fecha_baja con fecha; alta (reingreso) = fecha_baja en null. El filtro solo deja pasar el cambio de estado real.
router.post('/empleados/:id/estado', requirePermiso('rh:gestionar'), async (req, res) => {
  const _id = Number(req.params.id);
  const baja = req.body.accion === 'baja';
  const ahora = new Date();
  const motivo = String(req.body.motivo || '').trim().slice(0, 200) || null;
  const r = await getDb().collection('empleados').updateOne(
    { _id, fecha_baja: baja ? null : { $ne: null } },
    {
      $set: baja ? { fecha_baja: ahora, motivo_baja: motivo } : { fecha_baja: null, motivo_baja: null, fecha_reingreso: ahora },
      $push: { historial_estado: { accion: baja ? 'baja' : 'alta', fecha: ahora, por: req.usuario.correo, motivo } },
    }
  );
  const volver = ['activos', 'baja', 'todos'].includes(req.body.volver) ? req.body.volver : 'todos';
  const msg = !r.matchedCount
    ? 'Sin cambios: el empleado ya estaba en ese estado o no existe.'
    : baja ? `Empleado #${_id} dado de baja.` : `Empleado #${_id} reactivado (alta).`;
  res.redirect(`/empleados?estado=${volver}&msg=${encodeURIComponent(msg)}`);
});

module.exports = router;
