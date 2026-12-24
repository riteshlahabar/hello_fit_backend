import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';

/**
 * Sent with every response. **No `Cross-Origin-Resource-Policy`**: the website
 * and the admin panel draw photos from this API and may sit on another origin,
 * and `same-origin` there would blank every one of them. The policy below only
 * says who may frame a response, for the same reason — a KYC PDF opens in the
 * browser's own viewer, which a wider policy breaks.
 */
const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "frame-ancestors 'self'",
  'Referrer-Policy': 'no-referrer',
};

export function securityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
  next();
}

/**
 * HTTP settings that belong to the server and not to any module.
 *
 * `trust proxy: loopback` — Nginx runs on this host and appends the visitor's
 * address to `X-Forwarded-For`, so without it `req.ip` is 127.0.0.1 for
 * everybody and the whole internet shares one rate limit. Only loopback is
 * trusted, and Express reads the header from the right: an address the client
 * wrote itself sits to the left of the one Nginx added and is never used.
 */
export function hardenHttp(app: NestExpressApplication): void {
  app.set('trust proxy', 'loopback');
  app.disable('x-powered-by');
  app.use(securityHeaders);
}
