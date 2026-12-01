// KuberKosh static site builder. No dependencies: `npm run build` writes the finished website to dist/.
// Every link is relative, so dist/ works on GitHub Pages (any repository name), a custom domain or any web host.
import { cp, mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { groups, categories, products, logoBrands, otherBrands, site } from "../src/catalog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const DIST = path.join(ROOT, "dist");
if (process.env.SITE_URL) site.url = process.env.SITE_URL.replace(/\/+$/, "");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const catOf = (slug) => categories.find((c) => c.slug === slug);
const inCat = (slug) => products.filter((p) => p.category === slug);
const groupOf = (slug) => groups.find((g) => g.slug === slug);
const catsIn = (g) => categories.filter((c) => c.group === g);
const inGroup = (g) => products.filter((p) => catOf(p.category).group === g);
// A group with several categories gets its own page; a group with one category links to that category.
const groupHref = (g) => (catsIn(g).length > 1 ? `${g}.html` : `category/${catsIn(g)[0].slug}.html`);
const groupCrumb = (c) => (catsIn(c.group).length > 1 ? [{ name: groupOf(c.group).name, href: groupHref(c.group) }] : []);
const slugify = (s) => s.toLowerCase().replace(/&/g, "-and-").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const wa = (text) => `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`;

for (const p of products) {
  if (!catOf(p.category)) throw new Error(`${p.slug}: unknown category ${p.category}`);
  if (!existsSync(path.join(SRC, "img/products", `${p.slug}.webp`))) throw new Error(`${p.slug}: image missing`);
}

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
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.2 6L12 16.7 6.5 19.6l1.2-6L3.200 9.400l6.100-.8z"/>',
};
const icon = (n, s = 20) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const WA_ICON = '<svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.2A9.800 9.800 0 0 0 3.600 17l-1.400 4.800 5-1.300A9.800 9.800 0 1 0 12 2.200zm0 17.800a8 8 0 0 1-4.100-1.100l-.3-.2-3 .8.8-2.900-.2-.3A8 8 0 1 1 12 20zm4.400-6c-.2-.1-1.400-.7-1.700-.8-.2-.1-.4-.1-.5.1l-.8.900c-.1.200-.3.200-.5.100a6.600 6.600 0 0 1-3.300-2.900c-.2-.4.200-.4.700-1.300.1-.2 0-.3 0-.4l-.8-1.800c-.2-.5-.4-.4-.5-.4h-.5a.9.900 0 0 0-.7.300 2.800 2.800 0 0 0-.9 2.100 4.900 4.900 0 0 0 1 2.600 11.200 11.200 0 0 0 4.300 3.800c1.600.7 2.200.7 3 .6.500-.1 1.400-.6 1.600-1.100.2-.6.2-1 .1-1.100l-.5-.3z"/></svg>';

// ---------------------------------------------------------------- shared parts
const quoteBtn = (r, p, cls = "") => `<a class="btn btn-quote${cls ? ` ${cls}` : ""}" href="${r}contact.html${p ? `?product=${p.slug}` : ""}#quote" data-quote${p ? ` data-product="${esc(p.name)}"` : ""}>Get a quote</a>`;

const img = (r, slug, alt, sizes, eager = false) => `<img src="${r}assets/img/products/${slug}.webp" srcset="${r}assets/img/products/${slug}-400.webp 400w, ${r}assets/img/products/${slug}.webp 800w" sizes="${sizes}" width="800" height="800" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;

const CARD_SIZES = "(max-width: 575px) 50vw, (max-width: 991px) 33vw, 260px";
const card = (r, p, heading = "h3") => `<article class="card" data-name="${esc(p.name.toLowerCase())}" data-search="${esc([p.name, catOf(p.category).name, p.summary, ...(p.options || []).flat()].join(" ").toLowerCase())}">
  <a class="card-img" href="${r}products/${p.slug}.html" tabindex="-1" aria-hidden="true">${img(r, p.slug, "", CARD_SIZES)}</a>
  <div class="card-body">
    <a class="card-cat" href="${r}category/${p.category}.html">${esc(catOf(p.category).short || catOf(p.category).name)}</a>
    <${heading} class="card-title"><a href="${r}products/${p.slug}.html">${esc(p.name)}</a></${heading}>
    <p class="card-text">${esc(p.summary)}</p>
    ${quoteBtn(r, p, "btn-block")}
  </div>
