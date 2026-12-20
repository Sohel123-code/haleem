const store = 'st_UEMnlbSbkvncpV'
const products = new Map([['li_UEMnlckXQwk7ix', 'haleem'], ['li_UEMnld5HMMfrYf', 'biryani']])
const encoder = new TextEncoder()

async function authentic(raw, signature, secret) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair, 16))
  return crypto.subtle.verify('HMAC', key, bytes, raw)
}

function text(value, limit = 200) {
  return typeof value === 'string' ? value.trim().slice(0, limit) || null : null
}

function addressOf(value) {
  if (typeof value === 'string') return text(value, 500)
  return text(['line1','line2','city','state','zipcode','pincode']
    .map(key => text(value?.[key])).filter(Boolean).join(', '), 500)
}

function itemsOf(lines) {
  if (!Array.isArray(lines) || !lines.length) return null
  const counts = { haleem: 0, biryani: 0 }
  for (const line of lines) {
    const dish = products.get(line?.item_id) || products.get(line?.id) || products.get(line?.product_id)
    const count = Number(line?.quantity)
    if (!dish || !Number.isSafeInteger(count) || count < 1 || count > 10000) return null
    counts[dish] += count
  }
  return counts
}

export async function handle(request, { secret, save, dedicatedAccount, confirm }) {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  if (!secret) return new Response('Webhook not configured', { status: 503 })
  const raw = await request.arrayBuffer()
  if (raw.byteLength > 524288) return new Response(null, { status: 413 })
  if (!await authentic(raw, request.headers.get('x-razorpay-signature') || '', secret))
    return new Response('Invalid signature', { status: 401 })

  let event
  try { event = JSON.parse(new TextDecoder().decode(raw)) }
  catch { return new Response('Invalid JSON', { status: 400 }) }
  const ignore = () => new Response(null, { status: 204 })
  if (event?.event !== 'order.paid') return ignore()
  const p = event.payload?.payment?.entity
  const o = event.payload?.order?.entity
  if (!p || !o || p.status !== 'captured' || p.captured !== true || o.status !== 'paid' ||
      p.order_id !== o.id || !/^pay_[A-Za-z0-9]+$/.test(p.id) || !/^order_[A-Za-z0-9]+$/.test(o.id) ||
      p.currency !== 'INR' || o.currency !== 'INR' || !Number.isSafeInteger(p.amount) ||
      p.amount <= 0 || o.amount !== p.amount || o.amount_paid !== p.amount || o.amount_due !== 0)
    return new Response('Invalid payment or order', { status: 422 })

  if (o.notes?.source === 'sultanas_kitchen' || o.receipt?.startsWith?.('sk_') ||
      (!o.notes?.store_id && !p.notes?.store_id && !o.store_id && !p.store_id && confirm)) {
    try {
      if (await confirm(o.id, p.id, p.amount)) return new Response('Recorded')
      if (o.notes?.source === 'sultanas_kitchen' || o.receipt?.startsWith?.('sk_'))
        return new Response('Checkout missing', { status: 503 })
    } catch { return new Response('Storage unavailable', { status: 503 }) }
  }
  const notes = { ...p.notes, ...o.notes }
  const storeIds = [o.store_id, p.store_id, notes.store_id, o.notes?.store_id, p.notes?.store_id].filter(Boolean)
  if (storeIds.some(id => id !== store)) return ignore()
  const items = itemsOf(o.line_items ?? o.items ?? notes.line_items ?? notes.items)
  // A generic order.paid event can omit the store and basket. Never guess by amount.
  const identified = storeIds.includes(store) || Boolean(items)
  if (!identified && (!dedicatedAccount || event.account_id !== dedicatedAccount))
    return new Response('Missing store reference', { status: 422 })

  const customer = o.customer_details || {}
  const phone = text(p.contact || customer.contact, 20)
  const address = addressOf(customer.shipping_address ?? o.shipping_address ?? notes.address ?? notes.delivery_address)
  const matches = items && items.haleem * 19000 + items.biryani * 29000 === p.amount
  const row = {
    payment_id: p.id, order_id: o.id, amount_paise: p.amount,
    name: text(customer.name || notes.name || notes.customer_name, 100),
    email: text(p.email || customer.email, 254),
    phone: /^\+?\d{7,15}$/.test(phone) ? phone : null, address,
    haleem: items?.haleem ?? null, biryani: items?.biryani ?? null,
    needs_review: !matches || !address || !phone,
  }
  try { await save(row) }
  catch { return new Response('Storage unavailable', { status: 503 }) }
  return new Response('Recorded', { status: 200 })
}
