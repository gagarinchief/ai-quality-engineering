import { readFileSync } from 'node:fs'
import { compile } from './compiler'
import { type Control, unseenRules } from './gate'
import { type Cell, fingerprintFor, holdout, planFor, rejected, trial } from './protocol'

export function readCell(dir: string, cell: Cell) {
  return holdout.map((r) => {
    const value = JSON.parse(readFileSync(`${dir}/${cell.batch}/${r.id}.json`, 'utf8'))
    const entry = trial.or(rejected).parse(value)
    if (
      entry.id !== r.id ||
      entry.model !== cell.model ||
      entry.mode !== cell.mode ||
      entry.fingerprint !== fingerprintFor(r, cell)
    )
      throw Error(`Wrong or stale response: ${cell.batch}/${r.id}`)
    if (!('failure' in entry)) compile(entry)
    return entry
  })
}

export const negatives = ['HO-01', 'HO-11', 'HO-03', 'HO-04', 'HO-09']
export function reference(weaken = false): Control[] {
  return unseenRules.map((r) => {
    const program = { steps: [...r.steps], assertions: [...r.assertions] }
    const design = planFor(program)
    if (weaken) {
      switch (r.id) {
        case 'HO-01':
          design.given = 'existing items'
          break
        case 'HO-11':
          design.when.pop()
          break
        case 'HO-03':
          design.then.splice(1, 1)
          break
        case 'HO-04':
          program.assertions = program.assertions.filter((a) => a !== 'cutter=1')
          break
        case 'HO-09':
          program.steps.pop()
          break
      }
    }
    return { id: r.id, mode: 'control', design, program }
  })
}
