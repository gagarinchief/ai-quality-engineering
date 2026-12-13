import type { APIRequestContext } from '@playwright/test'
import { z } from 'zod'
import { cart, id } from './contracts'
import { checkStatus, read } from './response'

export class CartsClient {
  constructor(private readonly request: APIRequestContext) {}
  async create() {
    const result = await read(await this.request.post('/carts'), z.object({ id }), 201)
    return result.id
  }
  async get(cartId: string) {
    return read(await this.request.get(`/carts/${cartId}`), cart)
  }
  async add(cartId: string, productId: string, quantity = 1) {
    checkStatus(
      await this.request.post(`/carts/${cartId}`, { data: { product_id: productId, quantity } }),
      200,
    )
  }
  async setQuantity(cartId: string, productId: string, quantity: number) {
    checkStatus(
      await this.request.put(`/carts/${cartId}/product/quantity`, {
        data: { product_id: productId, quantity },
      }),
      200,
    )
  }
  async remove(cartId: string, productId: string) {
    checkStatus(await this.request.delete(`/carts/${cartId}/product/${productId}`), 204)
  }
  async dispose(cartId: string) {
    // Checkout or a deletion test may have already consumed the cart.
    checkStatus(await this.request.delete(`/carts/${cartId}`), 204, 404)
  }
}
