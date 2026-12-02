# Putting the KuberKosh store online for free (Render + Supabase)

The code is on GitHub: https://github.com/Anandhakrishnanpv/kuberkosh-website

- **Render (free plan)** runs the website and admin panel.
- **Supabase Storage (free plan)** keeps the database (quotes, customers, products, settings) and uploaded photos safe.
  Render's free plan has no permanent disk, so the store downloads its saved copy from Supabase every time it starts,
  and saves changes back a few seconds after they happen.

**Free-plan limits to know**
- Render puts the site to sleep after 15 minutes without visitors. The next visitor waits about a minute while it wakes up.
- Supabase pauses a free project after about a week with no activity. Opening the Supabase dashboard and clicking
  **Restore** brings it back; visits to the website count as activity.
- A change made in the last few seconds before Render stops the server is saved during shutdown; in rare crashes
  the last few seconds of changes could be lost. Supabase also keeps the saved copy in the `kuberkosh` bucket (Storage), which you can download at any time.
- When the business grows, switch Render to the Starter plan (no sleeping). Nothing else needs to change.

---

## 1. Supabase (storage for data and photos)

1. Sign up at **supabase.com** (Sign in with GitHub is easiest) and click **New project**.
   Name: `kuberkosh`, choose a database password (you won't need it for this), region **Mumbai** (or Singapore), free plan.
2. When the project is ready, open **Project Settings → API** (or **API Keys**) and keep this page open. You need:
   - **Project URL**, like `https://abcdefgh.supabase.co`
   - the **secret key** (API Keys page: a `sb_secret_...` key, or the legacy **service_role** key; click Reveal). **Keep it secret**: it gives full access to the storage.
     Paste it only into Render, never into the website or a chat.

The store creates its private storage bucket (`kuberkosh`) by itself on the first start.

## 2. Render (runs the website)

1. Sign in at **render.com** with GitHub. Click **New → Blueprint** and pick **kuberkosh-website**
   (if it is not listed, click *Configure account* and allow Render to see that repository).
2. Render reads `render.yaml`: one web service **kuberkosh**, **Free** plan, Singapore.
3. Fill in the values it asks for:
   - **SUPABASE_URL**: the Project URL from step 1
   - **SUPABASE_SERVICE_KEY**: the service_role key from step 1
   - **ADMIN_PASSWORD**: a strong password for your first admin sign-in (email: info@kuberkoshindia.com)
   - Leave **SITE_URL** and the **SMTP_** values empty for now.
4. Click **Apply** / **Deploy Blueprint**. The first build takes 3–5 minutes. When it shows **Live**, open the
   address it gives, for example `https://kuberkosh.onrender.com`.
5. In Render's **Logs** you should see `Saving data to Supabase Storage (free hosting mode)`.

## 3. First sign-in

1. Open `https://<your-address>.onrender.com/admin/` and sign in with info@kuberkoshindia.com and your ADMIN_PASSWORD.
2. **Settings → My password**: change it.
3. **Settings → Company details**: check the details, set **Website address** to your onrender.com address, and save.

The 76 products are loaded automatically on the first start. Product photos you upload are saved to Supabase too.

## 4. Updates

Every push to the `main` branch on GitHub redeploys the site automatically. Data is kept, because it lives in Supabase.

## 5. Your own domain (optional, free on Render)

In Render → the **kuberkosh** service → **Settings → Custom Domains**, add `www.kuberkoshindustriesolutions.com`
and add the DNS records Render shows at your domain registrar. Then set `SITE_URL` in Render → **Environment** and
**Settings → Website address** in the admin panel to the same `https://www...` address.

## 6. Email (optional)

To get emailed about new requests and to email quotations, set in Render → **Environment**
(Gmail / Google Workspace needs 2-Step Verification and an **App password**):
`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=info@kuberkoshindia.com`, `SMTP_PASS=<app password>`,
`SMTP_FROM=KuberKosh Industrial Solutions <info@kuberkoshindia.com>`.
Then send a test request from the Contact page and check the alert arrives.
