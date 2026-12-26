# dsh-skills-hub · Skills 收纳区

给 DeepSeek Harness 的侧边栏加一个「技能」入口，把所有预设可见的技能收进同一页，并用你自己的方式整理。当前版本面向 DSH `0.3.0-rc.4`。

## 功能

- **一处看全**：同时读取全局技能层和每个已声明 Agent 模式（标准、聊天、创造、PTC 等）的 standing scope，并覆盖最近活跃的已登记工作区（最多 8 个），按技能名称合并成一张卡片。不会因为全局层为空而显示“没有技能”。即使 DSH 的默认目录恰好是用户主目录、把 `~/.dsh/skills` 误标为 `project-dsh`，也会按真实路径归回“我的技能”，不会丢失开关。
- **搜索与视图**：按名称、描述、何时使用、分组、标签、备注搜索；快速切换全部、收藏、当前可用、可启停、已停用。
- **收纳整理**：为任意技能设置收藏、分组、标签和备注。整理信息保存在自己的状态文件，不写回技能正文。
- **技能详情**：查看完整描述、何时使用、调用状态、可用模式、来源与文件路径，并按需读取 `SKILL.md` 正文预览（最多 120,000 字符）。
- **本地技能启停**：仅对 `user-dsh`、`user-agents` 和可写自定义目录中的本地用户技能提供开关。停用写入 DSH 原生 frontmatter 键 `disable-model-invocation: true` 与 `user-invocable: false`，模型目录和 `/` 菜单都不再调用它；重新开启时恢复停用前的原始行。保留 BOM、CRLF、注释、嵌套元数据和正文。
- **只读边界**：项目技能、内置/上游技能和插件运行时技能可以收藏、分组、标签、备注，但不能在收纳区启停。作者原本关闭了调用开关的技能也不会被收纳区擅自覆盖。
- **添加技能**：页面右上角「添加技能」支持两种方式：**新建技能**（填写名称、描述、可选的使用时机、Markdown 正文、模型/手动调用开关，保存到 `~/.dsh/skills/<name>/SKILL.md`）或 **导入现有技能**（粘贴/选择 `SKILL.md`，或选择包含脚本、模板、参考资料的完整技能文件夹）。导入的 frontmatter 必须含合法 `name` 和 `description`；正文与其他文件原样写入。重名不覆盖，DSH 无法识别的导入会自动回滚。
- **卸载与回收站**：本地用户技能详情页提供「卸载这个技能」。确认后整个技能目录（或单个 `.md` 文件）从原位置移入 `$DSH_HOME/data/skills-hub/trash/<id>/`，同时保存原位置、备份项和整理/停用数据；技能立即从模型目录与 `/` 菜单消失。左侧「回收站」可 **恢复技能**（原路径、文件与整理信息一并还原；同名冲突时拒绝覆盖）或 **彻底删除**（二次确认，不可恢复）。内置、插件、项目技能为只读，不能在此卸载。
- **安全失败**：停用/启用后若注册表未在限定时间内反映变化，或同名技能仍由只读来源提供，会自动恢复原文件并返回明确原因。文件在停用后被手动改过时，启用不会覆盖该手动修改。
- **Agent 工具**：`skills_hub` 与页面调用同一组 Host 方法，支持 `list`、`view`、`organize`、`enable`、`disable`、`refresh`、`add`（`mode: "create" | "import"`）、`uninstall`、`restore`、`purge`，与页面读写同一份状态和回收站。
## 示例
!["D:\download\deepseekharness\日常项目测试\dsh-skills-hub\test\屏幕截图 2026-12-19 221114.png"](image.png)
## 使用

1. 在侧边栏点击 **技能**（英文界面为 **Skills**）。
2. 用搜索框或左侧视图、分组、来源筛选。点击卡片右上角星标可快速收藏；点击卡片标题或「查看详情」进入详情。
3. 在详情页右侧填写收藏、分组、标签、备注，点击「保存整理」。已有分组和常用标签可以点选。 
4. 在详情页的「可用与启停」中切换本地用户技能；卡片底部也为可启停技能提供快捷开关。
5. 收藏星标在列表和详情里都会立即保存；分组、标签、备注在详情页点「保存整理」后保存，有未保存修改时返回会先确认。若你在页面打开时新建或修改了磁盘上的技能，点击页面顶部的 **刷新**（列表可见时也会每 15 秒静默刷新一次）；详情页的 **刷新正文** 只重新读取当前技能的 `SKILL.md`，不会覆盖未保存的整理草稿。
6. 点击右上角 **添加技能**：在「新建技能」填表创建，或切到「导入现有技能」粘贴 `SKILL.md`、选择 `.md` 文件或直接选择技能文件夹。创建/导入成功后会打开新技能详情。
7. 打开本地用户技能详情，在右侧最下方点击 **卸载这个技能** 并确认。需要撤销时到左侧 **回收站** 点 **恢复技能**；确定不要了再点 **彻底删除** 并再次确认。

## 数据与权限

