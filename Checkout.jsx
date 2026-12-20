import React, { useEffect, useRef, useState } from 'react'
import { menu, price, checkoutUrl } from './orders'
import './checkout.css'

export function Counter({ dish, cart, change, disabled }) {
  const n = cart[dish.id]
  return <div className="counter">
    {n > 0 && <>
      <button type="button" disabled={disabled} onClick={() => change(dish.id, -1)} aria-label={'Remove one ' + dish.name}>−</button>
      <output aria-label={dish.name + ' quantity'}>{n}</output>
    </>}
    <button type="button" aria-label={'Add one ' + dish.name} disabled={disabled || n >= 20}
      onClick={() => change(dish.id, 1)}>{!n && <span>Add</span>}+</button>
  </div>
}

let sdk
function loadPayment() {
  if (window.Razorpay) return Promise.resolve()
  if (!sdk) sdk = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    const fail = () => {
      clearTimeout(timer)
      script.remove()
      sdk = undefined
      reject(new Error('Razorpay could not load. Please check your connection.'))
    }
    const timer = setTimeout(fail, 15000)
    script.onload = () => { clearTimeout(timer); window.Razorpay ? resolve() : fail() }
    script.onerror = fail
    document.head.appendChild(script)
  })
  return sdk
}

async function send(body) {
  const response = await fetch(checkoutUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.message || 'Unable to complete this request.')
  return result
}

export default function Checkout({ cart, change, total, close, clear }) {
  const [ready, setReady] = useState(null)
  const [status, setStatus] = useState('')
  const [message, setMessage] = useState('')
  const [payment, setPayment] = useState(null)
  const lastOrder = useRef(null)
  const lock = useRef(false)

  async function check() {
    setReady(null)
    try {
      const res = await fetch(checkoutUrl, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
      setReady(res.ok && (await res.json()).ready === true)
    } catch { setReady(false) }
  }
  useEffect(() => { if (checkoutUrl) check(); else setReady(false) }, [])

  async function verify(details) {
    setPayment(details)
    setStatus('checking')
    try {
      const result = await send(details)
      if (result.paid) {
        setStatus('paid')
        clear()
        return
      }
    } catch { /* Preserve the reference so the customer can recheck safely. */ }
    setStatus('pending')
  }

  async function pay(event) {
    event.preventDefault()
    if (lock.current || !ready) return
    const customer = Object.fromEntries(new FormData(event.currentTarget))
    const fields = { ...cart, name: customer.name.trim(), phone: customer.phone.trim(),
      address: customer.address.trim() + ', ' + customer.city.trim() + ' – ' + customer.pin }
    if (fields.name.length < 2 || customer.address.trim().length < 5 || customer.city.trim().length < 2) {
      setMessage('Please enter your full name, street address and city.')
      return
    }
    lock.current = true
    setStatus('opening')
    setMessage('')
    const reset = () => { lock.current = false; setStatus('') }
    try {
      await loadPayment()
      const identity = JSON.stringify(fields)
      if (lastOrder.current?.identity !== identity) {
        const order = await send({ action: 'create', ...fields })
        if (order.amount !== total * 100) throw Error('The price has changed. Refresh the menu before paying.')
        lastOrder.current = { identity, order }
      }
      const { order } = lastOrder.current
      let answered = false
      const checkout = new window.Razorpay({
        key: order.key, order_id: order.id, amount: order.amount, currency: 'INR',
        name: 'Sultana’s Kitchen',
        description: menu.filter(d => cart[d.id]).map(d => cart[d.id] + ' × ' + d.name).join(', '),
        prefill: { name: fields.name, contact: '+91' + fields.phone },
        theme: { color: '#103c30' },
        modal: { ondismiss: () => { if (!answered) reset() } },
        handler: response => {
          answered = true
          verify({ action: 'verify', order: order.id, payment: response.razorpay_payment_id,
            signature: response.razorpay_signature })
        },
      })
      checkout.open()
    } catch (error) {
      reset()
      setMessage(error.message || 'Unable to open checkout. Please retry.')
    }
  }

  if (payment) return <section className="panel receipt" aria-live="polite">
    <h1>{status === 'paid' ? 'Order confirmed' : status === 'pending' ? 'Confirmation pending' : 'Checking payment…'}</h1>
    <p>Payment reference<br /><strong>{payment.payment}</strong></p>
    {status === 'paid' ? <>
      <p>Your order has been sent to the kitchen.</p>
      <button className="primary" onClick={close}>Back to menu</button>
    </> : status === 'pending' && <>
      <p>Please keep this reference. If your account was debited, do not pay again.</p>
      <button className="primary" onClick={() => verify(payment)}>Check payment status</button>
    </>}
  </section>

  return <section className="checkout">
    <button className="back" onClick={close} disabled={!!status}>← Edit menu</button>
    <h1>Checkout</h1>
    <form onSubmit={pay}>
      <section className="panel">
        <h2>Delivery details</h2>
        <fieldset disabled={!!status}>
          <label>Full name<input name="name" autoComplete="name" minLength={2} maxLength={80} required /></label>
          <label>Mobile number<input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national"
            placeholder="10-digit mobile number" pattern="[6-9][0-9]{9}" title="Enter 10 digits, starting with 6, 7, 8 or 9" maxLength={10} required /></label>
          <label>Delivery address<textarea name="address" autoComplete="street-address" placeholder="House number, street, area and landmark"
            minLength={5} maxLength={320} rows={3} required /></label>
          <div className="locality">
            <label>City<input name="city" autoComplete="address-level2" minLength={2} maxLength={80} required /></label>
            <label>PIN code<input name="pin" autoComplete="postal-code" pattern="[1-9][0-9]{5}" inputMode="numeric" maxLength={6} title="Enter your 6-digit PIN code" required /></label>
          </div>
        </fieldset>
      </section>
      <section className="panel summary">
        <h2>Your order</h2>
        {menu.filter(dish => cart[dish.id]).map(dish => <div className="spread item" key={dish.id}>
          <img src={'./' + dish.id + '.jpg'} alt="" />
          <div><strong>{dish.name}</strong><Counter {...{dish, cart, change}} disabled={!!status} /></div>
          <b>{price(dish.price * cart[dish.id])}</b>
        </div>)}
        <div className="spread total"><strong>Total</strong><strong>{price(total)}</strong></div>
        {message && <p role="alert">{message}</p>}
        {ready === false && <p role="status">Payments are temporarily unavailable. {checkoutUrl &&
          <button type="button" className="back" onClick={check}>Check again</button>}</p>}
        <button className="primary" disabled={!ready || !!status}>{status ? 'Opening Razorpay…' :
          ready === null ? 'Checking availability…' : 'Pay ' + price(total) + ' with Razorpay'}</button>
        <small>We save your delivery details before opening payment.</small>
      </section>
    </form>
  </section>
}
