import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { generate } from './agents'
import { requirements } from './domain'

async function record() {
  const model = process.env.OLLAMA_MODEL ?? 'qwen2.5-coder:14b'
  mkdirSync('runs/live', { recursive: true })
  // Removing the completion marker prevents replay of a partially refreshed batch.
  for (const name of [
    'complete.json',
    'index.html',
    'report.json',
    'failure.json',
    'live.spec.ts',
  ]) {
    rmSync(`runs/live/${name}`, { force: true })
  }
  for (const r of requirements) {
    const result = await generate(r, model)
    writeFileSync(`runs/live/${r.id}.json`, `${JSON.stringify(result, null, 2)}\n`)
    console.log(r.id, result.program.steps.join(' '), result.program.assertions.join(' '))
  }
  writeFileSync(
    'runs/live/complete.json',
    JSON.stringify({ model, ids: requirements.map((r) => r.id) }),
  )
}
record().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
