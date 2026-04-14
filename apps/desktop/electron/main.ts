import { app, BrowserWindow, ipcMain, shell } from "electron";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn, type ChildProcess } from "child_process";

type ResourceKind = "obsidian" | "n8n" | "apify" | "plan" | "skill";
type ChatMessageRole = "assistant" | "user" | "tool";

type DesktopSettings = {
  apiBaseUrl: string;
  apiKey: string;
  obsidianVaultPath: string;
  n8nWorkflowDir: string;
  n8nApiBaseUrl: string;
  n8nApiKey: string;
  apifyDataDir: string;
  apifyApiBaseUrl: string;
  apifyApiToken: string;
};

type DesktopConversation = {
  id: string;
  title: string;
  canonicalTitle?: string;
  preview: string;
  updatedAt: string;
  source: string;
  messageCount?: number;
  isPinned?: boolean;
};

type DesktopSessionMessage = {
  role: ChatMessageRole;
  content: string;
  meta?: string;
};

type DesktopSessionDetail = {
  id: string;
  title: string;
  canonicalTitle?: string;
  updatedAt: string;
  source: string;
  messageCount: number;
  messages: DesktopSessionMessage[];
  isPinned?: boolean;
};

type DesktopResource = {
  id: string;
  kind: ResourceKind;
  title: string;
  subtitle: string;
  preview: string;
  updatedAt: string;
  path?: string;
  tags: string[];
  status?: string;
  isFavorite?: boolean;
};

type ServiceStatus = {
  reachable: boolean;
  baseUrl: string;
  launchCommand: string;
  error?: string;
};

type BootstrapData = {
  settings: DesktopSettings;
  conversations: DesktopConversation[];
  resources: DesktopResource[];
  serviceStatus: ServiceStatus;
};

type ChatRequest = {
  input: string;
  previousResponseId?: string;
  attachments?: Array<{ title: string; content: string }>;
};

type ChatResponse = {
  ok: boolean;
  outputText: string;
  responseId?: string;
  error?: string;
};

type ResourceContent = {
  title: string;
  content: string;
  path: string;
  kind: string;
};

type DesktopMetadata = {
  pinnedConversationIds: string[];
  favoriteResourceIds: string[];
  conversationAliases: Record<string, string>;
};

const appRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(appRoot, "..", "..");
const hermesHome = process.env.HERMES_HOME || path.join(os.homedir(), ".hermes");
const sessionsDir = path.join(hermesHome, "sessions");
const plansDir = path.join(repoRoot, "docs", "plans");
const skillsDir = path.join(repoRoot, "skills");
const optionalSkillsDir = path.join(repoRoot, "optional-skills");
const resourceContentCache = new Map<string, ResourceContent>();
const sessionDetailCache = new Map<string, DesktopSessionDetail>();

let mainWindow: BrowserWindow | null = null;
let hermesChild: ChildProcess | null = null;
let cachedUserDataPath = "";

function getUserDataPath() {
  if (!cachedUserDataPath) cachedUserDataPath = app.getPath("userData");
  return cachedUserDataPath;
}

function getSettingsPath() {
  return path.join(getUserDataPath(), "desktop-settings.json");
}

function getMetadataPath() {
  return path.join(getUserDataPath(), "desktop-metadata.json");
}

function getDefaultMetadata(): DesktopMetadata {
  return {
    pinnedConversationIds: [],
    favoriteResourceIds: [],
    conversationAliases: {},
  };
}

function loadMetadata(): DesktopMetadata {
  const defaults = getDefaultMetadata();
  const metadataPath = getMetadataPath();
  try {
    if (!pathExists(metadataPath)) {
      ensureDir(path.dirname(metadataPath));
      fs.writeFileSync(metadataPath, JSON.stringify(defaults, null, 2));
      return defaults;
    }
    const raw = JSON.parse(fs.readFileSync(metadataPath, "utf-8"));
    return {
      pinnedConversationIds: Array.isArray(raw.pinnedConversationIds) ? raw.pinnedConversationIds.filter(Boolean) : [],
      favoriteResourceIds: Array.isArray(raw.favoriteResourceIds) ? raw.favoriteResourceIds.filter(Boolean) : [],
      conversationAliases: raw.conversationAliases && typeof raw.conversationAliases === "object" ? raw.conversationAliases : {},
    };
  } catch {
    return defaults;
  }
}

