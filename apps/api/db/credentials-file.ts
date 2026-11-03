import { realpath, access } from 'node:fs/promises'
import { isAbsolute, dirname, join } from 'node:path'

export interface CredentialsPathIo {
  realpath(path: string): Promise<string>
  access(path: string): Promise<void>
}
const unsafePath = () => new Error('Cannot establish credential path safety; no credentials were written.')

/** Resolve parent junctions/symlinks and reject credentials inside ANY Git checkout. */
export async function assertPrivateCredentialsFile(path: string, io: CredentialsPathIo = { realpath, access }) {
  if (!isAbsolute(path)) throw new Error('Credentials require an absolute private path')
  let directory: string
  try { directory = await io.realpath(dirname(path)) } catch { throw unsafePath() }
  for (;;) {
    let git = false
    try { await io.access(join(directory, '.git')); git = true }
    catch (error: unknown) {
      // Only an absent marker is safe to skip. ENOTDIR, permission and I/O errors
      // mean the parent cannot be established as safe and must fail closed.
      if (!(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')) throw unsafePath()
    }
    // Both .git directories (normal clones) and .git files (worktrees) are rejected.
    if (git) throw new Error('Credentials must be stored outside every Git checkout')
    const parent = dirname(directory)
    if (parent === directory) break
    directory = parent
  }
}
