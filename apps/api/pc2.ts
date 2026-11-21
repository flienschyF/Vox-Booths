import {readFileSync} from 'node:fs'
import {assertMigrationPolicy} from './db/migration-sql-policy'
try{assertMigrationPolicy('0012_x.sql',readFileSync(process.argv[2],'utf8'));console.log('policy OK')}catch(e:any){console.log('policy REJECT:',e.message)}
