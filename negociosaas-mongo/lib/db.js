const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/negociosaas';
const DB_NAME = process.env.MONGODB_DB || 'negociosaas';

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
