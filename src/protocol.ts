import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { call } from './agents'
import {
  checks,
  operations,
  type Program,
  program,
  type Requirement,
  requirement,
  turn,
} from './domain'

export const holdout = requirement
  .array()
  .length(10)
  .parse(JSON.parse(readFileSync('benchmark/holdout.json', 'utf8')))
export const models = ['qwen2.5:14b', 'qwen2.5-coder:14b'] as const
export const modes = ['single', 'pair'] as const
export const cells = models.flatMap((model, i) =>
  modes.map((mode) => ({
    model,
    mode,
    batch: (i === 0 ? 'general-' : 'coder-') + mode,
  })),
)
export type Cell = (typeof cells)[number]

// Business vocabulary for the plan. It is scored independently of the executable program.
const phrases: Record<Program['steps'][number], string> = {
  add_pliers_1: 'add one pair of pliers',
  add_pliers_2: 'add two pairs of pliers',
  add_pliers_0: 'add zero pliers',
  'add_pliers_1.5': 'add 1.5 pliers',
  add_cutter_1: 'add one cutter',
  add_hammer_1: 'add one hammer',
  add_hammer_2: 'add two hammers',
  set_pliers_4: 'set pliers to four',
  set_hammer_2: 'set hammers to two',
  second_cart: 'switch to a fresh cart',
  remove_pliers: 'remove pliers',
}
const scenario = z.strictObject({
  given: z.enum(['empty cart', 'existing items']),
  when: z
    .array(z.enum(Object.values(phrases)))
    .min(1)
    .max(5),
  // biome-ignore lint/suspicious/noThenProperty: structured Given/When/Then data.
  then: z.array(z.enum(checks)).min(1).max(5),
})
export type Scenario = z.infer<typeof scenario>
export function planFor(expected: Program): Scenario {
  return {
    given: 'empty cart',
    when: expected.steps.map((s) => phrases[s]),
    // biome-ignore lint/suspicious/noThenProperty: structured Given/When/Then data.
    then: [...expected.assertions],
  }
}
export function designErrors(plan: Scenario, expected: Program) {
  const truth = planFor(expected)
  const errors: string[] = []
  if (plan.given !== truth.given) errors.push('Given must start with an empty cart.')
  if (JSON.stringify(plan.when) !== JSON.stringify(truth.when))
    errors.push('When changed the actions, their order or repetition.')
  if (JSON.stringify([...plan.then].sort()) !== JSON.stringify([...truth.then].sort()))
    errors.push('Then must match all and only the stated status and final counts.')
  return errors
}

const common = `Read the shopping cart requirement. Start with an empty cart. Preserve action order. Count an attempted, rejected or repeated operation as a separate action. A request for two units is one action. A new cart requires an explicit switch. Adding increments and setting replaces. Lines count distinct products. Assert only the HTTP status of the LAST action and every explicitly stated final count. Use each final field exactly once.`
const planPrompt =
  'Design a Given/When/Then test using the supplied business vocabulary. When lists actions, Then lists final facts.'
const codePrompt = `Write an executable test program. Use only these steps: ${operations.join(', ')}. Assertions: ${checks.join(', ')}. The requirement is authoritative.`
const joint = z.strictObject({ design: scenario, program })
const fields = {
  id: requirement.shape.id,
  model: z.enum(models),
  recordedAt: z.iso.datetime(),
  fingerprint: z.string().length(64),
  design: scenario,
  program,
}
export const trial = z.union([
  z.strictObject({ ...fields, mode: z.literal('single'), usage: z.strictObject({ joint: turn }) }),
  z.strictObject({
    ...fields,
    mode: z.literal('pair'),
    usage: z.strictObject({ designer: turn, automator: turn }),
  }),
])
export type Trial = z.infer<typeof trial>

export function fingerprintFor(r: Requirement, cell: Cell) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        cell,
        r,
        common,
        planPrompt,
        codePrompt,
        phrases,
        checks,
        operations,
        42,
        0,
        320,
        640,
      ]),
    )
    .digest('hex')
}
export const rejected = z.strictObject({
  id: requirement.shape.id,
  mode: z.enum(modes),
  model: z.enum(models),
  fingerprint: z.string().length(64),
  failure: z.string().min(1),
  calls: z.array(turn.extend({ content: z.string() })).max(2),
})
export type Rejected = z.infer<typeof rejected>
export async function collect(
  r: Requirement,
  cell: Cell,
  trace: Rejected['calls'],
): Promise<Trial> {
  const { model, mode } = cell
  const meta = { id: r.id, model, mode, fingerprint: fingerprintFor(r, cell) }
  if (mode === 'single') {
    const answer = await call(
      model,
      [common, planPrompt, codePrompt].join('\n'),
      r,
      joint,
      640,
      trace,
    )
    return trial.parse({
      ...meta,
      ...answer.result,
      recordedAt: new Date().toISOString(),
      usage: { joint: answer.usage },
    })
  }
  const plan = await call(model, [common, planPrompt].join('\n'), r, scenario, 320, trace)
  const code = await call(
    model,
    [common, codePrompt].join('\n'),
    { requirement: r, design: plan.result },
    program,
    320,
    trace,
  )
  return trial.parse({
    ...meta,
    recordedAt: new Date().toISOString(),
    design: plan.result,
    program: code.result,
    usage: { designer: plan.usage, automator: code.usage },
  })
}
