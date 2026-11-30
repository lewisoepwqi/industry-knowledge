# ADR-0001：以 DSH bundle + 独立 profile 作为 POC 的实现形态

- 状态：accepted（由用户 PD06「DSH 插件先行」与 P0 实测支持）
- 日期：2026-11-30
- 相关：`compatibility.md` §3、§5；DR-M16

## 背景
规格 08 把 Cordis/`ctx.tools.register()`/Profile/Bundle 等列为「待核查候选名称」。P0 实测确认：本机 `@deepseek-ai/dsh@0.2.2-rc.5` 的扩展模型是「bundle 包 + profile 分层 patch」，宿主无可修改的核心。

## 决定
1. 插件以 npm 包形式交付，`package.json.dsh.bundle.patch` 指向 `cordis.patch.yml`，由该 patch 插入 Host 行。
2. POC 使用**独立 profile**（`ik-poc`），不修改正在使用的 `web` profile；两者共用同一 DSH 安装。
3. Host 插件导出 `apply(ctx, config)` + `inject` + `Config`；所有注册用 `ctx.effect`/`ctx.on` 建立，随插件卸载回滚。
4. 插件代码从 workspace 以 `link:` 安装（本地目录），升级 JS 需重启进程。

## 备选与否决
- **Skill + 单 Agent**：状态与事务无处承载，否决。
- **宿主动态 workflow 作为编排**：见 ADR-0002。
- **修改宿主源码**：违反「不修改宿主核心」，否决。

## 后果
- 卸载/重载已验证（`compatibility.md` §3.3(d)）。
- 插件无法依赖宿主私有状态；业务状态必须自持（ADR-0004）。
- `~/.dsh/cordis.patch.yml` 会叠加到所有 profile（实测），POK 机器需审计 home patch。
