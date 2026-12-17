import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile } from '../src/compiler'
import { containerFlags } from '../src/docker'
import { requirements } from '../src/domain'
import { assess, unseenRules } from '../src/gate'
import { cells, designErrors, fingerprintFor, holdout, planFor } from '../src/protocol'
import { readCell, reference } from '../src/study'

test('all ten holdout rubrics are representable and separate from development', () => {
  const prior = new Set(requirements.map((r) => r.rule))
  assert.equal(new Set(holdout.map((r) => r.id)).size, 10)
  assert.equal(new Set(unseenRules.map((r) => r.variant)).size, 10)
  for (const task of holdout) assert.ok(!prior.has(task.rule))
  for (const control of reference()) {
    assert.doesNotThrow(() => compile(control))
    assert.deepEqual(designErrors(control.design, control.program), [])
  }
})

test('the design rubric rejects incorrect setup, omitted repeats and altered state', () => {
  const edit = unseenRules.find((r) => r.id === 'HO-09')
  assert.ok(edit)
  const plan = planFor(edit)
  plan.then.reverse()
  assert.deepEqual(designErrors(plan, edit), [])
  plan.given = 'existing items'
  plan.when.pop()
  plan.then.pop()
  const issues = designErrors(plan, edit)
  assert.equal(issues.length, 3)
  assert.match(issues[0] ?? '', /Given/)
  assert.match(issues[1] ?? '', /When/)
  assert.match(issues[2] ?? '', /Then/)
})
test('order is significant and an extra or duplicated fact fails the plan', () => {
  const mixed = unseenRules.find((r) => r.id === 'HO-05')
  assert.ok(mixed)
  const plan = planFor(mixed)
  plan.when.reverse()
  plan.then.push('status=200')
  assert.equal(designErrors(plan, mixed).length, 2)
})
test('four recordings use the same tasks and distinct model and role fingerprints', () => {
  assert.equal(new Set(cells.map((c) => c.batch)).size, 4)
  for (const cell of cells) {
    const inputs = readCell('recordings/study', cell)
    assert.deepEqual(
      inputs.map((i) => i.id),
      holdout.map((r) => r.id),
    )
  }
  for (const task of holdout) {
    assert.equal(new Set(cells.map((c) => fingerprintFor(task, c))).size, 4)
  }
})
test('invalid submissions earn zero and cannot hide missing evidence', () => {
  const failures = readCell(
    'recordings/study',
    cells.find((c) => c.batch === 'general-pair') ?? assert.fail(),
  )
  const report = assess(failures, [])
  assert.equal(report.decision, 'REJECT')
  assert.equal(report.metrics.invalid, 10)
  assert.equal(report.metrics.accepted, 0)
  assert.equal(report.metrics.requirements, 10)
  assert.equal(report.metrics.executions, 0)
  assert.equal(report.metrics.detected, 0)
  assert.equal(report.metrics.generationMs, null)
  assert.throws(() => assess(failures.slice(1), []), /Missing/)
  assert.throws(() => assess(reference(), []), /Incomplete/)
  assert.throws(() => assess(failures, [], true), /Mixed/)
})
test('holdout and real API execution cannot share a target', () => {
  const flags = containerFlags('trial', false, true)
  assert.equal(flags[flags.indexOf('--network') + 1], 'none')
  assert.ok(flags.includes('AQE_TARGET=holdout'))
  assert.throws(() => containerFlags('trial', true, true))
})
