import { readFileSync } from 'node:fs'
import { fingerprint } from './agents'
import { recording, requirements } from './domain'
import { evaluateBatch, fail, prepare, publish } from './results'

const arg = process.argv[2] ?? '--offline'
if (!['--live', '--offline', '--toolshop'].includes(arg)) throw new Error('Unknown mode')
const live = arg === '--live'
const toolshop = arg === '--toolshop'
const dir = `runs/${arg.slice(2)}`
prepare(dir)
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
  return evaluateBatch(dir, batch, inputs, toolshop)
}
try {
  const primary = evaluate(live ? 'live' : 'reference')
  const early = toolshop || live ? undefined : evaluate('early')
  publish(dir, early ? [primary, early] : [primary])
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
  fail(dir, error)
}
