# Hermes Desktop — Windows PowerShell Commands

Use this exact sequence on a real Windows machine for the most reliable first installer build.

Recommended working folder:
`C:\dev\hermes-agent`

Open PowerShell and run these commands exactly.

---

## A. Fresh clone

```powershell
cd C:\
mkdir dev -ErrorAction SilentlyContinue
cd C:\dev
git clone https://github.com/NousResearch/hermes-agent.git
cd C:\dev\hermes-agent\apps\desktop
```

---

## B. Verify toolchain

```powershell
node -v
npm -v
git --version
```

You want all 3 commands to succeed before continuing.

---

## C. Clean install

```powershell
npm install
```

---

## D. Verify app before packaging

```powershell
npm run typecheck
npm run build
```

If either command fails, stop and fix that first.

---

## E. Create Windows installer

```powershell
npm run dist:win
```

Expected output folder:

```text
C:\dev\hermes-agent\apps\desktop\release
```

Expected artifacts:
- `Hermes-Desktop-0.1.0-Setup.exe`
- `win-unpacked\`

---

## F. If you want an unpacked debug build first

```powershell
npm run pack
```

This is useful when:
- you want to verify packaging before NSIS installer generation
- installer creation fails but the app itself packages correctly

---

## G. Clean rebuild if needed

If you need to retry from a clean release output:

```powershell
if (Test-Path .\release) { Remove-Item .\release -Recurse -Force }
npm run dist:win
```

---

## H. Hard reset only if the desktop app install looks corrupted

Use only if `npm install` or builds behave strangely:

```powershell
if (Test-Path .\node_modules) { Remove-Item .\node_modules -Recurse -Force }
if (Test-Path .\package-lock.json) { Remove-Item .\package-lock.json -Force }
npm install
npm run typecheck
npm run build
npm run dist:win
```

---

## I. Quick one-block build sequence

If you already have the repo ready and just want the shortest stable sequence:

```powershell
cd C:\dev\hermes-agent\apps\desktop
npm install
npm run typecheck
npm run build
npm run dist:win
```

---

## J. Do NOT use this for the first stable installer build

Avoid:
- WSL
- Wine-based cross-builds
- OneDrive build folder
- network drive build folder
- very deep nested folders

Native Windows PowerShell is the recommended stable path.
