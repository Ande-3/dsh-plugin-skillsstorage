/**
 * Agent-facing `skills_hub` tool. It is intentionally a thin adapter over the
 * exact Host methods the browser page calls; there is no second operation
 * implementation or separate store here.
 */
import { SkillsHubError } from './errors.js';

const STATUS = {
  enabled: '启用中',
  'model-only': '仅模型可调用',
  'manual-only': '仅手动可调用',
  disabled: '已停用',
  unavailable: '不可调用',
};

function requireName(args) {
  if (typeof args.name !== 'string' || args.name.trim() === '') {
    throw new SkillsHubError('missing_name', 'this action requires `name` (the exact skill name from list)');
  }
  return args.name.trim();
}

function requireTrashId(args) {
  const id = typeof args.trashId === 'string' ? args.trashId.trim() : '';
  if (id === '') throw new SkillsHubError('missing_trash_id', 'this action requires `trashId` (the id of an entry in state.trash)');
  return id;
}

function filterState(state, args) {
  const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
  if (query === '') return state;
  return {
    ...state,
    skills: state.skills.filter(skill => [skill.name, skill.description, skill.whenToUse, skill.category, ...skill.tags, skill.note, skill.provider]
      .join('\n').toLowerCase().includes(query)),
  };
}

function lineFor(skill) {
  const flags = skill.favorite ? '[收藏]' : '';
  const group = skill.category !== '' ? `分组:${skill.category}` : '未分组';
  const tags = skill.tags.length > 0 ? ` 标签:${skill.tags.join(',')}` : '';
  const description = skill.description.replace(/\s+/g, ' ').slice(0, 150);
  return `- ${flags}[${STATUS[skill.status] ?? skill.status}] ${skill.name} | ${group}${tags} | ${skill.source}\n    ${description}`;
}

function render(args, value) {
  if (args.action === 'view') {
    const skill = value.detail;
    const lines = [
      `${skill.name} · ${STATUS[skill.status] ?? skill.status}${skill.disabledByHub ? '（可在 enable 时恢复）' : ''}`,
      `分组：${skill.category || '未分组'}　标签：${skill.tags.length > 0 ? skill.tags.join(', ') : '无'}${skill.favorite ? '　★ 已收藏' : ''}`,
      `来源：${skill.source} · ${skill.provider}${skill.path ? ` · ${skill.path}` : ''}`,
      `描述：${skill.description}`,
      ...(skill.whenToUse ? [`何时使用：${skill.whenToUse}`] : []),
      ...(skill.note ? [`备注：${skill.note}`] : []),
      '',
      'SKILL.md 正文：',
      skill.content.length > 6000 ? `${skill.content.slice(0, 6000)}\n…（已省略，完整正文请在收纳区详情页查看或直接打开文件）` : skill.content,
    ];
    return [{ type: 'text', text: lines.join('\n') }];
  }
  const state = value.state;
  if (args.action === 'organize') {
    const skill = state.skills.find(item => item.name === args.name);
    return [{
      type: 'text',
      text: `已保存「${args.name}」的整理信息。${skill ? `\n${lineFor(skill)}` : ''}\n可直接在侧边栏「技能」→「Skills 收纳区」查看。`,
    }];
  }
  if (args.action === 'enable' || args.action === 'disable') {
    const list = state.skills.filter(item => item.name === args.name);
    const lines = [
      args.action === 'disable' ? `已停用「${args.name}」：模型和 / 菜单都不再调用它，文件正文未改动。` : `已重新开启「${args.name}」，调用开关已恢复到停用前的设置。`,
      ...(value.warnings?.length > 0 ? value.warnings.map(warning => `注意：${warning}`) : []),
      ...(list.length > 0 ? [lineFor(list[0])] : []),
    ];
    return [{ type: 'text', text: lines.join('\n') }];
  }
  if (args.action === 'add') {
    const created = state.skills.find(item => item.name === value.name);
    return [{
      type: 'text',
      text: `${value.mode === 'import' ? '已导入并安装' : '已创建'}技能「${value.name}」：${value.path}${value.files?.length > 1 ? `（含 ${value.files.length - 1} 个附加文件）` : ''}${created ? `\n${lineFor(created)}` : ''}`,
    }];
  }
  if (args.action === 'uninstall') {
    const lines = [
      `已卸载「${value.trashEntry.name}」并移入收纳区回收站（条目 ${value.trashEntry.id}）。模型和 / 菜单将不再调用它。`,
      ...(value.warnings?.length > 0 ? value.warnings.map(warning => `注意：${warning}`) : []),
      '需要恢复时调用 skills_hub，action:"restore"，trashId:"' + value.trashEntry.id + '"；确认不再需要时可用 action:"purge" 彻底删除。',
    ];
    return [{ type: 'text', text: lines.join('\n') }];
  }
  if (args.action === 'restore') {
    const lines = [
      `已从回收站恢复「${value.restored.name}」，文件已回到原位置${value.restored.hasOrganization ? '，原有收藏/分组/标签/备注也已恢复' : ''}。`,
      ...(value.warnings?.length > 0 ? value.warnings.map(warning => `注意：${warning}`) : []),
    ];
    return [{ type: 'text', text: lines.join('\n') }];
  }
  if (args.action === 'purge') {
    return [{ type: 'text', text: `已彻底删除回收站条目 ${value.purged.id}（「${value.purged.name}」），无法恢复。` }];
  }
  const lines = [
    `Skills 收纳区：${state.stats.total} 个技能 · 模型可见 ${state.stats.modelVisible} · 已收藏 ${state.stats.favorites} · 分组 ${state.stats.categories} · 收纳区停用 ${state.stats.disabled} · 回收站 ${state.stats.trash ?? 0}`,
    ...(state.errors.length > 0 ? state.errors.map(error => `注意：${error}`) : []),
    ...(state.skills.length === 0 ? ['（没有匹配的技能）'] : state.skills.map(lineFor)),
    '',
    '可用动作：view（查看正文）、organize（收藏/分组/标签/备注）、enable / disable（仅本地用户技能）、add（新建/导入本地技能）、uninstall / restore / purge（卸载到回收站/恢复/彻底删除）、refresh。',
  ];
  return [{ type: 'text', text: lines.join('\n') }];
}

