/**
 * Plugin-owned organizer metadata. The file is purely a derived-management
 * overlay: it never replaces or duplicates a skill's contents. A single JSON
 * document stores:
 *
 *   {
 *     version: 1,
 *     skills: {
 *       [name]: {
 *         favorite: boolean,
 *         category: string,
 *         tags: string[],
 *         note: string,
 *         updatedAt: number,
 *         disabled?: { disabledAt: number, paths: [{ path, original }] }
 *       }
 *     }
 *   }
 *
 * `disabled` is present only while the organizer holds local skills off by
 * rewriting their native invocation switches. The original key lines are kept
 * there so enabling is an exact restore.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { SkillsHubError, errorMessage } from './errors.js';

export const LIMITS = Object.freeze({
  category: 40,
  tags: 12,
  tag: 24,
  note: 1000,
});

/** `<DSH_HOME>/data/skills-hub/state.json`, falling back to `~/.dsh/...`. */
export function defaultStatePath(env = process.env) {
  const home = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim() !== ''
    ? env.DSH_HOME.trim()
    : join(homedir(), '.dsh');
  return join(home, 'data', 'skills-hub', 'state.json');
}

function freshState() {
  return { version: 1, skills: {} };
}

function normalizeTag(value) {
  return String(value).trim().replace(/^#+/, '').trim();
}

/** Validate organizer fields from an HTTP/tool caller; undefined means "leave as is". */
export function validateOrganizationPatch(patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new SkillsHubError('invalid_patch', 'organization changes must be an object');
  }
  const out = {};
  if (patch.favorite !== undefined) {
    if (typeof patch.favorite !== 'boolean') throw new SkillsHubError('invalid_favorite', 'favorite must be true or false');
    out.favorite = patch.favorite;
  }
  if (patch.category !== undefined) {
    if (patch.category !== null && typeof patch.category !== 'string') throw new SkillsHubError('invalid_category', 'category must be text');
    const category = typeof patch.category === 'string' ? patch.category.trim() : '';
    if (category.length > LIMITS.category) throw new SkillsHubError('invalid_category', `category is limited to ${LIMITS.category} characters`);
    if (/[\r\n]/.test(category)) throw new SkillsHubError('invalid_category', 'category must be a single line');
    out.category = category;
  }
  if (patch.tags !== undefined) {
    if (!Array.isArray(patch.tags)) throw new SkillsHubError('invalid_tags', 'tags must be an array of strings');
    const tags = [];
    for (const raw of patch.tags) {
      if (typeof raw !== 'string') throw new SkillsHubError('invalid_tags', 'every tag must be text');
      const tag = normalizeTag(raw);
      if (tag === '' || tags.includes(tag)) continue;
      if (tag.length > LIMITS.tag) throw new SkillsHubError('invalid_tags', `each tag is limited to ${LIMITS.tag} characters`);
      if (/[\r\n,，]/.test(tag)) throw new SkillsHubError('invalid_tags', 'a tag cannot contain a line break or a comma');
      tags.push(tag);
    }
    if (tags.length > LIMITS.tags) throw new SkillsHubError('invalid_tags', `a skill can have at most ${LIMITS.tags} tags`);
    out.tags = tags;
  }
  if (patch.note !== undefined) {
    if (typeof patch.note !== 'string') throw new SkillsHubError('invalid_note', 'note must be text');
    const note = patch.note.trim();
    if (note.length > LIMITS.note) throw new SkillsHubError('invalid_note', `note is limited to ${LIMITS.note} characters`);
    out.note = note;
  }
  return out;
}

function normalizeDisabled(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  if (!Array.isArray(raw.paths) || raw.paths.length === 0) return undefined;
  const paths = [];
  for (const item of raw.paths) {
    if (item === null || typeof item !== 'object') continue;
    if (typeof item.path !== 'string' || item.path === '') continue;
    if (item.original === null || typeof item.original !== 'object') continue;
    paths.push({ path: item.path, original: item.original });
  }
  if (paths.length === 0) return undefined;
  return { disabledAt: Number.isFinite(raw.disabledAt) ? raw.disabledAt : Date.now(), paths };
}

