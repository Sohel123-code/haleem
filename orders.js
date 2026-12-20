import { createClient } from '@supabase/supabase-js'

export const menu = [
  { id: 'haleem', name: 'Chicken Haleem', price: 190,
    description: 'Slow-cooked chicken and wheat, finished with ghee and crisp onions.' },
  { id: 'biryani', name: 'Chicken Biryani', price: 290,
    description: 'Dum-cooked chicken layered with fragrant basmati, mint and saffron.' },
]

const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const db = key?.startsWith('sb_publishable_')
  ? createClient('https://pqcsxgtsjagfkqszuddk.supabase.co', key)
  : null

export const price = value => '₹' + value.toLocaleString('en-IN')
export const checkoutUrl = db && import.meta.env.VITE_RAZORPAY_ENABLED === 'true'
  ? 'https://pqcsxgtsjagfkqszuddk.supabase.co/functions/v1/kitchen-checkout'
  : null
