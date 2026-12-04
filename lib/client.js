window.__ModuleLoader__.load({
  id: 'dsh-industry-knowledge',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    ;(function (require, module, exports) {
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.jsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/artifactTab.jsx
var import_react7 = require("react");

// src/client/claimTab.jsx
var import_react4 = require("react");

// src/client/claimBindings.js
var STORAGE_KEY = "dsh-ik.claim-tab-bindings.v1";
var MAX_ENTRIES = 50;
function readAll() {
  if (typeof localStorage === "undefined") return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
function readBinding(tabId) {
  if (!tabId) return null;
  const row = readAll()[tabId];
  return row && typeof row.claimId === "string" ? row : null;
}
function writeBinding(tabId, { claimId, releaseId }) {
  if (!tabId || typeof claimId !== "string" || claimId.length === 0) return;
  if (typeof localStorage === "undefined") return;
  const all = readAll();
  all[tabId] = { claimId, releaseId: releaseId ?? null, at: Date.now() };
  const entries = Object.entries(all);
  if (entries.length > MAX_ENTRIES) {
    entries.sort((a, b) => (b[1]?.at ?? 0) - (a[1]?.at ?? 0));
    for (const [key] of entries.slice(MAX_ENTRIES)) delete all[key];
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
  }
}

// src/client/data.js
var import_react = require("react");
var ApiError = class extends Error {
  constructor(message, { code = "HTTP", status = 0 } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
};
async function api(path, signal) {
  let response;
  try {
    response = await fetch(path, { signal, headers: { accept: "application/json" } });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError(String(error?.message ?? error), { code: "NETWORK" });
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    throw new ApiError(body?.message ?? body?.error ?? `HTTP ${response.status}`, {
      code: body?.error ?? `HTTP_${response.status}`,
      status: response.status
    });
  }
  return body;
}
function useJson(path, { enabled = true, token = 0 } = {}) {
  const [state, setState] = (0, import_react.useState)({ loading: enabled, refreshing: false, data: null, error: null });
  const [version, setVersion] = (0, import_react.useState)(0);
  (0, import_react.useEffect)(() => {
    if (!enabled || !path) {
      setState({ loading: false, refreshing: false, data: null, error: null });
      return void 0;
    }
    let alive = true;
    const controller = new AbortController();
    setState({ loading: true, refreshing: false, data: null, error: null });
    api(path, controller.signal).then((data) => {
      if (alive) setState({ loading: false, refreshing: false, data, error: null });
    }).catch((error) => {
      if (!alive || controller.signal.aborted) return;
      setState({ loading: false, refreshing: false, data: null, error });
    });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [path, enabled, token, version]);
  return [state, () => setVersion((v) => v + 1)];
}
function buildClaimsPath({ releaseId, compareReleaseId, entityId, query, claimId, includePending }) {
  const params = new URLSearchParams();
  if (releaseId) params.set("releaseId", releaseId);
  if (compareReleaseId) params.set("compareReleaseId", compareReleaseId);
  if (entityId) params.set("entityId", entityId);
  if (query) params.set("q", query);
  if (claimId) params.set("claimId", claimId);
  if (includePending) params.set("includePending", "true");
  const suffix = params.toString();
  return "/api/ik/claims" + (suffix ? `?${suffix}` : "");
}
function evidencePagePath(evidenceId) {
  return `/api/ik/evidence/${encodeURIComponent(evidenceId)}/page`;
}
function evidencePdfPath(evidenceId) {
  return `/api/ik/evidence/${encodeURIComponent(evidenceId)}/pdf`;
}

// src/client/EvidenceCard.jsx
var import_react3 = require("react");

// src/client/format.js
var DIMENSION_KEYS = /* @__PURE__ */ new Set(["enterprise", "time", "business", "geography", "product", "scenario", "segment", "industry"]);
function truncate(text, max = 160) {
  const value = String(text ?? "");
  if (value.length <= max) return value;
  return value.slice(0, max - 1) + "…";
}
function formatTime(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function formatCount(n) {
  return typeof n === "number" ? n.toLocaleString("zh-CN") : "—";
}
function formatTokens(n) {
  if (typeof n !== "number") return "—";
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}
function diffLabel(status) {
  if (status === "added") return "本版新增";
  if (status === "revised") return "本版修订";
  if (status === "retracted") return "本版撤回";
  if (status === "disputed") return "存在争议";
  if (status === "removed") return "本版移除";
  return "";
}
function dimensionKey(key) {
  return DIMENSION_KEYS.has(key) ? key : "other";
}
function scopeEntries(scope) {
  const dimensions = scope?.dimensions ?? {};
  const entries = [];
  for (const [key, value] of Object.entries(dimensions)) {
    const values = Array.isArray(value?.values) ? value.values : Array.isArray(value) ? value : value == null ? [] : [value];
    if (values.length === 0) continue;
    entries.push({ key, labelKey: `dimension.${dimensionKey(key)}`, value: values.map((v) => String(v)).join(" / ") });
  }
  const valid = scope?.validTime;
  if (valid?.status === "specified" && valid.valid_from) {
    entries.push({ key: "validTime", labelKey: "dimension.validTime", value: valid.valid_to ? `${valid.valid_from} → ${valid.valid_to}` : valid.valid_from });
  } else if (valid?.status === "unknown") {
    entries.push({ key: "validTime", labelKey: "dimension.validTime", valueKey: "dimension.unspecified" });
  }
  return entries;
}
function reportedTimeOf(claim) {
  return claim?.reportedTime ?? (claim?.scope?.validTime?.status === "specified" ? claim.scope.validTime.valid_from : null);
}
function modalityKey(modality) {
  return modality === "actual" || modality === "planned" || modality === "estimated" ? modality : "other";
}
function coverageCards(coverages) {
  const rows = [
    ["evidenceCoverage", "evidence"],
    ["candidateCoverage", "candidate"],
    ["verifiedCoverage", "verified"],
    ["publishedCoverage", "published"]
  ];
  return rows.map(([key, id]) => {
    const item = coverages?.[key] ?? { covered: 0, total: 0 };
    const total = Number(item.total) || 0;
    const covered = Number(item.covered) || 0;
    return { key: id, covered, total, pct: total > 0 ? Math.round(covered / total * 100) : 0 };
  });
}
function highlightSegments(pageText, quote) {
  const text = String(pageText ?? "");
  if (!text) return null;
  const needle = String(quote ?? "");
  if (!needle) return [{ text }];
  let index = text.indexOf(needle);
  let matched = needle;
  if (index < 0) {
    const compact = needle.replace(/\s+/g, " ").trim().slice(0, 36);
    if (compact) {
      index = text.indexOf(compact);
      matched = compact;
    }
  }
  if (index < 0) return null;
  const segments = [];
  if (index > 0) segments.push({ text: text.slice(0, index) });
  segments.push({ text: matched, mark: true });
  const rest = text.slice(index + matched.length);
  if (rest) segments.push({ text: rest });
  return segments;
}
function parseJsonSafe(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
function describeError(error) {
  const code = error?.code ?? null;
  const message = error?.message ?? String(error);
  if (code === "WORKSPACE_NOT_CONFIGURED") {
    return { code, title: "工作区未配置", detail: message, hint: "在 profile 的 cordis.patch.yml 配置 dsh-ik-host 的 dbPath 后重载。" };
  }
  if (code === "NOT_FOUND") {
    return { code, title: "数据不存在", detail: message, hint: "检查 dbPath 与 releaseId 是否属于当前 workspace。" };
  }
  if (code === "NETWORK") {
    return { code, title: "无法连接宿主", detail: message, hint: "确认 Web 服务仍在运行，然后刷新。" };
  }
  return { code, title: "加载失败", detail: message, hint: null };
}
function parseToolOutput(block) {
  if (!block) return { kind: "empty" };
  if (block.meta && typeof block.meta === "object") return { kind: "object", value: block.meta };
  const content = Array.isArray(block.content) ? block.content : [];
  const text = content.map((part) => typeof part?.text === "string" ? part.text : "").join("");
  if (text.length === 0) return { kind: "empty" };
  const parsed = parseJsonSafe(text);
  if (parsed && typeof parsed === "object") return { kind: "object", value: parsed };
  return { kind: "text", text };
}
function parseToolArgs(block) {
  const chunks = block?.args?.chunks;
  if (!Array.isArray(chunks)) return {};
  const parsed = parseJsonSafe(chunks.join(""));
  return parsed && typeof parsed === "object" ? parsed : {};
}

// src/client/ui.jsx
var import_react2 = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
var ICON_PATHS = {
  refresh: ["M20 12a8 8 0 1 1-2.34-5.66", "M20 4v6h-6"],
  back: ["M15 6l-6 6 6 6"],
  next: ["M9 6l6 6-6 6"],
  external: ["M14 4h6v6", "M20 4l-8 8", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
  search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z", "M16.5 16.5 20 20"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  warning: ["M12 4 3 20h18L12 4Z", "M12 10v4", "M12 17h.01"]
};
function Icon({ name, size = 16 }) {
  const paths = ICON_PATHS[name] ?? [];
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      children: paths.map((path) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: path }, path))
    }
  );
}
function Btn({ children, icon, ghost = false, iconOnly = false, className, ...rest }) {
  const classes = ["ik-btn", ghost ? "ik-btn-ghost" : "", iconOnly ? "ik-btn-icon" : "", className ?? ""].filter(Boolean).join(" ");
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", { type: "button", className: classes, ...rest, children: [
    icon ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { name: icon }) : null,
    iconOnly ? null : children
  ] });
}
function Chip({ tone, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: ["ik-chip", tone ? `ik-chip-${tone}` : ""].filter(Boolean).join(" "), children });
}
function Empty({ title, detail, action }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "ik-empty", children: [
    title ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { className: "ik-error-title", children: title }) : null,
    detail ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: detail }) : null,
    action ?? null
  ] });
}
function Skeleton({ rows = 3 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "ik-skeleton-row", "aria-busy": "true", children: Array.from({ length: rows }, (_, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "ik-skeleton", style: { width: `${92 - i * 12}%` } }, i)) });
}
function ErrorBox({ error, onRetry, t }) {
  const view = describeError(error);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "ik-empty ik-error", role: "alert", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { className: "ik-error-title", children: view.title }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: view.detail }),
    view.hint ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "ik-error-hint", children: view.hint }) : null,
    onRetry ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Btn, { icon: "refresh", onClick: onRetry, children: t("common.retry") }) : null
  ] });
}
function Tabs({ tabs, value, onChange, trailing }) {
  const refs = (0, import_react2.useRef)({});
  const onKeyDown = (event, index) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    const id = tabs[next].id;
    onChange(id);
    refs.current[id]?.focus();
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "ik-tabs", role: "tablist", children: [
    tabs.map((tab, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
      "button",
      {
        ref: (element) => {
          refs.current[tab.id] = element;
        },
        type: "button",
        role: "tab",
        id: `ik-tab-${tab.id}`,
        className: "ik-tab",
        "aria-selected": value === tab.id,
        tabIndex: value === tab.id ? 0 : -1,
        onClick: () => onChange(tab.id),
        onKeyDown: (event) => onKeyDown(event, index),
        children: [
          tab.label,
          typeof tab.count === "number" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "ik-tab-count", children: tab.count }) : null
        ]
      },
      tab.id
    )),
    trailing ?? null
  ] });
}

// src/client/EvidenceCard.jsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function EvidenceCard({ evidence, t }) {
  const [pageState, reloadPage] = useJson(evidence ? evidencePagePath(evidence.evidenceId) : "", { enabled: Boolean(evidence) });
  const [openPage, setOpenPage] = (0, import_react3.useState)(false);
  const [copied, setCopied] = (0, import_react3.useState)(false);
  if (!evidence) return null;
  const page = pageState.data;
  const segments = highlightSegments(page?.pageText, evidence.quote);
  const verified = page?.verified === true;
  const sourceUri = page?.uri || evidence.uri || "";
  const hasWebUri = /^https?:\/\//i.test(sourceUri);
  const sourceTitle2 = page?.sourceTitle || evidence.locator?.title || "";
  const copyQuote = () => {
    if (!evidence.quote || typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(evidence.quote);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "ik-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "ik-detail-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Chip, { tone: verified ? "success" : "warn", children: verified ? t("evidence.verified") : pageState.loading ? t("evidence.checking") : t("evidence.unverified") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Chip, { children: evidence.relationship || t("evidence.binding") }),
      sourceTitle2 ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Chip, { title: sourceUri, children: sourceTitle2 }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { title: evidence.evidenceId, children: t("evidence.binding") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("blockquote", { className: "ik-quote", children: evidence.quote }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "ik-detail-meta", children: [
      page?.locator?.page ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Chip, { children: t("evidence.pageNo", { page: page.locator.page }) }) : null,
      verified ? null : pageState.loading ? null : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ik-sub", children: t("evidence.unverifiedHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ik-spacer" }),
      evidence.quote ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Btn, { ghost: true, onClick: copyQuote, children: copied ? t("evidence.copied") : t("evidence.copyQuote") }) : null,
      hasWebUri ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("a", { className: "ik-link", href: sourceUri, target: "_blank", rel: "noopener noreferrer", title: sourceUri, children: t("evidence.openSource") }) : null,
      page?.pageText ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Btn, { ghost: true, onClick: () => setOpenPage((value) => !value), children: openPage ? t("evidence.hidePage") : t("evidence.showPage") }) : null,
      page?.hasPdfBlob ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("a", { className: "ik-link", href: evidencePdfPath(evidence.evidenceId), target: "_blank", rel: "noopener noreferrer", children: t("evidence.openPdf") }) : null
    ] }),
    pageState.error ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ik-sub", children: t("evidence.pageUnavailable") }) : null,
    !pageState.error && openPage && segments ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "ik-page", children: segments.map((segment, index) => segment.mark ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("mark", { children: segment.text }, index) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: segment.text }, index)) }) : null,
    !pageState.error && openPage && page?.pageText && !segments ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ik-sub", children: t("evidence.quoteNotFound") }) : null,
    !pageState.error && openPage && !page?.pageText ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ik-sub", children: t("evidence.pageMissing") }) : null,
    pageState.error ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Btn, { ghost: true, onClick: reloadPage, children: t("common.retry") }) : null
  ] });
}

// src/client/claimTab.jsx
var import_jsx_runtime3 = require("react/jsx-runtime");
function ClaimTabTitle({ t, useTabInfo }) {
  const info = typeof useTabInfo === "function" ? useTabInfo() : null;
  void info;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: t("claimTab.title") });
}
function ReviewControls({ t, claim, onDecided, onReview }) {
  const [busy, setBusy] = (0, import_react4.useState)("");
  const [note, setNote] = (0, import_react4.useState)("");
  const [showNote, setShowNote] = (0, import_react4.useState)(false);
  const [reviewError, setReviewError] = (0, import_react4.useState)("");
  const [feedback, setFeedback] = (0, import_react4.useState)("");
  (0, import_react4.useEffect)(() => {
    if (!feedback) return void 0;
    const timer = setTimeout(() => setFeedback(""), 2500);
    return () => clearTimeout(timer);
  }, [feedback]);
  const decide = async (decision) => {
    if (!claim || busy || typeof onReview !== "function") return;
    setBusy(decision);
    setReviewError("");
    try {
      const result = await onReview({ claimIds: [claim.claimId], decision, note: note.trim(), requestKey: `web-review:${crypto.randomUUID()}` });
      setFeedback(t(decision === "reject" ? "review.rejected" : "review.approved"));
      setNote("");
      setShowNote(false);
      onDecided?.(result, decision);
    } catch (error) {
      setReviewError(String(error?.message ?? error));
    } finally {
      setBusy("");
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ik-review-controls", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ik-review-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Btn, { disabled: typeof onReview !== "function" || Boolean(busy), onClick: () => decide("approve"), children: busy === "approve" ? t("review.submitting") : t("review.approve") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Btn, { ghost: true, disabled: typeof onReview !== "function" || Boolean(busy), onClick: () => decide("reject"), children: busy === "reject" ? t("review.submitting") : t("review.reject") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Btn, { ghost: true, onClick: () => setShowNote((v) => !v), "aria-expanded": showNote, children: t("review.addNote") })
    ] }),
    showNote ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      "input",
      {
        className: "ik-input ik-review-note",
        value: note,
        maxLength: 500,
        placeholder: t("artifactTab.reviewNote"),
        "aria-label": t("review.note"),
        onChange: (event) => setNote(event.target.value),
        autoFocus: true
      }
    ) : null,
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-field-hint", children: typeof onReview === "function" ? t("review.webSignHint") : t("review.localOnly") }),
    feedback ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-review-feedback", role: "status", children: feedback }) : null,
    reviewError ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-field-error", role: "alert", children: reviewError }) : null
  ] });
}
function ClaimTab({ t, useTabInfo, openPanel, onReview, claimId: overrideClaimId, releaseId: overrideReleaseId }) {
  const info = typeof useTabInfo === "function" ? useTabInfo() : null;
  const tab = info?.tab ?? null;
  const params = tab?.navigation?.params ?? {};
  const [binding] = (0, import_react4.useState)(() => readBinding(tab?.id));
  const claimId = overrideClaimId ?? params.claimId ?? binding?.claimId ?? null;
  const releaseId = overrideReleaseId ?? params.releaseId ?? binding?.releaseId ?? null;
  const [publishedReleaseId, setPublishedReleaseId] = (0, import_react4.useState)(null);
  const [rejectedDone, setRejectedDone] = (0, import_react4.useState)(false);
  const [reviewFeedback, setReviewFeedback] = (0, import_react4.useState)("");
  (0, import_react4.useEffect)(() => {
    setPublishedReleaseId(null);
    setRejectedDone(false);
    setReviewFeedback("");
  }, [claimId]);
  (0, import_react4.useEffect)(() => {
    if (!reviewFeedback) return void 0;
    const timer = setTimeout(() => setReviewFeedback(""), 2500);
    return () => clearTimeout(timer);
  }, [reviewFeedback]);
  const reviewFeedbackView = reviewFeedback ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-review-feedback", role: "status", children: reviewFeedback }) : null;
  const effectiveReleaseId = publishedReleaseId ?? releaseId;
  (0, import_react4.useEffect)(() => {
    if (tab?.id && claimId) writeBinding(tab.id, { claimId, releaseId: effectiveReleaseId });
  }, [tab?.id, claimId, effectiveReleaseId]);
  const path = claimId ? buildClaimsPath({ releaseId: effectiveReleaseId, claimId }) : "";
  const [state, reload] = useJson(path, { enabled: Boolean(claimId) && !rejectedDone });
  const claim = state.data?.claims?.[0] ?? null;
  const entityNames = new Map((state.data?.entities ?? []).map((entity) => [entity.entityId, entity.canonicalName]));
  if (!claimId) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("section", { className: "ik-claimtab", "data-ik": "claim-tab", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Empty, { title: t("claimTab.empty"), detail: t("claimTab.emptyHint") }) });
  }
  if (rejectedDone) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("section", { className: "ik-claimtab", "data-ik": "claim-tab", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Empty, { title: t("review.rejectedTitle"), detail: t("review.rejectedHint") }) });
  }
  if (state.loading) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-claimtab", "data-ik": "claim-tab", children: [
      reviewFeedbackView,
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Skeleton, { rows: 4 })
    ] });
  }
  if (state.error) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("section", { className: "ik-claimtab", "data-ik": "claim-tab", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) });
  }
  if (!claim) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-claimtab", "data-ik": "claim-tab", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Empty, { title: t("claimTab.notFound"), detail: t("claimTab.notFoundHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Btn, { icon: "refresh", onClick: reload, children: t("common.retry") })
    ] });
  }
  const scope = scopeEntries(claim.scope);
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-claimtab", "data-ik": "claim-tab", "data-claim-id": claim.claimId, children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ik-detail-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Chip, { tone: "brand", children: claim.enterpriseName || t("claim.noEntity") }),
      reportedTimeOf(claim) ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Chip, { children: reportedTimeOf(claim) }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Chip, { tone: "warn", children: t("claim.noTime") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Chip, { children: t(`modality.${modalityKey(claim.modality)}`) }),
      claim.lifecycleStatus === "pending_review" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Chip, { tone: "warn", children: t("status.pending_review") }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Chip, { tone: "success", children: t("status.verified") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ik-detail-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Btn, { ghost: true, icon: "refresh", iconOnly: true, "aria-label": t("common.refresh"), title: t("common.refresh"), onClick: reload })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ik-statement", children: claim.statement }),
    claim.lifecycleStatus === "pending_review" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ReviewControls, { t, claim, onReview, onDecided: (result, decision) => {
      setReviewFeedback(t(decision === "reject" ? "review.rejected" : "review.approved"));
      if (decision === "reject") {
        setRejectedDone(true);
        return;
      }
      if (result?.releaseId) {
        setPublishedReleaseId(result.releaseId);
        if (tab?.id) writeBinding(tab.id, { claimId: claim.claimId, releaseId: result.releaseId });
      }
      reload();
    } }) : null,
    reviewFeedbackView,
    scope.length ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "ik-section-title", children: t("detail.scope") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dl", { className: "ik-kv", children: scope.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "contents" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dt", { children: t(entry.labelKey) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dd", { children: entry.valueKey ? t(entry.valueKey) : String(entry.value).split(" / ").map((part) => entityNames.get(part) ?? part).join(" / ") })
      ] }, entry.key)) })
    ] }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "ik-section-title", children: t("detail.evidence", { count: claim.evidences?.length ?? 0 }) }),
      claim.evidences?.length ? claim.evidences.map((evidence) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(EvidenceCard, { evidence, t }, evidence.evidenceId)) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-sub", children: t("detail.evidenceEmpty") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "ik-section-title", children: t("detail.provenance") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("dl", { className: "ik-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dt", { children: t("detail.claimId") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-mono", children: claim.claimId }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dt", { children: t("detail.release") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-mono", children: claim.sinceRelease || "—" }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dt", { children: t("detail.revision") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dd", { children: claim.revision ?? "—" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dt", { children: t("detail.polarity") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dd", { children: claim.polarity || "—" })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ik-claimtab-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Btn, { icon: "external", onClick: () => openPanel(claim.claimId), children: t("claimTab.openPanel") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-sub", children: t("claimTab.hint") })
    ] })
  ] });
}

// src/client/surface.js
var import_react5 = require("react");
var pendingClaimId = null;
var listeners = /* @__PURE__ */ new Set();
function setPendingClaim(claimId) {
  if (typeof claimId !== "string" || claimId.length === 0) return;
  pendingClaimId = claimId;
  for (const listener of listeners) listener();
}
function takePendingClaim() {
  const value = pendingClaimId;
  pendingClaimId = null;
  return value;
}
var ARTIFACT_BINDING_KEY = "dsh-ik.artifact-tab-bindings.v1";
var LATEST_ARTIFACT_KEY = "dsh-ik.latest-artifact.v1";
var FOLLOW_KEY = "dsh-ik.artifact-auto-follow.v1";
var AUTO_OPEN_KEY = "dsh-ik.artifact-auto-opened.v1";
function storageGet(storage, key) {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function storageSet(storage, key, value) {
  try {
    storage?.setItem(key, value);
  } catch {
  }
}
function readArtifactBinding(tabId) {
  try {
    const row = JSON.parse(storageGet(globalThis.localStorage, ARTIFACT_BINDING_KEY) ?? "{}")?.[tabId];
    return row && typeof row.kind === "string" ? row : null;
  } catch {
    return null;
  }
}
function writeArtifactBinding(tabId, artifact) {
  if (!tabId || !artifact || typeof artifact.kind !== "string") return;
  try {
    const all = JSON.parse(storageGet(globalThis.localStorage, ARTIFACT_BINDING_KEY) ?? "{}") ?? {};
    all[tabId] = { ...artifact, at: Date.now() };
    const entries = Object.entries(all).sort((a, b) => (b[1]?.at ?? 0) - (a[1]?.at ?? 0));
    storageSet(globalThis.localStorage, ARTIFACT_BINDING_KEY, JSON.stringify(Object.fromEntries(entries.slice(0, 50))));
  } catch {
  }
  storageSet(globalThis.localStorage, LATEST_ARTIFACT_KEY, JSON.stringify(artifact));
}
function readArtifact(tabId) {
  const binding = readArtifactBinding(tabId);
  if (binding) return binding;
  try {
    return JSON.parse(storageGet(globalThis.localStorage, LATEST_ARTIFACT_KEY) ?? "null");
  } catch {
    return null;
  }
}
function readAutoFollow() {
  return storageGet(globalThis.localStorage, FOLLOW_KEY) !== "false";
}
function writeAutoFollow(enabled) {
  storageSet(globalThis.localStorage, FOLLOW_KEY, String(Boolean(enabled)));
}
function wasArtifactAutoOpened(key) {
  try {
    const all = JSON.parse(storageGet(globalThis.sessionStorage, AUTO_OPEN_KEY) ?? "[]");
    return Array.isArray(all) && all.includes(key);
  } catch {
    return false;
  }
}
function markArtifactAutoOpened(key) {
  try {
    const all = JSON.parse(storageGet(globalThis.sessionStorage, AUTO_OPEN_KEY) ?? "[]");
    const entries = Array.isArray(all) ? all : [];
    entries.push(key);
    storageSet(globalThis.sessionStorage, AUTO_OPEN_KEY, JSON.stringify(entries.slice(-500)));
  } catch {
  }
}
function usePendingClaim() {
  const [value, setValue] = (0, import_react5.useState)(() => takePendingClaim());
  (0, import_react5.useEffect)(() => {
    const listener = () => setValue(takePendingClaim());
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return value;
}

// src/client/toolViews.jsx
var import_react6 = require("react");
var import_jsx_runtime4 = require("react/jsx-runtime");
function artifactForResult(name, value) {
  if (name === "render_comparison_matrix") return { kind: "comparison_matrix", title: value?.title, value };
  if (name === "render_deliverable_card") return { kind: "deliverable_card", title: value?.title, value };
  if (name === "knowledge_research" && value?.mode === "execute") return { kind: "research_result", title: null, value };
  if (name === "knowledge_diff" && Number(value?.counts?.total ?? 0) > 0) return { kind: "release_diff", title: null, value };
  if (name === "render_judgment_card" && readAutoFollow()) return { kind: "judgment_card", title: null, value };
  return null;
}
var STATUS_TONE = {
  verified: "success",
  pending_review: "warn",
  disputed: "error",
  inference_only: "brand",
  gap: "warn",
  stale: "warn"
};
function ResultFrame({ t, title, children, actions }) {
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool", "data-ik": "tool-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-toolhead", children: title }),
    children,
    actions ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool-actions", children: actions }) : null
  ] });
}
function OpenArtifactButton({ t, artifact, openArtifact }) {
  if (!openArtifact) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { onClick: () => openArtifact(artifact), children: t("tool.openArtifact") });
}
function ClaimButton({ t, claimId, releaseId, openClaim }) {
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { ghost: true, onClick: () => openClaim(claimId, releaseId), title: claimId, children: t("tool.openRight") });
}
function PanelButton({ t, claimId, openPanel }) {
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { icon: "external", onClick: () => openPanel(claimId), children: t("tool.openPanel") });
}
function SearchBody({ t, value, openClaim, openPanel }) {
  const items = Array.isArray(value?.items) ? value.items : [];
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("tool.search") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-sub", children: t("tool.hits", { count: items.length }) })
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PanelButton, { t, openPanel }),
      children: items.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-sub", children: t("tool.noHits") }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool-rows", children: items.slice(0, 8).map((item) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row-main", children: [
          item.statement ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-tool-stmt", children: truncate(item.statement, 110) }) : null,
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "ik-detail-meta", children: [
            (item.matchedEntities ?? []).map((entity) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "brand", children: entity.canonicalName }, entity.entityId)),
            item.lifecycleStatus === "pending_review" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "warn", children: t("status.pending_review") }) : null,
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: item.hasAdmittedSupport ? "success" : "warn", children: item.hasAdmittedSupport ? t("tool.supported") : t("tool.unsupported") }),
            item.scopeMatch && item.scopeMatch !== "unknown" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: item.scopeMatch }) : null
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ClaimButton, { t, claimId: item.claimId, releaseId: value?.releaseId, openClaim })
      ] }, item.claimId)) })
    }
  );
}
function TraceBody({ t, value, openClaim, openPanel }) {
  const statement = value?.expression?.statements?.[0] ?? value?.expression?.text ?? "";
  const evidence = Array.isArray(value?.evidence) ? value.evidence : [];
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(import_jsx_runtime4.Fragment, { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("tool.trace") }) }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PanelButton, { t, claimId: value?.claimId, openPanel }),
      children: [
        statement ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "ik-statement", children: statement }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-sub", children: t("tool.noStatement") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-detail-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: t("detail.evidence", { count: evidence.length }) }),
          value?.claimType ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: value.claimType }) : null
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ClaimButton, { t, claimId: value?.claimId, releaseId: value?.releaseId, openClaim })
      ]
    }
  );
}
function GapsBody({ t, value, openPanel }) {
  const cards = coverageCards(value?.coverages ?? value);
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(import_jsx_runtime4.Fragment, { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("tool.gaps") }) }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PanelButton, { t, openPanel }),
      children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool-rows", children: cards.map((card) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t(`gaps.coverage.${card.key}`) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "ik-mono", children: [
          card.covered,
          " / ",
          card.total
        ] })
      ] }, card.key)) })
    }
  );
}
function StatusBody({ t, value }) {
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ResultFrame, { t, title: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("tool.status") }), children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-detail-meta", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: value?.mode ?? "—" }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: t("tool.toolCount", { count: Array.isArray(value?.tools) ? value.tools.length : 0 }) }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: value?.enumerated ? "success" : "warn", children: value?.enumerated ? t("tool.enumerated") : t("tool.notEnumerated") })
  ] }) });
}
function RawBody({ t, text }) {
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ResultFrame, { t, title: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("tool.result") }), children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("pre", { className: "ik-tool-pre", children: String(text ?? "").slice(0, 1200) }) });
}
function JudgmentCardBody({ t, value, openClaim, openPanel, inputActions, openArtifact, callId }) {
  const [copiedGap, setCopiedGap] = (0, import_react6.useState)("");
  const status = value?.status ?? "pending_review";
  const claims = Array.isArray(value?.claims) ? value.claims : [];
  const gaps = Array.isArray(value?.gaps) ? value.gaps : [];
  const limitations = Array.isArray(value?.limitations) ? value.limitations : [];
  const evidenceCount = value?.evidenceSummary?.totalBindings ?? 0;
  const scopeSummary = value?.scope?.summary ?? "";
  const notApplicable = value?.scope?.notApplicableNote ?? "";
  const triggerResearch = (prompt) => {
    if (!prompt) return;
    if (typeof inputActions?.setDraft === "function") {
      inputActions.setDraft(prompt);
      if (typeof inputActions?.submit === "function") inputActions.submit();
      return;
    }
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(prompt);
      setCopiedGap(prompt);
      setTimeout(() => setCopiedGap(""), 2e3);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("judgment.title") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: STATUS_TONE[status] ?? "warn", children: t(`status.${status}`) }),
        value?.statusDowngradedFrom ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-sub", children: t("judgment.downgraded") }) : null
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(OpenArtifactButton, { t, openArtifact, artifact: { kind: "judgment_card", title: t("judgment.title"), value, callId } }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PanelButton, { t, claimId: claims[0]?.claimId, openPanel })
      ] }),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "ik-statement", children: value?.conclusion ?? t("tool.noStatement") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-detail-meta", children: [
          scopeSummary ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "brand", children: scopeSummary }) : null,
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: t("detail.evidence", { count: evidenceCount }) })
        ] }),
        notApplicable ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "ik-sub", children: notApplicable }) : null,
        claims.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool-rows", children: claims.map((claim) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row-main", children: [
            claim.statement ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-tool-stmt", children: truncate(claim.statement, 100) }) : null,
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "ik-detail-meta", children: [
              claim.lifecycleStatus === "pending_review" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "warn", children: t("status.pending_review") }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "success", children: t("status.verified") }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: t("detail.evidence", { count: claim.evidenceCount ?? 0 }) })
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { ghost: true, onClick: () => openClaim(claim.claimId, claim.releaseId), title: claim.claimId, children: t("judgment.verifySource") })
        ] }, claim.claimId)) }) : null,
        limitations.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("ul", { className: "ik-judgment-list", children: limitations.map((item, idx) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("li", { className: "ik-sub", children: item }, idx)) }) : null,
        gaps.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-judgment-gaps", children: gaps.map((gap, idx) => {
          const prompt = gap.suggestedPrompt || t("judgment.defaultPrompt", { gap: gap.description });
          return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-tool-stmt", children: gap.description }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { ghost: true, onClick: () => triggerResearch(prompt), children: copiedGap === prompt ? t("judgment.copiedPrompt") : t("judgment.fillGap") })
          ] }, idx);
        }) }) : null
      ]
    }
  );
}
function ResearchProgressBody({ t, phase, requestKey }) {
  const [progress, setProgress] = (0, import_react6.useState)(null);
  (0, import_react6.useEffect)(() => {
    if (phase !== "start") return void 0;
    let alive = true;
    let timer = null;
    const poll = () => {
      const controller = new AbortController();
      api(requestKey ? `/api/ik/runs/active?requestKey=${encodeURIComponent(requestKey)}` : "/api/ik/runs/active", controller.signal).then((data) => {
        if (alive) setProgress(data);
      }).catch(() => {
      });
    };
    poll();
    timer = setInterval(poll, 1500);
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [phase, requestKey]);
  const stages = ["planning", "discovering", "compiling", "verifying", "persisting"];
  const stage = progress?.stage && progress.stage !== "idle" ? progress.stage : "planning";
  const current = stage === "completed" ? stages.length : Math.max(0, stages.indexOf(stage));
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("research.runningTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "brand", children: t(`research.stage.${stage}`) })
      ] }),
      children: [
        progress?.question ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "ik-sub", children: progress.question }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("ol", { className: "ik-research-steps", "aria-label": t("research.runningTitle"), children: stages.map((key, index) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("li", { "data-state": index < current ? "done" : index === current ? "current" : "pending", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-research-dot", "aria-hidden": "true" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t(`research.stage.${key}`) })
        ] }, key)) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-sub", role: "status", children: t("research.runningHint") })
      ]
    }
  );
}
function ResearchPreviewBody({ t, value, inputActions }) {
  const [copied, setCopied] = (0, import_react6.useState)(false);
  const steps = Array.isArray(value?.steps) ? value.steps : [];
  const confirmPrompt = value?.confirmPrompt || "";
  const confirmRun = () => {
    if (!confirmPrompt) return;
    if (typeof inputActions?.setDraft === "function") {
      inputActions.setDraft(confirmPrompt);
      if (typeof inputActions?.submit === "function") inputActions.submit();
      return;
    }
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(confirmPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("research.previewTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "warn", children: t("research.noAutoPublish") })
      ] }),
      actions: confirmPrompt ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { onClick: confirmRun, children: copied ? t("judgment.copiedPrompt") : t("research.confirmStart") }) : null,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "ik-statement", children: value?.question }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-detail-meta", children: [
          value?.scopeSummary ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "brand", children: value.scopeSummary }) : null,
          value?.estimatedDuration ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: value.estimatedDuration }) : null,
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: t("research.existingHits", { count: value?.existingHitsCount ?? 0 }) })
        ] }),
        steps.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("ul", { className: "ik-judgment-list", children: steps.map((step, idx) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("li", { className: "ik-sub", children: step }, idx)) }) : null
      ]
    }
  );
}
function ResearchResultBody({ t, value, openClaim, openPanel, openArtifact, callId }) {
  const claims = Array.isArray(value?.claims) ? value.claims : [];
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("research.doneTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "warn", children: t("status.pending_review") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: t("research.persistedCount", { count: value?.persistedCount ?? claims.length }) })
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(OpenArtifactButton, { t, openArtifact, artifact: { kind: "research_result", title: t("research.doneTitle"), value, callId } }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PanelButton, { t, claimId: claims[0]?.claimId, openPanel })
      ] }),
      children: claims.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-sub", children: t("tool.noHits") }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool-rows", children: claims.map((claim) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool-row-main", children: claim.statement ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-tool-stmt", children: truncate(claim.statement, 100) }) : null }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ClaimButton, { t, claimId: claim.claimId, releaseId: null, openClaim })
      ] }, claim.claimId)) })
    }
  );
}
function ComparisonMatrixBody({ t, value, openClaim, openPanel, openArtifact, callId }) {
  const [copiedMd, setCopiedMd] = (0, import_react6.useState)(false);
  const dimensions = Array.isArray(value?.dimensions) ? value.dimensions : [];
  const rows = Array.isArray(value?.rows) ? value.rows : [];
  const copyMarkdown = () => {
    if (!value?.markdown || typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(value.markdown);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1800);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: value?.title || t("matrix.title") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: t("matrix.rows", { count: rows.length }) })
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        value?.markdown ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { ghost: true, onClick: copyMarkdown, children: copiedMd ? t("evidence.copied") : t("matrix.copyMarkdown") }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(OpenArtifactButton, { t, openArtifact, artifact: { kind: "comparison_matrix", title: value?.title || t("matrix.title"), value, callId } }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PanelButton, { t, openPanel })
      ] }),
      children: [
        value?.summary ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "ik-sub", children: value.summary }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-matrix-wrap", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("table", { className: "ik-matrix", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: t("matrix.entityCol") }),
            dimensions.map((dim) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: dim }, dim))
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("tbody", { children: rows.map((row) => {
            const byDim = new Map((row.cells ?? []).map((c) => [c.dimension, c]));
            return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("tr", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: "ik-matrix-entity", children: row.entity }),
              dimensions.map((dim) => {
                const cell = byDim.get(dim);
                if (!cell) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { children: "—" }, dim);
                return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-matrix-cell", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: STATUS_TONE[cell.status] ?? "warn", children: t(`status.${cell.status}`) }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: cell.value }),
                  Array.isArray(cell.claims) && cell.claims.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-matrix-refs", children: cell.claims.map((c) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { ghost: true, onClick: () => openClaim(c.claimId, c.releaseId), title: c.claimId, children: t("judgment.verifySource") }, c.claimId)) }) : null
                ] }) }, dim);
              })
            ] }, row.entity);
          }) })
        ] }) })
      ]
    }
  );
}
function DiffCardBody({ t, value, openClaim, openPanel, openArtifact, callId }) {
  const counts = value?.counts ?? {};
  const changes = Array.isArray(value?.changes) ? value.changes : [];
  const changeTone = (type) => type === "disputed" || type === "retracted" ? "error" : type === "revised" ? "brand" : "success";
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: t("diff.title") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: t("diff.versionChange") })
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(OpenArtifactButton, { t, openArtifact, artifact: { kind: "release_diff", title: t("diff.title"), value, callId } }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PanelButton, { t, openPanel })
      ] }),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "ik-statement", children: value?.impactSummary ?? "" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-detail-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "error", children: t("diff.disputed", { count: counts.disputed ?? 0 }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "warn", children: t("diff.retracted", { count: counts.retracted ?? 0 }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "brand", children: t("diff.revised", { count: counts.revised ?? 0 }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "success", children: t("diff.added", { count: counts.added ?? 0 }) }),
          value?.pendingClaimsCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "warn", children: t("header.chipPending", { count: value.pendingClaimsCount }) }) : null
        ] }),
        changes.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool-rows", children: changes.slice(0, 10).map((item) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row-main", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-detail-meta", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: changeTone(item.changeType), children: t(`diff.type.${item.changeType}`) }) }),
            item.changeType === "revised" && item.previousStatement ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-tool-stmt", children: `${truncate(item.previousStatement, 60)} → ${truncate(item.currentStatement, 80)}` }) : item.statement ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-tool-stmt", children: truncate(item.statement, 110) }) : null
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ClaimButton, { t, claimId: item.claimId, releaseId: item.releaseId, openClaim })
        ] }, `${item.changeType}:${item.claimId}`)) }) : null
      ]
    }
  );
}
function DeliverableCardBody({ t, value, openClaim, openPanel, openArtifact, callId }) {
  const [copiedMd, setCopiedMd] = (0, import_react6.useState)(false);
  const items = Array.isArray(value?.items) ? value.items : [];
  const counts = value?.counts ?? {};
  const copyMarkdown = () => {
    if (!value?.markdown || typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(value.markdown);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1800);
  };
  const tagTone = (tag) => tag === "[知识]" ? "success" : tag === "[推理]" ? "brand" : "warn";
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: value?.title || t("deliverable.title") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "success", children: t("deliverable.kCount", { count: counts.knowledge ?? 0 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "brand", children: t("deliverable.iCount", { count: counts.inference ?? 0 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "warn", children: t("deliverable.gCount", { count: counts.gap ?? 0 }) })
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
        value?.markdown ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Btn, { ghost: true, onClick: copyMarkdown, children: copiedMd ? t("evidence.copied") : t("deliverable.copyMarkdown") }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(OpenArtifactButton, { t, openArtifact, artifact: { kind: "deliverable_card", title: value?.title || t("deliverable.title"), value, callId } }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PanelButton, { t, openPanel })
      ] }),
      children: [
        value?.clientContext ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "ik-sub", children: value.clientContext }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool-rows", children: items.map((item, idx) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-tool-row-main", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "ik-detail-meta", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: tagTone(item.tag), children: item.tag }),
              item.pendingReview ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: "warn", children: t("status.pending_review") }) : null
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-tool-stmt", children: item.text }),
            item.interviewQuestion ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-sub", children: t("deliverable.interviewQ", { q: item.interviewQuestion }) }) : null
          ] }),
          Array.isArray(item.claims) && item.claims.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ClaimButton, { t, claimId: item.claims[0].claimId, releaseId: item.claims[0].releaseId, openClaim }) : null
        ] }, idx)) })
      ]
    }
  );
}
function ToolView({ t, openClaim, openPanel, openArtifact, ...props }) {
  const phase = props.phase ?? "unknown";
  const block = props.block ?? {};
  const callId = props.callId ?? block.callId ?? null;
  const output = parseToolOutput(block);
  const name = props.toolName ?? block.name ?? "";
  const value = output.kind === "object" ? output.value : null;
  (0, import_react6.useEffect)(() => {
    if (phase !== "result" || block.isError || !openArtifact) return;
    const artifact = artifactForResult(name, value);
    if (!artifact) return;
    const key = callId || `${name}:${JSON.stringify(value).slice(0, 80)}`;
    if (wasArtifactAutoOpened(key)) return;
    const result = openArtifact({ ...artifact, payload: value, callId });
    if (result?.ok) markArtifactAutoOpened(key);
  }, [phase, block.isError, name, value, callId, openArtifact]);
  if (phase !== "result") {
    if ((props.toolName ?? block.name) === "knowledge_research" && phase === "start") {
      return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ResearchProgressBody, { t, phase, requestKey: block.args?.requestKey ?? null });
    }
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-tool", "data-ik": "tool-card", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-toolhead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: props.toolName ?? "tool" }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: phase })
    ] }) });
  }
  if (block.isError) {
    const text = (block.content ?? []).map((part) => part?.text ?? "").join("");
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(RawBody, { t, text: text || t("tool.failed") });
  }
  if (output.kind === "empty") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(RawBody, { t, text: t("tool.emptyResult") });
  if (output.kind === "text") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(RawBody, { t, text: output.text });
  const args = parseToolArgs(block);
  if (name === "render_judgment_card") {
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(JudgmentCardBody, { t, value, openClaim, openPanel, openArtifact, callId, inputActions: props.inputActions });
  }
  if (name === "render_comparison_matrix") {
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ComparisonMatrixBody, { t, value, openClaim, openPanel, openArtifact, callId });
  }
  if (name === "knowledge_diff") {
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(DiffCardBody, { t, value, openClaim, openPanel, openArtifact, callId });
  }
  if (name === "render_deliverable_card") {
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(DeliverableCardBody, { t, value, openClaim, openPanel, openArtifact, callId });
  }
  if (name === "knowledge_research") {
    if (value?.mode === "preview") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ResearchPreviewBody, { t, value, inputActions: props.inputActions });
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ResearchResultBody, { t, value, openClaim, openPanel, openArtifact, callId });
  }
  if (name === "knowledge_search") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(SearchBody, { t, value, openClaim, openPanel });
  if (name === "knowledge_get") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(TraceBody, { t, value, openClaim, openPanel });
  if (name === "ik_search") {
    if (Array.isArray(value.items)) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(SearchBody, { t, value, openClaim, openPanel });
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(RawBody, { t, text: JSON.stringify(value, null, 2) });
  }
  if (name === "ik_iso_status") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(StatusBody, { t, value });
  if (name === "industry_knowledge") {
    if (args.action === "search") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(SearchBody, { t, value, openClaim, openPanel });
    if (args.action === "trace") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(TraceBody, { t, value, openClaim, openPanel });
    if (args.action === "gaps") return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(GapsBody, { t, value, openPanel });
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(RawBody, { t, text: JSON.stringify(value, null, 2) });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(RawBody, { t, text: JSON.stringify(value, null, 2) });
}

