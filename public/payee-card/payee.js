// Payee Card: pure functions, no network. Works in the browser and in Node.
(function (root) {
  const EU = { AT: /^ATU\d{8}$/, BE: /^BE[01]\d{9}$/, BG: /^BG\d{9,10}$/, CY: /^CY\d{8}[A-Z]$/, CZ: /^CZ\d{8,10}$/, DE: /^DE\d{9}$/, DK: /^DK\d{8}$/, EE: /^EE\d{9}$/, GR: /^EL\d{9}$/, ES: /^ES[A-Z0-9]\d{7}[A-Z0-9]$/, FI: /^FI\d{8}$/, FR: /^FR[A-Z0-9]{2}\d{9}$/, HR: /^HR\d{11}$/, HU: /^HU\d{8}$/, IE: /^IE(\d{7}[A-W][A-I]?|\d[A-Z+*]\d{5}[A-W])$/, IT: /^IT\d{11}$/, LT: /^LT(\d{9}|\d{12})$/, LU: /^LU\d{8}$/, LV: /^LV\d{11}$/, MT: /^MT\d{8}$/, NL: /^NL\d{9}B\d{2}$/, PL: /^PL\d{10}$/, PT: /^PT\d{9}$/, RO: /^RO\d{2,10}$/, SE: /^SE\d{12}$/, SI: /^SI\d{8}$/, SK: /^SK\d{10}$/ };
  const clean = s => String(s == null ? '' : s).trim();
  const host = s => { s = clean(s).toLowerCase(); if (!s) return ''; try { return new URL(/^https?:\/\//.test(s) ? s : 'https://' + s).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const evm = s => /^0x[0-9a-fA-F]{40}$/.test(clean(s));
  const sol = s => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(clean(s));

  // Returns {errors, warnings}. An error means a bookkeeper could not name the supplier from this card.
  function checkCard(c) {
    const errors = [], warnings = [];
    if (!c || typeof c !== 'object' || Array.isArray(c)) return { errors: ['This is not a JSON object.'], warnings };
    if (!clean(c.legal_name)) errors.push('Legal name is missing.');
    const cc = clean(c.country).toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) errors.push('Country must be a two-letter code, such as CY or DE.');
    if (!clean(c.address)) errors.push('Business address is missing.');
    const doms = (Array.isArray(c.domains) ? c.domains : []).map(host).filter(Boolean);
    if (!doms.length) errors.push('Add at least one domain that you sell from.');
    const pays = Array.isArray(c.pay_to) ? c.pay_to : [];
    if (!pays.length) errors.push('Add at least one wallet that receives payments.');
    pays.forEach(p => { const a = clean(p && p.address); if (!evm(a) && !sol(a)) errors.push('This does not look like a wallet address: ' + (a || '(empty)')); });
    const vat = clean(c.vat_id).toUpperCase().replace(/[\s.-]/g, '');
    if (vat) {
      if (EU[cc] && !EU[cc].test(vat)) errors.push('The VAT number does not match the format used in ' + cc + '.');
      else warnings.push('The VAT number has a plausible format. Only an official lookup, such as VIES, shows that it is active.');
    } else if (c.vat_registered !== false) warnings.push('No VAT number given. If you are not VAT registered, say that on your website, so buyers stop asking.');
    if (!clean(c.contact_email)) warnings.push('No contact address for invoice requests.');
    return { errors, warnings };
  }

  // Small CSV reader: quotes, escaped quotes, commas, semicolons or tabs, any line ending.
  function parseCSV(t) {
    t = String(t || '').replace(/^\uFEFF/, '');
    const first = t.split(/\r?\n/)[0] || '', d = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = []; let r = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === d) { r.push(f); f = ''; }
      else if (ch === '\n') { r.push(f); rows.push(r); r = []; f = ''; }
      else if (ch !== '\r') f += ch;
    }
    if (f !== '' || r.length) { r.push(f); rows.push(r); }
    return rows.filter(x => x.some(y => clean(y)));
  }
  const NAMES = { supplier: /^(supplier|domain|host|url|resource|resource_url|endpoint|seller|merchant|vendor)$/, amount: /^(amount|amount_usdc|amount_usd|usdc|value|price|total)$/, tx: /^(tx|tx_hash|txhash|transaction|transaction_hash|hash|signature)$/, pay_to: /^(pay_to|payto|recipient|to|to_address|payee)$/, legal: /^(legal_name|company|supplier_name)$/, vat: /^(vat|vat_id|vat_number|tax_id)$/ };

  // Groups agent payments by supplier and says which ones finance cannot name yet.
  function report(csv) {
    const rows = parseCSV(csv);
    if (rows.length < 2) return { error: 'Paste a header row and at least one payment.' };
    const h = rows[0].map(x => clean(x).toLowerCase().replace(/[\s-]+/g, '_')), ix = {};
    for (const k in NAMES) ix[k] = h.findIndex(x => NAMES[k].test(x));
    if (ix.supplier < 0) return { error: 'I need a column with the supplier. Name it domain or url.' };
    if (ix.amount < 0) return { error: 'I need a column with the amount. Name it amount.' };
    const by = new Map(), seen = new Set(); let dup = 0, skipped = 0;
    const get = (r, k) => ix[k] < 0 ? '' : clean(r[ix[k]]);
    rows.slice(1).forEach(r => {
      const s = host(get(r, 'supplier')), raw = get(r, 'amount').replace(/[^\d.,-]/g, ''), a = Number(/,\d{1,6}$/.test(raw) && !raw.includes('.') ? raw.replace(',', '.') : raw.replace(/,/g, ''));
      if (!s || raw === '' || !isFinite(a)) { skipped++; return; }
      const tx = get(r, 'tx').toLowerCase();
      if (tx) { if (seen.has(tx)) { dup++; return; } seen.add(tx); }
      const g = by.get(s) || { supplier: s, payments: 0, micro: 0, wallets: new Set(), legal: '', vat: '' };
      g.payments++; g.micro += Math.round(a * 1e6); const w = get(r, 'pay_to'); if (w) g.wallets.add(evm(w) ? w.toLowerCase() : w);
      g.legal = g.legal || get(r, 'legal'); g.vat = g.vat || get(r, 'vat'); by.set(s, g);
    });
    const list = [...by.values()].map(g => ({ supplier: g.supplier, payments: g.payments, total: g.micro / 1e6, wallets: [...g.wallets], legal_name: g.legal, vat_id: g.vat, named: !!g.legal, moved: g.wallets.size > 1 })).sort((a, b) => b.total - a.total || a.supplier.localeCompare(b.supplier));
    const sum = f => list.filter(f).reduce((n, x) => n + Math.round(x.total * 1e6), 0) / 1e6;
    return { suppliers: list, total: sum(() => true), unnamed_total: sum(x => !x.named), unnamed: list.filter(x => !x.named).length, duplicates: dup, skipped };
  }
  function letter(x) {
    return 'Hello,\n\nOur software agent bought from ' + x.supplier + ' (' + x.payments + (x.payments === 1 ? ' payment, ' : ' payments, ') + x.total.toFixed(Math.max(2, Math.min(6, (String(x.total).split('.')[1] || '').length))) + ' USDC).' + (x.wallets.length ? '\nReceiving wallet: ' + x.wallets.join(', ') + '.' : '') + '\n\nTo book this we need the legal name, business address and country of the seller, and your VAT or tax number if you have one. Could you reply with those, or publish them at https://' + x.supplier + '/.well-known/payee.json?\n\nThank you.';
  }
  const api = { checkCard, parseCSV, report, letter, host };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Payee = api;
})(typeof self !== 'undefined' ? self : this);
