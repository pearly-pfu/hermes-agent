# Hermes Desktop App Implementation Plan

> For Hermes: use subagent-driven-development to implement this plan task-by-task.

Date: 2026-04-13

## Goal

Build a Claude-style Hermes desktop app so the user can chat, manage sessions, and browse important working assets like n8n workflows, Apify items, and Obsidian notes from one clean interface.

## Why this is a good fit for the current codebase

Hermes already has two strong building blocks we should reuse instead of rebuilding:

1. Existing OpenAI-compatible API server
   - Documented in `website/docs/user-guide/features/api-server.md`
   - Supports `/v1/chat/completions`, `/v1/responses`, `/v1/models`, streaming, and conversation state
2. Existing local session persistence
   - `hermes_state.py` already provides SQLite-backed session storage with FTS5 search

That means the desktop app should be a thin UI shell over Hermes, not a second agent implementation.

## Product vision

The desktop app should feel like Claude Desktop, but with Hermes-native superpowers:

- left sidebar for conversations, pinned workspaces, and connected resources
- central chat pane with streaming, tool progress, approvals, file/media previews
- right drawer for context and artifacts
- resource explorer for:
  - n8n workflows
  - Apify actors/tasks/runs or local workflow docs
  - Obsidian vault pages
  - skills, plans, and local project files
- easy switching between "chat", "workflow browser", and "knowledge browser"
- future-ready architecture for more advanced orchestration screens

## Recommended architecture

Use Electron + React + TypeScript for the desktop shell.

Why Electron over Tauri for v1:
- Hermes already has Node tooling in the repo root and website
- Electron is faster to ship for a desktop chat/workbench app
- easier subprocess management for launching Hermes gateway/API server locally
- easier access to local filesystem, IPC, notifications, tray, deep links, and auto-update ecosystem

### High-level architecture

1. Electron main process
   - launches and supervises a local Hermes background process
   - manages window lifecycle, app settings, auto-start, notifications
   - exposes a safe IPC bridge to the renderer

2. Hermes local service
   - preferably reuse the existing API server through `hermes gateway`
   - desktop app talks to `http://127.0.0.1:8642/v1`
   - use bearer auth with a locally generated key

3. React renderer
   - chat UI
   - conversation sidebar
   - resource explorer
   - settings pages
   - approval modals for tool actions

4. Desktop-only metadata layer
   - lightweight local index/cache for resource browsing
   - stores UI metadata, pinned items, last-opened resources, local workspace config
   - should not replace Hermes session DB; only augment it

## Core UX surfaces

### 1. Chat workspace

Claude-like main experience:
- conversation list in left rail
- current chat in center
- composer with attachments and slash-style helpers
- streaming assistant output
- visible tool chips like:
  - terminal
  - file read/write
  - browser
  - web search
  - memory
  - skills
- approval prompts for dangerous commands
- inline media rendering for images/audio/files

### 2. Resource explorer

A first-class browser for the systems the user mentioned.

Top-level sections:
- Conversations
- n8n
- Apify
- Obsidian
- Skills
- Plans
- Local Files

Each resource card should support:
- search
- filters
- preview panel
- open in chat as context
- open externally
- pin/favorite

### 3. Workspace context drawer

Right-hand drawer showing:
- current session metadata
- recent tool calls
- referenced files
- attached notes/workflows
- saved outputs/artifacts

## Resource integrations

### A. n8n explorer

V1 goal:
- list workflows from one or more configured n8n instances
- show name, tags, active status, last updated time
- preview workflow JSON or summary
- open workflow in browser
- inject workflow summary into chat context

Implementation options:
1. Preferred: use n8n REST API if credentials are configured
2. Fallback: browse exported workflow JSON files from a configured folder

Desktop config model:
- base URL
- API key or credential reference
- optional multiple environments: local, staging, production

### B. Apify explorer

V1 goal:
- list configured actors, tasks, and recent runs
- preview run status, input, dataset links, and logs summary
- open actor/task/run in browser
- inject run summary into chat context

Implementation options:
1. Preferred: Apify API using token
2. Fallback: local docs/config folder with exported JSON and notes

### C. Obsidian explorer

V1 goal:
- browse vault folders and notes
- full-text search note titles and content
- preview markdown rendered and raw
- insert selected note or excerpt into chat context
- create/open note from within the app later

Implementation option:
- local filesystem index over configured vault path
- reuse existing user setup conventions like `OBSIDIAN_VAULT_PATH`

## Security model

The desktop app is effectively a local admin shell for Hermes, so safety matters.

Rules:
- Hermes service binds to localhost only by default
- generate/store a local bearer token securely
- renderer never gets arbitrary shell access directly
- all dangerous actions flow through Hermes approval paths
- filesystem/resource access should be scoped through explicit configured roots where possible
- secrets live in existing Hermes config/env locations, not duplicated across multiple systems unless necessary

## Proposed repo layout

Create a new app workspace under `apps/desktop/`.

Suggested structure:

