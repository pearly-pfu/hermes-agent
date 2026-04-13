import type { BootstrapData, ChatResponse, DesktopConversation, DesktopResource, DesktopSessionDetail, DesktopSettings, ResourceContent } from "./types";

declare global {
  interface Window {
    hermesDesktop?: {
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
  }
}

export {};
