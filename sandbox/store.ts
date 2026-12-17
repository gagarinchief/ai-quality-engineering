import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

export const names = {
  pliers: 'Combination Pliers',
  hammer: 'Thor Hammer',
  cutter: 'Bolt Cutters',
} as const
export type Sku = keyof typeof names
type Basket = Map<Sku, number>
const catalog = Object.entries(names).map(([id, name]) => ({
  id,
  name,
  price: 10,
  in_stock: true,
  is_eco_friendly: false,
}))

// One store per test. M variants belong to development, H variants to holdout.
export async function startStore(variant: string) {
  let removed = 0
  let failedEdit = false
  let duplicate = false
  let fractionalRejected = false
  const carts = new Map<string, Basket>()
  const shared: Basket = new Map()
  async function dispatch(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const [resource, id, part, sku] = url.pathname.slice(1).split('/')
    const send = (status: number, body: unknown = {}) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(status === 204 ? undefined : JSON.stringify(body))
    }
    if (url.pathname === '/products/search') {
      const data = catalog.filter((p) => p.name === url.searchParams.get('q'))
      return send(200, { current_page: 1, per_page: 9, total: data.length, data })
    }
    if (resource !== 'carts') return send(404)
    if (!id && req.method === 'POST') {
      const key = randomUUID()
      carts.set(key, variant === 'M10' ? shared : new Map())
      return send(201, { id: key })
    }
    const basket = id && carts.get(id)
    if (!basket) return send(404)
    if (req.method === 'GET') {
      const cart_items = [...basket].map(([key, quantity]) => ({
        product_id: key,
        quantity,
        product: catalog.find((p) => p.id === key),
      }))
      return send(200, { id, cart_items })
    }
    if (req.method === 'DELETE') {
      if (!part) carts.delete(id)
      else if (part === 'product' && sku) {
        removed = basket.get(sku as Sku) ?? 0
        if (variant === 'M04') basket.clear()
        else if (variant === 'H07' && failedEdit) basket.delete('hammer')
        else basket.delete(sku as Sku)
      } else return send(404)
      return send(204)
    }
    const edit = req.method === 'PUT' && part === 'product' && sku === 'quantity'
    if (!edit && req.method !== 'POST') return send(405)
    let data = ''
    for await (const chunk of req) data += chunk
    const { product_id: key, quantity: q } = JSON.parse(data) as {
      product_id: Sku
      quantity: number
    }
    if (!Object.hasOwn(names, key)) return send(422)
    if (variant === 'H03' && q === 0 && basket.get(key) === 1) basket.delete(key)
    if (!Number.isInteger(q)) fractionalRejected = true
    if (variant === 'H04' && !Number.isInteger(q)) basket.delete('cutter')
    if (!Number.isInteger(q)) return send(variant === 'M06' ? 200 : 422)
    if (q <= 0) return send(variant === 'M05' && q === 0 ? 200 : 422)
    const current = basket.get(key) ?? 0
    if (edit && !current) return send(404)
    let next = edit ? q : current + q
    if (variant === 'H01' && !edit && !current && key === 'pliers') next += removed
    if (variant === 'H11' && edit && fractionalRejected) return send(422)
    if (variant === 'H05' && edit && key === 'pliers' && basket.has('cutter'))
      basket.set('cutter', q)
    if (
      variant === 'H08' &&
      key === 'hammer' &&
      !current &&
      [...carts.values()].some((cart) => cart !== basket && cart.has('hammer'))
    )
      return send(400)
    if (variant === 'H09' && edit && current === q) next += current
    if (variant === 'H10' && duplicate && key === 'cutter') return send(400)
    if (key === 'hammer' && next > 1) {
      failedEdit = edit
      duplicate = !edit && current > 0
      if (variant === 'H06' && !edit && !current) basket.delete('pliers')
      if (edit && variant === 'M09') basket.set(key, next)
      const allow =
        !edit && ((variant === 'M07' && current === 0) || (variant === 'M08' && current > 0))
      if (!allow) return send(400)
    }
    if (variant === 'M01' && !edit && !current && q > 1) next = 1
    if (variant === 'M02' && !edit && current) next = q
    if (variant === 'M03' && edit) next = current + q
    basket.set(key, next)
    return send(200, { result: 'updated' })
  }
  const server = createServer((req, res) => {
    dispatch(req, res).catch(() => res.destroy())
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No loopback port')
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      server.close()
      server.closeAllConnections()
      await once(server, 'close')
    },
  }
}
