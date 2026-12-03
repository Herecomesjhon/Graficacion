# NEGOCIOSAAS · PostgreSQL → MongoDB

Sistema web para la base de datos **NEGOCIOSAAS**, migrada de PostgreSQL (relacional) a MongoDB (no relacional) y alojada en la nube (MongoDB Atlas + Render).

| Requisito | Dónde está |
|---|---|
| 1. Control de acceso (roles/permisos) | RBAC: colección `roles` con permisos; middleware `requirePermiso()` en cada ruta (`lib/auth.js`); pantalla **Seguridad → Roles y permisos** (matriz editable) y **Usuarios** (crear, cambiar rol, desactivar, cambiar contraseña). |
| 2. Control de sesiones | Login/logout con contraseñas bcrypt; sesiones guardadas en MongoDB (`sessions`, expiran tras 30 min de inactividad); bitácora `sesiones` (inicio, fin, última actividad, IP, navegador, motivo: logout / expirada / cerrada por admin); bloqueo tras 5 intentos fallidos (`intentos_login`); pantalla **Seguridad → Sesiones** con botón **Forzar cierre**. |
| 3. Migración PostgreSQL → MongoDB | `scripts/migrar.js` (ver abajo). Resultado verificado guardado en la colección `migraciones` y visible en el panel de inicio. |
| 4. Botón de respaldo | Menú **Administración → Respaldos → Generar respaldo ahora**: descarga un `.zip` con cada colección en Extended JSON + `manifiesto.json`. Además hay **respaldos automáticos cada 8 horas** (ver abajo). Los `.zip` se guardan en Atlas (GridFS `respaldos`) y el historial en `backups`. |
| 5. En la nube | Base en MongoDB Atlas (M0 gratis), app en Render (plan gratis). Configuración solo por variables de entorno. |

## Modelo de datos (relacional → documentos)

Las 16 tablas de PostgreSQL quedan en 11 colecciones. Las tablas hijas 1:N se **incrustan** en su documento padre y las referencias guardan una copia del nombre (desnormalización) para no necesitar JOINs:

| PostgreSQL | MongoDB |
|---|---|
| `venta` + `detalle_venta` | `ventas` con `items[]`, `cliente{_id,nombre}`, `empleado{_id,nombre}` |
| `producto` + `inventario` + `receta` | `productos` con `inventario{}` y `recetas[]`, más el nombre de la `categoria` |
| `empleado` + `asistencia` + `evaluacion` | `empleados` con `asistencias[]` y `evaluaciones[]` |
| `insumo`, `pedido_insumo` | `insumos`, `pedidos_insumo` (referencia `id_proveedor` + nombre del proveedor) |
| `categoria`, `cliente`, `proveedor`, `negocio` | colecciones homónimas en plural |
| `usuario` | `usuarios` (+ `rol`, `activo`, contraseña bcrypt) |
| `sesion` | `sesiones` (bitácora ampliada) |
| *(nuevo)* | `roles`, `sessions`, `intentos_login`, `backups` + GridFS `respaldos`, `locks`, `movimientos_inventario`, `migraciones`, `contadores` |

Las llaves primarias originales se conservan como `_id` (enteros), así que los ids de PostgreSQL siguen siendo válidos.

Notas sobre los datos de origen:
- Los valores de `usuario.contrasena_hash` del dump son textos de ejemplo (`hash12345abcde`), no hashes reales. La migración asigna a todos los usuarios migrados la contraseña demo `Negocio123!` (variable `DEMO_PASSWORD`), guardada con bcrypt.
- El origen no tiene roles. Regla aplicada: usuario 1 = **admin**, el primer usuario de cada negocio = **gerente**, el resto = **empleado**. Además se crea `admin@negociosaas.com` / `Admin123!`.
- `empleado.id_departamento` y `negocio.id_plan` apuntan a tablas que no vienen en el dump; se conservan como campos.
- `detalle_venta` no tiene cantidad (subtotal = precio unitario). Las ventas nuevas sí guardan `cantidad` y descuentan stock.

## Usuarios de prueba

