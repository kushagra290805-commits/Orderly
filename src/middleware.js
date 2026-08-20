import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

// Middleware runs on the Edge Runtime, which doesn't support the Node-only
// APIs used by jsonwebtoken/bcryptjs — jose is the Edge-safe equivalent.

const PUBLIC_PATHS = ['/login', '/register', '/api/auth/login', '/api/auth/register'];

function isPublicPath(pathname) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

function isApiPath(pathname) {
  return pathname.startsWith('/api/');
}

async function verifyTokenEdge(token) {
  try {
    const rawSecret = process.env.JWT_SECRET;

    if (!rawSecret) {
      if (process.env.NODE_ENV === 'production') {
        console.error('JWT_SECRET is not set; rejecting all authenticated requests.');
        return null;
      }
      const devSecret = new TextEncoder().encode('dev-secret-key');
      const { payload } = await jwtVerify(token, devSecret);
      return payload;
    }

    const secret = new TextEncoder().encode(rawSecret);
    const { payload } = await jwtVerify(token, secret);
    return payload;
  } catch {
    return null;
  }
}

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  // Allow public paths
  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  // Allow static files and Next.js internals
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/logos')
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get('token')?.value;

  if (!token) {
    if (isApiPath(pathname)) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  const decoded = await verifyTokenEdge(token);
  if (!decoded) {
    if (isApiPath(pathname)) {
      return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
    }
    const response = NextResponse.redirect(new URL('/login', request.url));
    response.cookies.delete('token');
    return response;
  }

  // Forward verified user info to API routes, discarding any client-supplied
  // values so x-user-id can't be spoofed
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-user-id');
  requestHeaders.delete('x-user-email');
  requestHeaders.set('x-user-id', decoded.userId);
  requestHeaders.set('x-user-email', decoded.email);

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logos).*)'],
};
