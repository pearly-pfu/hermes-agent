# Hermes Desktop — Setup.exe Test Checklist

Use this after `npm run dist:win` succeeds and you have:
- `release\Hermes-Desktop-0.1.0-Setup.exe`

Goal:
- verify the installer is usable
- verify the installed app launches correctly
- verify the first release is stable enough to share

---

## 1. Artifact checks

Confirm these exist:
- `release\Hermes-Desktop-0.1.0-Setup.exe`
- `release\win-unpacked\`

Pass if:
- both are present

---

## 2. Installer launch

Action:
- double-click `Hermes-Desktop-0.1.0-Setup.exe`

Pass if:
- installer opens normally
- no corruption error appears
- install wizard proceeds

---

## 3. Installation flow

Pass if:
- installer lets you choose/install path
- install completes without crashing
- desktop shortcut is created
- Start Menu entry is created

---

## 4. First app launch

Action:
- open Hermes Desktop from shortcut or Start Menu

Pass if:
- app window opens
- no crash on startup
- UI renders fully
- no blank white/black screen

---

## 5. Main navigation check

Open each area:
- Chat
- Resource Explorer
- Automation Board
- Settings

Pass if:
- all screens open
- no navigation errors
- no broken layout

---

## 6. Session history check

Pass if:
- session history list appears
- search box works
- clicking a saved session loads readable messages
- conversation detail panel updates

---

## 7. Resource Explorer check

Pass if:
- Resource Explorer opens
- resources appear
- selecting a resource shows preview
- attach-to-chat works

---

## 8. Settings check

Pass if:
- Settings page opens
- values can be edited
- Save settings works
- values still appear after app restart

---

## 9. Chat check

Minimum:
- type a test message
- click Send

Pass if:
- message appears in the chat thread
- no crash occurs
- fallback or live response appears

If Hermes API is running:
- verify real response arrives

---

## 10. Restart check

Action:
- close app fully
- reopen app

Pass if:
- app launches again cleanly
- settings still exist
- UI remains stable

---

## 11. Uninstall check

Optional but recommended:
- uninstall from Windows Apps/Programs

Pass if:
- uninstall completes cleanly
- shortcuts are removed
- app folder is removed or expected leftovers are minimal

---

## 12. Release decision

Safe to share if all are true:
- installer builds successfully
- installer launches and completes install
- app launches without crash
- Chat/Resources/Settings open correctly
- one test message works
- restart works

If any of those fail:
- do not share the installer yet
- fix and rebuild first

---

## 13. Recommended first-release note

For the first installer, tell users:
- Windows may show SmartScreen because the app is unsigned
- this is expected for an unsigned first release
- use only the exact Setup.exe you built and tested
