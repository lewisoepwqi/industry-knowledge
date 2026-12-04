#!/usr/bin/env node
// Verify the artifact that the official Plugins page installs, not just the checkout.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
assert.equal(manifest.name, 'dsh-industry-knowledge')
assert.equal(manifest.type, 'module')
assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml')
assert.equal(manifest.exports?.['.'], './src/plugin/index.mjs')
assert.equal(manifest.exports?.['./client'], './lib/client.js')
assert.equal(manifest.exports?.['./icon'], './icon.svg')
assert.equal(manifest.exports?.['./locale/*.json'], './locale/*.json')
assert.notEqual(manifest.private, true, 'the bundle must be publishable/installable as a package')
assert.equal(manifest.repository?.url, 'git+https://github.com/lewisoepwqi/industry-knowledge.git')
assert.equal(manifest.engines?.dsh, '>=0.2.2-rc.5 <0.3.0')
assert.equal(manifest.dependencies?.['@deepseek-ai/dsh-home-paths'], '0.2.2-rc.5')
assert.equal(manifest.scripts?.prepare, undefined, 'Git installs must use the committed Client artifact without build-script approval')
assert.equal(manifest.scripts?.prepack, undefined, 'pnpm treats prepack as a Git install build script')
assert.ok(manifest.scripts?.['pack:release']?.includes('build:client'), 'release packing must explicitly refresh the browser artifact')

for (const language of ['en', 'zh']) {
  const locale = JSON.parse(readFileSync(join(root, 'locale', `${language}.json`), 'utf8'))
  assert.ok(locale.meta?.title?.trim(), `${language} plugin title is required`)
  assert.ok(locale.meta?.description?.trim(), `${language} plugin description is required`)
}
const icon = readFileSync(join(root, 'icon.svg'), 'utf8')
assert.match(icon, /<svg\b/)
assert.match(icon, /viewBox="0 0 36 36"/)
assert.doesNotMatch(icon, /<text\b|<script\b|on\w+=/i)

const freshness = spawnSync(process.execPath, [join(root, 'tools', 'build-client.mjs'), '--check'], {
  cwd: root,
  encoding: 'utf8',
  timeout: 60_000,
})
assert.equal(freshness.status, 0, freshness.stderr || freshness.stdout)
const pack = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts', '--foreground-scripts=false'], {
  cwd: root,
  encoding: 'utf8',
  shell: process.platform === 'win32',
  timeout: 60_000,
})
assert.equal(pack.status, 0, pack.stderr || pack.stdout)
const [artifact] = JSON.parse(pack.stdout)
const paths = new Set(artifact.files.map(file => file.path))
for (const required of [
  'package.json', 'README.md', 'cordis.patch.yml', 'cordis.registry.patch.yml',
  'src/plugin/index.mjs', 'src/plugin/config.mjs', 'src/plugin/config-service.mjs', 'src/plugin/http-api.mjs',
  'lib/client.js', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'docs/INSTALL.md', 'tools/ik-review.mjs', 'tools/ik-deliverable.mjs', 'tools/ik-import-client.mjs',
  'spec/v1/migrations/001_init.sql', 'spec/v1/migrations/007_receipt_run_lifecycle.sql', 'spec/v1/migrations/008_research_requests.sql', 'spec/v1/migrations/009_research_request_quota.sql', 'spec/v1/migrations/010_research_request_reservation.sql', 'spec/v1/migrations/011_deliverables.sql',
  'spec/v1/ontology/entity-types.json', 'spec/v1/ontology/predicates.json',
]) {
  assert.ok(paths.has(required), `packed artifact is missing ${required}`)
}
for (const directory of ['spec/v1/migrations', 'spec/v1/ontology']) {
  for (const name of readdirSync(join(root, directory))) {
    if (!/\.(?:sql|json)$/.test(name)) continue
    assert.ok(paths.has(`${directory}/${name}`), `packed artifact is missing ${directory}/${name}`)
  }
}
const client = readFileSync(join(root, 'lib/client.js'), 'utf8')
assert.match(client, /id: 'dsh-industry-knowledge'/)
assert.doesNotMatch(client, /require\(['"]@deepseek-ai\/dsh-client-/)
assert.equal(artifact.files.some(file => file.path.startsWith('node_modules/')), false)
assert.equal(artifact.files.some(file => file.path.startsWith('src/ui/')), false, 'legacy /ik assets must not be packed')
assert.equal(artifact.files.some(file => /(?:^|\/)\.env/.test(file.path)), false)
console.log(`verify:package: ${artifact.entryCount} files, ${artifact.size} bytes; metadata and runtime resources are packed`)