// src/client/reviewQueue.js
function normalizeQueue(claims) {
  if (!Array.isArray(claims)) return [];
  const seen = /* @__PURE__ */ new Set();
  const items = [];
  for (const claim of claims) {
    const claimId = claim?.claimId;
    if (typeof claimId !== "string" || !claimId || seen.has(claimId)) continue;
    seen.add(claimId);
    items.push({
      claimId,
      statement: String(claim.statement ?? ""),
      quote: String(claim.quote ?? ""),
      sourceUrl: typeof claim.sourceUrl === "string" ? claim.sourceUrl : "",
      sourceTitle: String(claim.sourceTitle ?? ""),
      evidenceId: typeof claim.evidenceId === "string" ? claim.evidenceId : "",
      quoteVerified: Boolean(claim.quoteVerified),
      lifecycleStatus: claim.lifecycleStatus ?? "pending_review"
    });
  }
  return items;
}
function partitionQueue(items, checkedIds = /* @__PURE__ */ new Set()) {
  const ready = [];
  const attention = [];
  for (const item of items) {
    if (item.lifecycleStatus !== "pending_review") continue;
    (checkedIds.has(item.claimId) ? ready : attention).push(item);
  }
  return { ready, attention };
}
function planBatchApprove(items, decisions = {}) {
  return items.filter((item) => item.lifecycleStatus === "pending_review" && !decisions[item.claimId]).map((item) => item.claimId);
}
function queueProgress(items, decisions = {}) {
  const pending = items.filter((item) => item.lifecycleStatus === "pending_review");
  const done = pending.filter((item) => decisions[item.claimId]).length;
  return { total: pending.length, done, remaining: pending.length - done };
}
function nextFocusIndex(items, decisions, currentIndex, direction = 1) {
  const indexes = items.map((item, index) => ({ item, index })).filter(({ item }) => item.lifecycleStatus === "pending_review" && !decisions[item.claimId]).map(({ index }) => index);
  if (indexes.length === 0) return null;
  if (direction > 0) return indexes.find((index) => index > currentIndex) ?? indexes[0];
  return [...indexes].reverse().find((index) => index < currentIndex) ?? indexes[indexes.length - 1];
}
function reviewCompletion(decisions = {}) {
  const values = Object.values(decisions);
  const approved = values.filter((value) => value === "approve").length;
  const rejected = values.filter((value) => value === "reject").length;
  const skipped = values.filter((value) => value === "skip").length;
  return { approved, rejected, skipped, complete: approved + rejected > 0 };
}
function sourceLabel(url) {
  const value = String(url ?? "");
  if (!value) return "";
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.replace(/^www\./, "");
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    return last ? `${host} · ${decodeURIComponent(last).slice(0, 40)}` : host;
  } catch {
    return value.slice(0, 60);
  }
}

// src/client/artifactTab.jsx
var import_jsx_runtime5 = require("react/jsx-runtime");
function ArtifactTabTitle({ t, useTabInfo }) {
  const info = typeof useTabInfo === "function" ? useTabInfo() : null;
  const artifact = readArtifact(info?.tab?.id);
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: artifact?.title || t("artifactTab.title") });
}
function ReviewDesk({ t, value, onOpenClaim, openPanel, onReview }) {
  const items = (0, import_react7.useMemo)(() => normalizeQueue(value?.claims), [value]);
  const [decisions, setDecisions] = (0, import_react7.useState)({});
  const [focusIdx, setFocusIdx] = (0, import_react7.useState)(0);
  const [checkedIds, setCheckedIds] = (0, import_react7.useState)(() => new Set(items.filter((i) => i.quoteVerified).map((i) => i.claimId)));
  const [evidencePages, setEvidencePages] = (0, import_react7.useState)({});
  const [contextOpen, setContextOpen] = (0, import_react7.useState)({});
  const [checking, setChecking] = (0, import_react7.useState)(true);
  const [batchBusy, setBatchBusy] = (0, import_react7.useState)(false);
  const [batchError, setBatchError] = (0, import_react7.useState)("");
  const [showNote, setShowNote] = (0, import_react7.useState)(false);
  const [note, setNote] = (0, import_react7.useState)("");
  const [singleBusy, setSingleBusy] = (0, import_react7.useState)("");
  const [feedback, setFeedback] = (0, import_react7.useState)("");
  const deskRef = (0, import_react7.useRef)(null);
  (0, import_react7.useEffect)(() => {
    const preVerified = new Set(items.filter((i) => i.quoteVerified).map((i) => i.claimId));
    if (items.length === 0) {
      setCheckedIds(preVerified);
      setEvidencePages({});
      setChecking(false);
      return;
    }
    let alive = true;
    const controller = new AbortController();
    Promise.all(items.map(async (item) => {
      if (!item.evidenceId) return { claimId: item.claimId, verified: item.quoteVerified, page: null };
      try {
        const page = await api(`/api/ik/evidence/${encodeURIComponent(item.evidenceId)}/page`, controller.signal);
        return { claimId: item.claimId, verified: page?.verified === true, page };
      } catch {
        return { claimId: item.claimId, verified: item.quoteVerified, page: null };
      }
    })).then((results) => {
      if (!alive) return;
      const pages = {};
      const verifiedIds = [];
      for (const r of results) {
        if (r.page) pages[r.claimId] = r.page;
        if (r.verified) verifiedIds.push(r.claimId);
      }
      setEvidencePages(pages);
      setCheckedIds(new Set(verifiedIds));
      setChecking(false);
    });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [items]);
  (0, import_react7.useEffect)(() => {
    if (!feedback) return void 0;
    const timer = setTimeout(() => setFeedback(""), 2500);
    return () => clearTimeout(timer);
  }, [feedback]);
  const progress = queueProgress(items, decisions);
  const { ready, attention } = partitionQueue(items, checkedIds);
  const pendingItems = items.filter((i) => i.lifecycleStatus === "pending_review" && !decisions[i.claimId]);
  const focused = pendingItems[focusIdx] ?? pendingItems[0] ?? null;
  const focusedPage = focused ? evidencePages[focused.claimId] ?? null : null;
  const focusedQuote = focusedPage?.quote || focused?.quote || "";
  const focusedUri = focusedPage?.uri || focused?.sourceUrl || "";
  const focusedTitle = focusedPage?.sourceTitle || focused?.sourceTitle || "";
  const focusedSegments = highlightSegments(focusedPage?.pageText, focusedQuote);
  const isContextOpen = focused ? contextOpen[focused.claimId] !== void 0 ? contextOpen[focused.claimId] : Boolean(focusedSegments) : false;
  const advance = (0, import_react7.useCallback)((direction = 1) => {
    const next = nextFocusIndex(items, decisions, focusIdx, direction);
    if (next !== null) setFocusIdx(next);
  }, [items, decisions, focusIdx]);
  const decideSingle = async (decision) => {
    if (!focused || singleBusy || typeof onReview !== "function") return;
    setSingleBusy(decision);
    try {
      const result = await onReview({ claimIds: [focused.claimId], decision, note: note.trim(), requestKey: `web-review:${crypto.randomUUID()}` });
      setDecisions((prev) => ({ ...prev, [focused.claimId]: decision }));
      setFeedback(t(decision === "reject" ? "review.rejected" : "review.approved"));
      setNote("");
      setShowNote(false);
      advance(1);
    } catch (error) {
      setFeedback(String(error?.message ?? error));
    } finally {
      setSingleBusy("");
    }
  };
  const skip = () => {
    if (!focused) return;
    setDecisions((prev) => ({ ...prev, [focused.claimId]: "skip" }));
    advance(1);
  };
  const batchApprove = async () => {
    const ids = planBatchApprove(ready, decisions);
    if (ids.length === 0 || batchBusy || typeof onReview !== "function") return;
    setBatchBusy(true);
    setBatchError("");
    try {
      const result = await onReview({ claimIds: ids, decision: "approve", note: "", requestKey: `web-review:${crypto.randomUUID()}` });
      setDecisions((prev) => {
        const next = { ...prev };
        for (const id of ids) next[id] = "approve";
        return next;
      });
      setFeedback(t("review.batchApproved", { count: ids.length }));
    } catch (error) {
      setBatchError(String(error?.message ?? error));
    } finally {
      setBatchBusy(false);
    }
  };
  (0, import_react7.useEffect)(() => {
    const handler = (event) => {
      if (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA") return;
      if (event.key === "a" || event.key === "A") {
        event.preventDefault();
        decideSingle("approve");
      } else if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        decideSingle("reject");
      } else if (event.key === "s" || event.key === "S") {
        event.preventDefault();
        skip();
      } else if (event.key === "ArrowDown" || event.key === "j") {
        event.preventDefault();
        advance(1);
      } else if (event.key === "ArrowUp" || event.key === "k") {
        event.preventDefault();
        advance(-1);
      } else if (event.key === "n" || event.key === "N") {
        event.preventDefault();
        setShowNote((v) => !v);
      }
    };
    const el = deskRef.current;
    if (el) el.addEventListener("keydown", handler);
    return () => {
      if (el) el.removeEventListener("keydown", handler);
    };
  }, [focused, singleBusy, note, decisions, focusIdx]);
  if (progress.remaining === 0 && progress.total > 0) {
    const completion = reviewCompletion(decisions);
    if (!completion.complete) {
      return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-desk-done", role: "status", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon, { name: "warning", size: 24 }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { children: t("review.deskIncomplete") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", children: t("review.deskSummary", completion) })
      ] });
    }
    return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-desk-done", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon, { name: "check", size: 24 }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { children: t("review.deskDone") }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", children: t("review.deskSummary", completion) })
    ] });
  }
  if (items.length === 0) {
    return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", children: t("artifactTab.reviewEmpty") });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-desk", ref: deskRef, tabIndex: -1, "data-ik": "review-desk", children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-desk-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-desk-progress", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "ik-desk-count", children: [
          progress.done,
          "/",
          progress.total
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "ik-bar", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "ik-bar-fill", style: { width: `${progress.total ? progress.done / progress.total * 100 : 0}%` } }) })
      ] }),
      ready.length > 0 && !checking ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { disabled: typeof onReview !== "function" || batchBusy, onClick: batchApprove, children: batchBusy ? t("review.submitting") : t("review.batchApprove", { count: planBatchApprove(ready, decisions).length }) }) : null,
      checking ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", children: t("review.checkingEvidence") }) : null
    ] }),
    batchError ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-field-error", role: "alert", children: batchError }) : null,
    feedback ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-review-feedback", role: "status", children: feedback }) : null,
    !checking && attention.length > 0 && ready.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "ik-sub ik-desk-hint", children: t("review.partitionHint", { ready: ready.length, attention: attention.length }) }) : null,
    focused ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("article", { className: "ik-desk-card", "data-claim-id": focused.claimId, children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-detail-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { tone: checkedIds.has(focused.claimId) ? "success" : "warn", children: checkedIds.has(focused.claimId) ? t("evidence.verified") : t("evidence.unverified") }),
        focused.sourceUrl ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("a", { className: "ik-link ik-desk-source", href: focused.sourceUrl, target: "_blank", rel: "noopener noreferrer", children: sourceLabel(focused.sourceUrl) }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "ik-statement ik-desk-statement", children: focused.statement }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-desk-evidence", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-detail-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-section-title", children: t("review.sourceEvidence") }),
          focusedTitle ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { title: focusedUri, children: focusedTitle }) : null,
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-spacer" }),
          /^https?:\/\//i.test(focusedUri) ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("a", { className: "ik-link", href: focusedUri, target: "_blank", rel: "noopener noreferrer", title: focusedUri, children: t("evidence.openSource") }) : null,
          focusedPage?.pageText ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { ghost: true, onClick: () => setContextOpen((prev) => ({ ...prev, [focused.claimId]: !isContextOpen })), children: isContextOpen ? t("evidence.hidePage") : t("evidence.showPage") }) : null
        ] }),
        focusedQuote ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("blockquote", { className: "ik-quote", children: focusedQuote }) : null,
        focusedPage?.pageText && isContextOpen ? focusedSegments ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "ik-page", children: focusedSegments.map((segment, index) => segment.mark ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("mark", { children: segment.text }, index) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: segment.text }, index)) }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(import_jsx_runtime5.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", children: t("evidence.quoteNotFound") }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "ik-page", children: focusedPage.pageText })
        ] }) : null,
        !focusedPage?.pageText && !checking ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", children: t("review.noSnapshotHint") }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-desk-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { disabled: Boolean(singleBusy) || typeof onReview !== "function", onClick: () => decideSingle("approve"), children: singleBusy === "approve" ? t("review.submitting") : t("review.approve") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { ghost: true, disabled: Boolean(singleBusy) || typeof onReview !== "function", onClick: () => decideSingle("reject"), children: singleBusy === "reject" ? t("review.submitting") : t("review.reject") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { ghost: true, onClick: skip, children: t("review.skip") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-spacer" }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { ghost: true, onClick: () => onOpenClaim(focused), children: t("judgment.verifySource") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          Btn,
          {
            ghost: true,
            iconOnly: true,
            "aria-label": t("review.note"),
            title: t("review.note"),
            onClick: () => setShowNote((v) => !v),
            children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon, { name: "search" })
          }
        )
      ] }),
      showNote ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
        "input",
        {
          className: "ik-input ik-review-note",
          value: note,
          maxLength: 500,
          placeholder: t("artifactTab.reviewNote"),
          "aria-label": t("review.note"),
          onChange: (event) => setNote(event.target.value),
          autoFocus: true
        }
      ) : null,
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-desk-keys", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("kbd", { children: "A" }),
        " ",
        t("review.approve"),
        " · ",
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("kbd", { children: "R" }),
        " ",
        t("review.reject"),
        " · ",
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("kbd", { children: "S" }),
        " ",
        t("review.skip"),
        " · ",
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("kbd", { children: "↑↓" }),
        " ",
        t("review.navigate"),
        " · ",
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("kbd", { children: "N" }),
        " ",
        t("review.note")
      ] })
    ] }) : null,
    progress.done > 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("details", { className: "ik-desk-history", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("summary", { className: "ik-sub", children: t("review.historyToggle", { count: progress.done }) }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "ik-tool-rows", children: items.filter((i) => decisions[i.claimId]).map((item) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-tool-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { tone: decisions[item.claimId] === "approve" ? "success" : decisions[item.claimId] === "reject" ? "error" : "warn", children: t(decisions[item.claimId] === "approve" ? "review.approved" : decisions[item.claimId] === "reject" ? "review.rejected" : "review.skipped") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-tool-stmt", children: item.statement.slice(0, 80) })
      ] }, item.claimId)) })
    ] }) : null
  ] });
}
function ArtifactTab({ t, useTabInfo, openClaim, openPanel, onReview }) {
  const info = typeof useTabInfo === "function" ? useTabInfo() : null;
  const tab = info?.tab ?? null;
  const params = tab?.navigation?.params ?? {};
  const [stored] = (0, import_react7.useState)(() => readArtifact(tab?.id));
  const artifact = params.kind && params.payload ? params : stored;
  const [follow, setFollow] = (0, import_react7.useState)(readAutoFollow);
  const [drill, setDrill] = (0, import_react7.useState)(null);
  (0, import_react7.useEffect)(() => {
    if (artifact?.kind) writeArtifactBinding(tab?.id, artifact);
  }, [tab?.id, artifact]);
  (0, import_react7.useEffect)(() => {
    setDrill(null);
  }, [artifact?.callId, artifact?.kind]);
  if (!artifact?.kind) {
    return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("section", { className: "ik-claimtab ik-artifact-tab", "data-ik": "artifact-tab", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Empty, { title: t("artifactTab.empty"), detail: t("artifactTab.emptyHint") }) });
  }
  const value = artifact.payload;
  const openInlineClaim = (claimOrId, releaseId = null) => {
    if (typeof claimOrId === "string") {
      setDrill({ claimId: claimOrId, releaseId });
      return;
    }
    if (claimOrId && typeof claimOrId.claimId === "string") {
      setDrill({ claimId: claimOrId.claimId, releaseId: claimOrId.releaseId ?? null });
    }
  };
  const shared = { t, value, openClaim: openInlineClaim, openPanel };
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("section", { className: "ik-claimtab ik-artifact-tab", "data-ik": "artifact-tab", "data-artifact-kind": artifact.kind, children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-artifact-toolbar", children: [
      drill ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { ghost: true, icon: "back", onClick: () => setDrill(null), children: t("artifactTab.back") }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { className: "ik-artifact-heading", children: artifact.title || t(`artifactTab.${artifact.kind}`) }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("label", { className: "ik-check", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("input", { type: "checkbox", checked: follow, onChange: (event) => {
          setFollow(event.target.checked);
          writeAutoFollow(event.target.checked);
        } }),
        t("artifactTab.autoFollow")
      ] })
    ] }),
    drill ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(ClaimTab, { t, openPanel, claimId: drill.claimId, releaseId: drill.releaseId }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-artifact-body", children: [
      artifact.kind === "comparison_matrix" ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(ComparisonMatrixBody, { ...shared }) : null,
      artifact.kind === "deliverable_card" ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(DeliverableCardBody, { ...shared }) : null,
      artifact.kind === "release_diff" ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("section", { className: "ik-artifact-diff", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h3", { className: "ik-section-title", children: t("artifactTab.summary") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(DiffCardBody, { ...shared })
      ] }) : null,
      artifact.kind === "judgment_card" ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(JudgmentCardBody, { ...shared }) : null,
      artifact.kind === "research_result" ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(ReviewDesk, { t, value, onOpenClaim: openInlineClaim, openPanel, onReview }) : null
    ] })
  ] });
}

// src/client/configAccess.js
var import_react8 = require("react");

