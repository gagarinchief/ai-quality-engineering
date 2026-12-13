import type { APIRequestContext } from '@playwright/test'
import { catalog, product } from './contracts'
import { read } from './response'

export class ProductsClient {
  constructor(private readonly request: APIRequestContext) {}
  async list(params: { page?: number; sort?: 'price,asc' | 'price,desc' } = {}) {
    return read(await this.request.get('/products', { params }), catalog)
  }
  async search(q: string) {
    return read(await this.request.get('/products/search', { params: { q } }), catalog)
  }
  async byName(name: string) {
    const matches = (await this.search(name)).data.filter((item) => item.name === name)
    const [match] = matches
    if (!match || matches.length !== 1)
      throw new Error(`Expected one seeded product named "${name}", found ${matches.length}`)
    return match
  }
  async get(id: string) {
    return read(await this.request.get(`/products/${id}`), product)
  }
  async related(id: string) {
    return read(await this.request.get(`/products/${id}/related`), product.array())
  }
}
