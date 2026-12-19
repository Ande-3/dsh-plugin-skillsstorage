/**
 * Small same-origin JSON API for the browser half. The Web carrier already
 * authenticates the browser session and applies its Host/Origin fence before
 * these routes run — the same pattern the working IM console uses. There is no
 * fictional `connection.requestRejection` check here: DSH 0.3.0-rc.4 does not
 * expose that method, and treating its absence as a denial rejects every call.
 */
import { SkillsHubError, errorMessage } from './errors.js';

export const API_PREFIX = '/skills-hub/api';
const MAX_BODY_BYTES = 64 * 1024;
const MAX_ADD_BODY_BYTES = 12 * 1024 * 1024;

function sendJson(res, status, payload) {
  if (res.writableEnded === true) return;
  const text = JSON.stringify(payload);
  try {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': String(Buffer.byteLength(text)),
      'cache-control': 'no-store',
    });
    res.end(text);
  } catch {
    try { res.destroy(); } catch { /* already closed */ }
  }
}

async function readJson(req, maxBytes = MAX_BODY_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new SkillsHubError('payload_too_large', '请求内容过大', 413);
    chunks.push(chunk);
  }
  if (size === 0) return {};
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new SkillsHubError('invalid_json', '请求内容不是有效的 JSON');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SkillsHubError('invalid_body', '请求内容必须是一个 JSON 对象');
  }
  return parsed;
}

function requireName(body) {
  if (typeof body.name !== 'string' || body.name.trim() === '') throw new SkillsHubError('missing_name', '需要提供技能名称');
  return body.name.trim();
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new SkillsHubError('timeout', '技能读取超时，请稍后重试', 504)), ms);
      timer.unref?.();
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * @param {ReturnType<import('./hub.js').createSkillsHub>} hub
 * @param {{ timeoutMs?: number, logger?: { warn?: Function } }} [options]
 */
export function createHttpHandler(hub, options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 20000;
  const logger = options.logger;
  return async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://skills-hub.internal');
    } catch {
      sendJson(res, 400, { ok: false, error: { code: 'invalid_url', message: 'malformed request URL' } });
      return;
    }
    const prefixIndex = url.pathname.indexOf(API_PREFIX);
    const route = prefixIndex < 0
      ? url.pathname
      : url.pathname.slice(prefixIndex + API_PREFIX.length).replace(/\/+$/, '') || '/';
    const method = req.method ?? 'GET';
    try {
      if (method === 'GET' && (route === '/state' || route === '/')) {
        const state = await withTimeout(hub.getState(), timeoutMs);
        sendJson(res, 200, { ok: true, state });
        return;
      }
      if (method === 'GET' && route === '/detail') {
        const name = url.searchParams.get('name') ?? '';
        if (name === '') throw new SkillsHubError('missing_name', '需要提供技能名称');
        const skill = await withTimeout(hub.getDetail(name), timeoutMs);
        sendJson(res, 200, { ok: true, skill });
        return;
      }
      if (method === 'POST' && route === '/refresh') {
        const state = await withTimeout(hub.getState(), timeoutMs);
        sendJson(res, 200, { ok: true, state });
        return;
      }
      if (method === 'POST' && route === '/organize') {
        const body = await readJson(req);
        const name = requireName(body);
        const patch = {};
        for (const key of ['favorite', 'category', 'tags', 'note']) {
          if (Object.prototype.hasOwnProperty.call(body, key)) patch[key] = body[key];
        }
        const state = await withTimeout(hub.organize(name, patch), timeoutMs);
        sendJson(res, 200, { ok: true, state });
        return;
      }
      if (method === 'POST' && route === '/toggle') {
        const body = await readJson(req);
        const name = requireName(body);
        if (typeof body.enabled !== 'boolean') throw new SkillsHubError('invalid_enabled', 'enabled 必须是 true 或 false');
        const result = await withTimeout(hub.setEnabled(name, body.enabled), timeoutMs);
        sendJson(res, 200, { ok: true, state: result.state, warnings: result.warnings });
        return;
      }
      if (method === 'POST' && route === '/add') {
        const body = await readJson(req, MAX_ADD_BODY_BYTES);
        const result = await withTimeout(hub.addSkill(body), timeoutMs);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }
      if (method === 'POST' && route === '/uninstall') {
        const body = await readJson(req);
        const result = await withTimeout(hub.uninstallSkill(requireName(body)), timeoutMs);
        sendJson(res, 200, { ok: true, state: result.state, trashEntry: result.trashEntry, warnings: result.warnings });
        return;
      }
      if (method === 'POST' && (route === '/restore' || route === '/purge')) {
        const body = await readJson(req);
        const id = typeof body.id === 'string' ? body.id.trim() : '';
        if (id === '') throw new SkillsHubError('missing_trash_id', '需要提供回收站条目 ID');
        const result = route === '/restore'
          ? await withTimeout(hub.restoreTrash(id), timeoutMs)
          : await withTimeout(hub.purgeTrash(id), timeoutMs);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }
      sendJson(res, 404, { ok: false, error: { code: 'unknown_route', message: `未找到接口：${method} ${route}` } });
    } catch (error) {
      if (error instanceof SkillsHubError) {
        sendJson(res, error.status, { ok: false, error: { code: error.code, message: error.message } });
        return;
      }
      try { logger?.warn?.(`skills-hub: request failed: ${String(error?.stack ?? error)}`); } catch { /* logging must not fail the response */ }
      sendJson(res, 500, { ok: false, error: { code: 'internal_error', message: `收纳区处理失败：${errorMessage(error)}` } });
    }
  };
}
