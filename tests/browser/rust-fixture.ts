import { spawn, type ChildProcess } from 'node:child_process'
import { resolve, join, dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const portal = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
export const core = resolve(portal, '../WRP')
export const suffix = process.platform === 'win32' ? '.exe' : ''
export const binaryDirectory = resolve(
  portal, process.env.WRP_NODE_BIN_DIR || resolve(core, process.env.WRP_TARGET_DIR || 'target/debug'),
)
export async function start(
  binary: string,
  args: string[],
): Promise<{
  process: ChildProcess
  ready: {
    address: string
    capability?: string
    client_address?: string
    member?: number
    enrollment_policy?: number[]
  }
}> {
  const child = spawn(join(binaryDirectory, binary + suffix), args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  return await new Promise((resolveReady, reject) => {
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('Rust fixture readiness deadline'))
    }, 15000)
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    let diagnostics = ''
    child.stderr!.on('data', (bytes) => {
      if (diagnostics.length < 4096) diagnostics += String(bytes)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(
        new Error(
          `${binary} exited before readiness (${code}) ${diagnostics.replace(/[0-9a-f]{64}/g, '[redacted]')}`,
        ),
      )
    })
    const lines = createInterface({ input: child.stdout! })
    lines.once('line', (line) => {
      clearTimeout(timer)
      // Readiness may contain a secret capability. Never attach this line to
      // errors, tracing, screenshots, console output or persistent reports.
      try {
        const ready = JSON.parse(line)
        resolveReady({ process: child, ready })
      } catch {
        child.kill()
        reject(new Error('Invalid Rust fixture readiness'))
      }
      lines.close()
    })
  })
}
export async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise<void>((done) => child.once('exit', () => done()))
  child.kill()
  await exited
}
