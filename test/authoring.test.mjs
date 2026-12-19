/**
 * Add / import / uninstall / restore tests. Every file lives under a unique
 * temp DSH_HOME; the real user skill folders are never touched.
 * Run directly: node test/authoring.test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  normalizeImportFiles,
  parseImportedSkill,
  renderNewSkill,
  validateCreateSkill,
} from '../lib/authoring.js';
import { SkillsHubError } from '../lib/errors.js';
import { readInvocationFlags } from '../lib/frontmatter.js';
import { createSkillsHub } from '../lib/hub.js';
import { createHttpHandler } from '../lib/http.js';
import { createSkillsHubTool } from '../lib/tool.js';

function flagValue(text, key) {
  const line = text.split(/\r?\n/).find(entry => new RegExp(`^${key}\\s*:`).test(entry));
  if (line === undefined) return 'absent';
  return line.replace(new RegExp(`^${key}\\s*:\\s*`), '').trim().toLowerCase();
}

function makeMutableFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-skills-hub-authoring-'));
  const home = join(dir, 'home');
  const dshHome = join(home, '.dsh');
  const agentsHome = join(home, '.agents');
  mkdirSync(join(dshHome, 'skills'), { recursive: true });
  mkdirSync(join(agentsHome, 'skills'), { recursive: true });
  const previous = { DSH_HOME: process.env.DSH_HOME, DSH_AGENTS_HOME: process.env.DSH_AGENTS_HOME };
  process.env.DSH_HOME = dshHome;
  process.env.DSH_AGENTS_HOME = agentsHome;
  const root = join(dshHome, 'skills');

  function readInstalled() {
    const rows = [];
    for (const dirent of readdirSync(root, { withFileTypes: true })) {
      let file;
      if (dirent.isDirectory()) {
        file = join(root, dirent.name, 'SKILL.md');
        if (!existsSync(file)) continue;
      } else if (dirent.isFile() && dirent.name.endsWith('.md')) {
        file = join(root, dirent.name);
      } else continue;
      const text = readFileSync(file, 'utf8');
      // Mimic DSH's strict boolean rejection used by the rollback test.
      if (['disable-model-invocation', 'user-invocable'].some(key => {
        const value = flagValue(text, key);
        return value !== 'absent' && !['true', 'false', 'yes', 'no', 'on', 'off', '1', '0'].includes(value.replace(/\s+#.*$/, '').trim());
      })) continue;
      let parsed;
      try { parsed = parseImportedSkill(text); } catch { continue; }
      const flags = readInvocationFlags(text);
      rows.push({
        name: parsed.name,
        description: parsed.description,
        ...(parsed.whenToUse ? { whenToUse: parsed.whenToUse } : {}),
        source: 'user-dsh', provider: 'filesystem', path: file,
        invocation: {
          modelInvocable: flags?.modelDisabled !== true,
          userInvocable: flags?.userInvocable !== false,
        },
      });
    }
    return rows;
  }

  const builtin = { name: 'builtin-skill', description: '内置只读技能', source: 'runtime', provider: 'builtin', invocation: { modelInvocable: true, userInvocable: true } };
  const skills = {
    async snapshot(options = {}) {
      if (options.scope === undefined) return { skills: [], complete: true };
      if (options.scope.presetId === 'standard') return { skills: [...readInstalled(), builtin], complete: true };
      return { skills: [builtin], complete: true };
    },
    async get(name) {
      const summary = readInstalled().find(row => row.name === name);
      if (summary === undefined) return undefined;
      return { ...summary, content: readFileSync(summary.path, 'utf8') };
    },
  };
  const services = {
    skills,
    agentPresets: {
      async list() { return [{ id: 'standard', name: '标准模式' }]; },
      async acquireScope(id) { return { key: { presetId: id }, async [Symbol.asyncDispose]() {} }; },
    },
    workingDirectory: { defaultDirectory: dir },
  };
  const ctx = { skills, get(name) { return services[name]; } };
  const hub = createSkillsHub(ctx, {
    dataFile: join(dshHome, 'data', 'skills-hub', 'state.json'),
    refreshTimeoutMs: 1200,
  });
  const cleanup = () => {
    if (previous.DSH_HOME === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous.DSH_HOME;
    if (previous.DSH_AGENTS_HOME === undefined) delete process.env.DSH_AGENTS_HOME; else process.env.DSH_AGENTS_HOME = previous.DSH_AGENTS_HOME;
    rmSync(dir, { recursive: true, force: true });
  };
  return { dir, home, dshHome, root, hub, cleanup, readInstalled };
}

test('authoring: 表单校验和 SKILL.md 序列化安全', () => {
  const clean = validateCreateSkill({
    name: 'my-first-skill', description: '  描述: 带 # 和引号 "x"\n第二行  ', whenToUse: '当用户需要示例时',
    instructions: '# 标题\n\n正文步骤', modelInvocable: true, userInvocable: false,
  });
  const rendered = renderNewSkill(clean);
  assert.equal(rendered.includes('name: my-first-skill\n'), true);
  assert.equal(rendered.includes('description: "描述: 带 # 和引号 \\"x\\"\\n第二行"\n'), true);
  assert.equal(rendered.includes('user-invocable: false\n'), true);
  assert.equal(rendered.includes('disable-model-invocation'), false);
  assert.equal(parseImportedSkill(rendered).name, 'my-first-skill');
  assert.equal(parseImportedSkill(rendered).description, '描述: 带 # 和引号 "x"\n第二行');
  assert.throws(() => validateCreateSkill({ name: 'Bad_Name', description: 'x', instructions: 'x' }), error => error instanceof SkillsHubError && error.code === 'invalid_name');
  assert.throws(() => validateCreateSkill({ name: 'ok-name', description: ' ', instructions: 'x' }), error => error.code === 'invalid_description');
  assert.throws(() => validateCreateSkill({ name: 'ok-name', description: 'x', instructions: '   ' }), error => error.code === 'invalid_instructions');
  assert.throws(() => validateCreateSkill({ name: 'ok-name', description: 'x', instructions: 'x', modelInvocable: 'yes' }), error => error.code === 'invalid_invocation');
});

test('authoring: 解析导入 frontmatter 的引号、折叠和多行块', () => {
  const parsed = parseImportedSkill('---\nname: imported-skill\ndescription: >-\n  first line\n  second line\nwhenToUse: |\n  第一行\n  第二行\n---\n\n# Body\n');
  assert.equal(parsed.name, 'imported-skill');
  assert.equal(parsed.description, 'first line second line');
  assert.equal(parsed.whenToUse, '第一行\n第二行');
  const quoted = parseImportedSkill("---\nname: 'quoted-skill'\ndescription: \"It''s a test: yes\"\n---\nbody");
  assert.equal(quoted.name, 'quoted-skill');
  assert.equal(quoted.description, "It''s a test: yes");
  assert.throws(() => parseImportedSkill('# no frontmatter'), error => error.code === 'invalid_frontmatter');
  assert.throws(() => parseImportedSkill('---\nname: Bad Name\ndescription: x\n---'), error => error.code === 'invalid_name');
  assert.throws(() => parseImportedSkill('---\nname: ok-name\n---'), error => error.code === 'invalid_description');
});

test('authoring: 导入文件路径和大小限制、base64 解码', () => {
  const bytes = Buffer.from([0, 1, 2, 255]);
  const files = normalizeImportFiles([
    { path: 'SKILL.md', encoding: 'utf8', data: '---\nname: x\ndescription: y\n---\nbody' },
    { path: 'assets/data.bin', encoding: 'base64', data: bytes.toString('base64') },
  ]);
  assert.deepEqual(files.map(file => file.path), ['SKILL.md', 'assets/data.bin']);
  assert.deepEqual([...files[1].buffer], [...bytes]);
  assert.throws(() => normalizeImportFiles([{ path: '../outside.txt', data: 'x' }, { path: 'SKILL.md', data: 'x' }]), error => error.code === 'invalid_files');
  assert.throws(() => normalizeImportFiles([{ path: 'C:/outside.txt', data: 'x' }, { path: 'SKILL.md', data: 'x' }]), error => error.code === 'invalid_files');
  assert.throws(() => normalizeImportFiles([{ path: 'references/a.md', data: 'x' }]), error => error.code === 'invalid_files');
  assert.throws(() => normalizeImportFiles([{ path: 'SKILL.md', data: 'x' }, { path: 'SKILL.md', data: 'y' }]), error => error.code === 'invalid_files');
  assert.throws(() => normalizeImportFiles([{ path: 'SKILL.md', encoding: 'base64', data: '!!!!' }]), error => error.code === 'invalid_files');
});

test('hub add: 新建本地技能并出现在目录中，重名和非法输入被拒绝', async () => {
  const fixture = makeMutableFixture();
  try {
    const result = await fixture.hub.addSkill({
      mode: 'create', name: 'meeting-notes', description: '整理会议纪要', whenToUse: '用户要求写会议纪要时',
      instructions: '# 会议纪要\n\n1. 记录结论\n2. 列出待办',
    });
    assert.equal(result.name, 'meeting-notes');
    const skill = result.state.skills.find(entry => entry.name === 'meeting-notes');
    assert.equal(skill.origin, 'local');
    assert.equal(skill.source, 'user-dsh');
    assert.equal(skill.status, 'enabled');
    assert.equal(skill.canToggle, true);
    assert.equal(skill.description, '整理会议纪要');
    const file = join(fixture.root, 'meeting-notes', 'SKILL.md');
    assert.equal(result.path, file);
    const text = readFileSync(file, 'utf8');
    assert.equal(text.includes('# 会议纪要\n\n1. 记录结论\n2. 列出待办\n'), true);
    assert.equal(readInvocationFlags(text).modelDisabled, undefined, 'defaults allow model invocation');
    assert.equal(result.state.stats.trash, 0);
    assert.equal(existsSync(join(fixture.dshHome, 'data', 'skills-hub', 'trash')), false);

    await assert.rejects(() => fixture.hub.addSkill({ mode: 'create', name: 'meeting-notes', description: '重复', instructions: '重复' }), error => error.code === 'name_taken' && error.status === 409);
    await assert.rejects(() => fixture.hub.addSkill({ mode: 'create', name: 'Bad Name', description: 'x', instructions: 'x' }), error => error.code === 'invalid_name');
    await assert.rejects(() => fixture.hub.addSkill({ mode: 'create', name: 'builtin-copy', description: 'x', instructions: 'x' }).then(() => fixture.hub.addSkill({ mode: 'create', name: 'builtin-skill', description: 'x', instructions: 'x' })), error => error.code === 'name_taken');
    assert.deepEqual(readFileSync(file, 'utf8'), text, 'rejected additions did not overwrite the original');

    const manual = await fixture.hub.addSkill({ mode: 'create', name: 'manual-only', description: '仅手动调用', instructions: '# Manual', modelInvocable: false });
    const manualSkill = manual.state.skills.find(entry => entry.name === 'manual-only');
    assert.equal(manualSkill.status, 'manual-only');
    const manualText = readFileSync(join(fixture.root, 'manual-only', 'SKILL.md'), 'utf8');
    assert.equal(flagValue(manualText, 'disable-model-invocation'), 'true');
    assert.equal(flagValue(manualText, 'user-invocable'), 'absent');
  } finally {
    fixture.cleanup();
  }
});

test('hub add: 粘贴导入与文件夹导入（保留资源和精确字节），路径穿越被拒绝', async () => {
  const fixture = makeMutableFixture();
  try {
    const pasted = '---\nname: imported-notes\ndescription: >-\n  imported from\n  clipboard\nwhenToUse: |\n  整理读书笔记\n  输出行动项\n---\n\n# Imported\n\nOriginal body.\n';
    const pastedResult = await fixture.hub.addSkill({ mode: 'import', content: pasted });
    assert.equal(pastedResult.name, 'imported-notes');
    assert.equal(pastedResult.files.length, 1);
    assert.equal(readFileSync(join(fixture.root, 'imported-notes', 'SKILL.md'), 'utf8'), pasted);
    const importedSkill = pastedResult.state.skills.find(entry => entry.name === 'imported-notes');
    assert.equal(importedSkill.description, 'imported from clipboard');
    assert.equal(importedSkill.whenToUse, '整理读书笔记\n输出行动项');

    const binary = Buffer.from([0, 1, 2, 3, 254, 255]);
    const folder = [
      { path: 'SKILL.md', encoding: 'base64', data: Buffer.from(renderNewSkill(validateCreateSkill({ name: 'folder-skill', description: '带资源文件夹', instructions: '# Folder' })), 'utf8').toString('base64') },
      { path: 'references/guide.md', encoding: 'utf8', data: '# Guide\n\n参考内容。\n' },
      { path: 'assets/sample.bin', encoding: 'base64', data: binary.toString('base64') },
    ];
    const folderResult = await fixture.hub.addSkill({ mode: 'import', files: folder });
    assert.equal(folderResult.name, 'folder-skill');
    assert.equal(folderResult.files.length, 3);
    assert.equal(readFileSync(join(fixture.root, 'folder-skill', 'references', 'guide.md'), 'utf8'), '# Guide\n\n参考内容。\n');
    assert.deepEqual([...readFileSync(join(fixture.root, 'folder-skill', 'assets', 'sample.bin'))], [...binary]);

    const dangerous = [
      { path: 'SKILL.md', encoding: 'utf8', data: '---\nname: escape-skill\ndescription: x\n---\n# x' },
      { path: '../escape.txt', encoding: 'utf8', data: 'should not be written' },
    ];
    await assert.rejects(() => fixture.hub.addSkill({ mode: 'import', files: dangerous }), error => error.code === 'invalid_files');
    assert.equal(existsSync(join(fixture.root, 'escape-skill')), false);
    assert.equal(existsSync(join(fixture.root, 'escape.txt')), false);
  } finally {
    fixture.cleanup();
  }
});

test('hub add: DSH 不接受的导入内容自动回滚，不留下半成品目录', async () => {
  const fixture = makeMutableFixture();
  try {
    const invalid = '---\nname: rejected-by-registry\ndescription: 不会被 DSH 接受\nuser-invocable: maybe\n---\n\n# Bad flag\n';
    await assert.rejects(() => fixture.hub.addSkill({ mode: 'import', content: invalid }), error => error instanceof SkillsHubError && error.code === 'invalid_skill');
    assert.equal(existsSync(join(fixture.root, 'rejected-by-registry')), false);
    const state = await fixture.hub.getState();
    assert.equal(state.skills.some(skill => skill.name === 'rejected-by-registry'), false);
  } finally {
    fixture.cleanup();
  }
});

test('hub uninstall: 移入回收站、保留备份与整理信息，恢复后还原；彻底删除后不可恢复', async () => {
  const fixture = makeMutableFixture();
  try {
    await fixture.hub.addSkill({ mode: 'create', name: 'removable-skill', description: '用于卸载测试', instructions: '# Removable\n\n保留正文。\n' });
    await fixture.hub.organize('removable-skill', { favorite: true, category: '测试', tags: ['临时'], note: '卸载前的备注' });
    const skillFile = join(fixture.root, 'removable-skill', 'SKILL.md');
    const original = readFileSync(skillFile, 'utf8');

    const removed = await fixture.hub.uninstallSkill('removable-skill');
    assert.equal(existsSync(join(fixture.root, 'removable-skill')), false);
    assert.equal(removed.state.skills.some(skill => skill.name === 'removable-skill'), false);
    assert.equal(removed.state.stats.trash, 1);
    assert.equal(removed.state.trash.length, 1);
    const entry = removed.trashEntry;
    assert.equal(entry.name, 'removable-skill');
    assert.equal(entry.items.length, 1);
    assert.equal(entry.items[0].kind, 'directory');
    assert.equal(entry.hasOrganization, true);
    assert.equal(entry.deletedAt > 0, true);
    const payloadFile = join(fixture.dshHome, 'data', 'skills-hub', 'trash', entry.id, 'item-0', 'SKILL.md');
    assert.equal(readFileSync(payloadFile, 'utf8'), original, 'full skill bundle is recoverable in trash');
    assert.equal(JSON.parse(readFileSync(join(fixture.dshHome, 'data', 'skills-hub', 'state.json'), 'utf8')).skills['removable-skill'], undefined, 'organizer record moved into trash manifest');

    const restored = await fixture.hub.restoreTrash(entry.id);
    assert.equal(readFileSync(skillFile, 'utf8'), original);
    const back = restored.state.skills.find(skill => skill.name === 'removable-skill');
    assert.equal(back.favorite, true);
    assert.equal(back.category, '测试');
    assert.deepEqual(back.tags, ['临时']);
    assert.equal(back.note, '卸载前的备注');
    assert.equal(restored.state.stats.trash, 0);
    assert.equal(existsSync(join(fixture.dshHome, 'data', 'skills-hub', 'trash', entry.id)), false);

    const removedAgain = await fixture.hub.uninstallSkill('removable-skill');
    const secondId = removedAgain.trashEntry.id;
    const purged = await fixture.hub.purgeTrash(secondId);
    assert.equal(purged.purged.name, 'removable-skill');
    assert.equal(purged.state.stats.trash, 0);
    assert.equal(existsSync(join(fixture.dshHome, 'data', 'skills-hub', 'trash', secondId)), false);
    await assert.rejects(() => fixture.hub.restoreTrash(secondId), error => error.code === 'trash_not_found');
  } finally {
    fixture.cleanup();
  }
});

test('hub uninstall: 只读技能拒绝卸载；同名只读技能阻止恢复；空出的名字可重新添加', async () => {
  const fixture = makeMutableFixture();
  try {
    await fixture.hub.addSkill({ mode: 'create', name: 'name-reuse', description: '旧版本', instructions: '# Old' });
    const removed = await fixture.hub.uninstallSkill('name-reuse');
    const oldId = removed.trashEntry.id;
    await fixture.hub.addSkill({ mode: 'create', name: 'name-reuse', description: '新版本', instructions: '# New' });
    const current = await fixture.hub.getState();
    assert.equal(current.skills.find(skill => skill.name === 'name-reuse').description, '新版本');
    await assert.rejects(() => fixture.hub.restoreTrash(oldId), error => error.code === 'name_in_use' && error.status === 409);
    assert.equal(readFileSync(join(fixture.root, 'name-reuse', 'SKILL.md'), 'utf8').includes('# New'), true, 'conflict left the new skill untouched');
    await fixture.hub.purgeTrash(oldId);

    await assert.rejects(() => fixture.hub.uninstallSkill('builtin-skill'), error => error.code === 'not_deletable' && error.status === 409);
    const state = await fixture.hub.getState();
    assert.equal(state.skills.some(skill => skill.name === 'builtin-skill'), true);
  } finally {
    fixture.cleanup();
  }
});

test('hub + tool + http: 添加/卸载/恢复/彻底删除共用同一操作面', async () => {
  const fixture = makeMutableFixture();
  try {
    const tool = createSkillsHubTool(fixture.hub);
    const added = await tool.execute({ action: 'add', mode: 'create', name: 'via-tool', description: '通过工具创建', instructions: '# Tool\n\n内容' });
    assert.equal(added.state.skills.some(skill => skill.name === 'via-tool'), true);
    const rendered = tool.output.render({ action: 'add' }, added)[0].text;
    assert.equal(rendered.includes('已创建技能「via-tool」'), true);
    const uninstalled = await tool.execute({ action: 'uninstall', name: 'via-tool' });
    assert.equal(uninstalled.state.stats.trash, 1);
    const trashId = uninstalled.trashEntry.id;
    const restored = await tool.execute({ action: 'restore', trashId });
    assert.equal(restored.state.skills.some(skill => skill.name === 'via-tool'), true);

    const handler = createHttpHandler(fixture.hub, { timeoutMs: 5000 });
    const call = async (method, url, body) => {
      const chunks = [];
      let status = 200;
      const req = { method, url, async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)); } };
      const res = { writableEnded: false, writeHead(code) { status = code; }, end(text = '') { this.writableEnded = true; chunks.push(text); }, destroy() {} };
      await handler(req, res);
      return { status, json: JSON.parse(chunks.join('') || '{}') };
    };
    const created = await call('POST', '/skills-hub/api/add', { mode: 'create', name: 'via-http', description: '通过接口创建', instructions: '# HTTP' });
    assert.equal(created.status, 200);
    assert.equal(created.json.ok, true);
    assert.equal(created.json.name, 'via-http');
    const removed = await call('POST', '/skills-hub/api/uninstall', { name: 'via-http' });
    assert.equal(removed.status, 200);
    assert.equal(removed.json.trashEntry.name, 'via-http');
    const id = removed.json.trashEntry.id;
    const restoredHttp = await call('POST', '/skills-hub/api/restore', { id });
    assert.equal(restoredHttp.status, 200);
    assert.equal(restoredHttp.json.restored.name, 'via-http');
    const bad = await call('POST', '/skills-hub/api/restore', { id: 'not-here' });
    assert.equal(bad.status, 404);
    assert.equal(bad.json.error.code, 'trash_not_found');
  } finally {
    fixture.cleanup();
  }
});
