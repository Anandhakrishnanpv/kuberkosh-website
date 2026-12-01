# Putting the KuberKosh store online with Render

About 20 minutes the first time. You need a GitHub account (you already have `hwyl2020`) and a Render account
(sign up free at render.com with "Sign in with GitHub").

**Cost:** the store keeps its database on a disk, and Render only offers disks on paid plans:
the **Starter** plan (about US$7 a month) plus about US$0.25 a month for the 1 GB disk. Check current prices on render.com/pricing.
The free plan is not suitable: it wipes the database and uploaded photos on every update.

---

## 1. Put the code on GitHub (new private repository)

Keep the existing `hwyl2020/kuberkosh` repository as it is: it serves the current live site on GitHub Pages.

1. On github.com, click **New repository**. Name: `kuberkosh-store`. Choose **Private**. Do not add a README. Click **Create repository**.
2. In this folder, run (PowerShell):

```powershell
git init -b main
```
```powershell
git add .
```
```powershell
git commit -m "KuberKosh store with admin panel"
```
```powershell
git remote add origin https://github.com/hwyl2020/kuberkosh-store.git
```
```powershell
git push -u origin main
```

`node_modules`, `data` (local database), `dist` and `.env` are excluded automatically by `.gitignore`.

## 2. Create the service on Render

1. In the Render dashboard click **New → Blueprint**.
2. Connect GitHub if asked, and give Render access to `kuberkosh-store`. Select it.
3. Render reads `render.yaml` and shows one web service, **kuberkosh**, with a 1 GB disk, region Singapore, Starter plan.
4. It asks for the values marked secret:
   - **ADMIN_PASSWORD**: choose a strong password for your first admin sign-in (email: info@kuberkoshindia.com).
   - **SITE_URL**: leave empty for now.
   - **SMTP_HOST / SMTP_USER / SMTP_PASS / SMTP_FROM**: fill in to send emails (see step 5), or leave empty for now.
5. Click **Apply**. The first build takes 2–4 minutes. When it shows **Live**, open the address it gives you,
   for example `https://kuberkosh.onrender.com`.

## 3. First sign-in

1. Open `https://<your-address>.onrender.com/admin/` and sign in with info@kuberkoshindia.com and the ADMIN_PASSWORD you chose.
2. Go to **Settings → My password** and change it.
3. Check **Settings → Company details** (GSTIN, alert email) and save.

The 76 products are loaded automatically on the first start.

## 4. Connect kuberkoshindustriesolutions.com

1. In Render, open the **kuberkosh** service → **Settings → Custom Domains → Add**. Add `www.kuberkoshindustriesolutions.com`
   (and `kuberkoshindustriesolutions.com`).
2. Render shows the DNS records to add. Add them where the domain is registered (usually a **CNAME** for `www`
   pointing to `kuberkosh.onrender.com`, and an **A** record for the bare domain). Render issues the HTTPS certificate itself.
3. When Render shows the domain as verified:
   - In Render → **Environment**, set `SITE_URL` to `https://www.kuberkoshindustriesolutions.com`.
   - In the admin panel → **Settings → Website address**, enter the same address and save.
   These make emails, quotation links and the sitemap use your domain.

If the domain currently points at GitHub Pages, change those records; the GitHub Pages site then stops being used.

## 5. Email (recommended)

Without it, everything still works, but you are not emailed about new requests and customers don't receive quotations by email
(they can still see them online).

With Google Workspace or Gmail for info@kuberkoshindia.com:
1. Turn on 2-Step Verification on that Google account, then create an **App password** (Google Account → Security → App passwords).
2. In Render → **Environment** set:
   - `SMTP_HOST` = `smtp.gmail.com`, `SMTP_PORT` = `587`
   - `SMTP_USER` = `info@kuberkoshindia.com`, `SMTP_PASS` = the app password
   - `SMTP_FROM` = `KuberKosh Industrial Solutions <info@kuberkoshindia.com>`
3. Save. Render restarts the service. The admin dashboard no longer shows "Email notifications are off".

For another mail provider, use its SMTP server details instead.

## Updating the site later

Change the code, then:

```powershell
git add .
```
```powershell
git commit -m "Describe the change"
```
```powershell
git push
```

Render deploys automatically. Products, quotes and customers are kept on the disk, so they are not affected.
(Products are edited in the admin panel, not in code.)

## Backups

Render takes daily snapshots of the disk (kept about a week). For your own copy, the quotes can be exported anytime
from **Quotes & orders → Export CSV**.

## If something goes wrong

- Render → kuberkosh → **Logs** shows the server output. A line like "KuberKosh store running at …" means it started.
- **Cannot sign in to the admin panel** (forgot the password, or ADMIN_PASSWORD was empty on the first start):
  1. Render → **Environment**: set `ADMIN_PASSWORD` to a new password and add `RESET_ADMIN_PASSWORD` = `1`. Save (the service restarts).
  2. Sign in with info@kuberkoshindia.com and the new password.
  3. Delete the `RESET_ADMIN_PASSWORD` variable again, so the password isn't reset on every restart.
- **Site shows an error after an update:** Render → **Events** lets you roll back to the previous deploy with one click.
