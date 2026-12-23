#!/usr/bin/env node
/**
 * Sipiteno signed verification report - reference verifier (fail-closed).
 * Spec: https://sipiteno.com/specs/sipiteno-verification-report.schema.json
 *
 * Verifies: (1) SHA-256 payload digest over the canonicalized payload excluding
 * 'sig' (JCS-style: recursively sorted keys, no whitespace), (2) Ed25519
 * signature over the digest bytes, (3) freshness against max_age_s,
 * (4) verdict == 'pass' AND every verdict-critical check passes.
 * ANY failure, missing field or exception => non-pass. Never throws.
 *
 * Usage (module): import { verifyReport } from './verify-report.mjs';
 *   verifyReport(reportJson, publicKeyObject /* node:crypto KeyObject *\//) -> { decision, reasons }
 * Usage (self-test): node verify-report.mjs
 */
import crypto from 'node:crypto';

const CRITICAL_CHECKS = new Set([
  'discovery_doc_parse', 'challenge_402_shape', 'challenge_price_match',
  'payto_stability', 'asset_network_match', 'challenge_freshness',
]);

// JCS-style canonicalization for the report's value subset (strings, numbers,
// booleans, null, objects, arrays): keys sorted by UTF-16 code units, no
// whitespace, JSON string escaping. Strings only (no floating-point ambiguity).
export function canonicalize(value) {
  if (value === null || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') return JSON.stringify(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}';
  }
  throw new Error('uncanonicalizable type');
}

function hexToBytes(hex) {
  return Uint8Array.from(hex.match(/.{2}/g).map(h => parseInt(h, 16)));
}

export function verifyReport(report, publicKey) {
  const reasons = [];
  const fail = (r) => ({ decision: 'non-pass', reasons: [...reasons, ...r] });
  try {
    if (!report || typeof report !== 'object') return fail(['report_not_object']);
    const { sig, ...payload } = report;
    if (!sig || typeof sig !== 'object') return fail(['sig_missing']);
    if (report.verdict == null) return fail(['verdict_missing']);

    // 1. digest
    const digest = crypto.createHash('sha256').update(canonicalize(payload), 'utf8').digest('hex');
    if (sig.payload_digest !== digest) return fail(['digest_mismatch']);

    // 2. signature (Ed25519 over the digest bytes)
    if (!publicKey) return fail(['no_public_key_unverifiable']);
    if (sig.signature == null) return fail(['signature_missing']);
    const sigBytes = Buffer.from(sig.signature, 'base64url');
    const ok = crypto.verify(null, Buffer.from(hexToBytes(digest)), publicKey, sigBytes);
    if (!ok) return fail(['signature_invalid']);

    // 3. freshness
    const gen = Date.parse(report.generated_at || '');
    if (Number.isNaN(gen)) return fail(['generated_at_invalid']);
    const maxAge = report.max_age_s == null ? 300 : Number(report.max_age_s);
    const age = (Date.now() - gen) / 1000;
    if (age > maxAge) return fail(['stale_report_age_' + Math.round(age) + 's_gt_' + maxAge + 's']);
    if (sig.timestamp != null) {
      const ts = Date.parse(sig.timestamp);
      if (Number.isNaN(ts) || Math.abs(ts - gen) > 60000) return fail(['sig_timestamp_skew_gt_60s']);
    }

    // 4. verdict semantics (fail-closed)
    if (report.verdict !== 'pass') return fail(['verdict_not_pass']);
    const checks = Array.isArray(report.checks) ? report.checks : [];
    const seen = new Set(checks.map(c => c && c.check));
    const criticalMissing = [...CRITICAL_CHECKS].filter(c => !seen.has(c));
    if (criticalMissing.length) return fail(['critical_checks_missing: ' + criticalMissing.join(',')]);
    const failed = checks.filter(c => CRITICAL_CHECKS.has(c.check) && c.result !== 'pass').map(c => c.check);
    if (failed.length) return fail(['critical_checks_not_pass: ' + failed.join(',')]);

    return { decision: 'pass', reasons: [] };
  } catch (e) {
    return { decision: 'non-pass', reasons: ['exception: ' + (e && e.message)] };
  }
}

// Self-test: sign a known-good report, then verify happy path, tampered
// payload, wrong signature, stale timestamp, and non-pass verdict.
async function selfTest() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' });
  const pubKey = crypto.createPublicKey({ key: pub, format: 'der', type: 'spki' });

  const checks = ['discovery_doc_parse', 'challenge_402_shape', 'challenge_price_match',
    'payto_stability', 'asset_network_match', 'challenge_freshness']
    .map(check => ({ check, result: 'pass' }));
  const base = {
    report_version: '1.0',
    generated_at: new Date().toISOString(),
    max_age_s: 300,
    verdict: 'pass',
    verdict_reason: 'all critical checks passed',
    target: { url: 'https://example.com/api/x402/iban-check', surface_kind: 'x402-endpoint' },
    checks,
    issuer: { id: 'https://sipiteno.com', key_id: 'test-key-1', alg: 'Ed25519' },
  };

  const sign = (obj) => {
    const { sig: _omit, ...payload } = obj;
    const digest = crypto.createHash('sha256').update(canonicalize(payload), 'utf8').digest('hex');
    const signature = crypto.sign(null, Buffer.from(hexToBytes(digest)), privateKey).toString('base64url');
    return { ...obj, sig: { payload_digest: digest, signature, timestamp: obj.generated_at } };
  };

  const results = [];
  const t = (name, r, expect) => {
    results.push(`${name}: ${r.decision} ${r.reasons.join('|')} ${r.decision === expect ? 'OK' : 'FAIL'}`);
  };

  t('happy_path', verifyReport(sign(base), pubKey), 'pass');

  const tampered = sign(base);
  tampered.verdict = 'pass';
  tampered.target.url = 'https://evil.example/pay';
  t('tampered_payload', verifyReport(tampered, pubKey), 'non-pass');

  const badSig = sign(base);
  badSig.sig.signature = Buffer.from('00'.repeat(64), 'hex').toString('base64url');
  t('wrong_signature', verifyReport(badSig, pubKey), 'non-pass');

  const stale = sign({ ...base, generated_at: new Date(Date.now() - 600000).toISOString() });
  t('stale_report', verifyReport(stale, pubKey), 'non-pass');

  const nonpass = sign({ ...base, verdict: 'unverifiable' });
  t('unverifiable_verdict', verifyReport(nonpass, pubKey), 'non-pass');

  const missingCheck = sign({
    ...base,
    checks: checks.filter(c => c.check !== 'payto_stability'),
  });
  t('critical_check_missing', verifyReport(missingCheck, pubKey), 'non-pass');

  console.log(results.join('\n'));
  const allOk = results.every(r => r.endsWith('OK'));
  console.log(allOk ? 'SELF-TEST PASS (6/6)' : 'SELF-TEST FAIL');
  process.exitCode = allOk ? 0 : 1;
}

if (import.meta.url === 'file://' + process.argv[1].replace(/\/+$/, '')) {
  selfTest();
}
