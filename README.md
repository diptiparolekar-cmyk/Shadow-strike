# Operation Shadow Strike

A complete, cross-platform, horizontal 3D multiplayer military shooter built with **Three.js**, **React**, **TypeScript**, **Tailwind CSS**, and an authoritative **Express + WebSocket (`ws`)** multiplayer game server.

Playable directly in modern mobile and desktop browsers over HTTPS & WSS:
- Android phones (Chrome)
- iPhones & iPads (Safari)
- Tablets
- Desktop computers (Chrome, Safari, Edge, Firefox)

## Key Features

- **Horizontal 3D Engine (Three.js / WebGL)**: First-person (1P) and Third-person (3P) perspectives, procedural PBR textures, dynamic lighting & shadows, atmospheric particles, animated military base menu with hovering helicopter, and automatic device performance detection (**Low / Medium / Ultra**).
- **Always-On Automatic Shooting System**: Permanently enabled across all modes. Prioritizes visible enemies closest to the screen center within weapon range, strictly respects walls/obstacles via shared ray-vs-AABB line-of-sight checks, auto-reloads when empty, and displays live lock-on and `AUTO-FIRE ACTIVE` indicators.
- **Real Cross-Platform Multiplayer (Server-Authoritative)**:
  - **6-character private room codes** + shareable `?room=XXXXXX` HTTPS invite links.
  - Host controls (game mode, map, score limit, kick, start match).
  - Squad roster with Android/iPhone/Desktop indicators, team switching, and ready status.
  - Authoritative 20Hz server validation for movement speed, collisions, fire rate, ammo, line-of-sight, grenades, character abilities, assists, and rewards.
  - Zero fake bots in PvP modes. AI enemies appear strictly in **Survival Waves** mode.
- **19 Weapons across 6 Categories** with 5 rarity tiers (Common, Rare, Epic, Legendary, Mythic) and balanced Lv.1–5 upgrades.
- **6 Operators** with unique appearances, 360° interactive previews (Idle/Walk/Victory poses), and balanced special abilities on cooldowns.
- **10 Weapon Skins & 8 Character Skins** (purely cosmetic, zero combat advantage).
- **6 Original Maps**: Desert Strike, Frozen Frontier, Neon City, Jungle Warfare, Abandoned Factory, Space Station.
- **6 Game Modes**: Team Deathmatch, Free For All, Sniper Arena, Gun Game, Survival Waves, Private Match.
- **Economy & Progression**: Server-persisted coins, XP, Levels, Ranks, Daily/Weekly/Achievement Missions, 7-Day Daily Rewards, and a 50-level free Battle Pass.
- **Procedural Web Audio API**: Weapon audio per category, reloads, footsteps, hitmarkers, explosions, ability cues, victory/defeat stings, and tactical menu music.

## Folder Structure

```
server.ts                     # Authoritative Express + WebSocket server & persistent store
src/
  shared/
    catalog.ts                # Weapons, operators, skins, maps, modes, missions, Battle Pass
    protocol.ts               # Client/server WebSocket & REST TypeScript protocol
    physics.ts                # Shared AABB collision, ground height, and line-of-sight math
  game/
    engine.ts                 # Three.js gameplay engine, menu scene, always-on auto-fire
    models.ts                 # Multi-part procedural weapons, operators, helicopter
    maps.ts                   # 6 3D arenas, outer scenery, atmospheric particles
    textures.ts               # Procedural CanvasTexture PBR & skin generators
    audio.ts                  # Procedural Web Audio synthesizer
    performance.ts            # Software-WebGL guard & graphics auto-recommendation
    PreviewCanvas.tsx         # 360-degree rotating preview canvas for shops/loadout
  components/
    api.ts                    # REST & WSS client helpers
    MatchHud.tsx              # Tactical HUD, minimap, auto-fire reticle, mobile touch controls
    MultiplayerPanel.tsx      # Private room creator, 6-char code joiner, invite sharing
    ShopPanels.tsx            # Loadout, Weapon Shop, Character Shop, Skins
    MetaPanels.tsx            # Missions, Daily Rewards, Battle Pass, Settings, Profile
  App.tsx                     # Main horizontal military shell
```

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment template:
   ```bash
   cp .env.example .env
   ```
3. Run the unified dev server (Express + WebSocket + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.

## Production Build & Deployment

Because real-time multiplayer uses a live WebSocket (`ws`) server with server-authoritative combat validation, **GitHub Pages alone cannot host the multiplayer backend**.

### Recommended Single-Service HTTPS/WSS Deployment
Deploy this repository to any Node.js cloud host that supports HTTPS and WebSockets (such as **Cloud Run**, **Render**, **Railway**, or **Fly.io**):

1. Build command:
   ```bash
   npm run build
   ```
2. Start command:
   ```bash
   npm start
   ```
3. Set environment variables:
   - `NODE_ENV=production`
   - `PORT=3000` (or platform-assigned port)
   - `SESSION_SECRET=<strong-random-string>`
   - `DATA_DIR=<persistent-volume-path>` (optional; defaults to `./data`)

### Optional Split Hosting (GitHub Pages Frontend + Separate Backend)
1. Deploy the backend (`npm run build && npm start`) to your Node.js HTTPS/WSS host and set:
   - `ALLOWED_ORIGIN=https://<your-username>.github.io`
2. Build the frontend pointing to that backend:
   - Set `VITE_BACKEND_URL=https://<your-backend-host>` during `vite build`.
3. Publish `dist/` to GitHub Pages.

## Playing Together (Android + iPhone)

1. Open the hosted HTTPS URL on your **Android phone** and rotate horizontally.
2. Tap **Multiplayer → Create Private Room** to generate a **6-character room code**.
3. Tap **Invite Link** (or share the room code) and send it to your uncle on his **iPhone**.
4. He opens the link in Safari (rotates horizontally) and automatically lands in your private lobby.
5. Both tap **Ready**, and the host taps **Start Match**!
