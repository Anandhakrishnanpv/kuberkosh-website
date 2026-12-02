// Server-rendered storefront pages. Same markup and classes as the static build (scripts/build.mjs),
// now fed from the database, plus the quote list, accounts and quotation pages.
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { imageUrls, STATUS_LABEL, UPLOAD_DIR } from "./db.mjs";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const slugify = (s) => s.toLowerCase().replace(/&/g, "-and-").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (s) => (s ? new Date(s.replace(" ", "T") + (s.length <= 19 ? "Z" : "")).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const num = (n) => Number(n).toLocaleString("en-IN", { maximumFractionDigits: 3 });

// ---------------------------------------------------------------- icons
const ICONS = {
  motor: '<path d="M3 8h11v9H3zM14 10h4l3 2v3h-7M6 8V5h5v3M6 17v2M11 17v2"/>',
  valve: '<path d="M7 4h10M12 4v6M3 12h4l5-2 5 2h4v6h-4l-5-2-5 2H3z"/>',
  gauge: '<circle cx="12" cy="12" r="9"/><path d="m12 12 4-4M7 15h.01M7 10h.01M12 7h.01"/>',
  panel: '<path d="M4 3h16v18H4zM12 3v18M7 7h2M7 11h2M15 7h2M15 11h2M16 16l-2 3h3l-2 2"/>',
  fuse: '<path d="M8 7h8v10H8zM10 7V3h4v4M10 17v4h4v-4M12 9l-1 3h2l-1 3"/>',
  breaker: '<path d="M6 3h12v18H6zM10 8h4v8h-4zM10 12h4M9 3v2M15 3v2M9 19v2M15 19v2"/>',
  transformer: '<path d="M4 10h16v10H4zM8 10V6M12 10V6M16 10V6M7 6h2M11 6h2M15 6h2M8 14v3M12 14v3M16 14v3"/>',
  cable: '<path d="M3 7c6 0 6 10 12 10h6M3 12c4 0 5 3 7 4M3 17c3 0 4-1 5-2M15 7h6"/>',
  pump: '<circle cx="10" cy="13" r="6"/><path d="M10 7V3h7M16 13h5M10 13h.01M6 19l-2 2h12l-2-2"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2"/>',
  mail: '<path d="M3 5h18v14H3zM3 7l9 6 9-6"/>',
  pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  truck: '<path d="M2 6h12v10H2zM14 10h4l4 3v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  tools: '<path d="M14 7a4 4 0 0 0 5 5l-9 9a2.8 2.8 0 0 1-4-4l9-9a4 4 0 0 1-1-1zM14 7l3-3 3 3-3 3"/>',
  hands: '<path d="m3 10 5-4 4 2 4-2 5 4-5 7-2 1-3-2-3 1zM12 8l-3 3 2 2 3-2 3 3"/>',
  doc: '<path d="M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.2 6L12 16.7 6.5 19.6l1.2-6L3.2 9.4l6.1-.8z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  print: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M6 14h12v7H6z"/>',
};
export const icon = (n, s = 20) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ICONS.pump}</svg>`;
const WA_ICON = '<svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.2A9.8 9.8 0 0 0 3.6 17l-1.4 4.8 5-1.3A9.8 9.8 0 1 0 12 2.2zm0 17.8a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8.9c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1l-.5-.3z"/></svg>';

// ---------------------------------------------------------------- view context helpers
export function makeView(cat, site, user) {
  const { groups, categories, products } = cat;
  const catOf = (slug) => categories.find((c) => c.slug === slug);
  const inCat = (slug) => products.filter((p) => p.category === slug);
  const catsIn = (g) => categories.filter((c) => c.group_slug === g);
  const inGroup = (g) => products.filter((p) => catOf(p.category)?.group_slug === g);
  const visibleGroups = groups.filter((g) => catsIn(g.slug).length);
  const groupHref = (g) => (catsIn(g).length > 1 ? `/${g}.html` : `/category/${catsIn(g)[0]?.slug}.html`);
  const groupOf = (slug) => groups.find((g) => g.slug === slug);
  const groupCrumb = (c) => (catsIn(c.group_slug).length > 1 ? [{ name: groupOf(c.group_slug).name, href: groupHref(c.group_slug) }] : []);
  const wa = (text) => `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`;
  const catImage = (c) => { const p = products.find((x) => x.slug === c.image) || inCat(c.slug)[0]; return p ? p.image : c.image; };
  return { groups: visibleGroups, categories, products, catOf, inCat, catsIn, inGroup, groupHref, groupCrumb, wa, site, user, catImage };
}

// Browsers pick the size they need: 400 px on phones, 800 px normally, 1600 px on HD / retina screens.
const img = (image, alt, sizes, eager = false) => {
  const u = imageUrls(image);
  const parts = [[u.small, 400], [u.src, 800], [u.large, 1600]].filter(([f], i, a) => a.findIndex(([g]) => g === f) === i);
  const set = parts.length > 1 ? ` srcset="${parts.map(([f, w]) => `${f} ${w}w`).join(", ")}" sizes="${sizes}"` : "";
  return `<img src="${u.src}"${set} width="800" height="800" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
};

