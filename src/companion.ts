import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sibling = process.env.TOOLSHOP_REPO ?? '../playwright-ecommerce-framework'
const files = ['contracts.ts', 'response.ts', 'products.client.ts', 'carts.client.ts']
function hash(root: string, file: string) {
  const source = readFileSync(join(root, 'src/api', file), 'utf8').replaceAll('\r\n', '\n')
  return createHash('sha256').update(source).digest('hex')
}
for (const file of files) {
  if (hash('companion', file) !== hash(sibling, file))
    throw new Error(`Companion drift in ${file}. Review contract changes before syncing.`)
  console.log(`Matched ${file}`)
}
