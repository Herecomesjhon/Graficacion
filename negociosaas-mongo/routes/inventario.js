const express = require('express');
const { getDb } = require('../lib/db');
const { requirePermiso } = require('../lib/auth');

const router = express.Router();
const MAX_ENTRADA = 100000;

router.get('/inventario', requirePermiso('catalogos:ver'), async (req, res) => {
  const db = getDb();
  const [productos, entradas] = await Promise.all([
    db.collection('productos').find({}, { projection: { nombre: 1, categoria: 1, inventario: 1 } }).sort({ nombre: 1 }).toArray(),
    db.collection('movimientos_inventario').find().sort({ fecha: -1 }).limit(15).toArray(),
  ]);
  res.render('inventario', {
    titulo: 'Inventario',
    productos,
    entradas,
    resaltar: Number(req.query.p) || null,
    error: req.query.error || null,
    maxEntrada: MAX_ENTRADA,
  });
});

// Entrada de mercancía: suma con $inc sobre inventario.stock_actual (atómico frente a ventas simultáneas).
router.post('/inventario/:id/entrada', requirePermiso('inventario:ajustar'), async (req, res) => {
  const db = getDb();
  const _id = Number(req.params.id);
  const cantidad = Number(req.body.cantidad);
  const nota = String(req.body.nota || '').trim().slice(0, 200) || null;
  const volver = (extra) => res.redirect(`/inventario?p=${_id}&${extra}#producto-${_id}`);

  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_ENTRADA) {
    return volver('error=' + encodeURIComponent(`La cantidad debe ser un número entero entre 1 y ${MAX_ENTRADA}.`));
  }
  // Productos migrados sin fila en "inventario" reciben un registro de inventario vacío antes de sumar.
  await db.collection('productos').updateOne(
    { _id, inventario: null },
    { $set: { inventario: { stock_actual: 0, stock_minimo: 0, ubicacion_bodega: null } } }
  );
  const ahora = new Date();
  const p = await db.collection('productos').findOneAndUpdate(
    { _id },
    { $inc: { 'inventario.stock_actual': cantidad }, $set: { 'inventario.ultima_entrada': ahora } },
    { returnDocument: 'after', projection: { nombre: 1, inventario: 1 } }
  );
  if (!p) return res.redirect('/inventario?error=' + encodeURIComponent('El producto no existe.'));

  await db.collection('movimientos_inventario').insertOne({
    fecha: ahora,
    tipo: 'entrada',
    id_producto: _id,
    producto: p.nombre,
    cantidad,
    stock_anterior: p.inventario.stock_actual - cantidad,
    stock_resultante: p.inventario.stock_actual,
    nota,
    usuario: req.usuario.correo,
  });
  volver('msg=' + encodeURIComponent(`+${cantidad} a "${p.nombre}". Stock actual: ${p.inventario.stock_actual}.`));
});

module.exports = router;