function normalizeRecord(raw) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const category = typeof source.category === 'string' ? source.category.trim().slice(0, LIMITS.category) : '';
  const rawTags = Array.isArray(source.tags) ? source.tags : [];
  const tags = [];
  for (const item of rawTags) {
    if (typeof item !== 'string') continue;
    const tag = normalizeTag(item).slice(0, LIMITS.tag);
    if (tag !== '' && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= LIMITS.tags) break;
  }
  const record = {
    favorite: source.favorite === true,
    category,
    tags,
    note: typeof source.note === 'string' ? source.note.slice(0, LIMITS.note) : '',
    updatedAt: Number.isFinite(source.updatedAt) ? source.updatedAt : 0,
  };
  const disabled = normalizeDisabled(source.disabled);
  if (disabled !== undefined) record.disabled = disabled;
  return record;
}

/**
 * Open the organizer's JSON store. No disk write happens on load; a missing
 * file is simply empty organization.
 */
export function createHubStore(options = {}) {
  const file = typeof options.path === 'string' && options.path.trim() !== '' ? options.path.trim() : defaultStatePath();
  let state = null;

  function load() {
    if (state !== null) return state;
    if (!existsSync(file)) {
      state = freshState();
      return state;
    }
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      throw new SkillsHubError('store_unreadable', `组织数据文件无法读取（${file}）：${errorMessage(error)}`, 500);
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new SkillsHubError('store_unreadable', `组织数据文件格式不正确：${file}`, 500);
    }
    const skills = {};
    if (parsed.skills !== null && typeof parsed.skills === 'object' && !Array.isArray(parsed.skills)) {
      for (const [name, raw] of Object.entries(parsed.skills)) {
        if (typeof name === 'string' && name !== '') skills[name] = normalizeRecord(raw);
      }
    }
    state = { version: 1, skills };
    return state;
  }

  function persist() {
    mkdirSync(dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
    try {
      writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      renameSync(temporary, file);
    } catch (error) {
      try { rmSync(temporary, { force: true }); } catch { /* best effort */ }
      throw new SkillsHubError('store_write_failed', `无法保存整理数据：${errorMessage(error)}`, 500);
    }
  }

  function recordFor(name) {
    const current = load().skills[name];
    return current === undefined ? undefined : structuredClone(current);
  }

  return {
    path: file,
    getSkill(name) { return recordFor(name); },
    allSkills() { return structuredClone(load().skills); },
    updateOrganization(name, patch) {
      const current = load().skills[name] ?? normalizeRecord({});
      const next = normalizeRecord({ ...current, ...patch, updatedAt: Date.now() });
      load().skills[name] = next;
      try { persist(); } catch (error) { load().skills[name] = current; throw error; }
      return structuredClone(next);
    },
    setDisabled(name, disabled) {
      const current = load().skills[name] ?? normalizeRecord({});
      const next = normalizeRecord({ ...current, disabled, updatedAt: Date.now() });
      load().skills[name] = next;
      try { persist(); } catch (error) { load().skills[name] = current; throw error; }
      return structuredClone(next);
    },
    clearDisabled(name) {
      const current = load().skills[name];
      if (current === undefined) return undefined;
      if (current.disabled === undefined) return structuredClone(current);
      const next = normalizeRecord({ ...current, disabled: undefined, updatedAt: Date.now() });
      delete next.disabled;
      load().skills[name] = next;
      try { persist(); } catch (error) { load().skills[name] = current; throw error; }
      return structuredClone(next);
    },
    putRecord(name, record) {
      const current = load().skills[name];
      const next = normalizeRecord(record);
      load().skills[name] = next;
      try { persist(); } catch (error) { if (current === undefined) delete load().skills[name]; else load().skills[name] = current; throw error; }
      return structuredClone(next);
    },
    removeSkill(name) {
      const current = load().skills[name];
      if (current === undefined) return undefined;
      delete load().skills[name];
      try { persist(); } catch (error) { load().skills[name] = current; throw error; }
      return structuredClone(current);
    },
  };
}
