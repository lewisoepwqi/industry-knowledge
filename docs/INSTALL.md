# 通过 DSH 官方页面安装

适用环境：DeepSeek Harness `0.2.2-rc.5`，Node `>= 24.19.0`。插件包自带 Host 与 Client 产物，不需要单独构建。

## 1. 从 GitHub 安装（无需构建授权）

仓库：<https://github.com/lewisoepwqi/industry-knowledge>

1. 在 GitHub Releases 或提交列表找到要安装的完整 commit SHA。
2. 打开 DSH 左侧 **Plugins → Add plugin → Install a third-party plugin**。
3. 粘贴以下地址，将 `<commit-sha>` 替换为 40 位完整提交号：

   ```text
   git+https://github.com/lewisoepwqi/industry-knowledge.git#<commit-sha>
   ```

4. 确认安装来源与风险说明，选择 **Install**。

Git 安装直接使用仓库中已提交的 `lib/client.js`，因此没有 `prepare` 或 `prepack` 脚本，不要求 pnpm 构建授权。不要只写仓库地址或分支名：固定 commit 才能保证安装内容可复核、可复现。

更新时先移除旧版，再安装新 commit；安装后仍按下方步骤完成首次配置。

## 2. 从 tarball 安装

在仓库根目录执行：

```bash
npm ci
npm run verify:package
npm run pack:release
```

得到 `dsh-industry-knowledge-0.3.2-poc.tgz`。`pack:release` 会先显式重建 Client 再打包；`verify:package` 会校验产物新鲜度与打包内容。包不声明 `prepare` 或 `prepack`，避免 pnpm 在 Git 安装时要求构建授权。请分发这个 tarball，而不是整个开发仓库。

已发布到 npm 时，可直接使用包名 `dsh-industry-knowledge@0.3.2-poc`。

## 3. 在官方页面安装

1. 打开 DSH 左侧 **Plugins**。
2. 选择 **Add plugin → Install a third-party plugin**。
3. 在安装框粘贴 GitHub 安装 spec、tarball 的**绝对路径**，或 npm 包名。
4. 确认安装来源与风险说明，选择 **Install**；等待下载、校验与启用完成。
5. 启用成功后，Host 会自动在 `$DSH_HOME/data/industry-knowledge/<profile>/knowledge.sqlite` 创建本地知识库，无需点击或填写路径；状态未就绪时会后台重试，刷新页面或重启 DSH 可观察结果。也可以稍后从 **Installed plugins** 打开该插件。

安装框接受包名、Git 地址、tarball 和绝对本地路径。本地目录安装使用 `link:`，适合开发；交付给其他机器请使用固定 commit 的 GitHub 地址或 tarball。

## 4. 完成首次配置

默认情况下无需手工配置：插件启用后会在 `$DSH_HOME/data/industry-knowledge/<profile>/knowledge.sqlite` 创建空白知识库，并在同目录写入 `effective.json` 供只读角色使用；不会改写 profile 配置。已有数据库不会被覆盖，旧版本库会先备份再升级。

如果需要连接已有知识库，打开插件详情，展开 **高级设置（可选）**：

1. 填写已初始化 SQLite 文件的绝对路径与 `workspaceId`。
2. 选择 **校验并保存**。Host 会检查文件可读、schema 版本、工作区和发布版本是否存在。
3. 保存成功后选择 **打开知识面板**，确认发布版本与主张计数。

`mode` 是部署策略，在页面中只读。研究授权、来源白名单、视觉模型和工厂管线均属于高级配置；保存前会检查活动 Run。没有配置研究授权时，只读检索即可使用，不应为了试用而填写无关的研究参数。

## 5. 研究会话的工作目录

业务研究不要以插件开发仓库作为工作目录：Host 的通用文件工具会看到 `spec/`、`experiments/`，模型容易把它们当成知识源。建议使用：

```text
$DSH_HOME/data/industry-knowledge/<profile>/workspace
```

或任意空目录。插件仓库只用于开发、测试和排障；业务问题应通过 `knowledge_*` 工具和公开网页完成。

## 6. 人工审核

主面板「待确认」和右栏审核台提供页面签字。签字绑定当前登录用户，写 `web_ui` / `session_principal` / `agent_capable_channel`，不要求额外验证，也不冒充 `verified_human`。

需要本地真人证明记录时，在运行 DSH 的主机终端执行：

```bash
# 查看待审主张
node <repo>/tools/ik-review.mjs --db <knowledge.sqlite> --workspace workspace:default --list

# 批准 / 驳回（必须交互式终端，输入随机确认码）
node <repo>/tools/ik-review.mjs --db <knowledge.sqlite> --workspace workspace:default \
  --decision approve --claims claim:ir.xxx,claim:ir.yyy --note "原文核对无误"
```

只有本地 TTY 通道会写入 `identity_assurance='verified_human'`；页面 Remote 通道写入 `agent_capable_channel`，不能自证真人。HTTP 审核写入保持关闭。

## 7. 验证与卸载

- 在 **Settings → Industry knowledge** 查看数据源状态与五类计数。
- 在对话中调用 `knowledge_search`，或打开 **行业知识** 侧栏面板。
- 卸载：在 **Plugins → Installed plugins → Industry knowledge** 选择 **Remove**。该操作只移除插件依赖与启用选择，不删除 SQLite 文件或知识原件。

## 故障排查

- **GitHub 安装失败**：确认仓库公开可读，或使用带 SSH 凭据的 Git 地址；展开安装日志检查网络与 Git 认证。固定 commit 的 HTTPS 地址最适合公开仓库。
- **安装失败**：展开安装日志。tarball 必须位于运行 DSH 的主机上；容器或远程 Host 看不到本机路径。
- **提示需要重启**：当前 profile 未启用 HMR。保存的安装与配置已持久化，重启 DSH 后生效。
- **配置不可用**：确认以 owner 身份打开页面，且 `dsh-ik-host` 行已启用。非 owner 不能读取或修改部署配置。若高级设置暂时报 404，等待 Host 重挂载后刷新；默认自动配置不依赖该页面。错误态可在设置页重试初始化，或重启 DSH。
- **数据库无法打开**：路径必须是绝对路径、文件可读且 schema 为插件要求的最新版本；新文件请使用页面中的创建入口。
- **Client 页面未更新**：官方页面安装的是所安装版本内的 `lib/client.js`。修改源码后需重新构建、提交，再从新 commit 安装；不能只替换正在运行的旧包。
