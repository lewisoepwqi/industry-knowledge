-- 010_research_request_reservation.sql
-- 并发请求的额度占位：running 时先占 reserved_count，完成时转 persisted_count。
-- 语义：同一会话在窗口内的 completed.persisted_count + running.reserved_count
--       超过阈值时拒绝新请求，避免两个并发请求同时通过检查。
-- 禁止降级：user_version 9 -> 10。

PRAGMA foreign_keys = ON;

ALTER TABLE research_requests ADD COLUMN reserved_count INTEGER NOT NULL DEFAULT 0;

PRAGMA user_version = 10;
