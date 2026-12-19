/**
 * Pure validation and serialization for creating or importing a user skill.
 * Nothing here writes files: hub.js owns the exclusive filesystem operation
 * and rolls it back if DSH does not accept the result.
 */
import { SkillsHubError } from './errors.js';

export const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const AUTHOR_LIMITS = Object.freeze({
  name: 100,
  description: 4000,
  whenToUse: 2000,
  instructions: 400000,
  importContent: 512 * 1024,
  files: 200,
  fileBytes: 4 * 1024 * 1024,
  totalBytes: 8 * 1024 * 1024,
  filePath: 180,
});

export function isValidSkillName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= AUTHOR_LIMITS.name && SKILL_NAME_RE.test(name);
}

function requireText(value, code, label, max, allowEmpty = false) {
  if (typeof value !== 'string') throw new SkillsHubError(code, `${label}必须是文字。`);
  const trimmed = value.trim();
  if (!allowEmpty && trimmed === '') throw new SkillsHubError(code, `请填写${label}。`);
  if (trimmed.length > max) throw new SkillsHubError(code, `${label}不能超过 ${max} 个字符。`);
  return trimmed;
}

/** Validate the guided "new skill" form. */
export function validateCreateSkill(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new SkillsHubError('invalid_body', '创建技能需要提供表单内容。');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : input.name;
  if (!isValidSkillName(name)) {
    throw new SkillsHubError('invalid_name', '技能名称只能由小写字母、数字和单个连字符组成，例如 my-first-skill，最长 100 个字符。');
  }
  const description = requireText(input.description, 'invalid_description', '技能描述', AUTHOR_LIMITS.description);
  const whenToUse = typeof input.whenToUse === 'string' && input.whenToUse.trim() !== ''
    ? requireText(input.whenToUse, 'invalid_when_to_use', '何时使用', AUTHOR_LIMITS.whenToUse)
    : '';
  const instructions = requireText(input.instructions, 'invalid_instructions', '技能正文', AUTHOR_LIMITS.instructions);
  if (input.modelInvocable !== undefined && typeof input.modelInvocable !== 'boolean') {
    throw new SkillsHubError('invalid_invocation', '模型调用开关必须是布尔值。');
  }
  if (input.userInvocable !== undefined && typeof input.userInvocable !== 'boolean') {
    throw new SkillsHubError('invalid_invocation', '手动调用开关必须是布尔值。');
  }
  return {
    name,
    description,
    whenToUse,
    instructions,
    modelInvocable: input.modelInvocable !== false,
    userInvocable: input.userInvocable !== false,
  };
}

/**
 * Render a deterministic, valid SKILL.md for the guided form. Scalar values use
 * JSON/YAML double-quoted strings so quotes, `#`, `:` and newlines cannot break
 * the frontmatter.
 */
export function renderNewSkill(skill) {
  const lines = ['---', `name: ${skill.name}`, `description: ${JSON.stringify(skill.description)}`];
  if (skill.whenToUse !== '') lines.push(`whenToUse: ${JSON.stringify(skill.whenToUse)}`);
  if (skill.modelInvocable === false) lines.push('disable-model-invocation: true');
  if (skill.userInvocable === false) lines.push('user-invocable: false');
  lines.push('---', '', skill.instructions.trim(), '');
  return lines.join('\n');
}

function frontmatterLines(text) {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = body.split(/\r\n|\n|\r/);
  if (lines.length === 0 || lines[0].trim() !== '---') return undefined;
  let close = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') { close = index; break; }
  }
  if (close < 0) return undefined;
  return lines.slice(1, close);
}

function unquoteYaml(raw) {
  const single = /^'((?:[^']|'')*)'\s*(?:#.*)?$/s.exec(raw);
  if (single !== null) return single[1].replace(/''/g, "'");
  const double = /^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/s.exec(raw);
  if (double !== null) {
    try { return JSON.parse(`"${double[1]}"`); } catch { /* fall through to plain */ }
  }
  return raw.replace(/\s+#.*$/, '').trim();
}

