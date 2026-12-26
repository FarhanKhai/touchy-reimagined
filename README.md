# TOWER MUST DIE — Touchy Reimagined

A browser-based **Nitrome Must Die**-inspired arena run-and-gun platformer paired with a **Nitrome Touchy Reimagined** phone controller — complete with a **PlayStation-emulator-style translucent touch overlay right over the live game screen**.

Zero external npm dependencies. Built with pure **HTML5 Canvas 2D**, **Web Audio API**, **Node.js**, **WebSockets**, and **WebRTC**.

---

## Quick Start

```bash
npm start
```

1. **Open the Web Game on your PC**: `http://localhost:3000/game/`
2. **Pair your Phone (same Wi-Fi)**:
   - Scan the QR code shown on the right dock of the game, **OR**
   - Open `http://<YOUR-PC-LAN-IP>:3000/controller/` on your phone and enter the 4-letter Room Code.
   - *(Want to test on one computer? Click **"Test Phone Controller in New Tab"** on the game screen!)*
3. **Install as an App on Your Phone (optional)**:
   - On Android Chrome / iOS Safari, open the controller URL and tap **"Add to Home Screen"** (it ships with a PWA manifest for fullscreen landscape mode).
   - Want a native APK/IPA later (Capacitor, React Native, Flutter)? See [docs/PROTOCOL.md](docs/PROTOCOL.md) — any native app can connect to the exact same WebSocket + WebRTC endpoint.

---

## Phone Can't Connect / Blank Page?

**Running inside WSL2?** WSL2 (default NAT mode) lives on a private `172.x.x.x` network that only your Windows PC can see — your phone will just hang on a blank page. Pick ONE fix:

**Option A — Port forward (works on Windows 10 & 11).** In an **Administrator PowerShell** on Windows:
```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl.localhost\<Distro>\home\<you>\Project_Farhan\touchy-reimagined\scripts\wsl-expose.ps1" -Port 3000
```
This forwards Windows port 3000 into WSL and opens the firewall. WSL's IP can change after a reboot, so re-run it if it stops working. Undo with `-Remove`.

**Option B — WSL mirrored networking (Windows 11 22H2+).** Add to `%USERPROFILE%\.wslconfig`:
```ini
[wsl2]
networkingMode=mirrored
```
Then run `wsl --shutdown`, reopen WSL, and allow inbound TCP 3000 in Windows Firewall (Hyper-V firewall: `Set-NetFirewallHyperVVMSetting -Name '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -DefaultInboundAction Allow` in admin PowerShell).

**Other checks:**
- Phone and PC must be on the **same Wi-Fi** (not guest network, and not mobile data).
- Windows may block devices if your Wi-Fi profile is set to **Public** — switch it to **Private**.
- Override the QR address manually: `PUBLIC_HOST=192.168.1.22 npm start`

---

## Phone Display Modes (Why It's Lightweight)

Switch modes anytime from the top bar of the phone controller:

| Mode | How It Works | Bandwidth / Load | Best For |
| :--- | :--- | :--- | :--- |
| **MIRROR** *(Default)* | PC sends compact JSON snapshots (~30fps); phone renders crisp pixel art locally on its own `<canvas>` behind translucent PS controls. | ~25–45 KB/s, tiny CPU load | Everyday Wi-Fi play — works over plain HTTP with zero video compression blur! |
| **STREAM** | PC captures its `<canvas>` via `canvas.captureStream(30)` and streams live video peer-to-peer over **WebRTC** (PS Remote Play style). | ~300–700 kbps | Universal video mirroring for *any* future web game (even 3D or Phaser/Godot games). |
| **PAD** | Classic **Nitrome Touchy** mode — pure tactile gamepad + live HP/Floor/Weapon/Boss dashboard. | < 5 KB/s | Looking at the PC/TV screen with maximum phone battery life. |

---

## Controls

### Desktop Keyboard
- **Player 1**: `A/D` or `←/→` Move · `W`/`↑`/`Space` Jump (`Down + Jump` drops through platforms) · `J`/`Z`/`F` Shoot · `Shift`/`K`/`X` Dash · `Enter` Start · `P` Pause
- **Player 2** *(click `2P Co-op: ON` or pair a 2nd phone)*: `←/→` Move · `↑` Jump · `M`/`Numpad1` Shoot · `N`/`Right Shift` Dash

### Phone Controller (PS-Emulator Style)
- **Left D-Pad**: Smooth multi-touch sliding thumbpad (supports Up + Shoot for upward aiming and Down + Jump to drop through ledges)
- **□**: Shoot · **✕**: Jump · **○**: Dash · **△**: Start / Pause

---

## Run Automated Tests

```bash
npm test
```
