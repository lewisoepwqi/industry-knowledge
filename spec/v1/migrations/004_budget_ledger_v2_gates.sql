-- =============================================================================
-- 004_budget_ledger_v2_gates.sql — 补齐 budget_ledger_v2 的契约要求（user_version 3 -> 4）
-- =============================================================================
--
-- 背景（P2a-03 红测试暴露的 spec-DDL 缺口）
--   contracts/budget.md §3 要求三层额度原子校验，§3.3 要求「不重复预留」与
--   committed_total = Σ max(reserved, settled) 口径；但 002 建的 budget_ledger_v2：
--     (a) 无 call_key 列 → 崩溃重放无法去重（L0.md §9 BG-05）；
--     (b) 无任何超发触发器（001 的 5 个触发器只作用于 legacy 的 budget_ledger）→
--         run/unit 两层额度在 DB 层无强制，任何写库旁路都能超发；
--     (c) v_run_budget_limits 视图无 token 额度列（token 上限在 research_specs.budget_json）。
--
-- 兼容性说明（spec/v1 README §6 要求）
--   * 追加可空列 call_key + 部分唯一索引（既有行 call_key 为 NULL，不冲突）；
--   * 新增 10 个 BEFORE INSERT 触发器（run 层 5 科目 + unit 层 5 科目）；
--     使用 committed_total 口径（比 001 的 granted_total 更严，符合 §3.3）；
--     额度为 NULL 的科目视为该层无上限（不误杀 max_cost=null 等情形）；
--   * 不改既有列/约束/视图；表数不变（45）；
--   * workspace 层额度在 spec 中**无权威来源**（workspaces.settings_json 无约定键）→
--     本迁移不臆造 workspace 触发器；该层由应用层以 policy 传入的限额校验，已登记为缺口；
--   * user_version 3 -> 4；禁止降级。
--   * 需重跑：verify-spec#migration-exec / #enum-vs-db、MIG-01/02/10、p2a-03-budget.test.mjs。
--
-- 执行纪律：单事务（执行器包裹）；执行后 PRAGMA foreign_key_check 必须 0 行。

-- (1) 不重复预留：call_key（BG-05）
ALTER TABLE budget_ledger_v2 ADD COLUMN call_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_v2_call_key
  ON budget_ledger_v2(workspace_id, call_key)
  WHERE call_key IS NOT NULL;

-- (2) run 层超发触发器（5 科目）
--     committed_total 只统计同 run + 同 subject + level='run' 的行。
CREATE TRIGGER trg_ledger_v2_no_overspend_run_search
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'run' AND NEW.subject = 'search'
 AND (SELECT l.max_search_calls FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'run'), 0)
     + NEW.reserved_amount
   > (SELECT l.max_search_calls FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: run 层 subject=search 超过 max_search_calls（DR-C01/WF02）');
END;

CREATE TRIGGER trg_ledger_v2_no_overspend_run_fetch
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'run' AND NEW.subject = 'fetch'
 AND (SELECT l.max_fetch_attempts FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'run'), 0)
     + NEW.reserved_amount
   > (SELECT l.max_fetch_attempts FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: run 层 subject=fetch 超过 max_fetch_attempts（DR-C01/WF02）');
END;

-- agent_invocation 的硬闸是 max_agent_invocations（Q6 §3.1）；缺省回退 max_model_calls。
CREATE TRIGGER trg_ledger_v2_no_overspend_run_agent_invocation
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'run' AND NEW.subject = 'agent_invocation'
 AND COALESCE(
       (SELECT json_extract(rs.budget_json, '$.max_agent_invocations')
          FROM runs r JOIN research_specs rs
            ON rs.task_id = r.task_id AND rs.spec_revision = r.spec_revision
         WHERE r.run_id = NEW.run_id),
       (SELECT l.max_model_calls FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id)
     ) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'run'), 0)
     + NEW.reserved_amount
   > COALESCE(
       (SELECT json_extract(rs.budget_json, '$.max_agent_invocations')
          FROM runs r JOIN research_specs rs
            ON rs.task_id = r.task_id AND rs.spec_revision = r.spec_revision
         WHERE r.run_id = NEW.run_id),
       (SELECT l.max_model_calls FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id)
     )
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: run 层 subject=agent_invocation 超过 max_agent_invocations/max_model_calls（Q6 §3.1）');
END;