function saveMetadata(partial: Partial<DesktopMetadata>) {
  const current = loadMetadata();
  const next: DesktopMetadata = {
    pinnedConversationIds: Array.isArray(partial.pinnedConversationIds) ? partial.pinnedConversationIds : current.pinnedConversationIds,
    favoriteResourceIds: Array.isArray(partial.favoriteResourceIds) ? partial.favoriteResourceIds : current.favoriteResourceIds,
    conversationAliases: partial.conversationAliases ? { ...current.conversationAliases, ...partial.conversationAliases } : current.conversationAliases,
  };
  const metadataPath = getMetadataPath();
  ensureDir(path.dirname(metadataPath));
  fs.writeFileSync(metadataPath, JSON.stringify(next, null, 2));
  return next;
}

function ensureDir(dirPath: string) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function pathExists(target: string) {
  try {
    return fs.existsSync(target);
  } catch {
    return false;
  }
}

function findFirstExisting(candidates: string[]) {
  for (const candidate of candidates) {
    if (candidate && pathExists(candidate)) return candidate;
  }
  return candidates[0] || "";
}

function normalizeBaseUrl(input: string, suffix = "") {
  const trimmed = (input || "").trim();
  if (!trimmed) return "";
  const normalized = trimmed.replace(/\/+$/, "");
  if (!suffix) return normalized;
  if (normalized.toLowerCase().endsWith(suffix.toLowerCase())) return normalized;
  return `${normalized}${suffix}`;
}

function normalizeN8nApiBaseUrl(input: string) {
  return normalizeBaseUrl(input, "/api/v1");
}

function normalizeApifyApiBaseUrl(input: string) {
  return normalizeBaseUrl(input || "https://api.apify.com", "");
}

function getDefaultSettings(): DesktopSettings {
  const isWindows = process.platform === "win32";
  const home = os.homedir();
  const windowsVaultCandidates = [
    process.env.OBSIDIAN_VAULT_PATH || "",
    path.join(home, "Documents", "Pearly Space"),
    path.join(home, "OneDrive", "Documents", "Pearly Space"),
    "C:\\Users\\pearl\\Documents\\Pearly Space",
    "C:\\Users\\pearl\\OneDrive\\Documents\\Pearly Space",
    path.join(home, "Documents", "Obsidian Vault"),
  ];
  const wslVaultCandidates = [
    process.env.OBSIDIAN_VAULT_PATH || "",
    "/mnt/c/Users/pearl/Documents/Pearly Space",
    "/mnt/c/Users/pearl/OneDrive/Documents/Pearly Space",
    path.join(home, "Documents", "Pearly Space"),
    path.join(home, "Documents", "Obsidian Vault"),
  ];
  const windowsN8nCandidates = [
    path.join(home, "OneDrive", "Documents", "Black Pearl Marketing 2026", "n8n-skeletons"),
    "C:\\Users\\pearl\\OneDrive\\Documents\\Black Pearl Marketing 2026\\n8n-skeletons",
    path.join(home, ".n8n"),
    "",
  ];
  const wslN8nCandidates = [
    "/mnt/c/Users/pearl/OneDrive/Documents/Black Pearl Marketing 2026/n8n-skeletons",
    path.join(home, ".n8n"),
    "",
  ];
  return {
    apiBaseUrl: "http://127.0.0.1:8642/v1",
    apiKey: "",
    obsidianVaultPath: findFirstExisting(isWindows ? windowsVaultCandidates : wslVaultCandidates),
    n8nWorkflowDir: findFirstExisting(isWindows ? windowsN8nCandidates : wslN8nCandidates),
    n8nApiBaseUrl: "http://127.0.0.1:5678",
    n8nApiKey: "",
    apifyDataDir: "",
    apifyApiBaseUrl: "https://api.apify.com",
    apifyApiToken: "",
  };
}

function loadSettings(): DesktopSettings {
  const defaults = getDefaultSettings();
  const settingsPath = getSettingsPath();
  try {
    if (!pathExists(settingsPath)) {
      ensureDir(path.dirname(settingsPath));
      fs.writeFileSync(settingsPath, JSON.stringify(defaults, null, 2));
      return defaults;
    }
    const raw = JSON.parse(fs.readFileSync(settingsPath, "utf-8"));
    return {
      ...defaults,
      ...raw,
      n8nApiBaseUrl: normalizeN8nApiBaseUrl(raw.n8nApiBaseUrl || defaults.n8nApiBaseUrl),
      apifyApiBaseUrl: normalizeApifyApiBaseUrl(raw.apifyApiBaseUrl || defaults.apifyApiBaseUrl),
    };
  } catch {
    return defaults;
  }
}

