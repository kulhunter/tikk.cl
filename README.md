# Tikk

Tikk is a Spanish-language product for creating personalized digital gifts and sharing them through a link. The visual identity is an original 8-bit / pixel-art system, with readable body typography and mobile-first layouts.

## Gift experiences
- Aventura Pixel: a branching mini-adventure with choices and a personalized ending.
- Carta sorpresa: a personal digital letter with recipient, sender, message, optional public image URL and closing.
- Nuestra historia: a timeline of memories and chapters.
- Calendario sorpresa: daily surprises that unlock from a selected start date.
- ¿Cuánto me conoces?: a custom question-and-answer challenge.
- Invitación interactiva: date, place, message and WhatsApp RSVP.
- Mazo Rompehielo: a question deck for couples and people getting to know each other, adapted from the separate Rompehielo repository.

## Current publishing model
The site is static and deploys through GitHub Pages. Gift content is encoded into the URL fragment (#regalo=), so the recipient can open the experience without an account or server-side database. This keeps the initial product lightweight, but means:
- Anyone with the complete link can view the gift.
- Gift content is not encrypted.
- Very large payloads can create long URLs.
- A changed gift requires a newly generated link.
- There is no account, cloud backup, gift-management dashboard or private server storage yet.
- Images are referenced by public HTTPS URL; image files are not uploaded to Tikk.

Do not use the current static generator for sensitive information.

## Payment
No payment provider is connected yet. The product architecture should retain the on-site creator and use a hosted checkout (initial recommendation: Mercado Pago Checkout Pro for Chile; Flow is an alternative). Configure a merchant account and payment return/notification flow before enabling paid activation. Do not show a purchase button that implies payment has been processed until that integration exists.

## SEO
Included: Spanish metadata and canonical URLs; robots.txt; XML sitemap; llms.txt; an informational page for AI discovery; landing pages for digital gifts, digital letters, birthday gifts, couple questions, invitations and surprise calendars; JSON-LD WebSite / Organization / WebPage markup.

When a custom domain is selected, update all canonical URLs, sitemap URLs, llms.txt, Open Graph URLs and robots.txt.

## Local development
Open index.html through a local static server (not file://) so the Rompehielo JSON data can load:

    python3 -m http.server 8000

Then visit http://localhost:8000.

## Source and attribution
The curated question data in data/rompehielo.json is adapted from kulhunter/Rompehielo. See THIRD_PARTY_NOTICES.md for the MIT attribution.