// src/client/configForm.js
var CONFIG_NAMESPACE = "dsh-ik-host";
var CONFIG_ROW_KEY = "dsh-industry-knowledge#dsh-ik-host";
var RELEASE_PATH = ["releaseId"];
var LIMIT_PATH = ["search", "defaultLimit"];
var CONFIG_FIELDS = [
  { path: RELEASE_PATH, key: "releaseId", defaultText: "" },
  { path: LIMIT_PATH, key: "defaultLimit", defaultText: "20" }
];
var ADVANCED_FIELDS = [
  { path: ["mode"], key: "mode", kind: "readonly" },
  { path: ["autoSetup"], key: "autoSetup", kind: "boolean" },
  { path: ["dbPath"], key: "dbPath", kind: "text", nullable: true },
  { path: ["workspaceId"], key: "workspaceId", kind: "text" },
  { path: ["research", "workflow"], key: "workflow", kind: "select", options: ["reference", "factory"], omitWhenEmpty: true },
  { path: ["research", "runId"], key: "runId", kind: "text" },
  { path: ["research", "sessionId"], key: "sessionId", kind: "text" },
  { path: ["research", "workspaceDir"], key: "workspaceDir", kind: "text" },
  { path: ["research", "sources"], key: "sources", kind: "json", emptyValue: [], shape: "array" },
  { path: ["research", "visualModel"], key: "visualModel", kind: "json", emptyValue: null, shape: "object" },
  { path: ["research", "doclingDir"], key: "doclingDir", kind: "text" },
  { path: ["research", "compileScope"], key: "compileScope", kind: "json", emptyValue: null, shape: "object" },
  { path: ["research", "discovery"], key: "discovery", kind: "json", emptyValue: null, shape: "object" },
  { path: ["research", "groundedNarratives"], key: "groundedNarratives", kind: "boolean" },
  { path: ["research", "segmentedExtraction"], key: "segmentedExtraction", kind: "boolean" },
  { path: ["research", "skipLegacyFreeExtraction"], key: "skipLegacyFreeExtraction", kind: "boolean" },
  { path: ["research", "useDocumentProfile"], key: "useDocumentProfile", kind: "boolean" },
  { path: ["research", "diagramRelations"], key: "diagramRelations", kind: "boolean" },
  { path: ["research", "maxSchemaRepairRetries"], key: "maxSchemaRepairRetries", kind: "number", min: 0, max: 1 },
  { path: ["research", "timeouts", "agentMs"], key: "agentMs", kind: "number", min: 1e3, max: 6e5 },
  { path: ["research", "timeouts", "planMs"], key: "planMs", kind: "number", min: 1e3, max: 6e5 },
  { path: ["research", "timeouts", "compileMs"], key: "compileMs", kind: "number", min: 1e3, max: 6e5 },
  { path: ["research", "timeouts", "verifyMs"], key: "verifyMs", kind: "number", min: 1e3, max: 6e5 },
  { path: ["research", "timeouts", "screenMs"], key: "screenMs", kind: "number", min: 1e3, max: 6e5 },
  { path: ["search", "autoSelectProvider"], key: "autoSelectProvider", kind: "boolean" },
  { path: ["search", "engines", "metaso", "enabled"], key: "metasoEnabled", kind: "boolean" },
  { path: ["search", "engines", "metaso", "apiKey"], key: "metasoApiKey", kind: "password" },
  { path: ["search", "engines", "metaso", "baseUrl"], key: "metasoBaseUrl", kind: "text" },
  { path: ["search", "engines", "metaso", "count"], key: "metasoCount", kind: "number", min: 1, max: 50 },
  { path: ["search", "engines", "metaso", "timeoutMs"], key: "metasoTimeoutMs", kind: "number", min: 1e3, max: 6e4 },
  { path: ["search", "engines", "tavily", "enabled"], key: "tavilyEnabled", kind: "boolean" },
  { path: ["search", "engines", "tavily", "apiKey"], key: "tavilyApiKey", kind: "password" },
  { path: ["search", "engines", "tavily", "baseUrl"], key: "tavilyBaseUrl", kind: "text" },
  { path: ["search", "engines", "tavily", "count"], key: "tavilyCount", kind: "number", min: 1, max: 50 },
  { path: ["search", "engines", "tavily", "searchDepth"], key: "tavilySearchDepth", kind: "select", options: ["basic", "advanced", "fast", "ultra-fast"] },
  { path: ["search", "engines", "tavily", "topic"], key: "tavilyTopic", kind: "select", options: ["general", "news", "finance"] },
  { path: ["search", "engines", "tavily", "timeoutMs"], key: "tavilyTimeoutMs", kind: "number", min: 1e3, max: 6e4 }
];
var JSON_FIELDS = ADVANCED_FIELDS.filter((field) => field.kind === "json");
function safeRemoteNamespace(remote, name) {
  try {
    return remote?.[name] ?? null;
  } catch {
    return null;
  }
}
function createHttpConfigFallback({ fetchImpl = (...args) => globalThis.fetch?.(...args) } = {}) {
  const fetchJson = async (url, init) => {
    try {
      const res = await fetchImpl(url, init);
      if (!res) {
        return { ok: false, error: { code: "ikConfig/unavailable", message: "HTTP fetch unavailable" } };
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          ok: false,
          error: {
            code: data?.error ?? `HTTP_${res.status}`,
            message: data?.message ?? `HTTP ${res.status}`
          }
        };
      }
      return { ok: true, value: data };
    } catch (error) {
      return { ok: false, error: { code: "ikConfig/transport", message: errorMessage(error, "HTTP fallback failed") } };
    }
  };
  return {
    describe: () => fetchJson("/api/ik/config/describe", { headers: { accept: "application/json" } }),
    validate: (config) => fetchJson("/api/ik/config/validate", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ config })
    }),
    testSearchEngine: (request) => fetchJson("/api/ik/config/test-search-engine", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(request ?? {})
    }),
    save: async () => ({
      ok: false,
      error: {
        code: "ikConfig/read-only",
        message: "当前 DSH 宿主未挂载 typert 配置写入通道，部署配置为只读，请通过 profile 配置文件修改"
      }
    })
  };
}
function createRemoteNamespaceFacade(getNamespace, methods = ["describe", "validate", "testSearchEngine", "initializeWorkspace", "autoSetup", "save"], { fallback = null } = {}) {
  const facade = {};
  for (const method of methods) {
    facade[method] = async (...args) => {
      const namespace = getNamespace();
      if (namespace && typeof namespace[method] === "function") {
        try {
          const result = await namespace[method](...args);
          if (result?.ok === false && fallback && typeof fallback[method] === "function" && isTransientRemoteError(result.error)) {
            return await fallback[method](...args);
          }
          return result;
        } catch (error) {
          if (fallback && typeof fallback[method] === "function" && isTransientRemoteError(error)) {
            return await fallback[method](...args);
          }
          throw error;
        }
      }
      if (fallback && typeof fallback[method] === "function") {
        return await fallback[method](...args);
      }
      throw new Error(`Remote namespace method unavailable: ${method}`);
    };
  }
  return facade;
}
function pathKey(path) {
  return Array.isArray(path) ? path.join(".") : String(path);
}
function getPath(value, path) {
  let current = value;
  for (const part of path) {
    if (current === null || current === void 0 || typeof current !== "object") return void 0;
    current = current[part];
  }
  return current;
}
function hasPath(value, path) {
  let current = value;
  for (const part of path) {
    if (current === null || current === void 0 || typeof current !== "object" || !Object.hasOwn(current, part)) return false;
    current = current[part];
  }
  return true;
}
function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([, child]) => child !== void 0).map(([key, child]) => [key, cloneValue(child)]));
  }
  return value;
}
function jsonEqual(left, right) {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left)) {
    return left.length === right.length && left.every((child, index) => jsonEqual(child, right[index]));
  }
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index] && jsonEqual(left[key], right[key]));
}
function textOf(value, fallback = "") {
  return value === null || value === void 0 ? fallback : String(value);
}
function validateLimitText(text) {
  const value = textOf(text).trim();
  if (!value) return "required";
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 50) return "range";
  return null;
}
function validateNumberText(text, min, max) {
  const value = textOf(text).trim();
  if (!value) return "numberRequired";
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) return "numberRange";
  return null;
}
function buildConfigOps(edits) {
  const ops = [];
  for (const field of CONFIG_FIELDS) {
    const edit = edits.get(pathKey(field.path));
    if (!edit) continue;
    if (edit.kind === "unset") ops.push({ op: "unset", path: [...field.path] });
    else ops.push({ op: "set", path: [...field.path], value: cloneValue(edit.value) });
  }
  return ops;
}
function emptySnapshot() {
  return { status: "unavailable", value: void 0, base: void 0, user: void 0, revision: void 0, writable: false };
}
function readSnapshot(scope) {
  if (!scope || typeof scope.getSnapshot !== "function") return emptySnapshot();
  try {
    return scope.getSnapshot() ?? emptySnapshot();
  } catch {
    return emptySnapshot();
  }
}
function inheritedValue(snapshot, path, fallback) {
  const base = getPath(snapshot?.base, path);
  return base === void 0 ? fallback : base;
}
function errorMessage(error, fallback) {
  if (typeof error === "string" && error) return error;
  if (error && typeof error.message === "string" && error.message) return error.message;
  return fallback;
}
function remoteFailure(result, fallback) {
  if (result?.ok === false) return errorMessage(result.error, fallback);
  return fallback;
}
function isTransientRemoteError(error) {
  return /404|transport failure|not found|unavailable/i.test(errorMessage(error, ""));
}
async function describeWithRetry(remote, { attempts = 3, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await remote.describe();
    } catch (error) {
      lastError = error;
      if (!isTransientRemoteError(error) || attempt === attempts - 1) throw error;
      await sleep(200 * (attempt + 1));
    }
  }
  throw lastError;
}
function errorsByPath(errors) {
  const mapped = {};
  for (const error of Array.isArray(errors) ? errors : []) {
    const path = pathKey(error?.path ?? "$");
    if (!mapped[path]) mapped[path] = errorMessage(error, String(path));
  }
  return mapped;
}
var ConfigFormModel = class {
  constructor(scope) {
    this.scope = scope;
    this.snapshot = readSnapshot(scope);
    this.baselineRevision = this.snapshot.revision;
    this.edits = /* @__PURE__ */ new Map();
    this.saving = false;
    this.conflict = false;
    this.saveError = null;
    this.notice = null;
    this.listeners = /* @__PURE__ */ new Set();
    this.disposed = false;
    this.unsubscribe = null;
    this.draft = this.draftFromSnapshot(this.snapshot);
    this.state = this.buildState();
  }
  getState() {
    return this.state;
  }
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  start() {
    this.disposed = false;
    if (!this.unsubscribe && typeof this.scope?.subscribe === "function") {
      this.unsubscribe = this.scope.subscribe(() => this.onSnapshot());
    }
    this.onSnapshot();
  }
  dispose() {
    this.disposed = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
  onSnapshot() {
    if (this.disposed) return;
    this.snapshot = readSnapshot(this.scope);
    if (this.edits.size === 0) this.adoptSnapshot();
    this.publish();
  }
  draftFromSnapshot(snapshot) {
    return {
      releaseId: textOf(getPath(snapshot.value, RELEASE_PATH)),
      search: { defaultLimit: textOf(getPath(snapshot.value, LIMIT_PATH), "20") }
    };
  }
  adoptSnapshot() {
    this.baselineRevision = this.snapshot.revision;
    this.edits.clear();
    this.draft = this.draftFromSnapshot(this.snapshot);
    this.conflict = false;
    this.saveError = null;
    this.notice = null;
  }
  setField(path, text) {
    if (this.saving) return;
    const key = pathKey(path);
    const value = textOf(text);
    if (key === "releaseId") {
      this.draft.releaseId = value;
      this.edits.set(key, { kind: "set", path: [...path], value: value === "" ? null : value });
    } else if (key === "search.defaultLimit") {
      this.draft.search.defaultLimit = value;
      const parsed = value.trim() === "" ? null : Number(value);
      this.edits.set(key, { kind: "set", path: [...path], value: parsed });
    }
    this.saveError = null;
    if (this.notice !== "conflict") this.notice = null;
    this.publish();
  }
  resetField(path) {
    if (this.saving) return;
    const key = pathKey(path);
    if (key === "releaseId") {
      this.draft.releaseId = textOf(inheritedValue(this.snapshot, path, null));
      this.edits.set(key, { kind: "unset", path: [...path] });
    } else if (key === "search.defaultLimit") {
      this.draft.search.defaultLimit = textOf(inheritedValue(this.snapshot, path, 20), "20");
      this.edits.set(key, { kind: "unset", path: [...path] });
    }
    this.saveError = null;
    if (this.notice !== "conflict") this.notice = null;
    this.publish();
  }
  discard() {
    if (this.saving) return;
    this.adoptSnapshot();
    this.publish();
  }
  buildOps() {
    const ops = buildConfigOps(this.edits);
    return ops.length ? ops : null;
  }
  async save() {
    const current = this.state;
    if (this.saving || current.status !== "ready" || !current.writable || !current.dirty || current.invalid || current.conflict) return false;
    const ops = this.buildOps();
    if (!ops) return false;
    this.saving = true;
    this.saveError = null;
    this.notice = "saving";
    this.publish();
    let accepted = false;
    let cause = null;
    try {
      accepted = await this.scope.mutate(ops, this.baselineRevision) === true;
    } catch (error) {
      cause = error;
    }
    if (this.disposed) return false;
    this.saving = false;
    this.snapshot = readSnapshot(this.scope);
    if (accepted) {
      this.adoptSnapshot();
      this.notice = "saved";
    } else if (this.snapshot.revision !== this.baselineRevision && this.snapshot.revision !== void 0) {
      this.conflict = true;
      this.notice = "conflict";
    } else {
      this.saveError = errorMessage(cause, "rejected");
      this.notice = "failed";
    }
    this.publish();
    return accepted;
  }
  async retryLatest() {
    if (!this.conflict || this.snapshot.revision === void 0) return false;
    this.baselineRevision = this.snapshot.revision;
    this.conflict = false;
    this.saveError = null;
    this.publish();
    return this.save();
  }
  fieldState(field) {
    const key = field.key;
    const text = key === "releaseId" ? this.draft.releaseId : this.draft.search.defaultLimit;
    const edit = this.edits.get(pathKey(field.path));
    const overridden = edit ? edit.kind === "set" : hasPath(this.snapshot.user, field.path);
    const error = key === "defaultLimit" ? validateLimitText(text) : null;
    return {
      key,
      path: [...field.path],
      text,
      savedText: key === "releaseId" ? textOf(getPath(this.snapshot.value, field.path)) : textOf(getPath(this.snapshot.value, field.path), "20"),
      inheritedText: key === "releaseId" ? textOf(inheritedValue(this.snapshot, field.path, null)) : textOf(inheritedValue(this.snapshot, field.path, 20), "20"),
      overridden,
      dirty: Boolean(edit),
      error
    };
  }
  buildState() {
    const fields = Object.fromEntries(CONFIG_FIELDS.map((field) => [field.key, this.fieldState(field)]));
    const invalid = CONFIG_FIELDS.some((field) => fields[field.key].error);
    return {
      status: this.snapshot.status ?? "unavailable",
      writable: this.snapshot.writable === true,
      revision: this.baselineRevision,
      latestRevision: this.snapshot.revision,
      dirty: this.edits.size > 0,
      invalid,
      saving: this.saving,
      conflict: this.conflict,
      saveError: this.saveError,
      notice: this.notice,
      fields
    };
  }
  publish() {
    this.state = this.buildState();
    for (const listener of this.listeners) listener();
  }
};
function setPath(target, path, value) {
  let current = target;
  for (let index = 0; index < path.length - 1; index += 1) {
    const part = path[index];
    if (!current[part] || typeof current[part] !== "object" || Array.isArray(current[part])) current[part] = {};
    current = current[part];
  }
  current[path.at(-1)] = value;
}
function deletePath(target, path) {
  let current = target;
  for (let index = 0; index < path.length - 1; index += 1) {
    const part = path[index];
    if (!current[part] || typeof current[part] !== "object" || Array.isArray(current[part])) return;
    current = current[part];
  }
  if (current && typeof current === "object") delete current[path.at(-1)];
}
function collectDirtyPaths(baseline, draft) {
  if (!baseline || !draft || typeof baseline !== "object" || typeof draft !== "object") return [];
  const baselineResearch = getPath(baseline, ["research"]);
  const draftResearch = getPath(draft, ["research"]);
  if (draftResearch === null && baselineResearch !== null && baselineResearch !== void 0) {
    return [["research"]];
  }
  const paths = [];
  for (const field of ADVANCED_FIELDS) {
    if (field.kind === "readonly") continue;
    if (!jsonEqual(getPath(baseline, field.path), getPath(draft, field.path))) paths.push([...field.path]);
  }
  return paths;
}
function mergeDraftPaths(latest, baseline, draft, { forceWholeSections = false } = {}) {
  const merged = cloneValue(latest);
  const blockedPaths = [];
  const restoredSections = /* @__PURE__ */ new Set();
  for (const path of collectDirtyPaths(baseline, draft)) {
    let blocked = false;
    for (let length = 1; length < path.length; length += 1) {
      const ancestor = getPath(latest, path.slice(0, length));
      if (ancestor === null || ancestor === void 0) {
        blocked = true;
        break;
      }
    }
    if (blocked && !forceWholeSections) {
      blockedPaths.push([...path]);
      continue;
    }
    if (blocked && forceWholeSections) {
      const section = path[0];
      if (!restoredSections.has(section)) {
        if (hasPath(draft, [section])) setPath(merged, [section], cloneValue(getPath(draft, [section])));
        else deletePath(merged, [section]);
        restoredSections.add(section);
      }
      continue;
    }
    if (hasPath(draft, path)) setPath(merged, path, cloneValue(getPath(draft, path)));
    else deletePath(merged, path);
  }
  return { config: merged, blockedPaths };
}
function parseJsonText(field, text) {
  const source = textOf(text).trim();
  if (!source) return { ok: true, value: cloneValue(field.emptyValue) };
  let value;
  try {
    value = JSON.parse(source);
  } catch (error) {
    return { ok: false, code: "invalidJson", message: errorMessage(error, "Invalid JSON") };
  }
  if (field.shape === "array" && !Array.isArray(value)) return { ok: false, code: "expectedArray", message: "Expected a JSON array" };
  if (field.shape === "object" && value !== null && (typeof value !== "object" || Array.isArray(value))) {
    return { ok: false, code: "expectedObject", message: "Expected a JSON object or null" };
  }
  return { ok: true, value };
}
function jsonTextFor(value) {
  if (value === void 0 || value === null) return "";
  return JSON.stringify(value, null, 2);
}
var AdvancedConfigModel = class {
  constructor(remote) {
    this.remote = remote;
    this.listeners = /* @__PURE__ */ new Set();
    this.disposed = false;
    this.started = false;
    this.generation = 0;
    this.state = {
      status: remote ? "loading" : "unavailable",
      config: null,
      draft: null,
      revision: null,
      activeRuns: 0,
      writable: false,
      dirty: false,
      dirtyPaths: [],
      invalid: false,
      loading: Boolean(remote),
      saving: false,
      errors: {},
      jsonText: {},
      conflict: false,
      mergeBlockedPaths: [],
      saveError: null,
      loadError: null,
      notice: null,
      requiresRemount: false
    };
  }
  getState() {
    return this.state;
  }
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  start() {
    this.disposed = false;
    if (this.started) return;
    this.started = true;
    void this.load();
  }
  dispose() {
    this.disposed = true;
    this.started = false;
    this.generation += 1;
  }
  publish(patch = {}) {
    const next = { ...this.state, ...patch, errors: { ...patch.errors ?? this.state.errors } };
    next.dirtyPaths = collectDirtyPaths(next.config, next.draft);
    next.dirty = next.dirtyPaths.length > 0;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
  async load({ preserveDraft = true, forceWholeSections = false } = {}) {
    if (this.state.saving) return false;
    if (!this.remote || typeof this.remote.describe !== "function") {
      this.publish({ status: "unavailable", loading: false, loadError: null });
      return false;
    }
    const generation = ++this.generation;
    this.publish({ loading: true, loadError: null });
    let result;
    try {
      result = await describeWithRetry(this.remote);
    } catch (error) {
      if (this.disposed || generation !== this.generation) return false;
      this.publish({ status: this.state.config ? "ready" : "error", loading: false, loadError: errorMessage(error, "describe failed") });
      return false;
    }
    if (this.disposed || generation !== this.generation) return false;
    if (!result?.ok) {
      this.publish({
        status: this.state.config ? "ready" : "error",
        loading: false,
        loadError: remoteFailure(result, "describe failed")
      });
      return false;
    }
    const value = result.value ?? {};
    const config = cloneValue(value.config && typeof value.config === "object" ? value.config : {});
    const revision = typeof value.revision === "string" ? value.revision : null;
    const baseline = this.state.config;
    const working = this.state.draft;
    const keepDraft = Boolean(preserveDraft && this.state.dirty && working);
    const merge = keepDraft ? mergeDraftPaths(config, baseline, working, { forceWholeSections }) : { config: cloneValue(config), blockedPaths: [] };
    if (merge.blockedPaths.length) {
      this.publish({
        status: "ready",
        revision,
        activeRuns: Number.isFinite(value.activeRuns) ? value.activeRuns : 0,
        writable: value.writable === true,
        conflict: true,
        mergeBlockedPaths: merge.blockedPaths,
        loading: false,
        loadError: "mergeBlocked",
        saveError: null,
        notice: "conflict"
      });
      return true;
    }
    const draft = merge.config;
    const localErrorCodes = /* @__PURE__ */ new Set(["invalidJson", "expectedArray", "expectedObject", "numberRequired", "numberRange"]);
    const errors = keepDraft ? Object.fromEntries(Object.entries(this.state.errors).filter(([, code]) => localErrorCodes.has(code))) : {};
    const jsonText = Object.fromEntries(JSON_FIELDS.map((field) => {
      const key = pathKey(field.path);
      if (keepDraft && localErrorCodes.has(errors[key])) return [key, this.state.jsonText[key] ?? ""];
      return [key, jsonTextFor(getPath(draft, field.path))];
    }));
    this.publish({
      status: "ready",
      config,
      draft,
      jsonText,
      revision,
      activeRuns: Number.isFinite(value.activeRuns) ? value.activeRuns : 0,
      writable: value.writable === true,
      invalid: Object.keys(errors).length > 0,
      errors,
      conflict: false,
      mergeBlockedPaths: [],
      loading: false,
      loadError: null,
      saveError: null,
      notice: null,
      requiresRemount: false
    });
    return true;
  }
  setField(path, value) {
    if (this.state.saving || this.state.loading || this.state.status !== "ready") return;
    const draft = cloneValue(this.state.draft ?? {});
    const key = pathKey(path);
    const definition = ADVANCED_FIELDS.find((field) => pathKey(field.path) === key);
    if (definition?.kind === "readonly") return;
    const numberError = definition?.kind === "number" ? validateNumberText(value, definition.min, definition.max) : null;
    const errors = { ...this.state.errors };
    for (const errorPath of Object.keys(errors)) {
      if (errorPath === "$" || errorPath === key || errorPath.startsWith(`${key}.`)) delete errors[errorPath];
    }
    if (numberError) errors[key] = numberError;
    const nextValue = definition?.kind === "number" ? numberError ? textOf(value).trim() === "" ? null : textOf(value) : Number(value) : cloneValue(value);
    if (definition?.omitWhenEmpty && (value === null || value === "")) deletePath(draft, path);
    else setPath(draft, path, nextValue);
    this.publish({
      draft,
      errors,
      dirty: !jsonEqual(draft, this.state.config),
      invalid: Object.keys(errors).length > 0,
      saveError: null,
      ...this.state.conflict ? {} : { notice: null }
    });
  }
  setResearchEnabled(enabled) {
    if (this.state.saving || this.state.loading || this.state.status !== "ready") return;
    const draft = cloneValue(this.state.draft ?? {});
    draft.research = enabled ? {} : null;
    const errors = { ...this.state.errors };
    for (const errorPath of Object.keys(errors)) {
      if (errorPath === "$" || errorPath === "research" || errorPath.startsWith("research.")) delete errors[errorPath];
    }
    const jsonText = { ...this.state.jsonText };
    if (!enabled) {
      for (const field of JSON_FIELDS) {
        if (field.path[0] === "research") jsonText[pathKey(field.path)] = "";
      }
    }
    this.publish({
      draft,
      jsonText,
      errors,
      dirty: !jsonEqual(draft, this.state.config),
      invalid: Object.keys(errors).length > 0,
      saveError: null,
      ...this.state.conflict ? {} : { notice: null }
    });
  }
  setJsonField(path, text) {
    if (this.state.saving || this.state.loading || this.state.status !== "ready") return;
    const field = JSON_FIELDS.find((candidate) => pathKey(candidate.path) === pathKey(path));
    if (!field) return;
    const key = pathKey(path);
    const jsonText = { ...this.state.jsonText, [key]: textOf(text) };
    const parsed = parseJsonText(field, text);
    if (!parsed.ok) {
      this.publish({ jsonText, errors: { ...this.state.errors, [key]: parsed.code }, invalid: true, saveError: null });
      return;
    }
    const draft = cloneValue(this.state.draft ?? {});
    setPath(draft, path, cloneValue(parsed.value));
    const errors = { ...this.state.errors };
    for (const errorPath of Object.keys(errors)) {
      if (errorPath === "$" || errorPath === key || errorPath.startsWith(`${key}.`)) delete errors[errorPath];
    }
    this.publish({
      jsonText,
      draft,
      errors,
      dirty: !jsonEqual(draft, this.state.config),
      invalid: Object.keys(errors).length > 0,
      saveError: null,
      ...this.state.conflict ? {} : { notice: null }
    });
  }
  discard() {
    if (this.state.saving || !this.state.config) return;
    if (this.state.mergeBlockedPaths.length) return this.reloadLatest();
    const config = cloneValue(this.state.config);
    this.publish({
      draft: config,
      jsonText: Object.fromEntries(JSON_FIELDS.map((field) => [pathKey(field.path), jsonTextFor(getPath(config, field.path))])),
      dirty: false,
      invalid: false,
      errors: {},
      conflict: false,
      mergeBlockedPaths: [],
      saveError: null,
      notice: null,
      requiresRemount: false
    });
  }
  async reloadLatest() {
    return this.load({ preserveDraft: false });
  }
  async restoreBlockedSections() {
    if (!this.state.mergeBlockedPaths.length) return false;
    return this.load({ preserveDraft: true, forceWholeSections: true });
  }
  async retryLatest() {
    if (!this.state.conflict) return false;
    const loaded = await this.load({ preserveDraft: true });
    if (!loaded || this.disposed || this.state.mergeBlockedPaths.length) return false;
    this.publish({ conflict: false, saveError: null });
    return this.save();
  }
  async save() {
    const current = this.state;
    if (this.state.saving || current.status !== "ready" || !current.writable || current.activeRuns > 0 || current.conflict) return false;
    if (!current.dirty) return false;
    if (current.invalid && Object.keys(current.errors).length) {
      this.publish({ notice: "failed" });
      return false;
    }
    const localErrors = {};
    for (const field of JSON_FIELDS) {
      const parsed = parseJsonText(field, current.jsonText[pathKey(field.path)]);
      if (!parsed.ok) localErrors[pathKey(field.path)] = parsed.code;
    }
    if (Object.keys(localErrors).length) {
      this.publish({ errors: localErrors, invalid: true, notice: "failed" });
      return false;
    }
    const candidate = cloneValue(current.draft);
    this.publish({ saving: true, saveError: null, notice: "saving", errors: {} });
    let result;
    try {
      result = await this.remote.validate(candidate);
    } catch (error) {
      if (this.disposed) return false;
      this.publish({ saving: false, saveError: errorMessage(error, "validate failed"), notice: "failed" });
      return false;
    }
    if (this.disposed) return false;
    if (!result?.ok) {
      this.publish({ saving: false, saveError: remoteFailure(result, "validate failed"), notice: "failed" });
      return false;
    }
    if (result.value?.ok === false || Array.isArray(result.value?.errors) && result.value.errors.length) {
      this.publish({ saving: false, errors: errorsByPath(result.value.errors), invalid: true, notice: "failed" });
      return false;
    }
    try {
      result = await this.remote.save(candidate, current.revision);
    } catch (error) {
      if (this.disposed) return false;
      this.publish({ saving: false, saveError: errorMessage(error, "save failed"), notice: "failed" });
      return false;
    }
    if (this.disposed) return false;
    if (!result?.ok) {
      const message = remoteFailure(result, "save failed");
      const conflict = String(result.error?.code ?? "").includes("conflict");
      this.publish({ saving: false, saveError: message, conflict, notice: conflict ? "conflict" : "failed" });
      return false;
    }
    if (result.value?.ok === false || Array.isArray(result.value?.errors) && result.value.errors.length) {
      const errors = errorsByPath(result.value.errors);
      this.publish({
        saving: false,
        errors,
        invalid: true,
        saveError: Object.keys(errors).length ? null : "save failed",
        notice: "failed"
      });
      return false;
    }
    const savedConfig = result.value?.config && typeof result.value.config === "object" && !Array.isArray(result.value.config) ? cloneValue(result.value.config) : cloneValue(candidate);
    this.publish({
      saving: false,
      config: cloneValue(savedConfig),
      draft: cloneValue(savedConfig),
      jsonText: Object.fromEntries(JSON_FIELDS.map((field) => [pathKey(field.path), jsonTextFor(getPath(savedConfig, field.path))])),
      revision: typeof result.value?.revision === "string" ? result.value.revision : current.revision,
      dirty: false,
      invalid: false,
      errors: {},
      conflict: false,
      mergeBlockedPaths: [],
      saveError: null,
      notice: "saved",
      requiresRemount: result.value?.requiresRemount === true
    });
    return true;
  }
};

// src/client/configAccess.js
function createConfigAccessStore() {
  let value = null;
  const listeners2 = /* @__PURE__ */ new Set();
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners2.add(listener);
      return () => listeners2.delete(listener);
    },
    set(next) {
      value = next;
      for (const listener of listeners2) listener();
    }
  };
}
function useConfigAccess(store) {
  const [value, setValue] = (0, import_react8.useState)(() => store.getSnapshot());
  (0, import_react8.useEffect)(() => {
    setValue(store.getSnapshot());
    return store.subscribe(() => setValue(store.getSnapshot()));
  }, [store]);
  return value;
}

// src/client/config.jsx
var import_react10 = require("react");

// src/client/SetupGuide.jsx
var import_react9 = require("react");
var import_jsx_runtime6 = require("react/jsx-runtime");
function autoSetupErrorKey(code) {
  if (code === "ikConfig/run-active") return "setup.autoError.runActive";
  if (code === "ikConfig/conflict") return "setup.autoError.conflict";
  if (code === "ikConfig/save-in-progress") return "setup.autoError.busy";
  if (code === "ikConfig/permission-denied") return "setup.autoError.permission";
  if (code === "ikConfig/database-incompatible") return "setup.autoError.incompatible";
  if (code === "ikConfig/workspace-missing") return "setup.autoError.workspace";
  return "setup.autoError.failed";
}
function AutoSetupAction({ remote, onDone, t, status }) {
  const [running, setRunning] = (0, import_react9.useState)(false);
  const [failed, setFailed] = (0, import_react9.useState)(false);
  const hostRunning = status?.status === "running";
  const busy = running || hostRunning;
  const run = async () => {
    if (busy || typeof remote?.autoSetup !== "function") return;
    setRunning(true);
    setFailed(false);
    try {
      const result = await remote.autoSetup();
      if (result?.ok !== true || result.value?.ok === false) throw new Error("auto setup failed");
      onDone?.(result.value);
    } catch {
      setFailed(true);
      onDone?.();
    } finally {
      setRunning(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-auto-setup-action", children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Btn, { type: "button", disabled: busy || typeof remote?.autoSetup !== "function", onClick: run, children: busy ? t("setup.autoRunning") : t("setup.autoButton") }),
    failed && status?.status !== "error" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "ik-field-error", role: "alert", children: t("setup.autoFailed") }) : null,
    typeof remote?.autoSetup !== "function" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "ik-field-hint", children: t("setup.autoUnavailable") }) : null
  ] });
}
function AutoSetupPanel({ configAccess, onSaved, onOpenPanel, t }) {
  const [state, reload] = useJson("/api/ik/status");
  const reloadRef = (0, import_react9.useRef)(reload);
  reloadRef.current = reload;
  const configured = state.data?.configured === true;
  const autoSetup = state.data?.autoSetup;
  const [attempts, setAttempts] = (0, import_react9.useState)(0);
  (0, import_react9.useEffect)(() => {
    if (state.loading || state.error || configured || autoSetup?.status === "error" || attempts >= 20) return void 0;
    const timer = setTimeout(() => {
      setAttempts((value) => value + 1);
      reloadRef.current();
    }, 1e3);
    return () => clearTimeout(timer);
  }, [state.loading, state.error, configured, autoSetup?.status, attempts]);
  if (state.loading) return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "ik-settings-card", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Skeleton, { rows: 2 }) });
  if (state.error) return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "ik-settings-card", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) });
  if (configured) {
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("section", { className: "ik-settings-card ik-auto-setup-ready", "data-ik": "auto-setup-ready", role: "status", "aria-live": "polite", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-settings-cardhead", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h2", { className: "ik-config-group-title", children: t("setup.readyTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Chip, { tone: "success", children: t("settings.configured") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "ik-setup-copy", children: t("setup.connectedDetail", { workspace: state.data?.workspaceId }) }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-form-footer", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Btn, { ghost: true, onClick: reload, children: t("setup.recheck") }),
        onOpenPanel ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Btn, { onClick: onOpenPanel, children: t("settings.openPanel") }) : null
      ] })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("section", { className: "ik-settings-card ik-auto-setup", "data-ik": "auto-setup", children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-settings-cardhead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h2", { className: "ik-config-group-title", children: t("setup.autoTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Chip, { tone: "warn", children: t("settings.unconfigured") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "ik-setup-copy", children: t("setup.autoBody") }),
    autoSetup?.status === "error" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-form-alert ik-form-alert-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: t(autoSetupErrorKey(autoSetup.code)) }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: t("setup.autoError.hint") })
    ] }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "ik-field-hint", role: "status", children: autoSetup?.status === "running" ? t("setup.autoRunning") : autoSetup?.status === "error" ? t("setup.autoError.hint") : attempts < 20 ? t("setup.autoWaiting") : t("setup.autoTimeout") }),
    autoSetup?.status === "error" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(AutoSetupAction, { remote: configAccess?.industryConfig, onDone: () => {
      reload();
      onSaved?.();
    }, status: autoSetup, t }) : null
  ] });
}

