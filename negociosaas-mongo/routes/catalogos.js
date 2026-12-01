const express = require('express');
const { getDb, nextId } = require('../lib/db');
const { requirePermiso } = require('../lib/auth');
const { ENTIDADES, parseCampo } = require('../lib/entidades');

const router = express.Router();

router.param('entidad', (req, res, next, entidad) => {
  if (!Object.hasOwn(ENTIDADES, entidad)) {
    return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Catálogo inexistente.' });
  }
  req.entidad = { clave: entidad, ...ENTIDADES[entidad] };
  next();
});

async function opcionesRef(entidad) {
  const ops = {};
  for (const c of entidad.campos.filter((x) => x.tipo === 'ref')) {
    ops[c.name] = await getDb().collection(c.ref).find().project({ nombre: 1 }).sort({ nombre: 1 }).toArray();
  }
  return ops;
}

async function leerFormulario(entidad, body) {
  const doc = {};
  for (const c of entidad.campos) {
    const v = parseCampo(c, body[c.name]);
    if (c.requerido && (v === null || v === '')) throw new Error(`"${c.label}" es obligatorio`);
    doc[c.name] = v;
    if (c.tipo === 'ref' && c.copia) {
      const ref = v === null ? null : await getDb().collection(c.ref).findOne({ _id: v });
      if (v !== null && !ref) throw new Error(`"${c.label}" no existe`);
      doc[c.copia] = ref ? ref.nombre : null;
    }
  }
  return doc;
}

router.get('/c/:entidad', requirePermiso('catalogos:ver'), async (req, res) => {
  const q = String(req.query.q || '').trim();
  const filtro = q ? { nombre: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } } : {};
  const docs = await getDb().collection(req.entidad.clave).find(filtro).sort({ _id: 1 }).toArray();
  res.render('lista', { entidad: req.entidad, docs, q });
});

router.get('/c/:entidad/nuevo', requirePermiso('catalogos:editar'), async (req, res) => {
  res.render('form', { entidad: req.entidad, doc: {}, error: null, opciones: await opcionesRef(req.entidad) });
});

router.post('/c/:entidad/nuevo', requirePermiso('catalogos:editar'), async (req, res) => {
  try {
    const doc = await leerFormulario(req.entidad, req.body);
    doc._id = await nextId(req.entidad.clave);
    await getDb().collection(req.entidad.clave).insertOne(doc);
    res.redirect(`/c/${req.entidad.clave}?msg=Registro%20creado`);
  } catch (e) {
    res.status(400).render('form', { entidad: req.entidad, doc: req.body, error: e.message, opciones: await opcionesRef(req.entidad) });
  }
});

router.get('/c/:entidad/:id/editar', requirePermiso('catalogos:editar'), async (req, res) => {
  const doc = await getDb().collection(req.entidad.clave).findOne({ _id: Number(req.params.id) });
  if (!doc) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Registro inexistente.' });
  res.render('form', { entidad: req.entidad, doc, error: null, opciones: await opcionesRef(req.entidad) });
});

router.post('/c/:entidad/:id/editar', requirePermiso('catalogos:editar'), async (req, res) => {
  const _id = Number(req.params.id);
  try {
    const doc = await leerFormulario(req.entidad, req.body);
    await getDb().collection(req.entidad.clave).updateOne({ _id }, { $set: doc });
    res.redirect(`/c/${req.entidad.clave}?msg=Registro%20actualizado`);
  } catch (e) {
    res.status(400).render('form', { entidad: req.entidad, doc: { ...req.body, _id }, error: e.message, opciones: await opcionesRef(req.entidad) });
  }
});

router.post('/c/:entidad/:id/eliminar', requirePermiso('catalogos:editar'), async (req, res) => {
  await getDb().collection(req.entidad.clave).deleteOne({ _id: Number(req.params.id) });
  res.redirect(`/c/${req.entidad.clave}?msg=Registro%20eliminado`);
});

module.exports = router;