</article>`;

const crumbs = (r, items) => `<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="${r}index.html">Home</a></li>${items
  .map((it, i) => `<li>${icon("chevron", 14)}${i === items.length - 1 ? `<span aria-current="page">${esc(it.name)}</span>` : `<a href="${r}${it.href}">${esc(it.name)}</a>`}</li>`)
  .join("")}</ol></nav>`;

const header = (r, nav) => `<a class="skip" href="#main">Skip to content</a>
<div class="topbar"><div class="wrap topbar-in">
  <div class="topbar-contact"><a href="${site.phoneHref}">${icon("phone", 15)}${site.phone}</a><a href="mailto:${site.email}">${icon("mail", 15)}${site.email}</a></div>
  <div class="topbar-links"><a href="${r}about.html">About us</a><a href="${r}brands.html">Brands</a><a href="${r}contact.html">Contact</a></div>
</div></div>
<header class="header">
  <div class="wrap header-in">
    <button class="menu-btn" type="button" data-menu-open aria-label="Open menu" aria-expanded="false" aria-controls="menu">${icon("menu", 24)}</button>
    <a class="logo" href="${r}index.html"><img src="${r}assets/img/site/logo.webp" width="220" height="120" alt="KuberKosh Industrial Solutions"></a>
    <form class="search" action="${r}products.html" method="get" role="search" data-search-form>
      <label class="sr" for="q">Search products</label>
      <input id="q" name="q" type="search" placeholder="Search products" autocomplete="off" data-search-input aria-controls="search-results" aria-expanded="false">
      <button type="submit" aria-label="Search">${icon("search", 20)}</button>
      <div class="search-results" id="search-results" data-search-results hidden></div>
    </form>
    ${quoteBtn(r, null, "header-quote")}
  </div>
  <nav class="nav" id="menu" aria-label="Main">
    <div class="wrap nav-in">
      <div class="nav-head"><span>Menu</span><button type="button" data-menu-close aria-label="Close menu">${icon("close", 24)}</button></div>
      <a class="nav-all${nav === "products" ? " is-on" : ""}" href="${r}products.html">All products</a>
      <ul class="nav-groups">${groups.map((g) => {
        const cats = catsIn(g.slug);
        const on = nav === g.slug || cats.some((c) => c.slug === nav);
        if (cats.length === 1) return `<li class="nav-group"><a class="nav-top${on ? " is-on" : ""}" href="${r}${groupHref(g.slug)}"${on ? ' aria-current="page"' : ""}>${esc(g.name)}</a></li>`;
        return `<li class="nav-group"><a class="nav-top${on ? " is-on" : ""}" href="${r}${groupHref(g.slug)}">${esc(g.name)}${icon("down", 16)}</a>
          <ul class="nav-drop">${cats.map((c) => `<li><a href="${r}category/${c.slug}.html"${nav === c.slug ? ' aria-current="page"' : ""}>${esc(c.name)}</a></li>`).join("")}</ul></li>`;
      }).join("")}</ul>
      <ul class="nav-extra"><li><a href="${r}about.html">About us</a></li><li><a href="${r}brands.html">Brands</a></li><li><a href="${r}contact.html">Contact</a></li></ul>
    </div>
  </nav>
