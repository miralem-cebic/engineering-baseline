// Collections, validators and indexes for MongoDB with the official Node.js driver. ensureNotes is idempotent; run it
// at deploy or start-up. The comments name the rules each line serves.
import { MongoClient, type Db } from 'mongodb';

const uri = process.env['MONGODB_URI'];
if (uri === undefined) throw new Error('MONGODB_URI is not set');

// The URI comes from the environment (DB-009). mongodb+srv:// turns TLS on; certificate checks stay on (MONGO-006).
export const client = new MongoClient(uri, {
  timeoutMS: 5_000, // every operation gives up after five seconds (MONGO-004)
  retryWrites: true,
});

export interface Note {
  readonly owner: string;
  readonly title: string;
  readonly createdAt: Date;
}

// The server rejects documents that do not match, whoever writes them (MONGO-001).
const notesValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: ['owner', 'title', 'createdAt'],
    additionalProperties: false,
    properties: {
      _id: { bsonType: 'objectId' },
      owner: { bsonType: 'string', minLength: 1 },
      title: { bsonType: 'string', minLength: 1, maxLength: 200 },
      createdAt: { bsonType: 'date' },
    },
  },
};

export async function ensureNotes(db: Db): Promise<void> {
  const options = { validator: notesValidator, validationLevel: 'strict', validationAction: 'error' } as const;
  const exists = await db.listCollections({ name: 'notes' }, { nameOnly: true }).hasNext();
  if (exists) {
    await db.command({ collMod: 'notes', ...options });
  } else {
    await db.createCollection('notes', options);
  }
  // Indexes live in code, so every environment and every restore has them (MONGO-005).
  await db.collection<Note>('notes').createIndex({ owner: 1, createdAt: -1 });
}

// The filter is built from a typed value with an explicit $eq, never from a request object (MONGO-002).
export async function notesOf(db: Db, owner: string): Promise<Note[]> {
  return db
    .collection<Note>('notes')
    .find({ owner: { $eq: owner } }, { maxTimeMS: 2_000, limit: 100 })
    .toArray();
}
