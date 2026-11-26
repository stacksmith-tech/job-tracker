export type RateLimitOptions = {
  limit: number;
  windowMs: number;
  now?: number;
};

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

const MAX_BUCKETS = 10_000;

const globalForRateLimit = globalThis as unknown as {
  jtRateLimitBuckets?: Map<string, number[]>;
};

function getBuckets(): Map<string, number[]> {
  if (!globalForRateLimit.jtRateLimitBuckets) {
    globalForRateLimit.jtRateLimitBuckets = new Map();
  }
  return globalForRateLimit.jtRateLimitBuckets;
}

export function checkRateLimit(
  key: string,
  options: RateLimitOptions
): RateLimitResult {
  const buckets = getBuckets();
  const now = options.now ?? Date.now();
  const windowStart = now - options.windowMs;
  const limit = Math.max(1, options.limit);

  const existing = buckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= limit) {
    buckets.set(key, active);
    const oldest = active[0] ?? now;
    const retryAfterMs = Math.max(1000, oldest + options.windowMs - now);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  active.push(now);
  // Refresh insertion order for simple LRU eviction if the map grows large.
  buckets.delete(key);
  buckets.set(key, active);

  if (buckets.size > MAX_BUCKETS) {
    for (const [bucketKey, timestamps] of buckets) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1]! <= windowStart) {
        buckets.delete(bucketKey);
      } else if (buckets.size > MAX_BUCKETS) {
        buckets.delete(bucketKey);
      } else {
        break;
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - active.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimits() {
  getBuckets().clear();
}

export function getClientIpFromHeaders(
  headerStore: { get(name: string): string | null } | null | undefined
): string {
  if (!headerStore) return "unknown";
  const forwarded = headerStore.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) {
      return first;
    }
  }
  const realIp = headerStore.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) {
    return realIp;
  }
  return "unknown";
}
