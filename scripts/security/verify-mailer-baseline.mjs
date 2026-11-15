import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
export const baseline = '0c2fc049abab53fd283b45e7e2e97760b5528639'
export const baselineTree = '4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549'
export function verifyBaseline(root) {
  let tree
  try { tree = execFileSync('git', ['rev-parse', '--verify', baseline + '^{tree}'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
  catch { throw Error('PINNED_BASELINE_UNAVAILABLE: fetch the exact Revision 8 commit before testing') }
  if (tree !== baselineTree) throw Error('PINNED_BASELINE_TREE_MISMATCH')
  return tree
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyBaseline(process.cwd())
  console.log('PASS: pinned Revision 8 commit/tree verified')
}
