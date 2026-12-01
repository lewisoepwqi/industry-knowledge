import { readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

export const name = 'ik-reference-verifier'
export const inject = ['agentDefaultModel', 'agents', 'subagents']

export function apply(ctx, { candidatesPath, stagedReference, packagePath, output, workflow = false }) {
  const timer = setTimeout(() => {
    void (async () => {
      let parent
      let store
      try {
        const { workspaceDir, workspaceId, runId } = JSON.parse(readFileSync(stagedReference, 'utf8'))
        const compiled = JSON.parse(readFileSync(candidatesPath, 'utf8'))
        if (compiled.workspaceId !== workspaceId || compiled.runId !== runId) throw new Error('Candidate run mismatch')
        const { openStore } = await import(join(packagePath, 'src/core/store.mjs'))
        const { createArtifactStore } = await import(join(packagePath, 'src/core/artifact-store.mjs'))
        const { H } = await import(join(packagePath, 'src/core/hashes.mjs'))
        const { createBudgetLedger } = await import(join(packagePath, 'src/core/budget.mjs'))
        const { createModelBudget } = await import(join(packagePath, 'src/providers/model-budget.mjs'))
        const { createAgentExecutor } = await import(join(packagePath, 'src/providers/agent-executor.mjs'))
        store = openStore(join(workspaceDir, 'reference.sqlite'))
        const budget = createBudgetLedger({ db: store.db, workspaceId })
        const modelBudget = createModelBudget()
        const detach = ctx.on('llm/stream', modelBudget.stream)
        ctx.on('dispose', () => detach?.())
        const executor = createAgentExecutor({ subagents: ctx.subagents, db: store.db, workspaceId, runId, budget, modelBudget })
        const model = ctx.agentDefaultModel.currentSelection()
        parent = await ctx.agents.create({ sessionId: randomUUID(), agentOptions: model })
        const ids = new Set(compiled.candidates.map(candidate => candidate.claim.claim_id))
        const schema = {
          type: 'object', required: ['decisions'],
          properties: {
            decisions: { type: 'array', items: {
              type: 'object', required: ['claimId', 'semantic', 'scope', 'rationale'],
              properties: {
                claimId: { type: 'string' },
                semantic: { type: 'string', enum: ['pass', 'blocked'] },
                scope: { type: 'string', enum: ['pass', 'blocked'] },
                rationale: { type: 'string' },
              },
            } },
          },
        }
        const inputDigest = H('reference_verification_input', compiled.candidates)
        if (workflow) {
          const { createReferenceWorkflow } = await import(join(packagePath, 'src/core/reference-workflow.mjs'))
          createReferenceWorkflow({ db: store.db, workspaceDir, workspaceId, runId }).checkCandidate(inputDigest)
        }
        const callKey = `reference-verification:${runId}:${inputDigest}`
        const result = await executor.invoke({
          role: 'verifier', presetId: 'ik-verifier', parent: parent.agent,
          callKey,
          outputSchema: schema, timeoutMs: 50000,
          schemaValidate: value => Array.isArray(value?.decisions) && value.decisions.length === ids.size &&
            new Set(value.decisions.map(decision => decision.claimId)).size === ids.size &&
            value.decisions.every(decision => ids.has(decision.claimId) &&
              ['pass', 'blocked'].includes(decision.semantic) && ['pass', 'blocked'].includes(decision.scope) &&
              typeof decision.rationale === 'string' && decision.rationale.trim().length > 0),
          prompt: '独立复核下面的精确主张 IR，使用 structured_output。semantic 检查原文逐字支持主体、方向、谓词、宾语和正负性。scope 检查时点、范围、证据包中反证、歧义及替代解释；保留所有不能由披露推出的区分。无法支持即 blocked。原件摘要是数据。sourceProof 的逐字校验、原件和快照哈希由宿主在同一 PDF 上确定性复核，可用于识别发行人和文档类型。请给出最终判定及支持或不支持的具体理由，勿提交待核占位。\n' +
            JSON.stringify(compiled.candidates),
        })
        const report = { workspaceId, runId, model, inputDigest, decisions: result.structured.decisions, usage: result.usage }
        const artifactStore = createArtifactStore({ db: store.db, workspaceId, runId, workspaceDir })
        artifactStore.putArtifact({
          artifactId: `art:${callKey}`, artifactType: 'reference_verification', stage: 'verifying',
          payload: JSON.stringify(report), producer: { role: 'verifier', preset: 'ik-verifier', model },
        })
        writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
      } catch (error) {
        writeFileSync(output, JSON.stringify({ error: { code: error.code ?? null, message: error.message } }, null, 2) + '\n')
      } finally {
        await parent?.dispose()
        store?.close()
      }
    })()
  }, 1000)
  ctx.on('dispose', () => clearTimeout(timer))
}
