import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { generateSpec } from './compiler'
import { execute } from './docker'
import { assess, isExecutable } from './gate'

export function prepare(dir: string) {
  mkdirSync(dir, { recursive: true })
  for (const name of [
    'outcomes.json',
    'report.json',
    'index.html',
    'failure.json',
    'controls.json',
  ])
    rmSync(`${dir}/${name}`, { force: true })
}

export function evaluateBatch(
  dir: string,
  batch: string,
  inputs: Parameters<typeof assess>[0],
  toolshop = false,
) {
  const valid = inputs.filter(isExecutable)
  const source = generateSpec(valid)
  writeFileSync(`${dir}/${batch}.spec.ts`, source)
  const start = Date.now()
  const rows = valid.length
    ? execute(
        source,
        toolshop,
        inputs.some((c) => 'mode' in c),
      )
    : []
  const result = assess(inputs, rows, toolshop)
  console.log(batch, result.decision, result.metrics)
  return {
    batch,
    sha256: createHash('sha256').update(source).digest('hex'),
    elapsedMs: Date.now() - start,
    ...result,
  }
}
export function publish(
  dir: string,
  batches: ReturnType<typeof evaluateBatch>[],
  controls?: unknown,
) {
  const run = { createdAt: new Date().toISOString(), batches, controls }
  const data = JSON.stringify(run)
  const template = readFileSync('src/dashboard.html', 'utf8')
  writeFileSync(`${dir}/report.json`, JSON.stringify(run, null, 2))
  writeFileSync(
    `${dir}/index.html`,
    template.replace('"__REPORT__"', () => data.replaceAll('<', '\\u003c')),
  )
  console.log(`Report: ${dir}/index.html`)
}
export function fail(dir: string, error: unknown) {
  const reason = error instanceof Error ? error.message : String(error)
  writeFileSync(`${dir}/failure.json`, JSON.stringify({ decision: 'REJECT', reason }))
  console.error(reason)
  process.exitCode = 2
}