| Correo | Contraseña | Rol |
|---|---|---|
| admin@negociosaas.com | Admin123! | Administrador |
| roberto@empresa.com | Negocio123! | Administrador |
| diana@empresa.com | Negocio123! | Gerente |
| hugo@empresa.com | Negocio123! | Empleado |

Cambia estas contraseñas desde **Seguridad → Usuarios** después de la presentación.

## Correr en local

Requisitos: Node 20+ y MongoDB (local o Atlas).

```bash
cd negociosaas-mongo
npm install
cp .env.example .env        # y edita MONGODB_URI / PG_URL
npm run migrar              # PostgreSQL -> MongoDB (requiere PG_URL)
npm start                   # http://localhost:3000
```

## Migración

```bash
PG_URL="postgres://postgres:CONTRASENA@localhost:5432/NEGOCIOSAAS" \
MONGODB_URI="mongodb+srv://..." \
npm run migrar
```

El script:
1. Lee todas las tablas del esquema `public` de PostgreSQL.
2. Transforma: PK → `_id`, tablas hijas incrustadas, tipos convertidos (`numeric` → número, `date`/`timestamp` → `Date`).
3. Reemplaza las colecciones destino (es re-ejecutable) y crea índices (correo único, fechas, referencias).
4. Verifica filas de cada tabla contra documentos/subdocumentos en MongoDB, imprime la tabla y la guarda en `migraciones`.

Si solo tienes el archivo del respaldo (`NegocioSaas.sql`, formato custom de `pg_dump`), primero restáuralo:

```bash
createdb -U postgres NEGOCIOSAAS
pg_restore -U postgres -d NEGOCIOSAAS --no-owner NegocioSaas.sql
```

## Despliegue en la nube (Atlas + Render)

### 1. MongoDB Atlas
1. **Security → Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`). Render gratis no tiene IP fija, así que es necesario.
2. **Database Access**: usuario con rol *Read and write to any database*.
3. **Connect → Drivers**: copia la cadena `mongodb+srv://...` y agrega `/negociosaas` antes del `?`.
4. Ejecuta la migración una vez hacia Atlas (sección anterior) con esa `MONGODB_URI`.

