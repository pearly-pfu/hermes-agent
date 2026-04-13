# Hermes Desktop — Windows Release Guide

This is the most reliable and stable way to produce the first Windows installer for Hermes Desktop.

Recommended approach:
- build on a real Windows machine
- do not build the installer from WSL
- do not rely on Wine unless absolutely necessary
- use a clean local repo checkout
- use PowerShell or Windows Terminal

Why this is the most reliable path:
1. electron-builder's Windows NSIS flow works best natively on Windows
2. WSL/Linux cross-builds often fail because Wine/rcedit/signing tooling is required
3. native Windows builds reduce packaging edge cases and installer corruption risk
4. if you later add signing certificates, Windows-native builds are also the cleanest path

---

## 1. Preconditions on the Windows machine

Install these first:
- Git for Windows
- Node.js LTS
- npm (comes with Node)

Recommended versions:
- Node.js 22 LTS preferred
- npm 10+ is fine

Verify:

```powershell
node -v
npm -v
git --version
```

Expected:
- all three commands work

---

## 2. Use a normal Windows folder, not a network drive

Best practice:
- clone/build under a short local path, for example:

```text
C:\dev\hermes-agent
```

Avoid for the first installer build:
- OneDrive-synced folders
- network shares
- external drives
- very long nested paths

Reason:
- installer tools are more stable with short local paths

---

## 3. Clone or copy the repo fresh

Preferred:

```powershell
git clone https://github.com/NousResearch/hermes-agent.git C:\dev\hermes-agent
cd C:\dev\hermes-agent\apps\desktop
```

If using your existing repo copy instead:
- make sure it is fully synced
- make sure `apps/desktop` contains the latest files

---

## 4. Install dependencies cleanly

From:

```powershell
C:\dev\hermes-agent\apps\desktop
```

Run:

```powershell
npm install
```

If you previously tried builds and want a clean reset first:

```powershell
rmdir /s /q node_modules
if (Test-Path package-lock.json) { del package-lock.json }
npm install
```

Only do that reset if install looks broken.

---

## 5. Sanity-check the project before packaging

Run:

```powershell
npm run typecheck
npm run build
```

Expected:
- both commands complete successfully

If either fails:
- do not continue to installer build yet
- fix the build first

---

## 6. Build the Windows installer

Run:

```powershell
npm run dist:win
```

This should produce an installer like:

```text
release\Hermes-Desktop-0.1.0-Setup.exe
```

You should also see:

```text
release\win-unpacked\
```

Use cases:
- `Setup.exe` = installer for normal usage
- `win-unpacked` = portable unpacked app for debugging if installer has issues

---

## 7. Verify the installer before using it widely

Checklist:
- installer `.exe` exists in `release\`
- `win-unpacked\Hermes Desktop.exe` exists
- double-click installer and complete install
- app launches successfully
- Settings page opens
- Resource Explorer opens
- Session history loads
- local files can be detected
- if Hermes API is running, chat works

Minimum smoke test:
1. install app
2. launch app
3. open Settings
4. save settings
5. open Session history
6. open Resource Explorer
7. send one test chat

---

## 8. If the Windows installer build fails

Use this order of fallback checks:

### A. Confirm native Windows shell
Make sure you are building in:
- PowerShell
- Command Prompt
- Windows Terminal

Not in:
- WSL
- Git Bash for packaging step if it behaves strangely

### B. Confirm dependencies
Run:

```powershell
node -v
npm -v
npm install
npm run typecheck
npm run build
```

### C. Try unpacked build first
Run:

```powershell
npm run pack
```

If `pack` works but `dist:win` fails, the issue is packaging/NSIS-specific rather than app code.

### D. Clean and retry

```powershell
rmdir /s /q release
npm run dist:win
```

---

## 9. Current project-specific notes

Current packaging config already includes:
- electron-builder
- NSIS target
- Windows artifact naming
- build resources folder
- app icon

Current key commands:

```powershell
npm run dev
npm run typecheck
npm run build
npm run pack
npm run dist:win
```

---

## 10. Most stable first-release recommendation

For the first release, do exactly this:

1. build on a real Windows machine
2. use a clean local path like `C:\dev\hermes-agent`
3. run `npm install`
4. run `npm run typecheck`
5. run `npm run build`
6. run `npm run dist:win`
7. test the installer locally before sharing it
8. keep the matching `win-unpacked` folder as a backup/debug artifact

This is the highest-confidence release path for now.

---

## 11. After the first successful installer

Next hardening steps:
- add proper Windows app icon set / branding polish
- add code signing certificate for smoother SmartScreen behavior
- add versioned release notes
- add auto-update strategy later

Without code signing, Windows may still show SmartScreen warnings. That is normal for an unsigned first installer.