// Banner photos (hero, about): <name>.webp plus optional <name>-1920.webp / <name>-2560.webp made by scripts/hd-images.mjs.
// A banner uploaded in Admin > Website (data/uploads/site) takes the place of the built-in one.
const SITE_IMG = path.join(path.resolve(import.meta.dirname, ".."), "src/img/site");
const SITE_UP = path.join(UPLOAD_DIR, "site");
function banner(name, w, h, alt, sizes, eager = false, cls = "") {
  const up = existsSync(path.join(SITE_UP, `${name}.webp`));
  const dir = up ? SITE_UP : SITE_IMG, url = up ? "/uploads/site" : "/assets/img/site";
  const extra = [1920, 2560].filter((x) => existsSync(path.join(dir, `${name}-${x}.webp`)));
  let v = ""; try { v = `?v=${Math.round(statSync(path.join(dir, `${name}.webp`)).mtimeMs).toString(36)}`; } catch {}
  const set = extra.length ? ` srcset="${url}/${name}.webp${v} ${w}w, ${extra.map((x) => `${url}/${name}-${x}.webp${v} ${x}w`).join(", ")}" sizes="${sizes}"` : "";
  return `<img${cls ? ` class="${cls}"` : ""} src="${url}/${name}.webp${v}"${set} width="${w}" height="${h}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}
const paras = (t) => String(t || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("\n      ");

// "Get a quote" on a product adds it to the quote list (JavaScript); without JavaScript it opens the product page.
const addBtn = (p, cls = "", label = "Get a quote") => `<a class="btn btn-quote${cls ? ` ${cls}` : ""}" href="/products/${p.slug}.html" data-add="${esc(p.slug)}" data-name="${esc(p.name)}" data-img="${esc(imageUrls(p.image).small)}" data-unit="${esc(p.unit || "pcs")}">${label}</a>`;
const quoteBtn = (cls = "") => `<a class="btn btn-quote${cls ? ` ${cls}` : ""}" href="/quote-list.html">Get a quote</a>`;

const CARD_SIZES = "(max-width: 575px) 50vw, (max-width: 991px) 33vw, 260px";
const card = (v, p, heading = "h3") => {
  const c = v.catOf(p.category);
  return `<article class="card" data-name="${esc(p.name.toLowerCase())}" data-search="${esc([p.name, c.name, p.summary, p.brand, p.sku, ...(p.options || []).flat()].join(" ").toLowerCase())}">
  <a class="card-img" href="/products/${p.slug}.html" tabindex="-1" aria-hidden="true">${img(p.image, "", CARD_SIZES)}</a>
  <div class="card-body">
    <a class="card-cat" href="/category/${c.slug}.html">${esc(c.short || c.name)}</a>
    <${heading} class="card-title"><a href="/products/${p.slug}.html">${esc(p.name)}</a></${heading}>
    <p class="card-text">${esc(p.summary)}</p>
    ${addBtn(p, "btn-block")}
  </div>
</article>`;
};

const crumbs = (items) => `<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li>${items
  .map((it, i) => `<li>${icon("chevron", 14)}${i === items.length - 1 || !it.href ? `<span aria-current="page">${esc(it.name)}</span>` : `<a href="${it.href}">${esc(it.name)}</a>`}</li>`)
  .join("")}</ol></nav>`;

const announce = (v) => !v.site.announcement ? "" : `<div class="announce">${v.site.announcementLink ? `<a href="${esc(v.site.announcementLink)}">${esc(v.site.announcement)}</a>` : `<span>${esc(v.site.announcement)}</span>`}</div>`;
const header = (v, nav) => `<a class="skip" href="#main">Skip to content</a>
${announce(v)}
<div class="topbar"><div class="wrap topbar-in">
  <div class="topbar-contact"><a href="${v.site.phoneHref}">${icon("phone", 15)}${esc(v.site.phone)}</a><a href="mailto:${esc(v.site.email)}">${icon("mail", 15)}${esc(v.site.email)}</a></div>
  <div class="topbar-links"><a href="/about.html">About us</a><a href="/brands.html">Brands</a><a href="/track.html">Track a quote</a><a href="/contact.html">Contact</a></div>
</div></div>
<header class="header">
  <div class="wrap header-in">
    <button class="menu-btn" type="button" data-menu-open aria-label="Open menu" aria-expanded="false" aria-controls="menu">${icon("menu", 24)}</button>
    <a class="logo" href="/"><img src="/assets/img/site/logo.webp" width="220" height="120" alt="${esc(v.site.name)}"></a>
    <form class="search" action="/products.html" method="get" role="search" data-search-form>
      <label class="sr" for="q">Search products</label>
      <input id="q" name="q" type="search" placeholder="Search products, brands, part numbers" autocomplete="off" data-search-input aria-controls="search-results" aria-expanded="false">
      <button type="submit" aria-label="Search">${icon("search", 20)}</button>
      <div class="search-results" id="search-results" data-search-results hidden></div>
    </form>
    <div class="head-actions">
      <a class="head-link" href="/account"${nav === "account" ? ' aria-current="page"' : ""}>${icon("user", 22)}<span>${v.user ? esc(v.user.name.split(" ")[0]) : "Sign in"}</span></a>
      <a class="head-link head-quote" href="/quote-list.html" data-ql-link>${icon("doc", 22)}<span>Quote list</span><b class="badge" data-ql-count hidden>0</b></a>
    </div>
  </div>
  <nav class="nav" id="menu" aria-label="Main">
    <div class="wrap nav-in">
      <div class="nav-head"><span>Menu</span><button type="button" data-menu-close aria-label="Close menu">${icon("close", 24)}</button></div>
      <a class="nav-all${nav === "products" ? " is-on" : ""}" href="/products.html">All products</a>
      <ul class="nav-groups">${v.groups.map((g) => {
        const cats = v.catsIn(g.slug);
        const on = nav === g.slug || cats.some((c) => c.slug === nav);
        if (cats.length === 1) return `<li class="nav-group"><a class="nav-top${on ? " is-on" : ""}" href="${v.groupHref(g.slug)}"${on ? ' aria-current="page"' : ""}>${esc(g.name)}</a></li>`;
        return `<li class="nav-group"><a class="nav-top${on ? " is-on" : ""}" href="${v.groupHref(g.slug)}">${esc(g.name)}${icon("down", 16)}</a>
          <ul class="nav-drop">${cats.map((c) => `<li><a href="/category/${c.slug}.html"${nav === c.slug ? ' aria-current="page"' : ""}>${esc(c.name)}</a></li>`).join("")}</ul></li>`;
      }).join("")}</ul>
      <ul class="nav-extra"><li><a href="/account">My account</a></li><li><a href="/track.html">Track a quote</a></li><li><a href="/about.html">About us</a></li><li><a href="/brands.html">Brands</a></li><li><a href="/contact.html">Contact</a></li></ul>
    </div>
  </nav>
</header>`;

const SOCIAL = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", youtube: "YouTube" };
const footer = (v) => {
  const social = Object.entries(v.site.social || {}).filter(([, u]) => u && /^https?:\/\//.test(u));
  return `<footer class="footer">
  <div class="wrap footer-grid">
    <div class="footer-brand">
      <img src="/assets/img/site/logo-light.webp" width="220" height="120" alt="${esc(v.site.name)}" loading="lazy">
      <p>${esc(v.site.tagline)}</p>
      ${social.length ? `<ul class="social">${social.map(([k, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${SOCIAL[k] || esc(k)}</a></li>`).join("")}</ul>` : ""}
    </div>
    <nav aria-label="Products"><h2>Products</h2><ul>${v.groups.map((g) => `<li><a href="${v.groupHref(g.slug)}">${esc(g.name)}</a></li>`).join("")}<li><a href="/products.html">All products</a></li></ul></nav>
    <nav aria-label="Company"><h2>Company</h2><ul><li><a href="/about.html">About us</a></li><li><a href="/brands.html">Brands</a></li><li><a href="/account">My account</a></li><li><a href="/track.html">Track a quote</a></li><li><a href="/contact.html">Contact</a></li><li><a href="/quote-list.html">Get a quote</a></li></ul></nav>
    <div><h2>Contact</h2><ul class="footer-contact">
      <li>${icon("phone", 18)}<a href="${v.site.phoneHref}">${esc(v.site.phone)}</a></li>
      <li>${WA_ICON}<a href="https://wa.me/${esc(v.site.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a></li>
      <li>${icon("mail", 18)}<a href="mailto:${esc(v.site.email)}">${esc(v.site.email)}</a></li>
      <li>${icon("pin", 18)}<span>${esc(v.site.address)}</span></li>
    </ul></div>
  </div>
  <div class="footer-base"><div class="wrap"><span>© ${new Date().getFullYear()} ${esc(v.site.name)}</span><span>Brand names and logos are trademarks of their respective owners.</span></div></div>
</footer>`;
};

// Slide-in panel that confirms an item was added to the quote list
const drawer = `<div class="ql-drawer" data-ql-drawer hidden role="dialog" aria-modal="false" aria-labelledby="ql-drawer-title">
  <div class="ql-drawer-head"><h2 id="ql-drawer-title">${icon("check", 20)}Added to your quote list</h2><button type="button" data-ql-drawer-close aria-label="Close">${icon("close", 22)}</button></div>
  <div class="ql-drawer-item" data-ql-drawer-item></div>
  <p class="ql-drawer-count" data-ql-drawer-count></p>
  <div class="ql-drawer-btns"><a class="btn btn-quote btn-block" href="/quote-list.html">Review list and request quote</a><button class="btn btn-light btn-block" type="button" data-ql-drawer-close>Continue browsing</button></div>
</div>`;

