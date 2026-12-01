# KuberKosh Industrial Solutions website: project history

Live site: **https://hwyl2020.github.io/kuberkosh/**
GitHub repository: `hwyl2020/kuberkosh` (public, GitHub Pages from `main` / root)
Project folder: `Downloads\kuberkosh-ecommerce`

---

## Current state (1 Dec 2026)

| | |
|---|---|
| Products | 76 |
| Categories | 19, in 3 groups: Industrial (10), Agriculture (8), Borewell (1) |
| Pages | 103 |
| Action on every product | **Get a quote** (no cart, no prices, no quantity selector) |
| Quote requests | Prepared on the site, sent by the visitor's email or WhatsApp |
| Fonts | Manrope (headings, buttons), Inter (body), stored with the site |
| Contact | +91 70222 85927 · info@kuberkoshindia.com · Bengaluru |

---

## Timeline

### Phase 1 — First website (Oct 2026)
Project: `kuberkosh-site-project2` (folder later removed from the PC).

- Analysed the original Wix site and created six helper agents (front end, design, content, catalogue, SEO, QA).
- Fixed bugs and set up a live local preview.
- Several design rounds: professional e-commerce look, brand logos ("Working With the Best"), About section, social icons in the footer, multiple product images, a filtered shop page modelled on Headphone Zone, high-quality colour-graded photos and animations, and a product page modelled on Headphone Zone.
- Removed a text brand marquee that was not on the original site.
- Awwwards-style version with heavy animation (v3).

### Phase 2 — Speed and polish (Oct 2026, v4.0 to v4.2)
- Removed effects that caused scroll lag: intro loader, page-change curtain, custom smooth scrolling, film grain and custom cursor.
- Fonts stored with the site instead of loading from Google.
- New home page with an animated hero and a shuffling product deck.
- Direct **Get a quote for this product** form on every product page.
- Professional rewrite of all copy; manifesto, product spotlight and "Why KuberKosh" sections.
- Lighter images (480 px and 160 px versions); pages roughly 30% smaller.
- Prepared for GitHub: Git repository, automatic publish workflow, ready-to-upload export.

### Phase 3 — Complete redesign as a simple store (4 Nov 2026)
New project: `kuberkosh-ecommerce`, built from scratch.

- Owner's request: professional e-commerce design, **no Awwwards styling, no buy button, no quantity, only Get a quote**.
- Products taken from the company profile PDF: Motors & Gearboxes, Valves, Gauges, Switchgear, Fuses, Relays & Circuit Breakers, Transformers, Wires & Cables (9 cable types). The 13 products from the Wix catalogue were kept. Total: 36 products in 10 categories.
- Product photos cut from the profile PDF; 20 brand logos from the profile's "Our trusted brands" page.
- Claims in the profile that were unclear or could not be backed up (for example "50+ year lifespan", "<1 ms", "zero leakage") were left out.

### Phase 4 — Layout rounds (4 Nov 2026)
1. **Hero added:** full-width refinery photo with the tagline "Reliable Components. Smarter Operations. A Stronger Tomorrow." plus a category box.
2. **Structured layout:** shared page header on every inner page, alternating section backgrounds, and a new "How to get a quote" section.
3. **Category box removed** from the hero at the owner's request.
4. **Product page redesign:** category label, details table, highlighted quote panel, trust points, information cards and a related-products section.
5. **Labels removed** ("remove all the vibe coded and labelings"), then **rolled back** to the previous version at the owner's request. The label-free version is saved as `kuberkosh-store-no-labels-version-source.zip`.
6. **Fonts and animation:** Manrope and Inter fonts; page-load and text animations (light fade and rise only, switched off for visitors who turn off motion).

### Phase 5 — Agriculture and Borewell, and going live (28 Nov 2026)
- Added everything from the two new brochures (40 products):
  - **Agriculture:** Sprayers & Watering Equipment, Drip Irrigation, Water Sprinklers & Accessories, Mulch Films, Agriculture Pipes & Fittings, Agriculture Sensors & Monitoring, Agriculture Pumps & Motors, Insect Killers & Pest Control.
  - **Borewell:** Submersible pumps, pump motors, submersible cables, borewell pipes (PVC/GI/HDPE/MS), borewell camera, water level sensors, drilling equipment.
- Menu regrouped into **Industrial ▾ / Agriculture ▾ / Borewell**, with Industrial and Agriculture overview pages.
- Tested: 72 page/screen-size checks clean, 0 broken links out of 10,165.
- **Published** to GitHub Pages after the owner's approval: https://hwyl2020.github.io/kuberkosh/ (checked live, including the 404 page).

### 1 Dec 2026
- Full project zip: `kuberkosh-website-complete.zip`.
- This history file.

---

## How to update the site

1. Edit products in `src/catalog.mjs` (add a photo at `src/img/products/<slug>.webp` and `<slug>-400.webp`).
2. Build and preview:
   ```bash
   npm run build
   npm run serve
   ```
   Preview at http://localhost:4300/kuberkosh/
3. Publish: build with `SITE_URL=https://hwyl2020.github.io/kuberkosh`, copy `dist/` into `.deploy/`, commit and push.

## Files

| File | Contents |
|---|---|
| `kuberkosh-website-complete.zip` | Whole project: finished site, source, images, scripts, brochures |
| `kuberkosh-store-github-pages.zip` | Finished site only, ready to upload |
| `kuberkosh-store-source.zip` | Source project only |
| `kuberkosh-store-no-labels-version-source.zip` | The label-free version that was rolled back |

## Still open

- **Quote form service:** add a Formspree or Web3Forms address in `src/catalog.mjs` (`formEndpoint`) so requests send straight from the site.
- **Own domain:** connect `kuberkoshindustriesolutions.com` (one DNS record), then rebuild with that address.
- **Photos:** many images are cut from brochures (low resolution or computer-generated, and some show the Schneider Electric logo). Replace them with real product photos when available.
- **Social media links** for the footer.
- **Product names to confirm:** for example "Compact Actuated Valve", "Bolt-Mount Industrial Fuses", "IoT Based Monitoring Solutions" and "Agriculture Motors (AC / DC)".

### Phase 6 — Full store with backend and admin panel (1 Dec 2026)
- Node.js server with a SQLite database (`server/`), seeded once from `src/catalog.mjs`. Same design and URLs as the static site.
- Quote list (cart for quotations), customer accounts, guest tracking, online quotations with GST / freight / discount,
  accept-to-order with PO number, order and dispatch tracking, printable quotation (PDF), contact messages.
- Admin panel at `/admin/`: dashboard, quotes and orders, phone enquiries, products with image upload, categories,
  customers, messages, settings, admin users, CSV export.
- Email notifications through SMTP when configured.
- Needs a Node.js host with a persistent disk; GitHub Pages can no longer host the full site. See README.