export function createSkillsHubTool(hub) {
  return {
    name: 'skills_hub',
    description:
      'Operate the Skills organizer (sidebar: 技能 / Skills). Use it to list skills across the global layer and every agent preset, inspect one SKILL.md body, and organize skills with favorite, category, tags, or note. ' +
      'enable/disable changes the native invocation switches of editable user-owned local skills only; built-in, plugin and project skills stay read-only and can still be organized. ' +
      'add creates a new local user skill (mode "create": name, description, instructions, optional whenToUse/modelInvocable/userInvocable) or imports one (mode "import": paste SKILL.md as content, or pass files with relative paths and utf8/base64 data). ' +
      'uninstall moves an editable local user skill to the organizer trash; restore recovers it by trashId; purge permanently deletes a trash entry. ' +
      'Actions: list (optional query), view (requires name), organize, enable, disable, refresh, add, uninstall, restore, purge.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['list', 'view', 'organize', 'enable', 'disable', 'refresh', 'add', 'uninstall', 'restore', 'purge'], description: 'Operation to perform.' },
        name: { type: 'string', description: 'Exact kebab-case skill name from list; required for view, organize, enable, disable and uninstall; for add mode create it is the new skill name.' },
        query: { type: 'string', description: 'For list: case-insensitive text filter over name, description, category, tags and note.' },
        favorite: { type: 'boolean', description: 'For organize: true adds to favorites, false removes it.' },
        category: { type: 'string', description: 'For organize: category name; an empty string removes the category.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'For organize: complete replacement tag list, e.g. ["办公","文档"]; [] clears tags.' },
        note: { type: 'string', description: 'For organize: personal note, max 1000 characters; empty string clears it.' },
        mode: { type: 'string', enum: ['create', 'import'], description: 'For add: create a guided skill (default) or import existing SKILL.md content/files.' },
        description: { type: 'string', description: 'For add mode create: required short description that tells the model when the skill applies.' },
        whenToUse: { type: 'string', description: 'For add mode create: optional guidance on when to use the skill.' },
        instructions: { type: 'string', description: 'For add mode create: required Markdown body of the skill (max 400000 characters).' },
        modelInvocable: { type: 'boolean', description: 'For add mode create: allow the model to discover/load the skill (default true).' },
        userInvocable: { type: 'boolean', description: 'For add mode create: allow manual /name invocation (default true).' },
        content: { type: 'string', description: 'For add mode import: complete SKILL.md text with YAML frontmatter containing name and description.' },
        files: {
          type: 'array',
          description: 'For add mode import: a skill folder as files with relative paths; must include SKILL.md at the root. At most 200 files and 8 MiB raw total.',
          items: {
            type: 'object', additionalProperties: false, required: ['path', 'data'],
            properties: {
              path: { type: 'string', description: 'Relative path such as SKILL.md or references/guide.md.' },
              encoding: { type: 'string', enum: ['utf8', 'base64'], description: 'Defaults to utf8.' },
              data: { type: 'string', description: 'File text or base64 data.' },
            },
          },
        },
        trashId: { type: 'string', description: 'For restore / purge: id of an entry returned in state.trash.' },
      },
    },
    timeoutMs: 40000,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render,
    },
    async execute(args) {
      const action = String(args?.action ?? '');
      if (action === 'list') return { action, state: filterState(await hub.getState(), args) };
      if (action === 'refresh') return { action, state: await hub.getState() };
      if (action === 'view') return { action, detail: await hub.getDetail(requireName(args)) };
      if (action === 'enable' || action === 'disable') {
        const name = requireName(args);
        const result = await hub.setEnabled(name, action === 'enable');
        return { action, name, ...result };
      }
      if (action === 'organize') {
        const name = requireName(args);
        const patch = {};
        for (const key of ['favorite', 'category', 'tags', 'note']) {
          if (Object.prototype.hasOwnProperty.call(args, key)) patch[key] = args[key];
        }
        return { action, name, state: await hub.organize(name, patch) };
      }
      if (action === 'add') {
        const input = { mode: args.mode === 'import' ? 'import' : 'create' };
        for (const key of ['name', 'description', 'whenToUse', 'instructions', 'modelInvocable', 'userInvocable', 'content', 'files']) {
          if (Object.prototype.hasOwnProperty.call(args, key)) input[key] = args[key];
        }
        const result = await hub.addSkill(input);
        return { action, ...result };
      }
      if (action === 'uninstall') {
        const name = requireName(args);
        const result = await hub.uninstallSkill(name);
        return { action, name, ...result };
      }
      if (action === 'restore') {
        const result = await hub.restoreTrash(requireTrashId(args));
        return { action, ...result };
      }
      if (action === 'purge') {
        const result = await hub.purgeTrash(requireTrashId(args));
        return { action, ...result };
      }
      throw new SkillsHubError('unknown_action', `unknown action "${action}"; expected list, view, organize, enable, disable, refresh, add, uninstall, restore or purge`);
    },
  };
}
