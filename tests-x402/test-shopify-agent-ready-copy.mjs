import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { strict as assert } from 'node:assert';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv.includes('--dist') ? 'dist' : 'public';
const html = readFileSync(join(root, dir, 'shopify-agent-ready', 'index.html'), 'utf8');

// New title and meta description (also used for og:title / og:description)
const title = 'Can AI Shopping Agents Understand Your Shopify Store? | Sipiteno';
const metaDesc = 'See what AI shopping agents hear when they ask your Shopify store about shipping, returns and payment. Get a 14-point audit with rewritten titles and descriptions for your top 20 SKUs, a competitor view and a prioritized fix list for €149, one time.';
assert.ok(html.includes(`<title>${title}</title>`), 'new <title> missing');
assert.ok(html.includes(`<meta name="description" content="${metaDesc}">`), 'meta description missing');
assert.ok(html.includes(`<meta property="og:title" content="${title}">`), 'og:title missing');
assert.ok(html.includes(`<meta property="og:description" content="${metaDesc}">`), 'og:description missing');

// New hero
assert.ok(html.includes('A shopper asks an AI agent what to buy. <span>Will it hear enough about your store?</span>'), 'hero h1 missing');
assert.ok(html.includes("You put your heart into every product, every photo and every promise you make to customers."), 'hero lead missing');
assert.ok(html.includes('Find out what AI agents hear from your Shopify store, and get a clear list of what to fix.'), 'hero second lead missing');
assert.ok(html.includes('>Get my audit for €149</a>'), 'hero CTA missing');
assert.ok(html.includes('One-time payment. Written report in 5 business days from order.'), 'one-time payment line missing');

// Guarantee (word for word)
const guarantee = "If we find no fixable blockers in your store's AI-agent answers, you get a full refund. No questions.";
const guaranteeCount = html.split(guarantee).length - 1;
assert.ok(guaranteeCount >= 3, `guarantee text expected at least 3 times, found ${guaranteeCount}`);
assert.ok(html.includes('This guarantee covers both the EUR 149 audit and the EUR 49 Express Scan.'), 'guarantee coverage sentence missing');

// All 12 live audit items in the coverage card
const coverage = html.slice(html.indexOf('What the 14-point audit covers'), html.indexOf('EUR 149</p>'));
const auditItems = [
  'Shipping cutoff and processing times as agent-quotable facts',
  'Return window, exchanges and restocking terms with real numbers',
  'Shipping destinations, costs and delivery estimates by zone',
  'Payment options, currency and Buy-now facts',
  'Gift services: wrapping, receipts, gift notes',
  'Warranty, guarantees and contact facts',
  'Product titles and descriptions rewritten as agent-readable facts (top 20 SKUs)',
  'Knowledge Base publish/review hygiene (drafted vs approved facts)',
  'Old seasonal pages that contradict current policy',
  'Schema.org markup spot-check for Google AI Mode',
  'Competitor view: which stores agents recommend instead of you',
  'Prioritized fix list for your team',
];
for (const item of auditItems) assert.ok(coverage.includes(item), `audit item missing: ${item}`);
assert.ok(coverage.includes('PayPal Store Sync'), 'additional item missing: PayPal Store Sync');
assert.ok(coverage.includes('ChatGPT Business Hub'), 'additional item missing: ChatGPT Business Hub');

// Stripe links unchanged
const auditStripe = 'https://buy.stripe.com/bJebJ0cFd6tibAG3jG0x20W';
const scanStripe = 'https://buy.stripe.com/7sYdR8cFd4ladIO9I40x21c';
const checklistStripe = 'https://buy.stripe.com/00w7sKcFdaJy8ou2fC0x21b';
assert.ok(html.includes(`href="${auditStripe}"`), 'audit Stripe link missing');
assert.ok(html.includes(`href="${scanStripe}"`), 'Express Scan Stripe link missing');
assert.ok(html.includes(`href="${checklistStripe}"`), 'checklist Stripe link missing');
assert.ok(html.includes('EUR 149'), 'EUR 149 price missing');
assert.ok(html.includes('EUR 49'), 'EUR 49 price missing');

// Fortune source links (both occurrences)
const fortuneLink = 'https://jbiznews.com/walmart-embraced-metas-muse-amazon-blocked-it-but-let-in-instinct-an-ai-agent-that-recommends-products/';
const fortuneCount = html.split(fortuneLink).length - 1;
assert.equal(fortuneCount, 2, `expected exactly 2 Fortune source links, found ${fortuneCount}`);
assert.ok(html.includes('>Fortune, 1 Jan 2027</a>'), 'Fortune link text missing');