// src/client/config.jsx
var import_jsx_runtime7 = require("react/jsx-runtime");
function useModel(model) {
  const [state, setState] = (0, import_react10.useState)(() => model.getState());
  (0, import_react10.useEffect)(() => {
    setState(model.getState());
    const unsubscribe = model.subscribe(() => setState(model.getState()));
    model.start();
    return () => {
      unsubscribe();
      model.dispose();
    };
  }, [model]);
  return state;
}
function useConfigData() {
  const [status, reloadStatus] = useJson("/api/ik/status");
  const configured = status.data?.configured === true;
  const [releases, reloadReleases] = useJson("/api/ik/releases", { enabled: configured });
  const refresh = () => {
    reloadStatus();
    reloadReleases();
  };
  return { status, releases, refresh };
}
function fieldErrors(state, key) {
  return Object.entries(state.errors).filter(([path]) => path === key || path.startsWith(`${key}.`)).map(([, message]) => message);
}
function displayFieldErrors(errors, t, field) {
  const keys = {
    invalidJson: "config.invalid.json",
    expectedArray: "config.invalid.jsonArray",
    expectedObject: "config.invalid.jsonObject",
    numberRequired: "config.invalid.numberRequired"
  };
  return errors.map((error) => {
    if (error === "numberRange") return t("config.invalid.numberRange", { min: field.min, max: field.max });
    return keys[error] ? t(keys[error]) : error;
  }).join("; ");
}
function describedBy(...ids) {
  return ids.filter(Boolean).join(" ") || void 0;
}
function releaseOptions(state, releases) {
  const values = [];
  for (const release of Array.isArray(releases) ? releases : []) {
    const value = typeof release === "string" ? release : release?.releaseId;
    if (typeof value === "string" && value && !values.includes(value)) values.push(value);
  }
  for (const value of [state.fields.releaseId.savedText, state.fields.releaseId.text]) {
    if (value && !values.includes(value)) values.push(value);
  }
  return values;
}
function ConfigFormPanel({ model, releases, releasesError, onSaved, t }) {
  const state = useModel(model);
  const uid = (0, import_react10.useId)().replace(/:/g, "");
  const alertRef = (0, import_react10.useRef)(null);
  const releaseId = `${uid}-release`;
  const limitId = `${uid}-limit`;
  const limitErrorId = `${uid}-limit-error`;
  const releaseHintId = `${uid}-release-hint`;
  const limitHintId = `${uid}-limit-hint`;
  const disabled = state.status !== "ready" || !state.writable || state.saving;
  const canSave = state.dirty && !state.invalid && !state.saving && !state.conflict && state.status === "ready" && state.writable;
  (0, import_react10.useEffect)(() => {
    if (state.conflict || state.saveError) alertRef.current?.focus();
  }, [state.conflict, state.saveError]);
  const save = async (event) => {
    event.preventDefault();
    if (await model.save()) onSaved?.();
  };
  const notice = state.notice === "saving" ? t("config.saving") : state.notice === "saved" ? t("config.saved") : state.notice === "conflict" ? t("config.conflict") : state.notice === "failed" ? t("config.saveFailed") : "";
  if (state.status === "loading") {
    return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-settings-card", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Skeleton, { rows: 3 }) });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("form", { className: "ik-settings-card ik-config-form", onSubmit: save, "aria-busy": state.saving, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-settings-cardhead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.volatile.heading") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-spacer" }),
      state.dirty ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Chip, { tone: "brand", children: t("config.dirty") }) : null,
      !state.writable && state.status === "ready" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Chip, { tone: "warn", children: t("config.readOnly") }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { className: "ik-field-hint", children: t("config.volatile.description") }),
    state.status === "unavailable" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-alert", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: t("config.unavailable") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.unavailableHint") })
    ] }) : null,
    state.status === "ready" && !state.writable ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-alert", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: t("config.readOnly") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.readOnlyHint") })
    ] }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-field", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-labelrow", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("label", { htmlFor: releaseId, children: t("config.release.label") }),
          state.fields.releaseId.overridden ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Chip, { tone: "brand", children: t("config.overridden") }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Chip, { children: t("config.inherited") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-spacer" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            Btn,
            {
              type: "button",
              ghost: true,
              className: "ik-config-reset",
              disabled: disabled || !state.fields.releaseId.overridden,
              onClick: () => model.resetField(["releaseId"]),
              children: t("config.reset")
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
          "select",
          {
            id: releaseId,
            className: "ik-select ik-config-control",
            value: state.fields.releaseId.text,
            disabled,
            "aria-invalid": "false",
            "aria-describedby": releaseHintId,
            onChange: (event) => model.setField(["releaseId"], event.target.value),
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: "", children: t("config.release.follow") }),
              releaseOptions(state, releases).map((value) => /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value, children: value }, value))
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { id: releaseHintId, className: "ik-field-hint", children: t("config.release.hint") }),
        releasesError ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-field-hint", children: t("config.releasesFailed") }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-field", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-labelrow", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("label", { htmlFor: limitId, children: t("config.limit.label") }),
          state.fields.defaultLimit.overridden ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Chip, { tone: "brand", children: t("config.overridden") }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Chip, { children: t("config.inherited") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-spacer" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            Btn,
            {
              type: "button",
              ghost: true,
              className: "ik-config-reset",
              disabled: disabled || !state.fields.defaultLimit.overridden,
              onClick: () => model.resetField(["search", "defaultLimit"]),
              children: t("config.reset")
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-number", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "input",
            {
              id: limitId,
              className: "ik-input ik-config-control",
              type: "number",
              inputMode: "numeric",
              min: 1,
              max: 50,
              step: 1,
              value: state.fields.defaultLimit.text,
              disabled,
              "aria-invalid": Boolean(state.fields.defaultLimit.error),
              "aria-describedby": describedBy(limitHintId, state.fields.defaultLimit.error ? limitErrorId : null),
              onChange: (event) => model.setField(["search", "defaultLimit"], event.target.value)
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-field-hint", children: t("config.limit.unit") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { id: limitHintId, className: "ik-field-hint", children: t("config.limit.hint") }),
        state.fields.defaultLimit.error ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { id: limitErrorId, className: "ik-field-error", children: state.fields.defaultLimit.error === "required" ? t("config.invalid.limitRequired") : t("config.invalid.limitRange") }) : null
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-sr-only", "aria-live": "polite", children: notice }),
    state.notice === "saved" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-success", role: "status", children: notice }) : null,
    state.conflict || state.saveError ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
      "div",
      {
        ref: alertRef,
        className: "ik-form-alert ik-form-alert-error",
        role: "alert",
        tabIndex: -1,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: state.conflict ? t("config.conflict") : t("config.saveFailed") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: state.conflict ? t("config.conflictHint") : t("config.saveFailedDetail") }),
          state.conflict ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-actions", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", onClick: () => model.discard(), children: t("config.viewLatest") }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", onClick: () => model.retryLatest(), children: t("config.retryLatest") }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", ghost: true, onClick: () => model.discard(), children: t("config.discardDraft") })
          ] }) : null,
          !state.conflict && state.saveError && state.saveError !== "rejected" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-mono", children: state.saveError }) : null
        ]
      }
    ) : null,
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-footer", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", ghost: true, disabled: !state.dirty || state.saving, onClick: () => model.discard(), children: t("config.discard") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "submit", disabled: !canSave, children: state.saving ? t("config.saving") : t("config.save") })
    ] })
  ] });
}
var ADVANCED_GROUPS = [
  { key: "instance", fields: ["mode", "autoSetup", "dbPath", "workspaceId"] },
  { key: "research", fields: ["workflow", "runId", "sessionId", "workspaceDir", "sources"] },
  { key: "workflow", fields: ["visualModel", "doclingDir", "compileScope", "discovery"] },
  {
    key: "search",
    fields: [
      "autoSelectProvider",
      "metasoEnabled",
      "metasoApiKey",
      "metasoBaseUrl",
      "metasoCount",
      "metasoTimeoutMs",
      "tavilyEnabled",
      "tavilyApiKey",
      "tavilyBaseUrl",
      "tavilyCount",
      "tavilySearchDepth",
      "tavilyTopic",
      "tavilyTimeoutMs"
    ]
  },
  { key: "pipeline", fields: ["groundedNarratives", "segmentedExtraction", "skipLegacyFreeExtraction", "useDocumentProfile", "diagramRelations", "maxSchemaRepairRetries", "agentMs", "planMs", "compileMs", "verifyMs", "screenMs"] }
];
function AdvancedField({ field, state, model, uid, t }) {
  const id = `${uid}-${field.key}`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const value = getPath(state.draft, field.path);
  const errors = fieldErrors(state, pathKey(field.path));
  const error = displayFieldErrors(errors, t, field);
  const disabled = state.status !== "ready" || !state.writable || state.saving || state.loading;
  const hint = field.kind === "json" ? t("config.advanced.jsonHint", { empty: field.shape === "array" ? "[]" : "null" }) : t(`config.hint.${field.key}`);
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: `ik-config-field${field.kind === "json" ? " ik-config-field-wide" : ""}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-labelrow", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("label", { htmlFor: field.kind === "boolean" ? void 0 : id, children: t(`config.field.${field.key}`) }),
      field.kind === "boolean" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-field-hint", children: value === true ? t("common.enabled") : t("common.disabled") }) : null
    ] }),
    field.kind === "text" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "input",
      {
        id,
        className: "ik-input ik-config-control",
        type: "text",
        value: value ?? "",
        disabled,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy(hintId, error ? errorId : null),
        onChange: (event) => model.setField(field.path, field.nullable && event.target.value === "" ? null : event.target.value)
      }
    ) : null,
    field.kind === "password" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "input",
      {
        id,
        className: "ik-input ik-config-control",
        type: "password",
        autoComplete: "new-password",
        spellCheck: false,
        value: value ?? "",
        disabled,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy(hintId, error ? errorId : null),
        onChange: (event) => model.setField(field.path, event.target.value)
      }
    ) : null,
    field.kind === "readonly" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "input",
      {
        id,
        className: "ik-input ik-config-control ik-config-readonly",
        type: "text",
        value: value ?? "",
        readOnly: true,
        "aria-readonly": "true",
        "aria-describedby": hintId
      }
    ) : null,
    field.kind === "number" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "input",
      {
        id,
        className: "ik-input ik-config-control",
        type: "number",
        inputMode: "numeric",
        min: field.min,
        max: field.max,
        step: 1,
        value: value ?? "",
        disabled,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy(hintId, error ? errorId : null),
        onChange: (event) => model.setField(field.path, event.target.value)
      }
    ) : null,
    field.kind === "select" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
      "select",
      {
        id,
        className: "ik-select ik-config-control",
        value: value ?? "",
        disabled,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy(hintId, error ? errorId : null),
        onChange: (event) => model.setField(field.path, (field.nullable || field.omitWhenEmpty) && event.target.value === "" ? null : event.target.value),
        children: [
          field.nullable || field.omitWhenEmpty ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: "", children: t("config.field.notSet") }) : null,
          field.options.map((option) => /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: option, children: option }, option))
        ]
      }
    ) : null,
    field.kind === "json" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "textarea",
      {
        id,
        className: "ik-textarea ik-config-control",
        value: state.jsonText[pathKey(field.path)] ?? "",
        disabled,
        spellCheck: false,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy(hintId, error ? errorId : null),
        onChange: (event) => model.setJsonField(field.path, event.target.value)
      }
    ) : null,
    field.kind === "boolean" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "button",
      {
        id,
        type: "button",
        role: "switch",
        className: "ik-switch",
        "aria-checked": value === true,
        "aria-invalid": Boolean(error),
        "aria-label": t(`config.field.${field.key}`),
        "aria-describedby": describedBy(hintId, error ? errorId : null),
        disabled,
        onClick: () => model.setField(field.path, value !== true)
      }
    ) : null,
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { id: hintId, className: "ik-field-hint", children: hint }),
    error ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { id: errorId, className: "ik-field-error", children: error }) : null
  ] });
}
function SearchProbe({ model, state, t, disabled }) {
  const probeId = `${(0, import_react10.useId)().replace(/:/g, "")}-probe`;
  const [query, setQuery] = (0, import_react10.useState)("");
  const [running, setRunning] = (0, import_react10.useState)(false);
  const [result, setResult] = (0, import_react10.useState)(null);
  const [failed, setFailed] = (0, import_react10.useState)(false);
  const canProbe = !disabled && typeof model.remote?.testSearchEngine === "function";
  const run = async () => {
    if (running || disabled) return;
    setRunning(true);
    setFailed(false);
    setResult(null);
    try {
      const response = await model.remote.testSearchEngine({
        search: state.draft?.search ?? {},
        query: query.trim() || void 0
      });
      if (!response || typeof response.ok !== "boolean") throw new Error("bad probe response");
      setResult(response);
    } catch {
      setFailed(true);
    } finally {
      setRunning(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-field ik-config-field-wide", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-config-labelrow", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("label", { htmlFor: probeId, children: t("config.search.probeTitle") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        "input",
        {
          id: probeId,
          className: "ik-input",
          type: "text",
          value: query,
          placeholder: t("config.search.probePlaceholder"),
          disabled: disabled || running,
          onChange: (event) => setQuery(event.target.value)
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", ghost: true, disabled: !canProbe || running, onClick: run, children: running ? t("config.search.probeRunning") : t("config.search.probeRun") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-field-hint", children: t("config.search.probeHint") }),
    failed ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-field-error", children: t("config.search.probeFailed") }) : null,
    result ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-field-hint", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { children: t("config.search.probeQuery", { query: result.query }) }),
      result.error && !result.engines?.length ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { children: result.error.message }) : null,
      (result.engines ?? []).map((row) => /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-mono", children: [
        row.engine,
        " · ",
        row.ok ? t("config.search.probeOk", { count: row.count, ms: row.ms }) : t("config.search.probeError", { code: row.error?.code ?? "ENGINE_UNAVAILABLE" }),
        row.ok && row.samples?.length ? ` · ${row.samples.map((sample) => sample.title ?? sample.url).filter(Boolean).slice(0, 2).join(" / ")}` : ""
      ] }, row.engine))
    ] }) : null
  ] });
}
function AdvancedConfigPanel({ model, onSaved, t }) {
  const state = useModel(model);
  const uid = (0, import_react10.useId)().replace(/:/g, "");
  const alertRef = (0, import_react10.useRef)(null);
  const [initPath, setInitPath] = (0, import_react10.useState)("");
  const [initWorkspaceId, setInitWorkspaceId] = (0, import_react10.useState)("workspace:default");
  const [initializing, setInitializing] = (0, import_react10.useState)(false);
  const [initError, setInitError] = (0, import_react10.useState)(false);
  const [initNotice, setInitNotice] = (0, import_react10.useState)(false);
  const initPathId = `${uid}-new-db-path`;
  const initWorkspaceIdId = `${uid}-new-workspace-id`;
  const controlsDisabled = state.status !== "ready" || !state.writable || state.saving || state.loading;
  const canSave = state.dirty && !state.invalid && !state.saving && !state.conflict && state.status === "ready" && state.writable && state.activeRuns === 0;
  const generalErrors = fieldErrors(state, "$");
  const createWorkspace = async () => {
    if (initializing || controlsDisabled || !initPath.trim() || !initWorkspaceId.trim()) return;
    setInitializing(true);
    setInitError(false);
    setInitNotice(false);
    try {
      const result = await model.remote.initializeWorkspace({ dbPath: initPath.trim(), workspaceId: initWorkspaceId.trim() });
      if (result?.ok !== true) throw new Error("initialize failed");
      model.setField(["dbPath"], result.dbPath);
      model.setField(["workspaceId"], result.workspaceId);
      setInitNotice(true);
    } catch {
      setInitError(true);
    } finally {
      setInitializing(false);
    }
  };
  (0, import_react10.useEffect)(() => {
    if (state.saveError || state.conflict || generalErrors.length) alertRef.current?.focus();
  }, [state.saveError, state.conflict, generalErrors.length]);
  const save = async () => {
    if (await model.save()) onSaved?.();
  };
  const notice = state.notice === "saving" ? t("config.advanced.validating") : state.notice === "saved" ? state.requiresRemount ? t("config.advanced.remount") : t("config.advanced.saved") : state.notice === "conflict" ? t("config.advanced.conflict") : state.notice === "failed" ? t("config.advanced.failed") : "";
  if (state.status === "unavailable") {
    return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-settings-cardhead", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.advanced.heading") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-alert", role: "status", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: t("config.advanced.unavailable") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.advanced.description") })
      ] })
    ] });
  }
  if ((state.status === "loading" || state.status === "error") && !state.config) {
    return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-settings-cardhead", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.advanced.heading") }) }),
      state.status === "loading" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Skeleton, { rows: 4 }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-alert ik-form-alert-error", role: "alert", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: t("config.advanced.loadFailed") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: state.loadError }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", onClick: () => model.load(), children: t("config.advanced.retryLoad") })
      ] })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings-card ik-config-form", "aria-busy": state.saving || state.loading, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-settings-cardhead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.advanced.heading") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Chip, { tone: state.dirty ? "brand" : void 0, children: state.dirty ? t("config.advanced.dirty") : t("config.advanced.clean") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(Chip, { tone: state.activeRuns > 0 ? "warn" : void 0, children: [
        t("config.advanced.activeRunsLabel"),
        ": ",
        state.activeRuns
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { className: "ik-field-hint", children: t("config.advanced.description") }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-warn", role: "note", children: t("config.advanced.warning") }),
    state.activeRuns > 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-warn", role: "status", children: t("config.advanced.activeRuns", { count: state.activeRuns }) }) : null,
    !state.writable ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-alert", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: t("config.readOnly") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.advanced.readOnly") })
    ] }) : null,
    state.loadError && state.loadError !== "mergeBlocked" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-alert ik-form-alert-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: state.loadError }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", onClick: () => model.load(), children: t("config.advanced.retryLoad") })
    ] }) : null,
    !state.draft?.dbPath ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings-card ik-workspace-create", "aria-labelledby": `${uid}-create-title`, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-settings-cardhead", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("h3", { id: `${uid}-create-title`, className: "ik-config-group-title", children: t("setup.createWorkspace") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { className: "ik-field-hint", children: t("setup.createHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-grid", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-field ik-config-field-wide", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("label", { htmlFor: initPathId, children: t("setup.createPath") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "input",
            {
              id: initPathId,
              className: "ik-input ik-config-control",
              type: "text",
              value: initPath,
              disabled: controlsDisabled || initializing,
              "aria-describedby": `${uid}-create-hint`,
              onChange: (event) => setInitPath(event.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("label", { htmlFor: initWorkspaceIdId, children: t("setup.createWorkspaceId") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "input",
            {
              id: initWorkspaceIdId,
              className: "ik-input ik-config-control",
              type: "text",
              value: initWorkspaceId,
              disabled: controlsDisabled || initializing,
              onChange: (event) => setInitWorkspaceId(event.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-config-field ik-config-create-action", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          Btn,
          {
            type: "button",
            disabled: controlsDisabled || initializing || !initPath.trim() || !initWorkspaceId.trim(),
            onClick: createWorkspace,
            children: initializing ? t("setup.creating") : t("setup.createWorkspace")
          }
        ) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { id: `${uid}-create-hint`, className: "ik-field-hint", children: t("setup.createHint") }),
      initError ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-error", role: "alert", children: t("setup.createFailed") }) : null
    ] }) : null,
    initNotice ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-success", role: "status", children: t("setup.created") }) : null,
    ADVANCED_GROUPS.map((group) => /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-group", role: "group", "aria-labelledby": `${uid}-group-${group.key}`, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-grouphead", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("h3", { id: `${uid}-group-${group.key}`, className: "ik-config-group-title", children: t(`config.group.${group.key}`) }),
        group.key === "research" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          Btn,
          {
            type: "button",
            ghost: true,
            disabled: controlsDisabled,
            onClick: () => model.setResearchEnabled(!state.draft?.research),
            children: state.draft?.research ? t("config.research.disable") : t("config.research.enable")
          }
        ) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-config-grid", children: ADVANCED_FIELDS.filter((field) => group.fields.includes(field.key)).map((field) => /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(AdvancedField, { field, state, model, uid, t }, field.key)) }),
      group.key === "search" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(import_jsx_runtime7.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-warn", role: "note", children: t("config.search.providerHint") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SearchProbe, { model, state, t, disabled: controlsDisabled })
      ] }) : null
    ] }, group.key)),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-sr-only", "aria-live": "polite", children: notice }),
    state.conflict || state.saveError || generalErrors.length ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
      "div",
      {
        ref: alertRef,
        className: "ik-form-alert ik-form-alert-error",
        role: "alert",
        tabIndex: -1,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: state.conflict ? t("config.advanced.conflict") : t("config.advanced.failed") }),
          state.mergeBlockedPaths.length ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.advanced.mergeBlocked") }) : null,
          generalErrors.length ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: generalErrors.join("; ") }) : null,
          state.saveError ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: state.saveError }) : null,
          state.conflict ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-actions", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", onClick: () => model.reloadLatest(), children: t("config.advanced.reload") }),
            state.mergeBlockedPaths.length ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", disabled: state.saving || state.loading, onClick: () => model.restoreBlockedSections(), children: t("config.advanced.restoreSections") }) : null,
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", disabled: Boolean(state.mergeBlockedPaths.length), onClick: () => model.retryLatest(), children: t("config.advanced.retry") }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", ghost: true, onClick: () => model.discard(), children: t("config.advanced.discard") })
          ] }) : null
        ]
      }
    ) : null,
    state.notice === "saved" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-success", role: "status", children: notice }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-footer", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", ghost: true, disabled: !state.dirty || state.saving, onClick: () => model.discard(), children: t("config.discard") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", disabled: state.saving || state.loading, onClick: () => model.reloadLatest(), children: t("config.advanced.reload") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", disabled: !canSave, onClick: save, children: state.saving ? t("config.advanced.validating") : t("config.advanced.validateSave") })
    ] })
  ] });
}
function SearchEnginePanel({ model, onSaved, t }) {
  const state = useModel(model);
  const uid = (0, import_react10.useId)().replace(/:/g, "");
  const controlsDisabled = state.status !== "ready" || !state.writable || state.saving || state.loading;
  const canSave = state.dirty && !state.invalid && !state.saving && !state.conflict && state.status === "ready" && state.writable && state.activeRuns === 0;
  const save = async () => {
    if (await model.save()) onSaved?.();
  };
  if (state.status === "unavailable") {
    return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-settings-cardhead", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.group.search") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert", role: "status", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: t("config.advanced.unavailable") }) })
    ] });
  }
  if ((state.status === "loading" || state.status === "error") && !state.config) {
    return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-settings-cardhead", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.group.search") }) }),
      state.status === "loading" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Skeleton, { rows: 3 }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-alert ik-form-alert-error", role: "alert", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: t("config.advanced.loadFailed") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", onClick: () => model.load(), children: t("config.advanced.retryLoad") })
      ] })
    ] });
  }
  const fields = ADVANCED_FIELDS.filter((field) => ADVANCED_GROUPS.find((group) => group.key === "search").fields.includes(field.key));
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings-card", "aria-busy": state.saving || state.loading, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-settings-cardhead", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("config.group.search") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-config-grid", children: fields.map((field) => /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(AdvancedField, { field, state, model, uid, t }, field.key)) }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-warn", role: "note", children: t("config.search.providerHint") }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SearchProbe, { model, state, t, disabled: controlsDisabled }),
    state.conflict || state.saveError ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-alert ik-form-alert-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: state.conflict ? t("config.advanced.conflict") : t("config.advanced.failed") }),
      state.conflict ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", onClick: () => model.reloadLatest(), children: t("config.advanced.reload") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", disabled: state.saving || state.loading, onClick: () => model.retryLatest(), children: t("config.advanced.retry") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", ghost: true, onClick: () => model.discard(), children: t("config.advanced.discard") })
      ] }) : null
    ] }) : null,
    state.notice === "saved" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-form-alert ik-form-alert-success", role: "status", children: t("config.advanced.saved") }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-form-footer", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", ghost: true, disabled: !state.dirty || state.saving, onClick: () => model.discard(), children: t("config.discard") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { type: "button", disabled: !canSave, onClick: save, children: state.saving ? t("config.advanced.validating") : t("config.advanced.validateSave") })
    ] })
  ] });
}
function CommonConfigPanel({ configAccess, releases, releasesError, onSaved, t }) {
  const configForms = configAccess?.configForms;
  const scope = (0, import_react10.useMemo)(() => {
    try {
      return typeof configForms?.get === "function" ? configForms.get(CONFIG_NAMESPACE) : null;
    } catch {
      return null;
    }
  }, [configForms]);
  const remote = configAccess?.industryConfig ?? null;
  const volatileModel = (0, import_react10.useMemo)(() => new ConfigFormModel(scope), [scope]);
  const advancedModel = (0, import_react10.useMemo)(() => new AdvancedConfigModel(remote), [remote]);
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-surface", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(ConfigFormPanel, { model: volatileModel, releases, releasesError, onSaved, t }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SearchEnginePanel, { model: advancedModel, onSaved, t })
  ] });
}
function ConfigSurface({ configAccess, releases, releasesError, onSaved, onOpenPanel, t }) {
  const configForms = configAccess?.configForms;
  const scope = (0, import_react10.useMemo)(() => {
    try {
      return typeof configForms?.get === "function" ? configForms.get(CONFIG_NAMESPACE) : null;
    } catch {
      return null;
    }
  }, [configForms]);
  const remote = configAccess?.industryConfig ?? null;
  const volatileModel = (0, import_react10.useMemo)(() => new ConfigFormModel(scope), [scope]);
  const advancedModel = (0, import_react10.useMemo)(() => new AdvancedConfigModel(remote), [remote]);
  const [advancedOpen, setAdvancedOpen] = (0, import_react10.useState)(false);
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-surface", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("header", { className: "ik-config-heading", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("h3", { className: "ik-settings-title", children: t("config.heading") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { className: "ik-field-hint", children: t("config.description") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(AutoSetupPanel, { configAccess, onSaved, onOpenPanel, t }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("details", { className: "ik-config-disclosure", onToggle: (event) => setAdvancedOpen(event.currentTarget.open), children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("summary", { children: t("config.advanced.disclosure") }),
      advancedOpen ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-config-disclosure-body", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(AdvancedConfigPanel, { model: advancedModel, onSaved, t }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          ConfigFormPanel,
          {
            model: volatileModel,
            releases,
            releasesError,
            onSaved,
            t
          }
        )
      ] }) : null
    ] })
  ] });
}
function PluginBundleConfigPage({ configAccessStore, t }) {
  const configAccess = useConfigAccess(configAccessStore);
  const { status, releases, refresh } = useConfigData();
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings ik-config-row", "data-ik": "plugin-bundle-config", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      ConfigSurface,
      {
        configAccess,
        releases: releases.data?.releases,
        releasesError: releases.error,
        onSaved: refresh,
        t
      }
    ),
    status.error ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-field-hint", children: t("settings.statusRefreshFailed") }) : null
  ] });
}
function PluginRowConfigPage({ view, openConfiguration, t }) {
  if (view === "summary") return t("config.rowSummary");
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-settings ik-config-row", "data-ik": "plugin-row-config", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { className: "ik-field-hint", children: t("config.rowSummary") }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { onClick: openConfiguration, children: t("settings.openConfiguration") })
  ] });
}

// src/client/Panel.jsx
var import_react15 = require("react");

// src/client/panelModel.js
var OPEN_FAILED = /* @__PURE__ */ new Set(["unreachable", "forbidden"]);
var PARSE_FAILED = /* @__PURE__ */ new Set(["parse_failed", "pdf_parser_unavailable"]);
function claimTypeLabelKey(type) {
  if (type === "descriptive") return "claimType.descriptive";
  if (type === "prescriptive") return "claimType.prescriptive";
  if (type === "definition") return "claimType.definition";
  return "claim.type";
}
function entityTypeLabelKey(type) {
  const map = {
    Enterprise: "entityType.Enterprise",
    OrganizationUnit: "entityType.OrganizationUnit",
    Position: "entityType.Position",
    Metric: "entityType.Metric",
    Control: "entityType.Control",
    ManagementPattern: "entityType.ManagementPattern",
    PracticeCase: "entityType.PracticeCase"
  };
  return map[type] ?? "entityType.other";
}
function dispositionLabelKey(value) {
  if (value === "admitted") return "disposition.admitted";
  if (value === "unverified_quote") return "disposition.unverified_quote";
  if (value === "rejected") return "disposition.rejected";
  return "disposition.other";
}
function outcomeLabelKey(value) {
  if (value === "supported") return "outcome.supported";
  if (value === "contradicted") return "outcome.contradicted";
  if (value === "insufficient") return "outcome.insufficient";
  return "outcome.other";
}
function runStateLabelKey(state) {
  if (state === "awaiting_review") return "runState.awaiting_review";
  if (state === "completed") return "runState.completed";
  if (state === "failed") return "runState.failed";
  if (state === "created") return "runState.created";
  return "runState.other";
}
function pendingBlocker(claim) {
  const evidence = claim.evidences?.[0] ?? {};
  const fetchStatus = evidence.fetchStatus ?? evidence.locator?.fetchStatus;
  const quoteVerified = evidence.quoteVerified ?? evidence.locator?.quoteVerified;
  if (claim.decision?.outcome === "supported") return "supported";
  if (OPEN_FAILED.has(fetchStatus)) return "open";
  if (PARSE_FAILED.has(fetchStatus)) return "parse";
  if (quoteVerified === false) return "quote";
  return "other";
}
var PENDING_GROUP_ORDER = ["open", "parse", "quote", "supported", "other"];
function groupPending(claims) {
  const groups = new Map(PENDING_GROUP_ORDER.map((key) => [key, []]));
  for (const claim of claims) groups.get(pendingBlocker(claim)).push(claim);
  return PENDING_GROUP_ORDER.map((key) => ({ key, claims: groups.get(key) })).filter((group) => group.claims.length > 0);
}
function releaseVersion(release) {
  return release?.seq == null ? "—" : `v${release.seq}`;
}

// src/client/DeliverablesTab.jsx
var import_jsx_runtime8 = require("react/jsx-runtime");
function DeliverablesTab({ t, releases, reloadToken, onOpen }) {
  const [state, reload] = useJson("/api/ik/deliverables", { token: reloadToken });
  if (state.loading) return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Skeleton, { rows: 4 }) });
  if (state.error) return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) });
  const items = state.data?.deliverables ?? [];
  if (items.length === 0) return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Empty, { title: t("overview.noDeliverables"), detail: t("overview.noDeliverablesHint") }) });
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "ik-scroll", children: items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("section", { className: "ik-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "ik-deliverable-title", onClick: () => onOpen?.(item), children: item.title }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "ik-detail-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Chip, { children: t("overview.deliverableVersion", { version: item.version }) }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Chip, { tone: item.status === "final" ? "success" : "warn", children: item.status === "final" ? t("overview.final") : t("overview.draft") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Chip, { tone: item.audience === "client_ready" ? "success" : void 0, children: item.audience === "client_ready" ? t("deliverable.clientReady") : t("deliverable.internalDraft") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Chip, { children: t("overview.deliverableClaims", { count: item.claimCount }) }),
      item.needsUpdate ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Chip, { tone: "danger", children: t("deliverable.needsUpdate", { count: item.staleRefCount ?? 0 }) }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Chip, { children: item.releaseId ? t("overview.basedOn", { version: releaseVersion(releases.find((release) => release.releaseId === item.releaseId)) }) : t("overview.unbound") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("dl", { className: "ik-kv", children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dt", { children: t("overview.updated") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dd", { children: formatTime(item.updatedAt) }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dt", { children: t("overview.sourceFile") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "ik-mono", children: item.sourcePath }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Btn, { ghost: true, onClick: () => onOpen?.(item), children: t("deliverable.openPreview") })
  ] }, item.deliverableId)) });
}

// src/client/DeliverableTab.jsx
var import_jsx_runtime9 = require("react/jsx-runtime");
function DeliverableTab({ t, params, onBack }) {
  const deliverableId = typeof params?.deliverableId === "string" ? params.deliverableId : "";
  const version = Number(params?.version);
  const query = version > 0 ? `?version=${encodeURIComponent(version)}` : "";
  const [state, reload] = useJson(`/api/ik/deliverables/${encodeURIComponent(deliverableId)}${query}`, { enabled: Boolean(deliverableId) });
  if (!deliverableId) return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(ErrorBox, { error: t("deliverable.previewMissing"), onRetry: reload, t }) });
  if (state.loading) return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Skeleton, { rows: 8 }) });
  if (state.error) return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) });
  const item = state.data;
  if (!item) return null;
  const staleReasonLabel = (ref) => {
    if (ref.reason === "claim_revoked") return t("deliverable.staleReasonRevoked");
    if (ref.reason === "claim_revised") return t("deliverable.staleReasonRevised", { cited: ref.citedRevision, current: ref.currentRevision });
    if (ref.reason === "rule_superseded") return t("deliverable.staleReasonRuleSuperseded");
    return t("deliverable.staleReasonChanged");
  };
  return /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "ik-scroll ik-deliverable-preview", "data-ik": "deliverable-preview", children: [
    /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Btn, { ghost: true, onClick: onBack, children: t("deliverable.backToList") }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("h2", { className: "ik-section-title", children: item.title }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "ik-detail-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Chip, { children: t("overview.deliverableVersion", { version: item.version }) }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Chip, { tone: item.status === "final" ? "success" : "warn", children: item.status === "final" ? t("overview.final") : t("overview.draft") }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Chip, { tone: item.audience === "client_ready" ? "success" : void 0, children: item.audience === "client_ready" ? t("deliverable.clientReady") : t("deliverable.internalDraft") }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Chip, { children: t("overview.deliverableClaims", { count: item.refs?.length ?? 0 }) }),
      item.preflight ? /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Chip, { tone: item.preflight.ok ? "success" : "danger", children: item.preflight.ok ? t("deliverable.preflightPassed") : t("deliverable.preflightBlocked", { count: item.preflight.blockingIssues?.length ?? 0 }) }) : null
    ] }),
    item.needsUpdate && Array.isArray(item.staleRefs) && item.staleRefs.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("section", { className: "ik-card", "data-ik": "deliverable-stale-alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("h3", { children: t("deliverable.staleBannerTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("ul", { className: "ik-list", children: item.staleRefs.map((ref) => /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("li", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-mono", children: ref.claimId }),
        " — ",
        staleReasonLabel(ref)
      ] }, ref.claimId)) })
    ] }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("dl", { className: "ik-kv", children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dt", { children: t("overview.updated") }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dd", { children: formatTime(item.createdAt) }),
      item.sourcePath ? /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)(import_jsx_runtime9.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dt", { children: t("overview.sourceFile") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-mono", children: item.sourcePath }) })
      ] }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("pre", { className: "ik-deliverable-content", tabIndex: 0, children: item.markdown })
  ] });
}

// src/client/GapsTab.jsx
var import_react11 = require("react");
var import_jsx_runtime10 = require("react/jsx-runtime");
var STATUS_TONE2 = {
  missing: "error",
  partial: "warn",
  answered: "success",
  needs_source_check: "warn"
};
var STATUS_LABEL = {
  missing: "gaps.statusAnswer.missing",
  partial: "gaps.statusAnswer.partial",
  answered: "gaps.statusAnswer.answered",
  needs_source_check: "gaps.statusAnswer.needs_source_check"
};
function GapGroup({ title, rows, t, onCopyPrompt, copied }) {
  if (rows.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("section", { className: "ik-gapgroup", children: [
    /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-gapgroup-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("h3", { className: "ik-section-title", children: title }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-tab-count", children: rows.length })
    ] }),
    rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-gaprow", children: [
      /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-gap-main", children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-gap-meta", children: [
          row.domain && row.kind !== "verify" ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: row.domain }) : null,
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { tone: STATUS_TONE2[row.status], children: t(STATUS_LABEL[row.status] ?? "gaps.statusAnswer.missing") }),
          row.evidenceCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-sub", children: t("gaps.evidenceCount", { count: row.evidenceCount }) }) : null,
          row.claimCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-sub", children: t("gaps.claimCount", { count: row.claimCount }) }) : null
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-gap-q", children: row.question })
      ] }),
      row.kind === "gap" ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Btn, { ghost: true, onClick: () => onCopyPrompt(row.question), children: copied === row.question ? t("gaps.copiedPrompt") : t("gaps.copyPrompt") }) : null
    ] }, row.slotId))
  ] });
}
function GapsTab({ t, reloadToken, onOpenRuns }) {
  const [scope, setScope] = (0, import_react11.useState)("all");
  const [state, reload] = useJson(`/api/ik/gaps?scope=${scope}`, { token: reloadToken });
  const [copied, setCopied] = (0, import_react11.useState)("");
  if (state.loading) return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Skeleton, { rows: 4 }) });
  if (state.error) return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) });
  const gaps = state.data;
  if (!gaps) return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Empty, { title: t("gaps.empty"), detail: t("gaps.emptyHint") }) });
  const gapRows = (gaps.slots ?? []).filter((row) => row.kind === "gap");
  const verifyRows = (gaps.slots ?? []).filter((row) => row.kind === "verify");
  const researchRows = (gaps.slots ?? []).filter((row) => row.kind === "research");
  const copyPrompt = (question) => {
    const prompt = t("judgment.defaultPrompt", { gap: question });
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(prompt);
      setCopied(question);
      setTimeout(() => setCopied(""), 2e3);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-body", children: [
    /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "seg", role: "group", "aria-label": t("gaps.scopeLabel"), children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("button", { type: "button", "aria-pressed": scope === "all", onClick: () => setScope("all"), children: t("gaps.scopeAll") }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("button", { type: "button", "aria-pressed": scope === "latest", onClick: () => setScope("latest"), children: t("gaps.scopeLatest") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-sub", children: t("gaps.summaryLine", gaps.summary) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-scroll", children: [
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("p", { className: "ik-sub", children: t("gaps.hint") }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(GapGroup, { title: t("gaps.groupGaps"), rows: gapRows, t, onCopyPrompt: copyPrompt, copied }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(GapGroup, { title: t("gaps.groupVerify"), rows: verifyRows, t, onCopyPrompt: copyPrompt, copied }),
      researchRows.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("section", { className: "ik-gapgroup", children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-gapgroup-head", children: [
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("h3", { className: "ik-section-title", children: t("gaps.groupResearch") }),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-tab-count", children: researchRows.length }),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-spacer" }),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Btn, { ghost: true, onClick: onOpenRuns, children: t("gaps.openRuns") })
        ] }),
        researchRows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-gaprow", children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-gap-q", children: row.question }) }, row.slotId))
      ] }) : null,
      gaps.slots?.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Empty, { title: t("gaps.empty"), detail: t("gaps.emptyHint") }) : null
    ] })
  ] });
}

// src/client/KnowledgeTab.jsx
var import_react12 = require("react");
var import_jsx_runtime11 = require("react/jsx-runtime");
function diffBadgeTone(status) {
  if (status === "disputed" || status === "retracted") return "error";
  if (status === "revised") return "brand";
  return "success";
}
function ClaimRow({ claim, active, onSelect, t }) {
  const time = reportedTimeOf(claim);
  const modality = modalityKey(claim.modality);
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)(
    "button",
    {
      type: "button",
      className: "ik-claim",
      "aria-current": active,
      role: "option",
      "data-claim-id": claim.claimId,
      title: claim.statement,
      onClick: () => onSelect(claim.claimId),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("span", { className: "ik-claim-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { tone: "brand", children: claim.enterpriseName || t("claim.noEntity") }),
          time ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { children: time }) : /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-claim-muted", children: t("claim.noTimeNeutral") }),
          modality !== "actual" ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { children: t(`modality.${modality}`) }) : null,
          /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { children: t("claim.evidenceCount", { count: claim.evidences?.length ?? 0 }) }),
          diffLabel(claim.diffStatus) ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { tone: diffBadgeTone(claim.diffStatus), children: diffLabel(claim.diffStatus) }) : null
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-claim-text", children: truncate(claim.statement, 180) })
      ]
    }
  );
}
function resolveScopeValue(value, entityNames) {
  return String(value ?? "").split(" / ").map((part) => entityNames.get(part) ?? part).join(" / ");
}
function ClaimDetail({ claim, onBack, onReviewed, reviewFeedback, entityNames, t }) {
  if (!claim) {
    return /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("aside", { className: "ik-detail", children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Empty, { title: t("detail.empty"), detail: t("detail.emptyHint") }) });
  }
  const scope = scopeEntries(claim.scope);
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("aside", { className: "ik-detail", "data-claim-id": claim.claimId, children: [
    /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-detail-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-detail-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Btn, { ghost: true, className: "ik-detail-back", onClick: onBack, children: t("detail.back") }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { tone: "brand", children: claim.enterpriseName || t("claim.noEntity") }),
        reportedTimeOf(claim) ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { children: reportedTimeOf(claim) }) : /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-claim-muted", children: t("claim.noTimeNeutral") }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { tone: "success", children: t("status.verified") }),
        diffLabel(claim.diffStatus) ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Chip, { tone: diffBadgeTone(claim.diffStatus), children: diffLabel(claim.diffStatus) }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("h2", { className: "ik-detail-title", children: t(claimTypeLabelKey(claim.claimType)) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("h3", { className: "ik-section-title", children: t("detail.statement") }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("p", { className: "ik-statement", children: claim.statement }),
      claim.lifecycleStatus === "pending_review" ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ReviewControls, { t, claim, onDecided: (result) => onReviewed?.(result) }) : null,
      reviewFeedback ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-review-feedback", role: "status", children: reviewFeedback }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("h3", { className: "ik-section-title", children: t("detail.scope") }),
      scope.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-sub", children: t("detail.scopeEmpty") }) : /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dl", { className: "ik-kv", children: scope.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { style: { display: "contents" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dt", { children: t(entry.labelKey) }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dd", { children: entry.valueKey ? t(entry.valueKey) : resolveScopeValue(entry.value, entityNames) })
      ] }, entry.key)) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("h3", { className: "ik-section-title", children: t("detail.evidence", { count: claim.evidences?.length ?? 0 }) }),
      claim.evidences?.length ? claim.evidences.map((evidence) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(EvidenceCard, { evidence, t }, evidence.evidenceId)) : /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-sub", children: t("detail.evidenceEmpty") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("details", { className: "ik-config-disclosure", children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("summary", { children: t("detail.provenance") }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: "ik-config-disclosure-body", children: /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("dl", { className: "ik-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dt", { children: t("detail.claimId") }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-mono", children: claim.claimId }) }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dt", { children: t("detail.release") }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-mono", children: claim.sinceRelease || "—" }) }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dt", { children: t("detail.revision") }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dd", { children: claim.revision ?? "—" }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dt", { children: t("detail.polarity") }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("dd", { children: t(`polarity.${claim.polarity || "other"}`) })
      ] }) })
    ] })
  ] });
}
function KnowledgeTab({ t, status, releases, reloadToken, onRefreshAll, onOpenPending, pendingCount = 0, focusClaimId }) {
  const [releaseId, setReleaseId] = (0, import_react12.useState)(status?.activeReleaseId ?? "");
  const [compareId, setCompareId] = (0, import_react12.useState)("");
  const [entityId, setEntityId] = (0, import_react12.useState)("");
  const [queryInput, setQueryInput] = (0, import_react12.useState)("");
  const [query, setQuery] = (0, import_react12.useState)("");
  const [onlyAdded, setOnlyAdded] = (0, import_react12.useState)(false);
  const [selectedClaimId, setSelectedClaimId] = (0, import_react12.useState)("");
  const [reviewFeedback, setReviewFeedback] = (0, import_react12.useState)("");
  const [drill, setDrill] = (0, import_react12.useState)("list");
  const [limit, setLimit] = (0, import_react12.useState)(100);
  (0, import_react12.useEffect)(() => {
    setReviewFeedback("");
  }, [selectedClaimId]);
  (0, import_react12.useEffect)(() => {
    if (!reviewFeedback) return void 0;
    const timer = setTimeout(() => setReviewFeedback(""), 2500);
    return () => clearTimeout(timer);
  }, [reviewFeedback]);
  (0, import_react12.useEffect)(() => {
    if (releaseId || !releases.length) return;
    setReleaseId(status?.activeReleaseId || releases[0].releaseId);
  }, [releaseId, releases, status?.activeReleaseId]);
  (0, import_react12.useEffect)(() => {
    if (!releaseId || compareId || releases.length < 2) return;
    const index = releases.findIndex((release) => release.releaseId === releaseId);
    const parent = releases[index + 1];
    if (parent && parent.releaseId !== "release:genesis") setCompareId(parent.releaseId);
  }, [releaseId, compareId, releases]);
  (0, import_react12.useEffect)(() => {
    const timer = setTimeout(() => setQuery(queryInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [queryInput]);
  const claimsPath = buildClaimsPath({ releaseId, compareReleaseId: compareId, includePending: false });
  const [claimsState, reloadClaims] = useJson(claimsPath, { enabled: Boolean(releaseId), token: reloadToken });
  const claims = claimsState.data?.claims ?? [];
  const entities = claimsState.data?.entities ?? [];
  const entityTypeByName = (0, import_react12.useMemo)(() => new Map(entities.map((entity) => [entity.canonicalName, entity.entityType])), [entities]);
  const entityNames = (0, import_react12.useMemo)(() => new Map(entities.map((entity) => [entity.entityId, entity.canonicalName])), [entities]);
  const subjectOptions = (0, import_react12.useMemo)(() => {
    const names = [...new Set(claims.map((claim) => claim.enterpriseName).filter(Boolean))];
    return names.map((name) => ({ name, type: entityTypeByName.get(name) ?? "other" }));
  }, [claims, entityTypeByName]);
  const visible = (0, import_react12.useMemo)(() => claims.filter((claim) => {
    if (entityId && claim.enterpriseName !== entityId) return false;
    if (query) {
      const hay = [claim.statement, claim.enterpriseName, ...(claim.evidences ?? []).map((evidence) => evidence.quote)].join(" ").toLowerCase();
      if (!hay.includes(query.toLowerCase())) return false;
    }
    if (onlyAdded && compareId && claim.diffStatus !== "added") return false;
    return true;
  }), [claims, entityId, query, onlyAdded, compareId]);
  (0, import_react12.useEffect)(() => {
    if (visible.length === 0) {
      if (selectedClaimId) setSelectedClaimId("");
      return;
    }
    if (!visible.some((claim) => claim.claimId === selectedClaimId)) setSelectedClaimId(visible[0].claimId);
  }, [visible, selectedClaimId]);
  (0, import_react12.useEffect)(() => {
    if (!focusClaimId || claims.length === 0) return;
    const target = claims.find((claim) => claim.claimId === focusClaimId);
    if (!target) return;
    setSelectedClaimId(target.claimId);
    setDrill("detail");
  }, [focusClaimId, claims]);
  (0, import_react12.useEffect)(() => {
    setLimit(100);
  }, [claimsPath]);
  const onListKeyDown = (event) => {
    if (visible.length === 0) return;
    const index = visible.findIndex((claim) => claim.claimId === selectedClaimId);
    let next = index;
    if (event.key === "ArrowDown") next = Math.min(visible.length - 1, index + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = visible.length - 1;
    else return;
    event.preventDefault();
    setSelectedClaimId(visible[next].claimId);
    const rows = event.currentTarget.querySelectorAll(".ik-claim");
    rows[next]?.focus();
  };
  const shown = visible.slice(0, limit);
  const selected = visible.find((claim) => claim.claimId === selectedClaimId) ?? null;
  const releaseLabel = (release) => t("filter.releaseOption", { seq: release.seq, date: (release.publishedAt ?? "").slice(0, 10), claims: release.claimCount });
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-body", children: [
    /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("label", { className: "ik-field ik-search-field", children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
        "input",
        {
          className: "ik-input",
          type: "search",
          value: queryInput,
          placeholder: t("filter.searchPlaceholder"),
          "aria-label": t("filter.search"),
          onChange: (event) => setQueryInput(event.target.value)
        }
      ) }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("label", { className: "ik-field", children: [
        t("filter.entity"),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("select", { className: "ik-select", value: entityId, onChange: (event) => setEntityId(event.target.value), children: [
          /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("option", { value: "", children: t("filter.allEntities") }),
          subjectOptions.map((subject) => /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("option", { value: subject.name, children: [
            subject.name,
            " · ",
            t(entityTypeLabelKey(subject.type))
          ] }, subject.name))
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("details", { className: "ik-toolbar-disclosure", children: [
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("summary", { children: t("filter.versionCompare") }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-toolbar-disclosure-body", children: [
          /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("label", { className: "ik-field", children: [
            t("filter.release"),
            /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("select", { className: "ik-select", value: releaseId, onChange: (event) => {
              setReleaseId(event.target.value);
              if (event.target.value === compareId) setCompareId("");
              if (event.target.value === "") setCompareId("");
              setSelectedClaimId("");
            }, children: releases.map((release) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("option", { value: release.releaseId, children: releaseLabel(release) }, release.releaseId)) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("label", { className: "ik-field", children: [
            t("filter.compare"),
            /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("select", { className: "ik-select", value: compareId, onChange: (event) => setCompareId(event.target.value), children: [
              /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("option", { value: "", children: t("filter.compareNone") }),
              releases.filter((release) => release.releaseId !== releaseId).map((release) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("option", { value: release.releaseId, children: releaseLabel(release) }, release.releaseId))
            ] })
          ] }),
          compareId ? /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("label", { className: "ik-check", children: [
            /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("input", { type: "checkbox", checked: onlyAdded, onChange: (event) => setOnlyAdded(event.target.checked) }),
            t("filter.onlyAdded")
          ] }) : null
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-sub", role: "status", "aria-live": "polite", children: claimsState.loading ? t("common.loading") : t("filter.count", { count: visible.length }) }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
        Btn,
        {
          icon: "refresh",
          iconOnly: true,
          "aria-label": t("common.refresh"),
          title: t("common.refresh"),
          onClick: () => {
            reloadClaims();
          },
          disabled: claimsState.loading
        }
      )
    ] }),
    claimsState.error ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ErrorBox, { error: claimsState.error, onRetry: reloadClaims, t }) }) : claimsState.loading ? /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-knowledge", children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: "ik-list", children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Skeleton, { rows: 5 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-detail", children: [
        reviewFeedback ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: "ik-review-feedback", role: "status", children: reviewFeedback }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Skeleton, { rows: 4 })
      ] })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-knowledge", "data-drill": drill, children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-list", role: "listbox", "aria-label": t("filter.claims"), onKeyDown: onListKeyDown, children: [
        visible.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: "ik-list-empty", children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Empty, { title: t("filter.empty"), detail: t("filter.emptyHint") }) }) : shown.map((claim) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
          ClaimRow,
          {
            claim,
            active: claim.claimId === selectedClaimId,
            t,
            onSelect: (id) => {
              setSelectedClaimId(id);
              setDrill("detail");
            }
          },
          claim.claimId
        )),
        visible.length > shown.length ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: "ik-list-foot", children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Btn, { ghost: true, onClick: () => setLimit((value) => value + 100), children: t("filter.showMore", { count: visible.length - shown.length }) }) }) : null,
        pendingCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: "ik-list-foot", children: [
          t("filter.pendingLink", { count: pendingCount }),
          " ",
          /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("button", { type: "button", className: "ik-link", onClick: onOpenPending, children: t("filter.pendingAction") })
        ] }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
        ClaimDetail,
        {
          claim: selected,
          reviewFeedback,
          entityNames,
          t,
          onBack: () => setDrill("list"),
          onReviewed: (result, decision) => {
            setReviewFeedback(t(decision === "reject" ? "review.rejected" : "review.approved"));
            if (result?.releaseId) setReleaseId(result.releaseId);
            onRefreshAll?.();
            reloadClaims();
          }
        }
      )
    ] })
  ] });
}

// src/client/OverviewTab.jsx
var import_jsx_runtime12 = require("react/jsx-runtime");
function Metric({ label, value, unit, note, onClick }) {
  return /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("button", { type: "button", className: "ik-overview-metric", onClick, children: [
    /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { className: "ik-overview-metric-label", children: label }),
    /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("span", { className: "ik-overview-metric-value", children: [
      value,
      /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { children: unit })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { className: "ik-overview-metric-note", children: note })
  ] });
}
function OverviewTab({ t, status, releases, runs, gaps, deliverables, onNavigate, onOpenDeliverable }) {
  const active = releases.find((release) => release.releaseId === status?.activeReleaseId) ?? releases[0];
  const parent = releases.find((release) => release.seq === (active?.seq ?? 0) - 1) ?? null;
  const delta = active && parent ? active.claimCount - parent.claimCount : 0;
  const gapCount = gaps?.summary?.gap ?? 0;
  const recent = (runs ?? []).slice(0, 3);
  return /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("div", { className: "ik-scroll", children: [
    /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("div", { className: "ik-overview-metrics", children: [
      /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(
        Metric,
        {
          label: t("overview.verified"),
          value: status?.claimsCount ?? 0,
          unit: t("overview.unitClaims"),
          note: t("overview.verifiedNote", { version: releaseVersion(active) }),
          onClick: () => onNavigate("knowledge")
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(
        Metric,
        {
          label: t("overview.pending"),
          value: status?.pendingClaimsCount ?? 0,
          unit: t("overview.unitClaims"),
          note: t("overview.pendingNote"),
          onClick: () => onNavigate("pending")
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(
        Metric,
        {
          label: t("overview.gaps"),
          value: gapCount,
          unit: t("overview.unitQuestions"),
          note: t("overview.gapsNote"),
          onClick: () => onNavigate("gaps")
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("section", { className: "ik-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("h3", { className: "ik-section-title", children: t("overview.next") }),
      /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("p", { className: "ik-overview-next-title", children: t("overview.nextTitle", { count: status?.pendingClaimsCount ?? 0 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("p", { className: "ik-sub", children: t("overview.nextNote") }),
      /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("div", { className: "ik-setup-actions", children: /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(Btn, { className: "ik-btn-brand", onClick: () => onNavigate("pending"), children: t("overview.reviewAction") }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("section", { className: "ik-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("div", { className: "ik-cardhead", children: [
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("h3", { className: "ik-section-title", children: t("overview.recent") }),
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { className: "ik-spacer" }),
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(Btn, { ghost: true, onClick: () => onNavigate("more", "runs"), children: t("overview.allRuns", { count: runs?.length ?? 0 }) })
      ] }),
      recent.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(Empty, { title: t("pipeline.empty"), detail: t("pipeline.emptyHint") }) : recent.map((run) => /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("div", { className: "ik-overview-run", children: [
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("div", { className: "ik-overview-run-question", children: run.request || t("pipeline.noRequest") }),
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("div", { className: "ik-overview-run-time", children: formatTime(run.startedAt) }),
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("div", { className: "ik-overview-run-summary", children: t("overview.runSummary", {
          candidates: run.compileSummary?.candidatesCount ?? 0,
          supported: run.verifySummary?.supported ?? 0,
          insufficient: run.verifySummary?.insufficient ?? 0
        }) })
      ] }, run.runId))
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("p", { className: "ik-sub", children: delta > 0 ? t("overview.versionChange", { version: releaseVersion(active), base: releaseVersion(parent), count: delta }) : t("overview.noVersionChange", { version: releaseVersion(active) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("section", { className: "ik-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("div", { className: "ik-cardhead", children: [
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("h3", { className: "ik-section-title", children: t("overview.deliverables") }),
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { className: "ik-tab-count", children: deliverables?.length ?? 0 })
      ] }),
      deliverables?.length ? deliverables.map((item) => /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("div", { className: "ik-overview-deliverable", children: [
        /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("button", { type: "button", className: "ik-deliverable-title", onClick: () => onOpenDeliverable?.(item), children: item.title }),
        /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("div", { className: "ik-detail-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(Chip, { children: t("overview.deliverableVersion", { version: item.version }) }),
          /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(Chip, { tone: item.status === "final" ? "success" : "warn", children: item.status === "final" ? t("overview.final") : t("overview.draft") }),
          /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(Chip, { children: t("overview.deliverableClaims", { count: item.claimCount }) }),
          /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(Chip, { children: item.releaseId ? t("overview.basedOn", { version: releaseVersion(releases.find((release) => release.releaseId === item.releaseId)) }) : t("overview.unbound") }),
          /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { className: "ik-sub", children: formatTime(item.updatedAt) })
        ] })
      ] }, item.deliverableId)) : /* @__PURE__ */ (0, import_jsx_runtime12.jsx)(Empty, { title: t("overview.noDeliverables"), detail: t("overview.noDeliverablesHint") })
    ] })
  ] });
}

// src/client/PendingTab.jsx
var import_react13 = require("react");
var import_jsx_runtime13 = require("react/jsx-runtime");
var GROUP_LABEL = {
  open: "pending.group.open",
  parse: "pending.group.parse",
  quote: "pending.group.quote",
  supported: "pending.group.supported",
  other: "pending.group.other"
};
var GROUP_NEXT = {
  open: "pending.next.open",
  parse: "pending.next.parse",
  quote: "pending.next.quote",
  supported: "pending.next.supported",
  other: "pending.next.other"
};
function PendingRow({ claim, open, onToggle, onDecide, busyDecision, t }) {
  const [note, setNote] = (0, import_react13.useState)("");
  const evidences = Array.isArray(claim.evidences) && claim.evidences.length > 0 ? claim.evidences : [{}];
  const firstEvidence = evidences[0] ?? {};
  const isBusy = Boolean(busyDecision);
  return /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("article", { className: `ik-pending-row${open ? " is-open" : ""}`, "data-claim-id": claim.claimId, "data-open": String(open), children: [
    /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("button", { type: "button", className: "ik-pending-main", "aria-expanded": open, onClick: onToggle, children: [
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("span", { className: "ik-pending-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Chip, { tone: "brand", children: claim.enterpriseName || t("claim.noEntity") }),
        claim.claimType === "prescriptive" ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Chip, { tone: "warn", children: t("pending.needsJudgment") }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Chip, { children: firstEvidence.locator?.title || firstEvidence.title || t("pending.sourceUnknown") }),
        evidences.length > 1 ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Chip, { children: t("pending.evidenceCount", { count: evidences.length }) }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-spacer" }),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-pending-toggle", children: open ? `▴ ${t("common.collapse")}` : `▾ ${t("common.expand")}` })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-pending-text", children: claim.statement })
    ] }),
    !open ? /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-pending-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("button", { type: "button", className: "ik-btn ik-btn-brand", disabled: isBusy, onClick: () => onDecide(claim, "approve", note), children: busyDecision === "approve" ? t("review.submitting") : t("review.approve") }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("button", { type: "button", className: "ik-btn", disabled: isBusy, onClick: () => onDecide(claim, "reject", note), children: busyDecision === "reject" ? t("review.submitting") : t("review.reject") })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-pending-detail", children: [
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("section", { className: "ik-section", children: [
        /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("h4", { className: "ik-section-title", children: [
          t("pending.source"),
          " & ",
          t("pending.quote")
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "ik-pending-evidences", children: evidences.map((ev, idx) => /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-pending-evidence-item", children: [
          /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-detail-meta", children: [
            /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Chip, { children: ev.locator?.title || ev.title || t("pending.sourceUnknown") }),
            ev.evidenceTier ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Chip, { children: ev.evidenceTier }) : null,
            ev.readingDepth ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Chip, { children: ev.readingDepth }) : null,
            ev.uri ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("a", { className: "ik-link", href: ev.uri, target: "_blank", rel: "noopener noreferrer", children: t("evidence.openSource") }) : null
          ] }),
          ev.quote ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("blockquote", { className: "ik-quote ik-pending-quote", children: ev.quote }) : /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-sub-wrap", children: t("pending.quoteEmpty") })
        ] }, ev.evidenceId || idx)) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("section", { className: "ik-section", children: [
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("h4", { className: "ik-section-title", children: t("pending.reason") }),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("p", { className: "ik-sub-wrap", children: claim.decision?.reason || t("pending.reasonUnknown") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("details", { className: "ik-config-disclosure", children: [
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("summary", { children: t("detail.provenance") }),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "ik-config-disclosure-body", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("dl", { className: "ik-kv", children: [
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("dt", { children: t("detail.claimId") }),
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-mono", children: claim.claimId }) }),
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("dt", { children: t("detail.release") }),
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-mono", children: claim.sinceRelease || "—" }) }),
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("dt", { children: t("pending.run") }),
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-mono", children: claim.decision?.runId || "—" }) })
        ] }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-pending-footer", children: [
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(
          "input",
          {
            className: "ik-input ik-pending-note",
            type: "text",
            value: note,
            placeholder: t("pending.notePlaceholder"),
            onChange: (event) => setNote(event.target.value)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-pending-footer-actions", children: [
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("button", { type: "button", className: "ik-btn ik-btn-brand", disabled: isBusy, onClick: () => onDecide(claim, "approve", note), children: busyDecision === "approve" ? t("review.submitting") : t("review.approve") }),
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("button", { type: "button", className: "ik-btn", disabled: isBusy, onClick: () => onDecide(claim, "reject", note), children: busyDecision === "reject" ? t("review.submitting") : t("review.reject") })
        ] })
      ] })
    ] })
  ] });
}
function PendingTab({ t, reloadToken, focusClaimId, onReview, onReviewed }) {
  const [claimsState, reloadClaims] = useJson(buildClaimsPath({ includePending: true }), { token: reloadToken });
  const [runsState] = useJson("/api/ik/runs", { token: reloadToken });
  const [runId, setRunId] = (0, import_react13.useState)("");
  const [entity, setEntity] = (0, import_react13.useState)("");
  const [query, setQuery] = (0, import_react13.useState)("");
  const [open, setOpen] = (0, import_react13.useState)(/* @__PURE__ */ new Set());
  const [collapsedGroups, setCollapsedGroups] = (0, import_react13.useState)(/* @__PURE__ */ new Set());
  const [busy, setBusy] = (0, import_react13.useState)(null);
  const [feedback, setFeedback] = (0, import_react13.useState)("");
  const requestKeys = (0, import_react13.useRef)(/* @__PURE__ */ new Map());
  (0, import_react13.useEffect)(() => {
    if (!feedback) return void 0;
    const timer = setTimeout(() => setFeedback(""), 2500);
    return () => clearTimeout(timer);
  }, [feedback]);
  const decide = async (claim, decision, note = "") => {
    if (busy || typeof onReview !== "function") return;
    const key = `${claim.claimId}:${decision}`;
    if (!requestKeys.current.has(key)) requestKeys.current.set(key, `web-review:${crypto.randomUUID()}`);
    setBusy({ claimId: claim.claimId, decision });
    setFeedback("");
    try {
      await onReview({ claimIds: [claim.claimId], decision, note: String(note ?? "").trim(), requestKey: requestKeys.current.get(key) });
      requestKeys.current.delete(key);
      setFeedback(t(decision === "reject" ? "review.rejected" : "review.approved"));
      onReviewed?.();
    } catch (error) {
      setFeedback(String(error?.message ?? error));
    } finally {
      setBusy(null);
    }
  };
  (0, import_react13.useEffect)(() => {
    if (!focusClaimId) return;
    setOpen((current) => new Set(current).add(focusClaimId));
  }, [focusClaimId]);
  const decisions = (0, import_react13.useMemo)(() => {
    const map = /* @__PURE__ */ new Map();
    for (const run of runsState.data?.runs ?? []) {
      for (const decision of run.decisions ?? []) map.set(decision.id, { ...decision, runId: run.runId, request: run.request });
    }
    return map;
  }, [runsState.data]);
  const pending = (0, import_react13.useMemo)(() => (claimsState.data?.claims ?? []).filter((claim) => claim.lifecycleStatus === "pending_review").map((claim) => ({ ...claim, decision: decisions.get(claim.claimId) ?? null })), [claimsState.data, decisions]);
  const runs = (0, import_react13.useMemo)(() => {
    const byId = /* @__PURE__ */ new Map();
    for (const run of runsState.data?.runs ?? []) byId.set(run.runId, run.request);
    const ids = [...new Set(pending.map((claim) => claim.decision?.runId).filter(Boolean))];
    return ids.map((id) => ({ runId: id, request: byId.get(id) || id }));
  }, [pending, runsState.data]);
  const entities = (0, import_react13.useMemo)(() => [...new Set(pending.map((claim) => claim.enterpriseName).filter(Boolean))], [pending]);
  const filtered = (0, import_react13.useMemo)(() => pending.filter((claim) => {
    if (runId && claim.decision?.runId !== runId) return false;
    if (entity && claim.enterpriseName !== entity) return false;
    if (query && !`${claim.statement} ${claim.enterpriseName} ${claim.evidences?.[0]?.quote ?? ""}`.includes(query)) return false;
    return true;
  }), [pending, runId, entity, query]);
  const groups = groupPending(filtered);
  const allExpanded = filtered.length > 0 && filtered.every((claim) => open.has(claim.claimId));
  const toggleAll = () => {
    if (allExpanded) {
      setOpen(/* @__PURE__ */ new Set());
    } else {
      setCollapsedGroups(/* @__PURE__ */ new Set());
      setOpen(new Set(filtered.map((claim) => claim.claimId)));
    }
  };
  const toggleGroup = (groupKey) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };
  if (claimsState.loading) return /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Skeleton, { rows: 5 }) });
  if (claimsState.error) return /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(ErrorBox, { error: claimsState.error, onRetry: reloadClaims, t }) });
  return /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "ik-body", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-scroll", children: [
    /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("p", { className: "ik-sub-wrap", children: t("pending.intro") }),
      feedback ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-review-feedback", role: "status", children: feedback }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "ik-toolbar ik-toolbar-inset", children: [
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("label", { className: "ik-field", children: [
        t("pending.run"),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("select", { className: "ik-select", value: runId, onChange: (event) => setRunId(event.target.value), children: [
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("option", { value: "", children: t("pending.allRuns") }),
          runs.map((run) => /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("option", { value: run.runId, children: run.request }, run.runId))
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("label", { className: "ik-field", children: [
        t("filter.entity"),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("select", { className: "ik-select", value: entity, onChange: (event) => setEntity(event.target.value), children: [
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("option", { value: "", children: t("filter.allEntities") }),
          entities.map((name) => /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("option", { value: name, children: name }, name))
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("label", { className: "ik-field ik-search-field", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("input", { className: "ik-input", type: "search", value: query, placeholder: t("filter.searchPlaceholder"), onChange: (event) => setQuery(event.target.value) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-spacer" }),
      filtered.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("button", { type: "button", className: "ik-btn ik-btn-ghost", "data-ik": "pending-toggle-all", onClick: toggleAll, children: allExpanded ? t("pending.collapseAll") : t("pending.expandAll") }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-sub", children: t("filter.count", { count: filtered.length }) })
    ] }),
    groups.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Empty, { title: t("pending.empty"), detail: t("pending.emptyHint") }) : groups.map((group) => {
      const groupCollapsed = collapsedGroups.has(group.key);
      return /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("section", { className: "ik-pending-group", "data-group-key": group.key, "data-collapsed": String(groupCollapsed), children: [
        /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)(
          "button",
          {
            type: "button",
            className: "ik-pending-group-head",
            "aria-expanded": !groupCollapsed,
            onClick: () => toggleGroup(group.key),
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-pending-group-caret", "aria-hidden": "true", children: groupCollapsed ? "▸" : "▾" }),
              /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("h3", { className: "ik-section-title", children: t(GROUP_LABEL[group.key]) }),
              /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-tab-count", children: group.claims.length }),
              /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-spacer" }),
              /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "ik-sub-wrap ik-pending-group-next", children: t(GROUP_NEXT[group.key]) })
            ]
          }
        ),
        !groupCollapsed ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "ik-pending-group-body", children: group.claims.map((claim) => /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(
          PendingRow,
          {
            claim,
            t,
            open: open.has(claim.claimId),
            busyDecision: busy?.claimId === claim.claimId ? busy.decision : "",
            onDecide: decide,
            onToggle: () => setOpen((current) => {
              const next = new Set(current);
              if (next.has(claim.claimId)) next.delete(claim.claimId);
              else next.add(claim.claimId);
              return next;
            })
          },
          claim.claimId
        )) }) : null
      ] }, group.key);
    })
  ] }) });
}

// src/client/PipelineTab.jsx
var import_react14 = require("react");
var import_jsx_runtime14 = require("react/jsx-runtime");
function FunnelStep({ label, value, sub }) {
  return /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-funnel-step", children: [
    /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-funnel-label", children: label }),
    /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-funnel-num", children: value }),
    /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-funnel-sub", children: sub })
  ] });
}
function sourceTitle(round) {
  return round.selected?.title || "—";
}
function PipelineTab({ t, reloadToken }) {
  const [state, reload] = useJson("/api/ik/runs", { token: reloadToken });
  const runs = state.data?.runs ?? [];
  const [runId, setRunId] = (0, import_react14.useState)("");
  const [coverageState, reloadCoverage] = useJson(
    `/api/ik/gaps?scope=run&runId=${encodeURIComponent(runId)}`,
    { token: reloadToken, enabled: Boolean(runId) }
  );
  (0, import_react14.useEffect)(() => {
    if (!runId && runs.length) setRunId(runs[0].runId);
  }, [runId, runs]);
  if (state.loading) return /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(Skeleton, { rows: 5 }) });
  if (state.error) return /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) });
  if (runs.length === 0) {
    return /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(Empty, { title: t("pipeline.empty"), detail: t("pipeline.emptyHint") }) });
  }
  const run = runs.find((item) => item.runId === runId) ?? runs[0];
  const verify = run.verifySummary ?? { supported: 0, contradicted: 0, insufficient: 0 };
  const usageKnown = run.usage?.modelCalls > 0 || run.usage?.totalTokens > 0;
  const runOption = (item) => `${item.request || t("pipeline.noRequest")} · ${formatTime(item.startedAt)}`;
  const coverage = coverageState.data?.coverages;
  const coverageRows = coverageCards(coverage);
  return /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-body", children: [
    /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("label", { className: "ik-field", children: [
        t("pipeline.run"),
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("select", { className: "ik-select", value: run.runId, onChange: (event) => setRunId(event.target.value), children: runs.map((item) => /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("option", { value: item.runId, children: runOption(item) }, item.runId)) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(Chip, { tone: run.state === "failed" ? "error" : run.state === "awaiting_review" ? "warn" : "success", children: t(runStateLabelKey(run.state)) }),
      /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-sub", children: formatTime(run.completedAt || run.startedAt) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-scroll", children: [
      /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("h3", { className: "ik-section-title", children: t("pipeline.funnel") }),
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("p", { className: "ik-sub", children: run.request || "—" }),
        /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-funnel", children: [
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(FunnelStep, { label: t("pipeline.plan"), value: run.slotsCount, sub: (run.domains || []).slice(0, 3).join(" / ") || t("pipeline.spec") }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(
            FunnelStep,
            {
              label: t("pipeline.discover"),
              value: run.discoveryRounds.length,
              sub: t("pipeline.discoverSub", { count: run.discoveryRounds.filter((round) => round.evidenceId).length })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(
            FunnelStep,
            {
              label: t("pipeline.compile"),
              value: run.compileSummary.candidatesCount,
              sub: run.compileSummary.candidatesCount > 0 ? t("pipeline.compileSub", { count: run.compileSummary.deferredCount }) : t("pipeline.deferredUnknown")
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(
            FunnelStep,
            {
              label: t("pipeline.verify"),
              value: verify.supported,
              sub: t("pipeline.verifySub", { contradicted: verify.contradicted, insufficient: verify.insufficient })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(
            FunnelStep,
            {
              label: t("pipeline.ledger"),
              value: usageKnown ? t("pipeline.calls", { count: run.usage.modelCalls }) : t("pipeline.usageUnknown"),
              sub: usageKnown ? t("pipeline.tokens", { tokens: formatTokens(run.usage.totalTokens) }) : t("pipeline.usageUnknownHint")
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("h3", { className: "ik-section-title", children: t("pipeline.coverageTitle") }),
        coverageState.loading ? /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(Skeleton, { rows: 2 }) : coverageState.error ? /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(ErrorBox, { error: coverageState.error, onRetry: reloadCoverage, t }) : /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)(import_jsx_runtime14.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-coverage", children: coverageRows.map((card) => /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-coverage-card", children: [
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-coverage-label", children: t(`gaps.coverage.${card.key}`) }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("span", { className: "ik-coverage-num", children: [
              card.covered,
              " / ",
              card.total,
              " (",
              card.pct,
              "%)"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-bar", children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-bar-fill", style: { width: `${card.pct}%` } }) })
          ] }, card.key)) }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-sub", children: t("pipeline.coverageHint") })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("h3", { className: "ik-section-title", children: t("pipeline.rounds", { count: run.discoveryRounds.length }) }),
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-table-wrap", children: /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("table", { className: "ik-table", children: [
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("th", { children: t("pipeline.colSource") }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("th", { children: t("pipeline.colDisposition") }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("th", { children: t("pipeline.colAction") })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("tbody", { children: run.discoveryRounds.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("td", { colSpan: 3, children: t("pipeline.noRounds") }) }) : run.discoveryRounds.map((round, index) => /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("td", { children: sourceTitle(round) }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(Chip, { tone: round.evidenceId ? "success" : "warn", children: t(dispositionLabelKey(round.disposition || round.rejection)) }) }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("td", { children: round.selected?.url ? /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("a", { className: "ik-link", href: round.selected.url, target: "_blank", rel: "noopener noreferrer", children: t("evidence.openSource") }) : "—" })
          ] }, `${round.artifactId}-${index}`)) })
        ] }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: "ik-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("h3", { className: "ik-section-title", children: t("pipeline.decisions", { count: run.decisions.length }) }),
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-table-wrap", children: /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("table", { className: "ik-table", children: [
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("th", { children: t("pipeline.colOutcome") }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("th", { children: t("pipeline.colReason") })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("tbody", { children: run.decisions.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("td", { colSpan: 2, children: t("pipeline.noDecisions") }) }) : run.decisions.map((decision, index) => /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(Chip, { tone: decision.outcome === "supported" ? "success" : decision.outcome === "contradicted" ? "error" : "warn", children: t(outcomeLabelKey(decision.outcome)) }) }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("td", { children: decision.reason || "—" })
          ] }, `${decision.id}-${index}`)) })
        ] }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("details", { className: "ik-config-disclosure", children: [
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("summary", { children: t("pipeline.provenance") }),
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { className: "ik-config-disclosure-body", children: /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("dl", { className: "ik-kv", children: [
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("dt", { children: t("pipeline.runId") }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-mono", children: run.runId }) }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("dt", { children: t("pipeline.baseRelease") }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-mono", children: run.baseReleaseId }) }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("dt", { children: t("pipeline.producedRelease") }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-mono", children: run.producedReleaseId || "—" }) })
        ] }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "ik-sub", children: t("pipeline.updated", { time: formatTime(run.completedAt || run.startedAt), count: formatCount(runs.length) }) })
    ] })
  ] });
}

// src/client/Panel.jsx
var import_jsx_runtime15 = require("react/jsx-runtime");
function SetupState({ t, status, onOpenConfiguration }) {
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-card ik-setup", children: [
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("h2", { className: "ik-section-title", children: t("setup.title") }),
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("p", { className: "ik-sub", children: t("setup.autoBody") }),
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("p", { className: "ik-sub", children: t("setup.hint") }),
    /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("dl", { className: "ik-kv", children: [
      /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("dt", { children: t("setup.workspace") }),
      /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "ik-mono", children: status?.workspaceId ?? "workspace:default" }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "ik-form-footer", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Btn, { onClick: onOpenConfiguration, children: t("setup.openConfiguration") }) })
  ] }) });
}
function Panel({ t, backToChat, onOpenConfiguration, onReview }) {
  const [statusState, reloadStatus] = useJson("/api/ik/status");
  const status = statusState.data;
  const configured = status?.configured === true;
  const [releasesState, reloadReleases] = useJson("/api/ik/releases", { enabled: configured });
  const releases = releasesState.data?.releases ?? [];
  const [runsState, reloadRuns] = useJson("/api/ik/runs", { enabled: configured });
  const [gapsState, reloadGaps] = useJson("/api/ik/gaps", { enabled: configured });
  const [deliverablesState, reloadDeliverables] = useJson("/api/ik/deliverables", { enabled: configured });
  const [tab, setTab] = (0, import_react15.useState)("overview");
  const [moreOpen, setMoreOpen] = (0, import_react15.useState)(false);
  const [moreView, setMoreView] = (0, import_react15.useState)("runs");
  const [deliverablePreview, setDeliverablePreview] = (0, import_react15.useState)(null);
  const [token, setToken] = (0, import_react15.useState)(0);
  const [updateChecking, setUpdateChecking] = (0, import_react15.useState)(false);
  const [updateInfo, setUpdateInfo] = (0, import_react15.useState)(null);
  const [updateCopied, setUpdateCopied] = (0, import_react15.useState)(false);
  const focusClaimId = usePendingClaim();
  const [focusState] = useJson(buildClaimsPath({ claimId: focusClaimId, includePending: true }), { enabled: Boolean(focusClaimId) && configured });
  (0, import_react15.useEffect)(() => {
    const claim = focusState.data?.claims?.[0];
    if (!claim) return;
    setTab(claim.lifecycleStatus === "pending_review" ? "pending" : "knowledge");
  }, [focusState.data]);
  const refresh = () => {
    reloadStatus();
    reloadReleases();
    reloadRuns();
    reloadGaps();
    reloadDeliverables();
    setToken((value) => value + 1);
  };
  const activeRelease = releases.find((release) => release.releaseId === status?.activeReleaseId) ?? releases[0];
  const subtitle = configured ? t("panel.connected", { version: releaseVersion(activeRelease), date: (activeRelease?.publishedAt ?? "").slice(0, 10) }) : t("panel.subtitle");
  const tabs = [
    { id: "overview", label: t("tab.overview") },
    { id: "pending", label: t("tab.pending"), count: configured ? status?.pendingClaimsCount : void 0 },
    { id: "knowledge", label: t("tab.knowledge"), count: configured ? status?.claimsCount : void 0 },
    { id: "gaps", label: t("tab.gaps") }
  ];
  const navigate = (next, view) => {
    setDeliverablePreview(null);
    setTab(next);
    if (view) setMoreView(view);
    setMoreOpen(false);
  };
  const openDeliverable = (item) => {
    if (!item?.deliverableId) return;
    setDeliverablePreview(item);
    setTab("more");
    setMoreView("deliverables");
    setMoreOpen(false);
  };
  const checkUpdate = async () => {
    if (updateChecking) return;
    setUpdateChecking(true);
    setUpdateCopied(false);
    try {
      const res = await fetch("/api/ik/update-check", { cache: "no-store" });
      const data = await res.json();
      setUpdateInfo(data);
    } catch (error) {
      setUpdateInfo({ ok: false, error: String(error?.message ?? error) });
    } finally {
      setUpdateChecking(false);
    }
  };
  const copyInstallUrl = () => {
    const url = updateInfo?.installUrl;
    if (!url || typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(url);
    setUpdateCopied(true);
    setTimeout(() => setUpdateCopied(false), 2e3);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("section", { className: "ik-panel", "data-ik-panel": "main", children: [
    /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("header", { className: "ik-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-header-text", children: [
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("h1", { className: "ik-title", children: t("panel.title") }),
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("p", { className: "ik-sub", children: subtitle })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-header-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Btn, { ghost: true, "data-ik": "check-update", onClick: checkUpdate, disabled: updateChecking, children: updateChecking ? t("update.checking") : t("update.check") }),
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Btn, { onClick: onOpenConfiguration, children: t("common.settings") }),
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Btn, { icon: "refresh", iconOnly: true, "aria-label": t("common.refresh"), title: t("common.refresh"), onClick: refresh, disabled: statusState.loading }),
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Btn, { ghost: true, icon: "back", onClick: backToChat, children: t("common.backToChat") })
      ] })
    ] }),
    updateInfo ? /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-update-banner", "data-ik": "update-banner", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-update-banner-main", children: [
        /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-detail-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Chip, { tone: !updateInfo.ok ? "warn" : updateInfo.hasUpdate ? "brand" : "success", children: !updateInfo.ok ? t("update.failed") : updateInfo.hasUpdate ? t("update.available") : t("update.upToDate") }),
          updateInfo.ok ? /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("span", { className: "ik-mono", children: [
            updateInfo.currentVersion,
            updateInfo.currentSha ? ` (${updateInfo.currentSha})` : "",
            " → ",
            updateInfo.latestVersion,
            updateInfo.latestShortSha ? ` (${updateInfo.latestShortSha})` : ""
          ] }) : /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "ik-sub-wrap", children: updateInfo.error })
        ] }),
        updateInfo.ok && updateInfo.commitMessage ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("p", { className: "ik-sub-wrap", children: updateInfo.commitMessage }) : null,
        updateInfo.ok ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("p", { className: "ik-sub-wrap", children: t("update.howToUpgrade") }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-update-banner-actions", children: [
        updateInfo.installUrl ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Btn, { onClick: copyInstallUrl, children: updateCopied ? t("update.copied") : t("update.copyLink") }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Btn, { ghost: true, onClick: () => setUpdateInfo(null), children: t("update.dismiss") })
      ] })
    ] }) : null,
    configured ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Tabs, { tabs, value: tab, onChange: navigate, trailing: /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-more", children: [
      /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(
        "button",
        {
          type: "button",
          role: "tab",
          "aria-selected": tab === "more",
          "aria-expanded": moreOpen,
          className: "ik-tab",
          onClick: () => setMoreOpen((value) => !value),
          children: t("tab.more")
        }
      ),
      moreOpen ? /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "ik-more-menu", children: [
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("button", { type: "button", className: "ik-more-item", onClick: () => navigate("more", "runs"), children: t("more.runs") }),
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("button", { type: "button", className: "ik-more-item", onClick: () => navigate("more", "deliverables"), children: t("more.deliverables") })
      ] }) : null
    ] }) }) : null,
    statusState.loading ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Skeleton, { rows: 4 }) }) : statusState.error ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(ErrorBox, { error: statusState.error, onRetry: refresh, t }) }) : !configured ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(SetupState, { t, status, onOpenConfiguration }) : releasesState.loading ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(Skeleton, { rows: 4 }) }) : releasesState.error ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(ErrorBox, { error: releasesState.error, onRetry: refresh, t }) }) : tab === "overview" ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(
      OverviewTab,
      {
        t,
        status,
        releases,
        runs: runsState.data?.runs ?? [],
        gaps: gapsState.data,
        deliverables: deliverablesState.data?.deliverables ?? [],
        onNavigate: navigate,
        onOpenDeliverable: openDeliverable
      }
    ) : tab === "pending" ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(PendingTab, { t, reloadToken: token, focusClaimId, onReview, onReviewed: refresh }) : tab === "knowledge" ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(
      KnowledgeTab,
      {
        t,
        status,
        releases,
        reloadToken: token,
        onRefreshAll: refresh,
        pendingCount: status?.pendingClaimsCount ?? 0,
        onOpenPending: () => navigate("pending"),
        focusClaimId
      }
    ) : tab === "gaps" ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(GapsTab, { t, reloadToken: token, onOpenRuns: () => navigate("more", "runs") }) : moreView === "deliverables" ? deliverablePreview ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(DeliverableTab, { t, params: deliverablePreview, onBack: () => setDeliverablePreview(null) }) : /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(DeliverablesTab, { t, releases, reloadToken: token, onOpen: openDeliverable }) : /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(PipelineTab, { t, reloadToken: token })
  ] });
}

// src/client/integrations.jsx
var import_jsx_runtime16 = require("react/jsx-runtime");
var PACKAGE_NAME = "dsh-industry-knowledge";
function shortRelease(releaseId) {
  if (!releaseId) return "—";
  return String(releaseId).replace(/^release:/, "");
}
function HeaderStatus({ t, openPanel }) {
  const [state] = useJson("/api/ik/status");
  const status = state.data;
  if (!status?.configured) return null;
  const release = shortRelease(status.activeReleaseId);
  const verifiedCount = status.claimsCount ?? 0;
  const pendingCount = status.pendingClaimsCount ?? 0;
  return /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(
    "button",
    {
      type: "button",
      className: "ik-header-chip",
      "data-ik": "header-chip",
      onClick: openPanel,
      title: t("header.chipHint"),
      "aria-label": t("header.chipLabel", { release, count: verifiedCount + pendingCount }),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { className: "ik-header-chip-dot", "aria-hidden": "true" }),
        /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { children: t("header.chipTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { className: "ik-header-chip-sep", "aria-hidden": "true", children: "·" }),
        /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { children: t("header.chipVerified", { count: verifiedCount }) }),
        pendingCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(import_jsx_runtime16.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { className: "ik-header-chip-sep", "aria-hidden": "true", children: "·" }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { children: t("header.chipPending", { count: pendingCount }) })
        ] }) : null
      ]
    }
  );
}
function PluginDetailSection({ t, openPanel, subject }) {
  const [state, reload] = useJson("/api/ik/status");
  const pkg = subject && (subject.kind === "bundle" || subject.kind === "row") ? subject.pkg : null;
  if (!pkg || pkg.name !== PACKAGE_NAME) return null;
  if (state.loading) return /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("section", { className: "ik-detail-section", children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("div", { className: "ik-settings-card", children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(Skeleton, { rows: 2 }) }) });
  if (state.error) return /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("section", { className: "ik-detail-section", children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("div", { className: "ik-settings-card", children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) }) });
  const status = state.data;
  const configured = status?.configured === true;
  return /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)("section", { className: "ik-detail-section", "data-ik": "plugin-detail", children: [
    /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)("div", { className: "ik-settings-cardhead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { children: t("settings.heading") }),
      /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(Chip, { tone: configured ? "success" : "warn", children: configured ? t("settings.configured") : t("settings.unconfigured") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)("div", { className: "ik-settings-card", children: [
      configured ? /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(import_jsx_runtime16.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)("dl", { className: "ik-kv", children: [
          /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("dt", { children: t("setup.workspace") }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { className: "ik-mono", children: status.workspaceId }) }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("dt", { children: t("filter.release") }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { className: "ik-mono", children: status.activeReleaseId ?? "—" }) }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("dt", { children: t("settings.dbPath") }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { className: "ik-mono", children: status.dbPath ?? "—" }) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)("div", { className: "ik-detail-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(Chip, { children: [
            t("settings.count.claims"),
            " ",
            status.claimsCount
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(Chip, { children: [
            t("settings.count.entities"),
            " ",
            status.entitiesCount
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(Chip, { children: [
            t("settings.count.runs"),
            " ",
            status.runsCount
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(Chip, { children: [
            t("settings.count.releases"),
            " ",
            status.releasesCount
          ] })
        ] })
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("p", { className: "ik-sub", children: t("settings.unconfiguredHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("div", { className: "ik-settings-actions", children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(Btn, { onClick: openPanel, children: t("settings.openPanel") }) })
    ] })
  ] });
}

// src/client/settings.jsx
var import_react16 = require("react");
var import_jsx_runtime17 = require("react/jsx-runtime");
function SettingsPage({ t, openPanel, openConfiguration, configAccessStore }) {
  const configAccess = useConfigAccess(configAccessStore);
  const [statusState, reloadStatus] = useJson("/api/ik/status");
  const configured = statusState.data?.configured === true;
  const [releasesState, reloadReleases] = useJson("/api/ik/releases", { enabled: configured });
  const [profileNotice, setProfileNotice] = (0, import_react16.useState)("");
  const status = statusState.data;
  const activeRelease = releasesState.data?.releases?.find((release) => release.releaseId === status?.activeReleaseId);
  const currentVersion = activeRelease?.seq ?? status?.activeReleaseId?.match(/\.r(\d+)$/)?.[1];
  const settingsRemote = safeRemoteNamespace(configAccess?.remote, "settings") ?? configAccess?.settingsRemote ?? null;
  const openSettingsDocument = settingsRemote?.openSettingsDocument;
  const refresh = () => {
    reloadStatus();
    reloadReleases();
  };
  const openProfile = async () => {
    if (typeof openSettingsDocument !== "function") return;
    try {
      const result = await openSettingsDocument();
      if (result?.ok === false) throw new Error(result.error?.message ?? "open failed");
      setProfileNotice("opened");
    } catch {
      setProfileNotice("failed");
    }
  };
  const counts = [
    ["settings.count.verified", status?.claimsCount],
    ["settings.count.pending", status?.pendingClaimsCount]
  ];
  return /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("section", { className: "ik-settings", "data-ik": "settings", children: [
    /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("header", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("h2", { className: "ik-settings-title", children: t("settings.heading") }),
      /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("p", { className: "ik-field-hint", children: t("settings.description") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "ik-settings-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "ik-settings-cardhead", children: [
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { children: t("settings.status") }),
        !statusState.loading && !statusState.error ? /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(Chip, { tone: configured ? "success" : "warn", children: configured ? t("settings.connected") : t("settings.unconfigured") }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "ik-spacer" }),
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(Btn, { icon: "refresh", iconOnly: true, "aria-label": t("common.refresh"), title: t("common.refresh"), onClick: refresh })
      ] }),
      statusState.loading ? /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(Skeleton, { rows: 3 }) : null,
      statusState.error ? /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(ErrorBox, { error: statusState.error, onRetry: refresh, t }) : null,
      !statusState.loading && !statusState.error ? /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)(import_jsx_runtime17.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("dl", { className: "ik-kv", children: [
          /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("dt", { children: t("settings.storage") }),
          /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("dd", { children: t("settings.localKnowledgeBase") }),
          /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("dt", { children: t("settings.currentVersion") }),
          /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("dd", { children: currentVersion ? t("settings.version", { version: currentVersion }) : "—" })
        ] }),
        configured ? /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: "ik-settings-counts", children: counts.map(([key, value]) => /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: "ik-settings-count", children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "ik-settings-countnum", children: t(key, { count: value ?? "—" }) }) }, key)) }) : /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("p", { className: "ik-field-hint", children: t("settings.unconfiguredHint") })
      ] }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "ik-settings-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(Btn, { onClick: openPanel, children: t("settings.openPanel") }),
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(Btn, { onClick: openConfiguration, children: t("settings.openConfiguration") }),
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(
          Btn,
          {
            disabled: typeof openSettingsDocument !== "function",
            onClick: openProfile,
            children: t("settings.openProfile")
          }
        ),
        typeof openSettingsDocument !== "function" ? /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "ik-field-hint", children: t("config.profileUnavailable") }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "ik-field-hint", "aria-live": "polite", children: profileNotice === "opened" ? t("settings.profileOpened") : profileNotice === "failed" ? t("settings.profileOpenFailed") : "" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(
      CommonConfigPanel,
      {
        configAccess,
        releases: releasesState.data?.releases,
        releasesError: releasesState.error,
        onSaved: refresh,
        t
      }
    )
  ] });
}

// src/shared/ik-config-remote.js
var parseObject = (value) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Expected a JSON object");
  return value;
};
var parseString = (value) => {
  if (typeof value !== "string") throw new TypeError("Expected a string");
  return value;
};
var jsonCodec = (typeSymbol, parse = parseObject) => ({
  mode: "strict",
  typeSymbol,
  create: () => ({ parse })
});
var parameter = (name, typeSymbol, parse = parseObject) => ({
  name,
  wire: name,
  source: "json",
  codec: jsonCodec(typeSymbol, parse)
});
var endpoint = (method, parameters, result, cancellation = false) => ({
  id: `dsh-industry-knowledge#industryConfig/${method}`,
  service: "ikConfig",
  namespace: "industryConfig",
  method,
  invocation: { kind: "direct" },
  parameters,
  ...cancellation ? { cancellation: { parameter: "signal" } } : {},
  result: jsonCodec(result)
});
var IK_CONFIG_REMOTE = {
  package: "dsh-industry-knowledge",
  descriptors: [
    endpoint("describe", [], "IkConfigDescribe"),
    endpoint("validate", [parameter("config", "IkConfigCandidate")], "IkConfigValidation"),
    endpoint("testSearchEngine", [parameter("request", "IkSearchProbeRequest")], "IkSearchProbeResult", true),
    endpoint("initializeWorkspace", [
      parameter("request", "IkWorkspaceInitRequest")
    ], "IkWorkspaceInitResult"),
    endpoint("autoSetup", [], "IkConfigSaveResult", true),
    endpoint("save", [
      parameter("config", "IkConfigCandidate"),
      parameter("revision", "string", parseString)
    ], "IkConfigSaveResult", true)
  ]
};

