import { execFileSync } from 'node:child_process'

// Load fixture source through the ordinary Python text-file API. This avoids
// interpreter startup taking a different filesystem read path on this host.
// Decode failures remain failures and no source is repaired or decrypted.
export function runPythonFixture(script: string, args: string[]) {
  const bootstrap = "import sys;from pathlib import Path;p=Path(sys.argv.pop(1));sys.path.insert(0,str(p.parent));exec(compile(p.read_text(encoding='utf-8'),str(p),'exec'),{'__name__':'__main__','__file__':str(p)})"
  return execFileSync(process.env.WRP_PYTHON || 'python', ['-c', bootstrap, script, ...args], {
    windowsHide: true, stdio: 'pipe', timeout: 30000,
  })
}