// PR #163 checklist wording
assert.ok(html.includes('A 12-point self-check checklist based on our audit'), '#163 checklist wording missing');

// No new feed-check promise
assert.ok(!/feed[- ]check/i.test(html), 'feed-check promise must not appear');

// HTML balance
const voidTags = new Set(['meta', 'link', 'br', 'hr', 'img', 'input', 'source', 'area', 'base', 'col', 'embed', 'track', 'wbr']);
for (const tag of ['div', 'main', 'h1', 'h2', 'h3', 'p', 'ul', 'li', 'a', 'span', 'form', 'button', 'label', 'b', 'strong', 'em', 'script', 'style', 'html', 'body', 'head']) {
  const open = (html.match(new RegExp(`<${tag}(\\s|>)`, 'g')) || []).length;
  const close = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
  assert.equal(open, close, `<${tag}> open/close mismatch: ${open} vs ${close}`);
}
// void tags must not have closing tags
for (const tag of voidTags) {
  assert.ok(!html.includes(`</${tag}>`), `unexpected closing tag for void element <${tag}>`);
}

// New audit CTAs use the existing audit payment link.
for (const label of ["Get my audit for €149", "Order my Shopify audit for €149"]) {
  assert.ok(html.includes('<a class="cta" href="' + auditStripe + '">' + label + '</a>'), "audit CTA destination: " + label);
}
assert.deepEqual(
  [...new Set(html.match(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g) || [])].sort(),
  [auditStripe, scanStripe, checklistStripe].sort()
);
const fortuneParagraphs = [...html.matchAll(/<p>(.*?)<\/p>/gs)].map(m => m[1]).filter(p => p.includes("Instinct"));
assert.equal(fortuneParagraphs.length, 2);
for (const p of fortuneParagraphs) {
  assert.ok(p.includes('<a class="free" href="' + fortuneLink + '">Fortune, 1 Jan 2027</a>'), "Fortune paragraph missing source");
}
assert.ok(html.includes("It does not review your product feed."));
assert.ok(!/product[- ]feed gaps/i.test(html), 'page must not promise to check product-feed gaps');
assert.ok(html.includes('<p id="audit-guarantee"><b class="g">Guarantee: if we find no fixable blockers in your store\'s AI-agent answers, you get a full refund. No questions. This guarantee covers both the EUR 149 audit and the EUR 49 Express Scan.</b></p>'));

// Store Check cross-link directly below the EUR 149 audit CTA in the price card.
{
  const crossLink = "<p id=\"audit-guarantee\"><b class=\"g\">Guarantee: if we find no fixable blockers in your store's AI-agent answers, you get a full refund. No questions. This guarantee covers both the EUR 149 audit and the EUR 49 Express Scan.</b></p>\n<a class=\"cta\" href=\"https://buy.stripe.com/bJebJ0cFd6tibAG3jG0x20W\">Order the audit</a>\n<p class=\"small\">Not sure yet? Start with the <a class=\"free\" href=\"/store-check\"><span style=\"white-space:nowrap\">$19 Store Check</span></a></p>";
  assert.ok(html.includes(crossLink), "Store Check link must be directly below the unchanged EUR 149 audit CTA");
  assert.equal(html.split('href="/store-check"').length - 1, 1, "one Store Check cross-link");
}

// Match the existing CTA markup: a CTA inside <p> gets an underline from ux-polish.css.
for (const label of ["Get my audit for €149", "Order my Shopify audit for €149"]) {
  assert.ok(html.includes('<div><a class="cta" href="' + auditStripe + '">' + label + '</a></div>'), "CTA wrapper: " + label);
}


// UCP / 15 Jan 2027 / Stripe agentic transactions section
const ucpStart = html.indexOf('<div class="card" id="shopify-ucp-jan15">');
assert.ok(ucpStart >= 0, 'UCP section missing');
const ucpEnd = html.indexOf('<div class="card">', ucpStart + 1);
const ucpRaw = html.slice(ucpStart, ucpEnd);
const ucp = ucpRaw.split('<wbr>').join('');
assert.ok(ucp.includes('/api/ucp/mcp'), 'UCP section must name /api/ucp/mcp');
assert.ok(ucp.includes('ask_business'), 'UCP section must name ask_business');
assert.ok(ucp.includes('search_shop_policies_and_faqs'), 'UCP section must name the legacy Storefront MCP tool');
assert.ok(ucp.includes('January 15, 2027'), 'UCP section must state January 15, 2027');
assert.ok(ucp.includes('href="/deadline/shopify-knowledge-base-jan-15-2027"'), 'UCP section must link the deadline page');
assert.ok(ucp.includes('Agentic transactions'), 'UCP section must mention Stripe Agentic transactions');
assert.ok(ucp.includes('https://shopify.dev/changelog/posts/storefront-mcp-policies-and-faqs-tool-is-being-deprecated-in-favor-of-ucp-mcp-ask-tool'), 'Shopify deprecation changelog source missing');
assert.ok(ucp.includes('https://changelog.shopify.com/posts/knowledge-base-is-now-available-in-your-admin'), 'Shopify Knowledge Base changelog source missing');
assert.ok(ucp.includes('https://stripe.com/guides/agentic-commerce-primer'), 'Stripe guide source missing');
assert.ok(!/is_agent_transaction/i.test(html), 'unconfirmed dashboard filter URL must not appear');
assert.ok(!/0xe30f/i.test(html), 'retired wallet must not appear');


