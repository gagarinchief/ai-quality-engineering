import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { compile } from './compiler'
import { unseenRules } from './gate'
import { cells, collect, fingerprintFor, holdout, type Rejected, rejected } from './protocol'

async function recordStudy() {
  // Validate that all expected checks fit the DSL before making any calls.
  for (const rule of unseenRules)
    compile({ id: rule.id, program: { steps: rule.steps, assertions: rule.assertions } })
  const dir = 'runs/study'
  mkdirSync(dir, { recursive: true })
  for (const name of ['complete.json', 'index.html', 'report.json'])
    rmSync(`${dir}/${name}`, { force: true })
  // Interleave modes within a model and alternate which mode runs first.
  for (const family of [cells.slice(0, 2), cells.slice(2)]) {
    for (const [index, r] of holdout.entries()) {
      for (const cell of index % 2 ? [...family].reverse() : family) {
        const calls: Rejected['calls'] = []
        let result: Rejected | Awaited<ReturnType<typeof collect>>
        try {
          result = await collect(r, cell, calls)
          compile(result)
        } catch (error) {
          if (
            !(
              error instanceof z.ZodError ||
              error instanceof SyntaxError ||
              (error instanceof Error && error.message.endsWith('duplicate assertion field'))
            )
          )
            throw error
          result = rejected.parse({
            id: r.id,
            mode: cell.mode,
            model: cell.model,
            fingerprint: fingerprintFor(r, cell),
            failure: error.message,
            calls,
          })
          console.log('Invalid response', cell.batch, r.id)
        }
        mkdirSync(`${dir}/${cell.batch}`, { recursive: true })
        writeFileSync(`${dir}/${cell.batch}/${r.id}.json`, `${JSON.stringify(result, null, 2)}\n`)
        console.log(cell.batch, r.id)
      }
    }
  }
  writeFileSync(`${dir}/complete.json`, JSON.stringify(cells.map((c) => c.batch)))
}
recordStudy().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
