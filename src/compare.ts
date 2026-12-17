import { readFileSync, writeFileSync } from 'node:fs'
import { cells } from './protocol'
import { evaluateBatch, fail, prepare, publish } from './results'
import { negatives, readCell, reference } from './study'

const live = process.argv[2] === '--live'
const dir = live ? 'runs/study' : 'runs/comparison'
const base = live ? dir : 'recordings/study'
prepare(dir)
try {
  const marker = JSON.parse(readFileSync(`${base}/complete.json`, 'utf8'))
  if (JSON.stringify(marker) !== JSON.stringify(cells.map((c) => c.batch)))
    throw Error('Incomplete collection')
  const candidates = cells.map((cell) => ({ cell, inputs: readCell(base, cell) }))
  const positive = evaluateBatch(dir, 'control-positive', reference())
  const negative = evaluateBatch(dir, 'control-negative', reference(true))
  const rejected = negative.cases.filter((c) => !c.accepted).map((c) => c.requirement.id)
  writeFileSync(`${dir}/controls.json`, JSON.stringify({ positive, negative }, null, 2))
  if (
    positive.decision !== 'PASS' ||
    negative.metrics.stable !== 10 ||
    negative.metrics.detected !== 8 ||
    negative.metrics.design !== 7 ||
    negative.metrics.covered !== 8 ||
    negative.metrics.errors ||
    JSON.stringify(rejected) !== JSON.stringify(negatives)
  )
    throw Error('Calibration failed')
  const batches = candidates.map(({ cell, inputs }) => evaluateBatch(dir, cell.batch, inputs))
  publish(dir, batches, { positive: positive.metrics.accepted, rejected })
  if (batches.some((b) => b.metrics.errors)) throw Error('Execution errors invalidate comparison')
  if (live) {
    if (batches.some((b) => b.decision !== 'PASS')) process.exitCode = 1
  } else {
    const outcomes = batches.map((b) => ({
      batch: b.batch,
      sha256: b.sha256,
      results: b.cases.map((c) => [
        c.requirement.id,
        c.source !== null,
        c.designOK,
        c.covers,
        c.stable,
        c.detected,
        c.accepted,
      ]),
    }))
    writeFileSync(`${dir}/outcomes.json`, JSON.stringify(outcomes, null, 2))
    const expected = JSON.parse(readFileSync('recordings/study/outcomes.json', 'utf8'))
    if (JSON.stringify(outcomes) !== JSON.stringify(expected))
      throw Error('Recorded outcomes changed')
  }
} catch (error) {
  fail(dir, error)
}
