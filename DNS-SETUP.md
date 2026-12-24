# DNS and subdomain activation checklist

The GitHub Pages project currently serves the apex domain `tikk.cl` using the repository's `CNAME` file. The subdomain landing pages are published as path previews:
- https://tikk.cl/jueguitos/
- https://tikk.cl/invitaciones/

To activate the requested hostnames:
- `jueguitos.tikk.cl`
- `invitaciones.tikk.cl`
- `api.tikk.cl`

the domain DNS provider must be configured and each hostname must point to an independently deployed service/site. This repository cannot create DNS records from GitHub Pages.

Recommended setup:
1. Keep `tikk.cl` on GitHub Pages.
2. Deploy `jueguitos/` as a separate Cloudflare Pages project with custom domain `jueguitos.tikk.cl`.
3. Deploy `invitaciones/` as a separate Cloudflare Pages project with custom domain `invitaciones.tikk.cl`.
4. Deploy `workers/flow-checkout/` as Cloudflare Worker `tikk-checkout`, bind D1 database as `DB`, and route `api.tikk.cl/*` to it.
5. Add the DNS records Cloudflare Pages/Workers asks for and wait for TLS validation.
6. Test each hostname on mobile and desktop before replacing the path links in the main storefront.

Do not point all three hostnames at the GitHub Pages CNAME and assume separate subdomain applications will appear automatically.
