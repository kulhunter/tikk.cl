# Tikk

Tikk is a Chile-first platform for personalized digital gifts, games and invitations. Main domain: https://tikk.cl.

## Product architecture
- `tikk.cl`: main storefront and discovery hub.
- `jueguitos.tikk.cl`: games and interactive experiences.
- `invitaciones.tikk.cl`: invitations and RSVPs.
- Recipient segments: couples, family, friends and pets.

The subdomain landing pages are prepared in `/jueguitos/` and `/invitaciones/` as path-based previews. GitHub Pages on this repository currently publishes only the apex custom domain. To activate true subdomains, configure DNS and separate Cloudflare Pages/Workers hosting (or another host) for each subdomain; do not assume a GitHub Pages folder automatically becomes a subdomain.

## Experiences
Aventura Pixel, Carta sorpresa, Nuestra historia, Calendario sorpresa, ¿Cuánto me conoces?, Invitación interactiva and Mazo Rompehielo.

## Current state and sales readiness
The creator now sends completed experience payloads to the checkout API and redirects to Flow. The API is not yet deployed or reachable: the Cloudflare Worker + D1 backend scaffold is under `workers/flow-checkout/` and still requires Cloudflare account deployment, Flow merchant credentials, DNS routing and end-to-end verification. Do not accept live payments until the API is deployed and successful, failed, duplicate and webhook flows are tested.

Proposed launch pricing in the storefront: CLP $2,990 per experience and CLP $6,990 for a 3-pack. Confirm before making these prices chargeable.

## Security
Legacy `#regalo=` links encode content in the URL and are not encrypted. Paid gifts should use opaque gift IDs and the API's paid-only read endpoint. Never place payment secrets in client-side code.

## Development
Serve locally with `python3 -m http.server 8000`.

## Assets and attribution
See THIRD_PARTY_NOTICES.md.
