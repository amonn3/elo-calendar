import { query } from '../lib/server/database.ts';
import { applySchema } from '../lib/server/schema.ts';
await applySchema(sql => query(sql));
console.log('Database schema is up to date.');
process.exit(0);
