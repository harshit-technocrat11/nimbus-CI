import { createHash, randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

const backend = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api').replace(/\/$/, '');
const cookie = 'nimbus_session';
const verifierCookie = 'nimbus_verifier';

async function handle(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (path.some(part => !/^[\w-]+$/.test(part))) return new Response(null, { status: 400 });
  const route = path.join('/');
  const options = { httpOnly: true, secure: req.nextUrl.protocol === 'https:', sameSite: 'lax' as const, path: '/' };
  const redirect = (url: string | URL) => {
    const response = NextResponse.redirect(url, 303);
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  };

  if (req.method === 'GET' && route === 'login') {
    const verifier = randomBytes(32).toString('base64url');
    const url = new URL(backend + '/auth/github');
    url.searchParams.set('challenge', createHash('sha256').update(verifier).digest('base64url'));
    if (req.nextUrl.origin === 'http://localhost:3000') url.searchParams.set('return_origin', req.nextUrl.origin);
    const response = redirect(url);
    response.cookies.set(verifierCookie, verifier, { ...options, maxAge: 600 });
    return response;
  }

  if (req.method === 'GET' && route === 'finish') {
    const ticket = req.nextUrl.searchParams.get('ticket');
    const verifier = req.cookies.get(verifierCookie)?.value;
    const failure = new URL('/?error=session_failed', req.url);
    if (!ticket || !verifier) return redirect(failure);
    const exchange = await fetch(backend + '/auth/exchange', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket, verifier }), cache: 'no-store', redirect: 'error',
    });
    if (!exchange.ok) return redirect(failure);
    const { token } = await exchange.json();
    if (!token || typeof token !== 'string') return redirect(failure);
    const response = redirect(new URL('/repositories', req.url));
    response.cookies.set(cookie, token, { ...options, maxAge: 604800 });
    response.cookies.delete(verifierCookie);
    return response;
  }

  if (req.method === 'POST') {
    if (req.headers.get('origin') !== req.nextUrl.origin) return new Response(null, { status: 403 });
    if (route === 'auth/logout') {
      const response = NextResponse.json({ ok: true });
      response.cookies.delete(cookie);
      return response;
    }
  }

  const token = req.cookies.get(cookie)?.value;
  if (!token) return new Response(null, { status: 401 });
  if (!/^(auth\/me|github\/repos(?:\/connect)?|repositories|runs|workflows|jobs|runners)(\/|$)/.test(route)) {
    return new Response(null, { status: 404 });
  }
  const upstream = await fetch(backend + '/' + route + req.nextUrl.search, {
    method: req.method, cache: 'no-store', redirect: 'error',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: req.method === 'POST' ? await req.text() : undefined,
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
}

export { handle as GET, handle as POST };
