import NodeCache from 'node-cache';

// Cache items for 5 minutes by default
const cache = new NodeCache({ stdTTL: 300, checkperiod: 320 });

/**
 * Middleware to cache API responses
 * @param {number} duration - TTL in seconds
 */
export const cacheMiddleware = (duration = 300) => {
  return (req, res, next) => {
    // Only cache GET requests
    if (req.method !== 'GET') {
      return next();
    }

    // Use URL + query params as the cache key
    const key = '__express__' + (req.originalUrl || req.url);
    const cachedBody = cache.get(key);

    if (cachedBody) {
      if (typeof res.setHeader === 'function') {
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
      }
      return res.json(cachedBody);
    }

    // Override res.json to store only successful 2xx responses in cache before sending
    const originalJson = res.json;
    res.json = (body) => {
      const status = res.statusCode ?? 200;
      if (status >= 200 && status < 300) {
        cache.set(key, body, duration);
        if (typeof res.setHeader === 'function') {
          res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
        }
      }
      return originalJson.call(res, body);
    };

    next();
  };
};

/**
 * Utility to clear cache for specific routes or entirely
 * @param {string|null} routePattern - substring to match routes to clear, or null to clear all
 */
export const clearCache = (routePattern = null) => {
  if (!routePattern) {
    cache.flushAll();
    return;
  }
  
  const keys = cache.keys();
  const keysToDelete = keys.filter(k => k.includes(routePattern));
  if (keysToDelete.length > 0) {
    cache.del(keysToDelete);
  }
};
