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
function buildClaimsPath({ releaseId, compareReleaseId, entityId, query, claimId }) {
  const params = new URLSearchParams();
  if (releaseId) params.set("releaseId", releaseId);
  if (compareReleaseId) params.set("compareReleaseId", compareReleaseId);
  if (entityId) params.set("entityId", entityId);
  if (query) params.set("q", query);
  if (claimId) params.set("claimId", claimId);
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
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "ik-empty ik-error", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { className: "ik-error-title", children: view.title }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: view.detail }),
    view.hint ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "ik-error-hint", children: view.hint }) : null,
    onRetry ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Btn, { icon: "refresh", onClick: onRetry, children: t("common.retry") }) : null
  ] });
}
function Tabs({ tabs, value, onChange }) {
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
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "ik-tabs", role: "tablist", children: tabs.map((tab, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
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
  )) });
}

// src/client/EvidenceCard.jsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function EvidenceCard({ evidence, t }) {
  const [pageState, reloadPage] = useJson(evidence ? evidencePagePath(evidence.evidenceId) : "", { enabled: Boolean(evidence) });
  const [openPage, setOpenPage] = (0, import_react3.useState)(false);
  if (!evidence) return null;
  const page = pageState.data;
  const segments = highlightSegments(page?.pageText, evidence.quote);
  const verified = page?.verified === true;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "ik-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "ik-detail-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Chip, { tone: verified ? "success" : "warn", children: verified ? t("evidence.verified") : pageState.loading ? t("evidence.checking") : t("evidence.unverified") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Chip, { children: evidence.relationship || t("evidence.binding") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ik-mono", children: evidence.evidenceId })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("blockquote", { className: "ik-quote", children: evidence.quote }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "ik-detail-meta", children: [
      page?.locator?.page ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Chip, { children: t("evidence.pageNo", { page: page.locator.page }) }) : null,
      verified ? null : pageState.loading ? null : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ik-sub", children: t("evidence.unverifiedHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ik-spacer" }),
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
function shortClaimId(claimId) {
  const value = String(claimId ?? "");
  return value.length > 24 ? value.slice(0, 23) + "…" : value;
}
function ClaimTabTitle({ t, useTabInfo }) {
  const info = typeof useTabInfo === "function" ? useTabInfo() : null;
  const claimId = info?.tab?.navigation?.params?.claimId;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: claimId ? `${t("claimTab.title")} · ${shortClaimId(claimId)}` : t("claimTab.title") });
}
function ClaimTab({ t, useTabInfo, openPanel }) {
  const info = typeof useTabInfo === "function" ? useTabInfo() : null;
  const tab = info?.tab ?? null;
  const params = tab?.navigation?.params ?? {};
  const [binding] = (0, import_react4.useState)(() => readBinding(tab?.id));
  const claimId = params.claimId ?? binding?.claimId ?? null;
  const releaseId = params.releaseId ?? binding?.releaseId ?? null;
  (0, import_react4.useEffect)(() => {
    if (tab?.id && claimId) writeBinding(tab.id, { claimId, releaseId });
  }, [tab?.id, claimId, releaseId]);
  const path = claimId ? buildClaimsPath({ releaseId, claimId }) : "";
  const [state, reload] = useJson(path, { enabled: Boolean(claimId) });
  const claim = state.data?.claims?.[0] ?? null;
  if (!claimId) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("section", { className: "ik-claimtab", "data-ik": "claim-tab", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Empty, { title: t("claimTab.empty"), detail: t("claimTab.emptyHint") }) });
  }
  if (state.loading) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("section", { className: "ik-claimtab", "data-ik": "claim-tab", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Skeleton, { rows: 4 }) });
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
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Chip, { children: t(`modality.${modalityKey(claim.modality)}`) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ik-detail-meta", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-mono", children: claim.claimId }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Btn, { ghost: true, icon: "refresh", iconOnly: true, "aria-label": t("common.refresh"), title: t("common.refresh"), onClick: reload })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ik-statement", children: claim.statement }),
    scope.length ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "ik-section-title", children: t("detail.scope") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dl", { className: "ik-kv", children: scope.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "contents" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dt", { children: t(entry.labelKey) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("dd", { children: entry.valueKey ? t(entry.valueKey) : entry.value })
      ] }, entry.key)) })
    ] }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "ik-section-title", children: t("detail.evidence", { count: claim.evidences?.length ?? 0 }) }),
      claim.evidences?.length ? claim.evidences.map((evidence) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(EvidenceCard, { evidence, t }, evidence.evidenceId)) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ik-sub", children: t("detail.evidenceEmpty") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "ik-section-title", children: t("detail.provenance") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("dl", { className: "ik-kv", children: [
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

// src/client/Panel.jsx
var import_react8 = require("react");

// src/client/GapsTab.jsx
var import_jsx_runtime4 = require("react/jsx-runtime");
function GapsTab({ t, reloadToken }) {
  const [state, reload] = useJson("/api/ik/gaps", { token: reloadToken });
  if (state.loading) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Skeleton, { rows: 4 }) });
  if (state.error) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) });
  const gaps = state.data;
  if (!gaps) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Empty, { title: t("gaps.empty"), detail: t("gaps.emptyHint") }) });
  const cards = coverageCards(gaps.coverages);
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-body", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-scroll", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("h3", { className: "ik-section-title", children: [
        t("gaps.coverageTitle"),
        " · ",
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-mono", children: gaps.releaseId })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-coverage", children: cards.map((card) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-coverage-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-coverage-label", children: t(`gaps.coverage.${card.key}`) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "ik-coverage-num", children: [
          card.covered,
          " / ",
          card.total,
          " (",
          card.pct,
          "%)"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-bar", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-bar-fill", style: { width: `${card.pct}%` } }) })
      ] }, card.key)) }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "ik-sub", children: t("gaps.summary", { published: gaps.publishedCount, evidence: gaps.admittedEvidenceCount }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "ik-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("h3", { className: "ik-section-title", children: t("gaps.slotsTitle", { count: gaps.slots.length }) }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-table-wrap", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("table", { className: "ik-table", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("tr", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: t("gaps.colSlot") }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: t("gaps.colDomain") }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: t("gaps.colQuestion") }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: t("gaps.colEvidence") }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: t("gaps.colStatus") })
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("tbody", { children: gaps.slots.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { colSpan: 5, children: t("gaps.noSlots") }) }) : gaps.slots.map((slot) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("tr", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("code", { children: slot.slotId }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { children: slot.domain }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("td", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { children: slot.question }),
            slot.counterQuestion ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "ik-sub", children: t("gaps.counter", { text: slot.counterQuestion }) }) : null
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { children: t("gaps.evidenceCount", { count: slot.evidenceCount }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { tone: slot.status === "missing" ? "error" : slot.status === "partial" ? "success" : "warn", children: t(`gaps.status.${slot.status}`, { fallback: slot.status }) }) })
        ] }, slot.slotId)) })
      ] }) })
    ] })
  ] }) });
}

// src/client/KnowledgeTab.jsx
var import_react6 = require("react");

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

