/**
 * One Host-side operation surface for the Skills organizer.
 *
 * The HTTP routes and the agent tool both call these methods, so the page and
 * the model always read and mutate the same state:
 *
 *   - scanCatalog(): global layer + every declared preset's standing scope.
 *     Preset-scoped skills (dsh-doc and plugin-provided skills) are otherwise
 *     invisible to a naive global `ctx.skills.list()`.
 *   - organize(): validate and persist favorite/category/tags/note metadata.
 *   - setEnabled(): rewrite only the native invocation keys of editable local
 *     skills, remember their exact original lines, and restore them later.
 *   - getDetail(): load one full instruction body on demand.
 *   - addSkill(): create a guided user skill or import SKILL.md / a folder.
 *   - uninstallSkill()/restoreTrash()/purgeTrash(): recoverable removal.
 */
import { accessSync, constants, existsSync, realpathSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { createHubStore, defaultStatePath, validateOrganizationPatch } from './album.js';
import {
  isValidSkillName,
  normalizeImportFiles,
  parseImportedSkill,
  renderNewSkill,
  validateCreateSkill,
} from './authoring.js';
import { SkillsHubError, errorMessage } from './errors.js';
import { disableInvocationInText, restoreInvocationInText } from './frontmatter.js';
import {
  createTrashDirectory,
  listTrashEntries,
  movePath,
  readTrashManifest,
  removeTrashDirectory,
  toPublicTrashEntry,
  trashRootFor,
  writeTrashManifest,
} from './trash.js';

export const EDITABLE_SOURCES = new Set(['user-dsh', 'user-agents', 'custom']);
export const PROJECT_SOURCES = new Set(['project-dsh', 'project-agents']);
export const MAX_PREVIEW_CHARS = 120000;

function delay(ms) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, ms));
}

function uniquePush(list, value) {
  if (!list.includes(value)) list.push(value);
}