export const page = (v, { title, description, canonical, nav = "", body, jsonld, noindex, flush }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description || v.site.description)}">
${noindex || canonical == null ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(v.site.url)}${canonical}">`}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(v.site.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description || v.site.description)}">
<meta property="og:image" content="${esc(v.site.url)}/assets/img/site/og.jpg">
<meta name="theme-color" content="#0b2e5f">
<link rel="icon" type="image/png" href="/assets/img/site/favicon.png">
<link rel="preload" href="/assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
<link rel="stylesheet" href="/assets/store.css">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : ""}
<script src="/assets/store.js" defer data-email="${esc(v.site.email)}" data-whatsapp="${esc(v.site.whatsapp)}"></script>
</head>
<body>
${header(v, nav)}
<main id="main"${flush ? ' class="flush"' : ""}>
${body}
</main>
${footer(v)}
${drawer}
<dialog class="zoom" data-zoom-dialog aria-label="Enlarged product image"><button type="button" class="zoom-close" data-zoom-close aria-label="Close">${icon("close", 24)}</button><img alt="" data-zoom-img></dialog>
<div class="toast" data-toast role="status" aria-live="polite" hidden></div>
<a class="wa-float" href="https://wa.me/${esc(v.site.whatsapp)}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">${WA_ICON}</a>
</body>
</html>
`;

const orgLd = (v) => ({ "@context": "https://schema.org", "@type": "Organization", name: v.site.name, url: v.site.url, logo: `${v.site.url}/assets/img/site/og.jpg`, email: v.site.email, telephone: v.site.phone, address: v.site.address });
const crumbLd = (v, items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ name: "Home", href: "/" }, ...items].map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${v.site.url}${it.href}` })) });

const TRUST = [["shield", "Genuine products"], ["tools", "Technical expertise"], ["truck", "Timely delivery"], ["hands", "Strong partnerships"]];
const trustBar = `<ul class="trust">${TRUST.map(([i, t]) => `<li>${icon(i, 24)}<span>${t}</span></li>`).join("")}</ul>`;
const logoGrid = (list) => `<ul class="logos">${list.map((b) => `<li><img src="/assets/img/brands/${slugify(b)}.webp" width="200" height="90" alt="${esc(b)}" loading="lazy" decoding="async"></li>`).join("")}</ul>`;