function saveSettings(partial: Partial<DesktopSettings>) {
  const current = loadSettings();
  const next = { ...current, ...partial };
  next.n8nApiBaseUrl = normalizeN8nApiBaseUrl(next.n8nApiBaseUrl);
  next.apifyApiBaseUrl = normalizeApifyApiBaseUrl(next.apifyApiBaseUrl);
  const settingsPath = getSettingsPath();
  ensureDir(path.dirname(settingsPath));
  fs.writeFileSync(settingsPath, JSON.stringify(next, null, 2));
  return next;
}

function formatRelativeTime(mtimeMs: number) {
  const diff = Date.now() - mtimeMs;
  const minutes = Math.max(1, Math.floor(diff / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(mtimeMs).toLocaleDateString();
}

function truncate(text: string, limit = 180) {
  const normalized = (text || "").replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit - 1)}…`;
}

function walkFiles(dirPath: string, allowedExts: string[], limit = 200) {
  const results: string[] = [];
  if (!dirPath || !pathExists(dirPath)) return results;
  const queue = [dirPath];
  while (queue.length && results.length < limit) {
    const current = queue.shift()!;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (results.length >= limit) break;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith(".")) queue.push(full);
      } else if (allowedExts.includes(path.extname(entry.name).toLowerCase())) {
        results.push(full);
      }
    }
  }
  return results;
}

function deriveSessionTitle(session: any) {
  const messages = Array.isArray(session?.messages) ? session.messages : [];
  const firstUser = messages.find((msg: any) => msg?.role === "user");
  const content = typeof firstUser?.content === "string" ? firstUser.content : "Untitled conversation";
  return truncate(content, 56);
}

function deriveSessionPreview(session: any) {
  const messages = Array.isArray(session?.messages) ? session.messages : [];
  const firstAssistant = messages.find((msg: any) => msg?.role === "assistant" && typeof msg?.content === "string" && msg.content.trim());
  const content = typeof firstAssistant?.content === "string" ? firstAssistant.content : "Open this session in chat to continue working.";
  return truncate(content, 110);
}

function extractDisplayMessages(session: any): DesktopSessionMessage[] {
  const rawMessages = Array.isArray(session?.messages) ? session.messages : [];
  const displayMessages: DesktopSessionMessage[] = [];
  for (const msg of rawMessages) {
    const role = msg?.role;
    const content = typeof msg?.content === "string" ? msg.content.trim() : "";
    if (!content) continue;
    if (role !== "user" && role !== "assistant" && role !== "tool") continue;
    if (role === "tool") {
      displayMessages.push({ role: "tool", content: truncate(content, 500), meta: "Tool result" });
      continue;
    }
    displayMessages.push({ role, content, meta: undefined });
  }
  return displayMessages;
}

function applyConversationMetadata(items: DesktopConversation[], metadata: DesktopMetadata) {
  return [...items]
    .map((item) => ({
      ...item,
      canonicalTitle: item.canonicalTitle || item.title,
      title: metadata.conversationAliases[item.id] || item.title,
      isPinned: metadata.pinnedConversationIds.includes(item.id),
    }))
    .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.title.localeCompare(b.title));
}

function applySessionDetailMetadata(detail: DesktopSessionDetail, metadata: DesktopMetadata): DesktopSessionDetail {
  return {
    ...detail,
    canonicalTitle: detail.canonicalTitle || detail.title,
    title: metadata.conversationAliases[detail.id] || detail.title,
    isPinned: metadata.pinnedConversationIds.includes(detail.id),
  };
}

function applyResourceMetadata(resources: DesktopResource[], metadata: DesktopMetadata) {
  return [...resources]
    .map((resource) => ({ ...resource, isFavorite: metadata.favoriteResourceIds.includes(resource.id) }))
    .sort((a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)) || a.title.localeCompare(b.title));
}

function getSessionFiles(limit = 80) {
  if (!pathExists(sessionsDir)) return [] as string[];
  return walkFiles(sessionsDir, [".json"], 120)
    .filter((filePath) => path.basename(filePath).startsWith("session_"))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, limit);
}

function parseConversationSummary(filePath: string): DesktopConversation | null {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    const stat = fs.statSync(filePath);
    const messages = extractDisplayMessages(raw);
    return {
      id: raw.session_id || path.basename(filePath, ".json"),
      title: deriveSessionTitle(raw),
      canonicalTitle: deriveSessionTitle(raw),
      preview: deriveSessionPreview(raw),
      updatedAt: formatRelativeTime(stat.mtimeMs),
      source: filePath,
      messageCount: messages.length,
    };
  } catch {
    return null;
  }
}

function getRecentConversations(limit = 10): DesktopConversation[] {
  return applyConversationMetadata(getSessionFiles(limit).map(parseConversationSummary).filter(Boolean) as DesktopConversation[], loadMetadata());
}

function listConversations(query = "", limit = 40): DesktopConversation[] {
  const normalized = query.trim().toLowerCase();
  const metadata = loadMetadata();
  const all = applyConversationMetadata(getSessionFiles(120).map(parseConversationSummary).filter(Boolean) as DesktopConversation[], metadata);
  if (!normalized) return all.slice(0, limit);
  return all.filter((item) => [item.title, item.canonicalTitle || "", item.preview, item.source].join(" ").toLowerCase().includes(normalized)).slice(0, limit);
}

function loadConversation(conversationId: string): DesktopSessionDetail {
  const metadata = loadMetadata();
  const cached = sessionDetailCache.get(conversationId);
  if (cached) return applySessionDetailMetadata(cached, metadata);
  const match = getSessionFiles(120).find((filePath) => path.basename(filePath).includes(conversationId));
  if (!match) {
    return applySessionDetailMetadata({ id: conversationId, title: "Missing conversation", updatedAt: "Unknown", source: "", messageCount: 0, messages: [{ role: "tool", content: "This conversation could not be found on disk.", meta: "Session load error" }] }, metadata);
  }
  try {
    const raw = JSON.parse(fs.readFileSync(match, "utf-8"));
    const stat = fs.statSync(match);
    const detail: DesktopSessionDetail = {
      id: raw.session_id || conversationId,
      title: deriveSessionTitle(raw),
      canonicalTitle: deriveSessionTitle(raw),
      updatedAt: formatRelativeTime(stat.mtimeMs),
      source: match,
      messageCount: Array.isArray(raw.messages) ? raw.messages.length : 0,
      messages: extractDisplayMessages(raw),
    };
    sessionDetailCache.set(conversationId, detail);
    return applySessionDetailMetadata(detail, metadata);
  } catch {
    return applySessionDetailMetadata({ id: conversationId, title: "Unreadable conversation", updatedAt: "Unknown", source: match, messageCount: 0, messages: [{ role: "tool", content: "Hermes Desktop could not parse this session file.", meta: "Session parse error" }] }, metadata);
  }
}

function cacheResourceContent(id: string, value: ResourceContent) {
  resourceContentCache.set(id, value);
}

function fileToResource(kind: ResourceKind, filePath: string): DesktopResource | null {
  try {
    const stat = fs.statSync(filePath);
    const raw = fs.readFileSync(filePath, "utf-8");
    let title = path.basename(filePath);
    let subtitle = filePath;
    const tags: string[] = [];
    const preview = truncate(raw.split(/\r?\n/).filter(Boolean).slice(0, 4).join(" "), 180) || "No preview available.";
    let status: string | undefined;
    if (kind === "obsidian") {
      title = path.basename(filePath, path.extname(filePath));
      subtitle = `Obsidian note • ${path.dirname(filePath)}`;
      tags.push("obsidian", "note");
    } else if (kind === "n8n") {
      try {
        const parsed = JSON.parse(raw);
        title = parsed.name || title;
        status = parsed.active ? "Active" : "Draft";
        tags.push("n8n", "workflow");
      } catch {
        tags.push("n8n", "json");
      }
      subtitle = `Workflow JSON • ${path.basename(filePath)}`;
    } else if (kind === "plan") {
      title = path.basename(filePath, path.extname(filePath)).replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/-/g, " ");
      subtitle = `Implementation plan • ${path.relative(repoRoot, filePath)}`;
      tags.push("plan");
    } else if (kind === "skill") {
      const match = raw.match(/^name:\s*(.+)$/m);
      title = match?.[1]?.trim() || path.basename(path.dirname(filePath));
      subtitle = `Skill • ${path.relative(repoRoot, filePath)}`;
      tags.push("skill");
    } else if (kind === "apify") {
      title = path.basename(filePath, path.extname(filePath));
      subtitle = `Apify data • ${path.basename(filePath)}`;
      tags.push("apify");
    }
    return { id: `${kind}:${filePath}`, kind, title, subtitle, preview, updatedAt: formatRelativeTime(stat.mtimeMs), path: filePath, tags, status };
  } catch {
    return null;
  }
}

function makeRemoteResource(id: string, kind: ResourceKind, title: string, subtitle: string, preview: string, updatedAt: string, tags: string[], status: string | undefined, pathValue: string, rawPayload: unknown) {
  cacheResourceContent(id, { title, content: JSON.stringify(rawPayload, null, 2), path: pathValue, kind });
  return { id, kind, title, subtitle, preview: truncate(preview, 180), updatedAt, path: pathValue, tags, status } satisfies DesktopResource;
}

async function fetchJson(url: string, headers: Record<string, string>) {
  const response = await fetch(url, { headers });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    const message = typeof data?.message === "string" ? data.message : typeof data?.error?.message === "string" ? data.error.message : `HTTP ${response.status}`;
    throw new Error(message);
  }
  return data;
}

function getCollectionItems(payload: any) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.items)) return payload.data.items;
  if (Array.isArray(payload?.items)) return payload.items;
  return [];
}

async function fetchN8nResources(settings: DesktopSettings): Promise<DesktopResource[]> {
  const resources: DesktopResource[] = [];
  if (!settings.n8nApiBaseUrl || !settings.n8nApiKey) return resources;
  const headers = { "X-N8N-API-KEY": settings.n8nApiKey, Accept: "application/json" };
  try {
    const workflowsPayload = await fetchJson(`${settings.n8nApiBaseUrl}/workflows?limit=100`, headers);
    const workflows = getCollectionItems(workflowsPayload);
    const editorBase = settings.n8nApiBaseUrl.replace(/\/api\/v1$/i, "");
    for (const workflow of workflows.slice(0, 60)) {
      const id = String(workflow.id || workflow.name || Math.random());
      const name = workflow.name || `Workflow ${id}`;
      const nodeCount = Array.isArray(workflow.nodes) ? workflow.nodes.length : 0;
      const tags = ["n8n", workflow.active ? "active" : "draft", ...(Array.isArray(workflow.tags) ? workflow.tags.map((tag: any) => tag.name || String(tag)) : [])].filter(Boolean).slice(0, 8);
      resources.push(makeRemoteResource(`n8n-api:${id}`, "n8n", name, `Live workflow • ${id}`, `${nodeCount} node${nodeCount === 1 ? "" : "s"}${workflow.updatedAt ? ` • updated ${workflow.updatedAt}` : ""}`, workflow.updatedAt || workflow.createdAt || "Live", tags, workflow.active ? "Active" : "Draft", `${editorBase}/workflow/${id}`, workflow));
    }
  } catch (error) {
    resources.push({ id: "n8n-api:error", kind: "n8n", title: "n8n API connection issue", subtitle: settings.n8nApiBaseUrl, preview: error instanceof Error ? error.message : "Unable to fetch workflows from n8n API.", updatedAt: "Now", tags: ["n8n", "api", "error"], status: "API error", path: settings.n8nApiBaseUrl });
  }
  return resources;
}

async function fetchApifyResources(settings: DesktopSettings): Promise<DesktopResource[]> {
  const resources: DesktopResource[] = [];
  if (!settings.apifyApiToken) return resources;
  const base = normalizeApifyApiBaseUrl(settings.apifyApiBaseUrl || "https://api.apify.com");
  const headers = { Authorization: `Bearer ${settings.apifyApiToken}`, Accept: "application/json" };
  try {
    const [actorsPayload, tasksPayload, runsPayload] = await Promise.all([
      fetchJson(`${base}/v2/acts?limit=12&desc=true`, headers),
      fetchJson(`${base}/v2/actor-tasks?limit=12&desc=true`, headers),
      fetchJson(`${base}/v2/actor-runs?limit=12&desc=true`, headers),
    ]);
    for (const actor of getCollectionItems(actorsPayload).slice(0, 8)) {
      const id = String(actor.id || actor.name || Math.random());
      resources.push(makeRemoteResource(`apify-api:actor:${id}`, "apify", actor.name || actor.title || `Actor ${id}`, `Apify actor • ${id}`, actor.description || actor.title || "Apify actor discovered from the live API.", actor.modifiedAt || actor.createdAt || "Live", ["apify", "actor", actor.isPublic ? "public" : "private"], actor.isDeprecated ? "Deprecated" : "Actor", `${base}/v2/acts/${id}`, actor));
    }
    for (const task of getCollectionItems(tasksPayload).slice(0, 8)) {
      const id = String(task.id || task.name || Math.random());
      resources.push(makeRemoteResource(`apify-api:task:${id}`, "apify", task.name || `Task ${id}`, `Apify task • ${id}`, task.title || task.description || "Saved Apify task configuration.", task.modifiedAt || task.createdAt || "Live", ["apify", "task"], "Task", `${base}/v2/actor-tasks/${id}`, task));
    }
    for (const run of getCollectionItems(runsPayload).slice(0, 8)) {
      const id = String(run.id || Math.random());
      const title = run.actName || run.defaultDatasetId || `Run ${id}`;
      resources.push(makeRemoteResource(`apify-api:run:${id}`, "apify", title, `Apify run • ${id}`, `${run.status || "unknown"}${run.startedAt ? ` • started ${run.startedAt}` : ""}${run.finishedAt ? ` • finished ${run.finishedAt}` : ""}`, run.finishedAt || run.startedAt || run.createdAt || "Live", ["apify", "run", run.status || "unknown"], run.status || "Run", `${base}/v2/actor-runs/${id}`, run));
    }
  } catch (error) {
    resources.push({ id: "apify-api:error", kind: "apify", title: "Apify API connection issue", subtitle: base, preview: error instanceof Error ? error.message : "Unable to fetch Apify actors/tasks/runs.", updatedAt: "Now", tags: ["apify", "api", "error"], status: "API error", path: base });
  }
  return resources;
}

async function collectResources(settings: DesktopSettings): Promise<DesktopResource[]> {
  resourceContentCache.clear();
  const resources: DesktopResource[] = [];
  for (const filePath of walkFiles(settings.obsidianVaultPath, [".md"], 80)) {
    const resource = fileToResource("obsidian", filePath);
    if (resource) resources.push(resource);
  }
  const [n8nApiResources, apifyApiResources] = await Promise.all([fetchN8nResources(settings), fetchApifyResources(settings)]);
  resources.push(...n8nApiResources, ...apifyApiResources);
  for (const filePath of walkFiles(settings.n8nWorkflowDir, [".json"], 80)) {
    const resource = fileToResource("n8n", filePath);
    if (resource) resources.push(resource);
  }
  for (const filePath of walkFiles(plansDir, [".md"], 60)) {
    const resource = fileToResource("plan", filePath);
    if (resource) resources.push(resource);
  }
  const skillFiles = [
    ...walkFiles(skillsDir, [".md"], 60).filter((filePath) => filePath.endsWith(`${path.sep}SKILL.md`)),
    ...walkFiles(optionalSkillsDir, [".md"], 60).filter((filePath) => filePath.endsWith(`${path.sep}SKILL.md`)),
  ];
  for (const filePath of skillFiles.slice(0, 40)) {
    const resource = fileToResource("skill", filePath);
    if (resource) resources.push(resource);
  }
  if (settings.apifyDataDir && pathExists(settings.apifyDataDir)) {
    for (const filePath of walkFiles(settings.apifyDataDir, [".json", ".md"], 40)) {
      const resource = fileToResource("apify", filePath);
      if (resource) resources.push(resource);
    }
  } else if (!settings.apifyApiToken) {
    resources.push({ id: "apify:placeholder", kind: "apify", title: "Connect Apify data", subtitle: "Add token or exported run folder in Settings", preview: "Set an Apify token and optional data folder in Settings to browse actors, tasks, runs, and exported outputs.", updatedAt: "Setup", tags: ["apify", "setup"], status: "Needs setup" });
  }
  if (!settings.n8nApiKey && !settings.n8nWorkflowDir) {
    resources.push({ id: "n8n:placeholder", kind: "n8n", title: "Connect n8n", subtitle: "Add API details or a workflow folder in Settings", preview: "You can browse live workflows through the n8n Public API or by pointing Hermes Desktop at an exported workflow directory.", updatedAt: "Setup", tags: ["n8n", "setup"], status: "Needs setup" });
  }
  return applyResourceMetadata(resources, loadMetadata()).slice(0, 260);
}

function filterResources(resources: DesktopResource[], query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return resources;
  return resources.filter((resource) => [resource.title, resource.subtitle, resource.preview, resource.tags.join(" "), resource.status || ""].join(" ").toLowerCase().includes(normalized));
}

function toggleConversationPin(conversationId: string) {
  const metadata = loadMetadata();
  const isPinned = metadata.pinnedConversationIds.includes(conversationId);
  saveMetadata({
    pinnedConversationIds: isPinned
      ? metadata.pinnedConversationIds.filter((id) => id !== conversationId)
      : [conversationId, ...metadata.pinnedConversationIds.filter((id) => id !== conversationId)],
  });
  return { conversations: listConversations(""), detail: loadConversation(conversationId) };
}

function renameConversation(conversationId: string, title: string) {
  const current = loadConversation(conversationId);
  saveMetadata({
    conversationAliases: {
      [conversationId]: title.trim() || current.canonicalTitle || current.title,
    },
  });
  return { conversations: listConversations(""), detail: loadConversation(conversationId) };
}

async function toggleResourceFavorite(resourceId: string) {
  const metadata = loadMetadata();
  const isFavorite = metadata.favoriteResourceIds.includes(resourceId);
  saveMetadata({
    favoriteResourceIds: isFavorite
      ? metadata.favoriteResourceIds.filter((id) => id !== resourceId)
      : [resourceId, ...metadata.favoriteResourceIds.filter((id) => id !== resourceId)],
  });
  const settings = loadSettings();
  return { resources: await collectResources(settings) };
}

function readResource(resourceId: string): ResourceContent {
  const cached = resourceContentCache.get(resourceId);
  if (cached) return cached;
  const [kind, ...rest] = resourceId.split(":");
  const resourcePath = rest.join(":");
  if (resourceId === "apify:placeholder") return { title: "Apify setup", content: "Add your Apify token or an exported runs folder in Settings, then the desktop app can turn those files into browsable cards and attachable context.", path: "", kind };
  if (resourceId === "n8n:placeholder") return { title: "n8n setup", content: "Add your n8n base URL + API key or point the app at a folder of exported workflow JSON files.", path: "", kind };
  if (!resourcePath || !pathExists(resourcePath)) return { title: "Missing resource", content: "This resource is no longer available at its original location.", path: resourcePath, kind };
  const content = fs.readFileSync(resourcePath, "utf-8");
  return { title: path.basename(resourcePath), content, path: resourcePath, kind };
}

async function checkServiceStatus(settings: DesktopSettings): Promise<ServiceStatus> {
  const launchCommand = `cd ${repoRoot} && source venv/bin/activate && API_SERVER_ENABLED=true python -m hermes_cli.main gateway run`;
  try {
    const headers: Record<string, string> = {};
    if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;
    const healthUrl = settings.apiBaseUrl.replace(/\/v1\/?$/, "") + "/health";
    const response = await fetch(healthUrl, { headers });
    if (!response.ok) return { reachable: false, baseUrl: settings.apiBaseUrl, launchCommand, error: `Health check returned ${response.status}` };
    return { reachable: true, baseUrl: settings.apiBaseUrl, launchCommand };
  } catch (error) {
    return { reachable: false, baseUrl: settings.apiBaseUrl, launchCommand, error: error instanceof Error ? error.message : "Unable to reach Hermes API" };
  }
}

async function sendChat(settings: DesktopSettings, request: ChatRequest): Promise<ChatResponse> {
  const service = await checkServiceStatus(settings);
  if (!service.reachable) return { ok: false, outputText: `Hermes API is offline, nya~ Start it first with: ${service.launchCommand}`, error: service.error };
  const attachmentBlock = (request.attachments || []).filter((item) => item.content.trim()).map((item) => `\n\n[Attached context: ${item.title}]\n${truncate(item.content, 4000)}`).join("");
  const body: Record<string, unknown> = { model: "hermes-agent", input: `${request.input}${attachmentBlock}` };
  if (request.previousResponseId) body.previous_response_id = request.previousResponseId;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;
  try {
    const response = await fetch(`${settings.apiBaseUrl.replace(/\/$/, "")}/responses`, { method: "POST", headers, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) return { ok: false, outputText: typeof data?.error?.message === "string" ? data.error.message : "Hermes API request failed.", error: typeof data?.error?.message === "string" ? data.error.message : `HTTP ${response.status}` };
    const outputText = Array.isArray(data?.output)
      ? data.output.filter((item: any) => item?.type === "message").flatMap((item: any) => item.content || []).filter((content: any) => content?.type === "output_text").map((content: any) => content.text || "").join("\n\n")
      : "";
    return { ok: true, outputText: outputText || "Hermes returned a response, but no output text was present.", responseId: typeof data?.id === "string" ? data.id : undefined };
  } catch (error) {
    return { ok: false, outputText: error instanceof Error ? error.message : "Hermes API request failed.", error: error instanceof Error ? error.message : "Hermes API request failed." };
  }
}

function maybeStartHermes(settings: DesktopSettings) {
  if (hermesChild && !hermesChild.killed) return { started: true, message: "Hermes API launch already requested." };
  const activatePath = path.join(repoRoot, "venv", "bin", "activate");
  const entryModule = path.join(repoRoot, "hermes_cli", "main.py");
  if (!pathExists(activatePath) || !pathExists(entryModule)) return { started: false, message: "Local repo runtime not found. Start Hermes API manually from the repo root." };
  hermesChild = spawn("bash", ["-lc", `cd ${JSON.stringify(repoRoot)} && source venv/bin/activate && API_SERVER_ENABLED=true API_SERVER_KEY=${JSON.stringify(settings.apiKey)} python -m hermes_cli.main gateway run`], { cwd: repoRoot, env: { ...process.env }, detached: false, stdio: "ignore" });
  hermesChild.unref();
  hermesChild.on("exit", () => { hermesChild = null; });
  return { started: true, message: "Launch requested. Hermes API may take a few seconds to become reachable." };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: "#09090d",
    title: "Hermes Desktop",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false,
    },
  });
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    void mainWindow.loadFile(path.join(appRoot, "dist", "index.html"));
  }
}

app.whenReady().then(() => {
  createWindow();
  ipcMain.handle("desktop:get-bootstrap", async (): Promise<BootstrapData> => {
    const settings = loadSettings();
    return { settings, conversations: getRecentConversations(), resources: await collectResources(settings), serviceStatus: await checkServiceStatus(settings) };
  });
  ipcMain.handle("desktop:save-settings", async (_event, partial: Partial<DesktopSettings>) => {
    const settings = saveSettings(partial);
    return { settings, resources: await collectResources(settings), serviceStatus: await checkServiceStatus(settings) };
  });
  ipcMain.handle("desktop:list-resources", async (_event, query: string) => {
    const settings = loadSettings();
    return filterResources(await collectResources(settings), query || "");
  });
  ipcMain.handle("desktop:read-resource", async (_event, resourceId: string) => readResource(resourceId));
  ipcMain.handle("desktop:list-conversations", async (_event, query: string) => listConversations(query || ""));
  ipcMain.handle("desktop:load-conversation", async (_event, conversationId: string) => loadConversation(conversationId));
  ipcMain.handle("desktop:toggle-conversation-pin", async (_event, conversationId: string) => toggleConversationPin(conversationId));
  ipcMain.handle("desktop:rename-conversation", async (_event, conversationId: string, title: string) => renameConversation(conversationId, title));
  ipcMain.handle("desktop:toggle-resource-favorite", async (_event, resourceId: string) => toggleResourceFavorite(resourceId));
  ipcMain.handle("desktop:send-chat", async (_event, request: ChatRequest) => {
    const settings = loadSettings();
    return sendChat(settings, request);
  });
  ipcMain.handle("desktop:start-hermes", async () => {
    const settings = loadSettings();
    const result = maybeStartHermes(settings);
    return { ...result, serviceStatus: await checkServiceStatus(settings) };
  });
  ipcMain.handle("desktop:open-path", async (_event, target: string) => {
    if (!target) return false;
    if (/^https?:\/\//.test(target)) {
      await shell.openExternal(target);
      return true;
    }
    const outcome = await shell.openPath(target);
    return outcome.length === 0;
  });
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
