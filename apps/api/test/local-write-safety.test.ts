// Offline tests: injected clients only; no env/db/auth runtime module is imported.
import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { assertLocalWriteTarget, recreateLocalTestDatabase, withLocalDatabaseWrite, LocalDatabaseWriteError } from '../db/local-write-safety'
import { main as seedMain } from '../db/seed'
import { main as migrateMain } from '../db/migrate'

function localEnvironment(database = 'voxbazaar_test', host = '127.0.0.1') {
  const url = new URL('postgresql://' + host + '/' + database)
  url.username = 'local_test_operator'; url.password = randomBytes(32).toString('hex')
  return { NODE_ENV: 'test', DATABASE_URL: url.toString(), VOXBAZAAR_ALLOW_LOCAL_DATABASE_WRITE: '1', VOXBAZAAR_ALLOW_LOCAL_DATABASE_RESET: '1' }
}
function fakeAdmin(state: 'absent' | 'foreign' | 'owned', address = '127.0.0.1') {
  const writes: string[] = []; let closed = false
  const client: any = {
    unsafe: async (query: string) => {
      if (query.startsWith('select current_database()')) return [{ database: 'postgres', address }]
      if (query.startsWith('select d.oid')) return state === 'absent' ? [] : [{ oid: 1, owned: state === 'owned' }]
      writes.push(query.split(' ').slice(0, 2).join(' ')); return []
    },
    close: async () => { closed = true },
  }
  return { client, writes, closed: () => closed }
}

describe('seed/migration/reset refusal before a SQL factory can be called', () => {
  for (const mode of ['production', 'staging', 'preview', '', undefined]) {
    test('all write entry points refuse nonlocal mode ' + (mode || '(missing)'), async () => {
      let opened = false
      const open: any = () => { opened = true; throw new Error('Must not open') }
      const e = { ...localEnvironment(), NODE_ENV: mode }
      await expect(seedMain([], e, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
      await expect(seedMain(['--reset'], e, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
      await expect(migrateMain([], e, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
      await expect(recreateLocalTestDatabase(e, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
      expect(opened).toBe(false)
    })
  }
  test('local writes require explicit opt-in and a URL', async () => {
    let opened = false; const open: any = () => { opened = true }
    await expect(seedMain([], { NODE_ENV: 'development' }, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
    await expect(migrateMain([], { NODE_ENV: 'test', VOXBAZAAR_ALLOW_LOCAL_DATABASE_WRITE: '1' }, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
    expect(opened).toBe(false)
  })
  test.each(['db.example.test', 'remote.supabase.co'])('all write paths refuse host %s without a client', async host => {
    let opened = false; const open: any = () => { opened = true }
    const e = localEnvironment('voxbazaar_test', host)
    await expect(seedMain([], e, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
    await expect(migrateMain([], e, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
    await expect(recreateLocalTestDatabase(e, open)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
    expect(opened).toBe(false)
  })
  test('reset requires test mode plus its own approval', () => {
    expect(() => assertLocalWriteTarget({ ...localEnvironment(), NODE_ENV: 'development' }, 'reset')).toThrow(LocalDatabaseWriteError)
    expect(() => assertLocalWriteTarget({ ...localEnvironment(), VOXBAZAAR_ALLOW_LOCAL_DATABASE_RESET: '' }, 'reset')).toThrow(LocalDatabaseWriteError)
  })
  for (const database of ['postgres', 'template1', 'pg_service_test', 'real_database', 'a'.repeat(63) + '_test', 'Vox_test']) {
    test('reset rejects an unsafe/system/nontest name case ' + database.length, () => {
      expect(() => assertLocalWriteTarget(localEnvironment(database), 'reset')).toThrow(LocalDatabaseWriteError)
    })
  }
  test.each(['?host=db.example.test', '?options=-c%20role=postgres', '#fragment'])('URL override %s is rejected before opening', suffix => {
    const e = localEnvironment(); e.DATABASE_URL += suffix
    expect(() => assertLocalWriteTarget(e, 'seed')).toThrow(LocalDatabaseWriteError)
  })
  test('explicit development normal seed and migration remain available', () => {
    const e = { ...localEnvironment('voxbazaar'), NODE_ENV: 'development' }
    expect(assertLocalWriteTarget(e, 'seed').database).toBe('voxbazaar')
    expect(assertLocalWriteTarget(e, 'migrate').database).toBe('voxbazaar')
  })
})

describe('reset ownership and server checks with fake clients', () => {
  test('a preexisting unmarked test database is not dropped or adopted', async () => {
    const fake = fakeAdmin('foreign')
    await expect(recreateLocalTestDatabase(localEnvironment(), () => fake.client)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
    expect(fake.writes).toEqual([]); expect(fake.closed()).toBe(true)
  })
  test('a non-loopback server address is refused before ownership/DDL', async () => {
    const fake = fakeAdmin('owned', '192.0.2.1')
    await expect(recreateLocalTestDatabase(localEnvironment(), () => fake.client)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
    expect(fake.writes).toEqual([]); expect(fake.closed()).toBe(true)
  })
  test('a new disposable test database is created and marked without DROP', async () => {
    const fake = fakeAdmin('absent')
    await recreateLocalTestDatabase(localEnvironment(), () => fake.client)
    expect(fake.writes).toEqual(['create database', 'alter database']); expect(fake.closed()).toBe(true)
  })
  test('only a tool-marked target can be recreated', async () => {
    const fake = fakeAdmin('owned')
    await recreateLocalTestDatabase(localEnvironment(), () => fake.client)
    expect(fake.writes).toEqual(['drop database', 'create database', 'alter database'])
  })
  test('normal local write verifies the exact connected database before its callback', async () => {
    let action = false
    const fake: any = { unsafe: async () => [{ database: 'wrong_database', address: '127.0.0.1' }], close: async () => {} }
    await expect(withLocalDatabaseWrite(localEnvironment(), 'seed', async () => { action = true }, () => fake)).rejects.toBeInstanceOf(LocalDatabaseWriteError)
    expect(action).toBe(false)
  })
  test('arbitrary driver errors never disclose their input values', async () => {
    const marker = randomBytes(24).toString('hex')
    let caught: any
    try { await recreateLocalTestDatabase(localEnvironment(), () => { throw new Error(marker) }) } catch (error) { caught = error }
    expect(caught).toBeInstanceOf(LocalDatabaseWriteError); expect(caught.message.includes(marker)).toBe(false)
  })
})
