import { readFileSync } from 'node:fs'
import { z } from 'zod'

export const requirement = z.strictObject({
  id: z.string().regex(/^(RQ|HO)-\d\d$/),
  title: z.string().min(1),
  rule: z.string().min(1),
})
export type Requirement = z.infer<typeof requirement>
export const requirements = requirement
  .array()
  .length(10)
  .parse(JSON.parse(readFileSync('benchmark/requirements.json', 'utf8')))
if (new Set(requirements.map((r) => r.id)).size !== requirements.length)
  throw new Error('Duplicate requirement ID')

export const design = z.strictObject({
  given: z.string().min(1).max(240),
  when: z.string().min(1).max(300),
  // biome-ignore lint/suspicious/noThenProperty: Given/When/Then data, never a callback.
  then: z.string().min(1).max(240),
})
export const operations = [
  'add_pliers_1',
  'add_pliers_2',
  'add_pliers_0',
  'add_pliers_1.5',
  'add_cutter_1',
  'add_hammer_1',
  'add_hammer_2',
  'set_pliers_4',
  'set_hammer_2',
  'remove_pliers',
  'second_cart',
] as const
export const checks = [
  'status=200',
  'status=204',
  'status=400',
  'status=422',
  'pliers=0',
  'pliers=1',
  'pliers=2',
  'pliers=3',
  'pliers=4',
  'cutter=0',
  'cutter=1',
  'hammer=0',
  'hammer=1',
  'hammer=2',
  'lines=0',
  'lines=1',
  'lines=2',
] as const
export const program = z.strictObject({
  steps: z.array(z.enum(operations)).min(1).max(5),
  assertions: z.array(z.enum(checks)).min(1).max(5),
})
export type Plan = z.infer<typeof design>
export type Program = z.infer<typeof program>
export const turn = z.strictObject({
  ms: z.number().nonnegative(),
  input: z.int().nonnegative(),
  output: z.int().nonnegative(),
})
export const recording = z.strictObject({
  id: requirement.shape.id,
  model: z.string().min(1),
  source: z.literal('ollama'),
  recordedAt: z.iso.datetime(),
  fingerprint: z.string().length(64),
  design,
  program,
  usage: z.strictObject({ designer: turn, automator: turn }),
})
export type Recording = z.infer<typeof recording>
