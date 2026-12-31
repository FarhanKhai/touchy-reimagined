# Touchy Pad — Standalone Android APK (Capacitor)

This standalone project packages the **Touchy Reimagined** phone controller into a real installable **Android `.apk`** with:
- **True Fullscreen Immersive Mode** (zero browser URL bar obscuring your thumbs!)
- **Built-in Camera QR Scanner** (`@capacitor-mlkit/barcode-scanning`) — scan any Touchy web game hosted anywhere (GitHub Pages, itch.io, Netlify, or local LAN)
- **Install Once, Play Infinite Games** — reads `?relay=wss://...&room=XXXX&game=...` from the QR code and adapts automatically via `game_schema`
- **Per-Game Saved Preferences** — remembers your preferred display mode (`PAD` / `STREAM` / `MIRROR`) and control opacity per `gameId`

> **iPhone Support**: iPhone users don't need to install anything — scanning the exact same QR code with the iOS Camera opens the **Web PWA Controller** using the identical WebSocket protocol!

---

## Build the Android APK (3 Commands)

Prerequisites: **Node.js 20+** and **Android Studio** (with Android SDK).

```bash
cd touchy-app
npm install
npm run sync-web
npm run cap:add:android
npm run cap:sync
```

Then open in Android Studio to run on your phone or build a shareable APK:
```bash
npm run cap:open
# In Android Studio: Build -> Build Bundle(s) / APK(s) -> Build APK(s)
```

### Enable Fullscreen Immersive & Landscape Lock (Android)
In `android/app/src/main/AndroidManifest.xml`, add `android:screenOrientation="sensorLandscape"` on `<activity android:name=".MainActivity">`, and in `MainActivity.java` hide the system bars with `WindowInsetsControllerCompat` for edge-to-edge Nitrome Touchy handheld immersion.