/** Read the handful of top-level scalar fields needed to install a pasted/imported SKILL.md. */
export function parseImportedSkill(text) {
  if (typeof text !== 'string' || text.trim() === '') throw new SkillsHubError('invalid_content', 'SKILL.md 内容不能为空。');
  if (text.length > AUTHOR_LIMITS.importContent) throw new SkillsHubError('payload_too_large', 'SKILL.md 超过 512 KiB，无法导入。', 413);
  const lines = frontmatterLines(text);
  if (lines === undefined) throw new SkillsHubError('invalid_frontmatter', '导入内容缺少以 --- 包围的 YAML frontmatter。');
  const field = key => {
    const pattern = new RegExp(`^${key}\\s*:\\s*(.*)$`);
    const index = lines.findIndex(line => pattern.test(line));
    if (index < 0) return undefined;
    const raw = pattern.exec(lines[index])[1];
    if (/^[|>][+-]?\d*$/.test(raw)) {
      const collected = [];
      for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
        const line = lines[cursor];
        if (line.trim() === '' || /^[ \t]/.test(line)) collected.push(line);
        else break;
      }
      while (collected.length > 0 && collected[collected.length - 1].trim() === '') collected.pop();
      const nonblank = collected.filter(line => line.trim() !== '');
      const minIndent = nonblank.length === 0 ? 0 : Math.min(...nonblank.map(line => /^[ \t]*/.exec(line)[0].length));
      const stripped = collected.map(line => line.trim() === '' ? '' : line.slice(minIndent));
      if (raw[0] === '|') return stripped.join('\n');
      return stripped.reduce((out, line) => line === '' ? `${out}\n` : (out === '' || out.endsWith('\n') ? `${out}${line}` : `${out} ${line}`), '').trim();
    }
    return unquoteYaml(raw.trim());
  };
  const name = field('name');
  if (!isValidSkillName(name)) {
    throw new SkillsHubError('invalid_name', '导入内容里的 name 不是有效的 kebab-case 技能名（例如 my-first-skill）。');
  }
  const description = field('description');
  if (typeof description !== 'string' || description.trim() === '') {
    throw new SkillsHubError('invalid_description', '导入内容缺少非空的 description 字段。');
  }
  if (description.length > AUTHOR_LIMITS.description) {
    throw new SkillsHubError('invalid_description', `description 不能超过 ${AUTHOR_LIMITS.description} 个字符。`);
  }
  const whenToUse = field('whenToUse');
  if (whenToUse !== undefined && (typeof whenToUse !== 'string' || whenToUse.length > AUTHOR_LIMITS.whenToUse)) {
    throw new SkillsHubError('invalid_when_to_use', `whenToUse 不能超过 ${AUTHOR_LIMITS.whenToUse} 个字符。`);
  }
  return {
    name,
    description: description.trim(),
    whenToUse: typeof whenToUse === 'string' ? whenToUse.trim() : '',
    content: text,
  };
}

function normalizeRelativePath(raw) {
  if (typeof raw !== 'string' || raw === '' || raw.length > AUTHOR_LIMITS.filePath) {
    throw new SkillsHubError('invalid_files', '技能文件路径为空或过长。');
  }
  if (raw.includes('\0')) throw new SkillsHubError('invalid_files', '技能文件路径包含非法字符。');
  const normalized = raw.replace(/\\/g, '/').replace(/^\.\//, '');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) throw new SkillsHubError('invalid_files', `技能文件必须使用相对路径：${raw}`);
  const segments = normalized.split('/');
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) {
    throw new SkillsHubError('invalid_files', `技能文件包含不安全的路径：${raw}`);
  }
  if (segments[0] === '.git' || segments.includes('__MACOSX')) throw new SkillsHubError('invalid_files', `技能文件包含不允许的目录：${raw}`);
  return normalized;
}

/**
 * Decode a browser folder upload (base64) or pasted text files. Returns
 * in-memory Buffers only; hub.js writes them under a fresh target directory.
 */
export function normalizeImportFiles(rawFiles) {
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) throw new SkillsHubError('invalid_files', '请选择要导入的技能文件，至少需要 SKILL.md。');
  if (rawFiles.length > AUTHOR_LIMITS.files) throw new SkillsHubError('payload_too_large', `一次最多导入 ${AUTHOR_LIMITS.files} 个文件。`, 413);
  const seen = new Set();
  const files = [];
  let total = 0;
  let hasRootSkill = false;
  for (const item of rawFiles) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) throw new SkillsHubError('invalid_files', '技能文件条目格式不正确。');
    const path = normalizeRelativePath(item.path);
    if (path === 'SKILL.md') hasRootSkill = true;
    if (seen.has(path.toLowerCase())) throw new SkillsHubError('invalid_files', `重复的技能文件路径：${path}`);
    seen.add(path.toLowerCase());
    const encoding = item.encoding === undefined ? 'utf8' : item.encoding;
    if (encoding !== 'utf8' && encoding !== 'base64') throw new SkillsHubError('invalid_files', `不支持的文件编码：${String(encoding)}`);
    if (typeof item.data !== 'string') throw new SkillsHubError('invalid_files', `文件 ${path} 缺少内容。`);
    let buffer;
    if (encoding === 'base64') {
      if (item.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(item.data)) throw new SkillsHubError('invalid_files', `文件 ${path} 不是有效的 base64 数据。`);
      buffer = Buffer.from(item.data, 'base64');
    } else {
      buffer = Buffer.from(item.data, 'utf8');
    }
    if (buffer.length > AUTHOR_LIMITS.fileBytes) throw new SkillsHubError('payload_too_large', `文件 ${path} 超过 4 MiB，无法导入。`, 413);
    total += buffer.length;
    if (total > AUTHOR_LIMITS.totalBytes) throw new SkillsHubError('payload_too_large', '技能文件夹总大小超过 8 MiB，无法导入。', 413);
    files.push({ path, bytes: buffer.length, buffer });
  }
  if (!hasRootSkill) throw new SkillsHubError('invalid_files', '技能文件夹根目录缺少 SKILL.md。');
  return files;
}
