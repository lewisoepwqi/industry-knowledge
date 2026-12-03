# K01/K03 源库归档（2026-12-03）

W1b 可行性核查发现，K01/K03 的源库仍在 `/tmp`：

- 源目录：`/tmp/ik-v05-k03-continuous`
- 源库：`study.sqlite`，schema v7
- workspace：`workspace:k01`
- releases：`release:genesis`、`release:workspacek01.r2`（28 条主张 / 3 实体）、`release:workspacek01.r3`（30 条主张 / 3 实体）
- 证据：12 个 snapshot，blob 全部存在；另有 `originals/`、`storages/`、`docling/`

## 归档位置

已复制到持久目录：

```text
~/.dsh/data/industry-knowledge/archive/k01-r3/
```

内容：`study.sqlite`、`blobs/`、`originals/`、`storages/`、`docling/`、`result.json`、`MANIFEST.sha256`（约 71 MB）。

校验：

- `PRAGMA integrity_check = ok`
- 30 条 published 主张、3 个实体、r2/r3 两个发布版本
- 12 个 snapshot 的 storage_ref 全部能在归档目录找到
- `study.sqlite` SHA-256：`c10550e2002d933f59001fadee0658ec39d566430a8b1d5c8811d7b9ee4acfcb`

## W1b 结论

源库和附件已保全，但**没有直接合并进正式库**：

- 正式库是单工作区 `workspace:default`；源库是 `workspace:k01`，且 genesis/release 主键全局固定，不能直接追加第二个工作区。
- 合并需要二选一：多工作区支持，或把 30 条主张/3 实体/12 个证据重写为新 ID 并以 pending 导入，同时把 blob 挂到目标 `workspaceDir`。
- 这两项都会改动发布模型或引入新的导入器，超出 W1b 当前的独立放行范围。

因此 W1b 标记为“源已归档，合并待多工作区/导入器”。归档目录可随时用于只读复核或后续导入器开发。
