/**
 * Run with the bundled Node: node --test test/core.test.mjs
 * All writes happen under a throwaway temp directory.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createHubStore, defaultStatePath, validateOrganizationPatch } from '../lib/album.js';
import { SkillsHubError } from '../lib/errors.js';
import {
  disableInvocationInText,
  readInvocationFlags,
  restoreInvocationInText,
} from '../lib/frontmatter.js';
import { aggregateState, createSkillsHub, EDITABLE_SOURCES } from '../lib/hub.js';
import { createHttpHandler } from '../lib/http.js';
import { createSkillsHubTool } from '../lib/tool.js';

const original = '\uFEFF---\r\nname: demo-skill\r\ndescription: "演示技能"\r\nmetadata:\r\n  user-invocable: false\r\n  disable-model-invocation: false\r\n# 保留这条注释\r\n---\r\n\r\n# 正文\r\n\r\n不要改我。\r\n';

test('frontmatter: 停用只改原生调用开关，并可逐字节恢复', () => {
  const patched = disableInvocationInText(original);
  assert.equal(patched.text.startsWith('\uFEFF---\r\n'), true);
  assert.equal(patched.text.includes('\r\n'), true);
  assert.equal(patched.text.includes('name: demo-skill\r\n'), true);
  assert.equal(patched.text.includes('  user-invocable: false\r\n'), true, 'nested metadata untouched');
  assert.equal(patched.text.includes('# 保留这条注释\r\n'), true);
  assert.deepEqual(readInvocationFlags(patched.text), { modelDisabled: true, userInvocable: false });
  assert.equal(patched.originals['disable-model-invocation'].present, false);
  assert.equal(patched.originals['user-invocable'].present, false);

  const restored = restoreInvocationInText(patched.text, patched.originals);
  assert.equal(restored.skipped, false);
  assert.equal(restored.text, original, 'BOM, CRLF, body and spacing are byte-identical');
});

test('frontmatter: 原有布尔值、注释和行尾风格原样还原', () => {
  const source = '---\nname: demo\ndisable-model-invocation: false # author setting\nuser-invocable: yes\n---\n\n# Body';
  const patched = disableInvocationInText(source);
  assert.deepEqual(readInvocationFlags(patched.text), { modelDisabled: true, userInvocable: false });
  assert.equal(patched.text.includes('disable-model-invocation: true\n'), true);
  const restored = restoreInvocationInText(patched.text, patched.originals);
  assert.equal(restored.skipped, false);
  assert.equal(restored.text, source);
});

test('frontmatter: 手动修改后的开关不会被恢复覆盖', () => {
  const patched = disableInvocationInText(original);
  const manual = patched.text.replace('disable-model-invocation: true', 'disable-model-invocation: false');
  const result = restoreInvocationInText(manual, patched.originals);
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'changed_since_disable');
  assert.equal(result.text, manual);
});

test('frontmatter: 无有效 frontmatter 时明确拒绝', () => {
  assert.throws(() => disableInvocationInText('# no frontmatter'), (error) => error instanceof SkillsHubError && error.code === 'invalid_frontmatter');
});

test('album: 校验字段并持久化整理结果', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-skills-hub-album-'));
  try {
    const path = join(dir, 'nested', 'state.json');
    const store = createHubStore({ path });
    assert.deepEqual(store.allSkills(), {});
    const clean = validateOrganizationPatch({ favorite: true, category: '  办公  ', tags: [' #文档 ', '整理', '整理', ''], note: '  周报用  ' });
    assert.deepEqual(clean, { favorite: true, category: '办公', tags: ['文档', '整理'], note: '周报用' });
    store.updateOrganization('office', clean);
    const reopened = createHubStore({ path });
    assert.equal(reopened.getSkill('office').favorite, true);
    assert.equal(reopened.getSkill('office').category, '办公');
    assert.deepEqual(reopened.getSkill('office').tags, ['文档', '整理']);
    assert.equal(readFileSync(path, 'utf8').includes('周报用'), true);
    assert.throws(() => validateOrganizationPatch({ favorite: 'yes' }), /favorite/);
    assert.throws(() => validateOrganizationPatch({ tags: 'x' }), /tags/);
    assert.throws(() => validateOrganizationPatch({ note: 'x'.repeat(1001) }), /note/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('album: 默认状态文件位于 DSH_HOME/data/skills-hub', () => {
  const path = defaultStatePath({ DSH_HOME: 'C:\\temp\\dsh-home' });
  assert.equal(path.endsWith(join('data', 'skills-hub', 'state.json')), true);
  assert.equal(path.startsWith('C:\\temp\\dsh-home'), true);
});

test('aggregate: 合并全局与各预设作用域，同名技能只显示一张卡片', () => {
  const state = aggregateState({
    observations: [
      { id: null, complete: true, skills: [
        { name: 'local-note', description: '本地笔记', source: 'user-dsh', provider: 'filesystem', path: 'C:\\fake\\local-note\\SKILL.md', invocation: { modelInvocable: true, userInvocable: true } },
      ] },
      { id: 'standard', complete: true, skills: [
        { name: 'local-note', description: '本地笔记', source: 'user-dsh', provider: 'filesystem', path: 'C:\\fake\\local-note\\SKILL.md', invocation: { modelInvocable: true, userInvocable: true } },
        { name: 'office', description: 'Office 工作流', source: 'runtime', provider: 'office', invocation: { modelInvocable: true, userInvocable: true } },
      ] },
      { id: 'chat', complete: true, skills: [] },
    ],
    presets: [{ id: 'standard', name: '标准模式' }, { id: 'chat', name: '聊天模式' }],
    album: { office: { favorite: true, category: '办公', tags: ['文档'], note: '常用', updatedAt: 12 } },
  });
  assert.equal(state.complete, true);
  assert.equal(state.skills.length, 2);
  const office = state.skills.find(skill => skill.name === 'office');
  assert.equal(office.favorite, true);
  assert.equal(office.category, '办公');
  assert.equal(office.canToggle, false);
  assert.equal(office.toggleBlockedReason, 'read_only');
  assert.deepEqual(office.scopes, ['standard']);
  assert.equal(state.stats.favorites, 1);
  assert.deepEqual(state.categories, [{ name: '办公', count: 1 }]);
  const local = state.skills.find(skill => skill.name === 'local-note');
  assert.deepEqual(local.scopes, ['global', 'standard']);
});

test('hub: 家目录被误判为 project-dsh 的用户技能仍可启停并显示为本地技能', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-skills-hub-home-'));
  const previousHome = process.env.DSH_HOME;
  try {
    const fakeHome = join(dir, 'home');
    const fakeDshHome = join(fakeHome, '.dsh');
    const file = join(fakeDshHome, 'skills', 'home-skill', 'SKILL.md');
    mkdirSync(join(fakeDshHome, 'skills', 'home-skill'), { recursive: true });
    writeFileSync(file, original, 'utf8');
    process.env.DSH_HOME = fakeDshHome;
    const summary = () => ({
      name: 'home-skill', description: '主目录里的用户技能', source: 'project-dsh', provider: 'filesystem', path: file,
      invocation: flagsOf(readFileSync(file, 'utf8')),
    });
    const skills = {
      async snapshot(options = {}) { return { skills: options.scope === undefined ? [summary()] : [summary()], complete: true }; },
      async get() { return undefined; },
    };
    const ctx = {
      skills,
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: fakeHome };
        return undefined;
      },
    };
    const hub = createSkillsHub(ctx, { dataFile: join(dir, 'state.json'), refreshTimeoutMs: 800 });
    const state = await hub.getState();
    const skill = state.skills.find(entry => entry.name === 'home-skill');
    assert.equal(skill.source, 'user-dsh', 'canonical user root corrects the provider label');
    assert.equal(skill.origin, 'local');
    assert.equal(skill.canToggle, true);
    const result = await hub.setEnabled('home-skill', false);
    assert.equal(result.state.skills.find(entry => entry.name === 'home-skill').status, 'disabled');
    assert.equal(result.state.skills.find(entry => entry.name === 'home-skill').canToggle, true);
    const restored = await hub.setEnabled('home-skill', true);
    assert.equal(restored.state.skills.find(entry => entry.name === 'home-skill').status, 'enabled');
    assert.equal(readFileSync(file, 'utf8'), original);
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previousHome;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hub: 优先使用最近活跃的工作区，并覆盖全部已登记工作区', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-skills-hub-workspaces-'));
  try {
    const oldProject = join(dir, 'old-project');
    const activeProject = join(dir, 'active-project');
    mkdirSync(oldProject, { recursive: true });
    mkdirSync(activeProject, { recursive: true });
    const calls = [];
    const skills = {
      async snapshot(options = {}) {
        calls.push({ scope: options.scope === undefined ? null : options.scope.presetId, cwd: options.cwd });
        if (options.scope === undefined) return { skills: [], complete: true };
        if (options.scope.presetId !== 'standard') return { skills: [], complete: true };
        const name = options.cwd === activeProject ? 'active-project-skill' : options.cwd === oldProject ? 'old-project-skill' : null;
        return {
          complete: true,
          skills: name === null ? [] : [{ name, description: '项目技能', source: 'project-dsh', provider: 'filesystem', path: join(options.cwd, '.dsh', 'skills', name, 'SKILL.md'), invocation: { modelInvocable: true, userInvocable: true } }],
        };
      },
      async get() { return undefined; },
    };
    const ctx = {
      skills,
      get(name) {
        if (name === 'agentPresets') return { async list() { return [{ id: 'standard' }]; }, async acquireScope(id) { return { key: { presetId: id }, async [Symbol.asyncDispose]() {} }; } };
        if (name === 'workspaceRegistry') return { list() { return [{ path: oldProject, updatedAt: '2025-01-01T00:00:00Z' }, { path: activeProject, updatedAt: '2026-12-19T12:00:00Z' }]; } };
        if (name === 'workingDirectory') return { defaultDirectory: dir };
        return undefined;
      },
    };
    const hub = createSkillsHub(ctx, { dataFile: join(dir, 'state.json') });
    const state = await hub.getState();
    assert.equal(state.cwd, activeProject, 'most recently updated workspace is the primary cwd');
    assert.deepEqual(state.skills.map(skill => skill.name), ['active-project-skill', 'old-project-skill']);
    assert.equal(state.skills.every(skill => skill.origin === 'project' && skill.canToggle === false), true);
    assert.deepEqual(calls.slice(0, 2).map(call => call.cwd), [activeProject, oldProject], 'every registered workspace is scanned');
    await assert.rejects(() => hub.setEnabled('active-project-skill', false), (error) => error instanceof SkillsHubError && error.code === 'not_toggleable');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── Host service integration over a fake registry and real temp files ──────

function flagsOf(text) {
  const value = readInvocationFlags(text);
  if (value === undefined) return { modelInvocable: true, userInvocable: true };
  return {
    modelInvocable: value.modelDisabled !== true,
    userInvocable: value.userInvocable !== false,
  };
}

function makeFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-skills-hub-'));
  const userFile = join(dir, 'skills', 'my-note', 'SKILL.md');
  mkdirSync(join(dir, 'skills', 'my-note'), { recursive: true });
  writeFileSync(userFile, original, 'utf8');
  const statePath = join(dir, 'state.json');
  const readSummary = () => ({
    name: 'my-note', description: '我的笔记技能', whenToUse: '整理会议记录', source: 'user-dsh', provider: 'filesystem', path: userFile,
    invocation: flagsOf(readFileSync(userFile, 'utf8')),
  });
  const builtin = { name: 'office', description: 'Office 工作流', source: 'runtime', provider: 'office', invocation: { modelInvocable: true, userInvocable: true } };
  const skills = {
    async snapshot(options = {}) {
      if (options.scope !== undefined) {
        if (options.scope.presetId === 'standard') return { skills: [readSummary(), builtin], complete: true };
        if (options.scope.presetId === 'chat') return { skills: [builtin], complete: true };
        return { skills: [], complete: true };
      }
      return { skills: [], complete: true }; // deliberately empty global layer: preset skills still must appear
    },
    async get(name, options = {}) {
      if (name !== 'my-note') return undefined;
      return { ...readSummary(), content: readFileSync(userFile, 'utf8') };
    },
  };
  const services = {
    skills,
    agentPresets: {
      async list() { return [{ id: 'standard', name: '标准模式' }, { id: 'chat', name: '聊天模式' }]; },
      async acquireScope(id) { return { key: { presetId: id }, async [Symbol.asyncDispose]() {} }; },
    },
    workingDirectory: { defaultDirectory: dir },
  };
  const ctx = { skills, get(name) { return services[name]; } };
  const hub = createSkillsHub(ctx, { dataFile: statePath, refreshTimeoutMs: 800 });
  return { dir, userFile, statePath, hub };
}

test('hub: 空全局层时仍读取预设作用域中的技能', async () => {
  const fixture = makeFixture();
  try {
    const state = await fixture.hub.getState();
    assert.equal(state.skills.length, 2);
    assert.equal(state.skills.some(skill => skill.name === 'office'), true);
    assert.equal(state.skills.find(skill => skill.name === 'my-note').canToggle, true);
    assert.equal(state.errors.length, 0);
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});

test('hub: 停用再启用可逆，只改开关并写入整理数据', async () => {
  const fixture = makeFixture();
  try {
    const originalBytes = readFileSync(fixture.userFile, 'utf8');
    const disabled = await fixture.hub.setEnabled('my-note', false);
    const off = disabled.state.skills.find(skill => skill.name === 'my-note');
    assert.equal(off.status, 'disabled');
    assert.equal(off.disabledByHub, true);
    assert.equal(off.invocation.modelInvocable, false);
    assert.equal(off.invocation.userInvocable, false);
    assert.equal(off.canToggle, true);
    assert.equal(JSON.parse(readFileSync(fixture.statePath, 'utf8')).skills['my-note'].disabled.paths.length, 1);
    assert.notEqual(readFileSync(fixture.userFile, 'utf8'), originalBytes);

    const organized = await fixture.hub.organize('my-note', { favorite: true, category: '会议', tags: ['纪要'], note: '先看这个' });
    assert.equal(organized.skills.find(skill => skill.name === 'my-note').status, 'disabled');
    assert.equal(organized.skills.find(skill => skill.name === 'my-note').favorite, true);

    const enabled = await fixture.hub.setEnabled('my-note', true);
    const on = enabled.state.skills.find(skill => skill.name === 'my-note');
    assert.equal(on.status, 'enabled');
    assert.equal(on.disabledByHub, false);
    assert.equal(on.favorite, true, 'organization survives a toggle');
    assert.equal(readFileSync(fixture.userFile, 'utf8'), originalBytes, 'file restored byte-identically');
    assert.equal(JSON.parse(readFileSync(fixture.statePath, 'utf8')).skills['my-note'].disabled, undefined);
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});

test('hub: 内置只读技能可整理、不可启停', async () => {
  const fixture = makeFixture();
  try {
    const organized = await fixture.hub.organize('office', { favorite: true, category: '办公', tags: ['文档'], note: '常用' });
    assert.equal(organized.skills.find(skill => skill.name === 'office').favorite, true);
    await assert.rejects(() => fixture.hub.setEnabled('office', false), (error) => error instanceof SkillsHubError && error.code === 'not_toggleable' && error.status === 409);
    assert.equal(EDITABLE_SOURCES.has('runtime'), false);
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});

test('hub + tool: 同一操作面可列出、查看并整理', async () => {
  const fixture = makeFixture();
  try {
    const tool = createSkillsHubTool(fixture.hub);
    const listed = await tool.execute({ action: 'list' });
    assert.equal(listed.state.skills.length, 2);
    const filtered = await tool.execute({ action: 'list', query: '会议' });
    assert.deepEqual(filtered.state.skills.map(skill => skill.name), ['my-note']);
    const viewed = await tool.execute({ action: 'view', name: 'my-note' });
    assert.equal(viewed.detail.content.includes('# 正文'), true);
    const rendered = tool.output.render({ action: 'view', name: 'my-note' }, viewed)[0].text;
    assert.equal(rendered.includes('SKILL.md 正文'), true);
    const saved = await tool.execute({ action: 'organize', name: 'my-note', favorite: true, tags: ['会议'] });
    assert.equal(saved.state.skills.find(skill => skill.name === 'my-note').favorite, true);
    await assert.rejects(() => tool.execute({ action: 'organize', name: 'missing', favorite: true }), /未找到技能/);
    const disabled = await tool.execute({ action: 'disable', name: 'my-note' });
    assert.equal(disabled.state.skills.find(skill => skill.name === 'my-note').status, 'disabled');
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});

test('http: JSON 路由与错误码', async () => {
  const fixture = makeFixture();
  try {
    const handler = createHttpHandler(fixture.hub, { timeoutMs: 5000 });
    const call = async (method, url, body) => {
      const chunks = [];
      let status = 200;
      let headers = {};
      const req = {
        method, url,
        async *[Symbol.asyncIterator]() {
          if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
        },
      };
      const res = {
        writableEnded: false,
        writeHead(code, h) { status = code; headers = h; },
        end(text = '') { this.writableEnded = true; chunks.push(text); },
        destroy() {},
      };
      await handler(req, res);
      return { status, headers, json: JSON.parse(chunks.join('') || '{}') };
    };
    const state = await call('GET', '/skills-hub/api/state');
    assert.equal(state.status, 200);
    assert.equal(state.json.ok, true);
    assert.equal(state.json.state.skills.length, 2);

    const saved = await call('POST', '/skills-hub/api/organize', { name: 'office', favorite: true, category: '办公', tags: ['#文档'], note: '常用' });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.state.skills.find(skill => skill.name === 'office').category, '办公');

    const toggled = await call('POST', '/skills-hub/api/toggle', { name: 'my-note', enabled: false });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.json.state.skills.find(skill => skill.name === 'my-note').status, 'disabled');

    const readonly = await call('POST', '/skills-hub/api/toggle', { name: 'office', enabled: false });
    assert.equal(readonly.status, 409);
    assert.equal(readonly.json.ok, false);
    assert.equal(readonly.json.error.code, 'not_toggleable');

    const detail = await call('GET', '/skills-hub/api/detail?name=my-note');
    assert.equal(detail.status, 200);
    assert.equal(detail.json.skill.content.includes('# 正文'), true);

    const bad = await call('POST', '/skills-hub/api/organize', '{bad json');
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error.code, 'invalid_json');

    const missing = await call('GET', '/skills-hub/api/nope');
    assert.equal(missing.status, 404);
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});