</header>`;

const footer = (r) => `<footer class="footer">
  <div class="wrap footer-grid">
    <div class="footer-brand">
      <img src="${r}assets/img/site/logo-light.webp" width="220" height="120" alt="KuberKosh Industrial Solutions" loading="lazy">
      <p>Reliable Components. Smarter Operations. A Stronger Tomorrow.</p>
    </div>
    <nav aria-label="Products"><h2>Products</h2><ul>${groups.map((g) => `<li><a href="${r}${groupHref(g.slug)}">${esc(g.name)}</a></li>`).join("")}<li><a href="${r}products.html">All products</a></li></ul></nav>
    <nav aria-label="Company"><h2>Company</h2><ul><li><a href="${r}about.html">About us</a></li><li><a href="${r}brands.html">Brands</a></li><li><a href="${r}products.html">All products</a></li><li><a href="${r}contact.html">Contact</a></li><li><a href="${r}contact.html#quote" data-quote>Get a quote</a></li></ul></nav>
    <div><h2>Contact</h2><ul class="footer-contact">
      <li>${icon("phone", 18)}<a href="${site.phoneHref}">${site.phone}</a></li>
      <li>${WA_ICON}<a href="https://wa.me/${site.whatsapp}" target="_blank" rel="noopener">WhatsApp</a></li>
      <li>${icon("mail", 18)}<a href="mailto:${site.email}">${site.email}</a></li>
      <li>${icon("pin", 18)}<span>${esc(site.address)}</span></li>
    </ul></div>
  </div>
  <div class="footer-base"><div class="wrap"><span>© ${new Date().getFullYear()} ${esc(site.name)}</span><span>Brand names and logos are trademarks of their respective owners.</span></div></div>
</footer>`;

const quoteFields = (idp) => `
  <div class="field"><label for="${idp}-product">Product</label><input id="${idp}-product" name="product" maxlength="200" data-q-product></div>
  <div class="grid-2">
    <div class="field"><label for="${idp}-name">Your name</label><input id="${idp}-name" name="name" autocomplete="name" required maxlength="120"><p class="err" hidden>Enter your name.</p></div>
    <div class="field"><label for="${idp}-company">Company <span class="opt">(optional)</span></label><input id="${idp}-company" name="company" autocomplete="organization" maxlength="160"></div>
    <div class="field"><label for="${idp}-email">Email</label><input id="${idp}-email" name="email" type="email" autocomplete="email" required maxlength="160"><p class="err" hidden>Enter a valid email address.</p></div>
    <div class="field"><label for="${idp}-phone">Phone</label><input id="${idp}-phone" name="phone" type="tel" autocomplete="tel" required maxlength="40"><p class="err" hidden>Enter a phone number.</p></div>
  </div>
  <div class="field"><label for="${idp}-message">Requirement details <span class="opt">(optional)</span></label><textarea id="${idp}-message" name="message" rows="4" maxlength="3000" placeholder="Model, rating, size, delivery location"></textarea></div>
  <div class="hp" aria-hidden="true"><label for="${idp}-web">Leave this empty</label><input id="${idp}-web" name="website" tabindex="-1" autocomplete="off"></div>`;

const quoteSent = `<div class="q-send" data-q-send hidden>
  <h3>Send your request</h3>
  <p>Choose how to send it. Your details are already filled in.</p>
  <div class="q-send-btns"><a class="btn btn-quote" data-q-mail href="#">${icon("mail", 18)}Send by email</a><a class="btn btn-whatsapp" data-q-wa href="#" target="_blank" rel="noopener">${WA_ICON}Send on WhatsApp</a></div>
  <button class="link-btn" type="button" data-q-back>Edit details</button>
</div>
<div class="q-done" data-q-done hidden tabindex="-1"><h3>Request received</h3><p>Thank you. Our team will contact you with pricing and availability.</p></div>`;

const quoteDialog = `<dialog class="dialog" id="quote-dialog" aria-labelledby="quote-title">
  <div class="dialog-head"><h2 id="quote-title">Get a quote</h2><button type="button" data-dialog-close aria-label="Close">${icon("close", 22)}</button></div>
  <div class="dialog-body" data-q-root>
    <form data-q-form novalidate>${quoteFields("d")}<p class="q-error" data-q-error role="alert" hidden></p><button class="btn btn-quote btn-block" type="submit">Send quote request</button></form>
    ${quoteSent}
  </div>