```text
apps/desktop/
  package.json
  electron/
    main.ts
    preload.ts
    hermes_service.ts
    settings_store.ts
    ipc/
      chat.ts
      resources.ts
      settings.ts
  src/
    main.tsx
    App.tsx
    pages/
      ChatPage.tsx
      ResourcesPage.tsx
      SettingsPage.tsx
    components/
      layout/
      chat/
      resources/
      common/
    features/
      conversations/
      chat/
      resources/
      n8n/
      apify/
      obsidian/
      settings/
    lib/
      api.ts
      ipc.ts
      types.ts
      queryClient.ts
  public/
  tsconfig.json
  vite.config.ts
```

## Backend integration strategy

### Phase 1: reuse existing Hermes API server

Desktop shell starts Hermes with API server enabled.

Flow:
1. Electron starts
2. Main process checks whether Hermes API service is already running
3. If not, launch a background Hermes process
4. Renderer connects to `http://127.0.0.1:8642/v1`
5. Use `/v1/responses` for conversation continuity

Advantages:
- minimal backend changes
- faster shipping
- reuses the exact agent runtime already tested in production paths

### Phase 2: add desktop-specific local endpoints if needed

Only if the UI needs richer resource browsing than existing APIs support.

Potential additions:
- `/desktop/resources/n8n`
- `/desktop/resources/apify`
- `/desktop/resources/obsidian`
- `/desktop/sessions`
- `/desktop/session/{id}`

These should be thin wrappers around existing storage and connector logic.

## Data model for resource explorer

Define a normalized desktop resource type.

```ts
type DesktopResourceKind =
  | "conversation"
  | "n8n_workflow"
  | "apify_actor"
  | "apify_task"
  | "apify_run"
  | "obsidian_note"
  | "skill"
  | "plan"
  | "file";

interface DesktopResource {
  id: string;
  kind: DesktopResourceKind;
  title: string;
  subtitle?: string;
  location?: string;
  tags?: string[];
  updatedAt?: string;
  sourceLabel?: string;
  previewText?: string;
  openUrl?: string;
  metadata?: Record<string, unknown>;
}
```

Each integration maps into this common shape so the UI can render a single explorer experience.

## Recommended implementation phases

### Phase 0: clickable prototype
- build static UI shell
- fake conversation list
- fake resource explorer
- validate layout and ergonomics first

### Phase 1: real chat app
- Electron app boots
- Hermes local service starts reliably
- renderer can send messages and stream responses
- session sidebar works

### Phase 2: conversation management
- list/search sessions from Hermes SQLite session DB
- open historical sessions
- pin/favorite/rename from desktop metadata layer

### Phase 3: Obsidian integration
- configure vault path
- index note titles/content
- search and preview notes
- inject note content into chat

### Phase 4: n8n integration
- configure n8n base URL + API key
- list/search workflows
- preview workflow JSON/summary
- open in browser and inject to chat

### Phase 5: Apify integration
- configure token
- list/search actors/tasks/runs
- preview recent run data
- inject summaries to chat

### Phase 6: desktop polish
- native notifications
- tray/menu bar support
- drag and drop files
- deep links
- better settings UX
- packaging for Windows/macOS/Linux

## Exact implementation tasks

### Task 1: Create desktop app scaffold

Objective: add a standalone Electron + React workspace.

Files:
- Create: `apps/desktop/package.json`
- Create: `apps/desktop/tsconfig.json`
- Create: `apps/desktop/vite.config.ts`
- Create: `apps/desktop/electron/main.ts`
- Create: `apps/desktop/electron/preload.ts`
- Create: `apps/desktop/src/main.tsx`
- Create: `apps/desktop/src/App.tsx`

Definition of done:
- `npm install` works in `apps/desktop`
- `npm run dev` opens a native desktop window
- renderer and main process communicate through preload IPC

### Task 2: Add Hermes service supervisor

Objective: make the desktop app start or attach to a local Hermes API service.

Files:
- Create: `apps/desktop/electron/hermes_service.ts`
- Modify: `apps/desktop/electron/main.ts`

Implementation notes:
- spawn Hermes as a child process
- use localhost-only settings
- health-check `/health`
- surface connection status to the renderer

Definition of done:
- app can start Hermes automatically if it is not already running
- renderer sees service health state

### Task 3: Add typed API client for `/v1/responses`

Objective: wire real chat to Hermes.

Files:
- Create: `apps/desktop/src/lib/api.ts`
- Create: `apps/desktop/src/features/chat/useHermesChat.ts`

Definition of done:
- renderer can create a conversation
- send user input
- receive assistant output
- support streaming or incremental progress display

### Task 4: Build Claude-like shell layout

Objective: create the core window layout.

Files:
- Create: `apps/desktop/src/components/layout/AppShell.tsx`
- Create: `apps/desktop/src/components/chat/ConversationSidebar.tsx`
- Create: `apps/desktop/src/components/chat/ChatPane.tsx`
- Create: `apps/desktop/src/components/chat/Composer.tsx`
- Create: `apps/desktop/src/components/common/RightDrawer.tsx`

