# CaseForge

Parametric 3D electronics enclosure designer built with React, Vite, Three.js, Express, and SQLite. Design custom, 3D-printable enclosures around real electronics modules, arrange or stack boards directly in 3D, customize closure mechanisms and cooling vents, and export print-ready STL or OBJ files.

---

## Features

### 3D Enclosure & CAD Workbench
- **Interactive 3D Viewport (Three.js)**: Full-viewport studio canvas with orbit, zoom, X-Ray shell transparency, board visibility toggle, build-plate grid, and camera presets (`Iso`, `Top`, `Front`, `Side`). Camera angle and zoom stay locked to your view while you edit, move boards, or resize the case.
- **View Modes**: Switch between **Assembled**, **Open / Hinged Open** (with interactive open-angle slider), **Exploded** (with adjustable explode slider), and **Print Bed** (flat support-free Z-up print layout).
- **Direct Drag-and-Drop Arrangement**:
  - Drag any placed PCB directly in the 3D scene (0.5 mm snap grid; hold `Shift` for 2 mm coarse snap).
  - Drag new components straight from the library dock onto the enclosure floor.
  - Real-time 3D overlap warning readout appears whenever two boards collide in XZ/Y space.
- **Tight Parametric Auto-Sizing**: Automatically expands *and* shrinks around the exact bounding box of placed components while keeping walls, standoffs, corner cradles, and port cutouts perfectly aligned. Switch to **Manual** mode anytime for fixed interior dimensions, or click **Center** to re-center your layout around the origin.
- **Component Stacking**: Use **Auto-Stack** or manually assign boards to decks **L1 / L2 / L3** with non-colliding vertical elevations and printable 45° interior wall shelf ledges.

### Electronic Component Library & Editor
- **29 Built-In Modules** across **ESP / MCU**, **RTC**, **Displays**, **Sensors**, **Audio**, **Controls**, **Power**, and **Relays**, including:
  - Wemos D1 Mini, Wemos D1 Mini Clone (USB-C, no mounting holes), NodeMCU, ESP32 DevKitC, ESP32-S3, ESP32-C3 SuperMini, ESP32-CAM
  - DS3231 & DS1307 RTC modules
  - 0.96" & 1.3" OLED displays
  - DHT22, BME280, HC-SR04 ultrasonic, PIR HC-SR501 sensors
  - 12 mm buzzer, 28 mm round & oval speakers
  - Tactile & 16 mm panel push buttons, EC11 rotary encoder, slide & rocker switches
  - 18650 holder, TP4056 charger, DC barrel jack, 1-ch relay, MicroSD module, WS2812B 8-LED stick
- **Create & Edit Any 3D Component**: Click **Custom** to add a new board, or click the edit icon on any library card or placed component to adjust dimensions, PCB thickness, PCB color, 3D visual style, mounting holes (none, 2 opposite, 4 corners, or custom X/Z/Ø), and auto port cutouts—with a live top-down SVG footprint blueprint and **Reset Default** for built-in modules.

### Hardware, Closures & Ventilation
- **Automatic Mounting Supports**:
  - **PCB Standoffs**: Auto-aligned hollow pillars under every component mounting hole (skipping corners blocked by lower stacked boards).
  - **Wall / Corner Cradles**: Automatic L-shaped corner support posts, retaining lips, and wall tie-in ribs for boards without mounting holes (e.g., Wemos D1 Mini Clone).
  - **External Wall-Mount Ears**: Optional flanged screw tabs outside the base shell.
- **Closure Mechanisms**:
  - **Snap-Fit Tabs** (2 or 4 cantilever tabs with lead-in ramps and flat locking ledges)
  - **Corner Screws** (M2 / M2.5 / M3 / M4 threaded bosses with optional recessed head collars)
  - **Hinged + Clasp** (unified knuckle barrel hinge with unobstructed pin bore + front cantilever clasp latch & guide rails)
  - **Friction Lid** (stepped perimeter alignment lip)
- **Customizable Cutouts & Cooling Vents**:
  - Auto-generated port cutouts (`USB-C`, `Micro-USB`, `Barrel`, `Rect`, `Round`, `Slot`) that move and rotate with your boards, plus manual custom cutouts on any wall or the top lid.
  - **6 Vent Styles**: `Classic`, `Tilt`, `Chevron`, `Hex` (honeycomb), `Round` (perforated grid), and `Slits` (horizontal louvers) with adjustable slot count and tilt angle (`15°–60°`).
  - Automatic overlap prevention skips any vent slot colliding with port cutouts or screw heads.

### History, Persistence & Export
- **Undo / Redo & Step Log**: Track up to 40 labeled actions with timestamps in the top-bar **Step Log** popover. Rapid slider edits automatically coalesce into a single step, and clicking any step jumps directly to that state.
- **SQLite Persistence**: Components, starter presets, saved designs, and the active workspace autosave into a local SQLite database (`data/caseforge.db`) using Node's built-in `node:sqlite`.
- **3D-Print Ready Export**: Export binary **STL** (base, lid, or combined print plate), **OBJ**, or **JSON** project backups. The lid is automatically flipped upside down in Z-up orientation so it prints flat without supports.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Z` / `Cmd+Z` | Undo last design step |
| `Ctrl+Y` / `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo design step |
| `H` | Show / hide bottom controls dock |
| `Shift` (while dragging a board) | Snap board movement to 2.0 mm grid (default 0.5 mm) |

