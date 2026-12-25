/**
 * Boots a local embedded PostgreSQL cluster for sandbox development/preview.
 * Production uses Neon PostgreSQL via DATABASE_URL — this is dev-only.
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';

const DATA_DIR = '/home/z/my-project/data/pgdata';
const PORT = 5433;
const DB = 'adnan_ff';
const USER = 'adnan';
const PASS = 'adnan';

const firstTime = !fs.existsSync(DATA_DIR);

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: USER,
  password: PASS,
  port: PORT,
  persistent: true
});

if (firstTime) {
  await pg.initialise();
}
await pg.start();

// Ensure the app database exists
const client = pg.getPgClient('postgres');
await client.connect();
const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB]);
if (res.rowCount === 0) {
  await pg.createDatabase(DB);
}
await client.end();

console.log(`POSTGRES READY on port ${PORT}, db=${DB}, user=${USER}`);
process.exit(0);
