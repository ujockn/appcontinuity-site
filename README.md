# appcontinuity.com

Marketing site for AppContinuity. Vite + vanilla JS + Three.js + GSAP ScrollTrigger.

Deploys to [appcontinuity.com](https://appcontinuity.com) via GitHub Pages.

- `npm install`
- `npm run dev`: local dev server
- `npm run build`: production build to `dist/` (static files, no server needed)
- `npm run preview`: serve `dist/` on http://localhost:4173
- `npm run indexnow`: after a deploy is live, resubmit sitemap URLs to IndexNow (Bing, which also feeds Copilot and ChatGPT search). Pass specific URLs to submit only those: `node tools/indexnow.mjs https://appcontinuity.com/articles/new-page/`

## Structure
- `index.html`: all copy as real HTML (SEO, screen readers); meta + Open Graph
- `hire/index.html`: crawlable hiring page for RevenueCat and Stripe integration on this stack
- `src/scene.js`: procedural WebGL world (core entitlement, three platform forms, links, tokens)
- `src/audio.js`: Web Audio synth sounds (off by default)
- `src/scramble.js`: glitch text effect (accessible twin text)
- `src/main.js`: loader, scroll → scene state, reveals, sound toggle, form
- `src/attribution.js`: first-touch `utm_*`, landing page, and referrer, attached to fit-check and checklist signup submissions
- `public/llms.txt` and `public/llms-full.txt`: plain-language summaries for AI crawlers
- `tools/indexnow.mjs`: IndexNow submission helper
- `tools/`: screenshot / icon / OG image scripts (Playwright + system Chrome)

## Before going live
- Form: set `FORM_ENDPOINT` in `src/main.js` to a form backend; empty = thank-you state only (nothing is sent).

## Authoring a new page

Link every new page from pages that are already crawled, on the day it ships. Do not leave a page only reachable from its own URL.

For a new hiring or services page, follow the same crawl rules: register it in `vite.config.js`, link it from the homepage and main navigation, and add it to `public/sitemap.xml`, `public/llms.txt`, and `public/llms-full.txt`.

For a new article:

- Add the page under `articles/<slug>/index.html`, and register it in `vite.config.js`.
- List it on the home page (the notes list in the problem section) and on `articles/index.html` the day it ships.
- Add a “Related reading” block that links to every sister article, and add the new article to the related-reading block on each existing article.
- Open the “Quick answers” section with the full sentence a developer would type into ChatGPT for that problem, and keep the FAQPage JSON-LD identical to the visible questions and answers.
- Add the same short factual box used on the other articles (what AppContinuity does and what it costs), matching `public/llms.txt` exactly.
- Add the URL to `public/sitemap.xml`, `public/llms.txt`, and `public/llms-full.txt`.
- After the GitHub Pages deploy is live, run `npm run indexnow` (or pass the new URL) so Bing is notified.

Do not add `noindex` to a small page unless there is a real reason. The unsubscribe page stays `noindex`.

## Waitlist

Public switches live in `src/site-config.js`. Change a value, commit, and push to `main`.

- `waitlistEnabled`: leave `false` until an Integration is actually booked. When `true`, the fit-check form becomes a waitlist form.
- `waitlistNextOpening`: a plain date or month (for example `12 January 2027`), shown only when the waitlist is on. No countdowns.

The public Integration price is $6,500. For the first three good-fit Integration clients, Integration is $4,900 instead of $6,500, in exchange for a short case study or quote. State that factually. Do not add a remaining-spot count.