// src/shared/ik-review-remote.js
var parseObject2 = (value) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Expected a JSON object");
  return value;
};
var jsonCodec2 = (typeSymbol) => ({
  mode: "strict",
  typeSymbol,
  create: () => ({ parse: parseObject2 })
});
var IK_REVIEW_REMOTE = {
  package: "dsh-industry-knowledge",
  descriptors: [{
    id: "dsh-industry-knowledge#industryReview/decide",
    service: "ikReview",
    namespace: "industryReview",
    method: "decide",
    invocation: { kind: "direct" },
    parameters: [{
      name: "request",
      wire: "request",
      source: "json",
      codec: jsonCodec2("IkReviewRequest")
    }],
    cancellation: { parameter: "signal" },
    result: jsonCodec2("IkReviewResult")
  }]
};

// src/shared/ik-remote.js
var IK_REMOTE = {
  package: "dsh-industry-knowledge",
  descriptors: [...IK_CONFIG_REMOTE.descriptors, ...IK_REVIEW_REMOTE.descriptors]
};

// src/client/reviewAccess.js
var import_react17 = require("react");
function createReviewAccessStore() {
  let value = null;
  const listeners2 = /* @__PURE__ */ new Set();
  const waiters = /* @__PURE__ */ new Set();
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners2.add(listener);
      return () => listeners2.delete(listener);
    },
    set(next) {
      value = next;
      for (const listener of listeners2) listener();
      if (value?.review) {
        for (const waiter of waiters) waiter.resolve(value.review);
        waiters.clear();
      }
    },
    waitForReview(timeoutMs = 5e3) {
      if (value?.review) return Promise.resolve(value.review);
      return new Promise((resolve, reject) => {
        const waiter = { resolve, reject, timer: null };
        waiter.timer = setTimeout(() => {
          waiters.delete(waiter);
          reject(new Error("审核服务尚未就绪"));
        }, timeoutMs);
        waiters.add(waiter);
      });
    }
  };
}