-- token 上限来自 research_specs.budget_json（v_run_budget_limits 无该列）。
CREATE TRIGGER trg_ledger_v2_no_overspend_run_token
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'run' AND NEW.subject = 'token'
 AND (SELECT json_extract(rs.budget_json, '$.max_input_output_tokens')
        FROM runs r JOIN research_specs rs
          ON rs.task_id = r.task_id AND rs.spec_revision = r.spec_revision
       WHERE r.run_id = NEW.run_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'run'), 0)
     + NEW.reserved_amount
   > (SELECT json_extract(rs.budget_json, '$.max_input_output_tokens')
        FROM runs r JOIN research_specs rs
          ON rs.task_id = r.task_id AND rs.spec_revision = r.spec_revision
       WHERE r.run_id = NEW.run_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: run 层 subject=token 超过 max_input_output_tokens（DR-C01/BG-10）');
END;

CREATE TRIGGER trg_ledger_v2_no_overspend_run_verifier
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'run' AND NEW.subject = 'verifier_round'
 AND (SELECT l.max_verifier_rounds FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'run'), 0)
     + NEW.reserved_amount
   > (SELECT l.max_verifier_rounds FROM v_run_budget_limits l WHERE l.run_id = NEW.run_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: run 层 subject=verifier_round 超过 max_verifier_rounds（DR-C01/WF02）');
END;

-- (3) unit 层超发触发器（5 科目；额度来自 units.budget_allocation_json）
CREATE TRIGGER trg_ledger_v2_no_overspend_unit_search
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'unit' AND NEW.subject = 'search'
 AND (SELECT json_extract(u.budget_allocation_json, '$.search_calls') FROM units u WHERE u.unit_id = NEW.unit_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'unit'), 0)
     + NEW.reserved_amount
   > (SELECT json_extract(u.budget_allocation_json, '$.search_calls') FROM units u WHERE u.unit_id = NEW.unit_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: unit 层 subject=search 超过 budget_allocation.search_calls（DR-C01/WF02）');
END;

CREATE TRIGGER trg_ledger_v2_no_overspend_unit_fetch
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'unit' AND NEW.subject = 'fetch'
 AND (SELECT json_extract(u.budget_allocation_json, '$.fetch_attempts') FROM units u WHERE u.unit_id = NEW.unit_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'unit'), 0)
     + NEW.reserved_amount
   > (SELECT json_extract(u.budget_allocation_json, '$.fetch_attempts') FROM units u WHERE u.unit_id = NEW.unit_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: unit 层 subject=fetch 超过 budget_allocation.fetch_attempts（DR-C01/WF02）');
END;

CREATE TRIGGER trg_ledger_v2_no_overspend_unit_agent_invocation
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'unit' AND NEW.subject = 'agent_invocation'
 AND (SELECT json_extract(u.budget_allocation_json, '$.agent_invocations') FROM units u WHERE u.unit_id = NEW.unit_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'unit'), 0)
     + NEW.reserved_amount
   > (SELECT json_extract(u.budget_allocation_json, '$.agent_invocations') FROM units u WHERE u.unit_id = NEW.unit_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: unit 层 subject=agent_invocation 超过 budget_allocation.agent_invocations（DR-C01/WF02）');
END;

CREATE TRIGGER trg_ledger_v2_no_overspend_unit_token
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'unit' AND NEW.subject = 'token'
 AND (SELECT json_extract(u.budget_allocation_json, '$.tokens') FROM units u WHERE u.unit_id = NEW.unit_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'unit'), 0)
     + NEW.reserved_amount
   > (SELECT json_extract(u.budget_allocation_json, '$.tokens') FROM units u WHERE u.unit_id = NEW.unit_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: unit 层 subject=token 超过 budget_allocation.tokens（DR-C01/WF02）');
END;

CREATE TRIGGER trg_ledger_v2_no_overspend_unit_verifier
BEFORE INSERT ON budget_ledger_v2
WHEN NEW.level = 'unit' AND NEW.subject = 'verifier_round'
 AND (SELECT json_extract(u.budget_allocation_json, '$.verifier_rounds') FROM units u WHERE u.unit_id = NEW.unit_id) IS NOT NULL
 AND COALESCE((SELECT committed_total FROM v_budget_usage_v2
                WHERE run_id = NEW.run_id AND subject = NEW.subject AND level = 'unit'), 0)
     + NEW.reserved_amount
   > (SELECT json_extract(u.budget_allocation_json, '$.verifier_rounds') FROM units u WHERE u.unit_id = NEW.unit_id)
BEGIN
  SELECT RAISE(ABORT, 'budget_ledger_v2: unit 层 subject=verifier_round 超过 budget_allocation.verifier_rounds（DR-C01/WF02）');
END;

-- 版本推进
PRAGMA user_version = 4;