</dialog>`;

const page = ({ r, title, description, canonical, nav = "", body, jsonld, noindex, flush }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${site.url}/${canonical === "index.html" ? "" : canonical}">`}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${site.url}/assets/img/site/og.jpg">
<meta name="theme-color" content="#0b2e5f">
<link rel="icon" type="image/png" href="${r}assets/img/site/favicon.png">
<link rel="preload" href="${r}assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${r}assets/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${r}assets/site.css">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : ""}
<script src="${r}assets/catalog.js" defer></script>
<script src="${r}assets/site.js" defer data-root="${r}" data-endpoint="${esc(site.formEndpoint)}" data-email="${site.email}" data-whatsapp="${site.whatsapp}"></script>
</head>
<body>
${header(r, nav)}
<main id="main"${flush ? ' class="flush"' : ""}>
${body}
</main>
${footer(r)}
${quoteDialog}
<a class="wa-float" href="https://wa.me/${site.whatsapp}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">${WA_ICON}</a>
</body>
</html>
`;

const ORG = { "@context": "https://schema.org", "@type": "Organization", name: site.name, url: site.url, logo: `${site.url}/assets/img/site/og.jpg`, email: site.email, telephone: site.phone,
  address: { "@type": "PostalAddress", streetAddress: "Seventh Floor, Kirloskar Business Park, Hebbal Kempapura", addressLocality: "Bengaluru", addressRegion: "Karnataka", postalCode: "560024", addressCountry: "IN" } };

const crumbLd = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ name: "Home", href: "" }, ...items].map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${site.url}/${it.href}` })) });


const TRUST = [["shield", "Genuine products"], ["tools", "Technical expertise"], ["truck", "Timely delivery"], ["hands", "Strong partnerships"]];
const trustBar = `<ul class="trust">${TRUST.map(([i, t]) => `<li>${icon(i, 24)}<span>${t}</span></li>`).join("")}</ul>`;

const logoGrid = (r, list) => `<ul class="logos">${list.map((b) => `<li><img src="${r}assets/img/brands/${slugify(b)}.webp" width="200" height="90" alt="${esc(b)}" loading="lazy" decoding="async"></li>`).join("")}</ul>`;

// Every inner page opens with the same band: breadcrumb, then title and intro.
const pageHead = (r, items, title, { intro, features, titleAttrs = "" } = {}) => `<div class="page-head"><div class="wrap">
  ${crumbs(r, items)}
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
const pages = {};

// Home
{
  const r = "";
  const featured = [...inGroup("industrial").filter((p) => p.featured).slice(0, 4), ...inGroup("agriculture").filter((p) => p.featured).slice(0, 2), ...inGroup("borewell").filter((p) => p.featured).slice(0, 2)];
  pages["index.html"] = page({ r, flush: true, canonical: "index.html", title: `${site.name} | Industrial Components, Bengaluru`, description: site.description, jsonld: ORG, body: `
<section class="hero" aria-labelledby="hero-title">
  <img class="hero-bg" src="${r}assets/img/site/hero.webp" width="1190" height="515" alt="" fetchpriority="high">
  <div class="wrap hero-in">
    <div class="hero-copy">
      <p class="hero-kicker">Industrial, agriculture and borewell supplier, Bengaluru</p>
      <h1 id="hero-title"><span>Reliable Components.</span> <span>Smarter Operations.</span> <span>A Stronger Tomorrow.</span></h1>
      <p class="hero-lead">Industrial components, agriculture equipment and borewell solutions from trusted global brands.</p>
      <div class="hero-btns">${quoteBtn(r, null, "btn-lg")}<a class="btn btn-ghost btn-lg" href="${r}products.html">View all products</a></div>
      <dl class="hero-stats">
        <div><dt>Product categories</dt><dd>${categories.length}</dd></div>
        <div><dt>Products listed</dt><dd>${products.length}</dd></div>
        <div><dt>Brands supplied</dt><dd>${logoBrands.length + otherBrands.length}</dd></div>
      </dl>
    </div>
  </div>
</section>

<div class="trust-bar"><div class="wrap">${trustBar}</div></div>

