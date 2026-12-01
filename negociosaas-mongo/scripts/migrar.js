#!/usr/bin/env node
// Migración NEGOCIOSAAS: PostgreSQL (relacional) -> MongoDB (documentos).
// Uso: PG_URL=postgres://... MONGODB_URI=mongodb+srv://... node scripts/migrar.js
require('dotenv').config({ quiet: true });
const { Client, types } = require('pg');
const bcrypt = require('bcryptjs');
const { MongoClient } = require('mongodb');
const { ROLES_DEFAULT } = require('../lib/permisos');

const PG_URL = process.env.PG_URL || 'postgres://postgres:postgres@127.0.0.1:5432/NEGOCIOSAAS';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/negociosaas';
const DB_NAME = process.env.MONGODB_DB || 'negociosaas';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Negocio123!';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@negociosaas.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin123!';

// numeric -> Number, date -> Date (medianoche UTC), timestamp sin zona -> hora de México (UTC-6, sin horario de verano).
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
types.setTypeParser(1082, (v) => (v === null ? null : new Date(`${v}T00:00:00Z`)));
types.setTypeParser(1114, (v) => (v === null ? null : new Date(`${v.replace(' ', 'T')}-06:00`)));

const COLECCIONES_DESTINO = [
  'negocios', 'categorias', 'productos', 'clientes', 'empleados', 'proveedores',
  'insumos', 'pedidos_insumo', 'ventas', 'usuarios', 'roles', 'sesiones', 'contadores',
];

const groupBy = (filas, campo) => {
  const m = new Map();
  for (const f of filas) {
    if (!m.has(f[campo])) m.set(f[campo], []);
    m.get(f[campo]).push(f);
  }
  return m;
};
const sin = (obj, ...campos) => {
  const o = { ...obj };
  for (const c of campos) delete o[c];
  return o;
};
const nombreCompleto = (p) => (p ? `${p.nombre} ${p.apellido}` : null);

