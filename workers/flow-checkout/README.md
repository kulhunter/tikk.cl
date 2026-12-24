# Tikk checkout API (Cloudflare Worker + D1 + Flow)

This is the server-side payment boundary. Do not put Flow credentials in browser JavaScript or GitHub Pages.

## Required account setup
1. Create a Cloudflare D1 database named `tikk-orders`.
2. Apply `schema.sql` with `wrangler d1 execute tikk-orders --remote --file=workers/flow-checkout/schema.sql`.
3. Replace `database_id` in wrangler.toml with the D1 database ID.
4. Create a Worker named `tikk-checkout` and deploy this directory with Wrangler.
5. Bind D1 as `DB`.
6. Add Worker secrets: `FLOW_API_KEY` and `FLOW_SECRET_KEY`. Never commit these values.
7. Set `FLOW_API_BASE` to the Flow production API base after merchant approval; use Flow sandbox credentials and sandbox API base for tests.
8. Route `api.tikk.cl/*` to this Worker and confirm TLS/DNS.
9. Test a real low-value purchase, webhook confirmation, rejected payment and duplicate notification before launch.

## Endpoints
- `GET /health`
- `POST /checkout` with `{productId:"single"|"pack3", email, gift:{type,data}}`
- `POST /flow/confirm` (Flow server-to-server notification)
- `GET /flow/return?token_ws=...`
- `GET /orders/status?token=...`
- `GET /gifts/:id` (paid orders only)

The order is created server-side before redirecting to Flow. Only a server-verified Flow status of 2 marks it paid. A browser return alone never marks an order paid.

## Important pre-launch checks
- Confirm the exact Flow signature algorithm and endpoint version against the merchant's current Flow documentation and test credentials.
- Add rate limiting, bot protection, email delivery and operational alerts before broad advertising.
- Publish terms, refund/cancellation policy and privacy notice that match the actual business.
- The browser creator is wired to this API and sends the finished experience payload to the server before redirecting to Flow. The API itself is not deployed or reachable until the Cloudflare Worker, D1 binding, DNS route and Flow credentials are configured. Do not enable live sales before end-to-end tests pass.
