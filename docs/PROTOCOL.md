# Touchy Reimagined — Native & Mobile App Protocol Spec

This project decouples the **Web Game Host** from the **Phone Controller** via a clean JSON WebSocket + WebRTC protocol on `/ws`.

That means you can test immediately with the built-in mobile web / PWA controller (`/controller/`), and later connect a **native installed mobile app** (Capacitor, React Native, Flutter, Android Kotlin, or iOS Swift) without modifying the game server or web game.

---

## 1. Discovery Endpoints (HTTP)

- `GET /api/info` — Returns server port and LAN IPv4 addresses so the host can generate a scannable QR code.
- `GET /api/room/:code` — Checks if a 4-letter room exists and how many players (`0..4`) are connected.

---

## 2. WebSocket Endpoint

Connect to:
```
ws://<HOST>:<PORT>/ws
```
(Or `wss://` when hosted behind TLS/HTTPS.)

All control messages are UTF-8 JSON objects with a `type` field.

### Controller -> Server

1. **Join a Room**
```json
{
  "type": "controller_join",
  "code": "ABCD",
  "name": "Farhan Pixel 9",
  "mode": "mirror",
  "preferredSlot": 1
}
```
`mode` is one of `"mirror"` (state-sync pixel canvas), `"stream"` (WebRTC video), or `"pad"` (HUD + controls only).

2. **Send Button Input** *(send whenever any button state changes)*
```json
{
  "type": "input",
  "seq": 42,
  "state": {
    "left": false,
    "right": true,
    "up": false,
    "down": false,
    "a": true,
    "b": false,
    "start": false
  }
}
```
(`a` = Shoot / Pick Up & Throw / Interact / Revive, `b` = Jump)

3. **Touchy JS Keypad Actions** *(when a player is hacking a JS Terminal)*
```json
{ "type": "puzzle_token", "token": ".disable()" }
{ "type": "puzzle_backspace" }
{ "type": "puzzle_cancel" }
```

4. **Switch Display Mode**
```json
{ "type": "controller_mode", "mode": "stream" }
```

5. **Switch Player Slot (P1 → P2 → P3 → P4)**
```json
{ "type": "controller_switch_slot" }
```

6. **Ping (Latency Check)**
```json
{ "type": "ping_req", "t": 1735221600000 }
```

### Server -> Controller

- `joined`: `{ "type": "joined", "code": "ABCD", "controllerId": "pad-1", "slot": 1, "controllers": [...] }`
- `join_error`: `{ "type": "join_error", "reason": "..." }`
- `puzzle_state`: `{ "type": "puzzle_state", "slot": 1, "puzzle": { "active": true, "title": "...", "prompt": "...", "tokens": [...], "entered": [...], "expectedLength": 3, "feedback": null } }` — flips that player's phone into/out of the Touchy JS Keypad!
- `state_snapshot` *(sent at ~30Hz when `mode === "mirror"`)*: full lightweight 2.5D arena snapshot (`stage`, `stageName`, `score`, `players`, `enemies`, `throwables`, `terminals`, `crates`, `bullets`, `shockwaves`, `particles`, `floaters`).
- `hud_update` *(sent when `mode === "pad"` or `"stream"`)*: compact `{ stage, stageName, score, phase, enemiesLeft, boss, players[] }` for Touchy HUD overlays.
- `haptic`: `{ "type": "haptic", "pattern": [45, 25, 45] }` — millisecond vibration pattern for native haptics / `navigator.vibrate`.
- `host_disconnected`: `{ "type": "host_disconnected" }`

---

## 3. WebRTC Video Stream Signaling (PS Remote Play Mode)

When a native or web controller wants universal live video of the PC game canvas (`canvas.captureStream(30)`):

1. Controller sends `{ "type": "webrtc_request" }`.
2. Host creates an `RTCPeerConnection`, attaches the canvas video track, and sends `{ "type": "webrtc_offer", "controllerId": "...", "sdp": { ... } }`.
3. Controller applies the remote offer, creates an SDP answer, and sends `{ "type": "webrtc_answer", "sdp": { ... } }`.
4. Both sides exchange `{ "type": "webrtc_ice", "candidate": { ... } }` until connected.
5. Controller displays the incoming video track behind its translucent gamepad buttons!

---

## 4. Packaging as an Installed Phone App

- **Fastest Native APK/IPA Path (Capacitor)**: Wrap `public/controller/` in a Capacitor project pointing to your LAN/hosted server URL, plus a QR scanner plugin (`@capacitor-mlkit/barcode-scanning`) so users scan the PC screen directly inside the native app!
- **Fully Native Path (React Native / Flutter)**: Implement the ~6 JSON message types above using standard WebSocket + `react-native-webrtc` / `flutter_webrtc` for the live video stream behind custom translucent PS-style controls.
