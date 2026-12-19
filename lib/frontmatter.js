/**
 * Minimal, lossless frontmatter flag editing for SKILL.md.
 *
 * DSH's filesystem provider owns YAML parsing and validation. This module only
 * changes the two native invocation keys and restores their exact original
 * lines when the organizer re-enables a skill. Everything else — BOM, CRLF,
 * comments, body, indentation and nested metadata — is left byte-for-byte
 * intact.
 */
import { SkillsHubError } from './errors.js';

export const DISABLE_MODEL_KEY = 'disable-model-invocation';
export const USER_INVOCABLE_KEY = 'user-invocable';

const TARGETS = [
  [DISABLE_MODEL_KEY, 'true'],
  [USER_INVOCABLE_KEY, 'false'],
];

function stripEol(line) {
  return line.replace(/(?:\r\n|\n|\r)$/, '');
}

function eolOf(line) {
  const match = /(\r\n|\n|\r)$/.exec(line);
  return match === null ? '' : match[1];
}

function splitLines(text) {
  if (text === '') return [];
  return text.match(/[^\r\n]*(?:\r\n|\n|\r)|[^\r\n]+$/g) ?? [];
}

function parseDocument(text) {
  let bom = '';
  let body = text;
  if (body.charCodeAt(0) === 0xfeff) {
    bom = '\uFEFF';
    body = body.slice(1);
  }
  const lines = splitLines(body);
  if (lines.length === 0 || stripEol(lines[0]).trim() !== '---') return null;
  let close = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (stripEol(lines[index]).trim() === '---') {
      close = index;
      break;
    }
  }
  if (close < 0) return null;
  return { bom, lines, close, defaultEol: body.includes('\r\n') ? '\r\n' : '\n' };
}

function findKeyLine(lines, close, key) {
  const pattern = new RegExp(`^${key}\\s*:`);
  for (let index = 1; index < close; index += 1) {
    if (pattern.test(stripEol(lines[index]))) return index;
  }
  return -1;
}

function boolAt(lines, close, key) {
  const index = findKeyLine(lines, close, key);
  if (index < 0) return undefined;
  const value = stripEol(lines[index]).replace(new RegExp(`^${key}\\s*:`), '').replace(/\s+#.*$/, '').trim().toLowerCase();
  if (['true', 'yes', 'on', '1'].includes(value)) return true;
  if (['false', 'no', 'off', '0'].includes(value)) return false;
  return undefined;
}

/**
 * Add/replace the two invocation keys so neither the model nor the user-facing
 * slash menu can load this skill. The original key lines are returned as an
 * opaque restore token and should be persisted by the caller.
 *
 * @param {string} text - original SKILL.md text.
 * @returns {{ text: string, originals: Record<string, { present: boolean, raw?: string }> }}
 */
export function disableInvocationInText(text) {
  const doc = parseDocument(text);
  if (doc === null) {
    throw new SkillsHubError('invalid_frontmatter', 'SKILL.md has no valid YAML frontmatter block', 422);
  }
  const lines = [...doc.lines];
  const originals = {};
  const missing = [];
  for (const [key, value] of TARGETS) {
    const index = findKeyLine(lines, doc.close, key);
    if (index >= 0) {
      const raw = lines[index];
      originals[key] = { present: true, raw };
      // Removing an optional inline comment avoids leaving `# old` after the
      // new value; the exact original line is still restored later.
      lines[index] = `${key}: ${value}${eolOf(raw) || doc.defaultEol}`;
    } else {
      originals[key] = { present: false };
      missing.push(`${key}: ${value}${doc.defaultEol}`);
    }
  }
  if (missing.length > 0) lines.splice(doc.close, 0, ...missing);
  return { text: doc.bom + lines.join(''), originals };
}

/**
 * Restore the key lines recorded by `disableInvocationInText`.
 *
 * Refuses to touch a file whose invocation flags were changed after the
 * organizer wrote it: that is a newer, deliberate user/author decision.
 *
 * @param {string} text - current SKILL.md text.
 * @param {Record<string, { present: boolean, raw?: string }>} originals - persisted token.
 * @returns {{ text: string, skipped: boolean, reason?: string }}
 */
export function restoreInvocationInText(text, originals) {
  const doc = parseDocument(text);
  if (doc === null) return { text, skipped: true, reason: 'invalid_frontmatter' };
  const model = boolAt(doc.lines, doc.close, DISABLE_MODEL_KEY);
  const user = boolAt(doc.lines, doc.close, USER_INVOCABLE_KEY);
  if (model !== true || user !== false) {
    return { text, skipped: true, reason: 'changed_since_disable' };
  }
  const lines = [...doc.lines];
  for (const [key] of TARGETS) {
    const close = lines.findIndex((line, index) => index > 0 && stripEol(line).trim() === '---');
    const index = findKeyLine(lines, close, key);
    const original = originals !== null && typeof originals === 'object' ? originals[key] : undefined;
    if (original !== undefined && original.present === true && typeof original.raw === 'string') {
      if (index >= 0) lines[index] = original.raw;
    } else if (index >= 0) {
      lines.splice(index, 1);
    }
  }
  return { text: doc.bom + lines.join(''), skipped: false };
}

/** Read the two raw booleans without changing the file. Useful in diagnostics/tests. */
export function readInvocationFlags(text) {
  const doc = parseDocument(text);
  if (doc === null) return undefined;
  return {
    modelDisabled: boolAt(doc.lines, doc.close, DISABLE_MODEL_KEY),
    userInvocable: boolAt(doc.lines, doc.close, USER_INVOCABLE_KEY),
  };
}