// Pin the exact dates, tool names and scope. Broader sunset claims must fail.
const plain = fragment => fragment.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').split(' ').filter(Boolean).join(' ').trim();
const ucpItems = ucpRaw.split('<li>').slice(1).map(x => x.split('</li>')[0]);
assert.equal(ucpItems.length, 3, 'UCP section must have exactly three items');
assert.equal(
  plain(ucpItems[0]),
  "UCP answers at /api/ucp/mcp. Shopify's Ask MCP serves the ask_business tool at https://{shop-domain}/api/ucp/mcp. It answers a buyer's question about the store's policies and services from the store's knowledge base and policies. (Shopify Ask MCP)",
  'UCP paragraph changed',
);
assert.equal(
  plain(ucpItems[1]),
  '15 January 2027. The older Storefront MCP tool search_shop_policies_and_faqs is deprecated and will be removed on January 15, 2027. Shopify says to migrate to the UCP Ask tool by that date. Separately, the standalone Knowledge Base app will no longer be available after January 15, 2027. Knowledge base now lives in Shopify admin at Sales channels > Agentic > Knowledge base. Read the 15 January 2027 Knowledge Base deadline.',
  'Sunset dates, tool name or scope changed',
);
assert.deepEqual(
  (plain(ucp).match(/(?:January [0-9]{1,2}, [0-9]{4}|[0-9]{1,2} (?:January|November|October) [0-9]{4})/g) || []),
  ['15 January 2027', 'January 15, 2027', 'January 15, 2027', '15 January 2027', '11 November 2026', '26 October 2026'],
  'UCP section dates changed',
);
assert.ok(plain(ucp).includes('Another store may get named instead.'), 'scenario wording must remain hedged');
assert.ok(plain(ucp).includes('when an agent asks about your store, it can answer from the facts you published, and you can ask it yourself and read the answer.'), 'manual verification wording changed');

// Code in this section breaks only after underscores and slashes.
const ucpCodes = ucpRaw.split('<code').slice(1).map(x => { const end = x.indexOf('>'); return [x, x.slice(0, end), x.slice(end + 1).split('</code>')[0]]; });
assert.deepEqual(
  ucpCodes.map(m => plain(m[2])),
  ['/api/ucp/mcp', 'ask_business', 'https://{shop-domain}/api/ucp/mcp', 'search_shop_policies_and_faqs'],
  'UCP section code elements changed',
);
for (const m of ucpCodes) {
  assert.equal(m[1], ' style="overflow-wrap:normal;word-break:normal"', 'code wrapping style: ' + m[2]);
  assert.ok(!m[2].includes('<br'), 'code must not force line breaks');
}
assert.ok(ucpCodes[3][2] === 'search_<wbr>shop_<wbr>policies_<wbr>and_<wbr>faqs', 'legacy tool name break points');
assert.ok(ucpCodes[2][2] === 'https://<wbr><span style="white-space:nowrap">{shop-domain}</span>/<wbr>api/<wbr>ucp/<wbr>mcp', 'UCP endpoint break points');


// dots readiness item in the EUR 149 audit contents.
{
  const visibleCoverage = coverage.replace(/<!--[\s\S]*?-->/g, "");
  const list = visibleCoverage.match(/<ul>([\s\S]*)<\/ul>/)?.[1] ?? "";
  const dotsItem = "<li>dots readiness: can OpenAI's dots agent find, buy and reorder from your store, and what pushes its buyers out of the chat</li>";
  assert.ok(list.trimEnd().endsWith(dotsItem), "exact dots readiness item at the end of the audit contents");
  assert.equal(html.split("dots readiness:").length - 1, 1, "one dots readiness item");
}

console.log('OK: all shopify-agent-ready copy regression checks passed (' + dir + ')');
