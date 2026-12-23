import type { NextConfig } from 'next';

// The browser only ever talks to this site. API calls are passed on to the
// NestJS backend, so the session cookie stays on one address.
const backend = (process.env.BACKEND_URL || 'http://localhost:4000').replace(/\/$/, '');

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false, // its badge covers the Sign out button
  agentRules: false,
  turbopack: { root: import.meta.dirname },
  rewrites: async () => [
    { source: '/api/:path*', destination: `${backend}/api/:path*` },
    { source: '/healthz', destination: `${backend}/healthz` },
  ],
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Frame-Options', value: 'DENY' },
    ],
  }],
  // A reply waits for the TMS, which can take up to 80 seconds when it is failing.
  experimental: { proxyTimeout: 120_000 },
};
export default config;
