// Matcher = only the two discovery paths; code acts ONLY when host is checks.sipiteno.com, else passes through.
// Static public/openapi.json would otherwise win over vercel.json rewrites. Main host never runs this.
export const config = {
  runtime: 'nodejs',
  matcher: ['/openapi.json', '/.well-known/x402'],
};

export default async function middleware(request) {
  const url = new URL(request.url);
  const host = (request.headers.get('host') || url.host).toLowerCase();
  if (host !== 'checks.sipiteno.com') {
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }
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