function pathKey(path) {
  const resolved = resolve(path);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function canonicalPath(path) {
  try { return realpathSync.native(path); } catch { return resolve(path); }
}

function isWithin(root, path) {
  const rel = relative(root, path);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

/** A user-owned markdown file we are allowed to rewrite. */
export function isEditablePath(path) {
  if (typeof path !== 'string' || path.trim() === '') return false;
  if (/\.asar(?:[\\/]|$)/i.test(path)) return false;
  try {
    if (!isAbsolute(path)) return false;
    if (!existsSync(path)) return false;
    const info = statSync(path);
    if (!info.isFile() || info.size > 512 * 1024) return false;
    accessSync(path, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function isExecutableVariant(summary) {
  return EDITABLE_SOURCES.has(summary.source) && isEditablePath(summary.path);
}

function isActiveSummary(summary) {
  const invocation = summary?.invocation ?? {};
  return invocation.modelInvocable !== false || invocation.userInvocable !== false;
}

function originOf(source, hasEditableFile) {
  if (PROJECT_SOURCES.has(source)) return 'project';
  if (source === 'user-dsh' || source === 'user-agents') return 'local';
  if (source === 'custom') return hasEditableFile ? 'local' : 'builtin';
  if (source === 'bundled' || source === 'runtime') return 'builtin';
  return hasEditableFile ? 'local' : 'other';
}

/**
 * Aggregate observations from several scopes into one card per skill name.
 * Same-named winners in different scopes deliberately collapse into one entry:
 * DSH names are the user-facing key and organization metadata is name-based.
 */
export function aggregateState(input) {
  const {
    observations = [],
    presets = [],
    cwd = null,
    statePath = null,
    album = {},
    errors = [],
    generatedAt = Date.now(),
  } = input;
  const models = new Map();
  let complete = errors.length === 0;

  for (const observation of observations) {
    if (observation.complete === false) complete = false;
    const scope = observation.id ?? 'global';
    for (const summary of Array.isArray(observation.skills) ? observation.skills : []) {
      if (summary === null || typeof summary !== 'object' || typeof summary.name !== 'string') continue;
      let model = models.get(summary.name);
      if (model === undefined) {
        model = {
          name: summary.name,
          description: typeof summary.description === 'string' ? summary.description : '',
          whenToUse: typeof summary.whenToUse === 'string' ? summary.whenToUse : '',
          primary: {
            source: String(summary.source ?? 'unknown'),
            provider: String(summary.provider ?? 'unknown'),
            path: typeof summary.path === 'string' && summary.path !== '' ? summary.path : null,
          },
          scopes: [],
          variants: new Map(),
        };
        models.set(summary.name, model);
      }
      uniquePush(model.scopes, scope);
      const source = String(summary.source ?? 'unknown');
      const provider = String(summary.provider ?? 'unknown');
      const path = typeof summary.path === 'string' && summary.path !== '' ? summary.path : null;
      const variantKey = `${source}\u0000${provider}\u0000${path ?? ''}`;
      let variant = model.variants.get(variantKey);
      if (variant === undefined) {
        variant = {
          source, provider, path,
          scopes: [],
          modelInvocable: false,
          userInvocable: false,
          editable: false,
        };
        model.variants.set(variantKey, variant);
      }
      uniquePush(variant.scopes, scope);
      const invocation = summary.invocation ?? {};
      if (invocation.modelInvocable !== false) variant.modelInvocable = true;
      if (invocation.userInvocable !== false) variant.userInvocable = true;
      variant.editable = isExecutableVariant({ source, path });
    }
  }

  const skills = [];
  for (const model of models.values()) {
    const variants = [...model.variants.values()];
    const meta = album[model.name] ?? {};
    const editablePaths = [];
    for (const variant of variants) {
      if (variant.editable && variant.path !== null) uniquePush(editablePaths, variant.path);
    }
    const modelInvocable = variants.some(variant => variant.modelInvocable);
    const userInvocable = variants.some(variant => variant.userInvocable);
    const disabledByHub = meta.disabled !== undefined && Array.isArray(meta.disabled.paths) && meta.disabled.paths.length > 0;
    const hasActiveReadonlyVariant = variants.some(variant => !variant.editable && (variant.modelInvocable || variant.userInvocable));
    const hasReadonlyVariant = variants.some(variant => !variant.editable);
    let toggleBlockedReason = null;
    if (!disabledByHub) {
      if (PROJECT_SOURCES.has(model.primary.source)) toggleBlockedReason = 'project_read_only';
      else if (editablePaths.length > 0 && hasActiveReadonlyVariant) toggleBlockedReason = 'partially_read_only';
      else if (editablePaths.length === 0) toggleBlockedReason = 'read_only';
      else if (!modelInvocable && !userInvocable) toggleBlockedReason = 'author_disabled';
    }
    const canToggle = disabledByHub || toggleBlockedReason === null;
    let status;
    if (disabledByHub) status = 'disabled';
    else if (modelInvocable && userInvocable) status = 'enabled';
    else if (modelInvocable) status = 'model-only';
    else if (userInvocable) status = 'manual-only';
    else status = 'unavailable';
    const hasEditableFile = editablePaths.length > 0;
    skills.push({
      name: model.name,
      description: model.description,
      whenToUse: model.whenToUse,
      source: model.primary.source,
      provider: model.primary.provider,
      path: model.primary.path,
      origin: originOf(model.primary.source, hasEditableFile),
      scopes: [...model.scopes].sort(),
      invocation: { modelInvocable, userInvocable },
      status,
      favorite: meta.favorite === true,
      category: typeof meta.category === 'string' ? meta.category : '',
      tags: Array.isArray(meta.tags) ? [...meta.tags] : [],
      note: typeof meta.note === 'string' ? meta.note : '',
      updatedAt: Number.isFinite(meta.updatedAt) ? meta.updatedAt : 0,
      canToggle,
      canUninstall: editablePaths.length > 0 && !hasReadonlyVariant,
      toggleBlockedReason,
      disabledByHub,
      variants: variants.map(variant => ({
        source: variant.source,
        provider: variant.provider,
        path: variant.path,
        scopes: [...variant.scopes].sort(),
        editable: variant.editable,
      })),
    });
  }
  skills.sort((left, right) => left.name.localeCompare(right.name));

  const categoryCounts = new Map();
  const tagCounts = new Map();
  let favorites = 0;
  let disabled = 0;
  let modelVisible = 0;
  let manualVisible = 0;
  let toggleable = 0;
  for (const skill of skills) {
    if (skill.favorite) favorites += 1;
    if (skill.disabledByHub) disabled += 1;
    if (skill.invocation.modelInvocable && !skill.disabledByHub) modelVisible += 1;
    if (skill.invocation.userInvocable || skill.invocation.modelInvocable) manualVisible += 1;
    if (skill.canToggle) toggleable += 1;
    if (skill.category !== '') categoryCounts.set(skill.category, (categoryCounts.get(skill.category) ?? 0) + 1);
    for (const tag of skill.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  const byCountThenName = (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]);
  return {
    generatedAt,
    cwd,
    complete,
    errors: [...errors],
    presets: presets.map(preset => ({ id: preset.id, name: preset.name ?? preset.id, description: preset.description ?? '' })),
    skills,
    categories: [...categoryCounts.entries()].sort(byCountThenName).map(([name, count]) => ({ name, count })),
    tags: [...tagCounts.entries()].sort(byCountThenName).map(([name, count]) => ({ name, count })),
    stats: {
      total: skills.length,
      modelVisible,
      available: manualVisible,
      favorites,
      disabled,
      toggleable,
      categories: categoryCounts.size,
    },
    statePath,
  };
}

/**
 * @param {object} ctx - Host plugin context.
 * @param {{ dataFile?: string, refreshTimeoutMs?: number, maxPreviewChars?: number }} [options]
 */
export function createSkillsHub(ctx, options = {}) {
  const store = createHubStore({
    path: typeof options.dataFile === 'string' && options.dataFile.trim() !== '' ? options.dataFile : defaultStatePath(),
  });
  const refreshTimeoutMs = Number.isFinite(options.refreshTimeoutMs) && options.refreshTimeoutMs > 0 ? options.refreshTimeoutMs : 3500;
  const maxPreviewChars = Number.isFinite(options.maxPreviewChars) && options.maxPreviewChars > 0 ? options.maxPreviewChars : MAX_PREVIEW_CHARS;
  let tail = Promise.resolve();
  // The filesystem provider can label ~/.dsh/skills as `project-dsh` when a
  // Host's fallback cwd happens to be the user's home. These canonical roots
  // identify user-owned folders regardless of that label so their native
  // switches remain editable and the source shown is truthful.
  const dshHome = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== '' ? process.env.DSH_HOME.trim() : join(homedir(), '.dsh');
  const agentsHome = typeof process.env.DSH_AGENTS_HOME === 'string' && process.env.DSH_AGENTS_HOME.trim() !== '' ? process.env.DSH_AGENTS_HOME.trim() : join(homedir(), '.agents');
  const userRoots = [
    { source: 'user-dsh', root: canonicalPath(join(dshHome, 'skills')) },
    { source: 'user-agents', root: canonicalPath(join(agentsHome, 'skills')) },
  ];
  const userSkillRoot = join(dshHome, 'skills');
  const agentsSkillRoot = join(agentsHome, 'skills');
  const trashRoot = trashRootFor(store.path);

  function exclusive(task) {
    const previous = tail;
    let release;
    tail = new Promise(resolveTail => { release = resolveTail; });
    return previous.then(async () => {
      try { return await task(); } finally { release(); }
    });
  }

  function resolveCwds() {
    const registry = ctx.get('workspaceRegistry');
    let workspaces = [];
    if (registry !== undefined && typeof registry.list === 'function') {
      try {
        const listed = registry.list();
        workspaces = (Array.isArray(listed) ? listed : [])
          .filter(workspace => workspace !== null && typeof workspace === 'object' && typeof workspace.path === 'string' && workspace.path !== '')
          .map(workspace => ({
            path: workspace.path,
            stamp: Date.parse(workspace.updatedAt ?? workspace.createdAt ?? '') || 0,
          }))
          .sort((left, right) => right.stamp - left.stamp);
      } catch { /* fall through to the Host's default directory */ }
    }
    const seen = new Set();
    const cwds = [];
    const add = path => {
      if (typeof path !== 'string' || path === '') return;
      const key = pathKey(path);
      if (seen.has(key) || cwds.length >= 8) return;
      seen.add(key);
      cwds.push(path);
    };
    for (const workspace of workspaces) add(workspace.path);
    const workingDirectory = ctx.get('workingDirectory');
    if (cwds.length === 0 && workingDirectory !== undefined && typeof workingDirectory.defaultDirectory === 'string') add(workingDirectory.defaultDirectory);
    if (cwds.length === 0) add(process.cwd());
    return cwds;
  }

  async function releaseLease(lease) {
    if (lease === undefined || lease === null) return;
    try {
      if (typeof lease[Symbol.asyncDispose] === 'function') await lease[Symbol.asyncDispose]();
      else if (typeof lease.dispose === 'function') await lease.dispose();
    } catch { /* best effort; lease cleanup must not lose the catalog */ }
  }

  async function scanCatalog() {
    const cwds = resolveCwds();
    const cwd = cwds[0];
    const observations = [];
    const errors = [];
    let presets = [];
    const normalizeSummary = summary => {
      if (summary === null || typeof summary !== 'object' || typeof summary.path !== 'string') return summary;
      if (summary.source !== 'project-dsh' && summary.source !== 'project-agents') return summary;
      const canonical = canonicalPath(summary.path);
      for (const entry of userRoots) {
        if (isWithin(entry.root, canonical)) return { ...summary, source: entry.source };
      }
      return summary;
    };
    const observeScope = async (scope, id, label) => {
      for (const targetCwd of cwds) {
        try {
          const snapshot = await ctx.skills.snapshot({ ...(scope === undefined ? {} : { scope }), cwd: targetCwd });
          observations.push({
            id, cwd: targetCwd,
            skills: (snapshot.skills ?? []).map(normalizeSummary),
            complete: snapshot.complete !== false,
          });
        } catch (error) {
          errors.push(`${label}${cwds.length > 1 ? ` @ ${targetCwd}` : ''}技能读取失败：${errorMessage(error)}`);
        }
      }
    };
    await observeScope(undefined, null, '全局');
    const presetService = ctx.get('agentPresets');
    if (presetService !== undefined) {
      try {
        const listed = await presetService.list();
        presets = Array.isArray(listed) ? listed : [];
      } catch (error) {
        errors.push(`技能模式列表读取失败：${errorMessage(error)}`);
      }
      for (const preset of presets) {
        let lease;
        try {
          lease = await presetService.acquireScope(preset.id);
          if (lease === undefined || lease.key === undefined) throw new Error('预设未提供可读取作用域');
          await observeScope(lease.key, preset.id, `模式「${preset.name ?? preset.id}」`);
        } catch (error) {
          errors.push(`模式「${preset.name ?? preset.id}」的技能读取失败：${errorMessage(error)}`);
        } finally {
          await releaseLease(lease);
        }
      }
    }
    return { cwd, cwds, observations, presets, errors };
  }

  function buildState(scan) {
    const state = aggregateState({
      ...scan,
      statePath: store.path,
      album: store.allSkills(),
      generatedAt: Date.now(),
    });
    const trash = listTrashEntries(trashRoot);
    state.trash = trash;
    state.stats.trash = trash.length;
    return state;
  }

  /** Every winning summary for one name across the observed scopes. */
  function collectNamed(scan, name) {
    const found = [];
    for (const observation of scan.observations) {
      for (const summary of observation.skills) {
        if (summary.name === name) found.push({ observationId: observation.id, summary });
      }
    }
    return found;
  }

  function hasActive(scan, name) {
    return collectNamed(scan, name).some(entry => isActiveSummary(entry.summary));
  }

  function hasAvailable(scan, name) {
    return collectNamed(scan, name).some(entry => isActiveSummary(entry.summary));
  }

  function blockedReason(scan, name) {
    const entries = collectNamed(scan, name);
    if (entries.length === 0) return 'not_found';
    const active = entries.filter(entry => isActiveSummary(entry.summary));
    if (active.length === 0) return 'author_disabled';
    if (active.every(entry => PROJECT_SOURCES.has(entry.summary.source))) return 'project_read_only';
    if (!active.some(entry => isExecutableVariant(entry.summary))) return 'read_only';
    if (active.some(entry => !isExecutableVariant(entry.summary))) return 'partially_read_only';
    return null;
  }

  async function getState() {
    const scan = await scanCatalog();
    return buildState(scan);
  }

  async function organize(name, patch) {
    if (typeof name !== 'string' || name.trim() === '') throw new SkillsHubError('missing_name', '需要提供技能名称');
    const clean = validateOrganizationPatch(patch);
    if (Object.keys(clean).length === 0) throw new SkillsHubError('invalid_patch', '没有可保存的整理字段');
    return exclusive(async () => {
      const scan = await scanCatalog();
      if (collectNamed(scan, name).length === 0) throw new SkillsHubError('not_found', `未找到技能「${name}」`, 404);
      store.updateOrganization(name, clean);
      return buildState(scan);
    });
  }

  async function disableSkill(name, initialScan) {
    const existing = store.getSkill(name);
    if (existing?.disabled !== undefined) return { state: buildState(initialScan), warnings: [] };
    const entries = collectNamed(initialScan, name);
    if (entries.length === 0) throw new SkillsHubError('not_found', `未找到技能「${name}」`, 404);
    const reason = blockedReason(initialScan, name);
    if (reason === 'project_read_only') throw new SkillsHubError('not_toggleable', '项目技能随仓库管理，不能在收纳区停用。', 409);
    if (reason === 'partially_read_only') throw new SkillsHubError('not_toggleable', '同名技能仍由只读来源提供，无法完全停用；未修改任何文件。', 409);
    if (reason === 'read_only') throw new SkillsHubError('not_toggleable', '这是内置或插件提供的只读技能，不能在收纳区停用；仍可收藏、分组和备注。', 409);
    if (reason === 'author_disabled') throw new SkillsHubError('not_toggleable', '该技能已由作者关闭调用开关，无需重复停用。', 409);

    const backups = new Map();
    const managed = new Map();
    const originalPaths = new Map();
    let currentScan = initialScan;
    let committed = false;
    try {
      for (let round = 0; round < 12; round += 1) {
        const active = collectNamed(currentScan, name).filter(entry => isActiveSummary(entry.summary));
        if (active.length === 0) break;
        const toWrite = [];
        for (const entry of active) {
          const file = entry.summary.path;
          if (typeof file !== 'string' || file === '') continue;
          const key = pathKey(file);
          if (managed.has(key) || originalPaths.has(key)) continue;
          if (!isExecutableVariant(entry.summary)) continue;
          originalPaths.set(key, file);
          toWrite.push({ key, file });
        }
        if (toWrite.length === 0) {
          if (active.every(entry => typeof entry.summary.path === 'string' && managed.has(pathKey(entry.summary.path)))) {
            throw new SkillsHubError('refresh_timeout', '调用开关已写入，但技能注册表尚未刷新；已恢复原文件，请稍后重试。', 504);
          }
          throw new SkillsHubError('partially_read_only', '同名技能仍由只读来源提供，无法完全停用；已恢复原文件。', 409);
        }
        for (const item of toWrite) {
          let before;
          try {
            before = await readFile(item.file, 'utf8');
          } catch (error) {
            throw new SkillsHubError('not_editable', `无法读取技能文件：${errorMessage(error)}`, 409);
          }
          const patched = disableInvocationInText(before);
          backups.set(item.key, { file: item.file, text: before });
          await writeFile(item.file, patched.text, 'utf8');
          managed.set(item.key, { path: item.file, original: patched.originals });
        }

        // Chokidar invalidates the provider asynchronously; wait until every
        // observed scope reports the skill off (or a newly exposed duplicate).
        const deadline = Date.now() + refreshTimeoutMs;
        let refreshed;
        while (true) {
          await delay(100);
          refreshed = await scanCatalog();
          if (refreshed.errors.length === 0 && !hasActive(refreshed, name)) break;
          if (Date.now() >= deadline) break;
          await delay(120);
        }
        currentScan = refreshed;
        if (hasActive(currentScan, name) || currentScan.errors.length > 0) {
          const activeAfter = collectNamed(currentScan, name).filter(entry => isActiveSummary(entry.summary));
          const hasUnmanaged = activeAfter.some(entry => {
            const file = entry.summary.path;
            return isExecutableVariant(entry.summary) && (typeof file !== 'string' || !managed.has(pathKey(file)));
          });
          if (!hasUnmanaged) {
            throw new SkillsHubError('refresh_timeout', '技能注册表尚未刷新，未完成停用；已恢复原文件，请稍后重试。', 504);
          }
          if (currentScan.errors.length > 0) {
            throw new SkillsHubError('refresh_incomplete', '部分技能来源暂不可读，无法确认已完全停用；已恢复原文件。', 503);
          }
        }
      }
      if (hasActive(currentScan, name)) {
        throw new SkillsHubError('partially_read_only', '仍有同名技能处于可用状态，无法完全停用；已恢复原文件。', 409);
      }
      store.setDisabled(name, { disabledAt: Date.now(), paths: [...managed.values()] });
      committed = true;
      return { state: buildState(currentScan), warnings: [] };
    } catch (error) {
      if (!committed) {
        for (const { file, text } of backups.values()) {
          try { await writeFile(file, text, 'utf8'); } catch { /* best effort rollback */ }
        }
      }
      throw error;
    }
  }

  async function enableSkill(name, initialScan) {
    const meta = store.getSkill(name);
    if (meta?.disabled === undefined) {
      if (collectNamed(initialScan, name).length === 0) throw new SkillsHubError('not_found', `未找到技能「${name}」`, 404);
      return { state: buildState(initialScan), warnings: [] };
    }
    const backups = new Map();
    const warnings = [];
    let changed = false;
    let committed = false;
    try {
      for (const item of meta.disabled.paths) {
        let current;
        try {
          current = await readFile(item.path, 'utf8');
        } catch {
          warnings.push(`未找到原文件，已清除收纳记录：${item.path}`);
          continue;
        }
        const restored = restoreInvocationInText(current, item.original);
        if (restored.skipped) {
          warnings.push(restored.reason === 'changed_since_disable'
            ? `文件在停用后被手动修改，已尊重新设置：${item.path}`
            : `文件头格式已变化，未能自动恢复开关：${item.path}`);
          continue;
        }
        if (restored.text !== current) {
          backups.set(pathKey(item.path), { file: item.path, text: current });
          await writeFile(item.path, restored.text, 'utf8');
          changed = true;
        }
      }
      store.clearDisabled(name);
      committed = true;
      let scan;
      if (changed) {
        const deadline = Date.now() + refreshTimeoutMs;
        while (true) {
          await delay(100);
          scan = await scanCatalog();
          if (scan.errors.length === 0 && hasAvailable(scan, name)) break;
          if (Date.now() >= deadline) break;
          await delay(120);
        }
        if (scan.errors.length > 0 || !hasAvailable(scan, name)) {
          warnings.push('调用开关已恢复，但技能注册表尚未刷新；请稍后点击“刷新”确认。');
        }
      } else {
        scan = await scanCatalog();
      }
      return { state: buildState(scan), warnings };
    } catch (error) {
      if (!committed) {
        for (const { file, text } of backups.values()) {
          try { await writeFile(file, text, 'utf8'); } catch { /* best effort rollback */ }
        }
      }
      throw error;
    }
  }

  async function setEnabled(name, enabled) {
    if (typeof name !== 'string' || name.trim() === '') throw new SkillsHubError('missing_name', '需要提供技能名称');
    if (typeof enabled !== 'boolean') throw new SkillsHubError('invalid_enabled', 'enabled must be true or false');
    return exclusive(async () => {
      const scan = await scanCatalog();
      return enabled ? enableSkill(name, scan) : disableSkill(name, scan);
    });
  }

  async function waitForCatalog(predicate) {
    let scan = await scanCatalog();
    const deadline = Date.now() + refreshTimeoutMs;
    while (!(scan.errors.length === 0 && predicate(scan)) && Date.now() < deadline) {
      await delay(120);
      scan = await scanCatalog();
    }
    return scan;
  }

  /** Validate and install a brand-new user skill or an imported skill bundle. */
  async function addSkill(input) {
    return exclusive(async () => {
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new SkillsHubError('invalid_body', '添加技能需要提供表单内容。');
      }
      const mode = input.mode === 'import' ? 'import' : 'create';
      let name;
      let description;
      let sourceFiles;
      if (mode === 'create') {
        const normalized = validateCreateSkill(input);
        name = normalized.name;
        description = normalized.description;
        const rendered = renderNewSkill(normalized);
        const buffer = Buffer.from(rendered, 'utf8');
        sourceFiles = [{ path: 'SKILL.md', bytes: buffer.length, buffer }];
      } else if (typeof input.files !== 'undefined') {
        sourceFiles = normalizeImportFiles(input.files);
        const root = sourceFiles.find(file => file.path === 'SKILL.md');
        const parsed = parseImportedSkill(root.buffer.toString('utf8'));
        name = parsed.name;
        description = parsed.description;
      } else if (typeof input.content === 'string') {
        const parsed = parseImportedSkill(input.content);
        name = parsed.name;
        description = parsed.description;
        const buffer = Buffer.from(input.content, 'utf8');
        sourceFiles = [{ path: 'SKILL.md', bytes: buffer.length, buffer }];
      } else {
        throw new SkillsHubError('invalid_body', '导入技能需要提供粘贴的 SKILL.md 内容或文件。');
      }

      const scan = await scanCatalog();
      if (collectNamed(scan, name).length > 0 || existsSync(join(userSkillRoot, name)) || existsSync(join(userSkillRoot, `${name}.md`))
        || existsSync(join(agentsSkillRoot, name)) || existsSync(join(agentsSkillRoot, `${name}.md`))) {
        throw new SkillsHubError('name_taken', `已有名为「${name}」的技能或同名目录，请换一个名称；没有覆盖任何文件。`, 409);
      }

      const targetDir = join(userSkillRoot, name);
      let created = false;
      let committed = false;
      try {
        await mkdir(userSkillRoot, { recursive: true });
        try {
          await mkdir(targetDir);
          created = true;
        } catch (error) {
          if (error?.code === 'EEXIST') throw new SkillsHubError('name_taken', `目录 ${targetDir} 已存在，没有覆盖任何文件。`, 409);
          throw error;
        }
        for (const file of sourceFiles) {
          const absolute = resolve(targetDir, file.path);
          if (!isWithin(targetDir, absolute)) throw new SkillsHubError('invalid_files', `技能文件路径越出目标目录：${file.path}`);
          await mkdir(dirname(absolute), { recursive: true });
          await writeFile(absolute, file.buffer, { flag: 'wx' });
        }
        const after = await waitForCatalog(candidate => collectNamed(candidate, name).length > 0);
        if (after.errors.length > 0 || collectNamed(after, name).length === 0) {
          throw new SkillsHubError('invalid_skill', 'DSH 未能识别新技能。请检查 SKILL.md 的 frontmatter、name 和调用开关是否合法；安装已撤销。', 422);
        }
        committed = true;
        return {
          state: buildState(after),
          name,
          mode,
          description,
          path: join(targetDir, 'SKILL.md'),
          files: sourceFiles.map(file => ({ path: file.path, bytes: file.bytes })),
        };
      } catch (error) {
        if (!committed && created) {
          try { await rm(targetDir, { recursive: true, force: true }); } catch { /* best effort rollback */ }
        }
        if (error instanceof SkillsHubError) throw error;
        throw new SkillsHubError('add_failed', `无法保存技能：${errorMessage(error)}`, 500);
      }
    });
  }

  function protectedUninstallDirectories() {
    return new Set([dshHome, agentsHome, homedir(), process.cwd(), userSkillRoot, agentsSkillRoot, store.path].map(pathKey));
  }

  function uninstallTargetFor(filePath) {
    const absolute = resolve(filePath);
    const base = basename(absolute);
    if (base.toLowerCase() === 'skill.md') {
      const directory = dirname(absolute);
      if (protectedUninstallDirectories().has(pathKey(directory))) {
        throw new SkillsHubError('not_deletable', '无法卸载：技能文件不在独立的技能目录中，未修改任何文件。', 409);
      }
      if (!existsSync(join(directory, 'SKILL.md'))) {
        throw new SkillsHubError('not_deletable', '无法卸载：技能目录里找不到 SKILL.md，未修改任何文件。', 409);
      }
      return { kind: 'directory', path: directory, skillFile: absolute };
    }
    if (!base.toLowerCase().endsWith('.md') || !existsSync(absolute)) {
      throw new SkillsHubError('not_deletable', '无法卸载：技能文件不存在或格式不受支持，未修改任何文件。', 409);
    }
    return { kind: 'file', path: absolute, skillFile: absolute };
  }

  async function rollbackMovedItems(trashDirectory, manifest) {
    let complete = true;
    for (const item of [...manifest.items].reverse()) {
      const payload = join(trashDirectory, item.payload);
      if (!existsSync(payload)) continue;
      if (existsSync(item.originalPath)) { complete = false; continue; }
      try {
        await mkdir(dirname(item.originalPath), { recursive: true });
        await movePath(payload, item.originalPath);
      } catch { complete = false; }
    }
    return complete;
  }

  /** Uninstall an editable local skill by moving its bundle to the organizer trash. */
  async function uninstallSkill(name) {
    if (typeof name !== 'string' || name.trim() === '') throw new SkillsHubError('missing_name', '需要提供技能名称');
    return exclusive(async () => {
      const scan = await scanCatalog();
      const entries = collectNamed(scan, name);
      if (entries.length === 0) throw new SkillsHubError('not_found', `未找到技能「${name}」`, 404);
      if (entries.every(entry => PROJECT_SOURCES.has(entry.summary.source))) {
        throw new SkillsHubError('not_deletable', '项目技能随仓库管理，不能在收纳区卸载。', 409);
      }
      if (entries.some(entry => !isExecutableVariant(entry.summary)) || !entries.some(entry => isExecutableVariant(entry.summary))) {
        throw new SkillsHubError('not_deletable', '只有本地用户技能可以卸载；内置、插件提供的技能和项目技能保持只读。', 409);
      }
      const snapshot = buildState(scan);
      const record = snapshot.skills.find(skill => skill.name === name);
      const album = store.getSkill(name);
      const now = Date.now();
      let trashDirectory;
      let manifest;
      try {
        trashDirectory = await createTrashDirectory(trashRoot, name);
        manifest = {
          version: 1, id: trashDirectory.id, name,
          description: record?.description ?? '',
          source: record?.source ?? 'user-dsh',
          deletedAt: now, album: album ?? null, items: [],
        };
      } catch (error) {
        if (error instanceof SkillsHubError) throw error;
        throw new SkillsHubError('uninstall_failed', `无法创建回收站条目：${errorMessage(error)}`, 500);
      }
      const movedKeys = new Set();
      let currentScan = scan;
      let committed = false;
      try {
        for (let round = 0; round < 12; round += 1) {
          const remaining = collectNamed(currentScan, name);
          if (remaining.length === 0) break;
          if (remaining.some(entry => !isExecutableVariant(entry.summary))) {
            throw new SkillsHubError('not_deletable', '同名技能仍由只读来源提供，无法完整卸载；已恢复所有文件。', 409);
          }
          const toMove = [];
          for (const entry of remaining) {
            const file = entry.summary.path;
            if (typeof file !== 'string' || !isExecutableVariant(entry.summary)) continue;
            const target = uninstallTargetFor(file);
            const key = pathKey(target.path);
            if (movedKeys.has(key)) continue;
            movedKeys.add(key);
            toMove.push({ key, target });
          }
          for (const { target } of toMove) {
            const payload = `item-${manifest.items.length}`;
            try {
              await movePath(target.path, join(trashDirectory.directory, payload));
            } catch (error) {
              movedKeys.delete(pathKey(target.path));
              throw new SkillsHubError('uninstall_failed', `无法移动技能文件：${errorMessage(error)}`, 500);
            }
            manifest.items.push({ originalPath: target.path, kind: target.kind, payload, skillFile: target.skillFile });
            try { await writeTrashManifest(trashRoot, manifest); } catch (error) { throw error; }
          }
          // Wait until DSH's watcher drops this winner; a lower-priority local
          // duplicate can emerge and is moved in the next round.
          const deadline = Date.now() + refreshTimeoutMs;
          let refreshed;
          while (true) {
            await delay(120);
            refreshed = await scanCatalog();
            if (refreshed.errors.length === 0) {
              const left = collectNamed(refreshed, name);
              if (left.length === 0) break;
              if (left.some(entry => !isExecutableVariant(entry.summary))) break;
              const unseen = left.some(entry => {
                if (!isExecutableVariant(entry.summary)) return false;
                try { return !movedKeys.has(pathKey(uninstallTargetFor(entry.summary.path).path)); } catch { return true; }
              });
              if (unseen) break;
            }
            if (Date.now() >= deadline) break;
          }
          currentScan = refreshed;
          if (refreshed.errors.length > 0) {
            throw new SkillsHubError('refresh_incomplete', '部分技能来源暂不可读，无法确认卸载完成；已恢复所有文件。', 503);
          }
        }
        if (collectNamed(currentScan, name).length > 0) {
          const left = collectNamed(currentScan, name);
          if (left.some(entry => !isExecutableVariant(entry.summary))) {
            throw new SkillsHubError('not_deletable', '同名技能仍由只读来源提供，无法完整卸载；已恢复所有文件。', 409);
          }
          throw new SkillsHubError('refresh_timeout', '技能注册表尚未刷新，未完成卸载；已恢复所有文件，请稍后重试。', 504);
        }
        store.removeSkill(name);
        committed = true;
        return { state: buildState(currentScan), trashEntry: toPublicTrashEntry(manifest), warnings: [] };
      } catch (error) {
        if (!committed) {
          const rolledBack = await rollbackMovedItems(trashDirectory.directory, manifest);
          if (rolledBack) {
            try { await removeTrashDirectory(trashRoot, manifest.id); } catch { /* keep a recoverable manifest if cleanup failed */ }
          }
        }
        throw error;
      }
    });
  }

  /** Restore a recoverable uninstall entry to its original path and organizer record. */
  async function restoreTrash(id) {
    return exclusive(async () => {
      const manifest = readTrashManifest(trashRoot, id);
      const scan = await scanCatalog();
      if (collectNamed(scan, manifest.name).length > 0) {
        throw new SkillsHubError('name_in_use', `当前已有同名技能「${manifest.name}」，请先改名或移除现有技能后再恢复。`, 409);
      }
      for (const item of manifest.items) {
        if (existsSync(item.originalPath)) throw new SkillsHubError('name_in_use', `原位置已存在同名文件或目录：${item.originalPath}`, 409);
        if (!existsSync(join(trashRoot, id, item.payload))) throw new SkillsHubError('trash_unreadable', '回收站里的技能文件不完整，无法恢复。', 500);
      }
      const moved = [];
      const warnings = [];
      let committed = false;
      try {
        for (const item of manifest.items) {
          await mkdir(dirname(item.originalPath), { recursive: true });
          await movePath(join(trashRoot, id, item.payload), item.originalPath);
          moved.push(item);
        }
        if (manifest.album !== null && manifest.album !== undefined) store.putRecord(manifest.name, manifest.album);
        committed = true;
        try { await removeTrashDirectory(trashRoot, id); } catch { warnings.push('技能已恢复，但回收站记录未能清理，请稍后手动处理。'); }
        const after = await waitForCatalog(candidate => collectNamed(candidate, manifest.name).length > 0);
        if (after.errors.length > 0 || collectNamed(after, manifest.name).length === 0) {
          warnings.push('技能文件已恢复，但技能注册表尚未刷新；请稍后点击“刷新”确认。');
        }
        return { state: buildState(after), restored: toPublicTrashEntry(manifest), warnings };
      } catch (error) {
        if (!committed) {
          for (const item of [...moved].reverse()) {
            try {
              const payload = join(trashRoot, id, item.payload);
              if (existsSync(item.originalPath) && !existsSync(payload)) await movePath(item.originalPath, payload);
            } catch { /* best effort rollback */ }
          }
        }
        if (error instanceof SkillsHubError) throw error;
        throw new SkillsHubError('restore_failed', `无法恢复技能：${errorMessage(error)}`, 500);
      }
    });
  }

  /** Permanently delete one uninstalled skill's trash backup. */
  async function purgeTrash(id) {
    return exclusive(async () => {
      const manifest = readTrashManifest(trashRoot, id);
      try { await removeTrashDirectory(trashRoot, id); } catch (error) {
        throw new SkillsHubError('purge_failed', `无法彻底删除回收站条目：${errorMessage(error)}`, 500);
      }
      const scan = await scanCatalog();
      return { state: buildState(scan), purged: { id: manifest.id, name: manifest.name }, warnings: [] };
    });
  }

  async function getDetail(name) {
    if (typeof name !== 'string' || name.trim() === '') throw new SkillsHubError('missing_name', '需要提供技能名称');
    const scan = await scanCatalog();
    const state = buildState(scan);
    const record = state.skills.find(skill => skill.name === name);
    if (record === undefined) throw new SkillsHubError('not_found', `未找到技能「${name}」`, 404);
    let observation;
    for (const candidate of scan.observations) {
      if (candidate.skills.some(summary => summary.name === name)) { observation = candidate; break; }
    }
    if (observation === undefined) throw new SkillsHubError('not_found', `未找到技能「${name}」`, 404);
    let lease;
    try {
      const lookup = { cwd: observation.cwd ?? scan.cwd };
      if (observation.id !== null) {
        const presetService = ctx.get('agentPresets');
        if (presetService === undefined) throw new SkillsHubError('scope_unavailable', '无法打开该技能所在模式的作用域', 503);
        lease = await presetService.acquireScope(observation.id);
        lookup.scope = lease.key;
      }
      const definition = await ctx.skills.get(name, lookup);
      if (definition === undefined) throw new SkillsHubError('not_found', `技能「${name}」当前无法读取`, 404);
      const content = typeof definition.content === 'string' ? definition.content : '';
      const truncated = content.length > maxPreviewChars;
      return {
        ...record,
        description: typeof definition.description === 'string' ? definition.description : record.description,
        whenToUse: typeof definition.whenToUse === 'string' ? definition.whenToUse : record.whenToUse,
        content: truncated ? content.slice(0, maxPreviewChars) : content,
        contentLength: content.length,
        contentTruncated: truncated,
        viewedScope: observation.id ?? 'global',
      };
    } finally {
      await releaseLease(lease);
    }
  }

  return {
    storePath: store.path,
    scanCatalog,
    getState,
    organize,
    setEnabled,
    getDetail,
    addSkill,
    uninstallSkill,
    restoreTrash,
    purgeTrash,
  };
}
