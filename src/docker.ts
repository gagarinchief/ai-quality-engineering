import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'

export const observation = z.strictObject({
  field: z.enum(['pliers', 'cutter', 'hammer', 'lines', 'status']),
  expected: z.int(),
  actual: z.int(),
})
export const execution = z.strictObject({
  id: z.string(),
  variant: z.string(),
  status: z.enum(['pass', 'assertion', 'error']),
  observations: observation.array(),
  ms: z.number().nonnegative(),
  error: z.string(),
})
export type Execution = z.infer<typeof execution>

export function containerFlags(name: string, toolshop: boolean, holdout = false) {
  if (toolshop && holdout) throw new Error('Holdout requires the benchmark network policy')
  return [
    'run',
    '--rm',
    '-i',
    '--name',
    name,
    '--network',
    toolshop ? 'toolshop-portfolio_default' : 'none',
    '--user',
    '1000:1000',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--pids-limit=128',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,nodev,size=128m,mode=1777',
    '--memory=1024m',
    '--cpus=2',
    '--env',
    toolshop ? 'AQE_TARGET=toolshop' : holdout ? 'AQE_TARGET=holdout' : 'AQE_TARGET=benchmark',
    'aqe-runner:local',
  ]
}

export function execute(source: string, toolshop = false, holdout = false) {
  const name = `aqe-${randomUUID()}`
  const result = spawnSync('docker', containerFlags(name, toolshop, holdout), {
    input: source,
    timeout: 180000,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  })
  if (result.error) {
    spawnSync('docker', ['rm', '-f', name], { timeout: 10000 })
    throw result.error
  }
  const lines = result.stdout.split(/\r?\n/)
  const records = lines.filter((line) => line.startsWith('AQE_RESULT '))
  if (
    result.status !== 0 ||
    !lines.includes('AQE_COMPILED') ||
    records.length !== 1 ||
    !records[0]
  ) {
    throw new Error(
      `Sandbox or compiler failed (exit ${result.status}). ${result.stderr.slice(-800)} ${result.stdout.slice(0, 800)}`,
    )
  }
  return z
    .strictObject({ rows: execution.array(), errors: z.literal(0) })
    .parse(JSON.parse(records[0].slice(11))).rows
}
