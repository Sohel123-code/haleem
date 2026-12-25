import React, { useEffect, useRef, useState } from 'react'
import { db, price, menu } from './orders'

function Accounts({ onBack }) {
  const [sales, setSales] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function update(dish, delta) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const { data, error } = await db.rpc('kitchen_accounts', dish
        ? { p_dish: dish, p_delta: delta, p_day: sales.day } : {})
      if (error || !data) throw error
      setSales(data)
      setError('')
    } catch {
      setError(dish ? 'Could not confirm the change. Refresh to check the count.'
        : 'Could not load accounts. Try refreshing.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  useEffect(() => { update() }, [])

  return <section className="page accounts">
    <div className="spread">
      <h1>Accounts</h1>
      <button className="back" onClick={onBack}>Back to orders</button>
    </div>
    <section className="sales-summary">
      <div className="spread">
        <strong>Today's sales</strong>
        <button className="back" disabled={busy} onClick={() => update()}>{busy ? 'Updating…' : 'Refresh'}</button>
      </div>
      <div className="sales-amount" aria-live="polite">{sales ? price(sales.today) : '—'}</div>
      {sales && <div className="sales-date">
        <time dateTime={sales.day}>{new Date(sales.day).toLocaleDateString('en-IN',
          { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })} · IST</time>
        <span>{sales.haleem + sales.biryani} sold</span>
      </div>}
    </section>
    {error && <p role="alert">{error}</p>}
    {sales && <>
      <div className="orders" aria-busy={busy}>
        {menu.map(({ id, name }) => <article className="panel" key={id}>
          <div className="spread">
            <div><strong>{name}</strong><small>{price(sales.prices[id])} each</small></div>
            <strong>{price(sales.prices[id] * sales[id])}</strong>
          </div>
          <div className="sales-counter">
            <button aria-label={'Remove one ' + name} disabled={busy || !!error || !sales[id]}
              onClick={() => update(id, -1)}>−</button>
            <output aria-label={name + ' sold today'}>{sales[id]}</output>
            <button aria-label={'Add one ' + name} disabled={busy || !!error}
              onClick={() => update(id, 1)}>+</button>
          </div>
        </article>)}
      </div>
      <div className="spread sales-total">All-time sales <strong>{price(sales.total)}</strong></div>
    </>}
  </section>
}

function Orders({ rows, refresh, error, onPassword, notice }) {
  const [accounts, setAccounts] = useState(false)
  if (accounts) return <Accounts onBack={() => setAccounts(false)} />
  return <section className="page">
    <div className="spread">
      <h1>Orders</h1>
      <button className="back" onClick={() => db.auth.signOut()}>Sign out</button>
    </div>
    <div className="account-actions">
      <button className="primary" onClick={() => setAccounts(true)}>Accounts</button>
      <button className="back" onClick={onPassword}>Set or change password</button>
    </div>
    {notice && <p role="status">{notice}</p>}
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
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const currentUser = useRef(null)
  function switchMode(next) {
    setMessage('')
    setMode(next)
  }
  const refresh = () => setTick(n => n + 1)

  useEffect(() => {
    if (!db) return
    const { data: { subscription } } = db.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id ?? null
      if (event === 'PASSWORD_RECOVERY') switchMode('password')
      if (id && id === currentUser.current) return
      currentUser.current = id
      setRows([])
      setError('')
      if (!id) switchMode('login')
      setState(id ? 'checking' : 'login')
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

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const password = form.get('password')
    const address = email.trim().toLowerCase()
    setBusy(true)
    setMessage('')
    try {
      if (state === 'orders' && mode === 'password') {
        if (password !== form.get('confirm')) {
          setMessage('Passwords do not match.')
          return
        }
        const { error } = await db.auth.updateUser({ password })
        if (error) {
          setMessage(error.code === 'same_password' ? 'Choose a different password.' :
            error.code === 'weak_password' ? 'Choose a stronger password.' :
            'Unable to save your password. Try a fresh reset link.')
          return
        }
        setMode('login')
        setMessage('Password saved. Use it the next time you sign in.')
        return
      }

      if (mode === 'reset') {
        const { error } = await db.auth.resetPasswordForEmail(address, {
          redirectTo: location.origin + location.pathname + '?admin',
        })
        setMessage(error ? (error.status === 429
          ? 'Email limit reached. Use your latest reset email or try again later.'
          : 'Could not request a reset. Please try again later.')
          : 'If this account exists, check your email for the password setup link.')
        return
      }

      const { error } = await db.auth.signInWithPassword({ email: address, password })
      if (error) setMessage(error.status === 429 ? 'Too many attempts. Try again later.'
        : 'Check your email and password, or set a password below.')
    } catch {
      setMessage('Connection failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (state === 'orders' && mode !== 'password') {
    return <Orders {...{rows, refresh, error}} notice={message} onPassword={() => switchMode('password')} />
  }

  const setting = state === 'orders' && mode === 'password'
  const reset = mode === 'reset'
  return <section className="panel login">
    <h1>{setting ? 'Set password' : reset ? 'Set or reset password' : 'Kitchen login'}</h1>
    {!db ? <p>Order management is not connected yet.</p> :
      state === 'login' || setting ? <form key={mode} onSubmit={submit}>
        {!setting && <label>Admin email
          <input type="email" name="email" autoComplete="username" autoCapitalize="none"
            value={email} onChange={e => setEmail(e.target.value)} required />
        </label>}
        {!reset && <label>{setting ? 'New password' : 'Password'}
          <input type="password" name="password" autoComplete={setting ? 'new-password' : 'current-password'}
            minLength={setting ? 12 : undefined} required />
        </label>}
        {setting && <>
          <small>Use at least 12 characters.</small>
          <label>Confirm password<input type="password" name="confirm" autoComplete="new-password" required /></label>
        </>}
        <button className="primary" disabled={busy}>
          {busy ? 'Please wait…' : setting ? 'Save password' : reset ? 'Send reset link' : 'Sign in'}
        </button>
        {message && <p role="status">{message}</p>}
        <button className="back" type="button" disabled={busy}
          onClick={() => switchMode(setting || reset ? 'login' : 'reset')}>
          {setting ? 'Back to orders' : reset ? 'Back to sign in' : 'Set or reset password'}
        </button>
      </form> : state === 'failed' || state === 'blocked' ? <>
        <p>{state === 'blocked' ? 'This account has no kitchen access.' : 'Unable to check your access.'}</p>
        <button className="back" onClick={() => db.auth.signOut()}>Sign out</button>
      </> : <p>Verifying access…</p>}
  </section>
}
