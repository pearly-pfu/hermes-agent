import { useEffect, useMemo, useState } from "react";
import { desktopApi } from "./desktopApi";
import type {
  BootstrapData,
  DesktopConversation,
  DesktopResource,
  DesktopSessionDetail,
  DesktopSessionMessage,
  DesktopSettings,
  ResourceContent,
  ResourceKind,
} from "./types";

type View = "chat" | "resources" | "automations" | "settings";

type Message = DesktopSessionMessage;

const kindLabel: Record<ResourceKind, string> = {
  obsidian: "Obsidian",
  n8n: "n8n",
  apify: "Apify",
  plan: "Plan",
  skill: "Skill",
};

const starterAssistantMessage: Message = {
  role: "assistant",
  content:
    "Welcome back, nya~ Hermes Desktop can now browse historical sessions much better, stream live responses, and continue older conversations using reconstructed chat history.",
  meta: "Hermes Desktop history",
};

const automationCards = [
  { name: "Morning Ops Sweep", cadence: "Every day • 9:00 AM", summary: "Open with live workflow health, overnight review flags, and what to action first." },
  { name: "Weekly Manager Digest", cadence: "Every Monday • 10:00 AM", summary: "Future board for summaries, approvals, follow-ups, and campaign priorities." },
  { name: "Content Research Loop", cadence: "On demand", summary: "Join Obsidian notes, n8n outputs, and external signals into one working lane." },
];

function summarizeCounts(resources: DesktopResource[]) {
  const counts: Record<ResourceKind, number> = { obsidian: 0, n8n: 0, apify: 0, plan: 0, skill: 0 };
  for (const resource of resources) counts[resource.kind] += 1;
  return counts;
}

function initialMessages(): Message[] {
  return [starterAssistantMessage];
}

function parseSseChunks(chunk: string) {
  return chunk
    .split("\n\n")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) =>
      part
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("\n"),
    )
    .filter(Boolean);
}

