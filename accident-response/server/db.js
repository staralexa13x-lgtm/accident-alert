// MongoDB persistence when MONGO_URI is set; otherwise memory only.
import { MongoClient } from 'mongodb';
let db;
export async function load(users, incidents) {
  if (!process.env.MONGO_URI) return console.log('No MONGO_URI: data is lost on restart');
  db = (await MongoClient.connect(process.env.MONGO_URI)).db();
  for (const { _id, ...u } of await db.collection('users').find().toArray()) users[_id] = u;
  for (const { _id, ...i } of await db.collection('incidents').find().sort({ _id: -1 }).toArray()) incidents.push(i);
}
export async function save(users, incidents) {
  if (!db) return;
  const put = (name, _id, doc) => db.collection(name).replaceOne({ _id }, doc, { upsert: true });
  await Promise.all([...Object.entries(users).map(([k, u]) => put('users', k, u)), ...incidents.map(i => put('incidents', i.id, i))]);
}
