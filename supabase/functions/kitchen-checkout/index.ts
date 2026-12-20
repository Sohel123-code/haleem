const get = (name: string) => Deno.env.get(name) || ''
const key = get('RAZORPAY_KEY_ID').trim()
const secret = get('RAZORPAY_KEY_SECRET').trim()
const role = get('SUPABASE_SERVICE_ROLE_KEY')
const base = get('SUPABASE_URL') + '/rest/v1/'
const configured = key.startsWith('rzp_live_') && !!secret && !!role
const origins = ['https://sultanas-kitchen.vercel.app', 'http://localhost:4187', 'http://127.0.0.1:4187', 'http://localhost:5173']
const encoder = new TextEncoder()

async function db(path: string, body: object) {
  const res = await fetch(base + path, {
    method: 'POST', body: JSON.stringify(body),
    headers: { apikey: role, Authorization: 'Bearer ' + role, 'Content-Type': 'application/json' },
  })
  if (!res.ok) throw Error('Database unavailable')
  return res
}

async function razorpay(path: string, body?: object) {
  const res = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(11000),
    headers: { Authorization: 'Basic ' + btoa(key + ':' + secret), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw Error('Gateway unavailable')
  return res.json()
}

async function validSignature(order: string, payment: string, sig: string) {
  if (!/^[0-9a-f]{64}$/i.test(sig)) return false
  const mac = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const bytes = Uint8Array.from(sig.match(/../g)!, pair => parseInt(pair, 16))
  return crypto.subtle.verify('HMAC', mac, bytes, encoder.encode(order + '|' + payment))
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get('origin') || ''
  if (origin && !origins.includes(origin)) return new Response(null, { status: 403 })
  const headers = {
    'Access-Control-Allow-Origin': origin || origins[0],
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Cache-Control': 'no-store', Vary: 'Origin',
  }
  const reply = (data: object, status = 200) => Response.json(data, { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method === 'GET') return reply({ ready: configured })
  if (request.method !== 'POST') return reply({}, 405)
  if (!configured) return reply({ message: 'Online payment is not available yet.' }, 503)
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({}, 415)
  const raw = await request.text()
  if (raw.length > 4096) return reply({}, 413)
  let data
  try { data = JSON.parse(raw) } catch { return reply({}, 400) }
  if (!data || typeof data !== 'object') return reply({}, 400)
  try {
    if (data.action === 'verify') {
      const { order, payment, signature } = data
      if (![order, payment, signature].every(x => typeof x === 'string') ||
          !/^order_[a-zA-Z0-9]+$/.test(order) || !/^pay_[a-zA-Z0-9]+$/.test(payment) ||
          !await validSignature(order, payment, signature)) return reply({}, 401)
      const p = await razorpay('payments/' + payment)
      if (p.id !== payment || p.order_id !== order || p.currency !== 'INR') return reply({}, 409)
      if (p.status !== 'captured' || !p.captured) return reply({ paid: false }, 202)
      const saved = await db('rpc/confirm_kitchen_payment',
        { p_order: order, p_payment: payment, p_amount: p.amount })
      return await saved.json() === true ? reply({ paid: true }) : reply({}, 409)
    }
    if (data.action !== 'create') return reply({}, 400)
    const { haleem, biryani } = data
    const name = typeof data.name === 'string' ? data.name.trim() : ''
    const phone = typeof data.phone === 'string' ? data.phone.trim() : ''
    const address = typeof data.address === 'string' ? data.address.trim() : ''
    if (![haleem, biryani].every(n => Number.isInteger(n) && n >= 0 && n <= 20) ||
        !haleem && !biryani || name.length < 2 || name.length > 80 ||
        !/^[6-9][0-9]{9}$/.test(phone) || address.length < 8 || address.length > 500)
      return reply({ message: 'Check your name, mobile number and complete address.' }, 400)
    const amount = 19000 * haleem + 29000 * biryani
    const order = await razorpay('orders', {
      amount, currency: 'INR', receipt: 'sk_' + crypto.randomUUID(),
      notes: { source: 'sultanas_kitchen' },
    })
    if (!/^order_[a-zA-Z0-9]+$/.test(order.id) || order.currency !== 'INR' ||
        order.amount !== amount) throw Error('Unexpected order')
    await db('kitchen_checkouts', {
      order_id: order.id, name, phone, address, haleem, biryani, amount_paise: amount,
    })
    return reply({ id: order.id, amount, key })
  } catch {
    return reply({ message: 'Could not reach the payment service. Please try again.' }, 502)
  }
})
