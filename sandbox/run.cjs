const fs = require('node:fs')
const { spawnSync } = require('node:child_process')
const input = fs.readFileSync(0, 'utf8')
if (!input.length || Buffer.byteLength(input) > 65536) throw Error('Invalid candidate size')
const cwd = '/tmp/sandbox'
fs.cpSync('/app/sandbox', cwd, { recursive: true })
for (const name of ['companion', 'node_modules'])
  fs.symlinkSync(`/app/${name}`, `/tmp/${name}`, 'dir')
fs.writeFileSync(`${cwd}/generated.spec.ts`, input)
function run(script, args) {
  const child = spawnSync(process.execPath, [`/app/node_modules/${script}`, ...args], {
    cwd,
    timeout: 150000,
    encoding: 'utf8',
    maxBuffer: 2 ** 21,
  })
  if (child.error) throw child.error
  if (child.stderr) process.stderr.write(child.stderr.slice(-3000))
  process.stdout.write(child.stdout)
  return child.status
}
const compile = run('typescript/bin/tsc', [
  '--noEmit',
  '--strict',
  '--target',
  'ES2022',
  '--module',
  'commonjs',
  '--skipLibCheck',
  'generated.spec.ts',
])
if (compile !== 0) process.exit(2)
console.log('AQE_COMPILED')
const status = run('playwright/cli.js', ['test', '--config', 'playwright.config.ts'])
// A failed mutant is normal. The host checks complete reporter evidence.
if (status !== 0 && status !== 1) process.exit(2)
