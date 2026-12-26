'use strict';

const path = require('node:path');
const { AppError, BadRequestError, NotFoundError } = require('../utils/errors');

const MAX_BODY_BYTES = 1024 * 1024;

function normalizeRequestPath(rawPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname || '/');
  } catch {
    throw new BadRequestError('Malformed URL encoding', 'INVALID_URL');
  }
  const normalized = path.posix.normalize(decoded.replace(/\/+/g, '/'));
  return normalized.length > 1 && normalized.endsWith('/') ? normalized.slice(0, -1) : normalized || '/';
}

function compileRoutePattern(pattern) {
  const paramNames = [];
  const escaped = pattern
    .replace(/\/+/g, '/')
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_, name) => {
      paramNames.push(name);
      return '([^/]+)';
    })
    .replace(/\*/g, '(.*)');
  return { regex: new RegExp(`^${escaped}$`, 'i'), paramNames };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'DELETE') {
      return resolve({});
    }
    const contentType = req.headers['content-type'] || '';
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.destroy();
        reject(new BadRequestError('Request body too large (max 1 MB)', 'PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      if (!contentType.includes('application/json') && !raw.startsWith('{') && !raw.startsWith('[')) {
        return resolve({});
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object') {
          return reject(new BadRequestError('JSON body must be an object or array', 'INVALID_JSON'));
        }
        return resolve(parsed);
      } catch {
        return reject(new BadRequestError('Invalid JSON payload', 'INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

class Router {
  constructor() {
    this.globalMiddleware = [];
    this.routes = [];
  }
  use(mw) {
    this.globalMiddleware.push(mw);
  }
  add(method, pattern, ...handlers) {
    const { regex, paramNames } = compileRoutePattern(normalizeRequestPath(pattern));
    this.routes.push({ method: method.toUpperCase(), regex, paramNames, handlers });
  }
  get(p, ...h) { this.add('GET', p, ...h); }
  post(p, ...h) { this.add('POST', p, ...h); }
  patch(p, ...h) { this.add('PATCH', p, ...h); }
  all(p, ...h) { this.add('ALL', p, ...h); }

  _enhanceResponse(res) {
    res.json = (statusCode, data) => {
      if (res.writableEnded) return;
      const payload = JSON.stringify(data);
      res.statusCode = statusCode;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Length', Buffer.byteLength(payload));
      res.end(payload);
    };
  }

  _match(method, pathname) {
    for (const route of this.routes) {
      if (route.method !== 'ALL' && route.method !== method) continue;
      const m = pathname.match(route.regex);
      if (!m) continue;
      const params = {};
      route.paramNames.forEach((name, idx) => { params[name] = m[idx + 1]; });
      return { route, params };
    }
    return null;
  }

  async _runStack(handlers, req, res) {
    for (const handler of handlers) {
      if (res.writableEnded) return;
      await new Promise((resolve, reject) => {
        let settled = false;
        const done = (err) => {
          if (settled) return;
          settled = true;
          if (err) reject(err);
          else resolve();
        };
        try {
          const maybePromise = handler(req, res, done);
          if (handler.length < 3) {
            Promise.resolve(maybePromise).then(() => done(), done);
          } else if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(() => { if (res.writableEnded) done(); }, done);
          }
        } catch (err) {
          done(err);
        }
      });
    }
  }

  async handle(req, res) {
    this._enhanceResponse(res);
    try {
      const safeRawUrl = String(req.url || '/').replace(/^\/+/, '/');
      const url = new URL(safeRawUrl, `http://${req.headers.host || 'localhost'}`);
      req.path = normalizeRequestPath(url.pathname);
      req.query = Object.fromEntries(url.searchParams.entries());
      req.params = {};
      req.body = await readJsonBody(req);

      await this._runStack(this.globalMiddleware, req, res);
      if (res.writableEnded) return;

      const matched = this._match(req.method.toUpperCase(), req.path);
      if (!matched) {
        throw new NotFoundError(`Route not found: ${req.method} ${req.path}`, 'ROUTE_NOT_FOUND');
      }
      req.params = matched.params;
      await this._runStack(matched.route.handlers, req, res);
    } catch (err) {
      if (err instanceof AppError) {
        const body = { error: { code: err.code, message: err.message } };
        if (err.details) body.error.details = err.details;
        res.json(err.statusCode, body);
        return;
      }
      res.json(500, { error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' } });
    }
  }
}

module.exports = { Router, normalizeRequestPath };