### 2. Render
1. Entra a [render.com](https://render.com) con tu cuenta de GitHub.
2. **New → Blueprint** → elige el repositorio. Render lee `render.yaml` de la raíz (servicio `negociosaas-mongo`, carpeta `negociosaas-mongo/`).
3. Te pedirá **MONGODB_URI**: pega la cadena de Atlas. `SESSION_SECRET` se genera solo.
4. **Apply**. Al terminar, abre la URL `https://negociosaas-mongo-XXXX.onrender.com` e inicia sesión.

Alternativa manual (sin Blueprint): **New → Web Service**, Root Directory `negociosaas-mongo`, Build `npm ci`, Start `npm start`, variables `MONGODB_URI`, `SESSION_SECRET` (texto largo aleatorio), `NODE_ENV=production`.

> El plan gratis se duerme tras 15 min sin visitas; el primer acceso tarda ~1 minuto. Ábrelo antes de presentar.

### Errores comunes en Render
- **`bad auth : authentication failed`**: usuario o contraseña de `MONGODB_URI` incorrectos. Copia la cadena de Atlas y reemplaza `<db_password>` (incluidos los signos `< >`) por la contraseña real del usuario de **Database Access**, no la de tu cuenta de Atlas. Si la contraseña tiene `@ : / ? # %`, codifícala (p. ej. `@` → `%40`) o cámbiala en Atlas por una solo alfanumérica. Guarda en **Environment** y luego **Manual Deploy → Deploy latest commit**.
- **`SSL ... alert internal error` / `ServerSelection`**: falta `0.0.0.0/0` en Atlas → Network Access.

## Inventario

**Operación → Inventario** (`/inventario`) muestra el stock de cada producto (`productos.inventario.stock_actual`) frente a su mínimo. Con el permiso `inventario:ajustar` (admin y gerente) cada fila tiene **Agregar**: suma la cantidad con `$inc` (atómico, igual que el descuento de las ventas) y registra la entrada en `movimientos_inventario` (cantidad, stock anterior → resultante, nota, usuario). Todas las escrituras van a MongoDB (`MONGODB_URI`); PostgreSQL solo se lee una vez en `scripts/migrar.js`.

## Fechas y zona horaria

MongoDB guarda todas las fechas en UTC (`ISODate`), por eso Atlas las muestra en UTC. La aplicación las muestra en la hora del centro de México (`America/Mexico_City`, la de Michoacán; UTC−6 sin horario de verano). Las fechas de calendario que vienen de columnas `date` de PostgreSQL (contratación, asistencia, evaluaciones…) se guardan a medianoche UTC y se muestran tal cual, sin recorrerse un día. Los instantes (ventas, bajas/altas, sesiones, respaldos, entradas de inventario) se convierten a la hora de México. Ver `lib/formato.js`.

## Cierre de sesión al desactivar o restablecer contraseña

Desactivar un usuario o restablecer su contraseña cierra de inmediato todas sus sesiones, igual que **Forzar cierre**. En cada petición, `cargarUsuario` revisa que la cuenta siga activa y que la sesión siga abierta en la bitácora `sesiones`; si no, la destruye y manda al login con el motivo. Un cambio de rol no cierra la sesión porque los permisos se recargan en cada petición.

## Respaldos automáticos (cada 8 horas)

- Cada respaldo (manual o automático) se sube a **GridFS** (`respaldos.files` / `respaldos.chunks`) dentro de Atlas, así que sobrevive a reinicios de Render (su disco es efímero). Se descarga desde **Respaldos → Historial**.
- Con `NODE_ENV=production` el servidor revisa cada 15 min si el último automático tiene más de `BACKUP_INTERVALO_HORAS` y, si toca, genera uno (`tipo: automatico`). Un candado en la colección `locks` evita duplicados si hay varias instancias.
- Se conservan los últimos `BACKUP_RETENCION` archivos automáticos; los anteriores se borran de GridFS y quedan en el historial como *Depurado*.
- La pantalla **Respaldos** muestra el último automático, la próxima ejecución y el estado del programador; **Estado del sistema** resume base de datos, servidor, migración y respaldos.

Render gratis se duerme sin visitas, así que el temporizador solo corre mientras la instancia está despierta. Para garantizar las 8 h, configura un cron externo (p. ej. [cron-job.org](https://cron-job.org), gratis) que también la despierta:

| Campo | Valor |
|---|---|
| URL | `https://negociosaas-mongo.onrender.com/cron/backup` |
| Horario | cada 8 horas (o cada hora: la ruta solo respalda si ya pasaron 8 h) |
| Encabezado | `Authorization: Bearer <CRON_SECRET>` |

Respuesta: `{"ok":true,"ejecutado":true,...}` o `{"ok":true,"ejecutado":false,"motivo":"aún no toca"}`. `?forzar=1` respalda aunque no toque. Sin `CRON_SECRET` la ruta responde 404. El valor está en Render → **Environment** → `CRON_SECRET` (el Blueprint lo genera).

| Variable | Default | Uso |
|---|---|---|
| `BACKUP_AUTOMATICO` | `1` en producción, `0` en local | Activa el temporizador interno |
| `BACKUP_INTERVALO_HORAS` | `8` | Frecuencia |
| `BACKUP_RETENCION` | `10` | Automáticos que se conservan |
| `CRON_SECRET` | *(vacío)* | Habilita `/cron/backup` |

## Restaurar un respaldo

Descomprime el `.zip` y por cada colección:

```bash
mongoimport --uri "$MONGODB_URI" --collection ventas --jsonArray --drop --file ventas.json
```

## Estructura

```
app.js                 servidor Express, sesiones, CSRF
lib/auth.js            carga de usuario + requireLogin / requirePermiso
lib/permisos.js        catálogo de permisos y roles por defecto
lib/sesiones.js        bitácora de sesiones
lib/entidades.js       definición de catálogos (CRUD genérico)
lib/backup.js          respaldos (zip EJSON, GridFS, retención, programador)
lib/estado.js          estado del sistema (Atlas, Render, migración, respaldos)
routes/                auth, inicio, catálogos, ventas, inventario (entradas de stock), admin (usuarios/roles/sesiones), backup
scripts/migrar.js      migración PostgreSQL -> MongoDB
views/                 plantillas EJS + Bootstrap
```