<section class="sec sec-alt" aria-labelledby="h-cats"><div class="wrap">
  <div class="sec-head"><h2 id="h-cats">Product categories</h2><a href="${r}products.html">View all products ${icon("chevron", 16)}</a></div>
  ${groups.map((g) => {
    const cats = catsIn(g.slug);
    // A single-category group shows its products instead of one lone tile
    const tiles = cats.length > 1
      ? cats.map((c) => `<li><a href="${r}category/${c.slug}.html">${img(r, c.image, "", "(max-width: 575px) 50vw, 220px")}<span>${esc(c.name)}</span></a></li>`)
      : inCat(cats[0].slug).map((p) => `<li><a href="${r}products/${p.slug}.html">${img(r, p.slug, "", "(max-width: 575px) 50vw, 220px")}<span>${esc(p.name)}</span></a></li>`);
    return `<div class="cat-group"><div class="cat-group-head"><h3>${esc(g.name)}</h3><a href="${r}${groupHref(g.slug)}">View all ${icon("chevron", 16)}</a></div><ul class="cats">${tiles.join("")}</ul></div>`;
  }).join("")}
</div></section>

<section class="sec" aria-labelledby="h-feat"><div class="wrap">
  <div class="sec-head"><h2 id="h-feat">Featured products</h2><a href="${r}products.html">View all products ${icon("chevron", 16)}</a></div>
  <div class="cards cards-4">${featured.slice(0, 8).map((p) => card(r, p)).join("")}</div>
</div></section>

<section class="sec sec-alt" aria-labelledby="h-steps"><div class="wrap">
  <div class="sec-head"><h2 id="h-steps">How to get a quote</h2></div>
  <ol class="steps">
    <li><span class="step-n">1</span><h3>Choose your products</h3><p>Browse the catalogue, or prepare your own list, BOM or tender.</p></li>
    <li><span class="step-n">2</span><h3>Send your requirement</h3><p>Share the model, rating, size and delivery location.</p></li>
    <li><span class="step-n">3</span><h3>Receive your quotation</h3><p>We confirm pricing and availability for every item.</p></li>
  </ol>
</div></section>

<section class="sec" aria-labelledby="h-brands"><div class="wrap">
  <div class="sec-head"><h2 id="h-brands">Our trusted brands</h2><a href="${r}brands.html">View all brands ${icon("chevron", 16)}</a></div>
  ${logoGrid(r, logoBrands.slice(0, 10))}
</div></section>

<section class="sec sec-alt" aria-labelledby="h-why"><div class="wrap">
  <div class="sec-head"><h2 id="h-why">The KuberKosh advantage</h2></div>
  ${ADVANTAGE}
</div></section>

<section class="cta-bar"><div class="wrap">
  <div><h2>Have a list of items or a tender?</h2><p>Send your full requirement and we will quote every line.</p></div>
  ${quoteBtn(r, null, "btn-lg")}
</div></section>` });
}

// Listing layout shared by All products and category pages
const listing = ({ r, current, heading, intro, features, items, searchable, trail = [] }) => `
${pageHead(r, current ? [{ name: "Products", href: "products.html" }, ...trail, { name: heading }] : [{ name: "Products" }], heading, { intro, features, titleAttrs: " data-list-title" })}
<div class="wrap page-body">
  <div class="list-grid">
    <aside class="filters" aria-label="Categories">
      <details class="filters-box" data-filters>
        <summary>Categories ${icon("down", 18)}</summary>
        <ul>
          <li><a href="${r}products.html"${current ? "" : ' aria-current="page"'}><span>All products</span><span class="count">${products.length}</span></a></li>
          ${groups.map((g) => `<li class="grp">${catsIn(g.slug).length > 1 ? `<a href="${r}${g.slug}.html"${current === g.slug ? ' aria-current="page"' : ""}><span>${esc(g.name)}</span><span class="count">${inGroup(g.slug).length}</span></a>` : `<span class="grp-name">${esc(g.name)}</span>`}</li>${catsIn(g.slug).map((c) => `<li><a href="${r}category/${c.slug}.html"${c.slug === current ? ' aria-current="page"' : ""}><span>${esc(c.name)}</span><span class="count">${inCat(c.slug).length}</span></a></li>`).join("")}`).join("")}
        </ul>
      </details>
    </aside>
    <div class="list-main">
      <div class="toolbar">
        <p data-list-count aria-live="polite">${items.length} ${items.length === 1 ? "product" : "products"}</p>
        <label>Sort by <select data-sort><option value="">Featured</option><option value="az">Name A to Z</option><option value="za">Name Z to A</option></select></label>
      </div>
      <div class="cards cards-3" data-list${searchable ? " data-searchable" : ""}>${items.map((p) => card(r, p, "h2")).join("")}</div>
      <div class="empty" data-empty hidden>
        <h2>No products match your search</h2>
        <p>We supply more than is listed here. Send the brand or part number and we will check availability.</p>
        <div class="empty-btns">${quoteBtn(r, null)}<a class="btn btn-light" href="${r}products.html">View all products</a></div>
      </div>
    </div>
  </div>
