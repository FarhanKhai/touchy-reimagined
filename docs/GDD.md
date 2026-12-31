# Game Design Document (GDD) — Touchy Reimagined & Tower Must Die

**Last Updated:** 2026-12-26  
**Status:** Playable Prototype (v0.1 — Local LAN / WSL2 Verified at 60 FPS)

---

## 1. Vision & Core Pillars

**Touchy Reimagined** is a modern reimagining of **Nitrome Touchy** combined with a **PS-emulator / Remote Play handheld experience**:

1. **Standalone Controller App, Infinite Web Games**: Players install one lightweight phone controller app. Any web game hosted on the internet can be played simply by opening the app and scanning the game's QR code.
2. **See the Game on Your Phone (Without Being Heavy)**: Unlike the original Nitrome Touchy (controller-only), players can toggle between:
   - **MIRROR Mode**: Ultra-lightweight 60 FPS state-sync pixel canvas (~60–120 KB/s, razor-sharp).
   - **STREAM Mode**: Universal 60 FPS WebRTC live video (`canvas.captureStream(60)`) so *any* future web game works out of the box.
   - **PAD Mode**: Classic Nitrome Touchy tactile gamepad + live HUD for maximum battery life.
3. **Personalized, Saved Controls**: QR codes only act as a pairing ticket (`server + room + gameId`). Custom button layouts, sizes, opacity, and D-pad vs. floating joystick preferences are saved permanently on the phone per game.
4. **Zero-Friction Arcade Fun**: Fast-loading browser games (pure HTML5 Canvas / lightweight JS — no 30 MB WebAssembly downloads) with instant 1–2 player couch co-op.

---

## 2. Platform Architecture (Target Ecosystem)

```
[ Hosted Web Game(s) ]  <--- WebSocket (Inputs / Schema) --->  [ Cloud Relay Server ]
  (HTML5 Canvas +            WebRTC (60fps Live Video)           (Room Pairing &
   Touchy Host SDK)                                               Signaling)
                                                                       ^
                                                                       |
                                                                [ Standalone Phone App ]
                                                                 - Built-in QR Scanner
                                                                 - Saved Custom Control Profiles
                                                                 - Translucent PS-Style Overlay
```

- **Protocol Contract**: Defined in [docs/PROTOCOL.md](PROTOCOL.md).
- **Game Control Schema (Planned)**: Upon pairing, any web game announces its `gameId` and required actions (e.g., `move`, `jump`, `shoot`, `dash`, `start`), allowing the phone app to load the user's saved profile for that game.

---

## 3. Flagship Launch Game: **TOWER MUST DIE**

### Concept
A chaotic, fast-paced 1–2 player arena run-and-gun platformer inspired by **Nitrome Must Die**. Players ascend a neon-lit corporate skyscraper floor-by-floor via elevator, blasting waves of enemies with randomly dropping weapon crates and fighting floor bosses.

### Core Gameplay Loop
1. **Elevator Ascent**: Doors close, floor ticker advances (`FLOOR 01` → `FLOOR 02`...), players heal +1 HP and any downed co-op partner revives.
2. **Arena Combat**: Enemies drop from ceiling spawn chutes in waves across compact 16:9 (`480×270`) pixel-art arenas with jump-through platforms.
3. **Weapon Crates**: Glowing crates spawn on platforms; touching one immediately swaps your weapon and refills ammo.
4. **Floor Clear**: Eliminating the last hostile triggers the elevator ding, awards a floor bonus, and ascends to the next level.
5. **Boss Floors**: Every 5th floor (`F05`, `F10`, `F15`...) triggers a **Boss Penthouse** showdown.

### Controls & Game Feel
- **Movement**: Tight acceleration, coyote time (90ms), jump buffering (110ms), variable jump height, `Down + Jump` to drop through platforms.
- **Aiming**: Horizontal facing direction, plus `Up` to aim straight up / diagonally.
- **Dash**: Quick horizontal burst with brief invulnerability frames and afterimage trail.
- **Juice**: Screen shake, hit flash, pixel explosion particles, combo multiplier (`x1`–`x8`), floating weapon/score popups, procedural retro Web Audio SFX, and phone haptic vibration.

### Weapons (7 Implemented)
| Weapon | Role | Ammo | Special Property |
| :--- | :--- | :--- | :--- |
| **Blaster** | Starter sidearm | ∞ | Reliable single shot |
| **Rapid SMG** | Crowd control | 65 | High fire rate, light spread |
| **Shotgun** | Close-range burst | 20 | 5-pellet blast, heavy recoil |
| **Hyper Laser** | Line clear | 18 | Fast piercing beam |
| **Rocket** | Heavy AoE | 12 | Explosive splash damage |
| **Sawblade** | Ricochet chaos | 18 | Pierces enemies & bounces 4× off walls |
| **Flamethrower** | Melt crowds | 75 | Short-range piercing ember stream |

### Enemies (5 Implemented)
- **Slime**: Classic bouncy hoppers that pursue players.
- **Security Bot**: Ground patrollers that fire horizontal plasma bolts.
- **Hover Drone**: Flying enemies that weave toward players.
- **Shield Charger**: Armored bruisers that bull-rush across platforms.
- **Boss — Warden MK-I+**: Multi-phase hovering corporate mech with aimed 3-way plasma volleys and telegraphed horizontal laser sweeps.

---

## 4. Phone Controller UX Design

### Current Layout (v0.1)
- Left: Multi-touch sliding D-Pad.
- Right: PlayStation-inspired diamond (`□` Shoot, `✕` Jump, `○` Dash, `△` Pause/Start).
- Top Bar: Player slot toggle (`P1`/`P2`), Room Code, Ping, Display Mode (`MIRROR` / `STREAM` / `PAD`), Opacity cycle, Fullscreen, Exit.

### Planned UX Upgrades (v0.2+)
- **Control Style Switcher**: Choose between **Floating Analog Joystick**, **Separate Left/Right/Up/Down Buttons**, or **D-Pad**.
- **Custom Layout Editor**: Drag, resize, and adjust opacity of every button, saved locally per `gameId`.
- **Standalone Native App**: Wrap with Capacitor (or React Native / Flutter) with a built-in camera QR scanner so players never need to open a mobile browser.