// src/client/locales.js
var NS = "dsh-ik";
var zh = {
  "artifactTab.title": "知识产物副驾",
  "artifactTab.empty": "还没有可展示的产物",
  "artifactTab.emptyHint": "生成对比表、简报、研究结果或版本变更后，会在这里自动打开。",
  "artifactTab.autoFollow": "自动跟随新产物",
  "artifactTab.back": "← 返回产物",
  "artifactTab.reviewHint": "逐条确认新增内容，签字后才会进入最新版本。",
  "artifactTab.reviewEmpty": "没有待审核的新增内容。",
  "artifactTab.summary": "30 秒摘要",
  "artifactTab.reviewNote": "可选：填写审核意见或退回原因",
  "review.approved": "已签字发布到最新版本",
  "review.rejected": "已退回，不会进入最新版本",
  "review.note": "审核意见",
  "claimTab.title": "结论",
  "claimTab.empty": "尚未选择结论",
  "claimTab.emptyHint": "从工具结果或右栏入口打开一条结论。",
  "claimTab.notFound": "没有找到这条结论",
  "claimTab.notFoundHint": "它可能不在当前版本中。",
  "claimTab.openPanel": "在主面板打开",
  "claimTab.hint": "这个页签会记住最近查看的结论。",
  "tool.search": "知识检索",
  "tool.trace": "结论溯源",
  "tool.gaps": "覆盖缺口",
  "tool.status": "隔离状态",
  "tool.hits": "命中 {count} 条",
  "tool.noHits": "没有找到相关结论。",
  "tool.supported": "有原文依据（可直接引用）",
  "tool.unsupported": "暂无原文依据",
  "tool.noStatement": "这条结论暂无可展示的内容。",
  "tool.openRight": "看原文",
  "tool.openArtifact": "在右栏查看",
  "tool.openPanel": "打开知识面板",
  "tool.toolCount": "{count} 个工具",
  "tool.enumerated": "已枚举",
  "tool.notEnumerated": "未枚举",
  "tool.result": "结果",
  "tool.failed": "工具执行失败。",
  "tool.emptyResult": "工具没有返回内容。",
  "judgment.title": "判断卡",
  "judgment.downgraded": "（已按原文依据调整引用建议）",
  "judgment.verifySource": "看原文",
  "judgment.fillGap": "去补",
  "judgment.copiedPrompt": "已复制研究提示词",
  "judgment.defaultPrompt": "请研究并补充：{gap}，先给出计划预览。",
  "status.verified": "已核验（可直接写进交付）",
  "status.pending_review": "待人工确认（仅供内部参考）",
  "status.disputed": "存在相反证据",
  "status.inference_only": "推理，非事实",
  "status.gap": "证据不足",
  "status.stale": "可能已过时",
  "evidence.copyQuote": "复制引文",
  "evidence.copied": "已复制",
  "filter.status": "状态",
  "filter.statusAll": "全部状态",
  "research.previewTitle": "研究计划预览",
  "research.noAutoPublish": "不会自动发布（沉淀为待人工确认）",
  "research.confirmStart": "确认开始研究",
  "research.existingHits": "已有相关 {count} 条",
  "research.runningTitle": "正在执行研究",
  "research.runningHint": "完成后将沉淀为待人工确认知识，失败也会保留已有草稿。",
  "research.doneTitle": "研究结果已整理",
  "research.persistedCount": "新增 {count} 条待审核内容",
  "research.stage.planning": "规划",
  "research.stage.discovering": "检索",
  "research.stage.compiling": "整理",
  "research.stage.verifying": "核验",
  "research.stage.persisting": "沉淀",
  "research.stage.completed": "已完成",
  "research.stage.failed": "执行失败",
  "matrix.title": "横向对比矩阵",
  "matrix.rows": "{count} 家对比",
  "matrix.entityCol": "企业 / 对象",
  "matrix.copyMarkdown": "复制 Markdown",
  "review.approve": "签字发布",
  "review.reject": "退回",
  "review.submitting": "处理中…",
  "review.rejectedTitle": "已退回该条草稿",
  "review.rejectedHint": "该条草稿已标记为退回，不会出现在主问答与发布知识中。",
  "review.skip": "跳过",
  "review.skipped": "已跳过",
  "review.addNote": "备注",
  "review.localOnly": "为防止 Agent 冒充真人，页面已关闭签字；请在终端运行 node tools/ik-review.mjs 完成人工审核。",
  "review.webSignHint": "签字会绑定当前登录用户，不要求额外验证。",
  "review.deskIncomplete": "本轮没有签字或退回，跳过不计入审核。",
  "review.navigate": "切换条目",
  "review.batchApprove": "一键签字 {count} 条已核对",
  "review.batchApproved": "已批量签字 {count} 条",
  "review.checkingEvidence": "正在核对原文…",
  "review.partitionHint": "{ready} 条原文已命中可批量签字；{attention} 条需逐条确认。",
  "review.deskDone": "本轮核对完成",
  "review.deskSummary": "签字 {approved} · 退回 {rejected} · 跳过 {skipped}",
  "review.historyToggle": "已处理 {count} 条",
  "review.sourceEvidence": "原文依据",
  "review.noSnapshotHint": "未抓取到网页正文快照，请点击「打开原始网页」对照核验。",
  "diff.title": "版本影响变更",
  "diff.versionChange": "版本更新",
  "diff.disputed": "争议 {count}",
  "diff.retracted": "撤回 {count}",
  "diff.revised": "修订 {count}",
  "diff.added": "新增 {count}",
  "diff.type.disputed": "争议",
  "diff.type.retracted": "撤回",
  "diff.type.revised": "修订",
  "diff.type.added": "新增",
  "deliverable.title": "可交付简报",
  "deliverable.kCount": "知识 {count}",
  "deliverable.iCount": "推理 {count}",
  "deliverable.gCount": "缺口 {count}",
  "deliverable.copyMarkdown": "复制 Markdown 简报",
  "deliverable.openPreview": "预览文件",
  "deliverable.backToList": "返回交付物列表",
  "deliverable.previewMissing": "缺少交付物 ID，无法打开预览。",
  "deliverable.interviewQ": "建议访谈问题：{q}",
  "deliverable.clientReady": "对外放行版",
  "deliverable.internalDraft": "内部底稿",
  "deliverable.needsUpdate": "有 {count} 条引用需更新",
  "deliverable.staleBannerTitle": "修订警示：部分引用主张或规则已变更",
  "deliverable.staleReasonRevoked": "主张已驳回或废弃",
  "deliverable.staleReasonRevised": "主张已修订（引用 r{cited}，最新 r{current}）",
  "deliverable.staleReasonRuleSuperseded": "所依赖外部规则已废止",
  "deliverable.staleReasonChanged": "主张状态已变更",
  "deliverable.preflightBlocked": "对外预检未通过（{count} 项阻断）",
  "deliverable.preflightPassed": "对外预检通过",
  "common.backToChat": "返回对话",
  "settings.heading": "行业知识",
  "settings.description": "查看知识库状态、调整常用偏好，或打开完整设置。",
  "setup.activationTitle": "行业知识已启用",
  "setup.activationBody": "还差一步：创建或连接知识库。配置只在 owner 页面可见，研究授权可以稍后再填。",
  "setup.autoTitle": "自动完成配置",
  "setup.autoBody": "Host 会在 DSH 数据目录创建本地 SQLite 知识库并立即启用，不会覆盖已有数据库，也不需要填写路径。旧版本库会先备份再升级。",
  "setup.autoButton": "重试初始化",
  "setup.autoRunning": "正在自动配置…",
  "setup.autoWaiting": "正在等待自动配置完成；如果长时间未就绪，可刷新页面或重启 DSH。",
  "setup.autoTimeout": "自动配置尚未完成。请刷新页面或重启 DSH；仍失败时可展开高级设置检查路径。",
  "setup.autoFailed": "自动配置失败，请重试或展开高级设置。",
  "setup.autoUnavailable": "配置服务尚未就绪，请稍后重试。",
  "setup.autoError.runActive": "有研究操作正在运行，暂时不能自动配置。",
  "setup.autoError.conflict": "配置已在其他位置修改，请刷新后重试。",
  "setup.autoError.busy": "另一个配置操作正在进行，请稍后重试。",
  "setup.autoError.permission": "没有权限创建或读取知识库目录。",
  "setup.autoError.incompatible": "已有数据库与当前插件版本不兼容。",
  "setup.autoError.workspace": "数据库中没有所选工作区。",
  "setup.autoError.failed": "无法自动创建或连接知识库。",
  "setup.autoError.hint": "可重试自动配置；若仍失败，请展开高级设置检查数据库路径与权限。",
  "setup.stepInstalled": "1. 插件已安装",
  "setup.stepInstalledHint": "官方 Plugins 页面已完成下载、校验与启用。",
  "setup.stepConnect": "2. 连接知识库",
  "setup.stepConnectHint": "打开配置，在“实例与数据源”创建空白 SQLite 知识库，或填写已有数据库的绝对路径与工作区。",
  "setup.stepVerify": "3. 验证可用",
  "setup.stepVerifyHint": "保存后确认状态为“已配置”，打开知识面板或调用 knowledge_search。",
  "setup.connectedDetail": "已连接 {workspace}，可以开始检索。",
  "setup.readyTitle": "知识库已就绪",
  "setup.readyBody": "数据源已连接。可以打开面板查看已发布结论，或继续配置研究授权。",
  "setup.openConfiguration": "打开配置",
  "setup.viewDetails": "查看详情",
  "setup.checkingConfiguration": "正在检查知识库配置…",
  "setup.statusCheckFailed": "插件已启用，但暂时无法检查知识库状态；可打开配置查看。",
  "setup.dismiss": "关闭引导",
  "setup.later": "稍后配置",
  "setup.recheck": "重新检查",
  "setup.createWorkspace": "创建空白知识库",
  "setup.creating": "正在创建…",
  "setup.createHint": "填写一个尚不存在的 SQLite 文件绝对路径；父目录必须存在，已有文件不会被覆盖。创建后请保存配置。",
  "setup.created": "空知识库已创建，路径已填入草稿；请检查工作区并保存配置。",
  "setup.createFailed": "无法创建知识库，请检查路径、权限与文件是否已存在。",
  "setup.createPath": "新数据库路径",
  "setup.createWorkspaceId": "工作区 ID",
  "settings.status": "数据源状态",
  "settings.configured": "已配置",
  "settings.connected": "已连接",
  "settings.unconfigured": "未配置",
  "settings.storage": "存储位置",
  "settings.localKnowledgeBase": "本地知识库",
  "settings.currentVersion": "当前版本",
  "settings.version": "v{version}",
  "settings.openConfiguration": "打开设置",
  "settings.count.verified": "已核验 {count} 条",
  "settings.count.pending": "待确认 {count} 条",
  "settings.unconfiguredHint": "打开配置，在“实例与数据源”创建空白知识库或连接已有 SQLite 文件；即时偏好仍可先保存。",
  "settings.mode": "模式",
  "settings.dbPath": "数据库",
  "settings.latest": "最新发布",
  "settings.openPanel": "打开知识面板",
  "settings.openProfile": "打开 profile 配置",
  "settings.profileOpened": "已打开 profile 配置。",
  "settings.profileOpenFailed": "无法打开 profile 配置。",
  "settings.statusRefreshFailed": "状态刷新失败；保存结果以 Host 应答为准。",
  "settings.count.claims": "结论",
  "settings.count.entities": "实体",
  "settings.count.runs": "运行",
  "settings.count.snapshots": "原件",
  "settings.count.releases": "版本",
  "common.enabled": "已启用",
  "common.disabled": "已停用",
  "config.heading": "配置",
  "config.description": "即时偏好在下次操作生效；普通部署配置保存后会重挂载插件。",
  "config.rowSummary": "发布版本与检索偏好",
  "config.volatile.heading": "即时偏好",
  "config.volatile.description": "这些字段不会改变正在运行的研究快照；打开页面或切换入口不会写入磁盘。",
  "config.release.label": "发布版本",
  "config.release.follow": "跟随当前发布",
  "config.release.hint": "影响交互式工具与只读视图；正在运行的研究继续使用其冻结基线。",
  "config.limit.label": "knowledge_search 默认条数",
  "config.limit.unit": "条结果",
  "config.limit.hint": "当一次检索未显式提供 limit 时使用；请输入 1–50 的整数。",
  "config.overridden": "已覆盖",
  "config.inherited": "继承值",
  "config.reset": "恢复继承值",
  "config.dirty": "有未保存更改",
  "config.save": "保存",
  "config.saving": "保存中…",
  "config.discard": "放弃更改",
  "config.saved": "已保存，下次操作将使用新值。",
  "config.saveFailed": "保存失败，草稿已保留。",
  "config.saveFailedDetail": "Host 拒绝了写入且 revision 未变化。请重试，或放弃草稿。",
  "config.conflict": "配置已在其他位置修改，草稿仍保留。",
  "config.conflictHint": "可以查看最新已保存值、基于最新 revision 重试，或放弃草稿。",
  "config.viewLatest": "查看最新",
  "config.retryLatest": "基于新 revision 重试",
  "config.discardDraft": "放弃草稿",
  "config.loading": "正在加载配置…",
  "config.unavailable": "配置不可用",
  "config.unavailableHint": "Host 未暴露 dsh-ik-host；行业知识的其他功能仍可使用。",
  "config.readOnly": "只读",
  "config.readOnlyHint": "当前 profile 不接受配置写入；请打开 profile 配置检查部署设置。",
  "config.invalid.limitRequired": "请输入 1–50 的整数。",
  "config.invalid.limitRange": "请输入 1–50 的整数。",
  "config.invalid.json": "JSON 格式无效。",
  "config.invalid.jsonArray": "请输入 JSON 数组。",
  "config.invalid.jsonObject": "请输入 JSON 对象或 null。",
  "config.invalid.numberRequired": "请输入整数。",
  "config.invalid.numberRange": "请输入 {min}–{max} 之间的整数。",
  "config.releasesFailed": "发布列表加载失败；已保存的选择仍会显示。",
  "config.profileUnavailable": "当前 Client 未提供 profile 配置打开入口。",
  "config.group.instance": "实例与数据源",
  "config.group.research": "研究授权",
  "config.group.workflow": "工作流与证据",
  "config.group.search": "搜索引擎",
  "config.group.pipeline": "工厂管线开关",
  "config.research.enable": "启用研究配置",
  "config.research.disable": "停用研究配置",
  "config.field.notSet": "未设置",
  "config.field.mode": "模式",
  "config.field.autoSetup": "自动初始化",
  "config.hint.autoSetup": "未配置数据库时自动创建本地知识库；连接已有数据库时可关闭。",
  "config.hint.mode": "只读；Host 拒绝在配置页更改模式，请通过 profile 配置管理。",
  "config.field.dbPath": "SQLite 数据库路径",
  "config.hint.dbPath": "SQLite 文件的绝对路径；留空表示不配置。首次使用可在下方创建空白知识库。",
  "config.field.workspaceId": "工作区",
  "config.hint.workspaceId": "查询、发布指针与计数使用的工作区 ID。",
  "config.field.workflow": "研究工作流",
  "config.hint.workflow": "reference 或 factory；未设置表示不指定工作流。",
  "config.field.runId": "Run ID",
  "config.hint.runId": "授权研究运行的 ID。",
  "config.field.sessionId": "Session ID",
  "config.hint.sessionId": "授权边界；Host 会校验当前活动会话。",
  "config.field.workspaceDir": "研究工作目录",
  "config.hint.workspaceDir": "研究原件与 artifact 的绝对目录。",
  "config.field.sources": "来源清单",
  "config.hint.sources": "来源 manifest 的 JSON 数组；签名 URL 与路径属于敏感信息。",
  "config.field.visualModel": "视觉模型",
  "config.hint.visualModel": "包含 provider 与 model 的 JSON 对象，或 null；不要包含凭据。",
  "config.field.doclingDir": "Docling 目录",
  "config.hint.doclingDir": "离线 Docling 目录的绝对路径；留空表示不配置。",
  "config.field.compileScope": "整理范围",
  "config.hint.compileScope": "Factory 整理范围的 JSON 对象，或 null。",
  "config.field.discovery": "取证策略",
  "config.hint.discovery": "取证配置的 JSON 对象，或 null；Host 会校验 Factory 必需字段。",
  "config.field.groundedNarratives": "坐标叙述抽取",
  "config.hint.groundedNarratives": "启用基于坐标的叙述抽取。",
  "config.field.segmentedExtraction": "分段抽取",
  "config.hint.segmentedExtraction": "启用文档分段抽取。",
  "config.field.skipLegacyFreeExtraction": "跳过旧自由抽取",
  "config.hint.skipLegacyFreeExtraction": "跳过旧自由抽取链。",
  "config.field.useDocumentProfile": "DocumentProfile",
  "config.hint.useDocumentProfile": "启用 DocumentProfile。",
  "config.field.diagramRelations": "图形关系通道",
  "config.hint.diagramRelations": "启用图形关系证据通道。",
  "config.field.maxSchemaRepairRetries": "Schema 修复重试次数",
  "config.hint.maxSchemaRepairRetries": "0–1 的整数。",
  "config.field.agentMs": "Agent 超时（毫秒）",
  "config.hint.agentMs": "1,000–600,000 的整数。",
  "config.field.planMs": "规划超时（毫秒）",
  "config.hint.planMs": "1,000–600,000 的整数。",
  "config.field.compileMs": "编译超时（毫秒）",
  "config.hint.compileMs": "1,000–600,000 的整数。",
  "config.field.verifyMs": "核验超时（毫秒）",
  "config.hint.verifyMs": "1,000–600,000 的整数。",
  "config.field.screenMs": "筛选超时（毫秒）",
  "config.hint.screenMs": "1,000–600,000 的整数。",
  "config.field.metasoEnabled": "启用秘塔",
  "config.hint.metasoEnabled": "开启后并行调用秘塔搜索；需要填写 API Key，或在运行环境中设置 METASO_API_KEY。",
  "config.field.metasoApiKey": "秘塔 API Key",
  "config.hint.metasoApiKey": "保存在插件配置中（明文）；留空时读取环境变量 METASO_API_KEY。",
  "config.field.metasoBaseUrl": "秘塔搜索地址",
  "config.hint.metasoBaseUrl": "留空使用 https://metaso.cn/api/v1/search；走代理或私有网关时填写完整地址。",
  "config.field.metasoCount": "秘塔结果数",
  "config.hint.metasoCount": "单次向秘塔请求的结果条数（1–50）。",
  "config.field.metasoTimeoutMs": "秘塔超时（毫秒）",
  "config.hint.metasoTimeoutMs": "单次请求超时；某个引擎超时不会影响其他引擎。",
  "config.field.tavilyEnabled": "启用 Tavily",
  "config.hint.tavilyEnabled": "开启后并行调用 Tavily；需要填写 API Key，或在运行环境中设置 TAVILY_API_KEY。",
  "config.field.tavilyApiKey": "Tavily API Key",
  "config.hint.tavilyApiKey": "保存在插件配置中（明文）；留空时读取环境变量 TAVILY_API_KEY。",
  "config.field.tavilyBaseUrl": "Tavily 搜索地址",
  "config.hint.tavilyBaseUrl": "留空使用 https://api.tavily.com/search；走代理时填写完整地址。",
  "config.field.tavilyCount": "Tavily 结果数",
  "config.hint.tavilyCount": "单次向 Tavily 请求的结果条数（1–50，实际上限 20）。",
  "config.field.tavilySearchDepth": "Tavily 检索深度",
  "config.hint.tavilySearchDepth": "basic 更快，advanced 更准但按 2 次额度计费。",
  "config.field.tavilyTopic": "Tavily 主题",
  "config.hint.tavilyTopic": "general 通用；news 偏新闻；finance 偏财经。",
  "config.field.tavilyTimeoutMs": "Tavily 超时（毫秒）",
  "config.hint.tavilyTimeoutMs": "单次请求超时；某个引擎超时不会影响其他引擎。",
  "config.field.autoSelectProvider": "自动设为默认网页搜索",
  "config.hint.autoSelectProvider": "保存后，若 DSH 的网页搜索提供方仍为「自动」且至少一个引擎有 Key，会自动切换到 ik-multi；已显式选择其他提供方时不覆盖。",
  "config.search.providerHint": "保存后，工厂取证会直接使用这些引擎；对话里的 web_search 还需要在 DSH 的 Web 搜索设置中选择「Industry Knowledge 多引擎搜索（ik-multi）」。",
  "config.search.probeTitle": "连通性测试",
  "config.search.probePlaceholder": "测试问题（可选）",
  "config.search.probeRun": "测试连接",
  "config.search.probeRunning": "测试中…",
  "config.search.probeHint": "使用当前草稿中的引擎配置实际请求一次；不会保存配置，也不会写入知识库。",
  "config.search.probeFailed": "测试请求失败，请检查 Key、地址或网络。",
  "config.search.probeQuery": "测试问题：{query}",
  "config.search.probeOk": "成功 · {count} 条 · {ms}ms",
  "config.search.probeError": "失败 · {code}",
  "config.advanced.heading": "高级部署配置",
  "config.advanced.disclosure": "高级设置",
  "config.advanced.description": "仅 owner 可用。普通字段由 Host 校验，并通过 profile 配置编辑器保存。",
  "config.advanced.unavailable": "owner-only 配置服务不可用。",
  "config.advanced.warning": "保存会重挂载插件，但不会自动冻结正在运行的研究 Run。",
  "config.advanced.activeRuns": "当前有 {count} 个研究操作正在运行；结束后才能保存高级配置。",
  "config.advanced.activeRunsLabel": "活动 Run",
  "config.advanced.dirty": "有未保存更改",
  "config.advanced.clean": "没有未保存更改",
  "config.advanced.validateSave": "校验并保存",
  "config.advanced.validating": "校验中…",
  "config.advanced.saved": "部署配置已保存。",
  "config.advanced.remount": "已保存，插件正在重挂载；请等待恢复后再开始新的 Run。",
  "config.advanced.failed": "高级保存失败，草稿已保留。",
  "config.advanced.conflict": "部署配置已在其他位置修改；请重新加载后再重试。",
  "config.advanced.mergeBlocked": "最新配置已移除本次编辑所在的上级段落，无法自动合并。请重新加载，或显式恢复整段后再保存。",
  "config.advanced.restoreSections": "显式恢复整段",
  "config.advanced.reload": "重新加载最新值",
  "config.advanced.retry": "基于新 revision 重试",
  "config.advanced.discard": "放弃草稿",
  "config.advanced.readOnly": "Host 报告当前配置为只读。",
  "config.advanced.loadFailed": "无法加载部署配置。",
  "config.advanced.retryLoad": "重试",
  "config.advanced.jsonHint": "JSON；留空表示 {empty}。",
  "header.chipHint": "打开行业知识面板",
  "header.chipLabel": "行业知识 · {release} · {count} 条结论",
  "header.chipTitle": "行业知识",
  "header.chipVerified": "{count} 已核",
  "header.chipPending": "{count} 待审",
  "panel.title": "行业知识",
  "panel.subtitle": "只读知识资产浏览器",
  "panel.summary": "{claims} 条已发布 · {entities} 个实体",
  "panel.connected": "已连接 · 当前版本 {version}，{date} 发布",
  "tab.overview": "概览",
  "tab.pending": "待确认",
  "tab.more": "更多",
  "more.runs": "研究记录",
  "more.deliverables": "交付物",
  "common.settings": "设置",
  "common.refresh": "刷新",
  "common.retry": "重试",
  "common.loading": "加载中…",
  "tab.knowledge": "知识库",
  "tab.pipeline": "生产",
  "tab.gaps": "缺口",
  "overview.verified": "可直接引用",
  "overview.pending": "待你确认",
  "overview.gaps": "最近一批待补问题",
  "overview.unitClaims": "条",
  "overview.unitQuestions": "个",
  "overview.verifiedNote": "已核验并进入当前版本 {version} 的结论",
  "overview.pendingNote": "研究产出、还没有人工签字的结论",
  "overview.gapsNote": "公开资料回答不了的问题，全部批次去重",
  "overview.next": "下一步",
  "overview.nextTitle": "{count} 条研究结论等你确认",
  "overview.nextNote": "签字会绑定当前登录用户，不要求额外验证。",
  "overview.reviewAction": "去签字",
  "overview.recent": "最近研究",
  "overview.allRuns": "查看全部 {count} 批",
  "overview.runSummary": "候选 {candidates} 条，自动核验通过 {supported} 条，需人工核对 {insufficient} 条",
  "overview.versionChange": "{version} 相对 {base} 结论数增加 {count} 条",
  "overview.noVersionChange": "{version} 与上一版结论数相同",
  "overview.deliverables": "交付物",
  "overview.deliverableVersion": "第 {version} 版",
  "overview.final": "定稿",
  "overview.draft": "草稿",
  "overview.deliverableClaims": "引用 {count} 条结论",
  "overview.basedOn": "基于 {version}",
  "overview.unbound": "未绑定版本",
  "overview.updated": "更新时间",
  "overview.sourceFile": "源文件",
  "overview.noDeliverables": "还没有交付物",
  "overview.noDeliverablesHint": "完成研究并登记交付物后，会显示在这里。",
  "pending.intro": "签字会绑定当前登录用户，不要求额外验证。",
  "pending.group.open": "原文打不开",
  "pending.group.parse": "原文解析失败",
  "pending.group.quote": "摘录未逐字匹配",
  "pending.group.supported": "自动核验通过",
  "pending.group.other": "其他卡点",
  "pending.next.open": "打开原文链接人工核对",
  "pending.next.parse": "换来源或人工核对 PDF",
  "pending.next.quote": "在原文页里比对摘录",
  "pending.next.supported": "可以直接签字",
  "pending.next.other": "人工核对",
  "pending.needsJudgment": "需人工判断",
  "pending.sourceUnknown": "来源未记录",
  "pending.source": "来源",
  "pending.quote": "摘录",
  "pending.quoteEmpty": "这条没有摘录。",
  "pending.reason": "核验理由",
  "pending.reasonUnknown": "未记录",
  "pending.run": "研究批次",
  "pending.allRuns": "全部批次",
  "pending.empty": "没有待确认结论",
  "pending.emptyHint": "当前筛选条件下没有待确认内容。",
  "pending.expandAll": "全部展开",
  "pending.collapseAll": "全部收起",
  "pending.evidenceCount": "{count} 条证据",
  "pending.notePlaceholder": "可选：填写审核意见或驳回原因…",
  "common.expand": "展开",
  "common.collapse": "收起",
  "update.check": "检查更新",
  "update.checking": "检查中…",
  "update.available": "发现新版本",
  "update.upToDate": "已是最新",
  "update.failed": "检查更新失败",
  "update.copyLink": "复制安装链接",
  "update.copied": "已复制链接",
  "update.dismiss": "关闭",
  "update.howToUpgrade": "在 DSH 插件页移除旧版后粘贴安装链接即可升级，本地知识库数据自动保留并无损迁移。",
  "setup.title": "未配置工作区",
  "setup.pathUnavailable": "知识库路径不可用",
  "setup.pathUnavailableHint": "配置中的数据库文件不存在或不可读取。请打开配置修正绝对路径，或创建新的空白知识库。",
  "setup.body": "这个面板读取插件配置里的 SQLite 知识库。请打开配置，创建空白知识库或连接已有数据库。",
  "setup.hint": "填写绝对路径并保存后，Host 会校验数据库与工作区；保存完成后插件自动重挂载，无需手工编辑 YAML。",
  "setup.profile": "配置文件",
  "setup.workspace": "工作区",
  "filter.release": "版本",
  "filter.releaseOption": "v{seq} · {date}（{claims} 条）",
  "filter.compare": "对比基线",
  "filter.compareNone": "不对比",
  "filter.entity": "主体",
  "filter.allEntities": "全部主体",
  "filter.search": "检索",
  "filter.searchPlaceholder": "检索结论 / 原文…",
  "filter.versionCompare": "版本对比",
  "filter.pendingLink": "另有 {count} 条待确认，",
  "filter.pendingAction": "去处理",
  "filter.onlyAdded": "只看新增",
  "filter.count": "共 {count} 条",
  "filter.claims": "结论列表",
  "filter.showMore": "显示更多（剩余 {count}）",
  "filter.empty": "暂无结论",
  "filter.emptyHint": "当前筛选条件下没有已发布结论。",
  "claim.noEntity": "未指定主体",
  "claim.noTime": "时点未知",
  "claim.noTimeNeutral": "时点未记录",
  "claim.evidenceCount": "依据 {count} 条",
  "claimType.descriptive": "描述性结论",
  "claimType.prescriptive": "规范性结论",
  "claimType.definition": "定义性结论",
  "entityType.Enterprise": "企业",
  "entityType.OrganizationUnit": "组织单元",
  "entityType.Position": "岗位",
  "entityType.Metric": "指标",
  "entityType.Control": "控制项",
  "entityType.ManagementPattern": "管理模式",
  "entityType.PracticeCase": "实践案例",
  "entityType.other": "其他对象",
  "polarity.positive": "正向",
  "polarity.negative": "反向",
  "polarity.mixed": "混合",
  "polarity.other": "未标注",
  "claim.added": "本版新增",
  "claim.type": "结论",
  "detail.empty": "选择一条结论",
  "detail.emptyHint": "选择左侧列表中的结论，在这里查看原文与适用范围。",
  "detail.back": "返回列表",
  "detail.statement": "结论",
  "detail.scope": "适用范围",
  "detail.scopeEmpty": "未记录适用范围",
  "detail.evidence": "证据（{count}）",
  "detail.evidenceEmpty": "暂无绑定证据",
  "detail.provenance": "来源",
  "detail.claimId": "内容编号",
  "detail.release": "知识版本",
  "detail.revision": "修订",
  "detail.polarity": "极性",
  "evidence.verified": "物理复开已核验",
  "evidence.checking": "核验中…",
  "evidence.unverified": "未核验",
  "evidence.binding": "原文关联",
  "evidence.pageNo": "第 {page} 页",
  "evidence.unverifiedHint": "未能在本地原件中复开该引文。",
  "evidence.showPage": "查看原页",
  "evidence.hidePage": "收起原页",
  "evidence.openPdf": "打开原件 PDF",
  "evidence.openSource": "打开原始网页",
  "evidence.pageUnavailable": "原页读取失败。",
  "evidence.quoteNotFound": "原页中未定位到该引文。",
  "evidence.pageMissing": "未挂载本地原件（或仅文本摘录）。",
  "pipeline.empty": "暂无生产 Run",
  "pipeline.emptyHint": "完成一次研究运行后，这里会出现漏斗与核验记录。",
  "pipeline.run": "运行",
  "pipeline.funnel": "生产过程漏斗",
  "pipeline.coverageTitle": "本批研究覆盖进度",
  "pipeline.coverageHint": "只统计本批必答问题；已入库覆盖按当前版本成员计算。",
  "pipeline.plan": "1. 规划问题槽",
  "pipeline.spec": "研究规范",
  "pipeline.discover": "2. 取证轮次",
  "pipeline.discoverSub": "命中证据 {count} 条",
  "pipeline.compile": "3. 整理候选",
  "pipeline.compileSub": "延迟/延后 {count} 条",
  "pipeline.verify": "4. 独立核验",
  "pipeline.verifySub": "矛盾 {contradicted} · 不足 {insufficient}",
  "pipeline.ledger": "5. 模型开销",
  "pipeline.calls": "{count} 次",
  "pipeline.tokens": "{tokens} tokens",
  "pipeline.rounds": "取证与筛选轨迹（{count}）",
  "pipeline.noRounds": "暂无取证轮次记录",
  "pipeline.colSlot": "槽位",
  "pipeline.colQuery": "查询 / 来源",
  "pipeline.colIssuer": "发行人",
  "pipeline.colDisposition": "筛选结果",
  "pipeline.colEvidence": "证据 ID",
  "pipeline.decisions": "核验裁决明细（{count}）",
  "pipeline.noDecisions": "暂无核验裁决记录",
  "pipeline.colClaim": "结论 ID",
  "pipeline.colOutcome": "裁决",
  "pipeline.colScopeReview": "需核时点",
  "pipeline.colReason": "核验理由",
  "pipeline.review": "待核时点",
  "pipeline.clear": "明确",
  "pipeline.updated": "最近更新 {time} · 共 {count} 个运行",
  "pipeline.noRequest": "未记录研究问题",
  "pipeline.deferredUnknown": "延后未记录",
  "pipeline.usageUnknown": "未记录",
  "pipeline.usageUnknownHint": "本批没有用量回执",
  "pipeline.colSource": "来源",
  "pipeline.colAction": "操作",
  "pipeline.provenance": "溯源信息",
  "pipeline.runId": "研究批次编号",
  "pipeline.baseRelease": "基线版本",
  "pipeline.producedRelease": "产出版本",
  "runState.awaiting_review": "已完成，待确认",
  "runState.completed": "已完成",
  "runState.failed": "执行失败",
  "runState.created": "已创建",
  "runState.other": "状态未记录",
  "disposition.admitted": "已采信",
  "disposition.unverified_quote": "摘录未匹配",
  "disposition.rejected": "未采信",
  "disposition.other": "待判断",
  "outcome.supported": "自动核验通过",
  "outcome.contradicted": "与原文矛盾",
  "outcome.insufficient": "需人工核对",
  "outcome.other": "待判断",
  "gaps.empty": "暂无缺口数据",
  "gaps.emptyHint": "当前工作区还没有可汇总的研究问题。",
  "gaps.hint": "公开资料回答不了，或需要访谈和原件补证的问题；相同问题跨批次去重。",
  "gaps.domain.verify": "待核对原件",
  "gaps.domain.research": "本轮研究问题",
  "gaps.domain.other": "未分类",
  "gaps.latestOnly": "当前显示最近一批研究的问题，更早批次尚未汇总。",
  "gaps.scopeLabel": "问题范围",
  "gaps.scopeAll": "全部批次",
  "gaps.scopeLatest": "最近一批",
  "gaps.summaryLine": "{total} 个问题 · {gap} 个知识缺口 · {verify} 份待核对原件 · {research} 个研究问题",
  "gaps.groupGaps": "知识缺口",
  "gaps.groupVerify": "待核对原件",
  "gaps.groupResearch": "研究问题",
  "gaps.statusAnswer.missing": "无法回答",
  "gaps.statusAnswer.partial": "部分有证据",
  "gaps.statusAnswer.answered": "已有结论",
  "gaps.statusAnswer.needs_source_check": "待核对",
  "gaps.claimCount": "{count} 条结论",
  "gaps.copyPrompt": "去补",
  "gaps.copiedPrompt": "已复制提示词",
  "gaps.openRuns": "去研究记录",
  "modality.actual": "实际",
  "modality.planned": "计划",
  "modality.estimated": "估计",
  "modality.other": "其他",
  "dimension.enterprise": "主体",
  "dimension.time": "时点",
  "dimension.business": "业务",
  "dimension.geography": "地区",
  "dimension.product": "产品 / 分部",
  "dimension.scenario": "场景",
  "dimension.segment": "分部",
  "dimension.industry": "行业",
  "dimension.validTime": "有效期",
  "dimension.other": "其他维度",
  "dimension.unspecified": "未指定",
  "gaps.coverage.evidence": "证据覆盖 (Evidence)",
  "gaps.coverage.candidate": "候选覆盖 (Candidate)",
  "gaps.coverage.verified": "核验覆盖 (Verified)",
  "gaps.coverage.published": "已入库覆盖",
  "gaps.coverageTitle": "研究覆盖进度",
  "gaps.summary": "已发布 {published} 条 · 有原文依据 {evidence} 条",
  "gaps.slotsTitle": "研究问题与缺口账本（{count}）",
  "gaps.colSlot": "槽位",
  "gaps.colDomain": "知识域",
  "gaps.colQuestion": "研究问题与反证条件",
  "gaps.colEvidence": "有原文依据",
  "gaps.colStatus": "状态",
  "gaps.noSlots": "当前工作区尚无冻结问题槽",
  "gaps.counter": "反证：{text}",
  "gaps.evidenceCount": "{count} 条",
  "gaps.status.missing": "缺失",
  "gaps.status.partial": "部分",
  "gaps.status.evidence_only": "仅有证据"
};
var en = {
  "artifactTab.title": "Knowledge copilot",
  "artifactTab.empty": "No artifact to show yet",
  "artifactTab.emptyHint": "Comparison tables, briefs, research results, and version changes will open here automatically.",
  "artifactTab.autoFollow": "Follow new artifacts",
  "artifactTab.back": "← Back to artifact",
  "artifactTab.reviewHint": "Review each new finding before it enters the latest version.",
  "artifactTab.reviewEmpty": "No new findings are waiting for review.",
  "artifactTab.summary": "30-second summary",
  "artifactTab.reviewNote": "Optional: add a review note or rejection reason",
  "review.approved": "Signed and published to the latest version",
  "review.rejected": "Rejected and excluded from the latest version",
  "review.note": "Review note",
  "claimTab.title": "Finding",
  "claimTab.empty": "No claim selected",
  "claimTab.emptyHint": "Open a claim from a tool result or the right-tab entry.",
  "claimTab.notFound": "Finding not found",
  "claimTab.notFoundHint": "It may not exist in the current release.",
  "claimTab.openPanel": "Open in main panel",
  "claimTab.hint": "This tab remembers the last claim.",
  "tool.search": "Knowledge search",
  "tool.trace": "Finding trace",
  "tool.gaps": "Coverage gaps",
  "tool.status": "Isolation status",
  "tool.hits": "{count} hits",
  "tool.noHits": "No published claim matched.",
  "tool.supported": "Verified quote (ready to cite)",
  "tool.unsupported": "No verified quote yet",
  "tool.noStatement": "No statement available.",
  "tool.openRight": "View source",
  "tool.openArtifact": "View in sidebar",
  "tool.openPanel": "Open knowledge panel",
  "tool.toolCount": "{count} tools",
  "tool.enumerated": "Enumerated",
  "tool.notEnumerated": "Not enumerated",
  "tool.result": "Result",
  "tool.failed": "The tool failed.",
  "tool.emptyResult": "The tool returned no content.",
  "judgment.title": "Judgment",
  "judgment.downgraded": "(citation guidance adjusted to source support)",
  "judgment.verifySource": "Source",
  "judgment.fillGap": "Research",
  "judgment.copiedPrompt": "Prompt copied",
  "judgment.defaultPrompt": "Please research and fill the gap: {gap}. Show a plan preview first.",
  "status.verified": "Verified (ready to cite)",
  "status.pending_review": "Pending review (internal only)",
  "status.disputed": "Disputed",
  "status.inference_only": "Inference only",
  "status.gap": "Insufficient evidence",
  "status.stale": "Potentially stale",
  "evidence.copyQuote": "Copy quote",
  "evidence.copied": "Copied",
  "filter.status": "Status",
  "filter.statusAll": "All statuses",
  "research.previewTitle": "Research plan preview",
  "research.noAutoPublish": "Will not auto-publish (saved as pending review)",
  "research.confirmStart": "Confirm & start research",
  "research.existingHits": "{count} existing hits",
  "research.runningTitle": "Research in progress",
  "research.runningHint": "Results will be saved as pending review.",
  "research.doneTitle": "Research ready for review",
  "research.persistedCount": "{count} new findings awaiting review",
  "research.stage.planning": "Plan",
  "research.stage.discovering": "Search",
  "research.stage.compiling": "Compile",
  "research.stage.verifying": "Verify",
  "research.stage.persisting": "Save",
  "research.stage.completed": "Completed",
  "research.stage.failed": "Failed",
  "matrix.title": "Comparison matrix",
  "matrix.rows": "{count} rows",
  "matrix.entityCol": "Entity",
  "matrix.copyMarkdown": "Copy Markdown",
  "review.approve": "Approve & publish",
  "review.reject": "Reject",
  "review.submitting": "Submitting…",
  "review.rejectedTitle": "Draft rejected",
  "review.rejectedHint": "This draft has been marked rejected and excluded from retrieval.",
  "review.skip": "Skip",
  "review.skipped": "Skipped",
  "review.addNote": "Note",
  "review.localOnly": "Signing is disabled in the browser so an agent cannot impersonate a human. Run node tools/ik-review.mjs in a terminal to review.",
  "review.webSignHint": "Signing is bound to the current signed-in user and needs no extra verification.",
  "review.deskIncomplete": "No findings were signed or rejected. Skips do not count as review.",
  "review.navigate": "Navigate",
  "review.batchApprove": "Batch approve {count} verified",
  "review.batchApproved": "Batch approved {count} findings",
  "review.checkingEvidence": "Checking sources…",
  "review.partitionHint": "{ready} verified quotes ready for batch approval; {attention} need individual review.",
  "review.deskDone": "Review complete",
  "review.deskSummary": "Approved {approved} · Rejected {rejected} · Skipped {skipped}",
  "review.historyToggle": "{count} processed",
  "review.sourceEvidence": "Source evidence",
  "review.noSnapshotHint": "No webpage snapshot captured; open the source page to verify.",
  "diff.title": "Version changes",
  "diff.versionChange": "Version update",
  "diff.disputed": "Disputed {count}",
  "diff.retracted": "Retracted {count}",
  "diff.revised": "Revised {count}",
  "diff.added": "Added {count}",
  "diff.type.disputed": "Disputed",
  "diff.type.retracted": "Retracted",
  "diff.type.revised": "Revised",
  "diff.type.added": "Added",
  "deliverable.title": "Deliverable brief",
  "deliverable.kCount": "Knowledge {count}",
  "deliverable.iCount": "Inference {count}",
  "deliverable.gCount": "Gap {count}",
  "deliverable.copyMarkdown": "Copy Markdown brief",
  "deliverable.openPreview": "Preview file",
  "deliverable.backToList": "Back to deliverables",
  "deliverable.previewMissing": "A deliverable ID is required to open this preview.",
  "deliverable.interviewQ": "Suggested interview question: {q}",
  "deliverable.clientReady": "Client-ready",
  "deliverable.internalDraft": "Internal draft",
  "deliverable.needsUpdate": "{count} stale citations",
  "deliverable.staleBannerTitle": "Revision alert: cited claims or rules have changed",
  "deliverable.staleReasonRevoked": "Claim rejected or deprecated",
  "deliverable.staleReasonRevised": "Claim revised (cited r{cited}, current r{current})",
  "deliverable.staleReasonRuleSuperseded": "Cited official rule superseded",
  "deliverable.staleReasonChanged": "Claim status changed",
  "deliverable.preflightBlocked": "Preflight blocked ({count} issues)",
  "deliverable.preflightPassed": "Preflight passed",
  "common.backToChat": "Back to chat",
  "settings.heading": "Industry knowledge",
  "settings.description": "Check the knowledge base, adjust common preferences, or open full configuration.",
  "setup.activationTitle": "Industry knowledge is enabled",
  "setup.activationBody": "One step remains: create or connect a knowledge base. Configuration is owner-only; research authorization can wait.",
  "setup.autoTitle": "Automatic setup",
  "setup.autoBody": "The Host creates a local SQLite knowledge base under the DSH data directory, saves the defaults, and makes it ready to use. Existing databases are never overwritten and no path is required.",
  "setup.autoButton": "Retry setup",
  "setup.autoRunning": "Configuring automatically…",
  "setup.autoWaiting": "Waiting for automatic setup to finish. If it takes too long, refresh the page or restart DSH.",
  "setup.autoTimeout": "Automatic setup has not finished. Refresh the page or restart DSH; if it still fails, expand advanced settings to inspect the path.",
  "setup.autoFailed": "Automatic setup failed. Retry, or expand advanced settings.",
  "setup.autoUnavailable": "The configuration service is not ready yet. Try again shortly.",
  "setup.autoError.runActive": "A research operation is active, so automatic setup is paused.",
  "setup.autoError.conflict": "Configuration changed elsewhere. Refresh and retry.",
  "setup.autoError.busy": "Another configuration operation is in progress. Try again shortly.",
  "setup.autoError.permission": "Permission to create or read the knowledge base directory was denied.",
  "setup.autoError.incompatible": "The existing database is incompatible with this plugin version.",
  "setup.autoError.workspace": "The selected workspace does not exist in the database.",
  "setup.autoError.failed": "Could not create or connect the knowledge base automatically.",
  "setup.autoError.hint": "Retry automatic setup. If it still fails, expand advanced settings to check the database path and permissions.",
  "setup.stepInstalled": "1. Plugin installed",
  "setup.stepInstalledHint": "The official Plugins page downloaded, validated, and enabled the bundle.",
  "setup.stepConnect": "2. Connect a knowledge base",
  "setup.stepConnectHint": "Open configuration and create an empty SQLite database under Instance & data source, or enter an existing absolute database path and workspace.",
  "setup.stepVerify": "3. Verify it works",
  "setup.stepVerifyHint": "After saving, confirm Configured, then open the knowledge panel or call knowledge_search.",
  "setup.connectedDetail": "Connected to {workspace}. Search is ready.",
  "setup.readyTitle": "Knowledge base ready",
  "setup.readyBody": "The data source is connected. Open the panel to browse published claims or continue with research authorization.",
  "setup.openConfiguration": "Open configuration",
  "setup.viewDetails": "View details",
  "setup.checkingConfiguration": "Checking knowledge base configuration…",
  "setup.statusCheckFailed": "The plugin is enabled, but its knowledge base status could not be checked. Open configuration to inspect it.",
  "setup.dismiss": "Dismiss guide",
  "setup.later": "Configure later",
  "setup.recheck": "Check again",
  "setup.createWorkspace": "Create empty knowledge base",
  "setup.creating": "Creating…",
  "setup.createHint": "Enter an absolute path to a SQLite file that does not exist. Its parent must exist; existing files are never overwritten. Save configuration after creation.",
  "setup.created": "Empty knowledge base created and added to the draft. Check the workspace and save configuration.",
  "setup.createFailed": "Could not create the knowledge base. Check the path, permissions, and whether the file already exists.",
  "setup.createPath": "New database path",
  "setup.createWorkspaceId": "Workspace ID",
  "settings.status": "Data source",
  "settings.configured": "Configured",
  "settings.connected": "Connected",
  "settings.unconfigured": "Not configured",
  "settings.storage": "Storage",
  "settings.localKnowledgeBase": "Local knowledge base",
  "settings.currentVersion": "Current version",
  "settings.version": "v{version}",
  "settings.openConfiguration": "Open settings",
  "settings.count.verified": "{count} verified",
  "settings.count.pending": "{count} pending review",
  "settings.unconfiguredHint": "Open configuration to create an empty knowledge base or connect an existing SQLite file under Instance & data source. Immediate preferences can still be saved now.",
  "settings.mode": "Mode",
  "settings.dbPath": "Database",
  "settings.latest": "Latest release",
  "settings.openPanel": "Open knowledge panel",
  "settings.openProfile": "Open profile config",
  "settings.profileOpened": "Opened the profile config.",
  "settings.profileOpenFailed": "Could not open the profile config.",
  "settings.statusRefreshFailed": "Status refresh failed; the Host response remains authoritative.",
  "settings.count.claims": "Findings",
  "settings.count.entities": "Entities",
  "settings.count.runs": "Runs",
  "settings.count.snapshots": "Sources",
  "settings.count.releases": "Versions",
  "common.enabled": "Enabled",
  "common.disabled": "Disabled",
  "config.heading": "Configuration",
  "config.description": "Immediate preferences apply to the next operation; ordinary deployment changes remount the plugin.",
  "config.rowSummary": "Version and search preferences",
  "config.volatile.heading": "Immediate preferences",
  "config.volatile.description": "These fields do not change a running research snapshot. Opening a page or switching entries never writes to disk.",
  "config.release.label": "Version",
  "config.release.follow": "Follow current release",
  "config.release.hint": "Affects interactive tools and read-only views; running research keeps its frozen baseline.",
  "config.limit.label": "knowledge_search default limit",
  "config.limit.unit": "results",
  "config.limit.hint": "Used when a search call does not provide limit. Enter a whole number from 1 to 50.",
  "config.overridden": "Overridden",
  "config.inherited": "Inherited",
  "config.reset": "Restore inherited value",
  "config.dirty": "Unsaved changes",
  "config.save": "Save",
  "config.saving": "Saving…",
  "config.discard": "Discard",
  "config.saved": "Saved. The next operation will use the new values.",
  "config.saveFailed": "Save failed. Your draft is unchanged.",
  "config.saveFailedDetail": "The Host rejected the write without a revision change. Retry, or discard the draft.",
  "config.conflict": "Configuration changed elsewhere. Your draft is still here.",
  "config.conflictHint": "View the latest saved values, retry the same draft against the latest revision, or discard it.",
  "config.viewLatest": "View latest",
  "config.retryLatest": "Retry with latest revision",
  "config.discardDraft": "Discard draft",
  "config.loading": "Loading configuration…",
  "config.unavailable": "Configuration is unavailable",
  "config.unavailableHint": "The Host did not expose dsh-ik-host. Other Industry knowledge features remain available.",
  "config.readOnly": "Read-only",
  "config.readOnlyHint": "This profile does not accept configuration writes. Open the profile config to inspect deployment settings.",
  "config.invalid.limitRequired": "Enter a whole number from 1 to 50.",
  "config.invalid.limitRange": "Enter a whole number from 1 to 50.",
  "config.invalid.json": "Invalid JSON.",
  "config.invalid.jsonArray": "Enter a JSON array.",
  "config.invalid.jsonObject": "Enter a JSON object or null.",
  "config.invalid.numberRequired": "Enter a whole number.",
  "config.invalid.numberRange": "Enter a whole number from {min} to {max}.",
  "config.releasesFailed": "The release list could not be loaded; the saved selection is still shown.",
  "config.profileUnavailable": "This client does not provide a profile config opener.",
  "config.group.instance": "Instance & data source",
  "config.group.research": "Research authorization",
  "config.group.workflow": "Workflow & evidence",
  "config.group.search": "Search engines",
  "config.group.pipeline": "Factory pipeline switches",
  "config.research.enable": "Enable research config",
  "config.research.disable": "Disable research config",
  "config.field.notSet": "Not set",
  "config.field.mode": "Mode",
  "config.field.autoSetup": "Automatic initialization",
  "config.hint.autoSetup": "Create a local knowledge base when no database is configured. Turn this off when connecting an existing database.",
  "config.hint.mode": "Read-only; the Host rejects mode changes here. Manage it through the profile config.",
  "config.field.dbPath": "SQLite database path",
  "config.hint.dbPath": "Absolute path to the SQLite file; leave empty for none. First-time users can create an empty knowledge base below.",
  "config.field.workspaceId": "Workspace",
  "config.hint.workspaceId": "Workspace ID used by queries, release pointers, and counts.",
  "config.field.workflow": "Research workflow",
  "config.hint.workflow": "reference or factory; not set leaves the workflow unspecified.",
  "config.field.runId": "Run ID",
  "config.hint.runId": "ID of the authorized research run.",
  "config.field.sessionId": "Session ID",
  "config.hint.sessionId": "Authorization boundary; the Host validates the active session.",
  "config.field.workspaceDir": "Research workspace directory",
  "config.hint.workspaceDir": "Absolute directory for research sources and artifacts.",
  "config.field.sources": "Sources",
  "config.hint.sources": "JSON array of source manifests. Signed URLs and paths are sensitive.",
  "config.field.visualModel": "Visual model",
  "config.hint.visualModel": "JSON object with provider and model, or null. Do not include credentials.",
  "config.field.doclingDir": "Docling directory",
  "config.hint.doclingDir": "Absolute offline Docling directory; leave empty for none.",
  "config.field.compileScope": "Compile scope",
  "config.hint.compileScope": "JSON object for the Factory compile scope, or null.",
  "config.field.discovery": "Discovery policy",
  "config.hint.discovery": "JSON object for discovery, or null. The Host validates Factory requirements.",
  "config.field.groundedNarratives": "Grounded narratives",
  "config.hint.groundedNarratives": "Enable coordinate-grounded narrative extraction.",
  "config.field.segmentedExtraction": "Segmented extraction",
  "config.hint.segmentedExtraction": "Enable segmented document extraction.",
  "config.field.skipLegacyFreeExtraction": "Skip legacy free extraction",
  "config.hint.skipLegacyFreeExtraction": "Skip the legacy free-extraction chain.",
  "config.field.useDocumentProfile": "DocumentProfile",
  "config.hint.useDocumentProfile": "Enable DocumentProfile.",
  "config.field.diagramRelations": "Diagram relations",
  "config.hint.diagramRelations": "Enable the diagram relation evidence channel.",
  "config.field.maxSchemaRepairRetries": "Schema repair retries",
  "config.hint.maxSchemaRepairRetries": "Whole number from 0 to 1.",
  "config.field.agentMs": "Agent timeout (ms)",
  "config.hint.agentMs": "Whole number from 1,000 to 600,000.",
  "config.field.planMs": "Planning timeout (ms)",
  "config.hint.planMs": "Whole number from 1,000 to 600,000.",
  "config.field.compileMs": "Compile timeout (ms)",
  "config.hint.compileMs": "Whole number from 1,000 to 600,000.",
  "config.field.verifyMs": "Verification timeout (ms)",
  "config.hint.verifyMs": "Whole number from 1,000 to 600,000.",
  "config.field.screenMs": "Screening timeout (ms)",
  "config.hint.screenMs": "Whole number from 1,000 to 600,000.",
  "config.field.metasoEnabled": "Enable Metaso",
  "config.hint.metasoEnabled": "Runs Metaso in parallel. Requires an API key here or METASO_API_KEY in the runtime environment.",
  "config.field.metasoApiKey": "Metaso API key",
  "config.hint.metasoApiKey": "Stored in the plugin config (plain text). When empty, METASO_API_KEY is used.",
  "config.field.metasoBaseUrl": "Metaso endpoint",
  "config.hint.metasoBaseUrl": "Leave empty for https://metaso.cn/api/v1/search; set a full URL for a proxy or private gateway.",
  "config.field.metasoCount": "Metaso result count",
  "config.hint.metasoCount": "Results requested from Metaso per query (1–50).",
  "config.field.metasoTimeoutMs": "Metaso timeout (ms)",
  "config.hint.metasoTimeoutMs": "Per-request timeout. One engine timing out does not block the others.",
  "config.field.tavilyEnabled": "Enable Tavily",
  "config.hint.tavilyEnabled": "Runs Tavily in parallel. Requires an API key here or TAVILY_API_KEY in the runtime environment.",
  "config.field.tavilyApiKey": "Tavily API key",
  "config.hint.tavilyApiKey": "Stored in the plugin config (plain text). When empty, TAVILY_API_KEY is used.",
  "config.field.tavilyBaseUrl": "Tavily endpoint",
  "config.hint.tavilyBaseUrl": "Leave empty for https://api.tavily.com/search; set a full URL when using a proxy.",
  "config.field.tavilyCount": "Tavily result count",
  "config.hint.tavilyCount": "Results requested from Tavily per query (1–50; the API caps at 20).",
  "config.field.tavilySearchDepth": "Tavily search depth",
  "config.hint.tavilySearchDepth": "basic is faster; advanced is more precise but costs 2 credits.",
  "config.field.tavilyTopic": "Tavily topic",
  "config.hint.tavilyTopic": "general for the open web; news for current events; finance for financial sources.",
  "config.field.tavilyTimeoutMs": "Tavily timeout (ms)",
  "config.hint.tavilyTimeoutMs": "Per-request timeout. One engine timing out does not block the others.",
  "config.field.autoSelectProvider": "Auto-select as default web search",
  "config.hint.autoSelectProvider": "After saving, if the DSH web search provider is still Automatic and at least one engine has a key, switch it to ik-multi. An explicit provider choice is never overridden.",
  "config.search.providerHint": 'After saving, factory discovery uses these engines directly. For chat web_search, select "Industry Knowledge 多引擎搜索 (ik-multi)" in the DSH web search settings as well.',
  "config.search.probeTitle": "Connectivity test",
  "config.search.probePlaceholder": "Test query (optional)",
  "config.search.probeRun": "Test connection",
  "config.search.probeRunning": "Testing…",
  "config.search.probeHint": "Sends one real request with the engine settings in the current draft. It neither saves the config nor writes to the knowledge base.",
  "config.search.probeFailed": "The test request failed. Check the key, endpoint, and network.",
  "config.search.probeQuery": "Test query: {query}",
  "config.search.probeOk": "OK · {count} results · {ms}ms",
  "config.search.probeError": "Failed · {code}",
  "config.advanced.heading": "Advanced deployment configuration",
  "config.advanced.disclosure": "Advanced settings",
  "config.advanced.description": "Owner-only. Ordinary fields are validated by the Host and saved through the profile config editor.",
  "config.advanced.unavailable": "The owner-only configuration service is unavailable.",
  "config.advanced.warning": "Saving remounts the plugin. It does not freeze active research runs.",
  "config.advanced.activeRuns": "A research operation is active ({count}). Advanced save is disabled until it finishes.",
  "config.advanced.activeRunsLabel": "Active runs",
  "config.advanced.dirty": "Unsaved changes",
  "config.advanced.clean": "No unsaved changes",
  "config.advanced.validateSave": "Validate & save",
  "config.advanced.validating": "Validating…",
  "config.advanced.saved": "Deployment configuration saved.",
  "config.advanced.remount": "Saved. The plugin is being remounted; wait for it to return before starting another run.",
  "config.advanced.failed": "Advanced save failed. Your draft is unchanged.",
  "config.advanced.conflict": "Deployment configuration changed elsewhere. Reload before retrying.",
  "config.advanced.mergeBlocked": "The latest config removed a parent section containing your edits, so they cannot be merged automatically. Reload, or explicitly restore the whole section before saving.",
  "config.advanced.restoreSections": "Restore whole sections",
  "config.advanced.reload": "Reload latest",
  "config.advanced.retry": "Retry with latest revision",
  "config.advanced.discard": "Discard draft",
  "config.advanced.readOnly": "The Host reports this configuration as read-only.",
  "config.advanced.loadFailed": "Could not load deployment configuration.",
  "config.advanced.retryLoad": "Retry",
  "config.advanced.jsonHint": "JSON. Empty means {empty}.",
  "header.chipHint": "Open industry knowledge",
  "header.chipLabel": "Industry knowledge · {release} · {count} findings",
  "header.chipTitle": "Knowledge",
  "header.chipVerified": "{count} verified",
  "header.chipPending": "{count} pending",
  "panel.title": "Industry knowledge",
  "panel.subtitle": "Read-only knowledge asset browser",
  "panel.summary": "{claims} published · {entities} entities",
  "panel.connected": "Connected · current version {version}, published {date}",
  "tab.overview": "Overview",
  "tab.pending": "Needs review",
  "tab.more": "More",
  "more.runs": "Research history",
  "more.deliverables": "Deliverables",
  "common.settings": "Settings",
  "common.refresh": "Refresh",
  "common.retry": "Retry",
  "common.loading": "Loading…",
  "tab.knowledge": "Knowledge",
  "tab.pipeline": "Production",
  "tab.gaps": "Gaps",
  "overview.verified": "Ready to cite",
  "overview.pending": "Needs your review",
  "overview.gaps": "Latest open questions",
  "overview.unitClaims": "findings",
  "overview.unitQuestions": "questions",
  "overview.verifiedNote": "Verified findings in current version {version}",
  "overview.pendingNote": "Research output without a signed review",
  "overview.gapsNote": "Questions public sources cannot answer, deduplicated across all runs",
  "overview.next": "Next step",
  "overview.nextTitle": "{count} research findings need your review",
  "overview.nextNote": "Signing is bound to the current signed-in user and needs no extra verification.",
  "overview.reviewAction": "Review and sign",
  "overview.recent": "Recent research",
  "overview.allRuns": "View all {count} runs",
  "overview.runSummary": "{candidates} candidates, {supported} automatically verified, {insufficient} need human review",
  "overview.versionChange": "Version {version} has {count} more findings than {base}",
  "overview.noVersionChange": "Version {version} has the same finding count as the previous version",
  "overview.deliverables": "Deliverables",
  "overview.deliverableVersion": "Version {version}",
  "overview.final": "Final",
  "overview.draft": "Draft",
  "overview.deliverableClaims": "{count} cited findings",
  "overview.basedOn": "Based on {version}",
  "overview.unbound": "No version bound",
  "overview.updated": "Updated",
  "overview.sourceFile": "Source file",
  "overview.noDeliverables": "No deliverables yet",
  "overview.noDeliverablesHint": "Deliverables appear here after research and registration.",
  "pending.intro": "Signing is bound to the current signed-in user and needs no extra verification.",
  "pending.group.open": "Source cannot be opened",
  "pending.group.parse": "Source parsing failed",
  "pending.group.quote": "Quote not matched",
  "pending.group.supported": "Automatically verified",
  "pending.group.other": "Other blockers",
  "pending.next.open": "Open the source and check it manually",
  "pending.next.parse": "Use another source or check the PDF manually",
  "pending.next.quote": "Compare the quote on the source page",
  "pending.next.supported": "Ready to sign",
  "pending.next.other": "Check manually",
  "pending.needsJudgment": "Needs judgment",
  "pending.sourceUnknown": "Source not recorded",
  "pending.source": "Source",
  "pending.quote": "Quote",
  "pending.quoteEmpty": "No quote recorded.",
  "pending.reason": "Verification reason",
  "pending.reasonUnknown": "Not recorded",
  "pending.run": "Research run",
  "pending.allRuns": "All runs",
  "pending.empty": "No findings need review",
  "pending.emptyHint": "No pending findings match the current filters.",
  "pending.expandAll": "Expand all",
  "pending.collapseAll": "Collapse all",
  "pending.evidenceCount": "{count} evidences",
  "pending.notePlaceholder": "Optional review note or rejection reason…",
  "common.expand": "Expand",
  "common.collapse": "Collapse",
  "update.check": "Check updates",
  "update.checking": "Checking…",
  "update.available": "Update available",
  "update.upToDate": "Up to date",
  "update.failed": "Update check failed",
  "update.copyLink": "Copy install link",
  "update.copied": "Copied",
  "update.dismiss": "Dismiss",
  "update.howToUpgrade": "Remove the old plugin in DSH Plugins and install with the copied link; your local SQLite knowledge base is preserved and migrated automatically.",
  "setup.title": "Workspace not configured",
  "setup.pathUnavailable": "Knowledge base path unavailable",
  "setup.pathUnavailableHint": "The configured database file is missing or unreadable. Open configuration to correct the absolute path or create a new empty knowledge base.",
  "setup.body": "This panel reads the configured SQLite knowledge base. Open configuration to create an empty knowledge base or connect an existing database.",
  "setup.hint": "Enter an absolute path and save. The Host validates the database and workspace, then remounts the plugin; no manual YAML editing is needed.",
  "setup.profile": "Config file",
  "setup.workspace": "Workspace",
  "filter.release": "Version",
  "filter.releaseOption": "v{seq} · {date} ({claims} claims)",
  "filter.compare": "Baseline",
  "filter.compareNone": "None",
  "filter.entity": "Entity",
  "filter.allEntities": "All entities",
  "filter.search": "Search",
  "filter.searchPlaceholder": "Search claims / quotes…",
  "filter.versionCompare": "Version comparison",
  "filter.pendingLink": "{count} more findings need review. ",
  "filter.pendingAction": "Review them",
  "filter.onlyAdded": "Added only",
  "filter.count": "{count} claims",
  "filter.claims": "Findings",
  "filter.showMore": "Show more ({count} left)",
  "filter.empty": "No claims",
  "filter.emptyHint": "No published claim matches the current filters.",
  "claim.noEntity": "No entity",
  "claim.noTime": "Unknown time",
  "claim.noTimeNeutral": "Time not recorded",
  "claim.evidenceCount": "{count} sources",
  "claimType.descriptive": "Descriptive finding",
  "claimType.prescriptive": "Prescriptive finding",
  "claimType.definition": "Definition",
  "entityType.Enterprise": "Company",
  "entityType.OrganizationUnit": "Organization unit",
  "entityType.Position": "Position",
  "entityType.Metric": "Metric",
  "entityType.Control": "Control",
  "entityType.ManagementPattern": "Management pattern",
  "entityType.PracticeCase": "Practice case",
  "entityType.other": "Other object",
  "polarity.positive": "Positive",
  "polarity.negative": "Negative",
  "polarity.mixed": "Mixed",
  "polarity.other": "Not specified",
  "claim.added": "Added",
  "claim.type": "Finding",
  "detail.empty": "Select a finding",
  "detail.emptyHint": "Pick a finding in the list to inspect its source and scope.",
  "detail.back": "Back to list",
  "detail.statement": "Statement",
  "detail.scope": "Applicability",
  "detail.scopeEmpty": "No scope recorded",
  "detail.evidence": "Evidence ({count})",
  "detail.evidenceEmpty": "No bound evidence",
  "detail.provenance": "Source details",
  "detail.claimId": "Finding ID",
  "detail.release": "Knowledge version",
  "detail.revision": "Revision",
  "detail.polarity": "Polarity",
  "evidence.verified": "Physical reopen verified",
  "evidence.checking": "Checking…",
  "evidence.unverified": "Not verified",
  "evidence.binding": "Source link",
  "evidence.pageNo": "Page {page}",
  "evidence.unverifiedHint": "The quote could not be reopened in the local source.",
  "evidence.showPage": "Show page",
  "evidence.hidePage": "Hide page",
  "evidence.openPdf": "Open source PDF",
  "evidence.openSource": "Open source page",
  "evidence.pageUnavailable": "Failed to read the page.",
  "evidence.quoteNotFound": "Quote not found on this page.",
  "evidence.pageMissing": "Local source not mounted (text excerpt only).",
  "pipeline.empty": "No production runs",
  "pipeline.emptyHint": "A research run will show its funnel and verification records here.",
  "pipeline.run": "Run",
  "pipeline.funnel": "Production funnel",
  "pipeline.coverageTitle": "Coverage for this run",
  "pipeline.coverageHint": "Required questions in this run only. Published coverage uses current release membership.",
  "pipeline.plan": "1. Plan slots",
  "pipeline.spec": "Research spec",
  "pipeline.discover": "2. Discovery rounds",
  "pipeline.discoverSub": "{count} evidence hits",
  "pipeline.compile": "3. Compile candidates",
  "pipeline.compileSub": "{count} deferred",
  "pipeline.verify": "4. Independent verify",
  "pipeline.verifySub": "Contradicted {contradicted} · Insufficient {insufficient}",
  "pipeline.ledger": "5. Model ledger",
  "pipeline.calls": "{count} calls",
  "pipeline.tokens": "{tokens} tokens",
  "pipeline.rounds": "Discovery and screening ({count})",
  "pipeline.noRounds": "No discovery rounds recorded",
  "pipeline.colSlot": "Slot",
  "pipeline.colQuery": "Query / source",
  "pipeline.colIssuer": "Issuer",
  "pipeline.colDisposition": "Disposition",
  "pipeline.colEvidence": "Evidence",
  "pipeline.decisions": "Verification decisions ({count})",
  "pipeline.noDecisions": "No decisions recorded",
  "pipeline.colClaim": "Finding",
  "pipeline.colOutcome": "Outcome",
  "pipeline.colScopeReview": "Applicability review",
  "pipeline.colReason": "Reason",
  "pipeline.review": "Needs review",
  "pipeline.clear": "Clear",
  "pipeline.updated": "Updated {time} · {count} runs",
  "pipeline.noRequest": "No research question recorded",
  "pipeline.deferredUnknown": "Deferred count not recorded",
  "pipeline.usageUnknown": "Not recorded",
  "pipeline.usageUnknownHint": "This run has no usage receipt",
  "pipeline.colSource": "Source",
  "pipeline.colAction": "Action",
  "pipeline.provenance": "Provenance",
  "pipeline.runId": "Run ID",
  "pipeline.baseRelease": "Base version",
  "pipeline.producedRelease": "Produced version",
  "runState.awaiting_review": "Completed, needs review",
  "runState.completed": "Completed",
  "runState.failed": "Failed",
  "runState.created": "Created",
  "runState.other": "Status not recorded",
  "disposition.admitted": "Admitted",
  "disposition.unverified_quote": "Quote not matched",
  "disposition.rejected": "Rejected",
  "disposition.other": "Needs judgment",
  "outcome.supported": "Automatically verified",
  "outcome.contradicted": "Contradicted by source",
  "outcome.insufficient": "Needs human review",
  "outcome.other": "Needs judgment",
  "gaps.empty": "No gap data",
  "gaps.emptyHint": "This workspace has no research questions to aggregate yet.",
  "gaps.hint": "Questions public sources cannot answer, or that need interviews and source documents. Repeated questions are deduplicated across runs.",
  "gaps.domain.verify": "Sources to check",
  "gaps.domain.research": "Current research question",
  "gaps.domain.other": "Unclassified",
  "gaps.latestOnly": "Showing the latest research batch only. Earlier batches are not aggregated yet.",
  "gaps.scopeLabel": "Question scope",
  "gaps.scopeAll": "All runs",
  "gaps.scopeLatest": "Latest run",
  "gaps.summaryLine": "{total} questions · {gap} knowledge gaps · {verify} sources to check · {research} research questions",
  "gaps.groupGaps": "Knowledge gaps",
  "gaps.groupVerify": "Sources to check",
  "gaps.groupResearch": "Research questions",
  "gaps.statusAnswer.missing": "Unanswered",
  "gaps.statusAnswer.partial": "Partly evidenced",
  "gaps.statusAnswer.answered": "Answered",
  "gaps.statusAnswer.needs_source_check": "Needs source check",
  "gaps.claimCount": "{count} findings",
  "gaps.copyPrompt": "Research",
  "gaps.copiedPrompt": "Prompt copied",
  "gaps.openRuns": "Research history",
  "modality.actual": "Actual",
  "modality.planned": "Planned",
  "modality.estimated": "Estimated",
  "modality.other": "Other",
  "dimension.enterprise": "Entity",
  "dimension.time": "Time",
  "dimension.business": "Business",
  "dimension.geography": "Geography",
  "dimension.product": "Product / segment",
  "dimension.scenario": "Scenario",
  "dimension.segment": "Segment",
  "dimension.industry": "Industry",
  "dimension.validTime": "Valid time",
  "dimension.other": "Other dimension",
  "dimension.unspecified": "Unspecified",
  "gaps.coverage.evidence": "Evidence coverage",
  "gaps.coverage.candidate": "Candidate coverage",
  "gaps.coverage.verified": "Verified coverage",
  "gaps.coverage.published": "Published coverage",
  "gaps.coverageTitle": "Research coverage progress",
  "gaps.summary": "{published} published · {evidence} verified source quotes",
  "gaps.slotsTitle": "Research questions and gap ledger ({count})",
  "gaps.colSlot": "Slot",
  "gaps.colDomain": "Domain",
  "gaps.colQuestion": "Question and counter-condition",
  "gaps.colEvidence": "Verified source quotes",
  "gaps.colStatus": "Status",
  "gaps.noSlots": "No frozen question slots in this workspace",
  "gaps.counter": "Counter: {text}",
  "gaps.evidenceCount": "{count}",
  "gaps.status.missing": "Missing",
  "gaps.status.partial": "Partial",
  "gaps.status.evidence_only": "Evidence only"
};

