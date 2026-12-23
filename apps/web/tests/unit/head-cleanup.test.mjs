import { test } from 'node:test'
import assert from 'node:assert/strict'
import { headCleanupScript } from '../../src/lib/headCleanupScript.ts'

// A minimal <head>: just the node fields the script reads (nodeType, nodeValue, firstChild, nextSibling, removeChild).
function fakeHead(nodes) {
  const head = { children: nodes.slice() }
  head.children.forEach((n, i) => Object.defineProperty(n, 'nextSibling', { get: () => head.children[head.children.indexOf(n) + 1] || null, configurable: true }))
  Object.defineProperty(head, 'firstChild', { get: () => head.children[0] || null })
  head.removeChild = (n) => { head.children.splice(head.children.indexOf(n), 1) }
  return head
}
const el = (name) => ({ nodeType: 1, nodeName: name })
const text = (v) => ({ nodeType: 3, nodeValue: v })
const comment = (v) => ({ nodeType: 8, nodeValue: v })
const run = (document) => new Function('document', headCleanupScript)(document)

test('removes the Netlify comment and the line break it adds, keeping every element in order', () => {
  const head = fakeHead([el('META'), text('\n'), comment(' This site is hosted on Netlify. Anyone can build… '), text('\n'), el('META'), el('TITLE'), el('SCRIPT')])
  run({ head })
  assert.deepEqual(head.children.map((n) => n.nodeName), ['META', 'META', 'TITLE', 'SCRIPT'])
})

test('keeps text that is not blank', () => {
  const head = fakeHead([el('META'), text('kept'), comment('x')])
  run({ head })
  assert.deepEqual(head.children.map((n) => n.nodeName || n.nodeValue), ['META', 'kept'])
})

test('does nothing (and never throws) when there is no <head>', () => {
  assert.doesNotThrow(() => run({ head: null }))
  assert.doesNotThrow(() => run({}))
})
