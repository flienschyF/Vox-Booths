// Reads one line with echo off, for the vb_app password in setup-env-supabase.ts. The streams are parameters so the
// key handling (Enter, Ctrl+C, backspace) can be tested with a fake stdin; nothing here is ever written to the output.
import { SetupCheckError } from './supabase-env'

export interface HiddenInput {
  setRawMode(mode: boolean): unknown
  resume(): unknown
  pause(): unknown
  setEncoding(encoding: 'utf8'): unknown
  on(event: 'data', listener: (chunk: string) => void): unknown
  off(event: 'data', listener: (chunk: string) => void): unknown
}
export interface HiddenOutput { write(text: string): unknown }

export const ETX = '\u0003' // Ctrl+C arrives as one control character in raw mode, never as a "^C" pair.
const BACKSPACE = ['\u007f', '\b']

/** Resolves with the typed line, or rejects with SetupCheckError('cancelled') on Ctrl+C. */
export function readHidden(prompt: string, input: HiddenInput, output: HiddenOutput): Promise<string> {
  return new Promise((resolve, reject) => {
    output.write(prompt)
    input.setRawMode(true); input.resume(); input.setEncoding('utf8')
    let value = ''
    const done = (error?: Error) => {
      input.setRawMode(false); input.pause(); input.off('data', onData); output.write('\n')
      error ? reject(error) : resolve(value)
    }
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done()
        if (ch === ETX) return done(new SetupCheckError('cancelled'))
        if (BACKSPACE.includes(ch)) value = value.slice(0, -1)
        else if (ch >= ' ') value += ch
      }
    }
    input.on('data', onData)
  })
}