// src/client/styles.css
var styles_default = "/* 行业知识面板：只消费 --dsw-alias-* 语义 token；中性描边 0.5px。 */\n\n.ik-panel {\n  box-sizing: border-box;\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  background: var(--dsw-alias-bg-layer-1);\n  color: var(--dsw-alias-label-primary);\n}\n\n.ik-header {\n  display: flex;\n  align-items: flex-start;\n  gap: 12px;\n  padding: 16px 24px 12px;\n}\n\n.ik-header-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }\n.ik-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; }\n.ik-sub { margin: 0; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.ik-sub-wrap { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); white-space: normal; overflow-wrap: anywhere; }\n.ik-header-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; flex: none; }\n.ik-update-banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 0 24px 10px; padding: 10px 14px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); flex: none; }\n.ik-update-banner-main { display: flex; flex-direction: column; gap: 4px; flex: 1 1 260px; min-width: 0; }\n.ik-update-banner-actions { display: flex; align-items: center; gap: 6px; flex: none; }\n\n.ik-btn {\n  appearance: none;\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  height: 28px;\n  padding: 0 10px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  font-size: 12.5px;\n  line-height: 18px;\n  cursor: pointer;\n}\n.ik-btn:hover { background: var(--dsw-alias-bg-base); }\n.ik-btn:disabled { opacity: 0.5; cursor: default; }\n.ik-btn-icon { width: 28px; padding: 0; justify-content: center; }\n.ik-btn-ghost { border-color: transparent; background: transparent; }\n.ik-btn-ghost:hover { background: var(--dsw-alias-bg-layer-2); }\n.ik-btn-brand { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); }\n.ik-btn-brand:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 88%, var(--dsw-alias-label-primary)); }\n\n.ik-tabs {\n  display: flex;\n  gap: 4px;\n  padding: 0 24px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l1);\n  flex: none;\n}\n.ik-tab {\n  appearance: none;\n  border: 0;\n  background: transparent;\n  padding: 8px 10px 9px;\n  margin-bottom: -0.5px;\n  border-bottom: 2px solid transparent;\n  color: var(--dsw-alias-label-secondary);\n  font: inherit;\n  font-size: 12.5px;\n  line-height: 18px;\n  cursor: pointer;\n}\n.ik-tab:hover { color: var(--dsw-alias-label-primary); }\n.ik-tab[aria-selected='true'] { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-brand-primary); font-weight: 500; }\n.ik-tab-count { margin-left: 4px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }\n.ik-more { position: relative; }\n.ik-more-menu { position: absolute; z-index: 30; top: calc(100% + 4px); right: 0; min-width: 150px; padding: 4px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); box-shadow: 0 8px 24px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent); }\n.ik-more-item { display: block; width: 100%; border: 0; border-radius: 7px; padding: 7px 10px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; text-align: left; cursor: pointer; }\n.ik-more-item:hover { background: var(--dsw-alias-bg-base); }\n.seg { display: inline-flex; align-items: center; padding: 2px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); }\n.seg button { border: 0; border-radius: 6px; padding: 4px 10px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; }\n.seg button[aria-pressed='true'] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }\n\n.ik-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }\n.ik-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 16px 24px 28px; display: flex; flex-direction: column; gap: 12px; }\n.ik-scroll > * { flex: 0 0 auto; }\n\n.ik-toolbar {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 8px;\n  padding: 10px 24px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l1);\n  flex: none;\n}\n.ik-field { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); }\n.ik-input, .ik-select {\n  height: 28px;\n  padding: 0 8px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-base);\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  font-size: 12.5px;\n  line-height: 18px;\n  outline: none;\n  max-width: 280px;\n}\n.ik-input:focus, .ik-select:focus { border-color: var(--dsw-alias-brand-primary); }\n.ik-input::placeholder { color: var(--dsw-alias-label-secondary); }\n.ik-check { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); cursor: pointer; }\n.ik-spacer { flex: 1; }\n\n.ik-knowledge { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(260px, 340px) minmax(0, 1fr); }\n.ik-list { min-height: 0; overflow: auto; border-right: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-list-empty { padding: 24px; }\n.ik-claim {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  width: 100%;\n  padding: 10px 14px;\n  border: 0;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l1);\n  background: transparent;\n  color: inherit;\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n}\n.ik-claim:hover { background: var(--dsw-alias-bg-base); }\n.ik-claim[aria-current='true'] { background: var(--dsw-alias-bg-layer-2); box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary); }\n.ik-claim-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }\n.ik-claim-muted { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }\n.ik-claim-text { font-size: 12.5px; line-height: 19px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }\n.ik-search-field { flex: 1 1 220px; min-width: 180px; }\n.ik-search-field .ik-input { width: 100%; max-width: none; }\n.ik-toolbar-disclosure { position: relative; }\n.ik-toolbar-disclosure summary { cursor: pointer; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); padding: 4px 2px; }\n.ik-toolbar-disclosure-body { position: absolute; z-index: 20; top: 28px; left: 0; display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); box-shadow: 0 8px 24px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent); min-width: 280px; }\n\n.ik-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  padding: 1px 7px;\n  border-radius: 999px;\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-secondary);\n  font-size: 11px;\n  line-height: 16px;\n  white-space: nowrap;\n}\n.ik-chip-brand { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); }\n.ik-chip-success { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent); color: var(--dsw-alias-state-success-primary); }\n.ik-chip-warn { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 16%, transparent); color: var(--dsw-alias-state-warn-primary); }\n.ik-chip-error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent); color: var(--dsw-alias-state-error-primary); }\n.ik-mono { font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); font-size: 11.5px; }\n\n.ik-detail { min-width: 0; min-height: 0; overflow: auto; padding: 18px 24px 28px; display: flex; flex-direction: column; gap: 14px; }\n.ik-detail-head { display: flex; flex-direction: column; gap: 6px; }\n.ik-detail-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 600; }\n.ik-detail-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }\n.ik-statement { margin: 0; font-size: 13.5px; line-height: 22px; }\n.ik-section { display: flex; flex-direction: column; gap: 6px; }\n.ik-section-title { font-size: 12px; line-height: 17px; font-weight: 600; color: var(--dsw-alias-label-secondary); }\n.ik-card { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }\n.ik-cardhead { display: flex; align-items: center; gap: 8px; }\n.ik-setup-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-top: 4px; }\n.ik-overview-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }\n.ik-overview-metric { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); color: inherit; font: inherit; text-align: left; cursor: pointer; }\n.ik-overview-metric:hover { background: var(--dsw-alias-bg-layer-2); }\n.ik-overview-metric-label { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); }\n.ik-overview-metric-value { font-size: 24px; line-height: 32px; font-weight: 600; font-variant-numeric: tabular-nums; }\n.ik-overview-metric-value span { margin-left: 4px; font-size: 12px; font-weight: 400; color: var(--dsw-alias-label-secondary); }\n.ik-overview-metric-note { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-secondary); }\n.ik-overview-next-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 600; }\n.ik-overview-run { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 8px 0; border-top: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-overview-run-question { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; line-height: 19px; }\n.ik-overview-run-time { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }\n.ik-overview-run-summary { grid-column: 1 / -1; font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-secondary); }\n.ik-overview-deliverable { display: flex; flex-direction: column; gap: 6px; padding: 8px 0; border-top: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-overview-deliverable-title { font-size: 13px; line-height: 20px; font-weight: 500; }\n.ik-toolbar-inset { padding: 0; border: 0; }\n.ik-pending-group { border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }\n.ik-pending-group-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; width: 100%; border: 0; border-radius: 10px 10px 0 0; padding: 10px 14px; background: var(--dsw-alias-bg-layer-2); color: inherit; font: inherit; text-align: left; cursor: pointer; }\n.ik-pending-group[data-collapsed='true'] .ik-pending-group-head { border-radius: 10px; }\n.ik-pending-group-head:hover { background: var(--dsw-alias-bg-base); }\n.ik-pending-group-caret { font-size: 12px; color: var(--dsw-alias-label-secondary); width: 12px; flex: none; }\n.ik-pending-group-next { max-width: 100%; }\n.ik-pending-group-body { display: flex; flex-direction: column; }\n.ik-pending-row { border-top: 0.5px solid var(--dsw-alias-border-l1); display: flex; flex-direction: column; }\n.ik-pending-row.is-open { background: var(--dsw-alias-bg-base); }\n.ik-pending-main { display: flex; flex-direction: column; gap: 6px; width: 100%; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; padding: 12px 14px; cursor: pointer; }\n.ik-pending-main:hover { background: var(--dsw-alias-bg-base); }\n.ik-pending-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; width: 100%; }\n.ik-pending-text { font-size: 13px; line-height: 20px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }\n.ik-pending-row.is-open .ik-pending-text { display: block; -webkit-line-clamp: unset; overflow: visible; white-space: pre-wrap; }\n.ik-pending-toggle { font-size: 11.5px; color: var(--dsw-alias-brand-primary); font-weight: 500; white-space: nowrap; }\n.ik-pending-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 0 14px 12px; }\n.ik-pending-detail { display: flex; flex-direction: column; gap: 12px; padding: 0 14px 14px; border-top: 0.5px dashed var(--dsw-alias-border-l1); padding-top: 12px; }\n.ik-pending-evidences { display: flex; flex-direction: column; gap: 10px; }\n.ik-pending-evidence-item { display: flex; flex-direction: column; gap: 6px; }\n.ik-pending-quote { max-height: 220px; overflow-y: auto; padding: 8px 12px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); }\n.ik-pending-footer { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-top: 8px; border-top: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-pending-note { flex: 1 1 200px; min-width: 160px; }\n.ik-pending-footer-actions { display: flex; align-items: center; gap: 8px; flex: none; }\n.ik-kv { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; font-size: 12px; line-height: 18px; }\n.ik-kv dt { color: var(--dsw-alias-label-secondary); }\n.ik-kv dd { margin: 0; overflow-wrap: anywhere; }\n.ik-quote { margin: 0; padding: 2px 0 2px 10px; border-left: 1px solid var(--dsw-alias-border-l2); font-size: 12.5px; line-height: 20px; color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; }\n.ik-page { margin: 0; max-height: 220px; overflow: auto; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; line-height: 19px; white-space: pre-wrap; overflow-wrap: anywhere; }\n.ik-page mark { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent); color: inherit; border-radius: 3px; }\n.ik-link { color: var(--dsw-alias-brand-primary); text-decoration: none; font-weight: 500; }\n.ik-link:hover { text-decoration: underline dotted; text-underline-offset: 3px; }\n\n.ik-empty {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 6px;\n  padding: 28px 24px;\n  border: 0.5px dashed var(--dsw-alias-border-l2);\n  border-radius: 10px;\n  color: var(--dsw-alias-label-secondary);\n  text-align: center;\n  font-size: 12.5px;\n  line-height: 19px;\n}\n.ik-error { align-items: flex-start; text-align: left; color: var(--dsw-alias-label-primary); }\n.ik-error-title { font-weight: 600; }\n.ik-error-hint { color: var(--dsw-alias-label-secondary); }\n\n.ik-skeleton { height: 12px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); animation: ik-pulse 1.4s ease-in-out infinite; }\n.ik-skeleton-row { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; }\n@keyframes ik-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }\n@media (prefers-reduced-motion: reduce) { .ik-skeleton { animation: none; } }\n\n.ik-funnel { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }\n.ik-funnel-step { padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); display: flex; flex-direction: column; gap: 2px; }\n.ik-funnel-label { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary); }\n.ik-funnel-num { font-size: 18px; line-height: 26px; font-weight: 600; font-variant-numeric: tabular-nums; }\n.ik-funnel-sub { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }\n\n.ik-coverage { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }\n.ik-coverage-card { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }\n.ik-coverage-label { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary); }\n.ik-coverage-num { font-size: 17px; line-height: 24px; font-weight: 600; font-variant-numeric: tabular-nums; }\n.ik-bar { height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }\n.ik-bar-fill { height: 100%; background: var(--dsw-alias-brand-primary); border-radius: 999px; }\n\n.ik-table-wrap { overflow: auto; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; }\n.ik-table { width: 100%; border-collapse: collapse; font-size: 12px; line-height: 18px; }\n.ik-table th { position: sticky; top: 0; padding: 7px 10px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-weight: 600; text-align: left; white-space: nowrap; }\n.ik-table td { padding: 7px 10px; border-top: 0.5px solid var(--dsw-alias-border-l1); vertical-align: top; overflow-wrap: anywhere; }\n.ik-table code { font-size: 11.5px; }\n.ik-deliverable-title { border: 0; padding: 0; background: transparent; color: inherit; font: inherit; font-weight: 600; text-align: left; cursor: pointer; }\n.ik-deliverable-title:hover { color: var(--dsw-alias-state-business-primary); }\n.ik-deliverable-preview { display: flex; flex-direction: column; gap: 12px; padding: 16px; }\n.ik-deliverable-content { margin: 0; padding: 16px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: 12px/1.75 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }\n.ik-gapgroup { border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; overflow: hidden; }\n.ik-gapgroup-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 14px; background: var(--dsw-alias-bg-layer-2); }\n.ik-gaprow { display: flex; align-items: flex-start; gap: 12px; padding: 12px 14px; border-top: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-gap-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }\n.ik-gap-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }\n.ik-gap-q { font-size: 12.5px; line-height: 20px; overflow-wrap: anywhere; }\n\n.ik-setup { max-width: 720px; }\n.ik-code { margin: 0; padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-size: 11.5px; line-height: 18px; white-space: pre-wrap; overflow-wrap: anywhere; }\n\n@media (max-width: 960px) {\n  .ik-funnel { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .ik-coverage { grid-template-columns: minmax(0, 1fr); }\n  .ik-overview-metrics { grid-template-columns: minmax(0, 1fr); }\n}\n@media (max-width: 900px) {\n  .ik-header, .ik-toolbar, .ik-tabs { padding-left: 16px; padding-right: 16px; }\n  .ik-scroll, .ik-detail { padding-left: 16px; padding-right: 16px; }\n  .ik-knowledge { grid-template-columns: minmax(0, 1fr); }\n  .ik-knowledge[data-drill='detail'] .ik-list { display: none; }\n  .ik-knowledge[data-drill='list'] .ik-detail { display: none; }\n  .ik-list { border-right: 0; }\n}\n@media (max-width: 640px) {\n  .ik-funnel { grid-template-columns: minmax(0, 1fr); }\n  .ik-gaprow { flex-direction: column; }\n}\n.ik-detail-back { display: none; }\n@media (max-width: 900px) { .ik-detail-back { display: inline-flex; } }\n\n.ik-claimtab {\n  box-sizing: border-box;\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  overflow: auto;\n  padding: 12px 14px;\n  background: var(--dsw-alias-bg-layer-1);\n  color: var(--dsw-alias-label-primary);\n}\n.ik-claimtab-actions { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }\n\n.ik-tool-rows { display: flex; flex-direction: column; gap: 4px; }\n.ik-tool-row {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 6px 8px;\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-2);\n  font-size: 12px;\n  line-height: 18px;\n}\n.ik-tool-row-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }\n.ik-tool-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }\n.ik-tool-pre {\n  margin: 0;\n  max-height: 180px;\n  overflow: auto;\n  font-size: 11.5px;\n  line-height: 17px;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n.ik-settings { display: flex; flex-direction: column; gap: 14px; max-width: 780px; padding: 4px 0 24px; }\n.ik-settings-title { margin: 0 0 2px; font-size: 16px; line-height: 24px; font-weight: 600; }\n.ik-settings-card {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  padding: 14px 16px;\n  border: 0.5px solid var(--dsw-alias-border-l1);\n  border-radius: 10px;\n  background: var(--dsw-alias-bg-base);\n}\n.ik-settings-cardhead { display: flex; align-items: center; gap: 8px; font-size: 13px; line-height: 19px; font-weight: 600; }\n.ik-settings-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }\n.ik-settings-counts { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }\n.ik-settings-count {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  padding: 8px 10px;\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-2);\n}\n.ik-settings-countnum { font-size: 16px; line-height: 23px; font-weight: 600; font-variant-numeric: tabular-nums; }\n\n.ik-list-foot { display: flex; justify-content: center; padding: 10px 14px; }\n\n.ik-header-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  height: 24px;\n  padding: 0 9px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 999px;\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-secondary);\n  font: inherit;\n  font-size: 11.5px;\n  line-height: 16px;\n  white-space: nowrap;\n  cursor: pointer;\n}\n.ik-header-chip:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); }\n.ik-header-chip-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); flex: none; }\n.ik-header-chip-sep { opacity: 0.5; }\n.ik-detail-section { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }\n\n/* Official-page activation and first-run setup. */\n.ik-activation, .ik-setup-guide { gap: 12px; }\n.ik-setup-copy { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }\n.ik-setup-steps { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }\n.ik-setup-steps li { display: grid; grid-template-columns: minmax(120px, max-content) minmax(0, 1fr); gap: 12px; padding: 8px 10px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); }\n.ik-setup-steps li > span { font-size: 12px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-primary); }\n.ik-setup-steps p { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }\n.ik-setup-steps .ik-setup-done > span { color: var(--dsw-alias-state-success-primary); }\n.ik-setup-steps .ik-setup-current { box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary); }\n.ik-workspace-create { background: var(--dsw-alias-bg-layer-2); }\n.ik-config-create-action { display: flex; align-items: flex-end; justify-content: flex-end; }\n.ik-config-create-action .ik-btn { min-height: 32px; }\n.ik-config-disclosure { border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }\n.ik-config-disclosure summary { padding: 12px 14px; color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 18px; font-weight: 500; cursor: pointer; }\n.ik-config-disclosure summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; border-radius: 10px; }\n.ik-config-disclosure-body { display: flex; flex-direction: column; gap: 14px; padding: 0 14px 14px; }\n.ik-auto-setup-action { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }\n.ik-auto-setup-action .ik-btn { min-height: 32px; }\n@media (max-width: 640px) {\n  .ik-setup-steps li { grid-template-columns: minmax(0, 1fr); gap: 3px; }\n  .ik-config-create-action { justify-content: flex-start; }\n}\n\n/* Configuration forms: local controls consuming only Host theme tokens. */\n.ik-config-surface { display: flex; flex-direction: column; gap: 14px; min-width: 0; }\n.ik-config-row { max-width: 860px; }\n.ik-config-heading { display: flex; flex-direction: column; gap: 3px; }\n.ik-config-form { gap: 12px; }\n.ik-config-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }\n.ik-config-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }\n.ik-config-field-wide { grid-column: 1 / -1; }\n.ik-config-labelrow { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-height: 24px; }\n.ik-config-labelrow label { font-size: 12.5px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary); }\n.ik-config-control {\n  box-sizing: border-box;\n  width: 100%;\n  max-width: none;\n  min-height: 32px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-base);\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  font-size: 12.5px;\n  line-height: 18px;\n}\n.ik-config-control:focus { border-color: var(--dsw-alias-brand-primary); }\n.ik-config-control:disabled { opacity: 0.55; cursor: default; }\n.ik-config-readonly { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); cursor: default; }\n.ik-textarea {\n  min-height: 132px;\n  padding: 8px 10px;\n  resize: vertical;\n  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);\n  font-size: 11.5px;\n  line-height: 17px;\n}\n.ik-config-number { display: flex; align-items: center; gap: 8px; }\n.ik-config-number .ik-config-control { max-width: 120px; }\n.ik-config-reset { min-height: 24px; height: auto; padding: 0 4px; font-size: 11.5px; }\n.ik-field-hint { margin: 0; font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }\n.ik-field-error { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }\n.ik-config-group { display: flex; flex-direction: column; gap: 10px; padding-top: 12px; border-top: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-config-grouphead { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }\n.ik-config-group-title { margin: 0; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-secondary); }\n.ik-form-alert {\n  display: flex;\n  flex-direction: column;\n  align-items: flex-start;\n  gap: 5px;\n  padding: 10px 12px;\n  border: 0.5px solid var(--dsw-alias-border-l1);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-primary);\n  font-size: 12px;\n  line-height: 18px;\n  overflow-wrap: anywhere;\n}\n.ik-form-alert:focus { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }\n.ik-form-alert-warn { border-color: var(--dsw-alias-state-warn-primary); }\n.ik-form-alert-error { border-color: var(--dsw-alias-state-error-primary); }\n.ik-form-alert-success { border-color: var(--dsw-alias-state-success-primary); }\n.ik-form-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 3px; }\n.ik-form-footer { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding-top: 12px; border-top: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-form-footer .ik-btn { min-height: 32px; }\n.ik-switch {\n  appearance: none;\n  position: relative;\n  flex: none;\n  width: 38px;\n  height: 22px;\n  padding: 0;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 999px;\n  background: var(--dsw-alias-bg-layer-2);\n  cursor: pointer;\n}\n.ik-switch::after {\n  content: '';\n  position: absolute;\n  top: 2px;\n  left: 2px;\n  width: 16px;\n  height: 16px;\n  border-radius: 50%;\n  background: var(--dsw-alias-label-secondary);\n  transition: transform 120ms ease;\n}\n.ik-switch[aria-checked='true'] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }\n.ik-switch[aria-checked='true']::after { background: var(--dsw-alias-bg-layer-1); transform: translateX(16px); }\n.ik-switch:disabled { opacity: 0.5; cursor: default; }\n.ik-btn:focus-visible, .ik-input:focus-visible, .ik-select:focus-visible, .ik-textarea:focus-visible, .ik-switch:focus-visible, .ik-link:focus-visible {\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: 2px;\n}\n.ik-sr-only {\n  position: absolute;\n  width: 1px;\n  height: 1px;\n  padding: 0;\n  margin: -1px;\n  overflow: hidden;\n  clip: rect(0, 0, 0, 0);\n  white-space: nowrap;\n  border: 0;\n}\n@media (max-width: 640px) {\n  .ik-settings { padding-left: 0; padding-right: 0; }\n  .ik-settings-card { padding: 12px; }\n  .ik-config-grid { grid-template-columns: minmax(0, 1fr); }\n  .ik-config-field-wide { grid-column: auto; }\n  .ik-form-footer { align-items: stretch; flex-direction: column-reverse; }\n  .ik-form-footer .ik-btn { width: 100%; justify-content: center; }\n  .ik-form-actions { align-items: stretch; flex-direction: column; }\n  .ik-form-actions .ik-btn { width: 100%; justify-content: center; }\n  .ik-config-control { min-height: 36px; }\n  .ik-switch { width: 42px; height: 24px; }\n  .ik-switch::after { width: 18px; height: 18px; }\n  .ik-switch[aria-checked='true']::after { transform: translateX(18px); }\n}\n\n.ik-tool-stmt {\n  font-size: 12.5px;\n  line-height: 19px;\n  color: var(--dsw-alias-label-primary);\n  overflow-wrap: anywhere;\n}\n.ik-tool-row:hover { background: var(--dsw-alias-bg-base); }\n.ik-btn { transition: background 120ms ease, color 120ms ease; }\n.ik-btn:active:not(:disabled) { transform: translateY(0.5px); }\n.ik-artifact-tab { gap: 12px; padding: 0; }\n.ik-artifact-toolbar {\n  position: sticky;\n  top: 0;\n  z-index: 1;\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 8px;\n  padding: 10px 12px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l1);\n  background: var(--dsw-alias-bg-layer-1);\n}\n.ik-artifact-heading { min-width: 0; font-size: 13px; line-height: 19px; font-weight: 600; overflow-wrap: anywhere; }\n.ik-artifact-body { flex: 1; min-width: 0; padding: 12px; overflow-x: auto; }\n.ik-artifact-body .ik-tool { min-width: 0; }\n.ik-artifact-body .ik-matrix-wrap { max-width: 100%; overscroll-behavior-inline: contain; }\n.ik-artifact-research { display: flex; flex-direction: column; gap: 10px; }\n.ik-artifact-review-row { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-bottom: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-artifact-reviewed { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; background: var(--dsw-alias-bg-layer-2); border-radius: 8px; }\n.ik-artifact-reviewed .ik-sub { white-space: normal; }\n.ik-review-controls { display: flex; flex-direction: column; gap: 7px; width: 100%; }\n.ik-review-note { width: 100%; max-width: none; box-sizing: border-box; }\n.ik-review-feedback { color: var(--dsw-alias-state-success-primary); font-size: 12px; line-height: 18px; animation: ik-feedback-in 160ms ease-out; }\n.ik-research-steps { display: flex; gap: 0; margin: 4px 0; padding: 0; list-style: none; }\n.ik-research-steps li { position: relative; flex: 1; display: flex; flex-direction: column; align-items: center; gap: 5px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 16px; text-align: center; }\n.ik-research-steps li:not(:last-child)::after { content: ''; position: absolute; top: 4px; left: calc(50% + 6px); width: calc(100% - 12px); height: 1px; background: var(--dsw-alias-border-l2); }\n.ik-research-dot { position: relative; z-index: 1; width: 9px; height: 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 50%; background: var(--dsw-alias-bg-layer-2); }\n.ik-research-steps li[data-state='done'] .ik-research-dot { border-color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-state-success-primary); }\n.ik-research-steps li[data-state='current'] { color: var(--dsw-alias-label-primary); font-weight: 600; }\n.ik-research-steps li[data-state='current'] .ik-research-dot { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent); }\n@keyframes ik-feedback-in { from { opacity: 0; transform: translateY(2px); } to { opacity: 1; transform: translateY(0); } }\n@media (prefers-reduced-motion: reduce) { .ik-btn, .ik-review-feedback { transition: none; animation: none; } }\n.ik-judgment-list {\n  margin: 0;\n  padding-left: 16px;\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n}\n.ik-judgment-gaps {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  padding-top: 6px;\n  border-top: 0.5px solid var(--dsw-alias-border-l1);\n}\n.ik-matrix-wrap {\n  overflow-x: auto;\n  max-width: 100%;\n}\n.ik-matrix {\n  width: 100%;\n  border-collapse: collapse;\n  font-size: 12px;\n  line-height: 17px;\n}\n.ik-matrix th, .ik-matrix td {\n  padding: 6px 8px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l1);\n  text-align: left;\n  vertical-align: top;\n}\n.ik-matrix th {\n  color: var(--dsw-alias-label-secondary);\n  font-weight: 600;\n  white-space: nowrap;\n}\n.ik-matrix-entity {\n  font-weight: 600;\n  color: var(--dsw-alias-label-primary);\n  white-space: nowrap;\n}\n.ik-matrix-cell {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  min-width: 140px;\n}\n.ik-matrix-refs {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 4px;\n}\n.ik-review-actions {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 8px;\n  margin-top: 8px;\n}\n@media (prefers-reduced-motion: reduce) { .ik-switch::after { transition: none; } }\n\n/* ─── 核对台（Review Desk） ─── */\n.ik-desk { display: flex; flex-direction: column; gap: 12px; outline: none; }\n.ik-desk-header { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }\n.ik-desk-progress { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 120px; }\n.ik-desk-count { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }\n.ik-desk-progress .ik-bar { flex: 1; height: 5px; }\n.ik-desk-hint { margin: 0; }\n.ik-desk-card {\n  display: flex; flex-direction: column; gap: 10px;\n  padding: 14px 16px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 12px;\n  background: var(--dsw-alias-bg-base);\n}\n.ik-desk-statement { font-size: 14px; line-height: 23px; }\n.ik-desk-source { font-size: 11.5px; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.ik-desk-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }\n.ik-desk-keys { font-size: 11px; color: var(--dsw-alias-label-secondary); display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }\n.ik-desk-keys kbd {\n  display: inline-block; padding: 1px 5px; border-radius: 4px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  background: var(--dsw-alias-bg-layer-2);\n  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);\n  font-size: 10.5px; line-height: 15px;\n}\n.ik-desk-done {\n  display: flex; flex-direction: column; align-items: center; gap: 8px;\n  padding: 32px 24px; text-align: center;\n  color: var(--dsw-alias-state-success-primary);\n}\n.ik-desk-done strong { font-size: 15px; }\n.ik-desk-history { border-top: 0.5px solid var(--dsw-alias-border-l1); padding-top: 8px; }\n.ik-desk-history summary { cursor: pointer; user-select: none; }\n.ik-desk-history .ik-tool-rows { margin-top: 6px; }\n.ik-desk-evidence {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  padding: 10px;\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-2);\n  border: 0.5px solid var(--dsw-alias-border-l1);\n}\n";

