import type { NextFunction, Request, Response } from 'express';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  name: string;
  windowMs: number;
  maxRequests: number;
  maxKeys?: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
}

export function getClientIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

/**
 * Memory-bounded sliding-window rate limiter designed to stop bursts and
 * automated floods without external dependencies or unbounded Map growth.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const windowMs = Math.max(1000, options.windowMs);
  const maxRequests = Math.max(1, options.maxRequests);
  const maxKeys = Math.max(100, options.maxKeys ?? 10000);
  const message =
    options.message ?? 'Too many requests. Please slow down and try again shortly.';
  const buckets = new Map<string, RateLimitBucket>();

  function pruneExpired(now: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
    if (buckets.size > maxKeys) {
      const overflow = buckets.size - maxKeys;
      let removed = 0;
      for (const key of buckets.keys()) {
        buckets.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  const cleanupTimer = setInterval(() => {
    pruneExpired(Date.now());
  }, Math.min(Math.max(windowMs, 15000), 60000));
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (options.skip?.(req)) {
      next();
      return;
    }

    const now = Date.now();
    const key = options.keyGenerator ? options.keyGenerator(req) : getClientIp(req);
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= maxKeys) {
        pruneExpired(now);
      }
      if (buckets.size >= maxKeys) {
        // Hard cap reached under distributed spoofed-key flood: fail safe with 429
        res.setHeader('Retry-After', '10');
        res.status(429).json({
          error: 'Server is busy handling high traffic. Please try again shortly.',
        });
        return;
      }
      bucket = { count: 1, resetAt: now + windowMs };
      buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    const remaining = Math.max(0, maxRequests - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (bucket.count > maxRequests) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({ error: message });
      return;
    }

    next();
  };
}

/**
 * Tracks repeated failed auth attempts per IP and temporarily blocks further
 * attempts to neutralize password-guessing and credential-stuffing floods.
 */
export function createAuthFailureTracker(options: {
  maxFailures: number;
  windowMs: number;
  blockMs: number;
  maxKeys?: number;
}) {
  const maxKeys = options.maxKeys ?? 5000;
  const failures = new Map<string, { count: number; resetAt: number; blockedUntil: number }>();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of failures) {
      if (entry.resetAt <= now && entry.blockedUntil <= now) {
        failures.delete(key);
      }
    }
  }, 60000);
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  return {
    checkBlocked(req: Request, res: Response): boolean {
      const key = getClientIp(req);
      const entry = failures.get(key);
      const now = Date.now();
      if (entry && entry.blockedUntil > now) {
        const retryAfter = Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000));
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({
          error: `Too many failed attempts. Please wait ${retryAfter} seconds and try again.`,
        });
        return true;
      }
      return false;
    },
    recordFailure(req: Request): void {
      const key = getClientIp(req);
      const now = Date.now();
      const existing = failures.get(key);
      if (!existing || existing.resetAt <= now) {
        if (failures.size >= maxKeys) {
          const oldest = failures.keys().next().value;
          if (oldest) failures.delete(oldest);
        }
        failures.set(key, {
          count: 1,
          resetAt: now + options.windowMs,
          blockedUntil: 0,
        });
        return;
      }
      existing.count += 1;
      if (existing.count >= options.maxFailures) {
        existing.blockedUntil = now + options.blockMs;
      }
    },
    recordSuccess(req: Request): void {
      failures.delete(getClientIp(req));
    },
  };
}

/**
 * Sheds excess concurrent in-flight API requests quickly with HTTP 503 instead
 * of allowing queue buildup and memory exhaustion during traffic spikes.
 */
export function createConcurrencyGuard(maxConcurrent: number, message?: string) {
  let active = 0;
  return function concurrencyMiddleware(_req: Request, res: Response, next: NextFunction): void {
    if (active >= maxConcurrent) {
      res.setHeader('Retry-After', '5');
      res.status(503).json({
        error: message ?? 'Server is currently handling high traffic. Please retry in a moment.',
      });
      return;
    }

    active += 1;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        active = Math.max(0, active - 1);
      }
    };

    res.on('finish', release);
    res.on('close', release);
    next();
  };
}

/**
 * Limits concurrent CPU-heavy operations (e.g. scrypt hashing) so a burst of
 * login requests cannot starve the Node.js event loop or worker pool.
 */
export function createAsyncSemaphore(maxConcurrent: number) {
  let active = 0;
  return {
    tryAcquire(): boolean {
      if (active >= maxConcurrent) return false;
      active += 1;
      return true;
    },
    release(): void {
      active = Math.max(0, active - 1);
    },
  };
}

/**
 * Adds baseline HTTP hardening headers without setting X-Frame-Options so the
 * preview iframe continues to load normally.
 */
export function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('X-DNS-Prefetch-Control', 'off');

  const protoHeader = req.headers['x-forwarded-proto'];
  const isHttps =
    req.secure ||
    (typeof protoHeader === 'string' && protoHeader.split(',')[0]?.trim() === 'https');
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
}