function normalizeApiRoot(apiBaseUrl: string) {
  return apiBaseUrl.replace(/\/$/, "").replace(/\/v1$/i, "");
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [activeView, setActiveView] = useState<View>("chat");
  const [settingsDraft, setSettingsDraft] = useState<DesktopSettings | null>(null);
  const [resources, setResources] = useState<DesktopResource[]>([]);
  const [conversations, setConversations] = useState<DesktopConversation[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<string>("");
  const [sessionDetail, setSessionDetail] = useState<DesktopSessionDetail | null>(null);
  const [conversationQuery, setConversationQuery] = useState("");
  const [selectedResourceId, setSelectedResourceId] = useState<string>("");
  const [selectedResourceContent, setSelectedResourceContent] = useState<ResourceContent | null>(null);
  const [attachedResourceIds, setAttachedResourceIds] = useState<string[]>([]);
  const [resourceQuery, setResourceQuery] = useState("");
  const [composer, setComposer] = useState("");
  const [messages, setMessages] = useState<Message[]>(initialMessages());
  const [previousResponseId, setPreviousResponseId] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("Loading desktop workspace…");

  useEffect(() => {
    void hydrate();
  }, []);

  useEffect(() => {
    if (selectedResourceId) void loadResourceContent(selectedResourceId);
  }, [selectedResourceId]);

  useEffect(() => {
    if (selectedConversationId) void loadConversation(selectedConversationId);
  }, [selectedConversationId]);

  async function hydrate() {
    const data = await desktopApi.getBootstrap();
    setBootstrap(data);
    setSettingsDraft(data.settings);
    setResources(data.resources);
    setConversations(data.conversations);
    const firstId = data.conversations[0]?.id || "local-workspace";
    setSelectedConversationId(firstId);
    setSelectedResourceId((current) => current || data.resources[0]?.id || "");
    setStatusMessage(data.serviceStatus.reachable ? "Hermes API connected." : data.serviceStatus.error || "Hermes API offline.");
  }

  async function loadConversation(conversationId: string) {
    if (!conversationId || conversationId.startsWith("workspace-")) return;
    const detail = await desktopApi.loadConversation(conversationId);
    setSessionDetail(detail);
    if (detail.messages.length) {
      setMessages(detail.messages);
      setStatusMessage(`Loaded ${detail.messages.length} display messages from session history.`);
    }
    setPreviousResponseId(undefined);
  }

  async function searchConversations(query: string) {
    setConversationQuery(query);
    const next = await desktopApi.listConversations(query);
    setConversations(next);
    if (next.length && !next.some((item) => item.id === selectedConversationId)) setSelectedConversationId(next[0].id);
  }

  async function loadResourceContent(resourceId: string) {
    const content = await desktopApi.readResource(resourceId);
    setSelectedResourceContent(content);
  }

  const counts = useMemo(() => summarizeCounts(resources), [resources]);
  const selectedResource = useMemo(() => resources.find((resource) => resource.id === selectedResourceId) || resources[0] || null, [resources, selectedResourceId]);
  const attachedResources = useMemo(() => resources.filter((resource) => attachedResourceIds.includes(resource.id)), [resources, attachedResourceIds]);

  async function refreshResources(query: string) {
    const next = await desktopApi.listResources(query);
    setResources(next);
    if (next.length && !next.some((item) => item.id === selectedResourceId)) setSelectedResourceId(next[0].id);
  }

  async function onSearchChange(value: string) {
    setResourceQuery(value);
    await refreshResources(value);
  }

  function toggleAttachment(resource: DesktopResource) {
    setAttachedResourceIds((current) => (current.includes(resource.id) ? current.filter((id) => id !== resource.id) : [...current, resource.id]));
  }

  function beginNewWorkspace() {
    setSelectedConversationId(`workspace-${Date.now()}`);
    setSessionDetail(null);
    setMessages(initialMessages());
    setPreviousResponseId(undefined);
    setComposer("");
    setAttachedResourceIds([]);
    setActiveView("chat");
    setStatusMessage("Started a new desktop workspace.");
  }

  function buildConversationHistoryForRun() {
    return messages
      .filter((message) => message.role === "user" || message.role === "assistant")
      .filter((message, index) => !(index === 0 && message.meta?.includes("Hermes Desktop")))
      .map((message) => ({ role: message.role, content: message.content }));
  }

  function updateStreamingAssistant(content: string, finalMeta = "Streaming…") {
    setMessages((current) => {
      const next = [...current];
      const last = next[next.length - 1];
      if (last && last.role === "assistant" && last.meta === "Streaming…") {
        next[next.length - 1] = { role: "assistant", content, meta: finalMeta };
        return next;
      }
      next.push({ role: "assistant", content, meta: finalMeta });
      return next;
    });
  }

  async function sendChat() {
    const trimmed = composer.trim();
    if (!trimmed) return;
    const settings = settingsDraft || bootstrap?.settings;
    if (!settings) return;

    const attachments = await Promise.all(
      attachedResources.map(async (resource) => {
        const content = await desktopApi.readResource(resource.id);
        return { title: resource.title, content: content.content };
      }),
    );

    const attachmentBlock = attachments
      .filter((item) => item.content.trim())
      .map((item) => `\n\n[Attached context: ${item.title}]\n${item.content.slice(0, 4000)}`)
      .join("");

    const history = buildConversationHistoryForRun();
    const userInput = `${trimmed}${attachmentBlock}`;
    const apiRoot = normalizeApiRoot(settings.apiBaseUrl);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

    setBusy(true);
    setMessages((current) => [...current, { role: "user", content: trimmed }, { role: "assistant", content: "", meta: "Streaming…" }]);
    setComposer("");
    setStatusMessage("Starting live Hermes stream…");

    try {
      const runResponse = await fetch(`${apiRoot}/v1/runs`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          input: userInput,
          conversation_history: history,
          session_id: selectedConversationId || undefined,
        }),
      });

      const runPayload = await runResponse.json();
      if (!runResponse.ok || !runPayload?.run_id) {
        throw new Error(runPayload?.error?.message || `Unable to start stream (HTTP ${runResponse.status})`);
      }

      const eventsResponse = await fetch(`${apiRoot}/v1/runs/${runPayload.run_id}/events`, { headers });
      if (!eventsResponse.ok || !eventsResponse.body) {
        throw new Error(`Unable to subscribe to stream events (HTTP ${eventsResponse.status})`);
      }

      const reader = eventsResponse.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assistantText = "";
      let completed = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";

        for (const part of parts) {
          const chunks = parseSseChunks(part + "\n\n");
          for (const chunk of chunks) {
            const payload = JSON.parse(chunk);
            if (payload.event === "message.delta") {
              assistantText += payload.delta || "";
              updateStreamingAssistant(assistantText, "Streaming…");
            } else if (payload.event === "tool.started") {
              setStatusMessage(`Running tool: ${payload.tool || "tool"}`);
            } else if (payload.event === "tool.completed") {
              setStatusMessage(`Completed tool: ${payload.tool || "tool"}`);
            } else if (payload.event === "run.completed") {
              completed = true;
              assistantText = assistantText || payload.output || "";
              updateStreamingAssistant(assistantText, "Live Hermes stream");
              setStatusMessage("Hermes stream completed.");
            } else if (payload.event === "run.failed") {
              throw new Error(payload.error || "Hermes run failed.");
            }
          }
        }
      }

      if (!completed) {
        updateStreamingAssistant(assistantText || "Hermes stream ended.", "Live Hermes stream");
      }
      setBusy(false);
      return;
    } catch (error) {
      const fallback = await desktopApi.sendChat({ input: trimmed, previousResponseId, attachments });
      setMessages((current) => {
        const next = [...current];
        if (next.length && next[next.length - 1].role === "assistant" && next[next.length - 1].meta === "Streaming…") {
          next[next.length - 1] = { role: fallback.ok ? "assistant" : "tool", content: fallback.outputText, meta: fallback.ok ? "Fallback response" : "Connection / API status" };
        } else {
          next.push({ role: fallback.ok ? "assistant" : "tool", content: fallback.outputText, meta: fallback.ok ? "Fallback response" : "Connection / API status" });
        }
        return next;
      });
      if (fallback.responseId) setPreviousResponseId(fallback.responseId);
      setStatusMessage(error instanceof Error ? error.message : "Hermes stream failed; used fallback mode.");
      setBusy(false);
      return;
    }
  }

  async function saveSettings() {
    if (!settingsDraft) return;
    setBusy(true);
    const result = await desktopApi.saveSettings(settingsDraft);
    setBootstrap((current) => (current ? { ...current, settings: result.settings, serviceStatus: result.serviceStatus } : current));
    setSettingsDraft(result.settings);
    setResources(result.resources);
    setStatusMessage(result.serviceStatus.reachable ? "Settings saved. Hermes API reachable." : result.serviceStatus.error || "Settings saved.");
    setBusy(false);
  }

  async function startHermes() {
    setBusy(true);
    const result = await desktopApi.startHermes();
    setBootstrap((current) => (current ? { ...current, serviceStatus: result.serviceStatus } : current));
    setStatusMessage(result.message);
    setBusy(false);
  }

  const serviceStatus = bootstrap?.serviceStatus;

  return (
    <div className="app-shell">
      <aside className="left-rail">
        <div className="brand-card">
          <div>
            <p className="eyebrow">Hermes Desktop</p>
            <h1>Workspace App</h1>
          </div>
          <span className={serviceStatus?.reachable ? "badge online" : "badge offline"}>{serviceStatus?.reachable ? "Hermes online" : "Hermes offline"}</span>
        </div>

        <button className="new-chat-button" onClick={beginNewWorkspace}>＋ New workspace</button>

        <nav className="nav-group">
          {[["chat", "Chat"], ["resources", "Resource Explorer"], ["automations", "Automation Board"], ["settings", "Settings"]].map(([value, label]) => (
            <button key={value} className={activeView === value ? "nav-item active" : "nav-item"} onClick={() => setActiveView(value as View)}>{label}</button>
          ))}
        </nav>

        <section className="section-block">
          <div className="section-header">
            <h2>Session history</h2>
            <span>{conversations.length}</span>
          </div>
          <div className="history-search-row">
            <input value={conversationQuery} onChange={(event) => void searchConversations(event.target.value)} placeholder="Search conversations…" />
          </div>
          <div className="conversation-list">
            {conversations.map((conversation) => (
              <button key={conversation.id} className={selectedConversationId === conversation.id ? "conversation-card selected" : "conversation-card"} onClick={() => { setSelectedConversationId(conversation.id); setActiveView("chat"); }}>
                <div className="conversation-title-row">
                  <strong>{conversation.title}</strong>
                  {conversation.messageCount ? <span>{conversation.messageCount} msgs</span> : null}
                </div>
                <p>{conversation.preview}</p>
                <span>{conversation.updatedAt}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="section-block compact-stats">
          <div><strong>{counts.n8n}</strong><span>n8n items</span></div>
          <div><strong>{counts.apify}</strong><span>Apify items</span></div>
          <div><strong>{counts.obsidian}</strong><span>Obsidian notes</span></div>
        </section>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div>
            <p className="eyebrow">Desktop implementation</p>
            <h2>{activeView === "chat" ? "Live chat workspace" : activeView === "resources" ? "Resource explorer" : activeView === "automations" ? "Automation board" : "Settings"}</h2>
          </div>
          <div className="topbar-actions">
            <button className="ghost-button" onClick={() => void startHermes()} disabled={busy}>Start Hermes API</button>
            <button className="primary-button" onClick={() => setActiveView("resources")}>Browse resources</button>
          </div>
        </header>

        <div className="status-strip">
          <span>{statusMessage}</span>
          {serviceStatus ? <code>{serviceStatus.baseUrl}</code> : null}
        </div>

        {activeView === "chat" ? (
          <section className="chat-layout">
            <div className="message-column">
              <div className="hero-panel">
                <div>
                  <p className="eyebrow">Current workspace</p>
                  <h3>{sessionDetail?.title || conversations.find((item) => item.id === selectedConversationId)?.title || "New Hermes workspace"}</h3>
                </div>
                <div className="hero-tags">
                  <span>{serviceStatus?.reachable ? "Hermes API connected" : "Hermes API offline"}</span>
                  <span>{attachedResources.length} attached resources</span>
                  <span>{messages.length} visible messages</span>
                </div>
              </div>

              <div className="message-list">
                {messages.map((message, index) => (
                  <article key={`${message.role}-${index}`} className={`message-card ${message.role}`}>
                    <div className="message-meta">
                      <span>{message.role === "assistant" ? "Hermes" : message.role === "user" ? "You" : "System"}</span>
                      {message.meta ? <small>{message.meta}</small> : null}
                    </div>
                    <p>{message.content || (message.meta === "Streaming…" ? "Thinking…" : "")}</p>
                  </article>
                ))}
              </div>

              <div className="composer-card">
                <div className="composer-toolbar">
                  {attachedResources.length ? attachedResources.map((resource) => (
                    <button key={resource.id} className="tool-chip tool-chip-button" onClick={() => toggleAttachment(resource)}>{resource.title} ×</button>
                  )) : <span className="tool-chip">Attach notes, workflows, or plans from the right panel</span>}
                </div>
                <div className="composer-box">
                  <textarea value={composer} onChange={(event) => setComposer(event.target.value)} placeholder="Ask Hermes to continue this conversation, compare workflows, summarize notes, or plan the next actions…" rows={5} />
                  <div className="composer-actions">
                    <button className="ghost-button" onClick={() => setActiveView("resources")}>+ Attach context</button>
                    <button className="primary-button" onClick={() => void sendChat()} disabled={busy}>{busy ? "Streaming…" : "Send"}</button>
                  </div>
                </div>
              </div>
            </div>

            <div className="inspector-column">
              <div className="side-card">
                <div className="section-header">
                  <h3>Conversation detail</h3>
                  <span>{sessionDetail ? `${sessionDetail.messageCount} raw msgs` : "New"}</span>
                </div>
                {sessionDetail ? (
                  <>
                    <strong className="resource-title-large">{sessionDetail.title}</strong>
                    <p className="resource-subtitle">{sessionDetail.updatedAt}</p>
                    <p>{sessionDetail.source || "Session source unavailable."}</p>
                    <div className="preview-actions">
                      <button className="ghost-button" onClick={() => sessionDetail.source && void desktopApi.openPath(sessionDetail.source)} disabled={!sessionDetail.source}>Open session file</button>
                      <button className="primary-button" onClick={beginNewWorkspace}>Start fresh workspace</button>
                    </div>
                  </>
                ) : (
                  <p>No saved conversation loaded. Start a new workspace or pick one from the left history pane.</p>
                )}
              </div>

              <div className="side-card preview-card">
                <div className="section-header">
                  <h3>Selected resource</h3>
                  <span>{selectedResource ? kindLabel[selectedResource.kind] : "resource"}</span>
                </div>
                {selectedResource ? (
                  <>
                    <strong className="resource-title-large">{selectedResource.title}</strong>
                    <p className="resource-subtitle">{selectedResource.subtitle}</p>
                    <p>{selectedResource.preview}</p>
                    <pre className="resource-preview compact">{selectedResourceContent?.content?.slice(0, 1400) || "Pick a resource to preview its content here."}</pre>
                    <div className="preview-actions">
                      <button className="ghost-button" onClick={() => toggleAttachment(selectedResource)}>{attachedResourceIds.includes(selectedResource.id) ? "Detach from chat" : "Attach to chat"}</button>
                      <button className="ghost-button" onClick={() => selectedResourceContent?.path && void desktopApi.openPath(selectedResourceContent.path)} disabled={!selectedResourceContent?.path}>Open source</button>
                    </div>
                  </>
                ) : (
                  <p>No resource selected yet.</p>
                )}
              </div>
            </div>
          </section>
        ) : null}

        {activeView === "resources" ? (
          <section className="resource-layout">
            <div className="resource-browser">
              <div className="search-row">
                <input value={resourceQuery} onChange={(event) => void onSearchChange(event.target.value)} placeholder="Search live workflows, notes, skills, plans, Apify runs…" />
                <button className="ghost-button" onClick={() => void refreshResources(resourceQuery)}>Refresh</button>
              </div>
              <div className="resource-grid">
                {resources.map((resource) => (
                  <button key={resource.id} className={selectedResourceId === resource.id ? "resource-card selected" : "resource-card"} onClick={() => setSelectedResourceId(resource.id)}>
                    <div className="resource-card-top">
                      <span className="kind-pill">{kindLabel[resource.kind]}</span>
                      <span className="resource-updated">{resource.updatedAt}</span>
                    </div>
                    <h3>{resource.title}</h3>
                    <p className="resource-subtitle">{resource.subtitle}</p>
                    <p>{resource.preview}</p>
                    <div className="tag-row">
                      {resource.tags.map((tag) => <span key={tag}>{tag}</span>)}
                      {resource.status ? <span className="status-tag">{resource.status}</span> : null}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <aside className="preview-panel">
              <div className="section-header"><h3>Resource detail</h3><span>{selectedResource ? kindLabel[selectedResource.kind] : "—"}</span></div>
              {selectedResource ? (
                <>
                  <h2>{selectedResource.title}</h2>
                  <p className="resource-subtitle">{selectedResource.subtitle}</p>
                  <p className="preview-copy">{selectedResource.preview}</p>
                  <div className="preview-block">
                    <h4>Content preview</h4>
                    <pre className="resource-preview tall">{selectedResourceContent?.content?.slice(0, 3000) || "No content available."}</pre>
                  </div>
                  <div className="preview-actions">
                    <button className="ghost-button" onClick={() => selectedResource.path && void desktopApi.openPath(selectedResource.path || "")}>Open externally</button>
                    <button className="primary-button" onClick={() => { toggleAttachment(selectedResource); setActiveView("chat"); }}>Attach to chat</button>
                  </div>
                </>
              ) : <p>No resource selected.</p>}
            </aside>
          </section>
        ) : null}

        {activeView === "automations" ? (
          <section className="automation-layout">
            <div className="automation-hero">
              <p className="eyebrow">Future complex workspace</p>
              <h3>Automation control board</h3>
              <p>This screen is ready for the next phase: live queues, approvals, campaign operating views, and specialist agent orchestration.</p>
            </div>
            <div className="automation-grid">
              {automationCards.map((automation) => (
                <article key={automation.name} className="automation-card">
                  <div className="section-header"><h3>{automation.name}</h3><span>{automation.cadence}</span></div>
                  <p>{automation.summary}</p>
                  <div className="automation-actions">
                    <button className="ghost-button" onClick={() => setActiveView("resources")}>Inspect inputs</button>
                    <button className="primary-button" onClick={() => setActiveView("chat")}>Work in chat</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {activeView === "settings" && settingsDraft ? (
          <section className="settings-layout">
            <div className="settings-card wide">
              <div className="section-header"><h3>Hermes API</h3><span>{serviceStatus?.reachable ? "Connected" : "Offline"}</span></div>
              <label>API base URL<input value={settingsDraft.apiBaseUrl} onChange={(event) => setSettingsDraft({ ...settingsDraft, apiBaseUrl: event.target.value })} /></label>
              <label>API key (optional for localhost)<input value={settingsDraft.apiKey} onChange={(event) => setSettingsDraft({ ...settingsDraft, apiKey: event.target.value })} type="password" /></label>
              <div className="inline-note">Suggested command: <code>{serviceStatus?.launchCommand}</code></div>
            </div>

            <div className="settings-card wide">
              <div className="section-header"><h3>Local file sources</h3><span>Real local files</span></div>
              <label>Obsidian vault path<input value={settingsDraft.obsidianVaultPath} onChange={(event) => setSettingsDraft({ ...settingsDraft, obsidianVaultPath: event.target.value })} /></label>
              <label>n8n workflow directory (optional fallback)<input value={settingsDraft.n8nWorkflowDir} onChange={(event) => setSettingsDraft({ ...settingsDraft, n8nWorkflowDir: event.target.value })} /></label>
              <label>Apify exported data directory (optional fallback)<input value={settingsDraft.apifyDataDir} onChange={(event) => setSettingsDraft({ ...settingsDraft, apifyDataDir: event.target.value })} /></label>
            </div>

            <div className="settings-card wide">
              <div className="section-header"><h3>n8n live API</h3><span>Public API</span></div>
              <label>n8n base URL<input value={settingsDraft.n8nApiBaseUrl} onChange={(event) => setSettingsDraft({ ...settingsDraft, n8nApiBaseUrl: event.target.value })} placeholder="http://127.0.0.1:5678 or https://your-instance.app.n8n.cloud" /></label>
              <label>n8n API key<input value={settingsDraft.n8nApiKey} onChange={(event) => setSettingsDraft({ ...settingsDraft, n8nApiKey: event.target.value })} type="password" /></label>
              <div className="inline-note">Hermes Desktop normalizes the URL to the n8n Public API path and uses the X-N8N-API-KEY header.</div>
            </div>

            <div className="settings-card wide">
              <div className="section-header"><h3>Apify live API</h3><span>REST API</span></div>
              <label>Apify API base URL<input value={settingsDraft.apifyApiBaseUrl} onChange={(event) => setSettingsDraft({ ...settingsDraft, apifyApiBaseUrl: event.target.value })} placeholder="https://api.apify.com" /></label>
              <label>Apify API token<input value={settingsDraft.apifyApiToken} onChange={(event) => setSettingsDraft({ ...settingsDraft, apifyApiToken: event.target.value })} type="password" /></label>
              <div className="inline-note">With a token, the app can fetch live Actors, Tasks, and Runs using Bearer authentication.</div>
              <div className="preview-actions">
                <button className="ghost-button" onClick={() => void hydrate()} disabled={busy}>Reload detected files</button>
                <button className="primary-button" onClick={() => void saveSettings()} disabled={busy}>Save settings</button>
              </div>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