// src/client/KnowledgeTab.jsx
var import_jsx_runtime5 = require("react/jsx-runtime");
function ClaimRow({ claim, active, onSelect, t }) {
  const time = reportedTimeOf(claim);
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
    "button",
    {
      type: "button",
      className: "ik-claim",
      "aria-current": active,
      role: "option",
      "data-claim-id": claim.claimId,
      onClick: () => onSelect(claim.claimId),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "ik-claim-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { tone: "brand", children: claim.enterpriseName || t("claim.noEntity") }),
          time ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { children: time }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { tone: "warn", children: t("claim.noTime") }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { children: t(`modality.${modalityKey(claim.modality)}`) }),
          diffLabel(claim.diffStatus) ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { tone: "success", children: t("claim.added") }) : null
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-claim-text", children: truncate(claim.statement, 180) })
      ]
    }
  );
}
function ClaimDetail({ claim, onBack, t }) {
  if (!claim) {
    return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("aside", { className: "ik-detail", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Empty, { title: t("detail.empty"), detail: t("detail.emptyHint") }) });
  }
  const scope = scopeEntries(claim.scope);
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("aside", { className: "ik-detail", "data-claim-id": claim.claimId, children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-detail-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-detail-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { ghost: true, className: "ik-detail-back", onClick: onBack, children: t("detail.back") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { tone: "brand", children: claim.enterpriseName || t("claim.noEntity") }),
        reportedTimeOf(claim) ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { children: reportedTimeOf(claim) }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { tone: "warn", children: t("claim.noTime") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { children: t(`modality.${modalityKey(claim.modality)}`) }),
        diffLabel(claim.diffStatus) ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Chip, { tone: "success", children: t("claim.added") }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h2", { className: "ik-detail-title", children: claim.claimType || t("claim.type") }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-mono", children: claim.claimId })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h3", { className: "ik-section-title", children: t("detail.statement") }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("p", { className: "ik-statement", children: claim.statement })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h3", { className: "ik-section-title", children: t("detail.scope") }),
      scope.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", children: t("detail.scopeEmpty") }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dl", { className: "ik-kv", children: scope.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "contents" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dt", { children: t(entry.labelKey) }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dd", { children: entry.valueKey ? t(entry.valueKey) : entry.value })
      ] }, entry.key)) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h3", { className: "ik-section-title", children: t("detail.evidence", { count: claim.evidences?.length ?? 0 }) }),
      claim.evidences?.length ? claim.evidences.map((evidence) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(EvidenceCard, { evidence, t }, evidence.evidenceId)) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", children: t("detail.evidenceEmpty") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("section", { className: "ik-section", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h3", { className: "ik-section-title", children: t("detail.provenance") }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("dl", { className: "ik-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dt", { children: t("detail.release") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-mono", children: claim.sinceRelease || "—" }) }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dt", { children: t("detail.revision") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dd", { children: claim.revision ?? "—" }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dt", { children: t("detail.polarity") }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("dd", { children: claim.polarity || "—" })
      ] })
    ] })
  ] });
}
function KnowledgeTab({ t, status, releases, reloadToken }) {
  const [releaseId, setReleaseId] = (0, import_react6.useState)(status?.activeReleaseId ?? "");
  const [compareId, setCompareId] = (0, import_react6.useState)("");
  const [entityId, setEntityId] = (0, import_react6.useState)("");
  const [queryInput, setQueryInput] = (0, import_react6.useState)("");
  const [query, setQuery] = (0, import_react6.useState)("");
  const [onlyAdded, setOnlyAdded] = (0, import_react6.useState)(false);
  const [selectedClaimId, setSelectedClaimId] = (0, import_react6.useState)("");
  const [drill, setDrill] = (0, import_react6.useState)("list");
  const [limit, setLimit] = (0, import_react6.useState)(100);
  const pendingClaimId2 = usePendingClaim();
  (0, import_react6.useEffect)(() => {
    if (releaseId || !releases.length) return;
    setReleaseId(status?.activeReleaseId || releases[0].releaseId);
  }, [releaseId, releases, status?.activeReleaseId]);
  (0, import_react6.useEffect)(() => {
    if (!releaseId || compareId || releases.length < 2) return;
    const index = releases.findIndex((release) => release.releaseId === releaseId);
    const parent = releases[index + 1];
    if (parent && parent.releaseId !== "release:genesis") setCompareId(parent.releaseId);
  }, [releaseId, compareId, releases]);
  (0, import_react6.useEffect)(() => {
    const timer = setTimeout(() => setQuery(queryInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [queryInput]);
  const claimsPath = buildClaimsPath({ releaseId, compareReleaseId: compareId, entityId, query });
  const [claimsState, reloadClaims] = useJson(claimsPath, { enabled: Boolean(releaseId), token: reloadToken });
  const claims = claimsState.data?.claims ?? [];
  const entities = claimsState.data?.entities ?? [];
  const visible = (0, import_react6.useMemo)(
    () => onlyAdded && compareId ? claims.filter((claim) => claim.diffStatus === "added") : claims,
    [claims, onlyAdded, compareId]
  );
  (0, import_react6.useEffect)(() => {
    if (visible.length === 0) {
      if (selectedClaimId) setSelectedClaimId("");
      return;
    }
    if (!visible.some((claim) => claim.claimId === selectedClaimId)) {
      setSelectedClaimId(visible[0].claimId);
    }
  }, [visible, selectedClaimId]);
  (0, import_react6.useEffect)(() => {
    if (!pendingClaimId2 || claims.length === 0) return;
    const target = claims.find((claim) => claim.claimId === pendingClaimId2);
    if (!target) return;
    setSelectedClaimId(target.claimId);
    setDrill("detail");
  }, [pendingClaimId2, claims]);
  (0, import_react6.useEffect)(() => {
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
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-body", children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("label", { className: "ik-field", children: [
        t("filter.release"),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("select", { className: "ik-select", value: releaseId, onChange: (event) => {
          setReleaseId(event.target.value);
          if (event.target.value === compareId) setCompareId("");
          if (event.target.value === "") setCompareId("");
          setSelectedClaimId("");
        }, children: releases.map((release) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("option", { value: release.releaseId, children: [
          release.releaseId,
          " (",
          release.claimCount,
          ")"
        ] }, release.releaseId)) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("label", { className: "ik-field", children: [
        t("filter.compare"),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("select", { className: "ik-select", value: compareId, onChange: (event) => setCompareId(event.target.value), children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: "", children: t("filter.compareNone") }),
          releases.filter((release) => release.releaseId !== releaseId).map((release) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("option", { value: release.releaseId, children: [
            release.releaseId,
            " (",
            release.claimCount,
            ")"
          ] }, release.releaseId))
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("label", { className: "ik-field", children: [
        t("filter.entity"),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("select", { className: "ik-select", value: entityId, onChange: (event) => setEntityId(event.target.value), children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: "", children: t("filter.allEntities") }),
          entities.map((entity) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: entity.entityId, children: entity.canonicalName }, entity.entityId))
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("label", { className: "ik-field", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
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
      compareId ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("label", { className: "ik-check", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("input", { type: "checkbox", checked: onlyAdded, onChange: (event) => setOnlyAdded(event.target.checked) }),
        t("filter.onlyAdded")
      ] }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "ik-sub", role: "status", "aria-live": "polite", children: claimsState.loading ? t("common.loading") : t("filter.count", { count: visible.length }) }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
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
    claimsState.error ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(ErrorBox, { error: claimsState.error, onRetry: reloadClaims, t }) }) : claimsState.loading ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-knowledge", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "ik-list", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Skeleton, { rows: 5 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "ik-detail", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Skeleton, { rows: 4 }) })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-knowledge", "data-drill": drill, children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "ik-list", role: "listbox", "aria-label": t("filter.claims"), onKeyDown: onListKeyDown, children: [
        visible.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "ik-list-empty", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Empty, { title: t("filter.empty"), detail: t("filter.emptyHint") }) }) : shown.map((claim) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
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
        visible.length > shown.length ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "ik-list-foot", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Btn, { ghost: true, onClick: () => setLimit((value) => value + 100), children: t("filter.showMore", { count: visible.length - shown.length }) }) }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(ClaimDetail, { claim: selected, t, onBack: () => setDrill("list") })
    ] })
  ] });
}

// src/client/PipelineTab.jsx
var import_react7 = require("react");
var import_jsx_runtime6 = require("react/jsx-runtime");
function FunnelStep({ label, value, sub }) {
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-funnel-step", children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "ik-funnel-label", children: label }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "ik-funnel-num", children: value }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "ik-funnel-sub", children: sub })
  ] });
}
function PipelineTab({ t, reloadToken }) {
  const [state, reload] = useJson("/api/ik/runs", { token: reloadToken });
  const runs = state.data?.runs ?? [];
  const [runId, setRunId] = (0, import_react7.useState)("");
  (0, import_react7.useEffect)(() => {
    if (!runId && runs.length) setRunId(runs[0].runId);
  }, [runId, runs]);
  if (state.loading) return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Skeleton, { rows: 5 }) });
  if (state.error) return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(ErrorBox, { error: state.error, onRetry: reload, t }) });
  if (runs.length === 0) {
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Empty, { title: t("pipeline.empty"), detail: t("pipeline.emptyHint") }) });
  }
  const run = runs.find((item) => item.runId === runId) ?? runs[0];
  const verify = run.verifySummary ?? { supported: 0, contradicted: 0, insufficient: 0 };
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-body", children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("label", { className: "ik-field", children: [
        t("pipeline.run"),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("select", { className: "ik-select", value: run.runId, onChange: (event) => setRunId(event.target.value), children: runs.map((item) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("option", { value: item.runId, children: [
          item.runId,
          " (",
          item.baseReleaseId,
          " → ",
          item.producedReleaseId || item.state,
          ")"
        ] }, item.runId)) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "ik-spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "ik-sub", children: formatTime(run.startedAt) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-scroll", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h3", { className: "ik-section-title", children: t("pipeline.funnel") }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "ik-sub", children: run.request || "—" }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-funnel", children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FunnelStep, { label: t("pipeline.plan"), value: run.slotsCount, sub: (run.domains || []).slice(0, 3).join(" / ") || t("pipeline.spec") }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            FunnelStep,
            {
              label: t("pipeline.discover"),
              value: run.discoveryRounds.length,
              sub: t("pipeline.discoverSub", { count: run.discoveryRounds.filter((round) => round.evidenceId).length })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            FunnelStep,
            {
              label: t("pipeline.compile"),
              value: run.compileSummary.candidatesCount,
              sub: t("pipeline.compileSub", { count: run.compileSummary.deferredCount })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            FunnelStep,
            {
              label: t("pipeline.verify"),
              value: verify.supported,
              sub: t("pipeline.verifySub", { contradicted: verify.contradicted, insufficient: verify.insufficient })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            FunnelStep,
            {
              label: t("pipeline.ledger"),
              value: t("pipeline.calls", { count: run.usage.modelCalls }),
              sub: t("pipeline.tokens", { tokens: formatTokens(run.usage.totalTokens) })
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h3", { className: "ik-section-title", children: t("pipeline.rounds", { count: run.discoveryRounds.length }) }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "ik-table-wrap", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("table", { className: "ik-table", children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colSlot") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colQuery") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colIssuer") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colDisposition") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colEvidence") })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("tbody", { children: run.discoveryRounds.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { colSpan: 5, children: t("pipeline.noRounds") }) }) : run.discoveryRounds.map((round, index) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: round.slotId || "—" }) }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("td", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { children: round.query || round.selected?.url || "—" }),
              round.selected?.url ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "ik-sub", children: round.selected.url }) : null
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: round.issuer || "—" }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Chip, { tone: round.evidenceId ? "success" : "warn", children: round.disposition || round.rejection || "—" }) }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: round.evidenceId || "—" }) })
          ] }, `${round.slotId}-${index}`)) })
        ] }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "ik-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h3", { className: "ik-section-title", children: t("pipeline.decisions", { count: run.decisions.length }) }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "ik-table-wrap", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("table", { className: "ik-table", children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colClaim") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colOutcome") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colScopeReview") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: t("pipeline.colReason") })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("tbody", { children: run.decisions.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { colSpan: 4, children: t("pipeline.noDecisions") }) }) : run.decisions.map((decision) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("tr", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: decision.id }) }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Chip, { tone: decision.outcome === "supported" ? "success" : decision.outcome === "contradicted" ? "error" : "warn", children: decision.outcome }) }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: decision.scopeReviewRequired ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Chip, { tone: "warn", children: t("pipeline.review") }) : t("pipeline.clear") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: decision.reason || "—" })
          ] }, decision.id)) })
        ] }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "ik-sub", children: t("pipeline.updated", { time: formatTime(run.completedAt || run.startedAt), count: formatCount(runs.length) }) })
    ] })
  ] });
}

