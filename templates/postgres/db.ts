// Connection setup for PostgreSQL with node-postgres (pg). Copy and adapt; the comments name the rules each line serves.
import pg from 'pg';

const connectionString = process.env['DATABASE_URL'];
if (connectionString === undefined) throw new Error('DATABASE_URL is not set');

// One pool per process. The URL comes from the environment and holds no password in the repository (DB-009).
// node-postgres lets an sslmode in the URL override the ssl object below, so leave sslmode out of DATABASE_URL or
// set it to verify-full there.
export const pool = new pg.Pool({
  connectionString,
  // Verify the server certificate and host name (PG-001). Add `ca` when the provider signs with a private CA.
  ssl: { rejectUnauthorized: true },
  // Statement and idle-transaction limits are role defaults in roles.sql, so they hold for every client (PG-002, PG-003).
  max: 10,
});

export interface Note {
  readonly id: string;
  readonly title: string;
}

// Values travel as parameters, never inside the SQL text (DB-008).
export async function notesOf(owner: string): Promise<readonly Note[]> {
  const result = await pool.query<Note>('SELECT id, title FROM public.notes WHERE owner = $1 LIMIT 100', [owner]);
  return result.rows;
}