</div>`;

pages["products.html"] = page({ r: "", canonical: "products.html", nav: "products", title: `All Products | ${site.name}`, description: site.description,
  body: listing({ r: "", heading: "All products", items: products, searchable: true }) });

for (const c of categories) {
  const r = "../";
  const out = `category/${c.slug}.html`;
  pages[out] = page({ r, canonical: out, nav: c.slug, title: `${c.name} | ${site.name}`, description: c.intro,
    jsonld: crumbLd([{ name: "Products", href: "products.html" }, ...groupCrumb(c), { name: c.name, href: out }]),
    body: listing({ r, current: c.slug, heading: c.name, intro: c.intro, features: c.features, items: inCat(c.slug), trail: groupCrumb(c) }) });
}

// Group pages (Industrial, Agriculture)
for (const g of groups.filter((x) => catsIn(x.slug).length > 1)) {
  const out = `${g.slug}.html`;
  pages[out] = page({ r: "", canonical: out, nav: g.slug, title: `${g.name} Products | ${site.name}`, description: `${g.name}: ${catsIn(g.slug).map((c) => c.name).join(", ")}.`,
    body: listing({ r: "", current: g.slug, heading: `${g.name} products`, items: inGroup(g.slug) }) });
}

// Product pages
for (const p of products) {
  const r = "../";
  const out = `products/${p.slug}.html`;
  const c = catOf(p.category);
  const same = inCat(p.category).filter((x) => x.slug !== p.slug);
  const related = [...same, ...products.filter((x) => x.category !== p.category && x.featured)].slice(0, 4);
  const specs = [["Category", `<a href="${r}category/${c.slug}.html">${esc(c.name)}</a>`], ...(p.options || []).map(([k, v]) => [k, esc(v)]), ["Pricing", "On request"], ["Supply", "Across India and export"]];
  pages[out] = page({ r, flush: true, canonical: out, nav: c.slug, title: `${p.name} | ${site.name}`, description: p.summary,
    jsonld: [{ "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, image: `${site.url}/assets/img/products/${p.slug}.webp`, category: c.name },
      crumbLd([{ name: "Products", href: "products.html" }, ...groupCrumb(c), { name: c.name, href: `category/${c.slug}.html` }, { name: p.name, href: out }])],
    body: `
