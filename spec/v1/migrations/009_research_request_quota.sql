-- 009_research_request_quota.sql
-- 记录每次研究请求实际沉淀的主张数，用于按会话统计跨调用额度。
-- 语义：同一会话 10 分钟内累计超过 20 条时要求确认；重放不重复计数。
-- 禁止降级：user_version 8 -> 9。

PRAGMA foreign_keys = ON;

ALTER TABLE research_requests ADD COLUMN persisted_count INTEGER NOT NULL DEFAULT 0;

PRAGMA user_version = 9;