// src/client/Panel.jsx
var import_jsx_runtime7 = require("react/jsx-runtime");
function SetupState({ t, status }) {
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-card ik-setup", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("h2", { className: "ik-section-title", children: t("setup.title") }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { className: "ik-sub", children: t("setup.body") }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("pre", { className: "ik-code", children: `- id: dsh-ik-host
  name: dsh-industry-knowledge
  config:
    mode: host
    dbPath: /absolute/path/to/knowledge.sqlite
    workspaceId: ${status?.workspaceId ?? "workspace:default"}` }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { className: "ik-sub", children: t("setup.hint") }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("dl", { className: "ik-kv", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("dt", { children: t("setup.profile") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-mono", children: "~/.dsh/profiles/<profile>/cordis.patch.yml" }) }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("dt", { children: t("setup.workspace") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "ik-mono", children: status?.workspaceId ?? "workspace:default" }) })
    ] })
  ] }) });
}
function Panel({ t, backToChat }) {
  const [statusState, reloadStatus] = useJson("/api/ik/status");
  const status = statusState.data;
  const configured = status?.configured === true;
  const [releasesState, reloadReleases] = useJson("/api/ik/releases", { enabled: configured });
  const releases = releasesState.data?.releases ?? [];
  const [tab, setTab] = (0, import_react8.useState)("knowledge");
  const [token, setToken] = (0, import_react8.useState)(0);
  const refresh = () => {
    reloadStatus();
    reloadReleases();
    setToken((value) => value + 1);
  };
  const tabs = [
    { id: "knowledge", label: t("tab.knowledge"), count: configured ? status?.claimsCount : void 0 },
    { id: "pipeline", label: t("tab.pipeline"), count: configured ? status?.runsCount : void 0 },
    { id: "gaps", label: t("tab.gaps") }
  ];
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("section", { className: "ik-panel", "data-ik-panel": "main", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("header", { className: "ik-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-header-text", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("h1", { className: "ik-title", children: t("panel.title") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { className: "ik-sub", title: status?.dbPath ?? void 0, children: configured ? `${status.workspaceId} · ${status.activeReleaseId ?? "—"}` : t("panel.subtitle") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "ik-header-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Btn, { ghost: true, icon: "back", onClick: backToChat, children: t("common.backToChat") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          Btn,
          {
            icon: "refresh",
            iconOnly: true,
            "aria-label": t("common.refresh"),
            title: t("common.refresh"),
            onClick: refresh,
            disabled: statusState.loading
          }
        )
      ] })
    ] }),
    configured ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Tabs, { tabs, value: tab, onChange: setTab }) : null,
    statusState.loading ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Skeleton, { rows: 4 }) }) : statusState.error ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(ErrorBox, { error: statusState.error, onRetry: refresh, t }) }) : !configured ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SetupState, { t, status }) : releasesState.loading ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Skeleton, { rows: 4 }) }) : releasesState.error ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "ik-scroll", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(ErrorBox, { error: releasesState.error, onRetry: refresh, t }) }) : tab === "knowledge" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(KnowledgeTab, { t, status, releases, reloadToken: token }) : tab === "pipeline" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(PipelineTab, { t, reloadToken: token }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(GapsTab, { t, reloadToken: token })
  ] });
}

// src/client/integrations.jsx
var import_jsx_runtime8 = require("react/jsx-runtime");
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
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(
    "button",
    {
      type: "button",
      className: "ik-header-chip",
      "data-ik": "header-chip",
      onClick: openPanel,
      title: t("header.chipHint"),
      "aria-label": t("header.chipLabel", { release, count: status.claimsCount }),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "ik-header-chip-dot", "aria-hidden": "true" }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { children: "IK" }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "ik-header-chip-sep", "aria-hidden": "true", children: "·" }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { children: release }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "ik-header-chip-sep", "aria-hidden": "true", children: "·" }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { children: status.claimsCount })
      ]
    }
  );
}
function PluginDetailSection({ t, openPanel, subject }) {
  const [state] = useJson("/api/ik/status");
  const pkg = subject && (subject.kind === "bundle" || subject.kind === "row") ? subject.pkg : null;
  if (!pkg || pkg.name !== PACKAGE_NAME) return null;
  const status = state.data;
  const configured = status?.configured === true;
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("section", { className: "ik-detail-section", "data-ik": "plugin-detail", children: [
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "ik-settings-cardhead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { children: t("settings.heading") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Chip, { tone: configured ? "success" : "warn", children: configured ? t("settings.configured") : t("settings.unconfigured") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "ik-settings-card", children: [
      configured ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(import_jsx_runtime8.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("dl", { className: "ik-kv", children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dt", { children: t("setup.workspace") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "ik-mono", children: status.workspaceId }) }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dt", { children: t("filter.release") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "ik-mono", children: status.activeReleaseId ?? "—" }) }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dt", { children: t("settings.dbPath") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "ik-mono", children: status.dbPath ?? "—" }) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "ik-detail-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(Chip, { children: [
            t("settings.count.claims"),
            " ",
            status.claimsCount
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(Chip, { children: [
            t("settings.count.entities"),
            " ",
            status.entitiesCount
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(Chip, { children: [
            t("settings.count.runs"),
            " ",
            status.runsCount
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(Chip, { children: [
            t("settings.count.releases"),
            " ",
            status.releasesCount
          ] })
        ] })
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "ik-sub", children: t("settings.unconfiguredHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "ik-settings-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(Btn, { onClick: openPanel, children: t("settings.openPanel") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("a", { className: "ik-link", href: "/ik", target: "_blank", rel: "noopener noreferrer", children: t("settings.openLegacy") })
      ] })
    ] })
  ] });
}

// src/client/settings.jsx
var import_react9 = require("react");
var import_jsx_runtime9 = require("react/jsx-runtime");
async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
function configSnippet(status) {
  return `- id: dsh-ik-host
  name: dsh-industry-knowledge
  config:
    mode: host
    dbPath: ${status?.dbPath ?? "/absolute/path/to/knowledge.sqlite"}
    workspaceId: ${status?.workspaceId ?? "workspace:default"}`;
}
function SettingsPage({ t, openPanel }) {
  const [state, reload] = useJson("/api/ik/status");
  const status = state.data;
  const configured = status?.configured === true;
  const [releasesState, reloadReleases] = useJson("/api/ik/releases", { enabled: configured });
  const latestRelease = releasesState.data?.releases?.[0] ?? null;
  const [copied, setCopied] = (0, import_react9.useState)("");
  const refresh = () => {
    reload();
    reloadReleases();
  };
  const copy = async (text, key) => {
    const ok = await copyToClipboard(text);
    setCopied(ok ? key : "error");
    setTimeout(() => setCopied(""), ok ? 1600 : 2400);
  };
  if (state.loading) {
    return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("section", { className: "ik-settings", "data-ik": "settings", children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Skeleton, { rows: 5 }) });
  }
  if (state.error) {
    return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("section", { className: "ik-settings", "data-ik": "settings", children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(ErrorBox, { error: state.error, onRetry: refresh, t }) });
  }
  const counts = [
    ["settings.count.claims", status?.claimsCount],
    ["settings.count.entities", status?.entitiesCount],
    ["settings.count.runs", status?.runsCount],
    ["settings.count.snapshots", status?.snapshotsCount],
    ["settings.count.releases", status?.releasesCount]
  ];
  return /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("section", { className: "ik-settings", "data-ik": "settings", children: [
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("header", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("h2", { className: "ik-settings-title", children: t("settings.heading") }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("p", { className: "ik-sub", children: t("settings.description") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "ik-settings-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "ik-settings-cardhead", children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { children: t("settings.status") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Chip, { tone: configured ? "success" : "warn", children: configured ? t("settings.configured") : t("settings.unconfigured") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-spacer" }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Btn, { icon: "refresh", iconOnly: true, "aria-label": t("common.refresh"), title: t("common.refresh"), onClick: refresh })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("dl", { className: "ik-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dt", { children: t("setup.workspace") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-mono", children: status?.workspaceId ?? "—" }) }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dt", { children: t("settings.dbPath") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-mono", children: status?.dbPath ?? "—" }) }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dt", { children: t("filter.release") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-mono", children: status?.activeReleaseId ?? "—" }) }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dt", { children: t("settings.latest") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-mono", children: latestRelease?.releaseId ?? "—" }) })
      ] }),
      configured ? /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { className: "ik-settings-counts", children: counts.map(([key, value]) => /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "ik-settings-count", children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-sub", children: t(key) }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-settings-countnum", children: value ?? "—" })
      ] }, key)) }) : /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("p", { className: "ik-sub", children: t("settings.unconfiguredHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "ik-settings-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Btn, { onClick: openPanel, children: t("settings.openPanel") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("a", { className: "ik-link", href: "/ik", target: "_blank", rel: "noopener noreferrer", children: t("settings.openLegacy") })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "ik-settings-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { className: "ik-settings-cardhead", children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { children: t("settings.config") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("pre", { className: "ik-code", children: configSnippet(status) }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "ik-settings-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(Btn, { onClick: () => copy(configSnippet(status), "config"), children: copied === "config" ? t("settings.copied") : copied === "error" ? t("settings.copyFailed") : t("settings.copy") }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { className: "ik-sub", children: t("settings.configHint") })
      ] })
    ] })
  ] });
}

// src/client/toolViews.jsx
var import_jsx_runtime10 = require("react/jsx-runtime");
function ResultFrame({ t, title, children, actions }) {
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-tool", "data-ik": "tool-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-toolhead", children: title }),
    children,
    actions ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-tool-actions", children: actions }) : null
  ] });
}
function ClaimButton({ t, claimId, releaseId, openClaim }) {
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Btn, { ghost: true, onClick: () => openClaim(claimId, releaseId), title: claimId, children: t("tool.openRight") });
}
function PanelButton({ t, claimId, openPanel }) {
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Btn, { icon: "external", onClick: () => openPanel(claimId), children: t("tool.openPanel") });
}
function SearchBody({ t, value, openClaim, openPanel }) {
  const items = Array.isArray(value?.items) ? value.items : [];
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(import_jsx_runtime10.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { children: t("tool.search") }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: value?.releaseId ?? "—" }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-sub", children: t("tool.hits", { count: items.length }) })
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(PanelButton, { t, openPanel }),
      children: items.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-sub", children: t("tool.noHits") }) : /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-tool-rows", children: items.slice(0, 8).map((item) => /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-tool-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-tool-row-main", children: [
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-mono", children: item.claimId }),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("span", { className: "ik-detail-meta", children: [
            (item.matchedEntities ?? []).map((entity) => /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { tone: "brand", children: entity.canonicalName }, entity.entityId)),
            /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { tone: item.hasAdmittedSupport ? "success" : "warn", children: item.hasAdmittedSupport ? t("tool.supported") : t("tool.unsupported") }),
            item.scopeMatch && item.scopeMatch !== "unknown" ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: item.scopeMatch }) : null
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(ClaimButton, { t, claimId: item.claimId, releaseId: value?.releaseId, openClaim })
      ] }, item.claimId)) })
    }
  );
}
function TraceBody({ t, value, openClaim, openPanel }) {
  const statement = value?.expression?.statements?.[0] ?? value?.expression?.text ?? "";
  const evidence = Array.isArray(value?.evidence) ? value.evidence : [];
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(import_jsx_runtime10.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { children: t("tool.trace") }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-mono", children: value?.claimId ?? "—" })
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(PanelButton, { t, claimId: value?.claimId, openPanel }),
      children: [
        statement ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("p", { className: "ik-statement", children: statement }) : /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: "ik-sub", children: t("tool.noStatement") }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-detail-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: t("detail.evidence", { count: evidence.length }) }),
          value?.releaseId ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: value.releaseId }) : null,
          value?.claimType ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: value.claimType }) : null
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(ClaimButton, { t, claimId: value?.claimId, releaseId: value?.releaseId, openClaim })
      ]
    }
  );
}
function GapsBody({ t, value, openPanel }) {
  const cards = coverageCards(value?.coverages ?? value);
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
    ResultFrame,
    {
      t,
      title: /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(import_jsx_runtime10.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { children: t("tool.gaps") }),
        value?.releaseId ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: value.releaseId }) : null
      ] }),
      actions: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(PanelButton, { t, openPanel }),
      children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-tool-rows", children: cards.map((card) => /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-tool-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { children: t(`gaps.coverage.${card.key}`) }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("span", { className: "ik-mono", children: [
          card.covered,
          " / ",
          card.total
        ] })
      ] }, card.key)) })
    }
  );
}
function StatusBody({ t, value }) {
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(ResultFrame, { t, title: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { children: t("tool.status") }), children: /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-detail-meta", children: [
    /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: value?.mode ?? "—" }),
    /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: t("tool.toolCount", { count: Array.isArray(value?.tools) ? value.tools.length : 0 }) }),
    /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { tone: value?.enumerated ? "success" : "warn", children: value?.enumerated ? t("tool.enumerated") : t("tool.notEnumerated") })
  ] }) });
}
function RawBody({ t, text }) {
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(ResultFrame, { t, title: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { children: t("tool.result") }), children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("pre", { className: "ik-tool-pre", children: String(text ?? "").slice(0, 1200) }) });
}
function ToolView({ t, openClaim, openPanel, ...props }) {
  const phase = props.phase ?? "unknown";
  const block = props.block ?? {};
  if (phase !== "result") {
    return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: "ik-tool", "data-ik": "tool-card", children: /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: "ik-toolhead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { children: props.toolName ?? "tool" }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Chip, { children: phase })
    ] }) });
  }
  if (block.isError) {
    const text = (block.content ?? []).map((part) => part?.text ?? "").join("");
    return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(RawBody, { t, text: text || t("tool.failed") });
  }
  const output = parseToolOutput(block);
  if (output.kind === "empty") return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(RawBody, { t, text: t("tool.emptyResult") });
  if (output.kind === "text") return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(RawBody, { t, text: output.text });
  const value = output.value;
  const args = parseToolArgs(block);
  const name = props.toolName ?? block.name ?? "";
  if (name === "knowledge_search") return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(SearchBody, { t, value, openClaim, openPanel });
  if (name === "knowledge_get") return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(TraceBody, { t, value, openClaim, openPanel });
  if (name === "ik_search") {
    if (Array.isArray(value.items)) return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(SearchBody, { t, value, openClaim, openPanel });
    return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(RawBody, { t, text: JSON.stringify(value, null, 2) });
  }
  if (name === "ik_iso_status") return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(StatusBody, { t, value });
  if (name === "industry_knowledge") {
    if (args.action === "search") return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(SearchBody, { t, value, openClaim, openPanel });
    if (args.action === "trace") return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(TraceBody, { t, value, openClaim, openPanel });
    if (args.action === "gaps") return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(GapsBody, { t, value, openPanel });
    return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(RawBody, { t, text: JSON.stringify(value, null, 2) });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(RawBody, { t, text: JSON.stringify(value, null, 2) });
}

// src/client/locales.js
var NS = "dsh-ik";
var zh = {
  "claimTab.title": "主张",
  "claimTab.empty": "未指定主张",
  "claimTab.emptyHint": "从工具结果或右栏入口打开一条主张。",
  "claimTab.notFound": "主张不存在",
  "claimTab.notFoundHint": "该主张可能不在当前发布版本中。",
  "claimTab.openPanel": "在主面板打开",
  "claimTab.hint": "这个页签会记住最近一条主张。",
  "tool.search": "知识检索",
  "tool.trace": "主张溯源",
  "tool.gaps": "覆盖缺口",
  "tool.status": "隔离状态",
  "tool.hits": "命中 {count} 条",
  "tool.noHits": "没有命中的已发布主张。",
  "tool.supported": "有采信证据",
  "tool.unsupported": "缺少证据",
  "tool.noStatement": "该主张没有可显示的陈述。",
  "tool.openRight": "在右栏打开",
  "tool.openPanel": "打开知识面板",
  "tool.toolCount": "{count} 个工具",
  "tool.enumerated": "已枚举",
  "tool.notEnumerated": "未枚举",
  "tool.result": "结果",
  "tool.failed": "工具执行失败。",
  "tool.emptyResult": "工具没有返回内容。",
  "common.backToChat": "返回对话",
  "settings.heading": "行业知识",
  "settings.description": "查看数据源状态、打开知识面板，或复制 profile 配置。",
  "settings.status": "数据源状态",
  "settings.configured": "已配置",
  "settings.unconfigured": "未配置",
  "settings.unconfiguredHint": "在 profile 的 cordis.patch.yml 配置 dsh-ik-host 的 dbPath 后重载 Web 服务。",
  "settings.dbPath": "数据库",
  "settings.latest": "最新发布",
  "settings.openPanel": "打开知识面板",
  "settings.openLegacy": "打开旧版只读页",
  "settings.config": "配置片段",
  "settings.configHint": "改动需重启宿主进程生效。",
  "settings.copy": "复制",
  "settings.copied": "已复制",
  "settings.copyFailed": "复制失败",
  "settings.count.claims": "主张",
  "settings.count.entities": "实体",
  "settings.count.runs": "运行",
  "settings.count.snapshots": "原件",
  "settings.count.releases": "发布",
  "header.chipHint": "打开行业知识面板",
  "header.chipLabel": "行业知识 · {release} · {count} 条主张",
  "panel.title": "行业知识",
  "panel.subtitle": "只读知识资产浏览器",
  "common.refresh": "刷新",
  "common.retry": "重试",
  "common.loading": "加载中…",
  "tab.knowledge": "知识库",
  "tab.pipeline": "生产",
  "tab.gaps": "缺口",
  "setup.title": "未配置工作区",
  "setup.body": "这个面板读取插件配置里的只读 SQLite 库。请在 profile 的 patch 层配置 dbPath 后重载 Web 服务。",
  "setup.hint": "配置改动需要重启宿主进程才会生效；dbPath 必须是绝对路径。",
  "setup.profile": "配置文件",
  "setup.workspace": "工作区",
  "filter.release": "版本",
  "filter.compare": "对比基线",
  "filter.compareNone": "不对比",
  "filter.entity": "主体",
  "filter.allEntities": "全部主体",
  "filter.search": "检索",
  "filter.searchPlaceholder": "检索主张 / 原文…",
  "filter.onlyAdded": "只看新增",
  "filter.count": "共 {count} 条",
  "filter.claims": "主张列表",
  "filter.showMore": "显示更多（剩余 {count}）",
  "filter.empty": "暂无主张",
  "filter.emptyHint": "当前筛选条件下没有已发布主张。",
  "claim.noEntity": "未指定主体",
  "claim.noTime": "时点未知",
  "claim.added": "本版新增",
  "claim.type": "主张",
  "detail.empty": "选择一条主张",
  "detail.emptyHint": "左侧列表中的主张会在这里展开原文与 Scope。",
  "detail.back": "返回列表",
  "detail.statement": "陈述",
  "detail.scope": "适用范围",
  "detail.scopeEmpty": "未记录 Scope",
  "detail.evidence": "证据（{count}）",
  "detail.evidenceEmpty": "暂无绑定证据",
  "detail.provenance": "来源",
  "detail.release": "发布版本",
  "detail.revision": "修订",
  "detail.polarity": "极性",
  "evidence.verified": "物理复开已核验",
  "evidence.checking": "核验中…",
  "evidence.unverified": "未核验",
  "evidence.binding": "绑定",
  "evidence.pageNo": "第 {page} 页",
  "evidence.unverifiedHint": "未能在本地原件中复开该引文。",
  "evidence.showPage": "查看原页",
  "evidence.hidePage": "收起原页",
  "evidence.openPdf": "打开原件 PDF",
  "evidence.pageUnavailable": "原页读取失败。",
  "evidence.quoteNotFound": "原页中未定位到该引文。",
  "evidence.pageMissing": "未挂载本地原件（或仅文本摘录）。",
  "pipeline.empty": "暂无生产 Run",
  "pipeline.emptyHint": "完成一次研究运行后，这里会出现漏斗与核验记录。",
  "pipeline.run": "运行",
  "pipeline.funnel": "生产过程漏斗",
  "pipeline.plan": "1. 规划问题槽",
  "pipeline.spec": "研究规范",
  "pipeline.discover": "2. 取证轮次",
  "pipeline.discoverSub": "命中证据 {count} 条",
  "pipeline.compile": "3. 编译候选",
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
  "pipeline.colClaim": "主张 ID",
  "pipeline.colOutcome": "裁决",
  "pipeline.colScopeReview": "需核时点",
  "pipeline.colReason": "核验理由",
  "pipeline.review": "待核时点",
  "pipeline.clear": "明确",
  "pipeline.updated": "最近更新 {time} · 共 {count} 个运行",
  "gaps.empty": "暂无缺口数据",
  "gaps.emptyHint": "当前工作区还没有可计算的覆盖率或问题槽。",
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
  "gaps.coverage.published": "发布覆盖 (Published)",
  "gaps.coverageTitle": "四套覆盖率看板",
  "gaps.summary": "已发布 {published} 条 · 已采信证据 {evidence} 条",
  "gaps.slotsTitle": "研究问题与缺口账本（{count}）",
  "gaps.colSlot": "槽位",
  "gaps.colDomain": "知识域",
  "gaps.colQuestion": "研究问题与反证条件",
  "gaps.colEvidence": "已采信证据",
  "gaps.colStatus": "状态",
  "gaps.noSlots": "当前工作区尚无冻结问题槽",
  "gaps.counter": "反证：{text}",
  "gaps.evidenceCount": "{count} 条",
  "gaps.status.missing": "缺失",
  "gaps.status.partial": "部分",
  "gaps.status.evidence_only": "仅有证据"
};
var en = {
  "claimTab.title": "Claim",
  "claimTab.empty": "No claim selected",
  "claimTab.emptyHint": "Open a claim from a tool result or the right-tab entry.",
  "claimTab.notFound": "Claim not found",
  "claimTab.notFoundHint": "It may not exist in the current release.",
  "claimTab.openPanel": "Open in main panel",
  "claimTab.hint": "This tab remembers the last claim.",
  "tool.search": "Knowledge search",
  "tool.trace": "Claim trace",
  "tool.gaps": "Coverage gaps",
  "tool.status": "Isolation status",
  "tool.hits": "{count} hits",
  "tool.noHits": "No published claim matched.",
  "tool.supported": "Admitted support",
  "tool.unsupported": "No admitted support",
  "tool.noStatement": "No statement available.",
  "tool.openRight": "Open in right tab",
  "tool.openPanel": "Open knowledge panel",
  "tool.toolCount": "{count} tools",
  "tool.enumerated": "Enumerated",
  "tool.notEnumerated": "Not enumerated",
  "tool.result": "Result",
  "tool.failed": "The tool failed.",
  "tool.emptyResult": "The tool returned no content.",
  "common.backToChat": "Back to chat",
  "settings.heading": "Industry knowledge",
  "settings.description": "Inspect the data source, open the knowledge panel, or copy the profile config.",
  "settings.status": "Data source",
  "settings.configured": "Configured",
  "settings.unconfigured": "Not configured",
  "settings.unconfiguredHint": "Set dsh-ik-host dbPath in the profile cordis.patch.yml, then reload the Web service.",
  "settings.dbPath": "Database",
  "settings.latest": "Latest release",
  "settings.openPanel": "Open knowledge panel",
  "settings.openLegacy": "Open legacy read-only page",
  "settings.config": "Config snippet",
  "settings.configHint": "Restart the host process for changes to take effect.",
  "settings.copy": "Copy",
  "settings.copied": "Copied",
  "settings.copyFailed": "Copy failed",
  "settings.count.claims": "Claims",
  "settings.count.entities": "Entities",
  "settings.count.runs": "Runs",
  "settings.count.snapshots": "Sources",
  "settings.count.releases": "Releases",
  "header.chipHint": "Open industry knowledge",
  "header.chipLabel": "Industry knowledge · {release} · {count} claims",
  "panel.title": "Industry knowledge",
  "panel.subtitle": "Read-only knowledge asset browser",
  "common.refresh": "Refresh",
  "common.retry": "Retry",
  "common.loading": "Loading…",
  "tab.knowledge": "Knowledge",
  "tab.pipeline": "Production",
  "tab.gaps": "Gaps",
  "setup.title": "Workspace not configured",
  "setup.body": "This panel reads the read-only SQLite database from the plugin config. Set dbPath in the profile patch layer, then reload the Web service.",
  "setup.hint": "Config changes take effect after the host process restarts; dbPath must be absolute.",
  "setup.profile": "Config file",
  "setup.workspace": "Workspace",
  "filter.release": "Release",
  "filter.compare": "Baseline",
  "filter.compareNone": "None",
  "filter.entity": "Entity",
  "filter.allEntities": "All entities",
  "filter.search": "Search",
  "filter.searchPlaceholder": "Search claims / quotes…",
  "filter.onlyAdded": "Added only",
  "filter.count": "{count} claims",
  "filter.claims": "Claims",
  "filter.showMore": "Show more ({count} left)",
  "filter.empty": "No claims",
  "filter.emptyHint": "No published claim matches the current filters.",
  "claim.noEntity": "No entity",
  "claim.noTime": "Unknown time",
  "claim.added": "Added",
  "claim.type": "Claim",
  "detail.empty": "Select a claim",
  "detail.emptyHint": "Pick a claim in the list to inspect its statement, scope, and evidence.",
  "detail.back": "Back to list",
  "detail.statement": "Statement",
  "detail.scope": "Scope",
  "detail.scopeEmpty": "No scope recorded",
  "detail.evidence": "Evidence ({count})",
  "detail.evidenceEmpty": "No bound evidence",
  "detail.provenance": "Provenance",
  "detail.release": "Release",
  "detail.revision": "Revision",
  "detail.polarity": "Polarity",
  "evidence.verified": "Physical reopen verified",
  "evidence.checking": "Checking…",
  "evidence.unverified": "Not verified",
  "evidence.binding": "Binding",
  "evidence.pageNo": "Page {page}",
  "evidence.unverifiedHint": "The quote could not be reopened in the local source.",
  "evidence.showPage": "Show page",
  "evidence.hidePage": "Hide page",
  "evidence.openPdf": "Open source PDF",
  "evidence.pageUnavailable": "Failed to read the page.",
  "evidence.quoteNotFound": "Quote not found on this page.",
  "evidence.pageMissing": "Local source not mounted (text excerpt only).",
  "pipeline.empty": "No production runs",
  "pipeline.emptyHint": "A research run will show its funnel and verification records here.",
  "pipeline.run": "Run",
  "pipeline.funnel": "Production funnel",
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
  "pipeline.colClaim": "Claim",
  "pipeline.colOutcome": "Outcome",
  "pipeline.colScopeReview": "Scope review",
  "pipeline.colReason": "Reason",
  "pipeline.review": "Needs review",
  "pipeline.clear": "Clear",
  "pipeline.updated": "Updated {time} · {count} runs",
  "gaps.empty": "No gap data",
  "gaps.emptyHint": "This workspace has no coverage or slots to compute yet.",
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
  "gaps.coverageTitle": "Four coverage boards",
  "gaps.summary": "{published} published · {evidence} admitted evidence",
  "gaps.slotsTitle": "Research questions and gap ledger ({count})",
  "gaps.colSlot": "Slot",
  "gaps.colDomain": "Domain",
  "gaps.colQuestion": "Question and counter-condition",
  "gaps.colEvidence": "Admitted evidence",
  "gaps.colStatus": "Status",
  "gaps.noSlots": "No frozen question slots in this workspace",
  "gaps.counter": "Counter: {text}",
  "gaps.evidenceCount": "{count}",
  "gaps.status.missing": "Missing",
  "gaps.status.partial": "Partial",
  "gaps.status.evidence_only": "Evidence only"
};

// src/client/styles.css
var styles_default = "/* 行业知识面板：只消费 --dsw-alias-* 语义 token；中性描边 0.5px。 */\n\n.ik-panel {\n  box-sizing: border-box;\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  background: var(--dsw-alias-bg-layer-1);\n  color: var(--dsw-alias-label-primary);\n}\n\n.ik-header {\n  display: flex;\n  align-items: flex-start;\n  gap: 12px;\n  padding: 16px 24px 12px;\n}\n\n.ik-header-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }\n.ik-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; }\n.ik-sub { margin: 0; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.ik-header-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; flex: none; }\n\n.ik-btn {\n  appearance: none;\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  height: 28px;\n  padding: 0 10px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  font-size: 12.5px;\n  line-height: 18px;\n  cursor: pointer;\n}\n.ik-btn:hover { background: var(--dsw-alias-bg-base); }\n.ik-btn:disabled { opacity: 0.5; cursor: default; }\n.ik-btn-icon { width: 28px; padding: 0; justify-content: center; }\n.ik-btn-ghost { border-color: transparent; background: transparent; }\n.ik-btn-ghost:hover { background: var(--dsw-alias-bg-layer-2); }\n\n.ik-tabs {\n  display: flex;\n  gap: 4px;\n  padding: 0 24px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l1);\n  flex: none;\n}\n.ik-tab {\n  appearance: none;\n  border: 0;\n  background: transparent;\n  padding: 8px 10px 9px;\n  margin-bottom: -0.5px;\n  border-bottom: 2px solid transparent;\n  color: var(--dsw-alias-label-secondary);\n  font: inherit;\n  font-size: 12.5px;\n  line-height: 18px;\n  cursor: pointer;\n}\n.ik-tab:hover { color: var(--dsw-alias-label-primary); }\n.ik-tab[aria-selected='true'] { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-brand-primary); font-weight: 500; }\n.ik-tab-count { margin-left: 4px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }\n\n.ik-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }\n.ik-scroll { flex: 1; min-height: 0; overflow: auto; padding: 16px 24px 24px; display: flex; flex-direction: column; gap: 12px; }\n\n.ik-toolbar {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 8px;\n  padding: 10px 24px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l1);\n  flex: none;\n}\n.ik-field { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); }\n.ik-input, .ik-select {\n  height: 28px;\n  padding: 0 8px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-base);\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  font-size: 12.5px;\n  line-height: 18px;\n  outline: none;\n  max-width: 280px;\n}\n.ik-input:focus, .ik-select:focus { border-color: var(--dsw-alias-brand-primary); }\n.ik-input::placeholder { color: var(--dsw-alias-label-secondary); }\n.ik-check { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); cursor: pointer; }\n.ik-spacer { flex: 1; }\n\n.ik-knowledge { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(260px, 340px) minmax(0, 1fr); }\n.ik-list { min-height: 0; overflow: auto; border-right: 0.5px solid var(--dsw-alias-border-l1); }\n.ik-list-empty { padding: 24px; }\n.ik-claim {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  width: 100%;\n  padding: 10px 14px;\n  border: 0;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l1);\n  background: transparent;\n  color: inherit;\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n}\n.ik-claim:hover { background: var(--dsw-alias-bg-base); }\n.ik-claim[aria-current='true'] { background: var(--dsw-alias-bg-layer-2); box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary); }\n.ik-claim-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }\n.ik-claim-text { font-size: 12.5px; line-height: 19px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }\n\n.ik-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  padding: 1px 7px;\n  border-radius: 999px;\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-secondary);\n  font-size: 11px;\n  line-height: 16px;\n  white-space: nowrap;\n}\n.ik-chip-brand { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); }\n.ik-chip-success { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent); color: var(--dsw-alias-state-success-primary); }\n.ik-chip-warn { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 16%, transparent); color: var(--dsw-alias-state-warn-primary); }\n.ik-chip-error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent); color: var(--dsw-alias-state-error-primary); }\n.ik-mono { font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); font-size: 11.5px; }\n\n.ik-detail { min-width: 0; min-height: 0; overflow: auto; padding: 18px 24px 28px; display: flex; flex-direction: column; gap: 14px; }\n.ik-detail-head { display: flex; flex-direction: column; gap: 6px; }\n.ik-detail-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 600; }\n.ik-detail-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }\n.ik-statement { margin: 0; font-size: 13.5px; line-height: 22px; }\n.ik-section { display: flex; flex-direction: column; gap: 6px; }\n.ik-section-title { font-size: 12px; line-height: 17px; font-weight: 600; color: var(--dsw-alias-label-secondary); }\n.ik-card { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }\n.ik-kv { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; font-size: 12px; line-height: 18px; }\n.ik-kv dt { color: var(--dsw-alias-label-secondary); }\n.ik-kv dd { margin: 0; overflow-wrap: anywhere; }\n.ik-quote { margin: 0; padding: 2px 0 2px 10px; border-left: 2px solid var(--dsw-alias-border-l2); font-size: 12.5px; line-height: 20px; color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; }\n.ik-page { margin: 0; max-height: 220px; overflow: auto; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; line-height: 19px; white-space: pre-wrap; overflow-wrap: anywhere; }\n.ik-page mark { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent); color: inherit; border-radius: 3px; }\n.ik-link { color: var(--dsw-alias-brand-primary); text-decoration: none; font-weight: 500; }\n.ik-link:hover { text-decoration: underline dotted; text-underline-offset: 3px; }\n\n.ik-empty {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 6px;\n  padding: 28px 24px;\n  border: 0.5px dashed var(--dsw-alias-border-l2);\n  border-radius: 10px;\n  color: var(--dsw-alias-label-secondary);\n  text-align: center;\n  font-size: 12.5px;\n  line-height: 19px;\n}\n.ik-error { align-items: flex-start; text-align: left; color: var(--dsw-alias-label-primary); }\n.ik-error-title { font-weight: 600; }\n.ik-error-hint { color: var(--dsw-alias-label-secondary); }\n\n.ik-skeleton { height: 12px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); animation: ik-pulse 1.4s ease-in-out infinite; }\n.ik-skeleton-row { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; }\n@keyframes ik-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }\n@media (prefers-reduced-motion: reduce) { .ik-skeleton { animation: none; } }\n\n.ik-funnel { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }\n.ik-funnel-step { padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); display: flex; flex-direction: column; gap: 2px; }\n.ik-funnel-label { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary); }\n.ik-funnel-num { font-size: 18px; line-height: 26px; font-weight: 600; font-variant-numeric: tabular-nums; }\n.ik-funnel-sub { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }\n\n.ik-coverage { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }\n.ik-coverage-card { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }\n.ik-coverage-label { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary); }\n.ik-coverage-num { font-size: 17px; line-height: 24px; font-weight: 600; font-variant-numeric: tabular-nums; }\n.ik-bar { height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }\n.ik-bar-fill { height: 100%; background: var(--dsw-alias-brand-primary); border-radius: 999px; }\n\n.ik-table-wrap { overflow: auto; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; }\n.ik-table { width: 100%; border-collapse: collapse; font-size: 12px; line-height: 18px; }\n.ik-table th { position: sticky; top: 0; padding: 7px 10px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-weight: 600; text-align: left; white-space: nowrap; }\n.ik-table td { padding: 7px 10px; border-top: 0.5px solid var(--dsw-alias-border-l1); vertical-align: top; overflow-wrap: anywhere; }\n.ik-table code { font-size: 11.5px; }\n\n.ik-setup { max-width: 720px; }\n.ik-code { margin: 0; padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-size: 11.5px; line-height: 18px; white-space: pre-wrap; overflow-wrap: anywhere; }\n\n@media (max-width: 960px) {\n  .ik-funnel { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .ik-coverage { grid-template-columns: minmax(0, 1fr); }\n}\n@media (max-width: 900px) {\n  .ik-header, .ik-toolbar, .ik-tabs { padding-left: 16px; padding-right: 16px; }\n  .ik-scroll, .ik-detail { padding-left: 16px; padding-right: 16px; }\n  .ik-knowledge { grid-template-columns: minmax(0, 1fr); }\n  .ik-knowledge[data-drill='detail'] .ik-list { display: none; }\n  .ik-knowledge[data-drill='list'] .ik-detail { display: none; }\n  .ik-list { border-right: 0; }\n}\n@media (max-width: 640px) {\n  .ik-funnel { grid-template-columns: minmax(0, 1fr); }\n}\n.ik-detail-back { display: none; }\n@media (max-width: 900px) { .ik-detail-back { display: inline-flex; } }\n\n.ik-claimtab {\n  box-sizing: border-box;\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  overflow: auto;\n  padding: 12px 14px;\n  background: var(--dsw-alias-bg-layer-1);\n  color: var(--dsw-alias-label-primary);\n}\n.ik-claimtab-actions { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }\n\n.ik-tool-rows { display: flex; flex-direction: column; gap: 4px; }\n.ik-tool-row {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 6px 8px;\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-2);\n  font-size: 12px;\n  line-height: 18px;\n}\n.ik-tool-row-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }\n.ik-tool-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }\n.ik-tool-pre {\n  margin: 0;\n  max-height: 180px;\n  overflow: auto;\n  font-size: 11.5px;\n  line-height: 17px;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n.ik-settings { display: flex; flex-direction: column; gap: 14px; max-width: 780px; padding: 4px 0 24px; }\n.ik-settings-title { margin: 0 0 2px; font-size: 16px; line-height: 24px; font-weight: 600; }\n.ik-settings-card {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  padding: 14px 16px;\n  border: 0.5px solid var(--dsw-alias-border-l1);\n  border-radius: 10px;\n  background: var(--dsw-alias-bg-base);\n}\n.ik-settings-cardhead { display: flex; align-items: center; gap: 8px; font-size: 13px; line-height: 19px; font-weight: 600; }\n.ik-settings-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }\n.ik-settings-counts { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }\n.ik-settings-count {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  padding: 8px 10px;\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-2);\n}\n.ik-settings-countnum { font-size: 16px; line-height: 23px; font-weight: 600; font-variant-numeric: tabular-nums; }\n\n.ik-list-foot { display: flex; justify-content: center; padding: 10px 14px; }\n\n.ik-header-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  height: 24px;\n  padding: 0 9px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 999px;\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-secondary);\n  font: inherit;\n  font-size: 11.5px;\n  line-height: 16px;\n  white-space: nowrap;\n  cursor: pointer;\n}\n.ik-header-chip:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); }\n.ik-header-chip-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); flex: none; }\n.ik-header-chip-sep { opacity: 0.5; }\n.ik-detail-section { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }\n";

// src/client/index.jsx
var import_jsx_runtime11 = require("react/jsx-runtime");
var PANEL_ID = "dsh-ik";
var TAB_ID = "dsh-ik-claim";
var TOOL_VIEW_KEYS = ["knowledge_search", "knowledge_get", "industry_knowledge", "ik_search", "ik_iso_status"];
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
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { style: { display: "inline-flex", alignItems: "center", justifyContent: "center" }, "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)(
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
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("path", { d: "M12 3 3 8l9 5 9-5-9-5Z" }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("path", { d: "M3 12l9 5 9-5" }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("path", { d: "M3 16l9 5 9-5" })
      ]
    }
  ) });
}
var inject = ["slots", "locale"];
function apply(ctx) {
  const t = createTranslate(ctx);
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
  const openPanel = (claimId) => {
    if (typeof claimId === "string" && claimId.length > 0) setPendingClaim(claimId);
    const layout = ctx.get("layout");
    if (layout && typeof layout.selectPanel === "function") layout.selectPanel(PANEL_ID);
  };
  const backToChat = () => {
    const layout = ctx.get("layout");
    if (layout && typeof layout.selectPanel === "function") layout.selectPanel(null);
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
  }, (props) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Glyph, { size: props?.size })));
  ctx.slots.register({ name: "main", key: PANEL_ID }, () => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Panel, { t, backToChat }));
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
    scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({
      name: "sidebar.right.pane.tab",
      key: TAB_ID,
      inject: () => ({ openPanel })
    }, (props) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ClaimTab, { ...props, t })));
    scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register({
      name: "sidebar.right.pane.tab.title",
      key: TAB_ID
    }, (props) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ClaimTabTitle, { ...props, t })));
  });
  ctx.slots.inject("settings.section", () => ctx.slots.register({
    name: "settings.section",
    id: PANEL_ID,
    order: 120,
    label: () => t("settings.heading")
  }, () => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(SettingsPage, { t, openPanel: () => openPanel() })));
  ctx.slots.inject("settings.section.icon", () => ctx.slots.register({
    name: "settings.section.icon",
    id: PANEL_ID,
    order: 120
  }, (props) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(Glyph, { size: props?.size })));
  ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
    name: "conversation.session.header.utilities",
    id: "dsh-ik:status",
    order: 120,
    inject: () => ({ openPanel })
  }, (props) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(HeaderStatus, { ...props, t })));
  ctx.slots.inject("plugins.detail.section", () => ctx.slots.register({
    name: "plugins.detail.section",
    id: "dsh-ik:status",
    order: 120,
    inject: () => ({ openPanel })
  }, (props) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(PluginDetailSection, { ...props, t })));
  for (const key of TOOL_VIEW_KEYS) {
    ctx.slots.register({
      name: "tool.call.toolview",
      key,
      inject: () => ({ openClaim, openPanel })
    }, (props) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ToolView, { ...props, t }));
  }
}

    })(require, module, exports)
    return module.exports
  },
})