${pageHead(r, [{ name: "Products", href: "products.html" }, ...groupCrumb(c), { name: c.name, href: `category/${c.slug}.html` }, { name: p.name }])}
<div class="wrap page-body">
  <div class="pd">
    <div>
      <div class="pd-img">${img(r, p.slug, p.name, "(max-width: 767px) 100vw, 600px", true)}</div>
      <p class="pd-img-note">Image for reference. Exact make and model are confirmed in your quotation.</p>
    </div>
    <div class="pd-info">
      <a class="pd-cat" href="${r}category/${c.slug}.html">${esc(c.name)}</a>
      <h1>${esc(p.name)}</h1>
      <p class="pd-summary">${esc(p.summary)}</p>
      <table class="specs"><tbody>${specs.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`).join("")}</tbody></table>
      <div class="quote-box">
        <h2>Request pricing for this product</h2>
        <p>Pricing and availability are confirmed in your quotation.</p>
        <div class="pd-actions" id="pd-actions">
          ${quoteBtn(r, p, "btn-lg")}
          <a class="btn btn-whatsapp btn-lg" href="${wa(`Hello KuberKosh, I would like a quote for: ${p.name}`)}" target="_blank" rel="noopener">${WA_ICON}WhatsApp</a>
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
        <a href="${site.phoneHref}">${icon("phone", 18)}${site.phone}</a>
        <a href="https://wa.me/${site.whatsapp}" target="_blank" rel="noopener">${WA_ICON}WhatsApp</a>
        <a href="mailto:${site.email}">${icon("mail", 18)}${site.email}</a>
      </div>
    </section>
  </div>
</div>
<section class="sec sec-alt pd-related" aria-labelledby="h-rel"><div class="wrap">
  <div class="sec-head"><h2 id="h-rel">Related products</h2><a href="${r}category/${c.slug}.html">View category ${icon("chevron", 16)}</a></div>
  <div class="cards cards-4">${related.map((x) => card(r, x)).join("")}</div>
</div></section>
<div class="buybar">${quoteBtn(r, p, "btn-block")}</div>` });
}

// Brands
pages["brands.html"] = page({ r: "", canonical: "brands.html", title: `Brands | ${site.name}`, description: `Brands supplied by ${site.name}, including ABB, Siemens, Schneider Electric, Danfoss, WEG, Honeywell and more.`, body: `
${pageHead("", [{ name: "Brands" }], "Our trusted brands")}
<div class="wrap page-body">
  ${logoGrid("", logoBrands)}
  <section class="section" aria-labelledby="h-more"><h2 id="h-more" class="h-sm">And many more</h2><ul class="brand-list">${otherBrands.map((b) => `<li>${esc(b)}</li>`).join("")}</ul></section>
  <section class="section"><div class="band"><div><h2>Looking for a specific brand?</h2><p>Send the brand and part number and we will check availability.</p></div>${quoteBtn("", null)}</div></section>
  <p class="fine">Brand names and logos are trademarks of their respective owners.</p>
</div>` });

// About
pages["about.html"] = page({ r: "", canonical: "about.html", title: `About Us | ${site.name}`, description: `${site.name} is an industrial, agriculture and borewell equipment supplier based in Bengaluru, Karnataka.`, jsonld: ORG, body: `
${pageHead("", [{ name: "About us" }], "About KuberKosh")}
<div class="wrap page-body">
  <div class="about">
    <div>
      <p>KuberKosh Industrial Solutions is an industrial material and equipment supplier based in Bengaluru, Karnataka, trading electrical equipment, mechanical switchgear, agriculture equipment and borewell products in India and abroad.</p>
      <p>Our portfolio covers motors and gearboxes, valves, gauges, switchgear, fuses, relays, circuit breakers, transformers, wires and cables, along with pumps, safety equipment and other industrial components.</p>
      <p>For agriculture we supply sprayers and watering equipment, drip irrigation, sprinklers, mulch films, pipes and fittings, sensors and monitoring equipment, pumps and motors, and pest-control equipment. We also supply complete borewell solutions: submersible pumps and motors, cables, pipes, borewell cameras, water level sensors and drilling equipment.</p>
    </div>
    <img src="assets/img/site/about.webp" width="1190" height="410" alt="Hard hat, engineering drawings and an industrial connector on a desk" loading="lazy">
  </div>
  <div class="why why-2 section">
    <div><h2>Our vision</h2><p>To be a globally trusted industrial solutions provider, recognised for innovation, quality and sustainable growth in power, connectivity and industrial infrastructure.</p></div>
    <div><h2>Our mission</h2><p>To deliver high-performance products and customised solutions that empower industries, exceed customer expectations, ensure operational efficiency and build a sustainable future.</p></div>
  </div>
  <section class="section" aria-labelledby="h-adv">
    <div class="sec-head"><h2 id="h-adv">The KuberKosh advantage</h2></div>
    ${ADVANTAGE}
  </section>
  <section class="section"><div class="band"><div><h2>Waiting for your business opportunity to grow together</h2><p>Your sourcing and procurement partner for industrial components.</p></div>${quoteBtn("", null)}</div></section>
</div>` });

