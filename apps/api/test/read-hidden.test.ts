// Offline: fake stdin, fake values. Covers the key handling of the hidden password prompt.
import { describe, expect, test } from 'bun:test'
import { ETX, readHidden, type HiddenInput, type HiddenOutput } from '../scripts/read-hidden'
import { SetupCheckError } from '../scripts/supabase-env'

function fakeStdin() {
  let listener: ((chunk: string) => void) | null = null
  const calls: string[] = []
  const input: HiddenInput = {
    setRawMode: (mode) => calls.push('raw:' + mode),
    resume: () => calls.push('resume'),
    pause: () => calls.push('pause'),
    setEncoding: () => calls.push('encoding'),
    on: (_event, fn) => { listener = fn; calls.push('on') },
    off: (_event, fn) => { if (listener === fn) listener = null; calls.push('off') },
  }
  return { input, calls, type: (chunk: string) => listener?.(chunk), listening: () => listener !== null }
}
const fakeStdout = () => { const written: string[] = []; return { out: { write: (t: string) => written.push(t) } as HiddenOutput, written } }

describe('readHidden', () => {
  test('Ctrl+C cancels: one control character, not a "^C" pair', async () => {
    const { input, type } = fakeStdin(), { out } = fakeStdout()
    const promise = readHidden('p: ', input, out)
    type('secret' + ETX)
    expect(ETX).toHaveLength(1)
    expect(promise).rejects.toBeInstanceOf(SetupCheckError)
    await promise.catch((e) => expect((e as SetupCheckError).check).toBe('cancelled'))
  })
  test('a literal "^C" is typed text, not a cancel', async () => {
    const { input, type } = fakeStdin(), { out } = fakeStdout()
    const promise = readHidden('p: ', input, out)
    type('^C\r')
    expect(await promise).toBe('^C')
  })
  test('Enter (CR or LF) ends the line and returns what was typed', async () => {
    for (const end of ['\r', '\n']) {
      const { input, type } = fakeStdin(), { out } = fakeStdout()
      const promise = readHidden('p: ', input, out)
      type('Xq7#Lm@9' + end + 'ignored')
      expect(await promise).toBe('Xq7#Lm@9')
    }
  })
  test('backspace and delete remove the last character; control characters are ignored', async () => {
    const { input, type } = fakeStdin(), { out } = fakeStdout()
    const promise = readHidden('p: ', input, out)
    type('abc\u007f'); type('d\bQ'); type('\u001b\t\r')
    expect(await promise).toBe('abQ')
  })
  test('raw mode and the data listener are always restored, on cancel as on success', async () => {
    for (const [keys, cancelled] of [['ok\r', false], ['ok' + ETX, true]] as const) {
      const { input, calls, type, listening } = fakeStdin(), { out, written } = fakeStdout()
      const promise = readHidden('prompt: ', input, out)
      type(keys)
      await promise.catch(() => {})
      expect(calls).toEqual(['raw:true', 'resume', 'encoding', 'on', 'raw:false', 'pause', 'off'])
      expect(listening()).toBe(false)
      // The prompt and the closing newline are written; the typed characters never are.
      expect(written).toEqual(['prompt: ', '\n'])
      expect(cancelled).toBe(keys.includes(ETX))
    }
  })
})
