# Project Progress & Status — Touchy Reimagined

**Last Updated:** 2026-12-26  
**Current Milestone:** Phase 1 Complete — Playable 60 FPS Prototype Verified on PC + Real Phone!

---

## Current Status Summary

- **Web Game (*Tower Must Die*)**: Playable end-to-end (1–2P co-op, 7 weapons, 4 enemy types + Boss every 5 floors, elevator transitions, retro Web Audio SFX, 60 FPS).
- **Phone Controller**: Verified working on a real phone over local Wi-Fi at **60 FPS** with Mirror, WebRTC Stream, and Classic Touchy Pad modes.
- **Server & Tooling**: Zero-dependency Node.js HTTP + RFC-6455 WebSocket server, pure-JS scannable QR code generator, WSL2 LAN auto-detection + Windows port-forward helper script, automated test suite passing (`npm test`).

---

## Completed

- [x] **Zero-Dependency Server & Relay** — [server/index.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/server/index.js), [server/ws-server.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/server/ws-server.js)
  - 4-letter Room Code pairing, 1–2 player slot management, state-snapshot / HUD routing, haptic relay, WebRTC signaling.
  - WSL2 NAT detection + automatic Windows Wi-Fi IP resolution + [scripts/wsl-expose.ps1](file:///home/farhankhai/Project_Farhan/touchy-reimagined/scripts/wsl-expose.ps1).
- [x] **Shared Core** — [public/shared/constants.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/public/shared/constants.js), [renderer.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/public/shared/renderer.js), [qr.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/public/shared/qr.js), [audio.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/public/shared/audio.js)
  - Shared `480×270` pixel-art renderer used by both desktop host and phone Mirror mode.
  - Verified ISO-18004 QR code generator (Versions 1–6).
  - Procedural chiptune Web Audio SFX synthesizer.
- [x] **Tower Must Die Web Game** — [public/game/engine.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/public/game/engine.js), [host.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/public/game/host.js)
  - 60 FPS game loop, 60 FPS Mirror broadcast (with backpressure guard), 60 FPS WebRTC `canvas.captureStream(60)`.
  - Keyboard + Phone Controller seamless merging & 2P Co-op.
- [x] **Phone Controller PWA** — [public/controller/index.html](file:///home/farhankhai/Project_Farhan/touchy-reimagined/public/controller/index.html), [controller.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/public/controller/controller.js)
  - Multi-touch PointerEvent controls, `MIRROR` / `STREAM` / `PAD` modes, opacity toggle, haptics, PWA manifest.
- [x] **Docs, Tests & Repo Hygiene** — [README.md](file:///home/farhankhai/Project_Farhan/touchy-reimagined/README.md), [docs/PROTOCOL.md](file:///home/farhankhai/Project_Farhan/touchy-reimagined/docs/PROTOCOL.md), [docs/GDD.md](file:///home/farhankhai/Project_Farhan/touchy-reimagined/docs/GDD.md), [tests/server.test.js](file:///home/farhankhai/Project_Farhan/touchy-reimagined/tests/server.test.js), [.gitignore](file:///home/farhankhai/Project_Farhan/touchy-reimagined/.gitignore).

---

## Known Feedback / Friction Points

1. **Fixed D-Pad Feel**: Current fixed D-pad feels stiff on mobile touchscreens — needs floating analog stick / separate L/R buttons and customizable button positions.
2. **Local WSL2 Networking**: Requires running `scripts/wsl-expose.ps1` once (and after reboots if WSL IP changes) until the relay server is deployed online.
3. **Git Not Initialized Yet**: `.gitignore` is ready; `git init` + initial commit still pending whenever you want to start version history.

---

## Next Up (Roadmap)

### Phase 2 — Controller Ergonomics & Custom Profiles *(Recommended Next)*
- [ ] Add **Control Style Switcher**: Floating Analog Joystick, Separate Left/Right/Up/Down buttons, or Classic D-Pad.
- [ ] Build **Drag-and-Drop Custom Button Layout Editor** (move, resize, opacity per button).
- [ ] Save custom control profiles locally (`localStorage` now, native storage in APK) keyed by `gameId`.
- [ ] Add `game_manifest` message so web games declare their `gameId` and control schema on connect.

### Phase 3 — Cloud Relay & Hosted Web Game
- [ ] Deploy the WebSocket relay server online (e.g., Render / Fly.io / Cloudflare Workers) so anyone can pair over the internet without Wi-Fi/WSL setup.
- [ ] Host *Tower Must Die* publicly on the web.
- [ ] Extract a reusable **Touchy Host SDK** (`touchy-host.js`) so future web games plug in with a few lines of code.

### Phase 4 — Standalone Installed Phone App
- [ ] Wrap `public/controller/` in **Capacitor** (or build native React Native / Flutter) to produce an installable **Android APK** / iOS app.
- [ ] Add a **native camera QR scanner** right on the app's home screen.

### Phase 5 — Game Content & Multi-Game Hub
- [ ] Expand *Tower Must Die*: more Nitrome-style traps (spikes, conveyor belts, lasers), new enemy types, unlockable characters/skins, leaderboard.
- [ ] Add a 2nd mini-game to prove the multi-game Touchy Reimagined hub!