// Contact (also the no-JavaScript quote page)
pages["contact.html"] = page({ r: "", canonical: "contact.html", title: `Contact & Get a Quote | ${site.name}`, description: `Get a quote from ${site.name}. Call ${site.phone} or email ${site.email}.`, jsonld: ORG, body: `
${pageHead("", [{ name: "Contact" }], "Get a quote", { titleAttrs: ' id="quote-page-title"' })}
<div class="wrap page-body">
  <div class="contact">
    <section class="contact-form" id="quote" aria-labelledby="quote-page-title">
      <div data-q-root>
        <form data-q-form novalidate>${quoteFields("c")}<p class="q-error" data-q-error role="alert" hidden></p><button class="btn btn-quote btn-lg" type="submit">Send quote request</button></form>
        ${quoteSent}
      </div>
    </section>
    <aside class="contact-info" aria-label="Contact details">
      <h2>Contact us</h2>
      <ul>
        <li>${icon("phone", 22)}<div><b>Phone</b><a href="${site.phoneHref}">${site.phone}</a></div></li>
        <li>${WA_ICON}<div><b>WhatsApp</b><a href="https://wa.me/${site.whatsapp}" target="_blank" rel="noopener">${site.phone}</a></div></li>
        <li>${icon("mail", 22)}<div><b>Email</b><a href="mailto:${site.email}">${site.email}</a></div></li>
        <li>${icon("pin", 22)}<div><b>Address</b><span>${esc(site.address)}</span></div></li>
      </ul>
    </aside>
  </div>
</div>` });

// 404: writes its own <base> so it works at any depth on GitHub Pages project sites
{
  const html = page({ r: "", noindex: true, title: `Page not found | ${site.name}`, description: "Page not found.", body: `
<div class="wrap"><div class="empty empty-page">
  <h1>Page not found</h1>
  <p>This page may have moved. Search above or browse all products.</p>
  <div class="empty-btns"><a class="btn btn-quote" href="products.html">View all products</a><a class="btn btn-light" href="index.html">Go to home page</a></div>
</div></div>` });
  const base = `<script>(function(){var h=location.hostname,s=location.pathname.split("/")[1]||"",b="/";if(/\\.github\\.io$/i.test(h)&&s&&s.indexOf(".")<0&&s.toLowerCase()!==h.toLowerCase())b="/"+s+"/";document.write('<base href="'+b+'">')})();</script>`;
  pages["404.html"] = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n${base}`);
}

// ---------------------------------------------------------------- write
await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, "assets/img"), { recursive: true });
for (const d of ["products", "category"]) await mkdir(path.join(DIST, d), { recursive: true });
await cp(path.join(SRC, "img"), path.join(DIST, "assets/img"), { recursive: true });
await cp(path.join(SRC, "fonts"), path.join(DIST, "assets/fonts"), { recursive: true });
const css = (await readFile(path.join(SRC, "site.css"), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{};])\s*/g, "$1").replace(/;}/g, "}").trim();
await writeFile(path.join(DIST, "assets/site.css"), css);
await cp(path.join(SRC, "site.js"), path.join(DIST, "assets/site.js"));
await writeFile(path.join(DIST, "assets/catalog.js"), `window.KK_CATALOG=${JSON.stringify(products.map((p) => ({ n: p.name, s: p.slug, c: catOf(p.category).name, k: [p.summary, ...(p.options || []).flat()].join(" ") })))};`);
for (const [f, html] of Object.entries(pages)) await writeFile(path.join(DIST, f), html);
await writeFile(path.join(DIST, ".nojekyll"), "");
await writeFile(path.join(DIST, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`);
const urls = Object.keys(pages).filter((f) => f !== "404.html").map((f) => `<url><loc>${site.url}/${f === "index.html" ? "" : f}</loc></url>`).join("");
await writeFile(path.join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`);
console.log(`Built ${Object.keys(pages).length} pages (${products.length} products, ${categories.length} categories) into dist/`);
