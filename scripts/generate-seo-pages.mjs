import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { C2PA_SEO_PAGES } from '../src/lib/seoPages.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
const publicDir = path.resolve(__dirname, '../public');
const BASE_URL = 'https://c2pacheck.pages.dev';

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const template = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');

for (const page of C2PA_SEO_PAGES) {
  const pageUrl = page.slug ? `${BASE_URL}/${page.slug}/` : `${BASE_URL}/`;
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: page.faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  const prerenderedHtml = `<main>
    <h1>${escapeHtml(page.h1)}</h1>
    <p>${escapeHtml(page.subtitle)}</p>
    <h2>${escapeHtml(page.guideHeading)}</h2>
    ${page.sections.map((s) => `<section><h3>${escapeHtml(s.heading)}</h3><p>${escapeHtml(s.body)}</p></section>`).join('\n    ')}
    <section><h3>Frequently Asked Questions</h3>
      ${page.faqs.map((f) => `<div><h4>${escapeHtml(f.q)}</h4><p>${escapeHtml(f.a)}</p></div>`).join('\n      ')}
    </section>
    <nav>${C2PA_SEO_PAGES.map((p) => `<a href="${p.slug ? `/${p.slug}/` : '/'}">${escapeHtml(p.navLabel)}</a>`).join(' | ')}</nav>
  </main>`;

  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(page.title)}</title>`)
    .replace(
      /<link rel="canonical"[^>]*>/,
      `<link rel="canonical" href="${pageUrl}" />`
    )
    .replace(
      /<meta property="og:url"[^>]*>/,
      `<meta property="og:url" content="${pageUrl}" />`
    )
    .replace(
      /<meta[\s]+name="description"[\s]+content="[^"]*"[\s]*\/?>/,
      `<meta name="description" content="${escapeHtml(page.metaDescription)}" />`
    )
    .replace(
      /<meta property="og:title"[^>]*>/,
      `<meta property="og:title" content="${escapeHtml(page.title)}" />`
    )
    .replace(
      /<meta[\s]+property="og:description"[\s]+content="[^"]*"[\s]*\/?>/,
      `<meta property="og:description" content="${escapeHtml(page.metaDescription)}" />`
    )
    .replace(
      '</head>',
      `  <script type="application/ld+json">${JSON.stringify(faqSchema)}</script>\n  </head>`
    )
    .replace('<div id="root"></div>', `<div id="root">${prerenderedHtml}</div>`);

  const outDir = page.slug ? path.join(distDir, page.slug) : distDir;
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
}

// Generate complete sitemap.xml
const today = '2026-12-13';
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${C2PA_SEO_PAGES.map((p) => {
  const loc = p.slug ? `${BASE_URL}/${p.slug}/` : `${BASE_URL}/`;
  const prio = p.slug ? '0.8' : '1.0';
  return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${prio}</priority>\n  </url>`;
}).join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemap, 'utf8');
fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemap, 'utf8');

// Generate complete llms.txt
const llms = `# C2PA Batch Checker

> Free online batch C2PA Content Credentials & AI provenance inspector. Scan multiple JPEG, PNG, WebP, AVIF, and MP4 files locally or via remote URLs to verify JUMBF manifests, COSE_Sign1 X.509 signers, C2PA edit actions, and AI generation disclosures, with 1-click CSV/JSON compliance report export.

## Checkers & Provenance Guides
${C2PA_SEO_PAGES.map((p) => {
  const loc = p.slug ? `${BASE_URL}/${p.slug}/` : `${BASE_URL}/`;
  return `- [${p.navLabel}](${loc}): ${p.metaDescription}`;
}).join('\n')}
`;
fs.writeFileSync(path.join(distDir, 'llms.txt'), llms, 'utf8');
fs.writeFileSync(path.join(publicDir, 'llms.txt'), llms, 'utf8');

console.log(`Generated ${C2PA_SEO_PAGES.length} static SEO pages for ${BASE_URL}`);
