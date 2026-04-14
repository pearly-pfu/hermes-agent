export type ResourceKind = "obsidian" | "n8n" | "apify" | "plan" | "skill";
export type ChatMessageRole = "assistant" | "user" | "tool";

export type DesktopSettings = {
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

export type DesktopConversation = {
  id: string;
  title: string;
  canonicalTitle?: string;
  preview: string;
  updatedAt: string;
  source: string;
  messageCount?: number;
  isPinned?: boolean;
};

export type DesktopSessionMessage = {
  role: ChatMessageRole;
  content: string;
  meta?: string;
};

export type DesktopSessionDetail = {
  id: string;
  title: string;
  canonicalTitle?: string;
  updatedAt: string;
  source: string;
  messageCount: number;
  messages: DesktopSessionMessage[];
  isPinned?: boolean;
};

export type DesktopResource = {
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

export type DesktopMetadata = {
  pinnedConversationIds: string[];
  favoriteResourceIds: string[];
  conversationAliases: Record<string, string>;
};

export type ServiceStatus = {
  reachable: boolean;
  baseUrl: string;
  launchCommand: string;
  error?: string;
};

export type BootstrapData = {
  settings: DesktopSettings;
  conversations: DesktopConversation[];
  resources: DesktopResource[];
  serviceStatus: ServiceStatus;
};

export type ResourceContent = {
  title: string;
  content: string;
  path: string;
  kind: string;
};

export type ChatResponse = {
  ok: boolean;
  outputText: string;
  responseId?: string;
  error?: string;
};
