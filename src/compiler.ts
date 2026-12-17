import { program, type Recording, requirement } from './domain'

const commands: Record<Recording['program']['steps'][number], string> = {
  add_pliers_1: "add('pliers', 1)",
  add_pliers_2: "add('pliers', 2)",
  add_pliers_0: "add('pliers', 0)",
  'add_pliers_1.5': "add('pliers', 1.5)",
  add_hammer_1: "add('hammer', 1)",
  add_hammer_2: "add('hammer', 2)",
  add_cutter_1: "add('cutter', 1)",
  set_hammer_2: "set('hammer', 2)",
  set_pliers_4: "set('pliers', 4)",
  second_cart: 'fresh()',
  remove_pliers: "remove('pliers')",
}

// Validate again at the code generation boundary. No free text reaches the source file.
export function compile(input: Pick<Recording, 'id' | 'program'>) {
  const id = requirement.shape.id.parse(input.id)
  const { steps, assertions } = program.parse(input.program)
  const fields = assertions.map((a) => a.split('=')[0])
  if (new Set(fields).size !== fields.length) throw new Error(`${id}: duplicate assertion field`)
  return [
    `test('${id}', async ({ cart }) => {`,
    ...steps.map((step) => `  await cart.${commands[step]}`),
    '  const state = await cart.observe()',
    ...assertions.map((a) => {
      const [key, value] = a.split('=')
      return `  cart.check(state, '${key}', ${value})`
    }),
    '})',
  ].join('\n')
}
export function generateSpec(inputs: Pick<Recording, 'id' | 'program'>[]) {
  return `${["import { test } from './fixture'", ...inputs.map(compile)].join('\n\n')}\n`
}
