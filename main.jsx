import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { menu, price } from './orders'
import Checkout, { Counter } from './Checkout'
import Admin from './Admin'
import './style.css'

function Icon({ name, size = 21 }) {
  const paths = {
    bag: 'M4 7h16l1 14H3L4 7Zm5 2V6a3 3 0 0 1 6 0v3',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    close: 'm6 6 12 12M6 18 18 6',
    lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}

const empty = { haleem: 0, biryani: 0 }

function readCart() {
  try {
    const saved = JSON.parse(sessionStorage.getItem('kitchen-cart'))
    if (menu.every(({id}) => Number.isInteger(saved[id]) && saved[id] >= 0 && saved[id] <= 20))
      return { haleem: saved.haleem, biryani: saved.biryani }
  } catch { /* In-memory cart still works without storage. */ }
  return empty
}

function Menu() {
  const [cart, setCart] = useState(readCart)
  const [review, setReview] = useState(location.hash === '#checkout')
  const count = cart.haleem + cart.biryani
  const total = menu.reduce((sum, d) => sum + d.price * cart[d.id], 0)

  function change(id, delta) {
    setCart(prev => ({ ...prev, [id]: Math.max(0, Math.min(20, prev[id] + delta)) }))
  }
  function open(checkout) {
    const hash = checkout ? '#checkout' : '#menu'
    history[checkout ? 'pushState' : 'replaceState'](null, '', hash)
    setReview(checkout)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const sync = () => setReview(location.hash === '#checkout')
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    try { sessionStorage.setItem('kitchen-cart', JSON.stringify(cart)) } catch { /* Optional. */ }
  }, [cart])
  const [detail, setDetail] = useState(null)
  const popup = useRef(null)
  const [confirmed, setConfirmed] = useState(false)
  if (review && (count || confirmed)) return <Checkout {...{ cart, change, total }}
    close={() => { setConfirmed(false); open(false) }}
    clear={() => { setConfirmed(true); setCart(empty) }} />
  return <>
    <section className="hero">
      <div className="kicker">Hyderabadi kitchen</div>
      <h1>Slow cooked.<br /><em>Full of flavour.</em></h1>
    </section>
    <div id="menu" className="section-title"><h2>Our menu</h2><span>2 dishes</span></div>
    <div className="menu">
      {menu.map(dish => <article className="dish" key={dish.id}>
        <button className="dish-photo" aria-label={'View ' + dish.name} onClick={() => {
          setDetail(dish)
          popup.current.showModal()
        }}>
          <img alt={dish.name} src={'./' + dish.id + '.jpg'} />
        </button>
        <div className="dish-info">
          <span className="diet"><i />Non-veg</span>
          <h3>{dish.name}</h3>
          <p>{dish.description}</p>
          <div className="buy">
            <strong>{price(dish.price)}</strong>
            <Counter {...{ dish, cart, change }} />
          </div>
        </div>
      </article>)}
    </div>
    <dialog ref={popup} aria-labelledby="dish-title" onClick={e => {
      if (e.target === popup.current) popup.current.close()
    }}>
      {detail && <article>
        <button className="close" aria-label="Close" onClick={() => popup.current.close()}><Icon name="close" /></button>
        <img src={'./' + detail.id + '.jpg'} alt="" />
        <div className="dialog-copy">
          <div className="spread"><h2 id="dish-title">{detail.name}</h2><strong>{price(detail.price)}</strong></div>
          <p>{detail.description}</p>
          <div className="buy">
            <Counter dish={detail} {...{ cart, change }} />
            <button className="back" onClick={() => popup.current.close()}>Done</button>
          </div>
        </div>
      </article>}
    </dialog>
    <aside className="dock"><div className="wrap spread">
      <div className="order-help"><Icon name="bag" size={24} /><div>
        <strong>{count ? 'Your order' : 'Choose your dishes'}</strong>
        <p>Delivery details on the next step.</p>
      </div></div>
      <button className="primary cart-total" disabled={!count} onClick={() => open(true)}>
        <span aria-live="polite">{count ? (count + (count === 1 ? ' item' : ' items') + ' · ' + price(total) + ' · Checkout') : 'Add items to continue'}</span>
        <Icon name="arrow" />
      </button>
    </div></aside>
  </>
}

function App() {
  const admin = new URLSearchParams(location.search).has('admin')
  return <>
    <header><div className="wrap spread">
      <a className="brand" href="./" aria-label="Sultana’s Kitchen menu">
        <svg width="42" height="42" viewBox="0 0 44 44" fill="none" aria-hidden="true">
          <path fill="currentColor" d="M2 21h40c-1 9-8 16-17 16h-6C10 37 3 30 2 21Z" />
          <path d="M13 39h18M1 18h42M12 13c4-4-4-5 0-9m9 9c5-5-4-7 1-12m9 12c5-4-4-5 0-9" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
        <span>Sultana’s <span>Kitchen</span></span>
      </a>
      <a className="nav-link" href={admin ? './' : '#menu'}>{admin ? 'Back to menu' : 'View menu'} <Icon name="arrow" size={17} /></a>
    </div></header>
    <main className="wrap">
      {admin ? <Admin /> : <Menu />}
    </main>
    {!admin && <footer className="wrap spread">
      <span>Sultana’s Kitchen</span>
      <a className="back" href="?admin"><Icon name="lock" size={14} /> Kitchen login</a>
    </footer>}
  </>
}

createRoot(document.getElementById('root')).render(<App />)
