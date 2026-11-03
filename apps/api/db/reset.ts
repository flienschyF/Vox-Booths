// Intentionally import no client or environment: remote and local resets are both disabled.
console.error('Database resets are disabled. Provision a new, separately approved disposable database instead.')
process.exitCode = 1
export {}