const pageHead = (items, title, { intro, features, titleAttrs = "" } = {}) => `<div class="page-head"><div class="wrap">
  ${crumbs(items)}
  ${title ? `<h1${titleAttrs}>${esc(title)}</h1>` : ""}
  ${intro ? `<p class="page-intro">${esc(intro)}</p>` : ""}
  ${features && features.length ? `<ul class="ticks ticks-row">${features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
</div></div>`;

const ADVANTAGE = `<div class="why">
    <div>${icon("star", 28)}<h3>Unrivalled quality</h3><p>Partnering with world-class global brands to ensure industry-benchmark quality and performance.</p></div>
    <div>${icon("truck", 28)}<h3>Swift delivery</h3><p>Streamlined logistics to minimise downtime and ensure critical components arrive on time.</p></div>
    <div>${icon("tools", 28)}<h3>Tailored expertise</h3><p>A customer-centric approach, with project-specific solutions and personalised support from our technical experts.</p></div>
  </div>`;

// ---------------------------------------------------------------- pages
export function homePage(v) {
  const featured = v.products.filter((p) => p.featured);
  const pick = [...v.groups.flatMap((g) => featured.filter((p) => v.catOf(p.category).group_slug === g.slug).slice(0, g.slug === v.groups[0]?.slug ? 4 : 2))].slice(0, 8);
  const brandCount = (v.site.logoBrands || []).length + (v.site.otherBrands || []).length;
  return page(v, { flush: true, canonical: "/", title: `${v.site.name} | Industrial Components, Bengaluru`, jsonld: orgLd(v), body: `
<section class="hero" aria-labelledby="hero-title">
  ${banner("hero", 1190, 515, "", "100vw", true, "hero-bg")}
  <div class="wrap hero-in">
    <div class="hero-copy">
      <p class="hero-kicker">${esc(v.site.heroKicker)}</p>
      <h1 id="hero-title">${esc(v.site.tagline).split(". ").map((s, i, a) => `<span>${s}${i < a.length - 1 ? "." : ""}</span>`).join(" ")}</h1>
      <p class="hero-lead">${esc(v.site.heroLead)}</p>
      <div class="hero-btns">${quoteBtn("btn-lg")}<a class="btn btn-ghost btn-lg" href="/products.html">View all products</a></div>
      <dl class="hero-stats">
        <div><dt>Product categories</dt><dd>${v.categories.length}</dd></div>
        <div><dt>Products listed</dt><dd>${v.products.length}</dd></div>
        <div><dt>Brands supplied</dt><dd>${brandCount}</dd></div>
      </dl>
    </div>
  </div>
</section>

<div class="trust-bar"><div class="wrap">${trustBar}</div></div>

<section class="sec sec-alt" aria-labelledby="h-cats"><div class="wrap">
  <div class="sec-head"><h2 id="h-cats">Product categories</h2><a href="/products.html">View all products ${icon("chevron", 16)}</a></div>
  ${v.groups.map((g) => {
    const cats = v.catsIn(g.slug);
    const tiles = cats.length > 1
      ? cats.map((c) => `<li><a href="/category/${c.slug}.html">${img(v.catImage(c), "", "(max-width: 575px) 50vw, 220px")}<span>${esc(c.name)}</span></a></li>`)
      : v.inCat(cats[0].slug).map((p) => `<li><a href="/products/${p.slug}.html">${img(p.image, "", "(max-width: 575px) 50vw, 220px")}<span>${esc(p.name)}</span></a></li>`);
    return `<div class="cat-group"><div class="cat-group-head"><h3>${esc(g.name)}</h3><a href="${v.groupHref(g.slug)}">View all ${icon("chevron", 16)}</a></div><ul class="cats">${tiles.join("")}</ul></div>`;
  }).join("")}
</div></section>

${pick.length ? `<section class="sec" aria-labelledby="h-feat"><div class="wrap">
  <div class="sec-head"><h2 id="h-feat">Featured products</h2><a href="/products.html">View all products ${icon("chevron", 16)}</a></div>
  <div class="cards cards-4">${pick.map((p) => card(v, p)).join("")}</div>
</div></section>` : ""}

<section class="sec sec-alt" aria-labelledby="h-steps"><div class="wrap">
  <div class="sec-head"><h2 id="h-steps">How to get a quote</h2></div>
  <ol class="steps">
    <li><span class="step-n">1</span><h3>Build your quote list</h3><p>Press Get a quote on any product. Add as many items as you need, with quantities.</p></li>
    <li><span class="step-n">2</span><h3>Send your requirement</h3><p>Submit the list with your delivery location. Attach your own BOM or tender lines in the notes.</p></li>
    <li><span class="step-n">3</span><h3>Receive and accept your quotation</h3><p>We price every line. Review it online, download it, and accept it to place your order.</p></li>
  </ol>
</div></section>

${(v.site.logoBrands || []).length ? `<section class="sec" aria-labelledby="h-brands"><div class="wrap">
  <div class="sec-head"><h2 id="h-brands">Our trusted brands</h2><a href="/brands.html">View all brands ${icon("chevron", 16)}</a></div>
  ${logoGrid(v.site.logoBrands.slice(0, 10))}
</div></section>` : ""}

<section class="sec sec-alt" aria-labelledby="h-why"><div class="wrap">
  <div class="sec-head"><h2 id="h-why">The KuberKosh advantage</h2></div>
  ${ADVANTAGE}
</div></section>

<section class="cta-bar"><div class="wrap">
  <div><h2>Have a list of items or a tender?</h2><p>Send your full requirement and we will quote every line.</p></div>
  ${quoteBtn("btn-lg")}
</div></section>` });
}

function listing(v, { current, heading, intro, features, items, searchable, trail = [] }) {
  return `
${pageHead(current ? [{ name: "Products", href: "/products.html" }, ...trail, { name: heading }] : [{ name: "Products" }], heading, { intro, features, titleAttrs: " data-list-title" })}
<div class="wrap page-body">
  <div class="list-grid">
    <aside class="filters" aria-label="Categories">
      <details class="filters-box" data-filters>
        <summary>Categories ${icon("down", 18)}</summary>
        <ul>
          <li><a href="/products.html"${current ? "" : ' aria-current="page"'}><span>All products</span><span class="count">${v.products.length}</span></a></li>
          ${v.groups.map((g) => `<li class="grp">${v.catsIn(g.slug).length > 1 ? `<a href="/${g.slug}.html"${current === g.slug ? ' aria-current="page"' : ""}><span>${esc(g.name)}</span><span class="count">${v.inGroup(g.slug).length}</span></a>` : `<span class="grp-name">${esc(g.name)}</span>`}</li>${v.catsIn(g.slug).map((c) => `<li><a href="/category/${c.slug}.html"${c.slug === current ? ' aria-current="page"' : ""}><span>${esc(c.name)}</span><span class="count">${v.inCat(c.slug).length}</span></a></li>`).join("")}`).join("")}
        </ul>
      </details>
    </aside>
    <div class="list-main">
      <div class="toolbar">
        <p data-list-count aria-live="polite">${items.length} ${items.length === 1 ? "product" : "products"}</p>
        <label>Sort by <select data-sort><option value="">Featured</option><option value="az">Name A to Z</option><option value="za">Name Z to A</option></select></label>
      </div>
      <div class="cards cards-3" data-list${searchable ? " data-searchable" : ""}>${items.map((p) => card(v, p, "h2")).join("")}</div>
      <div class="empty" data-empty${items.length ? " hidden" : ""}>
        <h2>${items.length ? "No products match your search" : "No products here yet"}</h2>
        <p>We supply more than is listed here. Send the brand or part number and we will check availability.</p>
        <div class="empty-btns"><a class="btn btn-quote" href="/quote-list.html#custom">Request an unlisted item</a><a class="btn btn-light" href="/products.html">View all products</a></div>
      </div>
    </div>
  </div>
</div>`;
}

export const productsPage = (v) => page(v, { canonical: "/products.html", nav: "products", title: `All Products | ${v.site.name}`,
  body: listing(v, { heading: "All products", items: v.products, searchable: true }) });

export function categoryPage(v, c) {
  const href = `/category/${c.slug}.html`;
  return page(v, { canonical: href, nav: c.slug, title: `${c.name} | ${v.site.name}`, description: c.intro,
    jsonld: crumbLd(v, [{ name: "Products", href: "/products.html" }, ...v.groupCrumb(c), { name: c.name, href }]),
    body: listing(v, { current: c.slug, heading: c.name, intro: c.intro, features: c.features, items: v.inCat(c.slug), trail: v.groupCrumb(c) }) });
}

export function groupPage(v, g) {
  return page(v, { canonical: `/${g.slug}.html`, nav: g.slug, title: `${g.name} Products | ${v.site.name}`, description: `${g.name}: ${v.catsIn(g.slug).map((c) => c.name).join(", ")}.`,
    body: listing(v, { current: g.slug, heading: `${g.name} products`, items: v.inGroup(g.slug) }) });
}

export function productPage(v, p) {
  const c = v.catOf(p.category);
  const href = `/products/${p.slug}.html`;
  const same = v.inCat(p.category).filter((x) => x.slug !== p.slug);
  const related = [...same, ...v.products.filter((x) => x.category !== p.category && x.featured)].slice(0, 4);
  const specs = [["Category", `<a href="/category/${c.slug}.html">${esc(c.name)}</a>`],
    ...(p.brand ? [["Brand", esc(p.brand)]] : []), ...(p.sku ? [["Part / model no.", esc(p.sku)]] : []),
    ...(p.options || []).map(([k, val]) => [k, esc(val)]), ...(p.specs || []).map(([k, val]) => [k, esc(val)]),
    ...(p.moq > 1 ? [["Minimum order", `${num(p.moq)} ${esc(p.unit)}`]] : []),
    ["Pricing", "On request"], ["Supply", "Across India and export"]];
  // Options with a list of choices ("5 HP, 10 HP") become selectors; free text options stay in the table only.
  const pickers = (p.options || []).filter(([, val]) => /,/.test(val));
  return page(v, { flush: true, canonical: href, nav: c.slug, title: `${p.name} | ${v.site.name}`, description: p.summary,
    jsonld: [{ "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, image: `${v.site.url}${imageUrls(p.image).src}`, category: c.name, ...(p.brand ? { brand: { "@type": "Brand", name: p.brand } } : {}) },
      crumbLd(v, [{ name: "Products", href: "/products.html" }, ...v.groupCrumb(c), { name: c.name, href: `/category/${c.slug}.html` }, { name: p.name, href }])],
    body: `
${pageHead([{ name: "Products", href: "/products.html" }, ...v.groupCrumb(c), { name: c.name, href: `/category/${c.slug}.html` }, { name: p.name }])}
<div class="wrap page-body">
  <div class="pd">
    <div>
      <a class="pd-img" href="${imageUrls(p.image).large}" data-zoom aria-label="Enlarge image of ${esc(p.name)}">${img(p.image, p.name, "(max-width: 767px) 100vw, 600px", true)}<span class="pd-zoom" aria-hidden="true">${icon("search", 18)}</span></a>
      <p class="pd-img-note">Image for reference. Exact make and model are confirmed in your quotation.</p>
    </div>
    <div class="pd-info">
      <a class="pd-cat" href="/category/${c.slug}.html">${esc(c.name)}</a>
      <h1>${esc(p.name)}</h1>
      <p class="pd-summary">${esc(p.summary)}</p>
      <table class="specs"><tbody>${specs.map(([k, val]) => `<tr><th scope="row">${esc(k)}</th><td>${val}</td></tr>`).join("")}</tbody></table>
      <div class="quote-box" data-pd="${esc(p.slug)}">
        <h2>Request pricing for this product</h2>
        <p>Add it to your quote list. You can add more products and send them together.</p>
        ${pickers.length ? `<div class="pd-pickers">${pickers.map(([k, val], i) => `<div class="field"><label for="opt-${i}">${esc(k)}</label><select id="opt-${i}" data-opt="${esc(k)}"><option value="">Any / not sure</option>${val.split(",").map((o) => `<option>${esc(o.trim())}</option>`).join("")}</select></div>`).join("")}</div>` : ""}
        <div class="pd-actions" id="pd-actions">
          ${addBtn(p, "btn-lg", "Add to quote list")}
          <a class="btn btn-whatsapp btn-lg" href="${v.wa(`Hello KuberKosh, I would like a quote for: ${p.name}`)}" target="_blank" rel="noopener">${WA_ICON}WhatsApp</a>
        </div>
      </div>
      <ul class="pd-trust">${TRUST.slice(0, 3).map(([i, t]) => `<li>${icon(i, 20)}<span>${t}</span></li>`).join("")}</ul>
    </div>
  </div>
  <div class="pd-more">
    <section class="info-card"><h2>Product description</h2><p>${esc(p.description)}</p></section>
    ${c.features.length ? `<section class="info-card"><h2>Our ${esc(c.name.toLowerCase())} range</h2><ul class="ticks">${c.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></section>` : ""}
    <section class="info-card help-card"><h2>Need help choosing?</h2><p>Speak with our team about your requirement.</p>
      <div class="help-list">
        <a href="${v.site.phoneHref}">${icon("phone", 18)}${esc(v.site.phone)}</a>
        <a href="https://wa.me/${esc(v.site.whatsapp)}" target="_blank" rel="noopener">${WA_ICON}WhatsApp</a>
        <a href="mailto:${esc(v.site.email)}">${icon("mail", 18)}${esc(v.site.email)}</a>
      </div>
    </section>
  </div>
</div>
${related.length ? `<section class="sec sec-alt pd-related" aria-labelledby="h-rel"><div class="wrap">
  <div class="sec-head"><h2 id="h-rel">Related products</h2><a href="/category/${c.slug}.html">View category ${icon("chevron", 16)}</a></div>
  <div class="cards cards-4">${related.map((x) => card(v, x)).join("")}</div>
</div></section>` : ""}
<div class="buybar">${addBtn(p, "btn-block", "Add to quote list")}</div>` });
}

export const brandsPage = (v) => page(v, { canonical: "/brands.html", title: `Brands | ${v.site.name}`, description: `Brands supplied by ${v.site.name}, including ABB, Siemens, Schneider Electric, Danfoss, WEG, Honeywell and more.`, body: `
${pageHead([{ name: "Brands" }], "Our trusted brands")}
<div class="wrap page-body">
  ${logoGrid(v.site.logoBrands || [])}
  ${(v.site.otherBrands || []).length ? `<section class="section" aria-labelledby="h-more"><h2 id="h-more" class="h-sm">And many more</h2><ul class="brand-list">${v.site.otherBrands.map((b) => `<li>${esc(b)}</li>`).join("")}</ul></section>` : ""}
  <section class="section"><div class="band"><div><h2>Looking for a specific brand?</h2><p>Send the brand and part number and we will check availability.</p></div><a class="btn btn-quote" href="/quote-list.html#custom">Request an item</a></div></section>
  <p class="fine">Brand names and logos are trademarks of their respective owners.</p>
</div>` });

export const aboutPage = (v) => page(v, { canonical: "/about.html", title: `About Us | ${v.site.name}`, description: `${v.site.name} is an industrial, agriculture and borewell equipment supplier based in Bengaluru, Karnataka.`, jsonld: orgLd(v), body: `
${pageHead([{ name: "About us" }], "About KuberKosh")}
<div class="wrap page-body">
  <div class="about">
    <div>
      ${paras(v.site.aboutText)}
    </div>
    ${banner("about", 1190, 410, "Hard hat, engineering drawings and an industrial connector on a desk", "(max-width: 767px) 100vw, 600px")}
  </div>
  <div class="why why-2 section">
    <div><h2>Our vision</h2>${paras(v.site.vision)}</div>
    <div><h2>Our mission</h2>${paras(v.site.mission)}</div>
  </div>
  <section class="section" aria-labelledby="h-adv">
    <div class="sec-head"><h2 id="h-adv">The KuberKosh advantage</h2></div>
    ${ADVANTAGE}
  </section>
  <section class="section"><div class="band"><div><h2>Waiting for your business opportunity to grow together</h2><p>Your sourcing and procurement partner for industrial components.</p></div>${quoteBtn()}</div></section>
</div>` });

const contactAside = (v) => `<aside class="contact-info" aria-label="Contact details">
  <h2>Contact us</h2>
  <ul>
    <li>${icon("phone", 22)}<div><b>Phone</b><a href="${v.site.phoneHref}">${esc(v.site.phone)}</a></div></li>
    <li>${WA_ICON}<div><b>WhatsApp</b><a href="https://wa.me/${esc(v.site.whatsapp)}" target="_blank" rel="noopener">${esc(v.site.phone)}</a></div></li>
    <li>${icon("mail", 22)}<div><b>Email</b><a href="mailto:${esc(v.site.email)}">${esc(v.site.email)}</a></div></li>
    <li>${icon("pin", 22)}<div><b>Address</b><span>${esc(v.site.address)}</span></div></li>
  </ul>
</aside>`;

const field = (id, label, attrs = "", opt = false, err = "") => `<div class="field"><label for="${id}">${label}${opt ? ' <span class="opt">(optional)</span>' : ""}</label><input id="${id}" ${attrs}>${err ? `<p class="err" hidden>${err}</p>` : ""}</div>`;

export const contactPage = (v) => page(v, { canonical: "/contact.html", title: `Contact | ${v.site.name}`, description: `Contact ${v.site.name}. Call ${v.site.phone} or email ${v.site.email}.`, jsonld: orgLd(v), body: `
${pageHead([{ name: "Contact" }], "Contact us")}
<div class="wrap page-body">
  <div class="contact">
    <section class="contact-form" aria-labelledby="h-msg">
      <div class="band band-light"><div><h2>Need pricing?</h2><p>Build a quote list from the catalogue, or add unlisted items by name and part number.</p></div><a class="btn btn-quote" href="/quote-list.html">Get a quote</a></div>
      <h2 id="h-msg" class="h-sm section">Send us a message</h2>
      <form data-api-form="/api/contact" data-done="Thank you. Your message has been sent and our team will reply shortly." novalidate>
        <div class="grid-2">
          ${field("m-name", "Your name", 'name="name" autocomplete="name" required maxlength="120"', false, "Enter your name.")}
          ${field("m-email", "Email", 'name="email" type="email" autocomplete="email" required maxlength="160"', false, "Enter a valid email address.")}
          ${field("m-phone", "Phone", 'name="phone" type="tel" autocomplete="tel" maxlength="40"', true)}
          ${field("m-subject", "Subject", 'name="subject" maxlength="160"', true)}
        </div>
        <div class="field"><label for="m-message">Message</label><textarea id="m-message" name="message" rows="5" required maxlength="5000"></textarea><p class="err" hidden>Enter your message.</p></div>
        <div class="hp" aria-hidden="true"><label for="m-web">Leave this empty</label><input id="m-web" name="website" tabindex="-1" autocomplete="off"></div>
        <p class="q-error" data-form-error role="alert" hidden></p>
        <button class="btn btn-quote btn-lg" type="submit">Send message</button>
      </form>
    </section>
    ${contactAside(v)}
  </div>
</div>` });

// Quote list (basket). Items live in the browser until the request is sent; the form sends them to /api/quotes.
export function quoteListPage(v) {
  const u = v.user || {};
  return page(v, { canonical: null, title: `Quote list | ${v.site.name}`, nav: "quote", body: `
${pageHead([{ name: "Quote list" }], "Your quote list")}
<div class="wrap page-body">
  <div class="ql" data-ql-page>
    <section class="ql-main" aria-labelledby="h-items">
      <h2 id="h-items" class="sr">Items</h2>
      <div class="ql-items" data-ql-items></div>
      <div class="empty" data-ql-empty hidden>
        <h2>Your quote list is empty</h2>
        <p>Press Get a quote on any product to add it here, or add an unlisted item below.</p>
        <div class="empty-btns"><a class="btn btn-quote" href="/products.html">Browse products</a></div>
      </div>
      <details class="ql-custom" id="custom" data-ql-custom>
        <summary>${icon("plus", 18)}Add an item that is not listed</summary>
        <div class="ql-custom-body">
          <div class="grid-2">
            <div class="field"><label for="cu-name">Item name, brand or part number</label><input id="cu-name" maxlength="200" data-cu-name></div>
            <div class="field"><label for="cu-qty">Quantity</label><input id="cu-qty" type="number" min="1" step="any" value="1" data-cu-qty></div>
          </div>
          <button class="btn btn-light" type="button" data-cu-add>${icon("plus", 18)}Add to list</button>
        </div>
      </details>
    </section>
    <section class="ql-side" aria-labelledby="h-send">
      <h2 id="h-send">Send for quotation</h2>
      ${v.user ? `<p class="ql-who">Signed in as <b>${esc(u.name)}</b>. Track this request in <a href="/account">your account</a>.</p>` : `<p class="ql-who"><a href="/account?next=/quote-list.html">Sign in</a> to track all your quotations in one place, or continue as a guest.</p>`}
      <form data-ql-form novalidate>
        ${field("q-name", "Your name", `name="name" autocomplete="name" required maxlength="120" value="${esc(u.name || "")}"`, false, "Enter your name.")}
        ${field("q-company", "Company", `name="company" autocomplete="organization" maxlength="160" value="${esc(u.company || "")}"`, true)}
        <div class="grid-2">
          ${field("q-email", "Email", `name="email" type="email" autocomplete="email" required maxlength="160" value="${esc(u.email || "")}"`, false, "Enter a valid email address.")}
          ${field("q-phone", "Phone", `name="phone" type="tel" autocomplete="tel" required maxlength="40" value="${esc(u.phone || "")}"`, false, "Enter a phone number.")}
        </div>
        <div class="grid-2">
          ${field("q-location", "Delivery city / pincode", 'name="location" maxlength="160"', true)}
          ${field("q-gstin", "GSTIN", `name="gstin" maxlength="20" value="${esc(u.gstin || "")}"`, true)}
        </div>
        <div class="field"><label for="q-message">Notes for our team <span class="opt">(optional)</span></label><textarea id="q-message" name="message" rows="4" maxlength="5000" placeholder="Required delivery date, ratings, preferred makes, tender reference"></textarea></div>
        <div class="hp" aria-hidden="true"><label for="q-web">Leave this empty</label><input id="q-web" name="website" tabindex="-1" autocomplete="off"></div>
        <p class="q-error" data-form-error role="alert" hidden></p>
        <button class="btn btn-quote btn-lg btn-block" type="submit">Send quote request</button>
        <p class="ql-fine">No payment is taken. We reply with a priced quotation, usually within one working day.</p>
      </form>
    </section>
  </div>
</div>` });
}

// ---------------------------------------------------------------- quotation view (customer)
const statusChip = (s) => `<span class="chip chip-${esc(s)}">${esc(STATUS_LABEL[s] || s)}</span>`;
const STEPS = [["new", "Received"], ["reviewing", "Under review"], ["quoted", "Quotation sent"], ["accepted", "Accepted"], ["dispatched", "Dispatched"], ["delivered", "Delivered"]];
function progress(q) {
  if (["rejected", "closed"].includes(q.status) || q.order_status === "cancelled") return `<p class="q-state">${statusChip(q.order_status === "cancelled" ? "cancelled" : q.status)}</p>`;
  const at = q.order_status === "delivered" ? 5 : q.order_status === "dispatched" ? 4 : ["new", "reviewing", "quoted", "accepted"].indexOf(q.status);
  return `<ol class="progress">${STEPS.map(([, l], i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}"><span>${i < at ? icon("check", 14) : i + 1}</span>${l}</li>`).join("")}</ol>`;
}

export function quoteItemsTable(q, { showPrices }) {
  return `<div class="table-wrap"><table class="qt">
  <thead><tr><th>#</th><th>Item</th><th class="r">Qty</th>${showPrices ? '<th class="r">Unit price</th><th class="r">Amount</th>' : ""}</tr></thead>
  <tbody>${q.items.map((it, i) => `<tr><td>${i + 1}</td><td><b>${it.product_slug ? `<a href="/products/${esc(it.product_slug)}.html">${esc(it.product_name)}</a>` : esc(it.product_name)}</b>${it.variant ? `<small>${esc(it.variant)}</small>` : ""}${it.notes ? `<small>${esc(it.notes)}</small>` : ""}${showPrices && it.lead_time ? `<small>Delivery: ${esc(it.lead_time)}</small>` : ""}</td>
    <td class="r">${num(it.qty)} ${esc(it.unit)}</td>${showPrices ? `<td class="r">${it.unit_price == null ? "Not quoted" : inr(it.unit_price)}</td><td class="r">${it.unit_price == null ? "" : inr(it.unit_price * it.qty)}</td>` : ""}</tr>`).join("")}</tbody>
  ${showPrices ? `<tfoot>
    <tr><th colspan="4">Subtotal</th><td class="r">${inr(q.totals.subtotal)}</td></tr>
    ${q.totals.discount ? `<tr><th colspan="4">Discount</th><td class="r">− ${inr(q.totals.discount)}</td></tr>` : ""}
    ${q.totals.freight ? `<tr><th colspan="4">Freight / packing</th><td class="r">${inr(q.totals.freight)}</td></tr>` : ""}
    <tr><th colspan="4">GST (${num(q.gst_rate)}%)</th><td class="r">${inr(q.totals.gst)}</td></tr>
    <tr class="grand"><th colspan="4">Total</th><td class="r">${inr(q.totals.total)}</td></tr>
  </tfoot>` : ""}
</table></div>`;
}

export function quoteViewPage(v, q, { justSent = false, key = "" } = {}) {
  const showPrices = ["quoted", "accepted", "rejected", "closed"].includes(q.status) && q.quoted_at;
  const canDecide = q.status === "quoted";
  const expired = q.valid_until && new Date(q.valid_until + "T23:59:59") < new Date();
  const k = key ? `?k=${encodeURIComponent(key)}` : "";
  const events = q.events.filter((e) => e.public);
  return page(v, { canonical: null, title: `Quote ${q.ref} | ${v.site.name}`, nav: "account", body: `
${pageHead(v.user ? [{ name: "My account", href: "/account" }, { name: q.ref }] : [{ name: "Track a quote", href: "/track.html" }, { name: q.ref }], `Quote ${q.ref}`)}
<div class="wrap page-body">
  ${justSent ? `<div class="notice notice-ok">${icon("check", 22)}<div><b>Thank you, your request has been sent.</b><p>Your reference is <b>${esc(q.ref)}</b>. ${v.user ? "You can find this request at any time in your account." : "Bookmark this page to come back to it, or use Track a quote with your reference and email."} We will email you when the quotation is ready.</p></div></div>` : ""}
  <div class="qv">
    <div class="qv-main">
      ${progress(q)}
      <section class="info-card">
        <div class="qv-head"><h2>${showPrices ? "Quotation" : "Requested items"}</h2>${showPrices ? `<a class="btn btn-light" href="/quote/${esc(q.ref)}/print${k}" target="_blank" rel="noopener">${icon("print", 18)}Print / save PDF</a>` : ""}</div>
        ${quoteItemsTable(q, { showPrices })}
        ${showPrices && q.customer_note ? `<div class="qv-note"><b>Message from KuberKosh</b><p>${esc(q.customer_note)}</p></div>` : ""}
        ${showPrices ? `<p class="qv-valid">Valid until <b>${esc(date(q.valid_until))}</b>${expired && q.status === "quoted" ? ' <span class="chip chip-rejected">Expired</span>' : ""}</p>${q.terms ? `<details class="qv-terms"><summary>Terms</summary><p>${esc(q.terms)}</p></details>` : ""}` : `<p class="qv-valid">Prices will appear here when our team sends the quotation. We will also email you.</p>`}
      </section>
      ${canDecide && !expired ? `<section class="info-card qv-decide" aria-labelledby="h-decide">
        <h2 id="h-decide">Accept this quotation</h2>
        <p>Accepting confirms your order at the prices above. Our team will send the proforma invoice and arrange dispatch.</p>
        <form data-api-form="/api/quotes/${esc(q.ref)}/accept${k}" data-reload novalidate>
          <div class="field"><label for="po">Your PO number <span class="opt">(optional)</span></label><input id="po" name="po_number" maxlength="80"></div>
          <div class="field"><label for="acc-note">Note <span class="opt">(optional)</span></label><textarea id="acc-note" name="note" rows="2" maxlength="2000"></textarea></div>
          <p class="q-error" data-form-error role="alert" hidden></p>
          <div class="pd-actions"><button class="btn btn-quote btn-lg" type="submit">Accept and place order</button><button class="btn btn-light btn-lg" type="button" data-decline="/api/quotes/${esc(q.ref)}/decline${k}">Decline</button></div>
        </form>
      </section>` : ""}
      ${q.order_status && q.tracking ? `<section class="info-card"><h2>Dispatch details</h2><p>${esc(q.tracking)}</p></section>` : ""}
      ${q.status === "accepted" && (q.invoice_no || q.totals.paid > 0) ? `<section class="info-card"><div class="qv-head"><h2>Invoice and payment</h2>${q.invoice_no ? `<a class="btn btn-light" href="/quote/${esc(q.ref)}/print?doc=proforma${k ? "&" + k.slice(1) : ""}" target="_blank" rel="noopener">${icon("print", 18)}Proforma invoice</a>` : ""}</div>
        <dl class="dl">${q.invoice_no ? `<dt>Proforma invoice</dt><dd>${esc(q.invoice_no)}</dd>` : ""}<dt>Order total</dt><dd>${inr(q.totals.total)}</dd><dt>Paid</dt><dd>${inr(q.totals.paid)}</dd><dt>Balance</dt><dd><b>${inr(Math.max(0, q.totals.balance))}</b></dd></dl></section>` : ""}
    </div>
    <aside class="qv-side">
      <section class="info-card">
        <h2>Request details</h2>
        <dl class="dl">
          <dt>Reference</dt><dd>${esc(q.ref)}</dd>
          <dt>Status</dt><dd>${statusChip(q.order_status || q.status)}</dd>
          <dt>Sent</dt><dd>${esc(date(q.created_at))}</dd>
          <dt>Name</dt><dd>${esc(q.name)}${q.company ? `, ${esc(q.company)}` : ""}</dd>
          <dt>Contact</dt><dd>${esc(q.email)}<br>${esc(q.phone)}</dd>
          ${q.location ? `<dt>Delivery to</dt><dd>${esc(q.location)}</dd>` : ""}
          ${q.po_number ? `<dt>Your PO</dt><dd>${esc(q.po_number)}</dd>` : ""}
        </dl>
        ${q.message ? `<p class="qv-msg">${esc(q.message)}</p>` : ""}
      </section>
      ${events.length ? `<section class="info-card"><h2>History</h2><ol class="timeline">${events.slice().reverse().map((e) => `<li><b>${esc(e.text || STATUS_LABEL[e.kind] || e.kind)}</b><small>${esc(date(e.at))}</small></li>`).join("")}</ol></section>` : ""}
      <section class="info-card help-card"><h2>Questions about this quote?</h2><p>Quote reference ${esc(q.ref)}.</p>
        <div class="help-list"><a href="${v.site.phoneHref}">${icon("phone", 18)}${esc(v.site.phone)}</a><a href="${v.wa(`Hello KuberKosh, about quote ${q.ref}`)}" target="_blank" rel="noopener">${WA_ICON}WhatsApp</a><a href="mailto:${esc(v.site.email)}?subject=${encodeURIComponent("Quote " + q.ref)}">${icon("mail", 18)}${esc(v.site.email)}</a></div>
      </section>
    </aside>
  </div>
</div>` });
}

// Printable quotation (Save as PDF from the browser's print dialog)
export function quotePrintPage(site, q, { proforma = false } = {}) {
  const doc = proforma ? "Proforma invoice" : "Quotation";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${doc} ${esc(proforma ? q.invoice_no : q.ref)} | ${esc(site.name)}</title><link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/store.css"><script src="/assets/store.js" defer></script></head>
<body class="print-page"><div class="print-bar"><button class="btn btn-quote" type="button" data-print>Print / save as PDF</button></div>
<article class="sheet">
  <header class="sheet-head"><img src="/assets/img/site/logo.webp" width="220" height="120" alt="${esc(site.name)}"><div><h1>${doc}</h1><p>${proforma ? `<b>${esc(q.invoice_no)}</b><br>Date: ${esc(date(q.invoice_date))}<br>Order: ${esc(q.ref)}` : `<b>${esc(q.ref)}</b><br>Date: ${esc(date(q.quoted_at || q.created_at))}<br>${q.valid_until ? `Valid until: ${esc(date(q.valid_until))}` : ""}`}</p></div></header>
  <div class="sheet-parties">
    <div><h2>From</h2><p><b>${esc(site.name)}</b><br>${esc(site.address)}<br>${esc(site.phone)} · ${esc(site.email)}${site.gstin ? `<br>GSTIN: ${esc(site.gstin)}` : ""}</p></div>
    <div><h2>To</h2><p><b>${esc(q.company || q.name)}</b><br>${q.company ? `Attn: ${esc(q.name)}<br>` : ""}${esc(q.email)} · ${esc(q.phone)}${q.location ? `<br>Delivery: ${esc(q.location)}` : ""}${q.gstin ? `<br>GSTIN: ${esc(q.gstin)}` : ""}${q.po_number ? `<br>PO: ${esc(q.po_number)}` : ""}</p></div>
  </div>
  ${quoteItemsTable(q, { showPrices: true })}
  ${q.customer_note ? `<div class="qv-note"><b>Notes</b><p>${esc(q.customer_note)}</p></div>` : ""}
  ${proforma && q.totals.paid > 0 ? `<table class="totals-paid"><tr><th>Received</th><td class="r">${inr(q.totals.paid)}</td></tr><tr><th>Balance due</th><td class="r"><b>${inr(Math.max(0, q.totals.balance))}</b></td></tr></table>` : ""}
  ${proforma && site.bankDetails ? `<div class="sheet-terms"><h2>Bank details</h2><p>${esc(site.bankDetails)}</p></div>` : ""}
  ${q.terms ? `<div class="sheet-terms"><h2>Terms</h2><p>${esc(q.terms)}</p></div>` : ""}
  <p class="sheet-foot">This is a computer-generated ${proforma ? "proforma invoice" : "quotation"} and does not need a signature.</p>
</article></body></html>`;
}

// ---------------------------------------------------------------- account
export function authPage(v, { next = "" } = {}) {
  const nx = esc(next);
  return page(v, { canonical: null, title: `Sign in | ${v.site.name}`, nav: "account", body: `
${pageHead([{ name: "My account" }], "Sign in or create an account")}
<div class="wrap page-body">
  <div class="auth">
    <section class="info-card" aria-labelledby="h-login">
      <h2 id="h-login">Sign in</h2>
      <form data-api-form="/api/auth/login" data-next="${nx || "/account"}" novalidate>
        ${field("l-email", "Email", 'name="email" type="email" autocomplete="email" required maxlength="160"', false, "Enter your email address.")}
        ${field("l-pass", "Password", 'name="password" type="password" autocomplete="current-password" required maxlength="200"', false, "Enter your password.")}
        <p class="q-error" data-form-error role="alert" hidden></p>
        <button class="btn btn-quote btn-lg btn-block" type="submit">Sign in</button>
      </form>
    </section>
    <section class="info-card" aria-labelledby="h-reg">
      <h2 id="h-reg">New customer</h2>
      <p class="auth-lead">Create an account to save your details, see every quotation in one place and accept quotes online.</p>
      <form data-api-form="/api/auth/register" data-next="${nx || "/account"}" novalidate>
        <div class="grid-2">
          ${field("r-name", "Your name", 'name="name" autocomplete="name" required maxlength="120"', false, "Enter your name.")}
          ${field("r-company", "Company", 'name="company" autocomplete="organization" maxlength="160"', true)}
          ${field("r-email", "Email", 'name="email" type="email" autocomplete="email" required maxlength="160"', false, "Enter a valid email address.")}
          ${field("r-phone", "Phone", 'name="phone" type="tel" autocomplete="tel" required maxlength="40"', false, "Enter a phone number.")}
        </div>
        ${field("r-pass", "Password", 'name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200"', false, "Use at least 8 characters.")}
        <div class="hp" aria-hidden="true"><label for="r-web">Leave this empty</label><input id="r-web" name="website" tabindex="-1" autocomplete="off"></div>
        <p class="q-error" data-form-error role="alert" hidden></p>
        <button class="btn btn-light btn-lg btn-block" type="submit">Create account</button>
      </form>
    </section>
  </div>
</div>` });
}

export function accountPage(v, quotes) {
  const u = v.user;
  const open = quotes.filter((q) => !["rejected", "closed"].includes(q.status) && !["delivered", "cancelled"].includes(q.order_status)).length;
  return page(v, { canonical: null, title: `My account | ${v.site.name}`, nav: "account", body: `
${pageHead([{ name: "My account" }], `Hello, ${u.name.split(" ")[0]}`)}
<div class="wrap page-body">
  <div class="acct">
    <section aria-labelledby="h-quotes">
      <div class="sec-head"><h2 id="h-quotes">My quotes and orders</h2><a href="/quote-list.html">New quote request ${icon("chevron", 16)}</a></div>
      <ul class="acct-stats"><li><b>${quotes.length}</b><span>Requests</span></li><li><b>${open}</b><span>Open</span></li><li><b>${quotes.filter((q) => q.status === "quoted").length}</b><span>Awaiting your reply</span></li><li><b>${quotes.filter((q) => q.status === "accepted").length}</b><span>Orders</span></li></ul>
      ${quotes.length ? `<div class="table-wrap"><table class="qt qt-list"><thead><tr><th>Reference</th><th>Date</th><th>Items</th><th>Status</th><th class="r">Total</th></tr></thead><tbody>
        ${quotes.map((q) => `<tr><td><a href="/quote/${esc(q.ref)}"><b>${esc(q.ref)}</b></a></td><td>${esc(date(q.created_at))}</td><td>${q.item_count}</td><td>${statusChip(q.order_status || q.status)}</td><td class="r">${q.quoted_at && q.total != null ? inr(q.total) : "—"}</td></tr>`).join("")}
      </tbody></table></div>` : `<div class="empty"><h2>No quote requests yet</h2><p>Build a quote list from the catalogue and send it in one go.</p><div class="empty-btns"><a class="btn btn-quote" href="/products.html">Browse products</a></div></div>`}
    </section>
    <aside>
      <section class="info-card" aria-labelledby="h-profile">
        <h2 id="h-profile">My details</h2>
        <form data-api-form="/api/account" data-method="PUT" data-done="Your details have been saved." novalidate>
          ${field("p-name", "Name", `name="name" required maxlength="120" value="${esc(u.name)}"`, false, "Enter your name.")}
          ${field("p-company", "Company", `name="company" maxlength="160" value="${esc(u.company)}"`, true)}
          ${field("p-phone", "Phone", `name="phone" type="tel" required maxlength="40" value="${esc(u.phone)}"`, false, "Enter a phone number.")}
          ${field("p-gstin", "GSTIN", `name="gstin" maxlength="20" value="${esc(u.gstin)}"`, true)}
          <div class="field"><label for="p-address">Delivery address <span class="opt">(optional)</span></label><textarea id="p-address" name="address" rows="3" maxlength="500">${esc(u.address)}</textarea></div>
          <p class="fine">Email: ${esc(u.email)}</p>
          <p class="q-error" data-form-error role="alert" hidden></p>
          <button class="btn btn-light btn-block" type="submit">Save details</button>
        </form>
      </section>
      <section class="info-card" aria-labelledby="h-pw">
        <h2 id="h-pw">Change password</h2>
        <form data-api-form="/api/account/password" data-done="Your password has been changed." data-reset novalidate>
          ${field("pw-old", "Current password", 'name="current" type="password" autocomplete="current-password" required maxlength="200"', false, "Enter your current password.")}
          ${field("pw-new", "New password", 'name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200"', false, "Use at least 8 characters.")}
          <p class="q-error" data-form-error role="alert" hidden></p>
          <button class="btn btn-light btn-block" type="submit">Change password</button>
        </form>
      </section>
      ${u.role === "admin" ? `<a class="btn btn-quote btn-block" href="/admin/">Open admin panel</a>` : ""}
      <button class="btn btn-light btn-block acct-out" type="button" data-logout>Sign out</button>
    </aside>
  </div>
</div>` });
}

export const trackPage = (v) => page(v, { canonical: "/track.html", title: `Track a quote | ${v.site.name}`, nav: "track", body: `
${pageHead([{ name: "Track a quote" }], "Track a quote")}
<div class="wrap page-body">
  <div class="auth auth-one">
    <section class="info-card">
      <p class="auth-lead">Enter the reference from your confirmation (for example KK-2026-00012) and the email you used.</p>
      <form data-api-form="/api/track" novalidate>
        ${field("t-ref", "Quote reference", 'name="ref" required maxlength="40" autocapitalize="characters"', false, "Enter your quote reference.")}
        ${field("t-email", "Email", 'name="email" type="email" autocomplete="email" required maxlength="160"', false, "Enter a valid email address.")}
        <p class="q-error" data-form-error role="alert" hidden></p>
        <button class="btn btn-quote btn-lg btn-block" type="submit">Find my quote</button>
      </form>
      <p class="fine">Have an account? <a class="link" href="/account">Sign in</a> to see all your quotes.</p>
    </section>
  </div>
</div>` });

export const notFoundPage = (v) => page(v, { noindex: true, title: `Page not found | ${v.site.name}`, body: `
<div class="wrap"><div class="empty empty-page">
  <h1>Page not found</h1>
  <p>This page may have moved. Search above or browse all products.</p>
  <div class="empty-btns"><a class="btn btn-quote" href="/products.html">View all products</a><a class="btn btn-light" href="/">Go to home page</a></div>
</div></div>` });