---

## Requirements

- **Node.js `>= 22.5.0`** (required for built-in `node:sqlite` and native TypeScript stripping in `node server.ts`)
- **npm** (or **bun** — `bun.lock` is included)

---

## Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start the full-stack dev server (Express API + SQLite + Vite middleware):**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

   On first startup, the server automatically creates `data/caseforge.db` and seeds the built-in component catalog and starter presets.

3. **Type-check & build:**
   ```bash
   npm run lint
   npm run build
   ```

---

## How to Deploy

CaseForge runs as a single Node.js Express server that serves both `/api/*` and the compiled Vite frontend bundle (`dist/`) on one port.

### Option 1: Direct Node.js Server (VPS / Bare Metal)

```bash
# 1. Install dependencies
npm ci

# 2. Build the frontend bundle into dist/
npm run build

# 3. Run in production mode (serves dist/ + SQLite API on PORT)
NODE_ENV=production PORT=3000 npm start
```

Keep the `data/` directory on persistent disk and back up `data/caseforge.db` regularly.

Use a process manager such as **pm2** or **systemd** to keep the server running and restart on crashes:

```bash
# Example with pm2
pm2 start "npm start" --name caseforge --env NODE_ENV=production
pm2 save
```

### Option 2: Docker

```dockerfile
FROM node:22-slim

WORKDIR /app

COPY package.json ./
RUN npm install

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000
VOLUME ["/app/data"]

CMD ["node", "server.ts"]
```

Build and run with a persistent volume for SQLite:

```bash
docker build -t caseforge .
docker run -d \
  --name caseforge \
  -p 3000:3000 \
  -v caseforge_data:/app/data \
  caseforge
```

### Option 3: Cloud Platforms (Render, Railway, Fly.io, Google Cloud Run)

- **Build command:** `npm run build`
- **Start command:** `NODE_ENV=production node server.ts`
- **Port:** Set via the platform `PORT` environment variable (defaults to `3000`).
- **Storage note:** Because SQLite writes to `data/caseforge.db`, attach a **persistent volume** mounted at `/app/data` and run a **single instance**. On ephemeral/stateless serverless containers without persistent volumes, saved projects and custom components will reset on container restart (or replace `server/db.ts` with a hosted database such as PostgreSQL).

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port the Express server binds to (`0.0.0.0`) |
| `NODE_ENV` | `development` | Set to `production` to serve static files from `dist/` instead of Vite dev middleware |

---

## Project Structure

```text
├── server.ts                      # Express entry point (API + Vite dev / static dist)
├── server/
│   └── db.ts                      # node:sqlite database schema, seeding & CRUD queries
├── data/                          # Runtime SQLite database (caseforge.db, gitignored)
├── src/
│   ├── App.tsx                    # Main workspace, undo/redo history & API sync
│   ├── types.ts                   # Shared TypeScript interfaces
│   ├── components/
│   │   ├── Viewport3D.tsx         # Three.js viewport, drag-and-drop & camera controls
│   │   ├── BottomDock.tsx         # Tabbed CAD controls (components, enclosure, closure, vents, library)
│   │   ├── CustomComponentModal.tsx # Create & edit 3D components with live footprint SVG
│   │   ├── ExportModal.tsx        # Print stats and STL / OBJ / JSON export dialog
│   │   └── HistoryPopover.tsx     # Step log & undo/redo timeline popover
│   ├── geometry/
│   │   ├── caseGeometry.ts        # Procedural watertight enclosure, closures, vents & cradles
│   │   ├── pcbGeometry.ts         # Multi-part 3D PCB & electronic component meshes
│   │   └── textures.ts            # Procedural build plate, layer-line bump & shadow textures
│   └── utils/
│       ├── layout.ts              # Auto-sizing, stacking, centering, cutouts & collision checks
│       ├── export3d.ts            # Binary STL / OBJ / JSON exporters & print stats
│       └── api.ts                 # Typed REST client for SQLite endpoints
└── package.json
```

---

## REST API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/bootstrap` | Returns all components, presets, saved projects, and active workspace |
| `GET` | `/api/components` | List all components (built-in and custom) |
| `POST` | `/api/components` | Create a new custom component |
| `PUT` | `/api/components/:id` | Update any built-in or custom component |
| `POST` | `/api/components/:id/reset` | Restore a built-in component to factory defaults |
| `DELETE` | `/api/components/:id` | Delete a custom component |
| `GET` | `/api/projects` | List all saved enclosure projects |
| `POST` | `/api/projects` | Create or update a saved project |
| `DELETE` | `/api/projects/:id` | Delete a saved project |
| `PUT` | `/api/workspace` | Persist the active workspace snapshot |

All SQLite queries use parameterized prepared statements with input validation and bounds clamping, and files remain confined inside `data/`.
