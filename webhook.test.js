import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { handle } from './supabase/functions/razorpay-orders/handler.js'

const secret = 'only-for-local-tests'
function event() {
  return {
    event: 'order.paid',
    payload: {
      payment: { entity: {
        id: 'pay_X1', order_id: 'order_X1', status: 'captured', captured: true,
        amount: 67000, currency: 'INR', contact: '+910000000000'
      } },
      order: { entity: {
        id: 'order_X1', status: 'paid', amount: 67000, amount_paid: 67000,
        currency: 'INR', amount_due: 0,
        notes: { store_id: 'st_UEMnlbSbkvncpV', address: 'Sample address' },
        line_items: [
          { item_id: 'li_UEMnlckXQwk7ix', quantity: 2 },
          { item_id: 'li_UEMnld5HMMfrYf', quantity: 1 }
        ]
      } }
    }
  }
}
function request(payload, key = secret) {
  const body = JSON.stringify(payload)
  const signature = createHmac('sha256', key).update(body).digest('hex')
  return new Request('https://example.org', {
    method: 'POST', body, headers: { 'x-razorpay-signature': signature }
  })
}

test('verified payment maps dish counts and amount', async () => {
  const rows = []
  const res = await handle(request(event()), { secret, save: row => rows.push(row) })
  assert.equal(res.status, 200)
  assert.equal(rows.length, 1)
  const [r] = rows
  assert.deepEqual([r.haleem, r.biryani, r.amount_paise, r.needs_review], [2, 1, 67000, false])
})

test('rejects forged, unpaid, unrelated and inconsistent events', async () => {
  let writes = 0
  const options = { secret, save: () => writes++ }
  assert.equal((await handle(request(event(), 'wrong'), options)).status, 401)
  for (const [key, value, status] of [['status','created',422], ['amount',10,422],
    ['id','order_different',422], ['store_id','st_other',204]]) {
    const e = event()
    e.payload.order.entity[key] = value
    assert.equal((await handle(request(e), options)).status, status)
  }
  const e = event()
  e.event = 'payment.failed'
  assert.equal((await handle(request(e), options)).status, 204)
  assert.equal(writes, 0)
})

test('missing basket is flagged, never guessed', async () => {
  const e = event()
  delete e.payload.order.entity.line_items
  let saved
  await handle(request(e), { secret, save: row => { saved = row } })
  assert.equal(saved.needs_review, true)
  assert.equal(saved.biryani, null)
  delete e.payload.order.entity.notes.store_id
  assert.equal((await handle(request(e), { secret, save: assert.fail })).status, 422)
})

test('database errors request retry', async () => {
  const res = await handle(request(event()), { secret, save: () => { throw Error('offline') } })
  assert.equal(res.status, 503)
})

test('retries use payment key and ignore duplicates at the database boundary', async () => {
  let serve
  const rows = new Map()
  const original = globalThis.fetch
  globalThis.Deno = {
    serve: fn => { serve = fn },
    env: { get: name => name === 'SUPABASE_URL' ? 'https://example.org' : secret }
  }
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://example.org/rest/v1/haleem_orders?on_conflict=payment_id')
    assert.match(options.headers.Prefer, /resolution=ignore-duplicates/)
    const row = JSON.parse(options.body)
    rows.set(row.payment_id, row)
    return new Response(null, {status: 201})
  }
  try {
    await import('./supabase/functions/razorpay-orders/index.ts')
    for (let i=0; i<2; i++) assert.equal((await serve(request(event()))).status, 200)
    assert.equal(rows.size, 1)
  } finally { globalThis.fetch = original; delete globalThis.Deno }
})
