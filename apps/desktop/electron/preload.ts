import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("hermesDesktop", {
  getBootstrap: () => ipcRenderer.invoke("desktop:get-bootstrap"),
  saveSettings: (partial: Record<string, string>) => ipcRenderer.invoke("desktop:save-settings", partial),
  listResources: (query: string) => ipcRenderer.invoke("desktop:list-resources", query),
  readResource: (resourceId: string) => ipcRenderer.invoke("desktop:read-resource", resourceId),
  listConversations: (query: string) => ipcRenderer.invoke("desktop:list-conversations", query),
  loadConversation: (conversationId: string) => ipcRenderer.invoke("desktop:load-conversation", conversationId),
  toggleConversationPin: (conversationId: string) => ipcRenderer.invoke("desktop:toggle-conversation-pin", conversationId),
  renameConversation: (conversationId: string, title: string) => ipcRenderer.invoke("desktop:rename-conversation", conversationId, title),
  toggleResourceFavorite: (resourceId: string) => ipcRenderer.invoke("desktop:toggle-resource-favorite", resourceId),
  sendChat: (payload: unknown) => ipcRenderer.invoke("desktop:send-chat", payload),
  startHermes: () => ipcRenderer.invoke("desktop:start-hermes"),
  openPath: (target: string) => ipcRenderer.invoke("desktop:open-path", target),
});
