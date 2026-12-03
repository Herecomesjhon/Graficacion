const { MongoClient } = require('mongodb');

// Tolera valores pegados con comillas, espacios o con el prefijo "MONGODB_URI=".
const limpiar = (v) => (v || '').trim().replace(/^MONGODB_URI\s*=\s*/, '').replace(/^["']|["']$/g, '').trim();

const MONGODB_URI = limpiar(process.env.MONGODB_URI) || 'mongodb://127.0.0.1:27017/negociosaas';
const DB_NAME = limpiar(process.env.MONGODB_DB) || 'negociosaas';

if (!/^mongodb(\+srv)?:\/\//.test(MONGODB_URI)) {
  console.error('MONGODB_URI inválida: debe empezar con mongodb+srv:// o mongodb://');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && !process.env.MONGODB_URI) {
  console.error('Falta la variable MONGODB_URI (cadena de conexión de MongoDB Atlas).');
  process.exit(1);
}

const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
let db;

async function connect() {
  if (!db) {
    await client.connect();
    db = client.db(DB_NAME);
  }
  return db;
}

function getDb() {
  if (!db) throw new Error('MongoDB no conectado');
  return db;
}

// Ids enteros secuenciales para conservar los ids originales de PostgreSQL.
async function nextId(coleccion) {
  const r = await getDb().collection('contadores').findOneAndUpdate(
    { _id: coleccion },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return r.seq;
}

module.exports = { client, connect, getDb, nextId, MONGODB_URI, DB_NAME };
