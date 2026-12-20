import React, { useEffect, useState } from 'react'
import { db, price, menu } from './orders'

function Orders({ rows, refresh, error }) {
  return <section className="page">
    <div className="spread">
      <h1>Orders</h1>
      {db && <button className="back" onClick={() => db.auth.signOut()}>Sign out</button>}
    </div>
    <div className="spread toolbar">
      <span>Latest 100 orders · Updates every 15 seconds</span>
      {refresh && <button className="back" onClick={refresh}>Refresh</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {!error && !rows.length && <section className="panel empty"><h2>No orders yet</h2>
      <p>New orders will appear here.</p></section>}
    <div className="orders">
      {rows.map(row => <article key={row.payment_id} className="panel">
        <div className="spread"><strong>{row.payment_id}</strong><span className="badge">Paid</span></div>
        <small>{new Date(row.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })}</small>
        <h3>{row.name || 'Customer'}</h3>
        {row.phone && <a href={'tel:' + row.phone}>{row.phone}</a>}
        {row.email && <p>{row.email}</p>}
        {row.address && <p>{row.address}</p>}
        <small>{row.order_id}</small>
        {row.needs_review && <p role="alert">Verify this order in Razorpay before preparing.</p>}
        <div className="order-items">{menu.map(dish => row[dish.id] > 0 &&
          <div key={dish.id}>{row[dish.id]} × {dish.name}</div>)}</div>
        <div className="spread"><strong>Total</strong><strong>{price(row.amount_paise / 100)}</strong></div>
      </article>)}
    </div>
  </section>
}

export default function Admin() {
  const [state, setState] = useState('loading')
  const [rows, setRows] = useState([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const refresh = () => setTick(n => n + 1)

  useEffect(() => {
    if (!db) return
    const { data: { subscription } } = db.auth.onAuthStateChange((_event, session) => {
      setRows([])
      setMessage('')
      setState(session ? 'checking' : 'login')
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!db || state !== 'checking') return
    let current = true
    db.rpc('is_haleem_admin').then(({ data, error }) => {
      if (!current) return
      setState(error ? 'failed' : data ? 'orders' : 'blocked')
    })
    return () => { current = false }
  }, [state])

  useEffect(() => {
    if (state !== 'orders') return
    let current = true
    const load = async () => {
      const { data, error } = await db.from('haleem_orders').select('*')
        .order('created_at', { ascending: false }).limit(100)
      if (!current) return
      setError(error ? 'Could not load orders. Try again.' : '')
      if (data) setRows(data)
    }
    load()
    const timer = setInterval(load, 15000)
    return () => { current = false; clearInterval(timer) }
  }, [state, tick])

  async function signIn(event) {
    event.preventDefault()
    const email = new FormData(event.currentTarget).get('email').trim().toLowerCase()
    setBusy(true)
    try {
      const { error } = await db.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname + '?admin' },
      })
      setMessage(error ? 'Unable to send the login link. Please retry later.' : 'Check your email for the sign-in link.')
    } finally { setBusy(false) }
  }

  if (state === 'orders') return <Orders {...{rows, refresh, error}} />
  return <section className="panel login">
    <h1>Kitchen login</h1>
    {!db ? <p>Order management is not connected yet.</p> :
      state === 'login' ? <form onSubmit={signIn}>
        <label>Admin email<input type="email" name="email" autoComplete="email" required /></label>
        <button className="primary" disabled={busy}>{busy ? 'Sending…' : 'Email a sign-in link'}</button>
        {message && <p role="status">{message}</p>}
      </form> : state === 'failed' || state === 'blocked' ? <>
        <p>{state === 'blocked' ? 'This account has no kitchen access.' : 'Unable to check your access.'}</p>
        <button className="back" onClick={() => db.auth.signOut()}>Sign out</button>
      </> : <p>Verifying access…</p>}
  </section>
}
