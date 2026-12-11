// Host-restricted: runs ONLY for checks.sipiteno.com on the two discovery paths (see matcher).
// Static public/openapi.json would otherwise win over vercel.json rewrites. Main host never runs this.
export const config = {
  runtime: 'nodejs',
  matcher: [
    { source: '/openapi.json', has: [{ type: 'host', value: 'checks.sipiteno.com' }] },
    { source: '/.well-known/x402', has: [{ type: 'host', value: 'checks.sipiteno.com' }] },
  ],
};

export default async function middleware(request) {
  const url = new URL(request.url);
  const file = url.pathname === '/openapi.json' ? '/checks/openapi.json' : '/checks/well-known-x402.json';
  const upstream = await fetch(new URL(file, url.origin));
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'access-control-allow-origin': '*',
    },
  });
}
