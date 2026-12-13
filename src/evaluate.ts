import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fingerprint } from './agents'
import { generateSpec } from './compiler'
import { execute } from './docker'
import { recording, requirements } from './domain'
import { assess } from './gate'

const arg = process.argv[2] ?? '--offline'
if (!['--live', '--offline', '--toolshop'].includes(arg)) throw new Error('Unknown mode')
const live = arg === '--live'
const toolshop = arg === '--toolshop'
const dir = `runs/${arg.slice(2)}`
mkdirSync(dir, { recursive: true })
for (const file of ['index.html', 'report.json', 'failure.json'])
  rmSync(`${dir}/${file}`, { force: true })
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
function evaluate(batch: 'live' | 'reference' | 'early') {
  const base = batch === 'live' ? 'runs/live' : `recordings/${batch}`
  const marker = batch === 'live' ? json(`${base}/complete.json`) : undefined
  const prompts = batch === 'early' ? json(`${base}/prompts.json`) : undefined
  const inputs = requirements.map((r) => {
    const rec = recording.parse(json(`${base}/${r.id}.json`))
    if (rec.id !== r.id || rec.fingerprint !== fingerprint(r, prompts))
      throw new Error(`Stale recording ${r.id}`)
    if (batch === 'live' && (marker?.model !== rec.model || !marker.ids.includes(rec.id)))
      throw new Error('Incomplete generation')
    return rec
  })
  const source = generateSpec(inputs)
  writeFileSync(`${dir}/${batch}.spec.ts`, source)
  const start = Date.now()
  const rows = execute(source, toolshop)
  const result = assess(inputs, rows, toolshop)
  console.log(batch, result.decision, result.metrics)
  return {
    batch,
    sha256: createHash('sha256').update(source).digest('hex'),
    elapsedMs: Date.now() - start,
    ...result,
  }
}
try {
  const primary = evaluate(live ? 'live' : 'reference')
  const early = toolshop || live ? undefined : evaluate('early')
  const run = { createdAt: new Date().toISOString(), batches: early ? [primary, early] : [primary] }
  const data = JSON.stringify(run)
  const template = readFileSync('src/dashboard.html', 'utf8')
  writeFileSync(`${dir}/report.json`, JSON.stringify(run, null, 2))
  writeFileSync(
    `${dir}/index.html`,
    template.replace('"__REPORT__"', () => data.replaceAll('<', '\\u003c')),
  )
  console.log(`Report: ${dir}/index.html`)
  if (primary.decision !== 'PASS') process.exitCode = 1
  if (
    early &&
    (early.decision !== 'REJECT' ||
      early.cases.find((c) => c.requirement.id === 'RQ-08')?.detected !== false ||
      early.metrics.detected !== 9 ||
      early.metrics.covered !== 9 ||
      early.metrics.design !== 6 ||
      early.metrics.accepted !== 6 ||
      early.metrics.stable !== requirements.length ||
      early.metrics.errors !== 0)
  )
    throw new Error('Earlier prompts no longer reproduce the expected failure profile')
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error)
  writeFileSync(`${dir}/failure.json`, JSON.stringify({ decision: 'REJECT', reason }))
  console.error(reason)
  process.exitCode = 2
}