// src/client/index.jsx
var import_jsx_runtime18 = require("react/jsx-runtime");
var PANEL_ID = "dsh-ik";
var TAB_ID = "dsh-ik-claim";
var ARTIFACT_TAB_ID = "dsh-ik-artifact";
var PACKAGE_NAME2 = "dsh-industry-knowledge";
var TOOL_VIEW_KEYS = ["knowledge_search", "knowledge_get", "industry_knowledge", "ik_search", "ik_iso_status", "render_judgment_card", "render_comparison_matrix", "knowledge_diff", "render_deliverable_card", "knowledge_research"];
function createTranslate(ctx) {
  const bound = ctx.locale.bind(NS);
  return (key, params) => {
    let text;
    try {
      text = bound(key);
    } catch {
      text = key;
    }
    if (typeof text !== "string") return text;
    if (text === key && params?.fallback) text = String(params.fallback);
    if (params) {
      for (const [name, value] of Object.entries(params)) {
        if (name === "fallback") continue;
        text = text.split(`{${name}}`).join(String(value));
      }
    }
    return text;
  };
}
function Glyph({ size = 18 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { style: { display: "inline-flex", alignItems: "center", justifyContent: "center" }, "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("path", { d: "M12 3 3 8l9 5 9-5-9-5Z" }),
        /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("path", { d: "M3 12l9 5 9-5" }),
        /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("path", { d: "M3 16l9 5 9-5" })
      ]
    }
  ) });
}
var inject = ["slots", "locale"];
function apply(ctx) {
  const t = createTranslate(ctx);
  const httpConfigFallback = createHttpConfigFallback();
  const configAccess = createConfigAccessStore();
  configAccess.set({
    remote: null,
    industryConfig: httpConfigFallback,
    configForms: null,
    settingsRemote: null,
    remoteError: null
  });
  const reviewAccess = createReviewAccessStore();
  const openClaim = (claimId, releaseId) => {
    const right = ctx.get("sidebarRight");
    if (!right || typeof right.openTab !== "function") return { ok: false, error: "sidebarRight unavailable" };
    try {
      right.openTab(TAB_ID, { params: releaseId ? { claimId, releaseId } : { claimId } });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) };
    }
  };
  const openArtifact = ({ kind, title, payload, value, callId } = {}) => {
    try {
      const right = ctx.get("sidebarRight");
      if (!right || typeof right.openTab !== "function" || !kind) return { ok: false };
      const artifact = { kind, title: title || t("artifactTab.title"), payload: payload ?? value ?? null, callId: callId ?? null };
      writeArtifactBinding(ARTIFACT_TAB_ID, artifact);
      right.openTab(ARTIFACT_TAB_ID, { params: artifact });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  };
  const openPanel = (claimId) => {
    if (typeof claimId === "string" && claimId.length > 0) setPendingClaim(claimId);
    const layout = ctx.get("layout");
    if (layout && typeof layout.selectPanel === "function") layout.selectPanel(PANEL_ID);
  };
  const backToChat = () => {
    const layout = ctx.get("layout");
    if (layout && typeof layout.selectPanel === "function") layout.selectPanel(null);
  };
  const openConfiguration = () => {
    try {
      const navigation = ctx.get("pluginNavigation");
      if (navigation && typeof navigation.openBundle === "function") {
        navigation.openBundle(PACKAGE_NAME2);
        return;
      }
    } catch {
    }
    openPanel();
  };
  const onReview = async (request) => {
    const remote = await reviewAccess.waitForReview();
    const response = await remote.decide(request);
    if (response?.ok === false) {
      const error = new Error(response.error?.message ?? "审核失败");
      error.code = response.error?.code;
      throw error;
    }
    return response?.value ?? response;
  };
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-ik: locale dictionaries");
  ctx.effect(() => {
    if (typeof document === "undefined") return () => void 0;
    const element = document.createElement("style");
    element.setAttribute("data-dsh-ik", "styles");
    element.textContent = styles_default;
    document.head.appendChild(element);
    return () => {
      element.remove();
    };
  }, "dsh-ik: stylesheet");
  ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
    name: "sidebar.panellist",
    id: PANEL_ID,
    order: 120,
    label: () => t("panel.title")
  }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(Glyph, { size: props?.size })));
  ctx.slots.register({ name: "main", key: PANEL_ID }, () => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(Panel, { t, backToChat, onOpenConfiguration: openConfiguration, onReview }));
  ctx.inject(["sidebarRightTabs"], (scope) => {
    scope.effect(() => scope.sidebarRightTabs.register({
      id: TAB_ID,
      kind: TAB_ID,
      multiple: true,
      priority: "extension",
      title: () => t("claimTab.title"),
      guide: [{
        id: "claim",
        order: 120,
        title: () => t("claimTab.title"),
        description: () => t("claimTab.emptyHint")
      }]
    }), "dsh-ik: claim tab type");
    scope.effect(() => scope.sidebarRightTabs.register({
      id: ARTIFACT_TAB_ID,
      kind: ARTIFACT_TAB_ID,
      multiple: false,
      priority: "extension",
      title: () => t("artifactTab.title"),
      guide: [{
        id: "artifact",
        order: 110,
        title: () => t("artifactTab.title"),
        description: () => t("artifactTab.emptyHint")
      }]
    }), "dsh-ik: artifact tab type");
    scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({
      name: "sidebar.right.pane.tab",
      key: TAB_ID,
      inject: () => ({ openPanel, onReview })
    }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(ClaimTab, { ...props, t })));
    scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register({
      name: "sidebar.right.pane.tab.title",
      key: TAB_ID
    }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(ClaimTabTitle, { ...props, t })));
    scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({
      name: "sidebar.right.pane.tab",
      key: ARTIFACT_TAB_ID,
      inject: () => ({ openPanel, openClaim, onReview })
    }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(ArtifactTab, { ...props, t })));
    scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register({
      name: "sidebar.right.pane.tab.title",
      key: ARTIFACT_TAB_ID
    }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(ArtifactTabTitle, { ...props, t })));
  });
  ctx.slots.inject("settings.section", () => ctx.slots.register({
    name: "settings.section",
    id: PANEL_ID,
    order: 120,
    label: () => t("settings.heading")
  }, () => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(SettingsPage, { t, openPanel: () => openPanel(), openConfiguration, configAccessStore: configAccess })));
  ctx.slots.inject("settings.section.icon", () => ctx.slots.register({
    name: "settings.section.icon",
    id: PANEL_ID,
    order: 120
  }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(Glyph, { size: props?.size })));
  ctx.inject(["remote", "remote.settings", "configForms"], (child) => {
    child.effect(() => {
      let active = true;
      let unmount;
      let namespaceInjection;
      const canMount = typeof child.remote?.$mount === "function";
      const settingsRemote = child.remote.settings;
      let industryNamespace = null;
      let industryConfig = null;
      const namespaceFacade = () => industryConfig ??= createRemoteNamespaceFacade(
        () => industryNamespace,
        void 0,
        { fallback: httpConfigFallback }
      );
      const publish = (remote, remoteError = null, nextIndustryConfig = industryNamespace) => {
        industryNamespace = nextIndustryConfig;
        configAccess.set({
          remote,
          industryConfig: namespaceFacade(),
          configForms: child.configForms,
          settingsRemote,
          remoteError
        });
      };
      const publishReview = (next) => reviewAccess.set({ review: next });
      publish(canMount ? null : child.remote);
      publishReview(null);
      let mounted;
      try {
        mounted = child.remote?.$mount?.(IK_REMOTE);
      } catch (error) {
        publish(child.remote, String(error?.message ?? error));
      }
      if (typeof mounted === "function") unmount = mounted;
      else if (mounted && typeof mounted.then === "function") {
        mounted.then((dispose) => {
          if (!active) {
            if (typeof dispose === "function") dispose();
            return;
          }
          unmount = dispose;
          namespaceInjection = child.inject(["remote.industryConfig", "remote.industryReview"], (namespaceChild) => {
            publish(child.remote, null, namespaceChild.remote.industryConfig);
            publishReview(namespaceChild.remote.industryReview);
          });
        }, (error) => {
          if (active) publish(child.remote, String(error?.message ?? error));
        });
      }
      return () => {
        active = false;
        configAccess.set(null);
        reviewAccess.set(null);
        const release = (injection) => {
          if (typeof injection === "function") injection();
          else if (injection && typeof injection.dispose === "function") injection.dispose();
        };
        release(namespaceInjection);
        release(unmount);
      };
    }, "dsh-ik: configuration and review Remote");
    child.effect(() => {
      if (typeof child.configForms?.whileServed !== "function") return () => void 0;
      return child.configForms.whileServed([CONFIG_NAMESPACE], () => child.slots.inject("plugins.row.config", () => child.slots.register({
        name: "plugins.row.config",
        key: CONFIG_ROW_KEY,
        inject: () => ({ openConfiguration })
      }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(PluginRowConfigPage, { ...props, t }))));
    }, "dsh-ik: plugin row configuration");
  });
  ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
    name: "conversation.session.header.utilities",
    id: "dsh-ik:status",
    order: 120,
    inject: () => ({ openPanel })
  }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(HeaderStatus, { ...props, t })));
  ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
    name: "plugins.bundle.config",
    key: PACKAGE_NAME2
  }, () => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(PluginBundleConfigPage, { t, configAccessStore: configAccess })));
  ctx.slots.inject("plugins.detail.section", () => ctx.slots.register({
    name: "plugins.detail.section",
    id: "dsh-ik:status",
    order: 120,
    inject: () => ({ openPanel })
  }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(PluginDetailSection, { ...props, t })));
  ctx.slots.inject("tool.call.toolview", () => {
    for (const key of TOOL_VIEW_KEYS) {
      ctx.slots.register({
        name: "tool.call.toolview",
        key,
        inject: () => ({ openClaim, openPanel, openArtifact })
      }, (props) => /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(ToolView, { ...props, t }));
    }
  });
}

    })(require, module, exports)
    return module.exports
  },
})
