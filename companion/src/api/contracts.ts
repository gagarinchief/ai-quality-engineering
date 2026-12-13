import { z } from 'zod'

export const id = z.string().min(1)
const money = z.number().nonnegative()
export const product = z.object({
  id,
  name: z.string().min(1),
  price: money,
  in_stock: z.boolean(),
  is_eco_friendly: z.boolean(),
})
export type Product = z.infer<typeof product>
export const catalog = z.object({
  current_page: z.int().positive(),
  per_page: z.int().positive(),
  total: z.int().nonnegative(),
  data: z.array(product),
})
export const cart = z.object({
  id,
  cart_items: z.array(
    z.object({
      product_id: id,
      quantity: z.int().positive(),
      product,
    }),
  ),
})
export const address = z.object({
  country: z.string().length(2),
  postcode: z.string(),
  house_number: z.string(),
  street: z.string().min(1),
  city: z.string().min(1),
  state: z.string().min(1),
})
export const customer = z.object({
  id,
  email: z.email(),
  first_name: z.string(),
  last_name: z.string(),
})
export const session = z.object({
  access_token: z.string().min(1),
  token_type: z.literal('bearer'),
  expires_in: z.int().positive(),
})
export const receipt = z.object({ id, invoice_number: z.string().regex(/^INV-\d+$/), total: money })
export const invoice = receipt.extend({
  user_id: id,
  status: z.string().min(1),
  billing_city: z.string(),
  billing_postal_code: z.string(),
  invoicelines: z
    .array(
      z.object({
        product_id: id,
        quantity: z.int().positive(),
        unit_price: money,
      }),
    )
    .min(1),
})
export type Address = z.infer<typeof address>
export type Registration = {
  first_name: string
  last_name: string
  email: string
  password: string
  phone: string
  dob: string
  address: Omit<Address, 'postcode'> & { postal_code: string }
}
export type Credentials = Pick<Registration, 'email' | 'password'>
