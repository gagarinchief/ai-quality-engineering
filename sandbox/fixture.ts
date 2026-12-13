import { type APIRequestContext, test as base, expect, type TestInfo } from '@playwright/test'
import { CartsClient } from '../companion/src/api/carts.client'
import { ProductsClient } from '../companion/src/api/products.client'
import { names, type Sku, startStore } from './store'

type State = Record<Sku | 'status' | 'lines', number>

class Cart {
  private readonly carts: CartsClient
  private readonly products: ProductsClient
  private readonly ids: string[] = []
  private readonly keys = new Map<Sku, string>()
  private status = 201
  private active = ''
  constructor(
    private readonly request: APIRequestContext,
    private readonly info: TestInfo,
  ) {
    this.carts = new CartsClient(request)
    this.products = new ProductsClient(request)
  }
  async fresh() {
    this.active = await this.carts.create()
    this.ids.push(this.active)
    this.status = 201
  }
  private async key(sku: Sku) {
    const key = this.keys.get(sku) ?? (await this.products.byName(names[sku])).id
    this.keys.set(sku, key)
    return key
  }
  async add(sku: Sku, quantity: number) {
    const product_id = await this.key(sku)
    this.status = (
      await this.request.post(`/carts/${this.active}`, { data: { product_id, quantity } })
    ).status()
  }
  async set(sku: Sku, quantity: number) {
    const product_id = await this.key(sku)
    this.status = (
      await this.request.put(`/carts/${this.active}/product/quantity`, {
        data: { product_id, quantity },
      })
    ).status()
  }
  async remove(sku: Sku) {
    const id = await this.key(sku)
    this.status = (await this.request.delete(`/carts/${this.active}/product/${id}`)).status()
  }
  async observe(): Promise<State> {
    const { cart_items } = await this.carts.get(this.active)
    const count = (sku: Sku) =>
      cart_items
        .filter((i) => i.product.name === names[sku])
        .reduce((sum, i) => sum + i.quantity, 0)
    return {
      status: this.status,
      lines: cart_items.length,
      pliers: count('pliers'),
      hammer: count('hammer'),
      cutter: count('cutter'),
    }
  }
  check(state: State, field: keyof State, expected: number) {
    const actual = state[field]
    this.info.annotations.push({
      type: 'observed',
      description: JSON.stringify({ field, expected, actual }),
    })
    expect.soft(actual, `AQE assertion [${field}]`).toBe(expected)
  }
  async close() {
    await Promise.all(this.ids.map((id) => this.carts.dispose(id)))
  }
}

export const test = base.extend<{ cart: Cart }>({
  cart: async ({ playwright }, use, info) => {
    const variant = info.project.name
    const store = variant === 'toolshop' ? null : await startStore(variant)
    try {
      const request = await playwright.request.newContext({
        baseURL: store?.url ?? 'http://web',
        timeout: 5000,
        extraHTTPHeaders: { Accept: 'application/json' },
      })
      try {
        const cart = new Cart(request, info)
        try {
          await cart.fresh()
          await use(cart)
        } finally {
          await cart.close()
        }
      } finally {
        await request.dispose()
      }
    } finally {
      await store?.close()
    }
  },
})
