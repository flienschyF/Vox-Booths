import { sql } from '../src/lib/db'
const schema = await Bun.file(new URL('./schema.sql', import.meta.url)).text()
await sql.unsafe(schema)
console.log('Schema is up to date.')
process.exit(0)
