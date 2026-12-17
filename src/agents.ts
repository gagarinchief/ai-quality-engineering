import { createHash } from 'node:crypto'
import { z } from 'zod'
import {
  checks,
  design,
  operations,
  type Plan,
  program,
  type Requirement,
  recording,
} from './domain'

const designer = `You design black-box cart tests. Turn ALL sentences of the requirement into a single Given/When/Then scenario.
given: starting state, normally "An empty cart".
when: ALL actions from the rule including repeated, rejected or attempted operations in order. Copy everything up to the word Expect. Do not stop at setup.
then: copy the full final Expect sentence including the numeric HTTP status and ALL counts. Never invent success for a rejected request.
Example: "Add one cutter. Attempt to add a negative amount. Expect HTTP 422 and one cutter remaining." becomes {"given":"An empty cart","when":"Add one cutter. Attempt to add a negative amount.","then":"Expect HTTP 422 and one cutter remaining."}`
const automator = `You write executable cart test programs for a Playwright compiler. Translate the acceptance criteria and design literally, using ONLY the listed instructions.
Steps in order: ${operations.join(', ')}.
Assertions: ${checks.join(', ')}.
Always start with an empty cart. second_cart switches to a new empty cart. add_* increments, set_* replaces and remove_pliers deletes only that line.
Use exactly ONE step per explicit action. Do NOT pad a list. A two-unit order is a single add_*_2 step. Stop immediately after the final action.
Check status of the LAST operation and every stated final count. lines counts distinct SKUs. Include one assertion per stated field. Never assert intermediate states.
Example: "Add one cutter. Expect HTTP 200 and one cutter." -> {"steps":["add_cutter_1"],"assertions":["status=200","cutter=1"]}
Example: "Add two pliers then add one hammer. Expect HTTP 200, two pliers and one hammer." -> {"steps":["add_pliers_2","add_hammer_1"],"assertions":["status=200","pliers=2","hammer=1"]}
The original rule is authoritative. Attempted or repeated actions MUST have their own step even if identical to a previous step. Include the explicit final HTTP status even when it is an error. Translate ONLY the supplied task.`

export function fingerprint(r: Requirement, prompts = { designer, automator }) {
  return createHash('sha256')
    .update(JSON.stringify([prompts.designer, prompts.automator, r]))
    .digest('hex')
}

const responseSchema = z.object({
  message: z.object({ content: z.string() }),
  prompt_eval_count: z.int().default(0),
  eval_count: z.int().default(0),
})
export async function call<T>(
  model: string,
  system: string,
  context: unknown,
  schema: z.ZodType<T>,
  budget = 320,
  trace?: { ms: number; input: number; output: number; content: string }[],
) {
  const start = Date.now()
  const format = JSON.parse(
    JSON.stringify(z.toJSONSchema(schema, { target: 'draft-7' }), (key, value) =>
      key === 'maxItems' ? undefined : value,
    ),
  )
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format,
      options: { temperature: 0, seed: 42, num_predict: budget },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(context) },
      ],
    }),
    signal: AbortSignal.timeout(180000),
  })
  if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status} for ${model}`)
  const body = responseSchema.parse(await response.json())
  trace?.push({
    ms: Date.now() - start,
    input: body.prompt_eval_count,
    output: body.eval_count,
    content: body.message.content,
  })
  const result = schema.parse(JSON.parse(body.message.content))
  return {
    result,
    usage: { ms: Date.now() - start, input: body.prompt_eval_count, output: body.eval_count },
  }
}

export function designTest(model: string, r: Requirement) {
  return call(model, designer, r, design)
}
export function automateTest(model: string, r: Requirement, plan: Plan) {
  return call(model, automator, { requirement: r, design: plan }, program)
}

export async function generate(r: Requirement, model: string) {
  const first = await designTest(model, r)
  const second = await automateTest(model, r, first.result)
  return recording.parse({
    id: r.id,
    model,
    source: 'ollama',
    recordedAt: new Date().toISOString(),
    fingerprint: fingerprint(r),
    design: first.result,
    program: second.result,
    usage: { designer: first.usage, automator: second.usage },
  })
}
