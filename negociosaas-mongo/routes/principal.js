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

router.get('/empleados', requirePermiso('rh:ver'), async (req, res) => {
  const empleados = await getDb().collection('empleados').find().sort({ _id: 1 }).toArray();
  res.render('empleados', { empleados });
});

module.exports = router;