async function main() {
  const inicio = new Date();
  const pg = new Client({ connectionString: PG_URL });
  await pg.connect();
  const mongo = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 20000 });
  await mongo.connect();
  const db = mongo.db(DB_NAME);
  console.log(`PostgreSQL: ${PG_URL.replace(/:[^:@/]+@/, ':****@')}`);
  console.log(`MongoDB:    ${MONGODB_URI.replace(/:[^:@/]+@/, ':****@')} (base "${DB_NAME}")`);

  // 1) Extraer todas las tablas del esquema public.
  const { rows: tablas } = await pg.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
  );
  const T = {};
  for (const { tablename } of tablas) {
    T[tablename] = (await pg.query(`SELECT * FROM public."${tablename}"`)).rows;
  }
  const filasOrigen = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.length]));
  console.log('Filas en PostgreSQL:', filasOrigen);

  const porId = (tabla, pk) => new Map((T[tabla] || []).map((r) => [r[pk], r]));
  const categorias = porId('categoria', 'id_categoria');
  const clientes = porId('cliente', 'id_cliente');
  const empleados = porId('empleado', 'id_empleado');
  const proveedores = porId('proveedor', 'id_proveedor');
  const productos = porId('producto', 'id_producto');
  const inventario = porId('inventario', 'id_producto');
  const recetasPorProducto = groupBy(T.receta || [], 'id_producto');
  const asistPorEmpleado = groupBy(T.asistencia || [], 'id_empleado');
  const evalPorEmpleado = groupBy(T.evaluacion || [], 'id_empleado');
  const detallePorVenta = groupBy(T.detalle_venta || [], 'id_venta');

  // 2) Transformar: PK -> _id, tablas hijas 1:N incrustadas, referencias con datos desnormalizados.
  const docs = {};
  docs.negocios = (T.negocio || []).map((r) => ({ _id: r.id_negocio, ...sin(r, 'id_negocio') }));
  docs.categorias = (T.categoria || []).map((r) => ({ _id: r.id_categoria, nombre: r.nombre }));
  docs.proveedores = (T.proveedor || []).map((r) => ({ _id: r.id_proveedor, ...sin(r, 'id_proveedor') }));
  docs.clientes = (T.cliente || []).map((r) => ({ _id: r.id_cliente, ...sin(r, 'id_cliente') }));

  docs.productos = (T.producto || []).map((r) => {
    const inv = inventario.get(r.id_producto);
    const cat = categorias.get(r.id_categoria);
    return {
      _id: r.id_producto,
      nombre: r.nombre,
      id_categoria: r.id_categoria,
      categoria: cat ? cat.nombre : null,
      costo_produccion: r.costo_produccion,
      pvp_sugerido: r.pvp_sugerido,
      en_seguimiento: r.en_seguimiento,
      inventario: inv ? sin(inv, 'id_producto') : null,
      recetas: (recetasPorProducto.get(r.id_producto) || []).map((x) => sin(x, 'id_producto')),
    };
  });

  docs.empleados = (T.empleado || []).map((r) => ({
    _id: r.id_empleado,
    ...sin(r, 'id_empleado'),
    asistencias: (asistPorEmpleado.get(r.id_empleado) || []).map((x) => sin(x, 'id_empleado')),
    evaluaciones: (evalPorEmpleado.get(r.id_empleado) || []).map((x) => sin(x, 'id_empleado')),
  }));

  docs.insumos = (T.insumo || []).map((r) => ({
    _id: r.id_insumo,
    ...sin(r, 'id_insumo'),
    proveedor: proveedores.get(r.id_proveedor)?.nombre ?? null,
  }));
  docs.pedidos_insumo = (T.pedido_insumo || []).map((r) => ({
    _id: r.id_pedido,
    ...sin(r, 'id_pedido'),
    proveedor: proveedores.get(r.id_proveedor)?.nombre ?? null,
  }));

  docs.ventas = (T.venta || []).map((r) => ({
    _id: r.id_venta,
    fecha: r.fecha,
    tipo_pago: r.tipo_pago,
    total: r.total,
    cliente: r.id_cliente ? { _id: r.id_cliente, nombre: nombreCompleto(clientes.get(r.id_cliente)) } : null,
    empleado: r.id_empleado ? { _id: r.id_empleado, nombre: nombreCompleto(empleados.get(r.id_empleado)) } : null,
    items: (detallePorVenta.get(r.id_venta) || []).map((d) => ({
      id_producto: d.id_producto,
      producto: productos.get(d.id_producto)?.nombre ?? null,
      precio_unitario: d.precio_unitario,
      subtotal: d.subtotal,
    })),
  }));

  // Usuarios: los hashes del origen son de ejemplo (no son bcrypt), se re-hashea una contraseña demo.
  // El origen no tiene roles: usuario 1 = admin, primer usuario de cada negocio = gerente, resto = empleado.
  const demoHash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const gerentes = new Set();
  const usuariosOrden = [...(T.usuario || [])].sort((a, b) => a.id_usuario - b.id_usuario);
  docs.usuarios = usuariosOrden.map((r) => {
    let rol = 'empleado';
    if (r.id_usuario === 1) rol = 'admin';
    else if (!gerentes.has(r.id_negocio)) {
      rol = 'gerente';
      gerentes.add(r.id_negocio);
    }
    if (r.id_usuario === 1) gerentes.add(r.id_negocio);
    return {
      _id: r.id_usuario,
      correo: r.correo.toLowerCase(),
      nombre: nombreCompleto(empleados.get(r.id_empleado)) || r.correo,
      id_negocio: r.id_negocio,
      id_empleado: r.id_empleado,
      passwordHash: demoHash,
      rol,
      activo: true,
      fecha_registro: r.fecha_registro,
      origen: 'postgresql',
    };
  });
  const maxUsuario = Math.max(0, ...docs.usuarios.map((u) => u._id));
  if (!docs.usuarios.some((u) => u.correo === ADMIN_EMAIL)) {
    docs.usuarios.push({
      _id: maxUsuario + 1,
      correo: ADMIN_EMAIL,
      nombre: 'Administrador del sistema',
      id_negocio: null,
      id_empleado: null,
      passwordHash: bcrypt.hashSync(ADMIN_PASSWORD, 10),
      rol: 'admin',
      activo: true,
      fecha_registro: new Date(),
      origen: 'sistema',
    });
  }

  docs.sesiones = (T.sesion || []).map((r) => ({
    _id: r.id_sesion,
    id_usuario: r.id_usuario,
    correo: docs.usuarios.find((u) => u._id === r.id_usuario)?.correo ?? null,
    fecha_inicio: r.fecha_inicio,
    fecha_fin: null,
    ultima_actividad: r.fecha_inicio,
    ip: null,
    user_agent: null,
    sid: null,
    activa: false,
    motivo_fin: 'migrada',
  }));

  docs.roles = ROLES_DEFAULT;

  // 3) Cargar (reemplaza colecciones destino; conserva historial de backups y migraciones).
  const existentes = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const c of COLECCIONES_DESTINO) if (existentes.has(c)) await db.collection(c).drop();
  for (const [col, arr] of Object.entries(docs)) {
    if (arr.length) await db.collection(col).insertMany(arr);
  }
  const contadores = Object.entries(docs)
    .filter(([col]) => col !== 'roles')
    .map(([col, arr]) => ({ _id: col, seq: Math.max(0, ...arr.map((d) => d._id)) }));
  await db.collection('contadores').insertMany(contadores);

  await db.collection('usuarios').createIndex({ correo: 1 }, { unique: true });
  await db.collection('ventas').createIndex({ fecha: -1 });
  await db.collection('ventas').createIndex({ 'cliente._id': 1 });
  await db.collection('productos').createIndex({ id_categoria: 1 });
  await db.collection('insumos').createIndex({ id_proveedor: 1 });
  await db.collection('sesiones').createIndex({ id_usuario: 1, fecha_inicio: -1 });
  await db.collection('sesiones').createIndex({ activa: 1 });

  // 4) Verificación: filas de origen vs documentos / subdocumentos en destino.
  const contar = (col) => db.collection(col).countDocuments();
  const contarSub = async (col, campo) =>
    (await db.collection(col).aggregate([{ $group: { _id: null, n: { $sum: { $size: { $ifNull: [`$${campo}`, []] } } } } }]).toArray())[0]?.n ?? 0;
  const contarSubObj = (col, campo) => db.collection(col).countDocuments({ [campo]: { $ne: null } });
  const destino = {
    negocio: ['negocios', await contar('negocios')],
    categoria: ['categorias', await contar('categorias')],
    cliente: ['clientes', await contar('clientes')],
    proveedor: ['proveedores', await contar('proveedores')],
    producto: ['productos', await contar('productos')],
    inventario: ['productos.inventario (incrustado)', await contarSubObj('productos', 'inventario')],
    receta: ['productos.recetas[] (incrustado)', await contarSub('productos', 'recetas')],
    empleado: ['empleados', await contar('empleados')],
    asistencia: ['empleados.asistencias[] (incrustado)', await contarSub('empleados', 'asistencias')],
    evaluacion: ['empleados.evaluaciones[] (incrustado)', await contarSub('empleados', 'evaluaciones')],
    insumo: ['insumos', await contar('insumos')],
    pedido_insumo: ['pedidos_insumo', await contar('pedidos_insumo')],
    venta: ['ventas', await contar('ventas')],
    detalle_venta: ['ventas.items[] (incrustado)', await contarSub('ventas', 'items')],
    usuario: ['usuarios', await db.collection('usuarios').countDocuments({ origen: 'postgresql' })],
    sesion: ['sesiones', await contar('sesiones')],
  };
  const tablasResumen = Object.keys(filasOrigen).map((t) => {
    const [dest, n] = destino[t] || ['(sin mapeo)', 0];
    return { tabla: t, filas_pg: filasOrigen[t], destino: dest, docs_mongo: n, ok: filasOrigen[t] === n };
  });
  console.table(tablasResumen);
  const ok = tablasResumen.every((t) => t.ok);

  await db.collection('migraciones').insertOne({
    fecha: inicio,
    duracion_ms: Date.now() - inicio.getTime(),
    origen: 'PostgreSQL NEGOCIOSAAS',
    destino: `MongoDB ${DB_NAME}`,
    tablas: tablasResumen,
    ok,
  });

  await pg.end();
  await mongo.close();
  console.log(ok ? 'Migración completada y verificada.' : 'Migración terminó con diferencias de conteo.');
  console.log(`Usuarios migrados: contraseña demo "${DEMO_PASSWORD}". Admin: ${ADMIN_EMAIL}`);
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error('Error en la migración:', e);
  process.exit(1);
});
