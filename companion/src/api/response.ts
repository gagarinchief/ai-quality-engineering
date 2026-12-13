import type { APIResponse } from '@playwright/test'
import type { z } from 'zod'

// Report the endpoint and failed fields without dumping credentials or payloads.
export function checkStatus(response: APIResponse, ...expected: number[]) {
  if (!expected.includes(response.status())) {
    throw new Error(
      `${new URL(response.url()).pathname}: expected HTTP ${expected.join(' or ')}, received ${response.status()}`,
    )
  }
}

export async function read<T>(
  response: APIResponse,
  schema: z.ZodType<T>,
  status = 200,
): Promise<T> {
  checkStatus(response, status)
  const path = new URL(response.url()).pathname
  if (!response.headers()['content-type']?.includes('application/json')) {
    throw new Error(`${path}: expected a JSON response`)
  }
  const parsed = schema.safeParse(await response.json())
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join('.') || 'root'} (${i.code})`)
    throw new Error(`${path}: contract mismatch at ${fields.join(', ')}`)
  }
  return parsed.data
}