- 整理数据保存在 `$DSH_HOME/data/skills-hub/state.json`（未设置 `DSH_HOME` 时为 `~/.dsh/data/skills-hub/state.json`）。只保存收藏、分组、标签、备注以及收纳区停用期间的原行备份，不复制在库技能正文。
- 新建和导入的技能安装在 `~/.dsh/skills/<name>/`；已有同名技能、同名目录或同名 `.md` 文件时拒绝，不覆盖。导入限制：单个文件 ≤ 4 MiB、最多 200 个文件、合计 ≤ 8 MiB、路径只能是相对路径且根目录必须有 `SKILL.md`；`../`、绝对路径和 `.git` 目录会被拒绝。
- 卸载备份位于 `$DSH_HOME/data/skills-hub/trash/<id>/`（含 `entry.json` 与保留目录/文件原样的 payload）。`state.json` 中该技能的整理记录会转移到回收站清单；恢复时一起还原。彻底删除只移除对应的回收站备份，移除后不可恢复。
- 页面使用同源 `/skills-hub/api/*` JSON 接口，由 DSH Web 服务器的会话认证与 Host/Origin 检查保护；不额外实现错误的鉴权判断，不监听外部地址。
- 所有文本输入在 Host 端校验：分组最多 40 字符、标签最多 12 个且每个 24 字符、备注最多 1000 字符；新建名称使用 kebab-case（最长 100 字符）、描述 ≤ 4000 字符、时机 ≤ 2000 字符、正文 ≤ 400000 字符。普通 API 请求体上限 64 KiB，导入接口上限 12 MiB；可编辑技能文件上限 512 KiB。

## 配置

本插件不依赖外部 npm 包，也没有必须在 profile 中修改的配置。可选行配置：

| 字段 | 默认 | 含义 |
|---|---|---|
| `dataFile` | `$DSH_HOME/data/skills-hub/state.json` | 整理数据文件路径。 |
| `refreshTimeoutMs` | `3500` | 写入调用开关后等待注册表刷新的上限（毫秒）。 |
| `httpTimeoutMs` | `20000` | 页面 API 单次读取的超时（毫秒）。 |

## 已实现范围

现已支持**发现、整理、查看、本地启停、新建/导入、本地卸载、回收站恢复/彻底删除**。当前版本不提供在线编辑已有技能正文、图形化编辑技能文件夹中的附件、卸载项目技能或移除内置/插件技能；这些技能仍可整理，源文件仍以原始 `SKILL.md` 为准。导入和执行外部技能前请确认来源可信；本插件不上传技能内容，也不联网下载。

## 测试与安装

从本目录运行：

```powershell
npm test
# 等价于依次运行：
node test/core.test.mjs
node test/authoring.test.mjs
```

测试只使用系统临时目录，不读写真实的技能或整理数据。当前共 23 项自动化测试：14 项发现/整理/启停/HTTP 核心测试，9 项表单校验、导入、回收站与工具/HTTP 一致性测试。安装到当前 profile 使用 DSH 的插件管理（本机目录作为 bundle 安装）；安装后刷新页面或重新打开 Desktop 即可在侧边栏看到「技能」。

## 收录声明  
本项目授权 [DSH Plugin]（https://dsh-plugin.org/zh）收录本仓库，并在该站展示插件信息.

---

# English

**dsh-skills-hub** adds a **Skills** sidebar entry and a full organizer page to DeepSeek Harness. It reads the global skill layer plus every declared agent preset's standing scope across all registered workspaces (up to eight, most recently updated first), so preset-provided and project skills appear even when the global layer is empty. Canonical user skill roots are recognized even if the filesystem provider labels them as project skills because the fallback cwd is the home directory. Any discovered skill can be favorited, grouped, tagged and annotated; metadata lives in `$DSH_HOME/data/skills-hub/state.json`, never in the skill body.

Only editable user-owned local skills (`user-dsh`, `user-agents`, writable `custom` roots) expose an enable switch and an **Uninstall this skill** action. Switching off writes the native `disable-model-invocation: true` and `user-invocable: false` frontmatter lines; switching on restores the exact original lines. Built-in, upstream, runtime-plugin and project skills remain read-only for invocation and uninstall; author-disabled local skills can still be uninstalled. The **Add skill** page at the top right creates a new user skill (guided form) or imports pasted/uploaded `SKILL.md` and complete skill folders (root `SKILL.md`, relative paths, up to 200 files / 8 MiB total, 4 MiB per file). Conflicting names are refused, and additions are rolled back if DSH does not recognize the result.

Uninstalling moves the skill bundle or flat Markdown file into `$DSH_HOME/data/skills-hub/trash/<id>/` and transfers its organizer/disabled record into the trash manifest. The model catalog and `/` menu lose the skill immediately. The sidebar **Recycle bin** restores the original files plus organization state (refusing to overwrite a name/path conflict) or permanently deletes a backup after a second confirmation. Restoring or permanently deleting is never implicit. The plugin does not edit existing skill bodies or upload content to the network.

The same Host methods back the page's `/skills-hub/api/*` routes and the agent's `skills_hub` tool (`add`, `uninstall`, `restore`, `purge` included). The optional row config fields are `dataFile`, `refreshTimeoutMs` (default 3500), and `httpTimeoutMs` (default 20000). Tests: `npm test` or run `test/core.test.mjs` and `test/authoring.test.mjs` with Node; all writes stay in temporary directories.
