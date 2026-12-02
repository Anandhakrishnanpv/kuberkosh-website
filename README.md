# KuberKosh Industrial Solutions store

B2B store for industrial, agriculture and borewell products. Customers build a **quote list**, send it,
receive a **priced quotation online**, and **accept it to place the order**. No public prices and no card
payments, as agreed with the owner: every sale goes through a quotation.

## What it does

**Storefront** (same design as the earlier static site)
- Catalogue: groups, categories, products, search with suggestions, sorting
- **Get a quote** on every product adds it to the quote list (product options such as "10 HP" are carried over)
- Quote list: change quantities, add notes, add unlisted items by name or part number, send with company, GSTIN and delivery location
- Customer accounts: sign up, sign in, saved details, list of all quotes and orders, change password
- Guests can send requests too; they get a private link and can use **Track a quote** (reference + email)
- Quotation page: line prices, discount, freight, GST, total, validity, terms; **Accept and place order** (with PO number) or **Decline**; **Print / save as PDF**
- Order progress: received → under review → quotation sent → accepted → dispatched → delivered, with dispatch details
- Contact form, WhatsApp buttons, sitemap.xml, robots.txt, structured data for search engines

**Admin panel** at `/admin/`
- Dashboard: new requests, quotes awaiting reply, orders to dispatch, order value, money still to collect, received this month, a **Needs attention** list (requests waiting over a day, quotes expiring or expired, slow dispatches, unpaid balances), 30-day chart
- **Search everything** box at the top: quotes, invoice and PO numbers, products, customers, messages
- Quotes & orders: tabs by status, filters (dates, who handles it, source), pages, CSV export of the filtered list
- Quote page: price each line (list prices fill in automatically), discount / freight / GST, send or resend, assign to a team member, copy as a new quote, change status, notes (internal or shown to the customer), order and dispatch updates
- **Payments**: record each payment (UPI, bank transfer, cheque…), see paid and balance; customers see it on their order page
- **Proforma invoices**: numbered automatically (prefix and next number in Settings), printable with your bank details, emailed on request
- Record phone / WhatsApp enquiries; turn a contact-form message into a quote with one click
- Products: add, edit, duplicate, hide, feature, internal **list price**, photos (optimised to HD), options, specifications; **bulk** show / hide / feature / move / change prices by % / delete; **CSV export and import** (checked before saving)
- Categories and menu groups
- **Customers**: profile with all quotes, order value, paid and balance; internal notes; add accounts for phone customers (earlier guest quotes are linked); reset passwords; disable accounts; CSV export
- Messages from the contact form (unread filter, mark all read, make quote)
- **Reports**: any date range or presets (this month, financial year…): requests, quotations accepted %, order value, average order, payments received, money to collect, response time, month-by-month chart, top customers, top products, sales by category, sources; CSV exports
- **Website**: announcement bar, home banner text, About page text, vision and mission, and upload new banner photos
- **Team**: admins (everything) and staff (daily work only: no settings, website, team, deleting, imports or backups); reset team passwords
- **Activity log**: who changed what and when
- Settings: company details, GSTIN, WhatsApp, alert email, quotation defaults, invoice numbering and bank details, brands, social links, test email, **database backup download**, my password, sign out other devices

## Run it on this computer

Needs **Node.js 22.13 or newer** (24 recommended).

```powershell
npm install
npm start
```

Open http://localhost:4300 and the admin panel at http://localhost:4300/admin/.

On the first start the database is created in `data/` and filled with the 76 products from `src/catalog.mjs`.
An admin account is created and its sign-in details are written to `data/admin-credentials.txt`.
Sign in, change the password under **Settings → My password**, then delete that file.
(To choose the first admin yourself, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first start.)

After the first start, **the admin panel is the place to edit products**; `src/catalog.mjs` is only the starting data.

## Photos (HD)

- **One product at a time:** Admin → Products → open the product → drop a photo on the Image box. Any JPG/PNG/WebP up to 20 MB is
  converted to 1600, 800 and 400 px WebP automatically; HD screens and the click-to-zoom view get the 1600 px version.
- **Many at once:** name each photo after the product's web address (e.g. `borewell-camera.jpg`, or `hero.jpg` for the home banner),
  put them in one folder and run `npm run images -- "C:\path\to\folder"` (add `--cover` for scene photos that should fill the square).
  Restart the server afterwards. Replaced originals are kept in `source/replaced-images/`.
- Photo sources and licences: `source/IMAGE-CREDITS.md`.

## Email

Without email settings, everything is saved and visible in the admin panel, but no emails are sent.
To send emails (new request alerts to you, confirmations and quotations to customers), set the `SMTP_*`
values from `.env.example`. With Gmail / Google Workspace, use an App Password.

## Put it online

The earlier site ran on GitHub Pages, which can only host fixed files. This version has a server and a database,
so it needs a Node.js host with a **persistent disk** for the `data/` folder.

**Free hosting is set up: Render (free plan) + Supabase Storage. Follow [DEPLOY-RENDER.md](DEPLOY-RENDER.md)** (settings in `render.yaml`).
With `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` set, the database and photos are saved to Supabase and restored on every start (`server/cloud.mjs`). Other options:

- **Render** (Web Service + Disk), **Railway** (with a Volume), or **Fly.io** (with a Volume)
- Any VPS (Hostinger, DigitalOcean, AWS Lightsail): run `npm start` behind Nginx with HTTPS, kept running with `pm2`

Settings on the host:
- Start command `npm start`, build command `npm install`
- `SITE_URL` = your address, `DATA_DIR` = the persistent disk path, `TRUST_PROXY=1`, plus the `SMTP_*` values
- Then point `kuberkoshindustriesolutions.com` at the host (one DNS record) and set the same address in **Settings → Website address**

**Back up `data/` regularly** (it holds the database and uploaded images).

## Files

| Path | What |
|---|---|
| `server/index.mjs` | Web server, page routes, customer API and admin API |
| `server/db.mjs` | Database tables, first-run import, quote totals |
| `server/views.mjs` | Storefront page templates |
| `server/auth.mjs` | Passwords, sign-in sessions, rate limits |
| `server/mail.mjs` | Email sending |
| `server/admin.mjs` | Admin API (quotes, payments, invoices, reports, products, customers, settings) |
| `server/cloud.mjs` | Saves the database and photos to Supabase Storage for free hosting |
| `server/public/store.js`, `store.css` | Storefront behaviour and extra styles |
| `server/public/admin/` | Admin panel |
| `src/site.css`, `src/img`, `src/fonts` | Shared styles, product photos, brand logos, fonts |
| `src/catalog.mjs` | Starting catalogue (used once, on first start) |
| `data/` | Database and uploads (created on first start, not in Git) |
| `scripts/build.mjs` | The old static GitHub Pages build, kept for reference (`npm run build`) |

## Security notes
- Passwords stored as scrypt hashes; sessions in HttpOnly, SameSite cookies
- Sign-in, sign-up, quote and contact forms are rate-limited and have a spam trap
- API writes accept only JSON from this site's own pages (cross-site requests are refused)
- Uploaded images are checked by their content (JPG, PNG, WebP only, up to 20 MB)
- Every admin change is recorded in the activity log; staff accounts cannot change settings, delete records, import or download backups
- Guests can open a quotation only with its private link; customers only see their own quotes
- Content Security Policy and other protective headers on every page

Inter and Manrope fonts: SIL Open Font License. Brand names and logos are trademarks of their respective owners.
