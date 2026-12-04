#!/usr/bin/env node
// 安全导入脱敏后的客户内部资料（M 类源：project_internal + client_fact + 不可变 SRC-* 编码）。
import { dirname, relative, resolve } from 'node:path'
import { openStore } from '../src/core/store.mjs'
import { createArtifactStore } from '../src/core/artifact-store.mjs'
import { createImporter } from '../src/providers/importer.mjs'

const args = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 1) {
  const key = argv[i]
  if (key === '--db') args.db = argv[++i]
  else if (key === '--workspace') args.workspace = argv[++i]
  else if (key === '--workspace-dir') args.workspaceDir = argv[++i]
  else if (key === '--file') args.file = argv[++i]
  else if (key === '--code') args.code = argv[++i]
  else if (key === '--lineage') args.lineage = argv[++i]
  else if (key === '--run') args.run = argv[++i]
  else if (key === '--help' || key === '-h') args.help = true
}
if (args.help || !args.db || !args.workspace || !args.file || !args.code) {
  console.log(`用法：
  node tools/ik-import-client.mjs --db <knowledge.sqlite> --workspace <workspace:id> \\
    --file <path-inside-workspace-dir> --code <SRC-M01> [--workspace-dir <dir>] [--lineage <lin:id>] [--run <run:id>]`)
  process.exit(args.help ? 0 : 2)
}

const workspaceDir = resolve(args.workspaceDir ?? dirname(resolve(args.file)))
const relPath = relative(workspaceDir, resolve(args.file))
const store = openStore(args.db)
try {
  const runRow = args.run
    ? { run_id: args.run }
    : store.db.prepare('SELECT run_id FROM runs WHERE workspace_id=? ORDER BY started_at DESC LIMIT 1').get(args.workspace)
  const runId = runRow?.run_id ?? 'run:import'
  const artifactStore = createArtifactStore({ workspaceDir, db: store.db, workspaceId: args.workspace, runId })
  const importer = createImporter({
    db: store.db,
    workspaceId: args.workspace,
    workspaceDir,
    runId,
    artifactStore,
  })
  const res = importer.importFile({
    relativePath: relPath,
    sourceId: `src:client.${args.code}`,
    sourceFamilyId: `sf:client.${args.code}`,
    origin: 'project_internal',
    role: 'primary',
    evidenceTier: 'client_fact',
    sourceCode: args.code,
    sourceLineageId: args.lineage ?? null,
    rights: {
      access_level: 'internal',
      usage_scope: 'internal_analysis_only',
      use_scope: 'local_copy',
      retention: 'full_text',
    },
  })
  console.log(JSON.stringify({
    sourceId: res.sourceId,
    snapshotId: res.snapshotId,
    sourceCode: args.code,
    origin: 'project_internal',
    evidenceTier: 'client_fact',
    replayed: Boolean(res.replayed),
  }, null, 2))
} finally {
  store.close()
}
