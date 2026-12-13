// Probe: discover the call-log table/columns via Supabase REST OpenAPI root.
// Loads env from /tmp/.env.prod2 (KEY=VALUE lines), prints only schema names.
import { readFileSync } from 'fs';
const env = {};
for (const line of readFileSync('/tmp/.env.prod2', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const url = env.SOS_SUPABASE_URL.replace(/\/$/, '');
const res = await fetch(url + '/rest/v1/', { headers: { apikey: env.SOS_SUPABASE_KEY, Authorization: 'Bearer ' + env.SOS_SUPABASE_KEY } });
const spec = await res.json();
const defs = spec.definitions || spec.components && spec.components.schemas || {};
for (const [name, def] of Object.entries(defs)) {
  console.log('TABLE:', name, '| columns:', Object.keys(def.properties || {}).join(','));
}
