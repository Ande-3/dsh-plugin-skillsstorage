/**
 * Recoverable uninstall storage. A removed skill's directory (or flat Markdown
 * file) is moved into `<data>/trash/<id>/item-N` with an `entry.json` manifest
 * holding its original path and organizer metadata. Nothing is purged here;
 * hub.js owns the operation lifecycle and rollback.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { SkillsHubError, errorMessage } from './errors.js';

export function trashRootFor(storePath) {
  return join(dirname(resolve(storePath)), 'trash');
}

function validId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9-]{2,160}$/.test(id);
}

export function readTrashManifest(trashRoot, id) {
  if (!validId(id)) throw new SkillsHubError('invalid_trash_id', '回收站条目 ID 无效。');
  const entryPath = join(trashRoot, id, 'entry.json');
  if (!existsSync(entryPath)) throw new SkillsHubError('trash_not_found', '回收站里没有这个条目，可能已被恢复或彻底删除。', 404);
  let manifest;
  try { manifest = JSON.parse(readFileSync(entryPath, 'utf8')); } catch (error) {
    throw new SkillsHubError('trash_unreadable', `回收站条目无法读取：${errorMessage(error)}`, 500);
  }
  if (manifest === null || typeof manifest !== 'object' || manifest.id !== id || typeof manifest.name !== 'string' || !Array.isArray(manifest.items) || manifest.items.length === 0) {
    throw new SkillsHubError('trash_unreadable', '回收站条目格式不正确。', 500);
  }
  return manifest;
}

export function toPublicTrashEntry(manifest) {
  return {
    id: manifest.id,
    name: manifest.name,
    description: typeof manifest.description === 'string' ? manifest.description : '',
    source: typeof manifest.source === 'string' ? manifest.source : 'user-dsh',
    deletedAt: Number.isFinite(manifest.deletedAt) ? manifest.deletedAt : 0,
    items: manifest.items.map(item => ({ originalPath: item.originalPath, kind: item.kind })),
    hasOrganization: manifest.album !== null && manifest.album !== undefined,
  };
}

/** Public, browser/tool-safe view of all recoverable uninstall entries. */
export function listTrashEntries(trashRoot) {
  if (!existsSync(trashRoot)) return [];
  const entries = [];
  for (const dirent of readdirSync(trashRoot, { withFileTypes: true })) {
    if (!dirent.isDirectory() || !validId(dirent.name)) continue;
    try {
      const manifest = readTrashManifest(trashRoot, dirent.name);
      entries.push(toPublicTrashEntry(manifest));
    } catch { /* a damaged or unrelated sibling is not a catalog failure */ }
  }
  entries.sort((left, right) => right.deletedAt - left.deletedAt);
  return entries;
}

export async function writeTrashManifest(trashRoot, manifest) {
  const directory = join(trashRoot, manifest.id);
  await mkdir(directory, { recursive: true });
  const target = join(directory, 'entry.json');
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    await rename(temporary, target);
  } catch (error) {
    try { await rm(temporary, { force: true }); } catch { /* best effort */ }
    throw new SkillsHubError('trash_write_failed', `无法写入回收站记录：${errorMessage(error)}`, 500);
  }
}

export async function createTrashDirectory(trashRoot, name) {
  await mkdir(trashRoot, { recursive: true });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = `${Date.now()}-${name}-${randomBytes(3).toString('hex')}`.toLowerCase().slice(0, 160);
    const directory = join(trashRoot, id);
    try {
      await mkdir(directory);
      return { id, directory };
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
    }
  }
  throw new SkillsHubError('trash_write_failed', '无法在回收站创建唯一目录。', 500);
}

/** Move a skill file/directory into the trash, with a cross-volume copy fallback. */
export async function movePath(source, destination) {
  await mkdir(dirname(destination), { recursive: true });
  try {
    await rename(source, destination);
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error;
    await cp(source, destination, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    await rm(source, { recursive: true, force: true });
  }
}

export async function removeTrashDirectory(trashRoot, id) {
  if (!validId(id)) throw new SkillsHubError('invalid_trash_id', '回收站条目 ID 无效。');
  await rm(join(trashRoot, id), { recursive: true, force: true });
}
