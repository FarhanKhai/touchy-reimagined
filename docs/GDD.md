# Game Design Document (GDD) — Touchy Reimagined & LAB MELTDOWN

**Last Updated:** 2026-12-31  
**Status:** Playable 1–4P Prototype (v0.2 — 2.5D Arena + Touchy JS Keypad + CC0 Audio)

---

## 1. Vision & Core Pillars

**Touchy Reimagined** is a modern reimagining of **Nitrome Touchy** combined with a **PS-emulator / Remote Play handheld experience**:

1. **Simple Nitrome Touchy Controls**: 8-direction D-Pad + two tactile buttons (`A` and `B`), with live phone screen modes (`MIRROR`, `STREAM`, `PAD`).
2. **Dynamic Phone-as-Terminal Gimmick**: On select stages and boss phases, walking up to a glowing **JS Terminal** flips *that player's phone* into a **Touchy JS Keypad** with tappable JavaScript code tokens while teammates defend them (or enemies enter slow-motion in 1P solo).
3. **1–4 Player Couch Co-op**: Up to 4 phones pair via QR code / 4-letter Room Code for instant Informatics squad action.
4. **Offline LAN Ready**: Zero external npm dependencies; CC0 retro SFX and chiptune BGM are bundled locally in `public/assets/`.

---

## 2. Flagship Game: **LAB MELTDOWN**

### Story & Premise
A rogue AI has escaped the Informatics campus server room and taken over the 10-zone computer lab! Up to 4 Informatics students grab their IT blasters to fight through 10 arena stages, throw unstable hardware cores, hack JavaScript terminals, and shut down the mainframe.

### Controls (8-Dir + A & B)
- **8-Direction D-Pad**: Move & aim freely across the 2.5D cyber-lab floor (`x, z` depth).
- **`B` (Jump)**: Leap into the air (`y` axis) to vault over boss ground shockwaves and hazards.
- **`A` (Context Action / Shoot)**:
  1. Carrying an object → **Throw** it (Double Edged style) for AoE damage & boss shield breaks.
  2. Near a downed teammate → **Revive** (`+3 HP`).
  3. Near an active JS Terminal → **Open Hack Mode** (flips phone to Touchy JS Keypad).
  4. Near a throwable Server Crate / EMP Core / Overload Core → **Pick Up** overhead.
  5. Default → **Fire** equipped IT weapon.

### IT Weapons
| Weapon | Ammo | Specialty |
| :--- | :--- | :--- |
| **Pulse Blaster** | ∞ | Reliable starter IT sidearm |
| **Packet Shotgun** | 22 | 5-pellet close-range spread |
| **Fiber Laser** | 18 | High-speed piercing beam |
| **EMP Launcher** | 12 | Explosive AoE blast that stuns enemies |
| **Fork-Bomb Disc** | 16 | Piercing disc that ricochets 4× off arena walls |

### 10-Stage Campaign
- **Stages 1–4**: Informatics Lobby → PC Lab Cluster → **Git Server Bay (JS Terminal: `turret.disable();`)** → Cooling Corridor.
- **Stage 5 (Mini-Boss — `FIREWALL_SENTINEL.exe`)**: Regenerating Firewall Shield. Throw its dropped Overload Cores (`A`) **or** hack the Terminal (`firewall.off();`) to stun it and blast it.
- **Stages 6–9**: Cloud Rack Alpha → Database Vault → **Kernel Gateway (JS Terminal: `spawner.kill();`)** → Mainframe Bridge.
- **Stage 10 (Major Boss — `MAINFRAME_OVERLORD`)**: 3-phase finale combining jumpable shockwaves (`B`), throwable Overload Cores (`A`), Phase 2 barrier hack (`boss.nerf();`), and the final `system.shutdown();` root hack to save the campus!
