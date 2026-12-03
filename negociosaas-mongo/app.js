require('dotenv').config({ quiet: true });
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const { connect, client, getDb, DB_NAME } = require('./lib/db');
const { cargarUsuario } = require('./lib/auth');
const { tocar } = require('./lib/sesiones');
const { PERMISOS } = require('./lib/permisos');
const { iniciarProgramador } = require('./lib/backup');
const { estadoSistema } = require('./lib/estado');
const formato = require('./lib/formato');
const VERSION = require('./package.json').version;

const PORT = process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production';

function tokenValido(enviado, esperado) {
  if (typeof enviado !== 'string' || typeof esperado !== 'string' || enviado.length !== esperado.length) return false;
  return crypto.timingSafeEqual(Buffer.from(enviado), Buffer.from(esperado));
}
const SESSION_MINUTOS = Number(process.env.SESSION_MINUTOS || 30);
const SESSION_SECRET = process.env.SESSION_SECRET || (PROD ? null : 'dev-secret-cambiar');

async function main() {
  if (!SESSION_SECRET) throw new Error('Falta la variable SESSION_SECRET');
  await connect();
  // Permisos agregados en versiones nuevas: el admin siempre los tiene todos; el gerente recibe sistema:ver, rh:gestionar e inventario:ajustar.
  await getDb().collection('roles').updateOne({ _id: 'admin' }, { $addToSet: { permisos: { $each: Object.keys(PERMISOS) } } });
  await getDb().collection('roles').updateOne({ _id: 'gerente' }, { $addToSet: { permisos: { $each: ['sistema:ver', 'rh:gestionar', 'inventario:ajustar'] } } });

  const auto = process.env.BACKUP_AUTOMATICO ?? (PROD ? '1' : '0');
  if (auto === '1') iniciarProgramador();

  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.set('trust proxy', 1);
  app.locals.f = formato;
  app.locals.version = VERSION;
  // Los estáticos se cachean 1 día: la clave cambia en cada despliegue para que los teléfonos no mezclen HTML nuevo con CSS viejo.
  app.locals.asset = `${VERSION}-${(process.env.RENDER_GIT_COMMIT || Date.now().toString(36)).slice(0, 8)}`;

  app.use(express.urlencoded({ extended: false }));
  app.use('/public', express.static(path.join(__dirname, 'public'), { maxAge: PROD ? '1d' : 0 }));
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.use(require('./routes/backup').cron);

  app.use(
    session({
      name: 'negociosaas.sid',
      secret: SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      store: MongoStore.create({ client, dbName: DB_NAME, collectionName: 'sessions', ttl: SESSION_MINUTOS * 60 }),
      cookie: { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: SESSION_MINUTOS * 60 * 1000 },
    })
  );

  // Token anti-CSRF por sesión para todos los formularios POST.
  app.use((req, res, next) => {
    res.locals.usuario = null;
    res.locals.puede = () => false;
    res.locals.sistema = null;
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
    res.locals.csrf = req.session.csrf;
    res.locals.msg = req.query.msg || null;
    res.locals.ruta = req.path;
    // Las páginas llevan el token CSRF: no deben salir de caché ni restaurarse con el botón Atrás.
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST' && !tokenValido(req.body._csrf, req.session.csrf)) {
      // Formulario viejo (sesión expirada, pestaña restaurada o doble envío): se recupera en vez de mostrar un error sin salida.
      if (req.path === '/login') {
        req.session.csrf = res.locals.csrf = crypto.randomBytes(24).toString('hex');
        return res.status(403).render('login', {
          error: 'La página de acceso expiró. Escribe de nuevo tu contraseña.',
          correo: String(req.body.correo || '').trim(),
        });
      }
      if (!req.session.usuarioId) return res.redirect('/login?msg=' + encodeURIComponent('Tu sesión expiró. Inicia sesión de nuevo.'));
      return res.status(403).render('error', { titulo: 'Solicitud inválida', mensaje: 'El formulario expiró. Recarga la página e inténtalo de nuevo.' });
    }
    next();
  });

  app.use((req, res, next) => cargarUsuario(req, res, next).catch(next));
  app.use(async (req, res, next) => {
    res.locals.sistema = null;
    if (req.usuario) {
      tocar(req.session.sesionId).catch(() => {});
      res.locals.sistema = await estadoSistema().catch(() => null);
    }
    next();
  });

  app.use(require('./routes/auth'));
  app.use(require('./routes/principal'));
  app.use(require('./routes/catalogos'));
  app.use(require('./routes/ventas'));
  app.use(require('./routes/inventario'));
  app.use(require('./routes/admin'));
  app.use(require('./routes/backup'));

  app.use((req, res) => res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'La página no existe.' }));
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).render('error', { titulo: 'Error', mensaje: PROD ? 'Error interno del servidor.' : err.message });
  });

  app.listen(PORT, '0.0.0.0', () => console.log(`NEGOCIOSAAS escuchando en http://localhost:${PORT} (base ${DB_NAME})`));
}

main().catch((e) => {
  console.error('No se pudo iniciar:', e.message);
  if (/SSL|TLS|ServerSelection/i.test(e.name + e.message)) {
    console.error('Revisa en Atlas: Network Access con 0.0.0.0/0 y usuario/contraseña de MONGODB_URI.');
  }
  process.exit(1);
});
