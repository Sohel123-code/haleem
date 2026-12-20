import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { handle } from './supabase/functions/razorpay-orders/handler.js'

test('guest checkout, address, server prices, signature, capture and webhook retry', async () => {
  let serve, saved, paid = false, confirmed = false
  const oldFetch = globalThis.fetch
  const secret = 'local-testing-only'
  const origin = 'https://sultanas-kitchen.vercel.app'
  const mock = { RAZORPAY_KEY_ID:'rzp_live_fixture', RAZORPAY_KEY_SECRET:secret,
    SUPABASE_URL:'https://example.org', SUPABASE_SERVICE_ROLE_KEY:'mock' }
  globalThis.Deno = { env:{get:key => mock[key]}, serve:fn=>{serve=fn} }
  const order = { id:'order_Fixture', amount:67000, currency:'INR', notes:{source:'sultanas_kitchen'} }
  const payment = { id:'pay_Fixture', order_id:order.id, currency:'INR', amount:67000 }
  globalThis.fetch = async (url, options) => {
    const b = options.body && JSON.parse(options.body)
    if (url.endsWith('/v1/orders')) {
      assert.equal(b.amount, 67000)
      assert.equal(b.address, undefined)
      return Response.json(order)
    }
    if (url.endsWith('/kitchen_checkouts')) {
      saved = b
      return new Response(null,{status:201})
    }
    if (url.endsWith('/payments/pay_Fixture'))
      return Response.json({...payment,status:paid?'captured':'authorized',captured:paid})
    if (url.endsWith('/rpc/confirm_kitchen_payment')) {
      assert.equal(b.p_order,saved.order_id)
      assert.equal(b.p_amount,saved.amount_paise)
      assert.equal(b.p_payment,payment.id)
      confirmed=true
      return Response.json(true)
    }
    throw Error('Unexpected endpoint')
  }
  try {
    await import('./supabase/functions/kitchen-checkout/index.ts')
    const post = (payload, site = origin) => serve(new Request('https://example.org',{
      method:'POST', headers:{origin:site,'Content-Type':'application/json'}, body:JSON.stringify(payload),
    }))
    const input = { action:'create',name:'Test customer',phone:'9000000000',address:'Test street, City – 500001',
      haleem:2,biryani:1,amount:1 }
    assert.equal((await post(input,'https://unrelated.invalid')).status,403)
    for(const invalid of [{address:' '},{phone:'123'},{biryani:-1},{haleem:1.5},{haleem:0,biryani:0}])
      assert.equal((await post({...input,...invalid})).status,400)
    assert.equal(saved,undefined)
    const result = await (await post(input)).json()
    assert.equal(result.id,order.id)
    assert.equal(result.amount,67000)
    assert.equal(saved.address,input.address)
    assert.deepEqual([saved.haleem,saved.biryani],[2,1])
    const verify = { action:'verify',order:order.id,payment:payment.id,signature:'0'.repeat(64) }
    assert.equal((await post(verify)).status,401)
    verify.signature = createHmac('sha256',secret).update(order.id+'|'+payment.id).digest('hex')
    assert.equal((await post(verify)).status,202)
    assert.equal(confirmed,false)
    paid=true
    assert.deepEqual(await (await post(verify)).json(),{paid:true})
    assert.equal(confirmed,true)
    const raw = JSON.stringify({ event:'order.paid',payload:{
      order:{entity:{...order,amount_paid:67000,amount_due:0,status:'paid'}},
      payment:{entity:{...payment,status:'captured',captured:true}},
    }})
    const confirm = async (id,pid,amount) => id === order.id && pid === payment.id && amount === 67000
    const receipt = await handle(new Request('https://example.org',{method:'POST',body:raw,
      headers:{'x-razorpay-signature':createHmac('sha256',secret).update(raw).digest('hex')}}),{secret,confirm})
    assert.equal(receipt.status,200)
  } finally { globalThis.fetch=oldFetch; delete globalThis.Deno }
})
