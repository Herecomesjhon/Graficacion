const { getDb, nextId } = require('./db');

async function registrarInicio(req, usuario) {
  const id = await nextId('sesiones');
  await getDb().collection('sesiones').insertOne({
    _id: id,
    id_usuario: usuario._id,
    correo: usuario.correo,
    fecha_inicio: new Date(),
    fecha_fin: null,
    ultima_actividad: new Date(),
    ip: req.ip,
    user_agent: req.get('user-agent') || '',
    sid: req.sessionID,
    activa: true,
    motivo_fin: null,
  });
  return id;
}

async function registrarFin(sesionId, motivo) {
  if (!sesionId) return;
  await getDb().collection('sesiones').updateOne(
    { _id: sesionId, activa: true },
    { $set: { activa: false, fecha_fin: new Date(), motivo_fin: motivo } }
  );
}

async function tocar(sesionId) {
  if (!sesionId) return;
  await getDb().collection('sesiones').updateOne({ _id: sesionId }, { $set: { ultima_actividad: new Date() } });
}

// Marca como expiradas las sesiones de la bitácora cuyo sid ya no existe en el store.
async function sincronizarExpiradas() {
  const db = getDb();
  const activas = await db.collection('sesiones').find({ activa: true, sid: { $ne: null } }).project({ sid: 1, ultima_actividad: 1 }).toArray();
  if (!activas.length) return;
  const vivos = new Set(
    (await db.collection('sessions').find({ _id: { $in: activas.map((s) => s.sid) }, expires: { $gt: new Date() } }).project({ _id: 1 }).toArray()).map((s) => s._id)
  );
  const muertas = activas.filter((s) => !vivos.has(s.sid));
  for (const s of muertas) {
    await db.collection('sesiones').updateOne(
      { _id: s._id },
      { $set: { activa: false, fecha_fin: s.ultima_actividad || new Date(), motivo_fin: 'expirada' } }
    );
  }
}

// Cierra la sesión en la bitácora. La bitácora manda: cargarUsuario expulsa en la siguiente petición
// cualquier sesión cuyo registro ya no esté activo (y entonces destruye su documento en `sessions`).
// No se borra aquí del store para que esa petición todavía sepa quién era y pueda mostrarle el motivo.
async function cerrarSesion(s, motivo) {
  await registrarFin(s._id, motivo);
}

async function cerrarSesionesDeUsuario(idUsuario, motivo, { excepto = null } = {}) {
  const activas = await getDb().collection('sesiones').find({ id_usuario: idUsuario, activa: true, _id: { $ne: excepto } }).toArray();
  for (const s of activas) await cerrarSesion(s, motivo);
  return activas.length;
}

module.exports = { registrarInicio, registrarFin, tocar, sincronizarExpiradas, cerrarSesion, cerrarSesionesDeUsuario };
