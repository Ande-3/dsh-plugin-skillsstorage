/**
 * dsh-skills-hub — Host half.
 *
 * Registers:
 *   - `/skills-hub/api/*` JSON routes for the browser page;
 *   - the `skills_hub` agent tool over the same Host methods;
 *   - no model prompt injection. The tool appears in the ordinary tool list and
 *     the page lives behind the sidebar's Skills entry.
 */
import { createSkillsHub } from './lib/hub.js';
import { API_PREFIX, createHttpHandler } from './lib/http.js';
import { createSkillsHubTool } from './lib/tool.js';

export const name = 'skills-hub';
export const inject = ['skills', 'webServer', 'tools'];

function normalizeSettings(config) {
  const source = config !== null && typeof config === 'object' && !Array.isArray(config) ? config : {};
  return {
    ...(typeof source.dataFile === 'string' && source.dataFile.trim() !== '' ? { dataFile: source.dataFile.trim() } : {}),
    ...(Number.isFinite(source.refreshTimeoutMs) ? { refreshTimeoutMs: source.refreshTimeoutMs } : {}),
    ...(Number.isFinite(source.httpTimeoutMs) ? { httpTimeoutMs: source.httpTimeoutMs } : {}),
  };
}

export function apply(ctx, config = {}) {
  const settings = normalizeSettings(config);
  const hub = createSkillsHub(ctx, settings);
  const handler = createHttpHandler(hub, { logger: ctx.logger, ...(settings.httpTimeoutMs !== undefined ? { timeoutMs: settings.httpTimeoutMs } : {}) });
  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: API_PREFIX, handler }), 'skills-hub: HTTP routes');
  ctx.effect(() => ctx.tools.register(createSkillsHubTool(hub)), 'skills-hub: agent tool');
}
