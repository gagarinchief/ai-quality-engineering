import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fingerprint } from '../src/agents'
import { compile, generateSpec } from '../src/compiler'
import { containerFlags, type Execution, observation } from '../src/docker'
import { recording, requirements } from '../src/domain'
import { assess, rules } from '../src/gate'

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const inputs = requirements.map((r) => recording.parse(read(`recordings/reference/${r.id}.json`)))

// Small synthetic reporter inputs isolate gate behavior from Docker. CI also runs real mutants.
function evidence(): Execution[] {
  return inputs.flatMap((candidate) =>
    ['base-1', 'base-2', ...rules.map((r) => r.variant)].map((variant) => {
      const rule = rules.find((r) => r.id === candidate.id && r.variant === variant)
      return {
        id: candidate.id,
        variant,
        status: rule ? ('assertion' as const) : ('pass' as const),
        ms: 1,
        error: '',
        observations: candidate.program.assertions.map((a) => {
          const [field, v] = a.split('=')
          return observation.parse({
            field,
            expected: Number(v),
            actual: field === rule?.field && rule ? rule.actual : Number(v),
          })
        }),
      }
    }),
  )
}
function change(variant: string) {
  const rows = evidence()
  const row = rows.find((r) => r.id === 'RQ-09' && r.variant === variant)
  if (!row) throw new Error('test setup')
  return { rows, row }
}

test('replays match the correct prompt revision and source requirement', () => {
  for (const r of requirements) {
    for (const batch of ['reference', 'early']) {
      const rec = recording.parse(read(`recordings/${batch}/${r.id}.json`))
      assert.equal(rec.id, r.id)
      assert.equal(
        rec.fingerprint,
        fingerprint(r, batch === 'early' ? read('recordings/early/prompts.json') : undefined),
      )
    }
  }
})
test('complete evidence accepts all controls', () => {
  assert.equal(assess(inputs, evidence()).decision, 'PASS')
})
test('an incorrect status rejects the plan even when the code catches every defect', () => {
  const candidates = structuredClone(inputs)
  const fifth = candidates[4]
  assert.ok(fifth)
  fifth.design = recording.parse(read('recordings/early/RQ-05.json')).design
  const result = assess(candidates, evidence())
  assert.equal(result.metrics.detected, 10)
  assert.equal(result.metrics.design, 9)
  assert.equal(result.decision, 'REJECT')
})
test('a mismatch cannot substitute for the required action sequence', () => {
  const candidates = structuredClone(inputs)
  const second = candidates[1]
  assert.ok(second)
  second.program.steps.reverse()
  const result = assess(candidates, evidence())
  assert.equal(result.metrics.covered, 9)
  assert.equal(result.cases[1]?.accepted, false)
  assert.equal(result.decision, 'REJECT')
})
test('a mismatch on the correct field with an unexpected value gets no credit', () => {
  const { rows, row } = change('M09')
  const hammer = row.observations.find((o) => o.field === 'hammer')
  assert.ok(hammer)
  hammer.actual = 0
  const result = assess(inputs, rows)
  assert.equal(result.metrics.detected, 9)
  assert.equal(result.decision, 'REJECT')
})
test('an agent claim cannot turn a surviving mutation into a kill', () => {
  const { rows, row } = change('M09')
  row.status = 'pass'
  for (const o of row.observations) o.actual = o.expected
  const result = assess(inputs, rows)
  assert.equal(result.decision, 'REJECT')
  assert.equal(result.metrics.detected, 9)
})
test('timeout and harness errors fail closed', () => {
  const { rows, row } = change('M09')
  row.status = 'error'
  row.error = 'Timed out'
  assert.equal(assess(inputs, rows).metrics.detected, 9)
  assert.equal(assess(inputs, rows).decision, 'REJECT')
})
test('the wrong field failing cannot earn credit', () => {
  const { rows, row } = change('M09')
  for (const o of row.observations) o.actual = o.field === 'status' ? 500 : o.expected
  assert.equal(assess(inputs, rows).metrics.detected, 9)
})
test('a flaky baseline disqualifies mutation evidence', () => {
  const { rows, row } = change('base-2')
  row.status = 'assertion'
  for (const o of row.observations) o.actual = 0
  const { metrics, decision } = assess(inputs, rows)
  assert.equal(decision, 'REJECT')
  assert.equal(metrics.detected, 9)
  assert.equal(metrics.inconsistent, 1)
})
test('missing, duplicate and forged results are rejected', () => {
  const { rows, row } = change('base-1')
  assert.throws(() => assess(inputs, rows.slice(1)), /Incomplete/)
  assert.throws(() => assess(inputs, [...rows, row]), /duplicated/)
  row.observations = []
  assert.throws(() => assess(inputs, rows), /Inconsistent/)
})
test('free text cannot become executable TypeScript', () => {
  const data = structuredClone(inputs)
  for (const item of data) item.design.when = 'DO_NOT_EMIT'
  assert.doesNotMatch(generateSpec(data), /DO_NOT_EMIT/)
  assert.throws(() =>
    compile({ id: "untrusted'", program: { steps: ['second_cart'], assertions: ['lines=0'] } }),
  )
  assert.throws(() =>
    compile({ id: 'RQ-01', program: { steps: ['unknown' as never], assertions: ['lines=0'] } }),
  )
  assert.throws(() =>
    compile({
      id: 'RQ-01',
      program: { steps: ['second_cart'], assertions: ['lines=0', 'lines=1'] },
    }),
  )
})
test('normal sandbox has no network, bind mounts or inherited model credentials', () => {
  const args = containerFlags('unit', false)
  assert.equal(args[args.indexOf('--network') + 1], 'none')
  assert.ok(args.includes('--read-only'))
  assert.ok(args.includes('--cap-drop=ALL'))
  assert.equal(
    args.some((s) => s.includes('mount') || s.includes('OLLAMA') || s === '-v'),
    false,
  )
})
test('a Toolshop run never reports mutant detection', () => {
  const rows = evidence()
    .filter((r) => r.variant === 'base-1')
    .map((r) => ({ ...r, variant: 'toolshop' }))
  assert.equal(assess(inputs, rows, true).metrics.detected, null)
})
