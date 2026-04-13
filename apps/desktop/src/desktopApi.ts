import type {
  BootstrapData,
  ChatResponse,
  DesktopConversation,
  DesktopResource,
  DesktopSessionDetail,
  DesktopSettings,
  ResourceContent,
} from "./types";

type HermesDesktopApi = {
  getBootstrap: () => Promise<BootstrapData>;
  saveSettings: (partial: Partial<DesktopSettings>) => Promise<{ settings: DesktopSettings; resources: DesktopResource[]; serviceStatus: BootstrapData["serviceStatus"] }>;
  listResources: (query: string) => Promise<DesktopResource[]>;
  readResource: (resourceId: string) => Promise<ResourceContent>;
  listConversations: (query: string) => Promise<DesktopConversation[]>;
  loadConversation: (conversationId: string) => Promise<DesktopSessionDetail>;
  sendChat: (payload: { input: string; previousResponseId?: string; attachments?: Array<{ title: string; content: string }> }) => Promise<ChatResponse>;
  startHermes: () => Promise<{ started: boolean; message: string; serviceStatus: BootstrapData["serviceStatus"] }>;
  openPath: (target: string) => Promise<boolean>;
};

const fallbackSettings: DesktopSettings = {
  apiBaseUrl: "http://127.0.0.1:8642/v1",
  apiKey: "",
  obsidianVaultPath: "/mnt/c/Users/pearl/Documents/Pearly Space",
  n8nWorkflowDir: "/mnt/c/Users/pearl/OneDrive/Documents/Black Pearl Marketing 2026/n8n-skeletons",
  n8nApiBaseUrl: "http://127.0.0.1:5678/api/v1",
  n8nApiKey: "",
  apifyDataDir: "",
  apifyApiBaseUrl: "https://api.apify.com",
  apifyApiToken: "",
};

const fallbackConversations: DesktopConversation[] = [
  { id: "demo-1", title: "Black Pearl automation command center", preview: "Review n8n alerts, Obsidian notes, and recent review-monitor runs in one workspace.", updatedAt: "2m ago", source: "fallback", messageCount: 4 },
  { id: "demo-2", title: "Mother's Day campaign planning", preview: "Compare caption bank ideas, workflow automations, and outlet-specific actions.", updatedAt: "28m ago", source: "fallback", messageCount: 3 },
];

const fallbackSessionDetails: Record<string, DesktopSessionDetail> = {
  "demo-1": {
    id: "demo-1",
    title: "Black Pearl automation command center",
    updatedAt: "2m ago",
    source: "fallback",
    messageCount: 4,
    messages: [
      { role: "user", content: "Show me the workflows and notes I need for this week’s ops review." },
      { role: "assistant", content: "I found lead capture, reservation follow-up, and review monitoring resources for you, nya~" },
      { role: "tool", content: "resource explorer search results loaded", meta: "Fallback preview" },
      { role: "assistant", content: "Use Resource Explorer to attach any of these directly into a live Hermes chat." },
    ],
  },
  "demo-2": {
    id: "demo-2",
    title: "Mother's Day campaign planning",
    updatedAt: "28m ago",
    source: "fallback",
    messageCount: 3,
    messages: [
      { role: "user", content: "Compare Obsidian campaign ideas with active automations." },
      { role: "assistant", content: "The desktop app can now browse both local notes and live automation resources once connected." },
      { role: "assistant", content: "Next step: connect n8n and Apify in Settings, nya~" },
    ],
  },
};

const fallbackResources: DesktopResource[] = [
  { id: "n8n:demo", kind: "n8n", title: "Lead Capture → Sheets → Telegram", subtitle: "Workflow JSON • demo", preview: "Production-facing lead capture workflow with contact normalization and Telegram alerts.", updatedAt: "Today", tags: ["n8n", "workflow", "crm"], status: "Demo" },
  { id: "obsidian:demo", kind: "obsidian", title: "Black Pearl / Campaign Ideas", subtitle: "Obsidian note • Pearly Space", preview: "Draft concept bank for content, CRM hooks, and seasonal campaign pushes.", updatedAt: "Today", tags: ["obsidian", "note"] },
  { id: "plan:demo", kind: "plan", title: "hermes desktop app", subtitle: "Implementation plan • docs/plans", preview: "Claude-style desktop shell with live Hermes chat and resource explorer integrations.", updatedAt: "Today", tags: ["plan", "desktop"] },
  { id: "apify:placeholder", kind: "apify", title: "Connect Apify data", subtitle: "Add token or exported run folder in Settings", preview: "The real desktop app can browse actors, tasks, and run outputs once connected.", updatedAt: "Setup", tags: ["apify", "setup"], status: "Needs setup" },
];

const fallbackApi: HermesDesktopApi = {
  async getBootstrap() {
    return {
      settings: fallbackSettings,
      conversations: fallbackConversations,
      resources: fallbackResources,
      serviceStatus: { reachable: false, baseUrl: fallbackSettings.apiBaseUrl, launchCommand: "Start Hermes API from the repo root to enable live chat.", error: "Browser preview mode uses fallback data." },
    };
  },
  async saveSettings(partial) {
    Object.assign(fallbackSettings, partial);
    return {
      settings: fallbackSettings,
      resources: fallbackResources,
      serviceStatus: { reachable: false, baseUrl: fallbackSettings.apiBaseUrl, launchCommand: "Start Hermes API from the repo root to enable live chat.", error: "Browser preview mode uses fallback data." },
    };
  },
  async listResources(query) {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return fallbackResources;
    return fallbackResources.filter((resource) => [resource.title, resource.subtitle, resource.preview, resource.tags.join(" ")].join(" ").toLowerCase().includes(normalized));
  },
  async readResource(resourceId) {
    const match = fallbackResources.find((resource) => resource.id === resourceId);
    return { title: match?.title || "Preview", content: match?.preview || "Preview data unavailable.", path: match?.path || "", kind: match?.kind || "resource" };
  },
  async listConversations(query) {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return fallbackConversations;
    return fallbackConversations.filter((item) => [item.title, item.preview].join(" ").toLowerCase().includes(normalized));
  },
  async loadConversation(conversationId) {
    return fallbackSessionDetails[conversationId] || { id: conversationId, title: "Missing conversation", updatedAt: "Unknown", source: "fallback", messageCount: 0, messages: [{ role: "tool", content: "Conversation not available in fallback mode." }] };
  },
  async sendChat(payload) {
    return { ok: false, outputText: `Browser preview mode can’t call Hermes yet, nya~

Your draft message was:
${payload.input}`, error: "fallback-preview" };
  },
  async startHermes() {
    return { started: false, message: "Start the real Electron app to manage Hermes runtime from the desktop shell.", serviceStatus: { reachable: false, baseUrl: fallbackSettings.apiBaseUrl, launchCommand: "Start Hermes API from the repo root to enable live chat.", error: "Browser preview mode uses fallback data." } };
  },
  async openPath(target) {
    window.open(target, "_blank", "noopener,noreferrer");
    return true;
  },
};

export const desktopApi: HermesDesktopApi = (window as typeof window & { hermesDesktop?: HermesDesktopApi }).hermesDesktop || fallbackApi;
