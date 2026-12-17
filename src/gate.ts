import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { compile } from './compiler'
import { type Execution, observation } from './docker'
import { type Program, program, type Recording, requirements } from './domain'
import { designErrors, holdout, type Rejected, type Scenario, type Trial } from './protocol'

export type Control = { id: string; mode: 'control'; design: Scenario; program: Program }
type Candidate = Trial | Recording | Control | Rejected
export function isExecutable(candidate: Candidate): candidate is Exclude<Candidate, Rejected> {
  return 'program' in candidate
}

const oracle = program.extend({
  id: z.string(),
  variant: z.string(),
  defect: z.string(),
  field: observation.shape.field,
  actual: z.int(),
})
export const rules = oracle
  .array()
  .length(10)
  .parse(JSON.parse(readFileSync('benchmark/oracles.json', 'utf8')))
export const unseenRules = oracle
  .array()
  .length(10)
  .parse(JSON.parse(readFileSync('benchmark/holdout-oracles.json', 'utf8')))
for (const [i, r] of unseenRules.entries()) {
  const n = i === 1 ? '11' : String(i + 1).padStart(2, '0')
  if (
    holdout[i]?.id !== `HO-${n}` ||
    r.id !== holdout[i]?.id ||
    r.variant !== `H${n}` ||
    !r.assertions.some((a) => a.startsWith(`${r.field}=`) && a !== `${r.field}=${r.actual}`)
  )
    throw Error('Bad holdout mapping')
}
for (const [i, r] of rules.entries()) {
  if (
    requirements[i]?.id !== r.id ||
    r.variant !== `M${r.id.slice(-2)}` ||
    !r.assertions.some((a) => a.startsWith(`${r.field}=`))
  )
    throw new Error('Bad benchmark mapping')
}

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function indexRows(rows: Execution[], variants: string[], inputs: Exclude<Candidate, Rejected>[]) {
  const indexed = new Map<string, Execution>()
  for (const row of rows) {
    const key = `${row.id}/${row.variant}`
    const rec = inputs.find((r) => r.id === row.id)
    if (!rec || !variants.includes(row.variant) || indexed.has(key))
      throw new Error(`Invalid or duplicated evidence: ${key}`)
    if (row.status !== 'error') {
      const observed = row.observations.map((o) => `${o.field}=${o.expected}`)
      const hasDifference = row.observations.some((o) => o.expected !== o.actual)
      if (!same(observed, rec.program.assertions) || hasDifference !== (row.status === 'assertion'))
        throw new Error(`Inconsistent evidence: ${key}`)
    }
    indexed.set(key, row)
  }
  if (indexed.size !== inputs.length * variants.length)
    throw new Error('Incomplete execution matrix')
  return (id: string, variant: string) => {
    const row = indexed.get(`${id}/${variant}`)
    if (!row) throw new Error('Missing execution')
    return row
  }
}

export function assess(inputs: Candidate[], rows: Execution[], toolshop = false) {
  const study = inputs.some((c) => 'mode' in c)
  if (study && (toolshop || inputs.some((c) => !('mode' in c)))) throw Error('Mixed study')
  const rubric = study ? unseenRules : rules
  const tasks = study ? holdout : requirements
  const baselines = toolshop ? ['toolshop'] : ['base-1', 'base-2']
  const variants = toolshop ? [] : rubric.map((r) => r.variant)
  if (
    !same(
      inputs.map((r) => r.id),
      rubric.map((r) => r.id),
    )
  )
    throw new Error('Missing or unordered candidate')
  const executable = inputs.filter(isExecutable)
  const get = indexRows(rows, [...baselines, ...variants], executable)
  const cases = inputs.map((candidate, index) => {
    const rule = rubric[index]
    const requirement = tasks[index]
    if (!rule || !requirement) throw new Error('Unknown requirement')
    if ('failure' in candidate) {
      return {
        candidate,
        requirement,
        rule,
        source: null,
        baseline: [],
        matrix: [],
        designOK: false,
        covers: false,
        stable: false,
        differs: false,
        errors: 0,
        detected: false,
        reasons: ['Invalid structured response. No code ran.', candidate.failure],
        accepted: false,
      }
    }
    const baseline = baselines.map((name) => get(rule.id, name))
    const matrix = variants.map((name) => get(rule.id, name))
    const target = matrix.find((m) => m.variant === rule.variant)
    const expectedStatus = rule.assertions.find((a) => a.startsWith('status='))?.split('=')[1]
    const issues =
      'mode' in candidate
        ? designErrors(candidate.design, rule)
        : same(candidate.design.then.match(/\b[245]\d\d\b/g) ?? [], [expectedStatus])
          ? []
          : ['Design omitted or changed the final HTTP status.']
    const designOK = issues.length === 0
    const covers =
      same(candidate.program.steps, rule.steps) &&
      rule.assertions.every((a) => candidate.program.assertions.includes(a))
    const stable = baseline.every(
      (b) => b.status === 'pass' && same(b.observations, baseline[0]?.observations),
    )
    const differs = baseline.some(
      (b) => b.status !== baseline[0]?.status || !same(b.observations, baseline[0]?.observations),
    )
    const errors = [...baseline, ...matrix].filter((b) => b.status === 'error').length
    const detected = target
      ? stable &&
        target.status === 'assertion' &&
        target.observations.some(
          (o) =>
            o.field === rule.field &&
            o.actual === rule.actual &&
            o.actual !== o.expected &&
            rule.assertions.includes(
              `${o.field}=${o.expected}` as (typeof rule.assertions)[number],
            ),
        )
      : null
    const reasons = [...issues]
    if (!covers)
      reasons.push('Action sequence or required assertions differ from the acceptance criteria.')
    if (!stable) reasons.push('Baseline did not pass consistently.')
    if (errors) reasons.push('Execution error. No credit for this error.')
    if (detected === false)
      reasons.push(
        `${rule.variant} did not produce the required ${rule.field} mismatch on a stable test.`,
      )
    return {
      candidate,
      requirement,
      rule,
      source: compile(candidate),
      baseline,
      matrix,
      designOK,
      covers,
      stable,
      differs,
      errors,
      detected,
      reasons,
      accepted: !reasons.length,
    }
  })
  const count = (fn: (row: (typeof cases)[number]) => boolean) => cases.filter(fn).length
  const calls = inputs.flatMap((i): { input: number; output: number; ms: number }[] =>
    'failure' in i ? i.calls : 'usage' in i ? Object.values(i.usage) : [],
  )
  const completeUsage = inputs.every((i) => !('failure' in i) || i.calls.length > 0)
  return {
    mode: toolshop ? 'toolshop' : study ? 'holdout' : 'benchmark',
    decision: cases.every((row) => row.accepted) ? 'PASS' : 'REJECT',
    metrics: {
      requirements: cases.length,
      invalid: inputs.length - executable.length,
      completeUsage,
      calls: completeUsage ? calls.length : null,
      accepted: count((r) => r.accepted),
      design: count((r) => r.designOK),
      covered: count((r) => r.covers),
      stable: count((r) => r.stable),
      inconsistent: count((r) => r.differs),
      detected: toolshop ? null : count((r) => r.detected === true),
      executions: rows.length,
      errors: rows.filter((r) => r.status === 'error').length,
      inputTokens: completeUsage ? calls.reduce((sum, c) => sum + c.input, 0) : null,
      outputTokens: completeUsage ? calls.reduce((sum, c) => sum + c.output, 0) : null,
      generationMs: completeUsage ? calls.reduce((sum, c) => sum + c.ms, 0) : null,
    },
    cases,
  }
}
export type Assessment = ReturnType<typeof assess>
