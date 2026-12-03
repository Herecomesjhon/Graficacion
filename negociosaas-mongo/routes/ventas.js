const express = require('express');
const { getDb, nextId } = require('../lib/db');
const { requirePermiso } = require('../lib/auth');

const router = express.Router();
const LINEAS = 5;

router.get('/ventas', requirePermiso('ventas:ver'), async (req, res) => {
  const ventas = await getDb().collection('ventas').find().sort({ fecha: -1, _id: -1 }).toArray();
  res.render('ventas', { ventas });
});

async function datosForm() {
  const db = getDb();
  return {
    clientes: await db.collection('clientes').find().sort({ nombre: 1 }).toArray(),
    empleados: await db.collection('empleados').find({ fecha_baja: null }).sort({ nombre: 1 }).toArray(),
    productos: await db.collection('productos').find().sort({ nombre: 1 }).toArray(),
    lineas: LINEAS,
  };
}

router.get('/ventas/nueva', requirePermiso('ventas:crear'), async (req, res) => {
  res.render('venta_nueva', { ...(await datosForm()), error: null });
});

router.post('/ventas/nueva', requirePermiso('ventas:crear'), async (req, res) => {
  const db = getDb();
  try {
    const cliente = req.body.id_cliente ? await db.collection('clientes').findOne({ _id: Number(req.body.id_cliente) }) : null;
    const empleado = req.body.id_empleado ? await db.collection('empleados').findOne({ _id: Number(req.body.id_empleado) }) : null;
    const cantidades = new Map();
    for (let i = 0; i < LINEAS; i++) {
      const idp = Number(req.body[`producto_${i}`]);
      const cant = Math.floor(Number(req.body[`cantidad_${i}`] || 0));
      if (!idp || !(cant > 0)) continue;
      cantidades.set(idp, (cantidades.get(idp) || 0) + cant);
    }
    if (!cantidades.size) throw new Error('Agrega al menos un producto con cantidad');
    const items = [];
    for (const [idp, cant] of cantidades) {
      const p = await db.collection('productos').findOne({ _id: idp });
      if (!p) throw new Error('Producto inexistente');
      if (p.inventario && p.inventario.stock_actual < cant) {
        throw new Error(`Stock insuficiente de "${p.nombre}" (disponible: ${p.inventario.stock_actual})`);
      }
      items.push({ id_producto: p._id, producto: p.nombre, cantidad: cant, precio_unitario: p.pvp_sugerido, subtotal: +(p.pvp_sugerido * cant).toFixed(2) });
    }
    const tipoPago = String(req.body.tipo_pago || '').trim();
    if (!tipoPago) throw new Error('Selecciona el tipo de pago');
    // Descuento de stock condicional (atómico por producto); si alguno falla se revierten los anteriores.
    const descontados = [];
    for (const it of items) {
      const r = await db.collection('productos').updateOne(
        { _id: it.id_producto, $or: [{ inventario: null }, { 'inventario.stock_actual': { $gte: it.cantidad } }] },
        [{ $set: { inventario: { $cond: [{ $eq: ['$inventario', null] }, null, { $mergeObjects: ['$inventario', { stock_actual: { $subtract: ['$inventario.stock_actual', it.cantidad] } }] }] } } }]
      );
      if (!r.matchedCount) {
        for (const d of descontados) {
          await db.collection('productos').updateOne({ _id: d.id_producto, inventario: { $ne: null } }, { $inc: { 'inventario.stock_actual': d.cantidad } });
        }
        throw new Error(`Stock insuficiente de "${it.producto}"`);
      }
      descontados.push(it);
    }
    const venta = {
      _id: await nextId('ventas'),
      fecha: new Date(),
      tipo_pago: tipoPago.slice(0, 30),
      total: +items.reduce((s, x) => s + x.subtotal, 0).toFixed(2),
      cliente: cliente ? { _id: cliente._id, nombre: `${cliente.nombre} ${cliente.apellido}` } : null,
      empleado: empleado ? { _id: empleado._id, nombre: `${empleado.nombre} ${empleado.apellido}` } : null,
      items,
      registrada_por: req.usuario.correo,
    };
    await db.collection('ventas').insertOne(venta);
    res.redirect(`/ventas?msg=Venta%20%23${venta._id}%20registrada`);
  } catch (e) {
    res.status(400).render('venta_nueva', { ...(await datosForm()), error: e.message });
  }
});

module.exports = router;
