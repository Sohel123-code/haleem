# Dum House

Run `npm run dev` in `haleem/`. Build with `npm run build` and serve `dist/` at the site root. Run `node webhook.test.js` on Node 24 for local tests using synthetic events and a simulated database.

## Connect Supabase

1. Connect the project MCP server to `pqcsxgtsjagfkqszuddk`. Apply [the database migration](supabase/migrations/202612200001_haleem_orders.sql) once.
2. In Supabase Auth, keep the verified account `mdsohel46940@gmail.com` and enable email/password login. In URL Configuration set the Site URL to `https://sultanas-kitchen.vercel.app` and allow `https://sultanas-kitchen.vercel.app/?admin` for password recovery. In a signed-in kitchen dashboard choose **Set or change password**. Otherwise use **Set or reset password** on the login page and follow the email link. Database policies restrict order reads to the verified admin.
3. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_PUBLISHABLE_KEY` to the project's public `sb_publishable_` key. Keep checkout off.
4. Deploy the `razorpay-orders` Edge Function with the supplied [function configuration](supabase/config.toml). Its public endpoint authenticates requests with a [Razorpay webhook signature](https://razorpay.com/docs/webhooks/validate-test/). Set `RAZORPAY_WEBHOOK_SECRET` in Supabase Edge Function secrets. Never put it or the service role key in frontend variables.

## Verify before enabling checkout

1. In Razorpay, subscribe to [order.paid](https://razorpay.com/docs/webhooks/orders/) at `https://pqcsxgtsjagfkqszuddk.supabase.co/functions/v1/razorpay-orders`. Enter the same webhook secret. Use separate credentials and storage for test and production.
2. Test a signed store notification. Verify that the kitchen dashboard shows one order with the correct payment ID, dish counts, total, contact and delivery details. Replay the notification and confirm that the row count stays the same. Confirm other users cannot read orders.
3. Store `st_UEMnlbSbkvncpV` lists Chicken Haleem at ₹190 and Chicken Biryani at ₹290. Compare the actual event fields with [the handler](supabase/functions/razorpay-orders/handler.js). Generic events can omit basket or address details. Missing details require review in Razorpay. If the event lacks both store ID and matching items, it returns 422. Only for a merchant account dedicated exclusively to this store, set `RAZORPAY_DEDICATED_ACCOUNT_ID` to accept otherwise unidentified events for review. Keep checkout off if item details cannot be verified.
4. After successful verification, set `VITE_RAZORPAY_ENABLED=true` in the frontend deployment and rebuild. Customers choose quantities and pay at [the hosted store](https://rzp.io/rzp/96i95io). The switch only controls links on this site.
