/**
 * dsh-skills-hub — browser half.
 *
 * A sidebar "技能" / "Skills" entry opens a global main panel. The module is a
 * lazy `window.__ModuleLoader__.load` factory (React comes from the Host module
 * table); it imports no Harness Client package and touches only theme tokens.
 * All reads and writes go to the Host half's same-origin `/skills-hub/api`
 * routes, which share their methods with the `skills_hub` agent tool.
 */
window.__ModuleLoader__.load({
  id: 'dsh-skills-hub',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useMemo, useCallback } = React;

    const PANEL_ID = 'skills-hub';
    const NS = 'dsh-skills-hub';
    const API = '/skills-hub/api';

    /* -------------------------------------------------------------- locale */

    const STRINGS = {
      zh: {
        'sidebar.label': '技能',
        'page.title': 'Skills 收纳区',
        'page.intro': '把散落在本地、项目和各模式里的技能收进同一处。收藏、分组、贴标签，或者停用不再需要的本地技能。',
        'page.refresh': '刷新',
        'page.refreshing': '刷新中…',
        'page.loading': '正在读取技能…',
        'page.loadError': '读取技能失败：{error}',
        'page.retry': '重试',
        'page.incomplete': '部分技能来源暂时无法读取，当前列表可能不完整。',
        'page.partialRefresh': '刷新失败：{error}',
        'stat.total': '全部技能',
        'stat.visible': '模型可见',
        'stat.favorites': '已收藏',
        'stat.categories': '个分组',
        'stat.disabled': '已停用',
        'search.label': '搜索技能',
        'search.placeholder': '搜索名称、描述、标签或备注…',
        'search.clear': '清除搜索',
        'results.count': '显示 {shown} / {total} 个',
        'rail.views': '视图',
        'rail.categories': '分组',
        'rail.sources': '来源',
        'view.all': '全部技能',
        'view.favorite': '我的收藏',
        'view.available': '当前可用',
        'view.disabled': '已停用',
        'view.toggleable': '可启停',
        'category.uncategorized': '未分组',
        'origin.local': '我的技能',
        'origin.project': '项目技能',
        'origin.builtin': '内置 / 插件',
        'origin.other': '其他来源',
        'origin.all': '全部来源',
        'filter.clear': '清除筛选',
        'list.empty.title': '还没有发现技能',
        'list.empty.body': '把技能放到 ~/.dsh/skills 或 ~/.agents/skills 后点刷新；项目技能放在 .dsh/skills 或 .agents/skills。',
        'list.noMatch.title': '没有符合条件的技能',
        'list.noMatch.body': '换个关键词或放宽筛选条件试试。',
        'list.noMatch.reset': '重置筛选',
        'list.noFavorites.title': '还没有收藏任何技能',
        'list.noFavorites.body': '点击技能卡片右上角的星标，或在技能详情里点「加入收藏」，常看的技能就会出现在这里。',
        'list.noDisabled.title': '收纳区里没有停用的技能',
        'list.noDisabled.body': '在本地技能的详情页或卡片底部关闭开关，它就会收进这里，随时可以重新开启。',
        'empty.browseAll': '浏览全部技能',
        'card.favoriteAdd': '收藏 {name}',
        'card.favoriteRemove': '取消收藏 {name}',
        'card.detail': '查看详情',
        'card.unnamed': '未分组',
        'card.moreTags': '+{count}',
        'toggle.aria': '启用 {name}',
        'status.enabled': '启用中',
        'status.model-only': '仅模型可调用',
        'status.manual-only': '仅手动调用',
        'status.disabled': '已停用',
        'status.unavailable': '不可调用',
        'detail.back': '返回技能库',
        'detail.description': '技能说明',
        'detail.noDescription': '这个技能没有填写描述。',
        'detail.whenToUse': '何时使用',
        'detail.availability': '可用与启停',
        'detail.modelInvocation': '模型调用',
        'detail.userInvocation': '手动 / 调用',
        'detail.on': '开启',
        'detail.off': '关闭',
        'detail.scopes': '可用范围',
        'detail.scopesGlobal': '全局（所有模式可用）',
        'detail.scopesAll': '全部模式',
        'detail.source': '来源',
        'detail.sourceValue.user-dsh': '用户目录 ~/.dsh/skills',
        'detail.sourceValue.user-agents': '共享目录 ~/.agents/skills',
        'detail.sourceValue.custom': '自定义技能目录',
        'detail.sourceValue.project-dsh': '项目 .dsh/skills',
        'detail.sourceValue.project-agents': '项目 .agents/skills',
        'detail.sourceValue.bundled': 'DSH 或上游内置',
        'detail.sourceValue.runtime': '插件运行时提供',
        'detail.provider': '提供方',
        'detail.path': '技能文件',
        'detail.noPath': '由插件在内存中提供，没有独立文件',
        'detail.copyPath': '复制路径',
        'detail.copied': '已复制',
        'detail.enableLabel': '启用这个技能',
        'detail.switchLabel': '调用开关',
        'detail.enableHint': '停用后，模型目录和 / 技能菜单都不再显示它。只改写 SKILL.md 的调用开关，不改正文，也不卸载来源，随时可以重新开启。',
        'detail.disabledHint': '这个技能目前由收纳区停用。重新开启会把 SKILL.md 的调用开关恢复到停用前的设置。',
        'detail.readonly.project': '项目技能随仓库管理，这里是只读的；仍可在右侧做整理记录。',
        'detail.readonly.readonly': '这是内置或插件提供的只读技能，不能在这里启停；仍可收藏、分组、贴标签和写备注。',
        'detail.readonly.partially_read_only': '同名技能还由只读来源提供，停用本地文件也无法在所有模式下隐藏它，因此这里的启停保持只读；你仍然可以整理记录。',
        'detail.readonly.author_disabled': '这个技能已被作者关闭全部调用开关，收纳区不会擅自覆盖作者的设置。',
        'detail.leaveWarning': '还有未保存的整理修改。离开将丢失这些内容。',
        'detail.leaveStay': '继续编辑',
        'detail.leaveDiscard': '放弃修改并返回',
        'detail.body': '技能正文',
        'detail.bodyLoading': '正在读取技能正文…',
        'detail.bodyError': '正文读取失败：{error}',
        'detail.refreshBody': '刷新正文',
        'detail.truncated': '正文较长，这里只显示前 {total} 个字符的一部分。',
        'detail.bodySource': '来自 {scope} 作用域',
        'detail.organize': '我的整理',
        'detail.organizeHint': '只保存在本机，不会改动技能正文。',
        'detail.favorite': '收藏',
        'detail.favoriteAdd': '加入收藏',
        'detail.favoriteRemove': '已收藏，点击取消',
        'detail.category': '分组',
        'detail.categoryPlaceholder': '例如：办公、开发、内容创作',
        'detail.categoryPresets': '已有分组',
        'detail.tags': '标签',
        'detail.tagsPlaceholder': '用逗号分隔，例如：文档, 周报',
        'detail.tagsPresets': '常用标签',
        'detail.tagCount': '{count} / {max} 个标签（每个最多 24 字符）',
        'detail.tagsTooMany': '标签太多了：最多 {max} 个。请合并或删掉一些再保存。',
        'detail.tagTooLong': '每个标签最多 {max} 个字符，请缩短后再保存。',
        'detail.note': '备注',
        'detail.notePlaceholder': '记下适用场景、使用心得或注意事项…',
        'detail.save': '保存整理',
        'detail.saving': '保存中…',
        'detail.reset': '撤销修改',
        'detail.unsaved': '有未保存的修改',
        'detail.saved': '已是最新',
        'detail.noteCount': '{count} / 1000',
        'notice.saved': '已保存「{name}」的整理信息。',
        'notice.saveFailed': '保存「{name}」失败：{error}',
        'notice.enabled': '已开启「{name}」，调用开关已恢复到停用前的设置。',
        'notice.disabled': '已停用「{name}」，模型和 / 菜单不再调用它，正文未改动。',
        'notice.toggleFailed': '切换「{name}」失败：{error}',
        'notice.dismiss': '关闭提示',
        'error.invalid_tags': '标签不符合要求：最多 12 个，每个最多 24 个字符，且不能包含换行或逗号。',
        'error.invalid_category': '分组名称需为单行文字，且不超过 40 个字符。',
        'error.invalid_note': '备注需为文字，且不超过 1000 个字符。',
        'error.invalid_favorite': '收藏状态只能是开启或关闭。',
        'error.invalid_patch': '没有可保存的整理内容。',
        'error.payload_too_large': '提交的内容太大了，请缩短后再试。',
        'scope.global': '全局',
        'add.open': '添加技能',
        'add.title': '添加技能',
        'add.intro': '新建一个只属于你的本地技能，或导入现有的 SKILL.md / 技能文件夹。安装位置：~/.dsh/skills。',
        'add.tab.create': '新建技能',
        'add.tab.import': '导入现有技能',
        'add.name': '技能名称',
        'add.namePlaceholder': '例如：weekly-report',
        'add.nameHint': '只能使用小写字母、数字和连字符（kebab-case），最长 100 个字符。',
        'add.description': '描述',
        'add.descriptionPlaceholder': '告诉模型这个技能能做什么、什么时候该调用它。',
        'add.whenToUse': '何时使用（可选）',
        'add.whenToUsePlaceholder': '例如：当用户要求整理周报时',
        'add.instructions': '技能正文（Markdown）',
        'add.instructionsPlaceholder': '写下模型加载技能后要遵循的步骤、规则或示例。例如：\n\n# 工作流程\n\n1. 收集输入\n2. 按清单处理\n3. 输出结果',
        'add.invocation': '调用方式',
        'add.modelInvocable': '允许模型自动发现并加载',
        'add.userInvocable': '允许通过 / 菜单手动调用',
        'add.create': '创建技能',
        'add.creating': '正在创建…',
        'add.importIntro': '导入的 frontmatter 必须包含合法的 name 和 description；SKILL.md 正文与其他文件会原样保存。',
        'add.importPaste': '粘贴 SKILL.md 内容',
        'add.importPastePlaceholder': '---\nname: my-skill\ndescription: 这个技能用来…\n---\n\n# 正文…',
        'add.or': '或者',
        'add.pickMd': '选择 SKILL.md 文件',
        'add.pickFolder': '选择整个技能文件夹',
        'add.fileChosen': '已选择：{name}（{size}）',
        'add.folderChosen': '已选择 {count} 个文件，共 {size}；将按相对路径原样导入。',
        'add.clearSelection': '移除',
        'add.import': '导入并安装',
        'add.importing': '正在导入…',
        'add.pasteHint': '单文件导入只保存 SKILL.md；如果技能依赖脚本、模板或参考资料，请使用「选择整个技能文件夹」。',
        'add.sizeLimit': '单个文件最多 4 MiB，文件夹合计最多 8 MiB、200 个文件。',
        'add.errorEmpty': '请填写名称、描述和技能正文。',
        'add.errorImportEmpty': '请先粘贴 SKILL.md 内容，或选择一个文件 / 文件夹。',
        'add.errorTooLarge': '所选文件夹超过限制（最多 200 个文件、8 MiB）。',
        'add.errorFolder': '读取文件夹失败：{error}',
        'error.name_taken': '已有同名技能或同名目录，请换一个名称；没有覆盖任何文件。',
        'error.invalid_name': '技能名称只能由小写字母、数字和单个连字符组成，例如 my-first-skill，最长 100 个字符。',
        'error.invalid_description': '请填写不超过 4000 个字符的技能描述。',
        'error.invalid_when_to_use': '「何时使用」不能超过 2000 个字符。',
        'error.invalid_instructions': '请填写不超过 400000 个字符的技能正文。',
        'error.invalid_invocation': '调用方式设置不正确。',
        'error.invalid_frontmatter': 'SKILL.md 缺少以 --- 包围的 YAML frontmatter。',
        'error.invalid_content': 'SKILL.md 内容不能为空。',
        'error.invalid_files': '导入的文件不符合要求：需要根目录 SKILL.md，且只能使用相对路径。',
        'error.invalid_skill': 'DSH 未能识别这个技能。请检查 frontmatter、name、description 和调用开关是否合法；安装已撤销。',
        'error.not_deletable': '这个技能不能在这里卸载：只有本地用户技能可以卸载，内置、插件和项目技能保持只读。',
        'error.name_in_use': '当前已有同名技能或原位置已有文件，恢复已取消，没有覆盖任何内容。',
        'error.trash_not_found': '回收站里没有这个条目，可能已被恢复或彻底删除。',
        'notice.added': '已添加技能「{name}」，现在可以查看或继续整理。',
        'notice.uninstalled': '已卸载「{name}」并移入回收站，可随时从回收站恢复。',
        'notice.uninstallFailed': '卸载「{name}」失败：{error}',
        'notice.restored': '已从回收站恢复「{name}」。',
        'notice.restoreFailed': '恢复「{name}」失败：{error}',
        'notice.purged': '已彻底删除「{name}」的回收站备份，无法恢复。',
        'notice.purgeFailed': '彻底删除「{name}」失败：{error}',
        'detail.uninstall': '卸载这个技能',
        'detail.uninstallHint': '从磁盘移除并放进收纳区回收站，可随时恢复。',
        'detail.uninstallConfirmTitle': '确认卸载「{name}」？',
        'detail.uninstallConfirmBody': '技能会从 ~/.dsh/skills 移除，模型和 / 菜单将看不到它。文件与整理信息会保存在收纳区回收站，之后可以恢复。',
        'detail.uninstallCancel': '取消',
        'detail.uninstallConfirm': '确认卸载',
        'detail.uninstalling': '正在卸载…',
        'view.trash': '回收站',
        'trash.title': '回收站',
        'trash.intro': '卸载的技能会先放在这里。备份保存在本机收纳区数据目录，恢复或彻底删除前不会动它。',
        'trash.emptyTitle': '回收站是空的',
        'trash.emptyBody': '从本地技能详情页卸载的技能会出现在这里，可以一键恢复。',
        'trash.deletedAt': '卸载于 {time}',
        'trash.originalPath': '原位置',
        'trash.restore': '恢复技能',
        'trash.restoring': '恢复中…',
        'trash.purge': '彻底删除',
        'trash.purgeConfirmTitle': '彻底删除「{name}」的备份？',
        'trash.purgeConfirmBody': '此操作不可撤销，删除后无法从收纳区恢复。',
        'trash.purgeCancel': '取消',
        'trash.purgeConfirm': '确认彻底删除',
        'trash.purging': '删除中…',
        'preset.standard': '标准模式',
        'preset.chat': '聊天模式',
        'preset.ptc': 'PTC 模式',
        'preset.minimal': '精简模式',
        'preset.cordis': '创造模式',
        'empty.title': '暂时读不到技能',
        'empty.body': '确认 dsh-skills-hub 已启用并刷新重试。',
      },
      en: {
        'sidebar.label': 'Skills',
        'page.title': 'Skills organizer',
        'page.intro': 'Bring skills from your folders, projects and modes together. Favorite them, group them, tag them, or switch off a local skill you no longer need.',
        'page.refresh': 'Refresh',
        'page.refreshing': 'Refreshing…',
        'page.loading': 'Reading skills…',
        'page.loadError': 'Could not read skills: {error}',
        'page.retry': 'Retry',
        'page.incomplete': 'Some skill sources could not be read; this list may be incomplete.',
        'page.partialRefresh': 'Refresh failed: {error}',
        'stat.total': 'All skills',
        'stat.visible': 'Visible to model',
        'stat.favorites': 'Favorites',
        'stat.categories': 'Groups',
        'stat.disabled': 'Switched off',
        'search.label': 'Search skills',
        'search.placeholder': 'Search names, descriptions, tags or notes…',
        'search.clear': 'Clear search',
        'results.count': 'Showing {shown} of {total}',
        'rail.views': 'Views',
        'rail.categories': 'Groups',
        'rail.sources': 'Sources',
        'view.all': 'All skills',
        'view.favorite': 'Favorites',
        'view.available': 'Available now',
        'view.disabled': 'Switched off',
        'view.toggleable': 'Can be toggled',
        'category.uncategorized': 'Ungrouped',
        'origin.local': 'My skills',
        'origin.project': 'Project',
        'origin.builtin': 'Built-in / plugin',
        'origin.other': 'Other source',
        'origin.all': 'All sources',
        'filter.clear': 'Clear filters',
        'list.empty.title': 'No skills found yet',
        'list.empty.body': 'Add a skill under ~/.dsh/skills or ~/.agents/skills, then refresh. Project skills live under .dsh/skills or .agents/skills.',
        'list.noMatch.title': 'No skills match these filters',
        'list.noMatch.body': 'Try another keyword or loosen the filters.',
        'list.noMatch.reset': 'Reset filters',
        'list.noFavorites.title': 'No favorites yet',
        'list.noFavorites.body': 'Click the star on a skill card, or choose “Add to favorites” in its details. The skills you keep close will appear here.',
        'list.noDisabled.title': 'No skills are switched off here',
        'list.noDisabled.body': 'Turn off the switch on a local skill’s card or detail page and it will wait here until you turn it back on.',
        'empty.browseAll': 'Browse all skills',
        'card.favoriteAdd': 'Favorite {name}',
        'card.favoriteRemove': 'Remove {name} from favorites',
        'card.detail': 'View details',
        'card.unnamed': 'Ungrouped',
        'card.moreTags': '+{count}',
        'toggle.aria': 'Enable {name}',
        'status.enabled': 'Active',
        'status.model-only': 'Model only',
        'status.manual-only': 'Manual only',
        'status.disabled': 'Switched off',
        'status.unavailable': 'Unavailable',
        'detail.back': 'Back to skills',
        'detail.description': 'About this skill',
        'detail.noDescription': 'This skill has no description.',
        'detail.whenToUse': 'When to use it',
        'detail.availability': 'Availability and switch',
        'detail.modelInvocation': 'Model invocation',
        'detail.userInvocation': 'Manual invocation',
        'detail.on': 'On',
        'detail.off': 'Off',
        'detail.scopes': 'Available in',
        'detail.scopesGlobal': 'Global (available in every mode)',
        'detail.scopesAll': 'All modes',
        'detail.source': 'Source',
        'detail.sourceValue.user-dsh': 'User folder ~/.dsh/skills',
        'detail.sourceValue.user-agents': 'Shared folder ~/.agents/skills',
        'detail.sourceValue.custom': 'Custom skill folder',
        'detail.sourceValue.project-dsh': 'Project .dsh/skills',
        'detail.sourceValue.project-agents': 'Project .agents/skills',
        'detail.sourceValue.bundled': 'Bundled with DSH or upstream',
        'detail.sourceValue.runtime': 'Provided by a plugin at runtime',
        'detail.provider': 'Provider',
        'detail.path': 'Skill file',
        'detail.noPath': 'Provided by a plugin in memory; no standalone file',
        'detail.copyPath': 'Copy path',
        'detail.copied': 'Copied',
        'detail.enableLabel': 'Enable this skill',
        'detail.switchLabel': 'Invocation switch',
        'detail.enableHint': 'When off, the model catalog and the / skill menu no longer show it. The organizer only rewrites the native invocation switches in SKILL.md — not the body — and never uninstalls the source. You can turn it back on at any time.',
        'detail.disabledHint': 'This skill is currently switched off by the organizer. Turning it on restores the invocation switches it had before being switched off.',
        'detail.readonly.project': 'Project skills belong to their repository and are read-only here. You can still organize them on the right.',
        'detail.readonly.readonly': 'Built-in and plugin-provided skills are read-only here. You can still favorite, group, tag and annotate them.',
        'detail.readonly.partially_read_only': 'A read-only source also provides this skill name, so changing a local file would not hide it in every mode. Its switch stays read-only; you can still organize it.',
        'detail.readonly.author_disabled': 'The author already disabled every invocation switch for this skill; the organizer will not override that.',
        'detail.leaveWarning': 'You have unsaved organization edits. Leaving now will discard them.',
        'detail.leaveStay': 'Keep editing',
        'detail.leaveDiscard': 'Discard edits and go back',
        'detail.body': 'Instructions',
        'detail.bodyLoading': 'Loading instructions…',
        'detail.bodyError': 'Could not load instructions: {error}',
        'detail.refreshBody': 'Refresh instructions',
        'detail.truncated': 'This body is long; only part of its {total} characters is shown here.',
        'detail.bodySource': 'Read from the {scope} scope',
        'detail.organize': 'My organization',
        'detail.organizeHint': 'Kept on this machine only. Skill files are not changed.',
        'detail.favorite': 'Favorite',
        'detail.favoriteAdd': 'Add to favorites',
        'detail.favoriteRemove': 'Favorited — click to remove',
        'detail.category': 'Group',
        'detail.categoryPlaceholder': 'e.g. Office, Development, Writing',
        'detail.categoryPresets': 'Existing groups',
        'detail.tags': 'Tags',
        'detail.tagsPlaceholder': 'Comma separated, e.g. docs, weekly',
        'detail.tagsPresets': 'Frequent tags',
        'detail.tagCount': '{count} / {max} tags (24 characters each max)',
        'detail.tagsTooMany': 'Too many tags: {max} at most. Remove or merge a few before saving.',
        'detail.tagTooLong': 'Each tag can be at most {max} characters. Shorten it before saving.',
        'detail.note': 'Note',
        'detail.notePlaceholder': 'When to reach for it, tips, caveats…',
        'detail.save': 'Save organization',
        'detail.saving': 'Saving…',
        'detail.reset': 'Discard edits',
        'detail.unsaved': 'Unsaved changes',
        'detail.saved': 'Up to date',
        'detail.noteCount': '{count} / 1000',
        'notice.saved': 'Saved organization for “{name}”.',
        'notice.saveFailed': 'Could not save “{name}”: {error}',
        'notice.enabled': '“{name}” is active again; its invocation switches were restored.',
        'notice.disabled': '“{name}” is switched off. The model and / menu will not invoke it; its instructions are unchanged.',
        'notice.toggleFailed': 'Could not toggle “{name}”: {error}',
        'notice.dismiss': 'Dismiss notice',
        'error.invalid_tags': 'Tags are not valid: use at most 12 tags of up to 24 characters each, without line breaks or commas.',
        'error.invalid_category': 'A group name must be one line of text, up to 40 characters.',
        'error.invalid_note': 'A note must be text, up to 1000 characters.',
        'error.invalid_favorite': 'Favorite must be on or off.',
        'error.invalid_patch': 'There is no organization change to save.',
        'error.payload_too_large': 'That request is too large. Shorten it and try again.',
        'scope.global': 'Global',
        'add.open': 'Add skill',
        'add.title': 'Add a skill',
        'add.intro': 'Create a local skill of your own, or import an existing SKILL.md or skill folder. Installed under ~/.dsh/skills.',
        'add.tab.create': 'Create new',
        'add.tab.import': 'Import existing',
        'add.name': 'Skill name',
        'add.namePlaceholder': 'e.g. weekly-report',
        'add.nameHint': 'Lowercase letters, digits and single hyphens only (kebab-case), up to 100 characters.',
        'add.description': 'Description',
        'add.descriptionPlaceholder': 'Tell the model what this skill does and when it should be used.',
        'add.whenToUse': 'When to use it (optional)',
        'add.whenToUsePlaceholder': 'e.g. When the user asks for a weekly report',
        'add.instructions': 'Instructions (Markdown)',
        'add.instructionsPlaceholder': 'Write the steps, rules or examples the model should follow after loading the skill. For example:\n\n# Workflow\n\n1. Collect inputs\n2. Follow the checklist\n3. Return the result',
        'add.invocation': 'Invocation',
        'add.modelInvocable': 'Let the model discover and load it automatically',
        'add.userInvocable': 'Allow manual invocation from the / menu',
        'add.create': 'Create skill',
        'add.creating': 'Creating…',
        'add.importIntro': 'Imported frontmatter must contain a valid name and description. The SKILL.md body and all other files are stored exactly as supplied.',
        'add.importPaste': 'Paste SKILL.md content',
        'add.importPastePlaceholder': '---\nname: my-skill\ndescription: What this skill is for…\n---\n\n# Instructions…',
        'add.or': 'or',
        'add.pickMd': 'Choose a SKILL.md file',
        'add.pickFolder': 'Choose a whole skill folder',
        'add.fileChosen': 'Selected: {name} ({size})',
        'add.folderChosen': '{count} files selected, {size} total; relative paths will be preserved.',
        'add.clearSelection': 'Remove',
        'add.import': 'Import and install',
        'add.importing': 'Importing…',
        'add.pasteHint': 'Single-file import stores only SKILL.md. If the skill needs scripts, templates or reference assets, use “Choose a whole skill folder”.',
        'add.sizeLimit': 'Up to 4 MiB per file; a folder may contain at most 200 files and 8 MiB in total.',
        'add.errorEmpty': 'Fill in the name, description and instructions.',
        'add.errorImportEmpty': 'Paste SKILL.md content or choose a file or folder first.',
        'add.errorTooLarge': 'The selected folder exceeds the limits (200 files, 8 MiB total).',
        'add.errorFolder': 'Could not read the folder: {error}',
        'error.name_taken': 'A skill or folder with this name already exists. Choose another name; nothing was overwritten.',
        'error.invalid_name': 'Skill names use lowercase letters, digits and single hyphens only (kebab-case), up to 100 characters.',
        'error.invalid_description': 'Enter a description of up to 4000 characters.',
        'error.invalid_when_to_use': 'When-to-use guidance must be at most 2000 characters.',
        'error.invalid_instructions': 'Enter instructions of up to 400000 characters.',
        'error.invalid_invocation': 'The invocation settings are invalid.',
        'error.invalid_frontmatter': 'SKILL.md needs YAML frontmatter enclosed in --- lines.',
        'error.invalid_content': 'SKILL.md content cannot be empty.',
        'error.invalid_files': 'The import needs a root SKILL.md and relative paths only.',
        'error.invalid_skill': 'DSH did not recognize this skill. Check its frontmatter, name, description and invocation switches; installation was rolled back.',
        'error.not_deletable': 'Only local user skills can be uninstalled here. Built-in, plugin and project skills stay read-only.',
        'error.name_in_use': 'A skill with this name or a file at the original path already exists. Nothing was overwritten.',
        'error.trash_not_found': 'This entry is not in the recycle bin; it may already have been restored or permanently deleted.',
        'notice.added': 'Added skill “{name}”. You can view or organize it now.',
        'notice.uninstalled': 'Uninstalled “{name}” and moved it to the recycle bin for recovery.',
        'notice.uninstallFailed': 'Could not uninstall “{name}”: {error}',
        'notice.restored': 'Restored “{name}” from the recycle bin.',
        'notice.restoreFailed': 'Could not restore “{name}”: {error}',
        'notice.purged': 'Permanently deleted the recycle-bin backup of “{name}”. This cannot be undone.',
        'notice.purgeFailed': 'Could not permanently delete “{name}”: {error}',
        'detail.uninstall': 'Uninstall this skill',
        'detail.uninstallHint': 'Removes it from disk and keeps a recoverable copy in the organizer recycle bin.',
        'detail.uninstallConfirmTitle': 'Uninstall “{name}”?',
        'detail.uninstallConfirmBody': 'The skill is removed from ~/.dsh/skills and disappears from the model catalog and / menu. Its files and organization data are kept in the recycle bin for recovery.',
        'detail.uninstallCancel': 'Cancel',
        'detail.uninstallConfirm': 'Uninstall',
        'detail.uninstalling': 'Uninstalling…',
        'view.trash': 'Recycle bin',
        'trash.title': 'Recycle bin',
        'trash.intro': 'Uninstalled skills wait here first. Backups stay in the local organizer data folder until you restore or permanently delete them.',
        'trash.emptyTitle': 'The recycle bin is empty',
        'trash.emptyBody': 'Skills uninstalled from a local skill detail page appear here and can be restored in one click.',
        'trash.deletedAt': 'Uninstalled {time}',
        'trash.originalPath': 'Original path',
        'trash.restore': 'Restore skill',
        'trash.restoring': 'Restoring…',
        'trash.purge': 'Delete permanently',
        'trash.purgeConfirmTitle': 'Permanently delete the backup of “{name}”?',
        'trash.purgeConfirmBody': 'This cannot be undone. After deletion the organizer can no longer restore it.',
        'trash.purgeCancel': 'Cancel',
        'trash.purgeConfirm': 'Delete permanently',
        'trash.purging': 'Deleting…',
        'preset.standard': 'Standard',
        'preset.chat': 'Chat',
        'preset.ptc': 'PTC',
        'preset.minimal': 'Minimal',
        'preset.cordis': 'Creator',
        'empty.title': 'No skills available right now',
        'empty.body': 'Make sure dsh-skills-hub is enabled, then refresh and retry.',
      },
    };

    /* ------------------------------------------------------------ transport */

    async function requestJson(path, options) {
      const init = { method: 'GET', cache: 'no-store', headers: { accept: 'application/json' }, ...(options || {}) };
      if (init.body !== undefined) {
        init.headers = { ...init.headers, 'content-type': 'application/json' };
        init.body = JSON.stringify(init.body);
      }
      const response = await fetch(API + path, init);
      let payload = null;
      try { payload = await response.json(); } catch { payload = null; }
      if (!response.ok || payload === null || payload.ok !== true) {
        const message = payload && payload.error && typeof payload.error.message === 'string'
          ? payload.error.message
          : (response.status === 401 || response.status === 403 ? 'HTTP ' + response.status : 'HTTP ' + response.status);
        const error = new Error(message);
        error.code = payload && payload.error ? payload.error.code : 'http_error';
        error.status = response.status;
        throw error;
      }
      return payload;
    }

    /* ------------------------------------------------------------- helpers */

    function parseTags(text) {
      const out = [];
      for (const piece of String(text || '').split(/[,，]/)) {
        const tag = piece.trim().replace(/^#+/, '').trim();
        if (tag !== '' && !out.includes(tag)) out.push(tag);
      }
      return out;
    }

    const LOCALIZED_ERROR_KEYS = {
      invalid_tags: 'error.invalid_tags',
      invalid_category: 'error.invalid_category',
      invalid_note: 'error.invalid_note',
      invalid_favorite: 'error.invalid_favorite',
      invalid_patch: 'error.invalid_patch',
      payload_too_large: 'error.payload_too_large',
      name_taken: 'error.name_taken',
      invalid_name: 'error.invalid_name',
      invalid_description: 'error.invalid_description',
      invalid_when_to_use: 'error.invalid_when_to_use',
      invalid_instructions: 'error.invalid_instructions',
      invalid_invocation: 'error.invalid_invocation',
      invalid_frontmatter: 'error.invalid_frontmatter',
      invalid_content: 'error.invalid_content',
      invalid_files: 'error.invalid_files',
      invalid_skill: 'error.invalid_skill',
      not_deletable: 'error.not_deletable',
      name_in_use: 'error.name_in_use',
      trash_not_found: 'error.trash_not_found',
    };

    function displayError(t, error) {
      if (error && typeof error.code === 'string' && LOCALIZED_ERROR_KEYS[error.code] !== undefined) return t(LOCALIZED_ERROR_KEYS[error.code]);
      return error && error.message ? error.message : String(error);
    }

    function monogram(name) {
      const match = /[a-z0-9\u4e00-\u9fff]/i.exec(String(name));
      return match === null ? '?' : match[0].toUpperCase();
    }

    function toneOf(name) {
      let sum = 0;
      for (const char of String(name)) sum = (sum * 31 + char.codePointAt(0)) % 997;
      return 'var(--dsw-alias-' + ['brand-primary', 'state-success-primary', 'state-warn-primary', 'label-secondary'][sum % 4] + ')';
    }

    const KNOWN_SOURCES = new Set(['user-dsh', 'user-agents', 'custom', 'project-dsh', 'project-agents', 'bundled', 'runtime']);

    function sourceLabel(t, source) {
      return KNOWN_SOURCES.has(source) ? t('detail.sourceValue.' + source) : source;
    }

    const KNOWN_PRESETS = new Set(['standard', 'chat', 'ptc', 'minimal', 'cordis']);

    function scopeLabel(state, scopeId, t) {
      if (scopeId === 'global') return null;
      if (KNOWN_PRESETS.has(scopeId)) return t('preset.' + scopeId);
      const preset = state && Array.isArray(state.presets) ? state.presets.find(entry => entry.id === scopeId) : undefined;
      return preset ? (preset.name || preset.id) : scopeId;
    }

    function draftOf(skill) {
      return { favorite: skill.favorite === true, category: skill.category || '', tagsText: (skill.tags || []).join(', '), note: skill.note || '' };
    }

    function formatBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
    }

    function formatWhen(timestamp) {
      if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
      const date = new Date(timestamp);
      return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
    }

    function arrayBufferToBase64(buffer) {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunk = 0x8000;
      for (let offset = 0; offset < bytes.length; offset += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + chunk));
      }
      return btoa(binary);
    }

    /* ---------------------------------------------------------------- icons */

    function Glyph({ name, size, filled, strokeWidth }) {
      const s = size || 16;
      const common = {
        width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: strokeWidth || 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      };
      if (name === 'star') {
        return h('svg', { ...common, fill: filled ? 'currentColor' : 'none' }, h('path', { d: 'M12 3.4l2.63 5.33 5.88.85-4.25 4.14 1 5.86L12 16.82l-5.26 2.76 1-5.86L3.49 9.58l5.88-.85L12 3.4Z' }));
      }
      if (name === 'search') return h('svg', common, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'M16.3 16.3L21 21' }));
      if (name === 'refresh') return h('svg', common, h('path', { d: 'M20 11a8 8 0 0 0-14.6-3.9L3.5 9.5' }), h('path', { d: 'M3.5 4.5v5h5' }), h('path', { d: 'M4 13a8 8 0 0 0 14.6 3.9l1.9-2.4' }), h('path', { d: 'M20.5 19.5v-5h-5' }));
      if (name === 'back') return h('svg', common, h('path', { d: 'M15 18l-6-6 6-6' }));
      if (name === 'arrow') return h('svg', common, h('path', { d: 'M5 12h14' }), h('path', { d: 'M13 6l6 6-6 6' }));
      if (name === 'close') return h('svg', common, h('path', { d: 'M6 6l12 12M18 6L6 18' }));
      if (name === 'folder') return h('svg', common, h('path', { d: 'M3 7.5a2 2 0 0 1 2-2h4l2 2.2h8a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.5Z' }));
      if (name === 'tag') return h('svg', common, h('path', { d: 'M20.3 13.5l-7 7a2 2 0 0 1-2.8 0L3.5 13.5V3.5h10l6.8 6.8a2 2 0 0 1 0 3.2Z' }), h('circle', { cx: 7.7, cy: 7.7, r: 1, fill: 'currentColor', stroke: 'none' }));
      if (name === 'copy') return h('svg', common, h('rect', { x: 8.5, y: 8.5, width: 11, height: 11, rx: 2 }), h('path', { d: 'M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2' }));
      if (name === 'check') return h('svg', common, h('path', { d: 'M5 12.5l4.3 4.3L19 6.8' }));
      if (name === 'info') return h('svg', common, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'M12 10.5v5.5' }), h('circle', { cx: 12, cy: 7.5, r: 0.9, fill: 'currentColor', stroke: 'none' }));
      if (name === 'alert') return h('svg', common, h('path', { d: 'M12 3.5l9.2 16H2.8l9.2-16Z' }), h('path', { d: 'M12 9.5v4.5' }), h('circle', { cx: 12, cy: 16.8, r: 0.9, fill: 'currentColor', stroke: 'none' }));
      if (name === 'library') return h('svg', common, h('rect', { x: 4, y: 4, width: 12.5, height: 16, rx: 2.2 }), h('path', { d: 'M7.5 8.5h5.5M7.5 12h4' }), h('path', { d: 'M16.5 6.5h.5a2.5 2.5 0 0 1 2.5 2.5v7.5a2.5 2.5 0 0 1-2.5 2.5h-.5' }));
      if (name === 'bookmark') return h('svg', common, h('path', { d: 'M6 4.5h12v16l-6-4-6 4v-16Z' }));
      if (name === 'plus') return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }));
      if (name === 'upload') return h('svg', common, h('path', { d: 'M12 16V4' }), h('path', { d: 'M7.5 8.5L12 4l4.5 4.5' }), h('path', { d: 'M4.5 15.5v2.2A2.3 2.3 0 0 0 6.8 20h10.4a2.3 2.3 0 0 0 2.3-2.3v-2.2' }));
      if (name === 'trash') return h('svg', common, h('path', { d: 'M4 7h16M9.5 7V4.8h5V7M6.5 7l.9 12.2a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5L17.5 7' }), h('path', { d: 'M10 11v5.5M14 11v5.5' }));
      if (name === 'restore') return h('svg', common, h('path', { d: 'M4 11a8 8 0 1 1 2.3 6.5' }), h('path', { d: 'M4 4.5V11h6.5' }));
      return h('svg', common, h('circle', { cx: 12, cy: 12, r: 8 }));
    }

    function SkillsIcon(props) {
      const size = props && Number.isFinite(props.size) ? props.size : 18;
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 4, y: 3.5, width: 12, height: 16.5, rx: 2.4 }),
        h('path', { d: 'M8 3.5h8.5a3 3 0 0 1 3 3V16' }),
        h('path', { d: 'M7.8 8.5h4.8M7.8 11.8h3.4' }),
      );
    }

    function Switch({ checked, disabled, label, onChange }) {
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': checked === true, 'aria-label': label,
        disabled: disabled === true, className: 'sh-switch' + (checked ? ' is-on' : ''),
        onClick: () => { if (!disabled) onChange(!checked); },
      }, h('span', { className: 'sh-switch-knob', 'aria-hidden': true }));
    }

    /* ----------------------------------------------------------- list parts */

    function StatusBadge({ skill, t }) {
      return h('span', { className: 'sh-status', 'data-status': skill.status }, h('span', { className: 'sh-status-dot', 'aria-hidden': true }), t('status.' + skill.status));
    }

    function Monogram({ name, size }) {
      return h('span', {
        className: 'sh-mono' + (size === 'lg' ? ' is-lg' : ''),
        style: { '--sh-tone': toneOf(name) }, 'aria-hidden': true,
      }, monogram(name));
    }

    function Stat({ value, label }) {
      return h('div', { className: 'sh-stat' }, h('strong', null, String(value)), h('span', null, label));
    }

    function RailButton({ active, label, count, onClick, dot }) {
      return h('button', { type: 'button', className: 'sh-rail-btn', 'aria-pressed': active === true, onClick },
        dot ? h('span', { className: 'sh-rail-dot', 'aria-hidden': true }) : null,
        h('span', { className: 'sh-rail-label' }, label),
        count === undefined ? null : h('span', { className: 'sh-rail-count' }, String(count)),
      );
    }

    function SkillCard({ skill, t, pending, onOpen, onFavorite, onToggle }) {
      const favBusy = pending['fav:' + skill.name] === true;
      const toggleBusy = pending['toggle:' + skill.name] === true;
      return h('article', { className: 'sh-card', 'data-skill': skill.name, 'data-status': skill.status },
        h('div', { className: 'sh-card-top' },
          h(Monogram, { name: skill.name }),
          h('div', { className: 'sh-card-heading' },
            h('button', { type: 'button', className: 'sh-card-title', title: skill.name, 'data-skill-open': skill.name, onClick: () => onOpen(skill.name) }, skill.name),
            h('div', { className: 'sh-card-meta' },
              h(StatusBadge, { skill, t }),
              h('span', { className: 'sh-meta-dot', 'aria-hidden': true }, '·'),
              h('span', { className: 'sh-origin' }, t('origin.' + skill.origin)),
            ),
          ),
          h('button', {
            type: 'button', className: 'sh-icon-btn sh-star' + (skill.favorite ? ' is-on' : ''),
            'aria-pressed': skill.favorite === true, 'aria-label': t(skill.favorite ? 'card.favoriteRemove' : 'card.favoriteAdd', { name: skill.name }),
            title: t(skill.favorite ? 'card.favoriteRemove' : 'card.favoriteAdd', { name: skill.name }),
            disabled: favBusy, onClick: () => { void onFavorite(skill); },
          }, h(Glyph, { name: 'star', size: 17, filled: skill.favorite === true })),
        ),
        h('p', { className: 'sh-desc' }, skill.description || t('detail.noDescription')),
        h('div', { className: 'sh-card-bottom' },
          h('div', { className: 'sh-taxonomy' },
            skill.category
              ? h('span', { className: 'sh-chip sh-chip-category' }, h(Glyph, { name: 'folder', size: 12 }), skill.category)
              : null,
            ...skill.tags.slice(0, 2).map(tag => h('span', { className: 'sh-chip', key: tag }, h(Glyph, { name: 'tag', size: 11 }), tag)),
            skill.tags.length > 2 ? h('span', { className: 'sh-chip sh-chip-more' }, t('card.moreTags', { count: skill.tags.length - 2 })) : null,
            !skill.category && skill.tags.length === 0 ? h('span', { className: 'sh-muted' }, t('card.unnamed')) : null,
          ),
          h('div', { className: 'sh-card-actions' },
            skill.canToggle
              ? h(Switch, { checked: !skill.disabledByHub && (skill.invocation.modelInvocable || skill.invocation.userInvocable), disabled: toggleBusy, label: t('toggle.aria', { name: skill.name }), onChange: next => onToggle(skill, next) })
              : null,
            h('button', { type: 'button', className: 'sh-detail-link', 'data-skill-open': skill.name, onClick: () => onOpen(skill.name) }, t('card.detail'), h(Glyph, { name: 'arrow', size: 13 })),
          ),
        ),
      );
    }

    /* --------------------------------------------------------- detail view */

    function SkillDetail({ skill, state, t, pending, onBack, onSave, onToggle, onUninstall }) {
      const [detail, setDetail] = useState({ status: 'loading', data: null, error: null });
      const [draft, setDraft] = useState(() => draftOf(skill));
      const [copied, setCopied] = useState(false);
      const [reloadKey, setReloadKey] = useState(0);
      const [leavePrompt, setLeavePrompt] = useState(false);
      const [confirmDelete, setConfirmDelete] = useState(false);
      const [detailId] = useState(() => 'sh-' + Math.random().toString(36).slice(2));
      const mounted = useRef(true);
      useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
      }, []);
      useEffect(() => {
        const controller = new AbortController();
        setDetail({ status: 'loading', data: null, error: null });
        requestJson('/detail?name=' + encodeURIComponent(skill.name), { signal: controller.signal })
          .then(payload => { if (!controller.signal.aborted) setDetail({ status: 'ready', data: payload.skill, error: null }); })
          .catch(error => {
            if (controller.signal.aborted) return;
            setDetail({ status: 'error', data: null, error: error && error.message ? error.message : String(error) });
          });
        return () => controller.abort();
      }, [skill.name, reloadKey]);

      useEffect(() => {
        setDraft(current => current.favorite === (skill.favorite === true) ? current : { ...current, favorite: skill.favorite === true });
      }, [skill.favorite]);

      const tags = parseTags(draft.tagsText);
      const tagProblem = tags.length > 12
        ? t('detail.tagsTooMany', { max: 12 })
        : tags.some(tag => tag.length > 24) ? t('detail.tagTooLong', { max: 24 }) : null;
      const dirty = draft.category.trim() !== (skill.category || '')
        || tags.join('\u0000') !== (skill.tags || []).join('\u0000')
        || draft.note.trim() !== (skill.note || '');
      const saveBusy = pending['org:' + skill.name] === true;
      const toggleBusy = pending['toggle:' + skill.name] === true;
      const uninstalling = pending['uninstall:' + skill.name] === true;
      const canUninstall = skill.canUninstall === true;
      const categories = Array.isArray(state.categories) ? state.categories : [];
      const popularTags = Array.isArray(state.tags) ? state.tags : [];
      const scopesText = (() => {
        const scopes = skill.scopes || [];
        if (scopes.includes('global')) return t('detail.scopesGlobal');
        const presetIds = (state.presets || []).map(preset => preset.id);
        const nonGlobal = scopes.filter(scope => scope !== 'global');
        if (presetIds.length > 0 && nonGlobal.length >= presetIds.length) return t('detail.scopesAll');
        return nonGlobal.map(scope => scopeLabel(state, scope, t) || t('scope.global')).join('、');
      })();
      const readonlyKey = skill.toggleBlockedReason === 'project_read_only' ? 'detail.readonly.project'
        : skill.toggleBlockedReason === 'partially_read_only' ? 'detail.readonly.partially_read_only'
        : skill.toggleBlockedReason === 'author_disabled' ? 'detail.readonly.author_disabled'
        : 'detail.readonly.readonly';

      async function save() {
        if (saveBusy || tagProblem) return;
        const patch = { category: draft.category.trim(), tags, note: draft.note.trim() };
        const nextState = await onSave(skill, patch);
        if (nextState) {
          const updated = (nextState.skills || []).find(entry => entry.name === skill.name);
          setDraft(draftOf(updated || { ...skill, ...patch }));
        }
      }

      async function toggleFavoriteNow() {
        if (saveBusy) return;
        const nextState = await onSave(skill, { favorite: !skill.favorite });
        if (nextState) {
          const updated = (nextState.skills || []).find(entry => entry.name === skill.name);
          setDraft(current => ({ ...current, favorite: updated ? updated.favorite === true : !skill.favorite }));
        }
      }

      function requestBack() {
        if (dirty) setLeavePrompt(true);
        else onBack();
      }

      async function copyPath() {
        if (!skill.path) return;
        try {
          await navigator.clipboard.writeText(skill.path);
          setCopied(true);
          setTimeout(() => { if (mounted.current) setCopied(false); }, 1600);
        } catch { setCopied(false); }
      }

      function toggleDraftTag(tag) {
        if (tags.includes(tag)) setDraft(current => ({ ...current, tagsText: tags.filter(item => item !== tag).join(', ') }));
        else setDraft(current => ({ ...current, tagsText: [...tags, tag].join(', ') }));
      }

      const content = detail.data ? detail.data.content : '';
      const selectedViewScope = detail.data ? detail.data.viewedScope : null;
      const viewScopeLabel = selectedViewScope === 'global' ? t('scope.global') : (scopeLabel(state, selectedViewScope, t) || selectedViewScope || '');

      return h('div', { className: 'sh-detail' },
        h('button', { type: 'button', className: 'sh-back', onClick: requestBack }, h(Glyph, { name: 'back', size: 16 }), t('detail.back')),
        leavePrompt ? h('div', { className: 'sh-leave-bar', role: 'alert' },
          h(Glyph, { name: 'alert', size: 15 }),
          h('span', { className: 'sh-leave-text' }, t('detail.leaveWarning')),
          h('div', { className: 'sh-leave-actions' },
            h('button', { type: 'button', className: 'sh-btn', autoFocus: true, onClick: () => setLeavePrompt(false) }, t('detail.leaveStay')),
            h('button', { type: 'button', className: 'sh-btn', onClick: onBack }, t('detail.leaveDiscard')),
          ),
        ) : null,
        h('div', { className: 'sh-detail-hero' },
          h(Monogram, { name: skill.name, size: 'lg' }),
          h('div', { className: 'sh-detail-heading' },
            h('h1', null, skill.name),
            h('div', { className: 'sh-card-meta sh-detail-badges' },
              h(StatusBadge, { skill, t }),
              h('span', { className: 'sh-meta-dot', 'aria-hidden': true }, '·'),
              h('span', { className: 'sh-origin' }, t('origin.' + skill.origin)),
              skill.favorite ? h('span', { className: 'sh-fav-mark' }, h(Glyph, { name: 'star', size: 12, filled: true }), t('detail.favorite')) : null,
            ),
          ),
        ),
        h('div', { className: 'sh-detail-layout' },
          h('div', { className: 'sh-detail-main' },
            h('section', { className: 'sh-panel' },
              h('h2', null, t('detail.description')),
              h('p', { className: 'sh-lead' }, (detail.data && detail.data.description) || skill.description || t('detail.noDescription')),
              ((detail.data && detail.data.whenToUse) || skill.whenToUse)
                ? h('div', { className: 'sh-callout' },
                    h('div', { className: 'sh-callout-label' }, h(Glyph, { name: 'bookmark', size: 13 }), t('detail.whenToUse')),
                    h('p', null, (detail.data && detail.data.whenToUse) || skill.whenToUse),
                  )
                : null,
            ),
            h('section', { className: 'sh-panel' },
              h('h2', null, t('detail.availability')),
              h('dl', { className: 'sh-kv' },
                h('div', null, h('dt', null, t('detail.modelInvocation')), h('dd', null, skill.invocation.modelInvocable ? t('detail.on') : t('detail.off'))),
                h('div', null, h('dt', null, t('detail.userInvocation')), h('dd', null, skill.invocation.userInvocable ? t('detail.on') : t('detail.off'))),
                h('div', null, h('dt', null, t('detail.scopes')), h('dd', null, scopesText || '—')),
                h('div', null, h('dt', null, t('detail.source')), h('dd', null, sourceLabel(t, skill.source))),
                h('div', null, h('dt', null, t('detail.provider')), h('dd', null, h('code', { className: 'sh-code-inline' }, skill.provider))),
                h('div', null, h('dt', null, t('detail.path')),
                  h('dd', null, skill.path
                    ? h('div', { className: 'sh-path-row' }, h('code', { className: 'sh-path' }, skill.path), h('button', { type: 'button', className: 'sh-mini-btn', onClick: () => { void copyPath(); } }, h(Glyph, { name: copied ? 'check' : 'copy', size: 12 }), copied ? t('detail.copied') : t('detail.copyPath')))
                    : h('span', { className: 'sh-muted' }, t('detail.noPath'))),
                ),
              ),
              skill.canToggle
                ? h('div', { className: 'sh-toggle-box' },
                    h('div', { className: 'sh-toggle-copy' },
                      h('strong', null, t('detail.switchLabel')),
                      h('p', null, skill.disabledByHub ? t('detail.disabledHint') : t('detail.enableHint')),
                    ),
                    h(Switch, {
                      checked: !skill.disabledByHub && (skill.invocation.modelInvocable || skill.invocation.userInvocable),
                      disabled: toggleBusy,
                      label: t('toggle.aria', { name: skill.name }),
                      onChange: next => { onToggle(skill, next); },
                    }),
                  )
                : h('div', { className: 'sh-inline-note' }, h(Glyph, { name: 'info', size: 15 }), h('span', null, t(readonlyKey))),
            ),
            h('section', { className: 'sh-panel' },
              h('div', { className: 'sh-section-head' },
                h('h2', null, t('detail.body')),
                h('div', { className: 'sh-section-tools' },
                  detail.status === 'ready' && viewScopeLabel ? h('span', { className: 'sh-caption' }, t('detail.bodySource', { scope: viewScopeLabel })) : null,
                  detail.status === 'ready' && detail.data && detail.data.contentTruncated ? h('span', { className: 'sh-caption' }, t('detail.truncated', { total: detail.data.contentLength })) : null,
                  h('button', { type: 'button', className: 'sh-mini-btn sh-body-refresh', disabled: detail.status === 'loading', onClick: () => setReloadKey(value => value + 1) },
                    h(Glyph, { name: 'refresh', size: 12 }), t('detail.refreshBody')),
                ),
              ),
              detail.status === 'loading' ? h('p', { className: 'sh-muted sh-body-state' }, t('detail.bodyLoading')) : null,
              detail.status === 'error' ? h('div', { className: 'sh-inline-note is-error' },
                h(Glyph, { name: 'alert', size: 15 }),
                h('span', null, t('detail.bodyError', { error: detail.error })),
                h('button', { type: 'button', className: 'sh-mini-btn', onClick: () => setReloadKey(value => value + 1) }, t('page.retry')),
              ) : null,
              detail.status === 'ready' ? h('pre', { className: 'sh-skill-body', tabIndex: 0 }, content) : null,
            ),
          ),
          h('aside', { className: 'sh-detail-aside' },
            h('section', { className: 'sh-panel sh-organize' },
              h('h2', null, t('detail.organize')),
              h('p', { className: 'sh-hint' }, t('detail.organizeHint')),
              h('div', { className: 'sh-field' },
                h('span', { className: 'sh-field-label' }, t('detail.favorite')),
                h('button', {
                  type: 'button', className: 'sh-fav-toggle' + (skill.favorite ? ' is-on' : ''),
                  'aria-pressed': skill.favorite === true, disabled: saveBusy, onClick: () => { void toggleFavoriteNow(); },
                }, h(Glyph, { name: 'star', size: 15, filled: skill.favorite === true }), skill.favorite ? t('detail.favoriteRemove') : t('detail.favoriteAdd')),
              ),
              h('div', { className: 'sh-field' },
                h('label', { className: 'sh-field-label', htmlFor: detailId + '-category' }, t('detail.category')),
                h('input', {
                  id: detailId + '-category', className: 'sh-input', type: 'text', maxLength: 40, autoComplete: 'off',
                  list: detailId + '-categories', value: draft.category, placeholder: t('detail.categoryPlaceholder'),
                  onChange: event => setDraft(current => ({ ...current, category: event.target.value })),
                }),
                h('datalist', { id: detailId + '-categories' }, ...categories.map(entry => h('option', { key: entry.name, value: entry.name }))),
                categories.length > 0 ? h('div', { className: 'sh-suggest' },
                  h('span', { className: 'sh-suggest-label' }, t('detail.categoryPresets')),
                  ...categories.slice(0, 8).map(entry => h('button', {
                    key: entry.name, type: 'button', className: 'sh-chip sh-chip-btn' + (draft.category === entry.name ? ' is-on' : ''),
                    'aria-pressed': draft.category === entry.name,
                    onClick: () => setDraft(current => ({ ...current, category: current.category === entry.name ? '' : entry.name })),
                  }, entry.name, h('span', { className: 'sh-chip-count' }, String(entry.count)))),
                ) : null,
              ),
              h('div', { className: 'sh-field' },
                h('label', { className: 'sh-field-label', htmlFor: detailId + '-tags' }, t('detail.tags')),
                h('input', {
                  id: detailId + '-tags', className: 'sh-input', type: 'text', autoComplete: 'off', maxLength: 320, value: draft.tagsText,
                  'aria-invalid': tagProblem ? 'true' : undefined,
                  placeholder: t('detail.tagsPlaceholder'), onChange: event => setDraft(current => ({ ...current, tagsText: event.target.value })),
                }),
                tags.length > 0 ? h('div', { className: 'sh-tag-preview' }, ...tags.map(tag => h('span', { key: tag, className: 'sh-chip' }, tag))) : null,
                tagProblem
                  ? h('div', { className: 'sh-field-error', role: 'alert' }, h(Glyph, { name: 'alert', size: 13 }), tagProblem)
                  : h('div', { className: 'sh-counter' }, t('detail.tagCount', { count: tags.length, max: 12 })),
                popularTags.length > 0 ? h('div', { className: 'sh-suggest' },
                  h('span', { className: 'sh-suggest-label' }, t('detail.tagsPresets')),
                  ...popularTags.slice(0, 6).map(entry => h('button', {
                    key: entry.name, type: 'button', className: 'sh-chip sh-chip-btn' + (tags.includes(entry.name) ? ' is-on' : ''),
                    'aria-pressed': tags.includes(entry.name), onClick: () => toggleDraftTag(entry.name),
                  }, entry.name)),
                ) : null,
              ),
              h('div', { className: 'sh-field' },
                h('label', { className: 'sh-field-label', htmlFor: detailId + '-note' }, t('detail.note')),
                h('textarea', {
                  id: detailId + '-note', className: 'sh-input sh-textarea', rows: 4, maxLength: 1000,
                  value: draft.note, placeholder: t('detail.notePlaceholder'),
                  onChange: event => setDraft(current => ({ ...current, note: event.target.value })),
                }),
                h('div', { className: 'sh-counter' }, t('detail.noteCount', { count: draft.note.length })),
              ),
              h('div', { className: 'sh-save-row' },
                h('button', { type: 'button', className: 'sh-btn sh-btn-primary', disabled: !dirty || saveBusy || tagProblem !== null, onClick: () => { void save(); } }, saveBusy ? t('detail.saving') : t('detail.save')),
                dirty ? h('button', { type: 'button', className: 'sh-btn', disabled: saveBusy, onClick: () => setDraft(draftOf(skill)) }, t('detail.reset')) : null,
              ),
              h('div', { className: 'sh-save-state' + (dirty ? ' is-dirty' : ''), role: 'status' }, dirty ? t('detail.unsaved') : t('detail.saved')),
              canUninstall ? h('div', { className: 'sh-danger-zone' },
                confirmDelete
                  ? h('div', { className: 'sh-confirm', role: 'alertdialog', 'aria-label': t('detail.uninstallConfirmTitle', { name: skill.name }) },
                      h('strong', { className: 'sh-confirm-title' }, h(Glyph, { name: 'alert', size: 15 }), t('detail.uninstallConfirmTitle', { name: skill.name })),
                      h('p', null, t('detail.uninstallConfirmBody')),
                      h('div', { className: 'sh-confirm-actions' },
                        h('button', { type: 'button', className: 'sh-btn', autoFocus: true, disabled: uninstalling, onClick: () => setConfirmDelete(false) }, t('detail.uninstallCancel')),
                        h('button', { type: 'button', className: 'sh-btn sh-btn-danger', disabled: uninstalling, onClick: () => { void onUninstall(skill); } }, uninstalling ? t('detail.uninstalling') : t('detail.uninstallConfirm')),
                      ),
                    )
                  : h('button', { type: 'button', className: 'sh-btn sh-btn-danger-outline', onClick: () => setConfirmDelete(true) }, h(Glyph, { name: 'trash', size: 14 }), t('detail.uninstall')),
                confirmDelete ? null : h('p', { className: 'sh-danger-hint' }, t('detail.uninstallHint')),
              ) : null,
            ),
          ),
        ),
      );
    }

    /* ---------------------------------------------------------- add skill */

    function AddSkillView({ t, onBack, onCreated }) {
      const [mode, setMode] = useState('create');
      const [name, setName] = useState('');
      const [description, setDescription] = useState('');
      const [whenToUse, setWhenToUse] = useState('');
      const [instructions, setInstructions] = useState('');
      const [modelInvocable, setModelInvocable] = useState(true);
      const [userInvocable, setUserInvocable] = useState(true);
      const [importText, setImportText] = useState('');
      const [pickedName, setPickedName] = useState('');
      const [pickedSize, setPickedSize] = useState(0);
      const [folderFiles, setFolderFiles] = useState([]);
      const [folderLabel, setFolderLabel] = useState('');
      const [submitting, setSubmitting] = useState(false);
      const [formError, setFormError] = useState(null);
      const mdInputRef = useRef(null);
      const folderInputRef = useRef(null);
      const [uid] = useState(() => 'sh-add-' + Math.random().toString(36).slice(2));
      const trimmedName = name.trim();
      const nameInvalid = trimmedName !== '' && (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmedName) || trimmedName.length > 100);
      const folderBytes = folderFiles.reduce((total, entry) => total + entry.file.size, 0);

      function switchMode(next) {
        if (submitting || next === mode) return;
        setMode(next);
        setFormError(null);
      }

      async function submitCreate() {
        if (submitting) return;
        setFormError(null);
        if (nameInvalid || trimmedName === '') { setFormError(t('error.invalid_name')); return; }
        if (description.trim() === '' || instructions.trim() === '') { setFormError(t('add.errorEmpty')); return; }
        setSubmitting(true);
        try {
          const payload = await requestJson('/add', {
            method: 'POST',
            body: { mode: 'create', name: trimmedName, description: description.trim(), whenToUse: whenToUse.trim(), instructions: instructions.trim(), modelInvocable, userInvocable },
          });
          onCreated(payload);
        } catch (caught) {
          setFormError(displayError(t, caught));
        } finally {
          setSubmitting(false);
        }
      }

      async function pickMarkdown(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        try {
          const text = await file.text();
          setImportText(text);
          setPickedName(file.name);
          setPickedSize(file.size);
          setFolderFiles([]);
          setFolderLabel('');
          setFormError(null);
        } catch (caught) {
          setFormError(t('add.errorFolder', { error: caught && caught.message ? caught.message : String(caught) }));
        }
      }

      function pickFolder(event) {
        const selected = Array.from(event.target.files || []);
        event.target.value = '';
        if (selected.length === 0) return;
        const mapped = selected.map(file => ({ file, rel: String(file.webkitRelativePath || file.name).replace(/\\/g, '/') }));
        const top = mapped[0].rel.includes('/') ? mapped[0].rel.split('/')[0] : '';
        const stripped = mapped.map(entry => ({
          file: entry.file,
          rel: top !== '' && entry.rel.startsWith(top + '/') ? entry.rel.slice(top.length + 1) : entry.rel,
        })).filter(entry => {
          const parts = entry.rel.split('/');
          return entry.rel !== '' && !parts.includes('.git') && !parts.includes('__MACOSX') && parts[parts.length - 1] !== '.DS_Store';
        });
        const total = stripped.reduce((sum, entry) => sum + entry.file.size, 0);
        if (stripped.length === 0 || stripped.length > 200 || total > 8 * 1024 * 1024) {
          setFormError(t('add.errorTooLarge'));
          return;
        }
        if (!stripped.some(entry => entry.rel === 'SKILL.md')) {
          setFormError(t('error.invalid_files'));
          return;
        }
        setFolderFiles(stripped);
        setFolderLabel(top);
        setImportText('');
        setPickedName('');
        setPickedSize(0);
        setFormError(null);
      }

      function clearImportSource() {
        setImportText('');
        setPickedName('');
        setPickedSize(0);
        setFolderFiles([]);
        setFolderLabel('');
        setFormError(null);
      }

      async function submitImport() {
        if (submitting) return;
        setFormError(null);
        if (folderFiles.length === 0 && importText.trim() === '') { setFormError(t('add.errorImportEmpty')); return; }
        setSubmitting(true);
        try {
          let body;
          if (folderFiles.length > 0) {
            const files = [];
            for (const entry of folderFiles) {
              const buffer = await entry.file.arrayBuffer();
              files.push({ path: entry.rel, encoding: 'base64', data: arrayBufferToBase64(buffer) });
            }
            body = { mode: 'import', files };
          } else {
            body = { mode: 'import', content: importText };
          }
          const payload = await requestJson('/add', { method: 'POST', body });
          onCreated(payload);
        } catch (caught) {
          setFormError(displayError(t, caught));
        } finally {
          setSubmitting(false);
        }
      }

      const checkbox = (id, checked, setChecked, labelKey) => h('label', { className: 'sh-check', htmlFor: id },
        h('input', { id, type: 'checkbox', checked, disabled: submitting, onChange: event => setChecked(event.target.checked) }),
        h('span', null, t(labelKey)),
      );

      return h('div', { className: 'sh-add' },
        h('button', { type: 'button', className: 'sh-back', disabled: submitting, onClick: onBack }, h(Glyph, { name: 'back', size: 16 }), t('detail.back')),
        h('div', { className: 'sh-add-head' },
          h('div', { className: 'sh-add-mark' }, h(Glyph, { name: 'plus', size: 22 })),
          h('div', null,
            h('h1', null, t('add.title')),
            h('p', null, t('add.intro')),
          ),
        ),
        h('div', { className: 'sh-add-tabs', role: 'tablist', 'aria-label': t('add.title') },
          h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'create', className: 'sh-add-tab' + (mode === 'create' ? ' is-on' : ''), onClick: () => switchMode('create') }, h(Glyph, { name: 'plus', size: 14 }), t('add.tab.create')),
          h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'import', className: 'sh-add-tab' + (mode === 'import' ? ' is-on' : ''), onClick: () => switchMode('import') }, h(Glyph, { name: 'upload', size: 14 }), t('add.tab.import')),
        ),
        mode === 'create'
          ? h('div', { className: 'sh-panel sh-add-form', role: 'form', 'aria-label': t('add.tab.create') },
              h('div', { className: 'sh-field sh-add-first' },
                h('label', { className: 'sh-field-label', htmlFor: uid + '-name' }, t('add.name')),
                h('input', {
                  id: uid + '-name', className: 'sh-input sh-add-name', type: 'text', value: name, maxLength: 100, autoComplete: 'off', spellCheck: false,
                  placeholder: t('add.namePlaceholder'), 'aria-invalid': nameInvalid ? 'true' : undefined, disabled: submitting,
                  onChange: event => { setName(event.target.value); setFormError(null); },
                }),
                nameInvalid
                  ? h('div', { className: 'sh-field-error', role: 'alert' }, h(Glyph, { name: 'alert', size: 13 }), t('error.invalid_name'))
                  : h('div', { className: 'sh-field-hint' }, t('add.nameHint')),
              ),
              h('div', { className: 'sh-field' },
                h('label', { className: 'sh-field-label', htmlFor: uid + '-description' }, t('add.description')),
                h('textarea', {
                  id: uid + '-description', className: 'sh-input sh-textarea', rows: 3, maxLength: 4000, value: description, disabled: submitting,
                  placeholder: t('add.descriptionPlaceholder'), onChange: event => { setDescription(event.target.value); setFormError(null); },
                }),
              ),
              h('div', { className: 'sh-field' },
                h('label', { className: 'sh-field-label', htmlFor: uid + '-when' }, t('add.whenToUse')),
                h('textarea', {
                  id: uid + '-when', className: 'sh-input sh-textarea', rows: 2, maxLength: 2000, value: whenToUse, disabled: submitting,
                  placeholder: t('add.whenToUsePlaceholder'), onChange: event => setWhenToUse(event.target.value),
                }),
              ),
              h('div', { className: 'sh-field' },
                h('label', { className: 'sh-field-label', htmlFor: uid + '-instructions' }, t('add.instructions')),
                h('textarea', {
                  id: uid + '-instructions', className: 'sh-input sh-textarea sh-add-instructions', rows: 10, maxLength: 400000, value: instructions, disabled: submitting,
                  placeholder: t('add.instructionsPlaceholder'), onChange: event => { setInstructions(event.target.value); setFormError(null); },
                }),
              ),
              h('fieldset', { className: 'sh-add-fieldset' },
                h('legend', { className: 'sh-field-label' }, t('add.invocation')),
                checkbox(uid + '-model', modelInvocable, setModelInvocable, 'add.modelInvocable'),
                checkbox(uid + '-user', userInvocable, setUserInvocable, 'add.userInvocable'),
              ),
              formError ? h('div', { className: 'sh-field-error sh-form-error', role: 'alert' }, h(Glyph, { name: 'alert', size: 14 }), formError) : null,
              h('div', { className: 'sh-add-actions' },
                h('button', { type: 'button', className: 'sh-btn', disabled: submitting, onClick: onBack }, t('detail.uninstallCancel')),
                h('button', { type: 'button', className: 'sh-btn sh-btn-primary', disabled: submitting, onClick: () => { void submitCreate(); } }, submitting ? t('add.creating') : t('add.create')),
              ),
            )
          : h('div', { className: 'sh-panel sh-add-form', role: 'form', 'aria-label': t('add.tab.import') },
              h('p', { className: 'sh-add-intro' }, t('add.importIntro')),
              h('div', { className: 'sh-field sh-add-first' },
                h('label', { className: 'sh-field-label', htmlFor: uid + '-import-text' }, t('add.importPaste')),
                h('textarea', {
                  id: uid + '-import-text', className: 'sh-input sh-textarea sh-import-textarea', rows: 12, value: importText, disabled: submitting,
                  placeholder: t('add.importPastePlaceholder'), spellCheck: false,
                  onChange: event => { setImportText(event.target.value); setPickedName(''); setPickedSize(0); if (folderFiles.length > 0) { setFolderFiles([]); setFolderLabel(''); } setFormError(null); },
                }),
                pickedName ? h('div', { className: 'sh-file-summary' },
                  h(Glyph, { name: 'check', size: 14 }),
                  h('span', null, t('add.fileChosen', { name: pickedName, size: formatBytes(pickedSize) })),
                  h('button', { type: 'button', className: 'sh-mini-btn', disabled: submitting, onClick: clearImportSource }, t('add.clearSelection')),
                ) : null,
              ),
              h('div', { className: 'sh-add-or' }, h('span', null, t('add.or'))),
              h('div', { className: 'sh-import-picks' },
                h('button', { type: 'button', className: 'sh-btn', disabled: submitting, onClick: () => mdInputRef.current?.click() }, h(Glyph, { name: 'upload', size: 14 }), t('add.pickMd')),
                h('button', { type: 'button', className: 'sh-btn', disabled: submitting, onClick: () => folderInputRef.current?.click() }, h(Glyph, { name: 'folder', size: 14 }), t('add.pickFolder')),
              ),
              folderFiles.length > 0 ? h('div', { className: 'sh-file-summary' },
                h(Glyph, { name: 'folder', size: 14 }),
                h('span', null, t('add.folderChosen', { count: folderFiles.length, size: formatBytes(folderBytes) }) + (folderLabel ? ' · ' + folderLabel : '')),
                h('button', { type: 'button', className: 'sh-mini-btn', disabled: submitting, onClick: clearImportSource }, t('add.clearSelection')),
              ) : null,
              h('input', { ref: mdInputRef, type: 'file', accept: '.md,.markdown,text/markdown', style: { display: 'none' }, tabIndex: -1, 'aria-hidden': true, onChange: event => { void pickMarkdown(event); } }),
              h('input', { ref: folderInputRef, type: 'file', multiple: true, webkitdirectory: '', directory: '', style: { display: 'none' }, tabIndex: -1, 'aria-hidden': true, onChange: pickFolder }),
              h('p', { className: 'sh-hint' }, t('add.pasteHint')),
              h('p', { className: 'sh-hint' }, t('add.sizeLimit')),
              formError ? h('div', { className: 'sh-field-error sh-form-error', role: 'alert' }, h(Glyph, { name: 'alert', size: 14 }), formError) : null,
              h('div', { className: 'sh-add-actions' },
                h('button', { type: 'button', className: 'sh-btn', disabled: submitting, onClick: onBack }, t('detail.uninstallCancel')),
                h('button', { type: 'button', className: 'sh-btn sh-btn-primary', disabled: submitting, onClick: () => { void submitImport(); } }, submitting ? t('add.importing') : t('add.import')),
              ),
            ),
      );
    }

    /* ------------------------------------------------------------- trash */

    function TrashView({ state, t, pending, onRestore, onPurge }) {
      const [confirmId, setConfirmId] = useState(null);
      const entries = Array.isArray(state.trash) ? state.trash : [];
      return h('section', { className: 'sh-trash' },
        h('div', { className: 'sh-trash-head' },
          h('h2', null, t('trash.title')),
          h('p', null, t('trash.intro')),
        ),
        entries.length === 0
          ? h('div', { className: 'sh-panel sh-state-panel' },
              h('div', { className: 'sh-state-icon' }, h(Glyph, { name: 'trash', size: 23 })),
              h('h2', null, t('trash.emptyTitle')),
              h('p', null, t('trash.emptyBody')),
            )
          : h('div', { className: 'sh-trash-list' },
              ...entries.map(entry => {
                const restoring = pending['restore:' + entry.id] === true;
                const purging = pending['purge:' + entry.id] === true;
                const confirming = confirmId === entry.id;
                return h('article', { className: 'sh-trash-card', key: entry.id, 'data-trash-name': entry.name },
                  h('div', { className: 'sh-trash-row' },
                    h('div', { className: 'sh-trash-icon' }, h(Glyph, { name: 'trash', size: 18 })),
                    h('div', { className: 'sh-trash-info' },
                      h('div', { className: 'sh-trash-title-row' },
                        h('h3', null, entry.name),
                        h('span', { className: 'sh-trash-time' }, t('trash.deletedAt', { time: formatWhen(entry.deletedAt) })),
                      ),
                      entry.description ? h('p', { className: 'sh-trash-desc' }, entry.description) : null,
                      h('div', { className: 'sh-trash-meta' },
                        h('span', null, sourceLabel(t, entry.source)),
                        h('code', { className: 'sh-trash-path' }, entry.items.map(item => item.originalPath).join(' ; ')),
                      ),
                    ),
                    confirming ? null : h('div', { className: 'sh-trash-actions' },
                      h('button', { type: 'button', className: 'sh-btn', disabled: restoring || purging, onClick: () => { void onRestore(entry); } }, h(Glyph, { name: 'restore', size: 14 }), restoring ? t('trash.restoring') : t('trash.restore')),
                      h('button', { type: 'button', className: 'sh-btn sh-btn-danger-outline', disabled: restoring || purging, onClick: () => setConfirmId(entry.id) }, h(Glyph, { name: 'trash', size: 13 }), t('trash.purge')),
                    ),
                  ),
                  confirming ? h('div', { className: 'sh-confirm sh-confirm-wide', role: 'alertdialog', 'aria-label': t('trash.purgeConfirmTitle', { name: entry.name }) },
                    h('strong', { className: 'sh-confirm-title' }, h(Glyph, { name: 'alert', size: 15 }), t('trash.purgeConfirmTitle', { name: entry.name })),
                    h('p', null, t('trash.purgeConfirmBody')),
                    h('div', { className: 'sh-confirm-actions' },
                      h('button', { type: 'button', className: 'sh-btn', autoFocus: true, disabled: purging, onClick: () => setConfirmId(null) }, t('trash.purgeCancel')),
                      h('button', { type: 'button', className: 'sh-btn sh-btn-danger', disabled: purging, onClick: () => { void onPurge(entry); } }, purging ? t('trash.purging') : t('trash.purgeConfirm')),
                    ),
                  ) : null,
                );
              }),
            ),
      );
    }

    /* --------------------------------------------------------------- page */

    function Notice({ notice, t, onDismiss }) {
      if (!notice) return null;
      return h('div', { className: 'sh-toast', 'data-kind': notice.kind, role: notice.kind === 'error' ? 'alert' : 'status' },
        h('span', { className: 'sh-toast-icon' }, h(Glyph, { name: notice.kind === 'error' ? 'alert' : 'check', size: 16 })),
        h('span', { className: 'sh-toast-text' }, notice.text),
        h('button', { type: 'button', className: 'sh-toast-close', 'aria-label': t('notice.dismiss'), onClick: onDismiss }, h(Glyph, { name: 'close', size: 14 })),
      );
    }

    function SkillsHubPage({ t }) {
      const [status, setStatus] = useState('loading');
      const [data, setData] = useState(null);
      const [error, setError] = useState(null);
      const [refreshing, setRefreshing] = useState(false);
      const [pending, setPending] = useState({});
      const [notice, setNotice] = useState(null);
      const [query, setQuery] = useState('');
      const [view, setView] = useState('all');
      const [category, setCategory] = useState(null);
      const [origin, setOrigin] = useState('all');
      const [selectedName, setSelectedName] = useState(null);
      const [adding, setAdding] = useState(false);
      const [showingTrash, setShowingTrash] = useState(false);
      const dataRef = useRef(null);
      const pendingRef = useRef({});
      const requestId = useRef(0);
      const noticeTimer = useRef(null);
      const pageRef = useRef(null);
      const listScrollRef = useRef(0);
      const openerRef = useRef(null);
      const restoreListRef = useRef(false);

      const applyState = useCallback(next => {
        dataRef.current = next;
        setData(next);
        setStatus('ready');
      }, []);

      const dismissNotice = useCallback(() => {
        if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
        noticeTimer.current = null;
        setNotice(null);
      }, []);

      const showNotice = useCallback((kind, text) => {
        if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
        setNotice({ kind, text });
        noticeTimer.current = setTimeout(() => { noticeTimer.current = null; setNotice(null); }, kind === 'success' ? 4800 : 9000);
      }, []);

      useEffect(() => () => { if (noticeTimer.current !== null) clearTimeout(noticeTimer.current); }, []);

      const load = useCallback(async (options) => {
        const quiet = options && options.quiet === true;
        const id = ++requestId.current;
        if (quiet) setRefreshing(true);
        else if (dataRef.current === null) setStatus('loading');
        setError(null);
        try {
          const payload = await requestJson('/state', options && options.signal ? { signal: options.signal } : undefined);
          if (id !== requestId.current) return;
          applyState(payload.state);
          setError(null);
        } catch (caught) {
          if (id !== requestId.current) return;
          if (caught && caught.name === 'AbortError') return;
          setError(caught && caught.message ? caught.message : String(caught));
          if (dataRef.current === null) setStatus('error');
        } finally {
          if (id === requestId.current) setRefreshing(false);
        }
      }, [applyState]);

      useEffect(() => {
        const controller = new AbortController();
        void load({ signal: controller.signal });
        return () => controller.abort();
      }, [load]);

      useEffect(() => {
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible' && Object.keys(pendingRef.current).length === 0) void load({ quiet: true });
        }, 15000);
        return () => clearInterval(timer);
      }, [load]);

      useEffect(() => {
        const handleVisible = () => {
          if (document.visibilityState === 'visible' && Object.keys(pendingRef.current).length === 0) void load({ quiet: true });
        };
        document.addEventListener('visibilitychange', handleVisible);
        return () => document.removeEventListener('visibilitychange', handleVisible);
      }, [load]);

      const setBusy = useCallback((key, busy) => {
        const next = { ...pendingRef.current };
        if (busy) next[key] = true; else delete next[key];
        pendingRef.current = next;
        setPending(next);
      }, []);

      const toggleEnabled = useCallback(async (skill, enabled) => {
        const key = 'toggle:' + skill.name;
        if (pendingRef.current[key]) return;
        setBusy(key, true);
        try {
          const payload = await requestJson('/toggle', { method: 'POST', body: { name: skill.name, enabled } });
          applyState(payload.state);
          const base = t(enabled ? 'notice.enabled' : 'notice.disabled', { name: skill.name });
          const warnings = Array.isArray(payload.warnings) ? payload.warnings : [];
          showNotice(warnings.length > 0 ? 'info' : 'success', warnings.length > 0 ? base + ' ' + warnings.join(' ') : base);
        } catch (caught) {
          showNotice('error', t('notice.toggleFailed', { name: skill.name, error: displayError(t, caught) }));
        } finally {
          setBusy(key, false);
        }
      }, [applyState, setBusy, showNotice, t]);

      const saveOrganization = useCallback(async (skill, patch) => {
        const key = 'org:' + skill.name;
        if (pendingRef.current[key]) return null;
        if (patch.favorite !== undefined) setBusy('fav:' + skill.name, true);
        setBusy(key, true);
        try {
          const payload = await requestJson('/organize', { method: 'POST', body: { name: skill.name, ...patch } });
          applyState(payload.state);
          showNotice('success', t('notice.saved', { name: skill.name }));
          return payload.state;
        } catch (caught) {
          showNotice('error', t('notice.saveFailed', { name: skill.name, error: displayError(t, caught) }));
          return null;
        } finally {
          setBusy(key, false);
          if (patch.favorite !== undefined) setBusy('fav:' + skill.name, false);
        }
      }, [applyState, setBusy, showNotice, t]);

      const skills = data && Array.isArray(data.skills) ? data.skills : [];
      const originCounts = useMemo(() => {
        const counts = { all: skills.length, local: 0, project: 0, builtin: 0, other: 0 };
        for (const skill of skills) if (Object.prototype.hasOwnProperty.call(counts, skill.origin)) counts[skill.origin] += 1;
        return counts;
      }, [skills]);

      const viewCounts = useMemo(() => ({
        all: skills.length,
        favorite: skills.filter(skill => skill.favorite).length,
        available: skills.filter(skill => !skill.disabledByHub && (skill.invocation.modelInvocable || skill.invocation.userInvocable)).length,
        disabled: skills.filter(skill => skill.disabledByHub).length,
        toggleable: skills.filter(skill => skill.canToggle).length,
      }), [skills]);

      const filtered = useMemo(() => {
        const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const result = skills.filter(skill => {
          if (view === 'favorite' && !skill.favorite) return false;
          if (view === 'disabled' && !skill.disabledByHub) return false;
          if (view === 'toggleable' && !skill.canToggle) return false;
          if (view === 'available' && (skill.disabledByHub || !(skill.invocation.modelInvocable || skill.invocation.userInvocable))) return false;
          if (category === '__uncategorized__' && skill.category !== '') return false;
          if (category !== null && category !== '__uncategorized__' && skill.category !== category) return false;
          if (origin !== 'all' && skill.origin !== origin) return false;
          if (tokens.length > 0) {
            const haystack = [skill.name, skill.description, skill.whenToUse, skill.category, skill.provider, skill.source, skill.note, ...(skill.tags || [])].join('\n').toLowerCase();
            if (!tokens.every(token => haystack.includes(token))) return false;
          }
          return true;
        });
        result.sort((left, right) => {
          if (left.favorite !== right.favorite) return left.favorite ? -1 : 1;
          return left.name.localeCompare(right.name);
        });
        return result;
      }, [skills, query, view, category, origin]);

      const filtersActive = query.trim() !== '' || view !== 'all' || category !== null || origin !== 'all';
      const resetFilters = useCallback(() => { setQuery(''); setView('all'); setCategory(null); setOrigin('all'); }, []);
      const openSkill = useCallback(name => {
        if (pageRef.current) listScrollRef.current = pageRef.current.scrollTop;
        openerRef.current = name;
        setSelectedName(name);
        if (pageRef.current) pageRef.current.scrollTop = 0;
      }, []);
      const closeSkill = useCallback(() => { restoreListRef.current = true; setSelectedName(null); }, []);
      const toggleFavorite = useCallback(skill => saveOrganization(skill, { favorite: !skill.favorite }), [saveOrganization]);

      const uninstallSkill = useCallback(async skill => {
        const key = 'uninstall:' + skill.name;
        if (pendingRef.current[key]) return false;
        setBusy(key, true);
        try {
          const payload = await requestJson('/uninstall', { method: 'POST', body: { name: skill.name } });
          applyState(payload.state);
          restoreListRef.current = true;
          setSelectedName(null);
          const warnings = Array.isArray(payload.warnings) ? payload.warnings : [];
          const base = t('notice.uninstalled', { name: skill.name });
          showNotice(warnings.length > 0 ? 'info' : 'success', warnings.length > 0 ? base + ' ' + warnings.join(' ') : base);
          return true;
        } catch (caught) {
          showNotice('error', t('notice.uninstallFailed', { name: skill.name, error: displayError(t, caught) }));
          return false;
        } finally {
          setBusy(key, false);
        }
      }, [applyState, setBusy, showNotice, t]);

      const restoreTrashEntry = useCallback(async entry => {
        const key = 'restore:' + entry.id;
        if (pendingRef.current[key]) return false;
        setBusy(key, true);
        try {
          const payload = await requestJson('/restore', { method: 'POST', body: { id: entry.id } });
          applyState(payload.state);
          const warnings = Array.isArray(payload.warnings) ? payload.warnings : [];
          const base = t('notice.restored', { name: entry.name });
          showNotice(warnings.length > 0 ? 'info' : 'success', warnings.length > 0 ? base + ' ' + warnings.join(' ') : base);
          return true;
        } catch (caught) {
          showNotice('error', t('notice.restoreFailed', { name: entry.name, error: displayError(t, caught) }));
          return false;
        } finally {
          setBusy(key, false);
        }
      }, [applyState, setBusy, showNotice, t]);

      const purgeTrashEntry = useCallback(async entry => {
        const key = 'purge:' + entry.id;
        if (pendingRef.current[key]) return false;
        setBusy(key, true);
        try {
          const payload = await requestJson('/purge', { method: 'POST', body: { id: entry.id } });
          applyState(payload.state);
          showNotice('success', t('notice.purged', { name: entry.name }));
          return true;
        } catch (caught) {
          showNotice('error', t('notice.purgeFailed', { name: entry.name, error: displayError(t, caught) }));
          return false;
        } finally {
          setBusy(key, false);
        }
      }, [applyState, setBusy, showNotice, t]);

      const openAdd = useCallback(() => {
        setAdding(true);
        setShowingTrash(false);
        setSelectedName(null);
        if (pageRef.current) pageRef.current.scrollTop = 0;
      }, []);
      const closeAdd = useCallback(() => setAdding(false), []);
      const handleCreated = useCallback(payload => {
        if (payload && payload.state) applyState(payload.state);
        setAdding(false);
        setShowingTrash(false);
        showNotice('success', t('notice.added', { name: payload.name }));
        setSelectedName(payload.name);
        if (pageRef.current) pageRef.current.scrollTop = 0;
      }, [applyState, setSelectedName, showNotice, t]);

      const selectedSkill = selectedName === null ? null : skills.find(skill => skill.name === selectedName) || null;
      useEffect(() => {
        if (selectedName !== null || !restoreListRef.current || pageRef.current === null) return;
        restoreListRef.current = false;
        const scroller = pageRef.current;
        scroller.scrollTop = listScrollRef.current;
        const buttons = scroller.querySelectorAll('[data-skill-open]');
        for (const button of buttons) {
          if (button.getAttribute('data-skill-open') === openerRef.current) {
            button.focus({ preventScroll: true });
            break;
          }
        }
      }, [selectedName]);
      useEffect(() => {
        if (selectedName !== null && data && !skills.some(skill => skill.name === selectedName)) setSelectedName(null);
      }, [selectedName, data, skills]);

      const stats = data ? data.stats : { total: 0, modelVisible: 0, favorites: 0, categories: 0 };
      const header = h('header', { className: 'sh-hero' },
        h('div', { className: 'sh-hero-copy' },
          h('h1', null, t('page.title')),
          h('p', null, t('page.intro')),
        ),
        h('div', { className: 'sh-hero-actions' },
          h('button', { type: 'button', className: 'sh-btn sh-btn-primary sh-add-open', onClick: openAdd }, h(Glyph, { name: 'plus', size: 15 }), t('add.open')),
          h('button', { type: 'button', className: 'sh-btn sh-refresh', disabled: refreshing, onClick: () => { void load({ quiet: true }); } },
            h('span', { className: 'sh-refresh-icon' + (refreshing ? ' is-spinning' : '') }, h(Glyph, { name: 'refresh', size: 15 })),
            refreshing ? t('page.refreshing') : t('page.refresh'),
          ),
        ),
      );

      const noticeNode = h(Notice, { notice, t, onDismiss: dismissNotice });

      if (status === 'loading') {
        return h('div', { className: 'sh-page', ref: pageRef },
          h('style', null, PAGE_CSS),
          header,
          h('div', { className: 'sh-skeleton-grid', 'aria-label': t('page.loading'), role: 'status' },
            ...Array.from({ length: 6 }, (_, index) => h('div', { key: index, className: 'sh-skeleton-card' }, h('span', { className: 'sh-skeleton sh-skeleton-mono' }), h('span', { className: 'sh-skeleton sh-skeleton-line is-title' }), h('span', { className: 'sh-skeleton sh-skeleton-line' }), h('span', { className: 'sh-skeleton sh-skeleton-line is-short' }))),
          ),
          h('p', { className: 'sh-loading-text', role: 'status' }, t('page.loading')),
          noticeNode,
        );
      }

      if (status === 'error' || data === null) {
        return h('div', { className: 'sh-page', ref: pageRef },
          h('style', null, PAGE_CSS),
          header,
          h('div', { className: 'sh-panel sh-state-panel', role: 'alert' },
            h('div', { className: 'sh-state-icon is-error' }, h(Glyph, { name: 'alert', size: 22 })),
            h('h2', null, t('empty.title')),
            h('p', null, t('page.loadError', { error: error || 'unknown error' })),
            h('p', { className: 'sh-muted' }, t('empty.body')),
            h('button', { type: 'button', className: 'sh-btn sh-btn-primary', onClick: () => { void load(); } }, t('page.retry')),
          ),
          noticeNode,
        );
      }

      if (adding) {
        return h('div', { className: 'sh-page', ref: pageRef },
          h('style', null, PAGE_CSS),
          h(AddSkillView, { t, onBack: closeAdd, onCreated: handleCreated }),
          noticeNode,
        );
      }

      if (selectedSkill) {
        return h('div', { className: 'sh-page', ref: pageRef },
          h('style', null, PAGE_CSS),
          h(SkillDetail, {
            key: selectedSkill.name, skill: selectedSkill, state: data, t, pending,
            onBack: closeSkill, onSave: saveOrganization, onToggle: (skill, enabled) => { void toggleEnabled(skill, enabled); }, onUninstall: uninstallSkill,
          }),
          noticeNode,
        );
      }

      const errors = Array.isArray(data.errors) ? data.errors : [];
      const showIncomplete = data.complete === false || errors.length > 0;
      const relaxedContext = query.trim() === '' && category === null && origin === 'all';
      const emptyCopy = relaxedContext && view === 'favorite'
        ? { icon: 'star', title: 'list.noFavorites.title', body: 'list.noFavorites.body', action: 'all' }
        : relaxedContext && view === 'disabled'
          ? { icon: 'library', title: 'list.noDisabled.title', body: 'list.noDisabled.body', action: 'all' }
          : { icon: 'search', title: 'list.noMatch.title', body: 'list.noMatch.body', action: 'reset' };

      return h('div', { className: 'sh-page', ref: pageRef },
        h('style', null, PAGE_CSS),
        header,
        error ? h('div', { className: 'sh-banner', role: 'alert' }, h(Glyph, { name: 'alert', size: 15 }), h('span', null, t('page.partialRefresh', { error }))) : null,
        showIncomplete ? h('div', { className: 'sh-banner is-warn', role: 'status' }, h(Glyph, { name: 'alert', size: 15 }), h('span', null, t('page.incomplete') + (errors.length > 0 ? ' ' + errors.join(' ') : ''))) : null,
        h('div', { className: 'sh-stats' },
          h(Stat, { value: stats.total, label: t('stat.total') }),
          h(Stat, { value: stats.modelVisible, label: t('stat.visible') }),
          h(Stat, { value: stats.favorites, label: t('stat.favorites') }),
          h(Stat, { value: stats.categories, label: t('stat.categories') }),
          stats.disabled > 0 ? h(Stat, { value: stats.disabled, label: t('stat.disabled') }) : null,
        ),
        h('div', { className: 'sh-layout' },
          h('aside', { className: 'sh-rail', 'aria-label': t('page.title') },
            h('div', { className: 'sh-rail-group' },
              h('div', { className: 'sh-rail-title' }, t('rail.views')),
              ...['all', 'favorite', 'available', 'toggleable', 'disabled'].map(id => h(RailButton, {
                key: id, active: !showingTrash && view === id, label: t('view.' + id), count: viewCounts[id], onClick: () => { setShowingTrash(false); setView(id); },
              })),
              h(RailButton, {
                active: showingTrash, label: t('view.trash'), count: data.stats.trash ?? 0,
                onClick: () => { setSelectedName(null); setShowingTrash(true); },
              }),
            ),
            h('div', { className: 'sh-rail-group' },
              h('div', { className: 'sh-rail-title' }, t('rail.categories')),
              ...data.categories.map(entry => h(RailButton, {
                key: entry.name, active: !showingTrash && category === entry.name, label: entry.name, count: entry.count,
                dot: true, onClick: () => { setShowingTrash(false); setCategory(current => current === entry.name ? null : entry.name); },
              })),
              h(RailButton, {
                active: !showingTrash && category === '__uncategorized__', label: t('category.uncategorized'),
                count: skills.filter(skill => skill.category === '').length,
                onClick: () => { setShowingTrash(false); setCategory(current => current === '__uncategorized__' ? null : '__uncategorized__'); },
              }),
            ),
            h('div', { className: 'sh-rail-group' },
              h('div', { className: 'sh-rail-title' }, t('rail.sources')),
              ...['local', 'project', 'builtin', 'other'].filter(id => originCounts[id] > 0).map(id => h(RailButton, {
                key: id, active: !showingTrash && origin === id, label: t('origin.' + id), count: originCounts[id],
                onClick: () => { setShowingTrash(false); setOrigin(current => current === id ? 'all' : id); },
              })),
            ),
          ),
          h('main', { className: 'sh-main' },
            showingTrash
              ? h(TrashView, { state: data, t, pending, onRestore: restoreTrashEntry, onPurge: purgeTrashEntry })
              : h(React.Fragment, null,
                  h('div', { className: 'sh-toolbar' },
                    h('div', { className: 'sh-search' },
                      h('span', { className: 'sh-search-icon' }, h(Glyph, { name: 'search', size: 15 })),
                      h('input', {
                        type: 'search', value: query, 'aria-label': t('search.label'), placeholder: t('search.placeholder'), autoComplete: 'off', spellCheck: false,
                        onChange: event => setQuery(event.target.value),
                      }),
                      query !== '' ? h('button', { type: 'button', className: 'sh-search-clear', 'aria-label': t('search.clear'), onClick: () => setQuery('') }, h(Glyph, { name: 'close', size: 13 })) : null,
                    ),
                    h('span', { className: 'sh-results-count', role: 'status' }, t('results.count', { shown: filtered.length, total: skills.length })),
                    filtersActive ? h('button', { type: 'button', className: 'sh-clear-filters', onClick: resetFilters }, t('filter.clear')) : null,
                  ),
                  skills.length === 0
                    ? h('div', { className: 'sh-panel sh-state-panel' },
                        h('div', { className: 'sh-state-icon' }, h(Glyph, { name: 'library', size: 24 })),
                        h('h2', null, t('list.empty.title')),
                        h('p', null, t('list.empty.body')),
                      )
                    : filtered.length === 0
                      ? h('div', { className: 'sh-panel sh-state-panel' },
                          h('div', { className: 'sh-state-icon' }, h(Glyph, { name: emptyCopy.icon, size: 22 })),
                          h('h2', null, t(emptyCopy.title)),
                          h('p', null, t(emptyCopy.body)),
                          h('button', { type: 'button', className: 'sh-btn', onClick: () => { if (emptyCopy.action === 'all') setView('all'); else resetFilters(); } }, t(emptyCopy.action === 'all' ? 'empty.browseAll' : 'list.noMatch.reset')),
                        )
                      : h('div', { className: 'sh-grid' },
                          ...filtered.map(skill => h(SkillCard, {
                            key: skill.name, skill, t, pending,
                            onOpen: openSkill, onFavorite: toggleFavorite,
                            onToggle: (target, next) => { void toggleEnabled(target, next); },
                          })),
                        ),
                ),
          ),
        ),
        noticeNode,
      );
    }

    /* ----------------------------------------------------------------- CSS */

    const PAGE_CSS = `
.sh-page{--sh-brand:var(--dsw-alias-brand-primary);--sh-text:var(--dsw-alias-label-primary);--sh-sub:var(--dsw-alias-label-secondary);--sh-line:var(--dsw-alias-border-l1);--sh-line-strong:var(--dsw-alias-border-l2);--sh-surface:var(--dsw-alias-bg-layer-1);--sh-surface-2:var(--dsw-alias-bg-layer-2);height:100%;overflow-y:auto;box-sizing:border-box;padding:26px 28px 92px;color:var(--sh-text);font-family:inherit;font-size:13px;line-height:1.5;scroll-behavior:smooth;}
.sh-page *{box-sizing:border-box;}
.sh-page button,.sh-page input,.sh-page textarea{font-family:inherit;}
.sh-page button:focus-visible,.sh-page input:focus-visible,.sh-page textarea:focus-visible,.sh-page pre:focus-visible{outline:2px solid var(--sh-brand);outline-offset:2px;}
.sh-page h1,.sh-page h2,.sh-page p{margin-top:0;}
.sh-hero{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;max-width:1160px;margin:0 auto;}
.sh-hero-copy{min-width:0;}
.sh-hero h1{margin:0 0 6px;font-size:22px;line-height:1.3;font-weight:650;letter-spacing:-.015em;}
.sh-hero p{margin:0;max-width:680px;color:var(--sh-sub);font-size:13px;line-height:1.65;}
.sh-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:6px 12px;border:1px solid var(--sh-line-strong);border-radius:8px;background:var(--sh-surface);color:var(--sh-text);font-size:12px;font-weight:500;line-height:1.2;cursor:pointer;white-space:nowrap;transition:background .12s ease,border-color .12s ease,color .12s ease;}
.sh-btn:hover:not(:disabled){background:var(--sh-surface-2);}
.sh-btn:disabled{opacity:.55;cursor:default;}
.sh-btn-primary{border-color:var(--sh-brand);background:var(--sh-brand);color:var(--dsw-alias-bg-base);font-weight:600;}
.sh-btn-primary:hover:not(:disabled){background:var(--sh-brand);filter:brightness(1.06);}
.sh-btn-primary:disabled{opacity:1;border-color:var(--sh-line);background:var(--sh-surface-2);color:var(--sh-sub);}
.sh-refresh{flex:0 0 auto;margin-top:2px;}
.sh-refresh-icon{display:inline-flex;align-items:center;}
.sh-refresh-icon.is-spinning{animation:sh-spin .9s linear infinite;}
@keyframes sh-spin{to{transform:rotate(360deg);}}
.sh-stats{display:flex;flex-wrap:wrap;gap:10px;max-width:1160px;margin:18px auto 0;}
.sh-stat{display:flex;align-items:baseline;gap:7px;padding:8px 13px;border:1px solid var(--sh-line);border-radius:10px;background:var(--sh-surface);}
.sh-stat strong{font-size:18px;font-weight:650;line-height:1.2;font-variant-numeric:tabular-nums;}
.sh-stat span{font-size:11.5px;color:var(--sh-sub);}
.sh-banner{display:flex;align-items:flex-start;gap:8px;max-width:1160px;margin:12px auto 0;padding:9px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 42%,var(--sh-line));border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,var(--sh-surface));color:var(--sh-text);font-size:12px;line-height:1.6;}
.sh-banner>svg{color:var(--dsw-alias-state-error-primary);}
.sh-banner.is-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,var(--sh-line));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,var(--sh-surface));color:var(--sh-text);}
.sh-banner.is-warn>svg{color:var(--dsw-alias-state-warn-primary);}
.sh-banner svg{flex:0 0 auto;margin-top:2px;}
.sh-layout{display:grid;grid-template-columns:184px minmax(0,1fr);gap:22px;align-items:start;max-width:1160px;margin:16px auto 0;}
.sh-rail{position:sticky;top:0;display:flex;flex-direction:column;gap:16px;min-width:0;}
.sh-rail-group{display:flex;flex-direction:column;gap:1px;}
.sh-rail-title{padding:0 9px 5px;color:var(--sh-sub);font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;}
.sh-rail-btn{display:flex;align-items:center;gap:7px;width:100%;padding:6px 9px;border:none;border-radius:8px;background:transparent;color:var(--sh-sub);font-size:12.5px;line-height:1.45;text-align:left;cursor:pointer;transition:background .12s ease,color .12s ease;}
.sh-rail-btn:hover{background:var(--sh-surface-2);color:var(--sh-text);}
.sh-rail-btn[aria-pressed="true"]{background:color-mix(in srgb,var(--sh-brand) 11%,var(--sh-surface));color:var(--sh-brand);font-weight:600;}
.sh-rail-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto;}
.sh-rail-count{flex:0 0 auto;min-width:19px;padding:0 5px;border-radius:999px;background:var(--sh-surface-2);color:var(--sh-sub);font-size:10.5px;font-weight:500;line-height:18px;text-align:center;font-variant-numeric:tabular-nums;}
.sh-rail-btn[aria-pressed="true"] .sh-rail-count{background:color-mix(in srgb,var(--sh-brand) 14%,var(--sh-surface));color:var(--sh-brand);}
.sh-rail-dot{flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:var(--sh-sub);opacity:.6;}
.sh-rail-btn[aria-pressed="true"] .sh-rail-dot{background:var(--sh-brand);opacity:1;}
.sh-main{min-width:0;}
.sh-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:10px;min-height:34px;margin-bottom:12px;}
.sh-search{position:relative;flex:1 1 250px;max-width:390px;min-width:0;}
.sh-search-icon{position:absolute;left:10px;top:50%;display:flex;transform:translateY(-50%);color:var(--sh-sub);pointer-events:none;}
.sh-search input{width:100%;height:34px;padding:0 32px 0 32px;border:1px solid var(--sh-line);border-radius:9px;background:var(--sh-surface);color:var(--sh-text);font-size:12.5px;line-height:1.4;-webkit-appearance:none;appearance:none;}
.sh-search input::placeholder{color:var(--sh-sub);opacity:.82;}
.sh-search input:focus{outline:none;border-color:var(--sh-brand);box-shadow:0 0 0 2px color-mix(in srgb,var(--sh-brand) 18%,transparent);}
.sh-search input::-webkit-search-cancel-button{display:none;}
.sh-search-clear{position:absolute;right:5px;top:50%;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:none;border-radius:6px;background:transparent;color:var(--sh-sub);cursor:pointer;transform:translateY(-50%);}
.sh-search-clear:hover{background:var(--sh-surface-2);color:var(--sh-text);}
.sh-results-count{margin-right:auto;color:var(--sh-sub);font-size:11.5px;white-space:nowrap;}
.sh-clear-filters{padding:3px 0;border:none;background:transparent;color:var(--sh-brand);font-size:11.5px;cursor:pointer;white-space:nowrap;}
.sh-clear-filters:hover{text-decoration:underline;}
.sh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;align-items:stretch;}
.sh-card{display:flex;flex-direction:column;min-width:0;min-height:172px;padding:14px;border:1px solid var(--sh-line);border-radius:12px;background:var(--sh-surface);transition:border-color .15s ease,background .15s ease;}
.sh-card:hover{border-color:var(--sh-line-strong);}
.sh-card[data-status="disabled"]{background:color-mix(in srgb,var(--sh-surface) 82%,var(--sh-surface-2));}
.sh-card-top{display:flex;align-items:flex-start;gap:10px;min-width:0;}
.sh-mono{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border:1px solid color-mix(in srgb,var(--sh-tone) 24%,var(--sh-line));border-radius:10px;background:color-mix(in srgb,var(--sh-tone) 10%,var(--sh-surface));color:var(--sh-tone);font-size:14px;font-weight:700;line-height:1;}
.sh-mono.is-lg{width:48px;height:48px;border-radius:13px;font-size:19px;}
.sh-card-heading{flex:1 1 auto;min-width:0;}
.sh-card-title{display:block;max-width:100%;margin:0;padding:0;border:none;background:transparent;color:var(--sh-text);font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:12.5px;font-weight:650;line-height:1.5;text-align:left;overflow-wrap:anywhere;cursor:pointer;}
.sh-card-title:hover{color:var(--sh-brand);}
.sh-card-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:4px;font-size:11px;line-height:1.45;}
.sh-status{--sh-status-dot:var(--dsw-alias-state-idle-primary);display:inline-flex;align-items:center;gap:4px;color:var(--sh-text);font-weight:550;white-space:nowrap;}
.sh-status-dot{width:6px;height:6px;border-radius:50%;background:var(--sh-status-dot);flex:0 0 auto;}
.sh-status[data-status="enabled"]{--sh-status-dot:var(--dsw-alias-state-success-primary);}
.sh-status[data-status="model-only"]{--sh-status-dot:var(--sh-brand);}
.sh-status[data-status="manual-only"]{--sh-status-dot:var(--dsw-alias-state-warn-primary);}
.sh-status[data-status="disabled"]{color:var(--sh-sub);}
.sh-status[data-status="unavailable"]{color:var(--sh-sub);}
.sh-meta-dot{color:var(--sh-sub);opacity:.6;}
.sh-origin{color:var(--sh-sub);}
.sh-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;flex:0 0 auto;padding:0;border:none;border-radius:8px;background:transparent;color:var(--sh-sub);cursor:pointer;transition:background .12s ease,color .12s ease;}
.sh-icon-btn:hover:not(:disabled){background:var(--sh-surface-2);color:var(--sh-text);}
.sh-icon-btn:disabled{opacity:.5;cursor:default;}
.sh-star{margin:-3px -4px 0 0;}
.sh-star.is-on{color:var(--sh-brand);}
.sh-desc{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:10px 0 12px;color:var(--sh-sub);font-size:12px;line-height:1.65;min-height:20px;overflow-wrap:anywhere;}
.sh-card-bottom{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;min-height:28px;}
.sh-taxonomy{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;flex:1 1 auto;}
.sh-chip{display:inline-flex;align-items:center;gap:3px;max-width:150px;padding:2px 6px;border:1px solid var(--sh-line);border-radius:6px;background:var(--sh-surface-2);color:var(--sh-sub);font-size:10.5px;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.sh-chip svg{flex:0 0 auto;}
.sh-chip-category{color:var(--sh-text);background:var(--sh-surface-2);max-width:130px;}
.sh-chip-more{flex:0 0 auto;color:var(--sh-sub);}
.sh-chip-btn{font:inherit;font-size:11px;cursor:pointer;background:var(--sh-surface);}
.sh-chip-btn:hover{border-color:var(--sh-line-strong);color:var(--sh-text);}
.sh-chip-btn.is-on{border-color:color-mix(in srgb,var(--sh-brand) 40%,var(--sh-line));background:color-mix(in srgb,var(--sh-brand) 9%,var(--sh-surface));color:var(--sh-brand);}
.sh-chip-count{opacity:.65;font-size:10px;margin-left:2px;}
.sh-muted{color:var(--sh-sub);font-size:11.5px;}
.sh-card-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto;}
.sh-detail-link{display:inline-flex;align-items:center;gap:3px;padding:4px 2px;border:none;background:transparent;color:var(--sh-brand);font-size:11.5px;font-weight:500;cursor:pointer;white-space:nowrap;}
.sh-detail-link:hover{text-decoration:underline;}
.sh-switch{position:relative;display:inline-block;flex:0 0 auto;width:34px;height:20px;padding:0;border:1px solid var(--sh-line-strong);border-radius:999px;background:var(--sh-surface-2);cursor:pointer;transition:background .15s ease,border-color .15s ease;}
.sh-switch.is-on{border-color:var(--sh-brand);background:var(--sh-brand);}
.sh-switch:disabled{opacity:.55;cursor:default;}
.sh-switch-knob{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:left .15s ease;}
.sh-switch.is-on .sh-switch-knob{left:16px;background:var(--dsw-alias-bg-base);}
.sh-panel{border:1px solid var(--sh-line);border-radius:12px;background:var(--sh-surface);padding:17px 18px;}
.sh-panel h2{margin:0 0 10px;font-size:13px;line-height:1.4;font-weight:650;letter-spacing:.01em;}
.sh-state-panel{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:8px;padding:48px 24px;margin-top:8px;}
.sh-state-panel h2{margin:2px 0 0;font-size:15px;}
.sh-state-panel p{max-width:440px;margin:0;color:var(--sh-sub);font-size:12.5px;line-height:1.7;}
.sh-state-panel .sh-btn{margin-top:10px;}
.sh-state-icon{display:inline-flex;align-items:center;justify-content:center;width:46px;height:46px;border:1px solid color-mix(in srgb,var(--sh-brand) 24%,var(--sh-line));border-radius:13px;background:color-mix(in srgb,var(--sh-brand) 9%,var(--sh-surface));color:var(--sh-brand);}
.sh-state-icon.is-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--sh-line));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--sh-surface));color:var(--dsw-alias-state-error-primary);}
.sh-detail{max-width:1080px;margin:0 auto;}
.sh-back{display:inline-flex;align-items:center;gap:3px;margin:0 0 16px -4px;padding:4px 6px;border:none;border-radius:6px;background:transparent;color:var(--sh-sub);font-size:12px;cursor:pointer;}
.sh-back:hover{background:var(--sh-surface-2);color:var(--sh-text);}
.sh-leave-bar{display:flex;align-items:center;flex-wrap:wrap;gap:10px 12px;margin:-6px 0 16px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,var(--sh-line));border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,var(--sh-surface));color:var(--sh-text);font-size:12px;line-height:1.6;}
.sh-leave-bar>svg{flex:0 0 auto;color:var(--dsw-alias-state-warn-primary);}
.sh-leave-text{flex:1 1 220px;min-width:0;}
.sh-leave-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px;}
.sh-detail-hero{display:flex;align-items:flex-start;gap:13px;margin-bottom:18px;}
.sh-detail-heading{min-width:0;flex:1 1 auto;}
.sh-detail-heading h1{margin:1px 0 6px;font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:20px;line-height:1.35;font-weight:650;letter-spacing:-.01em;overflow-wrap:anywhere;}
.sh-detail-badges{margin-top:0;font-size:12px;gap:7px;}
.sh-fav-mark{display:inline-flex;align-items:center;gap:3px;color:var(--sh-brand);font-weight:500;}
.sh-detail-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:16px;align-items:start;}
.sh-detail-main{display:flex;flex-direction:column;gap:14px;min-width:0;}
.sh-detail-aside{min-width:0;position:sticky;top:0;}
.sh-lead{margin:0;color:var(--sh-text);font-size:13px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere;}
.sh-callout{margin-top:14px;padding:11px 12px;border-left:2px solid var(--sh-brand);border-radius:0 8px 8px 0;background:var(--sh-surface-2);}
.sh-callout-label{display:flex;align-items:center;gap:5px;margin-bottom:4px;color:var(--sh-sub);font-size:10.5px;font-weight:600;letter-spacing:.03em;}
.sh-callout p{margin:0;color:var(--sh-text);font-size:12.5px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;}
.sh-kv{display:flex;flex-direction:column;gap:9px;margin:0;}
.sh-kv>div{display:grid;grid-template-columns:108px minmax(0,1fr);gap:12px;align-items:baseline;}
.sh-kv dt{color:var(--sh-sub);font-size:11.5px;line-height:1.6;}
.sh-kv dd{margin:0;min-width:0;color:var(--sh-text);font-size:12px;line-height:1.65;overflow-wrap:anywhere;}
.sh-code-inline,.sh-path{font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:11px;line-height:1.6;}
.sh-code-inline{padding:1px 5px;border-radius:4px;background:var(--sh-surface-2);color:var(--sh-sub);}
.sh-path{display:block;padding:6px 8px;border:1px solid var(--sh-line);border-radius:6px;background:var(--sh-surface-2);color:var(--sh-sub);overflow-wrap:anywhere;}
.sh-path-row{display:flex;align-items:flex-start;gap:6px;min-width:0;}
.sh-path-row .sh-path{flex:1 1 auto;min-width:0;}
.sh-mini-btn{display:inline-flex;align-items:center;gap:4px;flex:0 0 auto;padding:4px 7px;border:1px solid var(--sh-line);border-radius:6px;background:var(--sh-surface);color:var(--sh-sub);font-size:10.5px;line-height:1.4;cursor:pointer;white-space:nowrap;}
.sh-mini-btn:hover{background:var(--sh-surface-2);color:var(--sh-text);}
.sh-toggle-box{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-top:15px;padding:12px 13px;border:1px solid var(--sh-line);border-radius:9px;background:var(--sh-surface-2);}
.sh-toggle-copy{min-width:0;}
.sh-toggle-copy strong{display:block;margin-bottom:3px;font-size:12.5px;font-weight:600;}
.sh-toggle-copy p{margin:0;color:var(--sh-sub);font-size:11.5px;line-height:1.65;}
.sh-inline-note{display:flex;align-items:flex-start;gap:8px;margin-top:15px;padding:11px 12px;border:1px solid var(--sh-line);border-radius:9px;background:var(--sh-surface-2);color:var(--sh-sub);font-size:11.5px;line-height:1.65;}
.sh-inline-note svg{flex:0 0 auto;margin-top:2px;}
.sh-inline-note.is-error{margin-top:0;border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 38%,var(--sh-line));color:var(--sh-text);flex-wrap:wrap;align-items:center;}
.sh-inline-note.is-error>svg{color:var(--dsw-alias-state-error-primary);}
.sh-section-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;}
.sh-section-head h2{margin:0;}
.sh-section-tools{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-left:auto;}
.sh-caption{color:var(--sh-sub);font-size:10.5px;line-height:1.5;}
.sh-skill-body{max-height:340px;overflow:auto;margin:0;padding:12px 13px;border:1px solid var(--sh-line);border-radius:8px;background:var(--sh-surface-2);color:var(--sh-text);font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:11.5px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;tab-size:2;}
.sh-hint{margin:-4px 0 14px;color:var(--sh-sub);font-size:11px;line-height:1.6;}
.sh-field{display:flex;flex-direction:column;gap:6px;margin-top:13px;}
.sh-field-label{color:var(--sh-sub);font-size:11px;font-weight:600;letter-spacing:.02em;}
.sh-input{width:100%;padding:8px 9px;border:1px solid var(--sh-line);border-radius:8px;background:var(--sh-surface);color:var(--sh-text);font-size:12px;line-height:1.55;}
.sh-input::placeholder{color:var(--sh-sub);opacity:.82;}
.sh-input:focus{outline:none;border-color:var(--sh-brand);box-shadow:0 0 0 2px color-mix(in srgb,var(--sh-brand) 18%,transparent);}
.sh-textarea{resize:vertical;min-height:86px;max-height:240px;}
.sh-counter{margin-top:-2px;color:var(--sh-sub);font-size:10px;text-align:right;font-variant-numeric:tabular-nums;}
.sh-field-error{display:flex;align-items:flex-start;gap:5px;padding:6px 8px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--sh-line));border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%,var(--sh-surface));color:var(--sh-text);font-size:11px;line-height:1.55;}
.sh-field-error>svg{flex:0 0 auto;margin-top:2px;color:var(--dsw-alias-state-error-primary);}
.sh-fav-toggle{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:7px 9px;border:1px solid var(--sh-line);border-radius:8px;background:var(--sh-surface);color:var(--sh-text);font-size:12px;cursor:pointer;text-align:center;}
.sh-fav-toggle:hover{background:var(--sh-surface-2);}
.sh-fav-toggle:disabled{opacity:.6;cursor:default;}
.sh-fav-toggle.is-on{border-color:color-mix(in srgb,var(--sh-brand) 40%,var(--sh-line));background:color-mix(in srgb,var(--sh-brand) 9%,var(--sh-surface));color:var(--sh-brand);font-weight:550;}
.sh-suggest{display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin-top:2px;}
.sh-suggest-label{flex:0 0 auto;color:var(--sh-sub);font-size:10px;margin-right:1px;}
.sh-tag-preview{display:flex;flex-wrap:wrap;gap:4px;min-height:0;}
.sh-save-row{display:flex;align-items:center;gap:8px;margin-top:17px;}
.sh-save-row .sh-btn-primary{flex:1 1 auto;}
.sh-save-state{margin-top:9px;color:var(--sh-sub);font-size:10.5px;line-height:1.5;text-align:center;}
.sh-save-state.is-dirty{color:var(--sh-text);font-weight:600;}
.sh-save-state.is-dirty::before{content:"";display:inline-block;width:6px;height:6px;margin-right:5px;border-radius:50%;background:var(--dsw-alias-state-warn-primary);vertical-align:1px;}
.sh-toast{position:fixed;left:50%;bottom:26px;z-index:40;display:flex;align-items:flex-start;gap:8px;width:max-content;max-width:min(620px,calc(100vw - 36px));padding:10px 10px 10px 12px;border:1px solid var(--sh-line-strong);border-radius:10px;background:var(--dsw-alias-bg-overlay);color:var(--sh-text);box-shadow:0 6px 24px color-mix(in srgb,var(--sh-text) 16%,transparent);font-size:12px;line-height:1.6;transform:translateX(-50%);}
.sh-toast[data-kind="success"] .sh-toast-icon{color:var(--dsw-alias-state-success-primary);}
.sh-toast[data-kind="error"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--sh-line-strong));}
.sh-toast[data-kind="error"] .sh-toast-icon{color:var(--dsw-alias-state-error-primary);}
.sh-toast[data-kind="info"] .sh-toast-icon{color:var(--dsw-alias-state-warn-primary);}
.sh-toast-icon{display:inline-flex;flex:0 0 auto;margin-top:2px;}
.sh-toast-text{min-width:0;overflow-wrap:anywhere;}
.sh-toast-close{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;flex:0 0 auto;margin:-2px -2px 0 1px;padding:0;border:none;border-radius:5px;background:transparent;color:var(--sh-sub);cursor:pointer;}
.sh-toast-close:hover{background:var(--sh-surface-2);color:var(--sh-text);}
.sh-skeleton-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;max-width:1160px;margin:18px auto 0;}
.sh-skeleton-card{min-height:172px;padding:14px;border:1px solid var(--sh-line);border-radius:12px;background:var(--sh-surface);}
.sh-skeleton{display:block;border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,var(--sh-surface));animation:sh-pulse 1.3s ease-in-out infinite alternate;}
.sh-skeleton-mono{width:34px;height:34px;border-radius:10px;margin-bottom:14px;}
.sh-skeleton-line{width:92%;height:10px;margin-top:9px;}
.sh-skeleton-line.is-title{width:56%;height:12px;margin-top:0;}
.sh-skeleton-line.is-short{width:36%;}
@keyframes sh-pulse{from{opacity:.55;}to{opacity:1;}}
.sh-loading-text{max-width:1160px;margin:12px auto 0;color:var(--sh-sub);font-size:11.5px;text-align:center;}
.sh-hero-actions{display:flex;align-items:center;flex-wrap:wrap;justify-content:flex-end;gap:8px;flex:0 0 auto;}
.sh-add-open{white-space:nowrap;}
.sh-btn-danger-outline{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--sh-line));color:var(--sh-text);}
.sh-btn-danger-outline:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,var(--sh-surface));}
.sh-btn-danger{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,var(--sh-line));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,var(--sh-surface));color:var(--sh-text);font-weight:600;}
.sh-btn-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 18%,var(--sh-surface));}
.sh-add{max-width:840px;margin:0 auto;}
.sh-add-head{display:flex;align-items:flex-start;gap:12px;margin:0 0 16px;}
.sh-add-mark{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:44px;height:44px;border:1px solid color-mix(in srgb,var(--sh-brand) 24%,var(--sh-line));border-radius:12px;background:color-mix(in srgb,var(--sh-brand) 9%,var(--sh-surface));color:var(--sh-brand);}
.sh-add-head h1{margin:1px 0 5px;font-size:21px;line-height:1.3;font-weight:650;letter-spacing:-.01em;}
.sh-add-head p{margin:0;max-width:680px;color:var(--sh-sub);font-size:12.5px;line-height:1.65;}
.sh-add-tabs{display:flex;gap:4px;width:max-content;max-width:100%;margin-bottom:12px;padding:3px;border:1px solid var(--sh-line);border-radius:9px;background:var(--sh-surface);overflow:auto;}
.sh-add-tab{display:inline-flex;align-items:center;gap:5px;padding:6px 11px;border:none;border-radius:7px;background:transparent;color:var(--sh-sub);font-size:12px;line-height:1.45;white-space:nowrap;cursor:pointer;}
.sh-add-tab:hover{color:var(--sh-text);}
.sh-add-tab.is-on{background:var(--sh-surface-2);color:var(--sh-text);font-weight:600;}
.sh-add-form{padding:18px;}
.sh-add-form .sh-add-first{margin-top:0;}
.sh-field-hint{color:var(--sh-sub);font-size:10.5px;line-height:1.55;}
.sh-add-instructions{min-height:200px;max-height:440px;}
.sh-import-textarea{min-height:200px;max-height:360px;font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:11.5px;}
.sh-add-fieldset{display:flex;flex-direction:column;gap:6px;margin:15px 0 0;padding:11px 12px;border:1px solid var(--sh-line);border-radius:9px;background:var(--sh-surface-2);}
.sh-add-fieldset legend{padding:0 4px;margin-left:-4px;}
.sh-check{display:flex;align-items:center;gap:7px;color:var(--sh-text);font-size:12px;line-height:1.55;cursor:pointer;}
.sh-check input{width:15px;height:15px;margin:0;accent-color:var(--sh-brand);}
.sh-add-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:18px;}
.sh-add-intro{margin:0 0 14px;color:var(--sh-sub);font-size:12px;line-height:1.7;}
.sh-add-or{display:flex;align-items:center;gap:10px;margin:14px 0;color:var(--sh-sub);font-size:11px;}
.sh-add-or::before,.sh-add-or::after{content:"";height:1px;flex:1;background:var(--sh-line);}
.sh-import-picks{display:flex;gap:8px;flex-wrap:wrap;}
.sh-file-summary{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:8px;padding:8px 10px;border:1px solid var(--sh-line);border-radius:8px;background:var(--sh-surface-2);color:var(--sh-text);font-size:11.5px;line-height:1.6;}
.sh-file-summary>svg{flex:0 0 auto;color:var(--dsw-alias-state-success-primary);}
.sh-file-summary>span{flex:1 1 220px;min-width:0;overflow-wrap:anywhere;}
.sh-file-summary .sh-mini-btn{margin-left:auto;}
.sh-form-error{margin-top:14px;}
.sh-danger-zone{margin-top:17px;padding-top:14px;border-top:1px solid var(--sh-line);}
.sh-danger-zone>.sh-btn{width:100%;}
.sh-danger-hint{margin:7px 0 0;color:var(--sh-sub);font-size:10.5px;line-height:1.55;text-align:center;}
.sh-confirm{margin-top:10px;padding:11px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 38%,var(--sh-line));border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%,var(--sh-surface));color:var(--sh-text);font-size:11.5px;line-height:1.65;}
.sh-confirm-title{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:650;line-height:1.5;}
.sh-confirm-title>svg{flex:0 0 auto;color:var(--dsw-alias-state-error-primary);}
.sh-confirm p{margin:5px 0 0;color:var(--sh-sub);font-size:11px;line-height:1.65;}
.sh-confirm-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:7px;margin-top:10px;}
.sh-confirm-wide{margin-top:12px;}
.sh-trash-head{margin-bottom:14px;}
.sh-trash-head h2{margin:0 0 5px;font-size:15px;line-height:1.4;font-weight:650;}
.sh-trash-head p{margin:0;max-width:680px;color:var(--sh-sub);font-size:12px;line-height:1.65;}
.sh-trash-list{display:flex;flex-direction:column;gap:10px;}
.sh-trash-card{padding:14px;border:1px solid var(--sh-line);border-radius:12px;background:var(--sh-surface);}
.sh-trash-row{display:flex;align-items:flex-start;flex-wrap:wrap;gap:10px 11px;}
.sh-trash-icon{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:36px;height:36px;border:1px solid var(--sh-line);border-radius:10px;background:var(--sh-surface-2);color:var(--sh-sub);}
.sh-trash-info{flex:1 1 260px;min-width:0;}
.sh-trash-title-row{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;}
.sh-trash-title-row h3{margin:0;font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:12.5px;line-height:1.5;font-weight:650;overflow-wrap:anywhere;}
.sh-trash-time{color:var(--sh-sub);font-size:10.5px;line-height:1.5;white-space:nowrap;}
.sh-trash-desc{margin:5px 0 0;color:var(--sh-sub);font-size:12px;line-height:1.6;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;}
.sh-trash-meta{display:flex;align-items:flex-start;flex-wrap:wrap;gap:4px 9px;margin-top:6px;color:var(--sh-sub);font-size:10.5px;line-height:1.55;}
.sh-trash-path{min-width:0;font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:10px;color:var(--sh-sub);overflow-wrap:anywhere;word-break:break-word;}
.sh-trash-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:7px;margin-left:auto;flex:0 0 auto;}
@media (prefers-reduced-motion:reduce){.sh-page{scroll-behavior:auto;}.sh-refresh-icon.is-spinning,.sh-skeleton{animation:none;}.sh-switch-knob,.sh-switch,.sh-card,.sh-btn{transition:none;}}
@media (max-width:980px){.sh-detail-layout{grid-template-columns:minmax(0,1fr);}.sh-detail-aside{position:static;}.sh-panel{padding:15px;}}
@media (max-width:820px){.sh-page{padding:20px 18px 88px;}.sh-layout{grid-template-columns:minmax(0,1fr);gap:14px;}.sh-rail{position:static;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;}.sh-rail-group{gap:1px;}.sh-rail-title{padding-left:6px;}.sh-rail-btn{padding:5px 6px;}.sh-search{max-width:none;}.sh-kv>div{grid-template-columns:96px minmax(0,1fr);gap:9px;}}
@media (max-width:520px){.sh-hero{flex-direction:column;gap:12px;}.sh-hero-actions{width:100%;justify-content:flex-start;}.sh-stats{gap:7px;}.sh-stat{padding:7px 10px;}.sh-stat strong{font-size:16px;}.sh-grid,.sh-skeleton-grid{grid-template-columns:minmax(0,1fr);}.sh-detail-heading h1{font-size:17px;}.sh-page{padding-left:14px;padding-right:14px;}.sh-kv>div{grid-template-columns:minmax(0,1fr);gap:1px;}.sh-toggle-box{gap:10px;}.sh-add-head h1{font-size:18px;}.sh-add-form{padding:14px;}.sh-add-actions .sh-btn{flex:1 1 auto;}.sh-trash-actions{width:100%;justify-content:flex-start;margin-left:0;}}
`;

    /* ---------------------------------------------------------- activation */

    const inject = ['slots', 'locale'];

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, 'zh', STRINGS.zh), 'skills-hub: zh dictionary');
      ctx.effect(() => ctx.locale.register(NS, 'en', STRINGS.en), 'skills-hub: en dictionary');
      const t = ctx.locale.bind(NS);
      ctx.slots.inject('main', () => ctx.slots.register(
        { name: 'main', key: PANEL_ID, locale: NS },
        () => h(SkillsHubPage, { t }),
      ));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
        { name: 'sidebar.panellist', id: PANEL_ID, order: 1, label: () => t('sidebar.label'), locale: NS },
        SkillsIcon,
      ));
    }

    return { inject, apply };
  },
});
