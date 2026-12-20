import { handle } from './handler.js'

Deno.serve((request) => handle(request, {
  secret: Deno.env.get('RAZORPAY_WEBHOOK_SECRET'),
  dedicatedAccount: Deno.env.get('RAZORPAY_DEDICATED_ACCOUNT_ID'),
  async confirm(order: string, payment: string, amount: number) {
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const response = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/confirm_kitchen_payment', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_order: order, p_payment: payment, p_amount: amount }),
    })
    if (!response.ok) throw Error('Confirmation failed')
    return (await response.json()) === true
  },
  async save(row: Record<string, unknown>) {
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const url = Deno.env.get('SUPABASE_URL')
    if (!key || !url) throw new Error('Database not configured')
    const response = await fetch(url + '/rest/v1/haleem_orders?on_conflict=payment_id', {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      },
      body: JSON.stringify(row),
    })
    await response.body?.cancel()
    if (!response.ok) throw new Error('Order insert failed')
  },
}))
