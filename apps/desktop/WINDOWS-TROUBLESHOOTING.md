# Hermes Desktop — Windows Build Troubleshooting

Use this checklist if the Windows build or installer fails.

---

## 1. `node`, `npm`, or `git` command not found

Fix:
- install Node.js LTS
- install Git for Windows
- close and reopen PowerShell

Verify:

```powershell
node -v
npm -v
git --version
```

---

## 2. `npm install` fails

Try:

```powershell
cd C:\dev\hermes-agent\apps\desktop
if (Test-Path .\node_modules) { Remove-Item .\node_modules -Recurse -Force }
if (Test-Path .\package-lock.json) { Remove-Item .\package-lock.json -Force }
npm install
```

Also check:
- stable internet connection
- antivirus not aggressively blocking npm/electron downloads
- enough disk space

---

## 3. `npm run typecheck` fails

Meaning:
- TypeScript code issue

Do this:
- copy the exact error output
- stop before building installer
- fix type errors first

Rule:
- do not continue to `dist:win` until `typecheck` passes

---

## 4. `npm run build` fails

Meaning:
- renderer or Electron build problem

Do this:
- copy the full error output
- make sure you are in `apps\desktop`
- rerun:

```powershell
npm run typecheck
npm run build
```

---

## 5. `npm run pack` works but `npm run dist:win` fails

Meaning:
- app packaging works
- installer generation is the failing step

This is usually:
- NSIS-specific issue
- Windows permissions issue
- antivirus interference
- locked files in `release\`

Try:

```powershell
if (Test-Path .\release) { Remove-Item .\release -Recurse -Force }
npm run dist:win
```

---

## 6. Installer build fails with permission errors

Try:
- close any running Hermes Desktop instances
- close File Explorer windows open inside `release\`
- run PowerShell as Administrator once
- retry the build

---

## 7. Installer build fails due to long paths or strange filesystem issues

Fix:
- move the project to a short local path

Use:
- `C:\dev\hermes-agent`

Avoid:
- OneDrive
- Desktop
- Documents with long nested folders
- network drives

---

## 8. Windows SmartScreen warns when opening the built installer

This is expected for an unsigned app.

Important:
- this does NOT automatically mean the installer is broken
- unsigned first-release installers commonly trigger SmartScreen

Later fix:
- add proper code signing certificate

---

## 9. Icon or installer branding looks wrong

Check:
- `apps\desktop\build\icon.png` exists
- build again after any icon/config changes

Run:

```powershell
npm run dist:win
```

---

## 10. Build hangs while downloading Electron

Possible causes:
- slow internet
- firewall/proxy restrictions
- antivirus/network filtering

Try:
- wait a few minutes first
- retry the same command
- temporarily reduce network filtering if possible

---

## 11. `release\win-unpacked` exists but no Setup.exe

Meaning:
- packaging partially succeeded
- installer stage failed

What to do:
1. confirm `win-unpacked\` is present
2. copy the error text from the failed `dist:win`
3. use `win-unpacked` as temporary debug artifact
4. then fix the installer-specific error

---

## 12. Safest retry sequence

If anything gets messy, use this exact reset:

```powershell
cd C:\dev\hermes-agent\apps\desktop
if (Test-Path .\release) { Remove-Item .\release -Recurse -Force }
if (Test-Path .\node_modules) { Remove-Item .\node_modules -Recurse -Force }
if (Test-Path .\package-lock.json) { Remove-Item .\package-lock.json -Force }
npm install
npm run typecheck
npm run build
npm run dist:win
```

---

## 13. Most reliable support info to send if something breaks

If you need help, capture these exactly:
- command you ran
- full error output
- contents of `release\`
- output of:

```powershell
node -v
npm -v
```

That will make debugging much faster and safer.
