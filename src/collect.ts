import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { cells, collect, holdout } from './protocol'

async function recordStudy() {
  const dir = 'runs/study'
  mkdirSync(dir, { recursive: true })
  for (const name of ['complete.json', 'index.html', 'report.json'])
    rmSync(`${dir}/${name}`, { force: true })
  // Interleave modes within a model and alternate which mode runs first.
  for (const family of [cells.slice(0, 2), cells.slice(2)]) {
    for (const [index, r] of holdout.entries()) {
      for (const cell of index % 2 ? [...family].reverse() : family) {
        const result = await collect(r, cell)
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