Definition of done:
- left sidebar, center chat, right drawer all render cleanly
- layout is keyboard-friendly and resizable

### Task 5: Connect conversation history

Objective: expose Hermes session history in the app.

Files:
- Create: `apps/desktop/electron/ipc/sessions.ts`
- Modify: `apps/desktop/electron/preload.ts`
- Modify: `apps/desktop/src/features/conversations/*`
- Optional backend changes: add safe desktop-facing session listing helpers if current APIs are insufficient

Implementation notes:
- prefer reading via Hermes-native session access rather than direct SQLite from renderer
- keep data flow through main process or Hermes HTTP layer

Definition of done:
- list past conversations
- search conversations
- reopen a session in the main pane

### Task 6: Add desktop settings store

Objective: persist desktop configuration separately from core Hermes config where appropriate.

Files:
- Create: `apps/desktop/electron/settings_store.ts`
- Create: `apps/desktop/src/pages/SettingsPage.tsx`

Settings to support:
- Hermes API port/key if manually overridden
- Obsidian vault path
- n8n instances
- Apify token
- default view options

Definition of done:
- settings survive restart
- secrets are not leaked into renderer logs

### Task 7: Implement Obsidian resource provider

Objective: browse and search notes.

Files:
- Create: `apps/desktop/electron/ipc/resources_obsidian.ts`
- Create: `apps/desktop/src/features/obsidian/*`

Implementation notes:
- recursively index `*.md`
- cache metadata and snippets
- support open, preview, and "insert into chat"

Definition of done:
- user can find a note quickly and attach it to a conversation

### Task 8: Implement n8n resource provider

Objective: browse workflows.

Files:
- Create: `apps/desktop/electron/ipc/resources_n8n.ts`
- Create: `apps/desktop/src/features/n8n/*`

Implementation notes:
- fetch workflows from n8n API when configured
- support local JSON fallback directory
- map to normalized `DesktopResource`

Definition of done:
- workflows are searchable and previewable from the desktop UI

### Task 9: Implement Apify resource provider

Objective: browse actors, tasks, and runs.

Files:
- Create: `apps/desktop/electron/ipc/resources_apify.ts`
- Create: `apps/desktop/src/features/apify/*`

Definition of done:
- user can inspect recent Apify activity and attach summaries to chat

### Task 10: Unified resource explorer UI

Objective: render all resource kinds in one explorer.

Files:
- Create: `apps/desktop/src/pages/ResourcesPage.tsx`
- Create: `apps/desktop/src/components/resources/ResourceList.tsx`
- Create: `apps/desktop/src/components/resources/ResourcePreview.tsx`
- Create: `apps/desktop/src/components/resources/ResourceFilters.tsx`

Definition of done:
- one search UX across conversations, notes, workflows, and runs
- previews feel instant for common cases

### Task 11: Attach resources into chat context

Objective: let users pull workflows/notes/runs into the current chat without copy-paste.

Files:
- Modify: `apps/desktop/src/features/chat/*`
- Create: `apps/desktop/src/features/resources/contextAttachments.ts`

Patterns:
- insert as quoted context block in composer
- or send as hidden system/context payload through the app client

Definition of done:
- selected resource can be added to a conversation in one click

### Task 12: Packaging and installer flow

Objective: make it easy for non-technical users to run.

Files:
- Create: `apps/desktop/electron-builder.json` or equivalent
- Create: `docs/desktop-app.md`

Targets:
- Windows first
- macOS second
- Linux third

Definition of done:
- app can be installed by the user without manually opening a terminal

## Testing strategy

### Unit tests
- resource mappers
- settings store
- Hermes service health-check logic
- attachment/context formatting

### Integration tests
- desktop main process launches Hermes service in test mode
- renderer sends a chat request and receives a response
- session listing/search returns expected data
- n8n, Apify, and Obsidian providers handle missing config gracefully

### Manual acceptance checks
- launch app from a cold boot
- open past conversation
- search Obsidian note
- preview n8n workflow
- attach Apify run summary
- continue a multi-turn chat
- restart app and verify state persistence

## Important design constraints

1. Do not duplicate the agent runtime in JavaScript
   - reuse Hermes Python runtime through the local API server
2. Do not let the renderer talk directly to raw local secrets if avoidable
3. Do not couple resource explorer storage to one provider-specific schema
4. Do not bypass Hermes approval flows for dangerous actions
5. Keep desktop metadata additive, not a replacement for Hermes sessions/memory

## MVP recommendation

If we want the fastest useful version for Pearly, ship this MVP first:

- Electron shell
- Hermes chat with session sidebar
- Obsidian browser
- n8n workflow browser
- basic Apify run browser
- attach resource to chat
- Windows installer

This is already a major usability upgrade and creates the right foundation for more complex future work.

## Suggested first deliverable after this plan

Build a clickable prototype with:
- Claude-style layout
- fake resource explorer data
- live Hermes chat via `/v1/responses`

That lets us validate the UX before spending time on every integration.
