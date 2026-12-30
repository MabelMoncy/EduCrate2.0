/**
 * CSRF double-submit cookie protection.
 *
 * On login, the server sets two cookies:
 *   - educrate_token: httpOnly, Secure, SameSite=Strict — inaccessible to JavaScript
 *   - csrf_token:     NOT httpOnly — readable by JavaScript via document.cookie
 *
 * For every state-changing request (POST/PATCH/PUT/DELETE, except the login route itself),
 * the client must echo the csrf_token value as an X-CSRF-Token request header.
 * The server compares the header value against the cookie value.
 *
 * This prevents cross-site request forgery because:
 * 1. SameSite=Strict on the session cookie blocks cross-origin cookie submission
 * 2. A cross-origin attacker cannot read the csrf_token cookie value to forge the header
 */
export const csrfMiddleware = (req, res, next) => {
    const STATE_CHANGING_METHODS = ['POST', 'PATCH', 'PUT', 'DELETE'];
    // Login, logout, cron cleanup (HMAC-authenticated), and public feedback submission are exempt
    const CSRF_EXEMPT_PATHS = [
        '/api/auth/login',
        '/api/auth/google-admin',
        '/api/auth/logout',
        '/api/feedback',
        '/api/cron/cleanup',
    ];
    const authHeader = req.headers.authorization || '';

    if (!STATE_CHANGING_METHODS.includes(req.method)) {
        return next();
    }

    // Exact path match for exempt routes
    if (CSRF_EXEMPT_PATHS.includes(req.path)) {
        return next();
    }

    // Firebase users authenticate with an explicit bearer token header, not
    // ambient browser cookies. Only skip CSRF when no ambient admin session cookie
    // is present on the request.
    if (/^Bearer\s+.+/i.test(authHeader) && !req.cookies?.educrate_token) {
        return next();
    }

    const cookieToken = req.cookies?.csrf_token;
    const headerToken = req.headers['x-csrf-token'];

    if (!cookieToken || !headerToken || cookieToken !== headerToken) {
        res.status(403);
        return next(new Error('CSRF token mismatch'));
    }

    next();
};
