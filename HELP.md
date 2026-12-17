# CNC Slice — Help & Getting Started Guide

Welcome to **CNC Slice**, a fast 2.5D CNC plate slicer, manual CAM tool, and Raspberry Pi control interface built for WorkBee and desktop CNC routers.

---

## 1. Launching the App

### Standalone Desktop App (Recommended — Own Window, No Browser!)
- **macOS Desktop App:** Double-click **`CNC Slice.app`** inside the project folder (or drag it straight into your **Dock** or **`/Applications`**!). It opens in its own standalone native desktop window (like Bambu Studio or Spotify) with no browser tabs or terminal needed — closing the app cleanly exits everything.
  - Rebuild `CNC Slice.app` after pulling updates: `npm run build:mac`
  - Package for Windows (`.exe`): `npm run build:win`
  - Run desktop window directly in dev mode with live hot reload: `npm run desktop:dev`

### Or Run in Your Web Browser
- **macOS Script:** Double-click **`Start CNC Slice.command`** (stop later with **`Stop CNC Slice.command`**).
- **Windows:** Double-click **`Start CNC Slice.bat`**.
- **Manually from terminal:**
```bash
cd ~/Documents/Prog/CNC_slice
npm install        # Only needed the first time (or after pulling updates)
npm run dev
```
Then open **`http://localhost:5173`** in Chrome, Safari, Firefox, or Edge.

### 3D Viewport Navigation (Fusion 360 Mac Trackpad Style)
- **Pan:** Two-finger slide on trackpad *(or Right-click / Middle-click drag)*
- **Orbit:** **`Shift` + Two-finger slide** *(or Left-click drag)*
- **Zoom:** Two-finger pinch *(or `Cmd` + scroll)*

---

## 2. Start Screen & Modes (Click the Top-Left `CNC Slice` Logo Anytime!)

CNC Slice opens on the **Start Screen** — and clicking the **`CNC Slice`** logo in the top-left corner returns here anytime to switch modes:

- **Easy Mode *(Beginner · Auto-Slice Only)*:** Simplified PrusaSlicer / Bambu Studio–style 3-step guided slicer (`1. Your 3D Model` → `2. Pick Material` → `3. Choose Endmill & Auto-Slice`) with 1-click 3D Cut Simulation, Export, and Send to Machine — zero overwhelming CAM menus.
- **Full Control Mode *(Pro · Full Studio)*:** Complete 4-stage CAM & Machine Control studio:
  ```
  [1. Import]  →  [2. Stock]  →  [3. Slice]  →  [4. Control]
  ```
  Plus **`Setup & Library ▾`** (containing **Tools**, **Materials**, and **Machine Profile**) and a **Light / Dark** theme toggle on the far right. *(In `Control`, `Setup & Library` automatically hides to keep the live machine screen clean.)*
- **Watch Machine *(View-Only Showcase)*:** Clean, pretty dual-camera gallery screen with job progress and live XYZ readout for anyone to watch the CNC cut safely — **zero jog, probe, or spindle buttons**.

---

## 3. Full Control Mode — The 4-Stage Workflow

---

### Step 1 — `Import` (Load & Orient Your Model)

1. Drag and drop a **`.step` / `.stp`** (recommended from Fusion 360—keeps holes and pocket floors mathematically crisp) or **`.stl`** file onto the dropzone—or click **Sample Plate** to test with the built-in 10 mm aluminum bearing bulkhead plate.
2. Check the sky-blue **`SPINDLE CUTS FROM TOP (+Z)`** arrow. Make sure your pockets and top features face **upward**!
3. **Orient easily with Lay Flat (Place on Face):**
   - With **Lay Flat Active**, every flat face on the model is highlighted in translucent blue.
   - Hover any face (it turns amber) and **click it to place that exact face flat on the spoilboard (Bottom)**.
   - The Z=0 spoilboard is semi-transparent and click-through, so you can orbit underneath to click downward-facing surfaces too.
   - You can also use **Auto-Lay Largest Flat Face**, **X/Y/Z ±90°**, or **Flip 180°**.
4. Verify the **Machinable Z-Levels** list shows your expected pocket depths, then click **Confirm Orientation & Setup Stock →**.

---

### Step 2 — `Stock` (Define Stock Box & Work Zero)

1. **Choose Stock Material:** Pick from your Material Library (e.g., *Aluminum 6061 / 5083*, *Birch Plywood*, *POM / Delrin*, or your own custom materials like *Oak Old Benchtop*).
2. **Choose Stock Mode:**
   - **Snug Fit:** Stock matches exact part dimensions (`0 mm` side/top margin). Great when plate thickness already matches your sheet.
   - **Relative Box:** Add side X/Y margins, **Top Offset** (facing allowance, e.g., `0.5 mm`), and Bottom offset around the part.
   - **Fixed Size:** Enter your physical scrap billet/sheet size (`Width × Depth × Thickness`) and align the part inside it (`From Top / Center / From Bottom` in Z; `Center / From Left / From Right` in X; `Center / From Front / From Back` in Y).
3. **Pick Work Zero (`0,0,0` Probe Point):**
   - Choose **Stock Top (Probe Z0)** (normal workflow with a touch probe block) or **Spoilboard (Bottom Z0)**.
   - Click any of the **5 glowing corner/center spheres directly on the 3D stock box** (or use the sidebar buttons) to place `WCS 0,0,0`.
4. Use the **Stock Tint** slider to inspect how the part sits inside the semi-transparent stock block, then click **Confirm Stock & Open Slicer →**.

---

### Step 3 — `Slice` (Bed Placement, Toolpaths, Simulation & Export)

#### A. Place Stock on the CNC Bed (Optional Visual Check)
- Click **Move Stock** (top bar) or **Free Move & Rotate on Bed** (left panel) to show the Fusion-style gizmo:
  - Drag the **Red X** or **Green Y** arrow to slide along one axis.
  - Drag the **Cyan center square** to move freely anywhere in XY.
  - Drag the **Blue Z ring** to rotate the stock on the bed.
  - Hold **`Shift`** while dragging to snap in **5 mm** / **15°** steps.
- **Note on Work Zero:** Placing the stock on the virtual bed is just to check travel and clamping. **Probing Work 0 on your physical CNC always overrides the virtual bed X/Y position** (rotating the stock *does* rotate the exported G-code XY so long plates align with your long axis).

#### B. Generate Toolpaths (`Auto-Slice` vs. `Manual CAM`)
- **`Auto-Slice` tab (fastest):**
  1. Pick your **Primary Endmill** (e.g., `6mm 1-Flute Carbide`), optional **Small Holes Tool** (`3.175mm 1-Flute`), and optional **Chamfer / Edge Tool** (`8mm 90° Chamfer Mill`).
  2. Click **Auto-Slice Plate**—CNC Slice automatically builds:
     `Facing → 2D Pockets → Bores & Bearing Seats → Small Holes → 45° Edge Chamfer → Tabbed Outer Contour`.
- **`Manual CAM` tab (full control):**
  1. Click **Select** on any operation card (`2D Contour`, `Chamfer`, `2D Pocket`, `Bore / Hole`) to create the op and immediately enter **3D Edge Picking Mode**.
  2. **Chain checked:** Hovering/clicking any edge selects the **entire closed loop** around that profile, pocket, or hole.
  3. **Chain unchecked:** Click just **one side** of a plate to machine a single open edge, or click several adjacent edges to **string them into one open path**.
  4. For Contours, pick **Outside**, **Inside**, or **Center** tool offset right on the floating HUD, then click **Done**.
- Click any operation card to expand and fine-tune `RPM`, `Feed`, `Plunge`, `Stepdown (DoC)`, `Stepover (WoC)`, `Ramp °`, `Finish Pass`, `Chamfer Width`, or `Holding Tabs`.

#### C. Simulate Material Removal & Inspect Individual Operations
- Click **Stock Sim** (in the top bar or bottom simulator bar) to watch the real 3D cutter carve away your stock billet!
- **Color-Coded Operation Timeline:** The scrubber bar is split into color-coded segments for each operation (**Emerald** Facing · **Cyan** Pocket · **Sky** Bore · **Purple** Contour · **Gold** Chamfer) with vertical separator ticks and amber wrench markers wherever a **tool swap** occurs. Hover anywhere on the timeline to preview the active operation and timestamp.
- **Hide / Solo Individual Operations (without disabling export!):** Click the **Eye** icon on any operation chip in the simulator bar (or on any operation card in the right sidebar) to hide that operation from the 3D Stock Sim & toolpaths—for example, hide a **Facing** pass to study a **Pocket** underneath! Click the crosshair icon to **Solo** a single operation, or click any operation chip's name to jump straight to it on the timeline.
- **Play / Pause / Reset** and adjust speed with the **continuous slider (`0.1×` → `50×`)** or quick presets (**`0.25×`**, **`0.5×`**, **`1×`**, **`5×`**, **`15×`**, **`40×`**)—sub-1× slow-motion is great for inspecting ramped entries and 45° chamfers.
- Toggle **Op Colors**, **HD** (extra-sharp `0.39 mm` circular walls), and **Ghost** (translucent CAD overlay to compare carved stock against the original model).

#### D. Export G-Code or Send to Machine (Bambu Studio–Style)
At the bottom of the right sidebar you have two action buttons:
- **Export G-Code (.nc)…** — opens the dedicated Export Page to inspect & download `.nc` files (or a `.zip` bundle) to your computer.
- **Send to Machine** — automatically pings your Raspberry Pi / CNC every 15 seconds (or click the **Refresh** icon anytime). **When the machine is online, this button lights up green!** Clicking it opens the **Send to Machine** panel where you can choose:
  - **Offload to CNC Storage (SD Card via Pi) *(Most Reliable)*:** Transfers `.nc` file(s) via the Pi directly onto your CNC controller's onboard SD card (`/gcodes/` on Duet RRF / FluidNC) so Wi-Fi or USB hiccups can never stall a cut.
  - **Queue on Pi & Run Live:** Saves `.nc` file(s) onto the Raspberry Pi's local disk so the Pi streams them over short shielded USB (works with any USB CNC like GRBL / BlackBox / Duet) while you monitor cameras in **Control**.
  - **Offline / Virtual Demo:** Even when your machine is powered off, you can stage all split files directly into the **Control** tab's multi-file job queue to test the workflow.

Inside the Export / Send page, choose how files are split:
  1. **Separate Files by Tool *(Recommended for manual tool changers)*:** Groups consecutive operations sharing the same bit into one `.nc` file per tool (`01_..._D6mm.nc`, `02_..._D3_175mm.nc`). Swap bits and **re-probe Z0 on the stock top** (leaving X0 Y0 untouched!) between files.
  2. **All Operations as Individual Files:** Exports every toolpath as its own numbered `.nc` file (`01_Facing`, `02_Pockets`, etc.)—download individually, as a **`.zip` bundle**, or send all to the machine queue.
  3. **Specific Toolpath(s) Only:** Check just the single operation (or subset) you want.
  4. **Full Job in One File (One-Go):** Combines everything into a single `.nc` file. If multiple different tools are present, CNC Slice **warns you immediately** so you never accidentally mill with the wrong bit, and lets you switch to separate files or insert an **`M0` Pause + Retract + Park** (or `T# M6` macro) between tools.

---

### Step 4 — `Control` (Raspberry Pi CNC, Touch Probe & Dual Live Cameras)

- Use **Virtual Demo** mode right away to test the DRO, jog pad (`0.1 / 1 / 10 / 50 mm`), **Touch Probe** macros, **Sent Job Queue**, spindle/feed overrides, MDI console, and simulated dual cameras.
- **Touch Probe Settings & Pre-Probe Continuity Tap-Test:** Click **Settings** on the **Touch Probe** box to configure your exact probe plate **Z Thickness** (e.g. `19 mm` / `9 mm`), **Corner X & Y Wall Offsets**, **Probing Bit / Dowel Diameter**, **Double-Tap Precision**, and **which corner to probe** (**Front-Left**, **Front-Right**, **Rear-Left**, **Rear-Right**) with an interactive visual corner diagram and live `G38.2` / `G10 L20` macro preview. Whenever you click **Probe Z** or **XYZ**, a **Probe Safety Tap-Test** window pops up first — tap the touch block against your bit with the clip connected, watch the indicator light up **green** (confirming continuity) and release back to open, then click **It's OK — Start Probe** or **Abort** so you never break an endmill!
- When connecting a Raspberry Pi to your WorkBee, click **Pi & Cameras Setup** and enter:
  - **Controller API URL:** e.g. `http://workbee-pi.local:8080`
  - **CAM 1 (Bed Overview):** e.g. `http://workbee-pi.local:8081/?action=stream`
  - **CAM 2 (Toolhead Close-Up):** e.g. `http://workbee-pi.local:8082/?action=stream`
- Switch camera layouts between **Split**, **PiP** (Picture-in-Picture), **Bed**, and **Toolhead**, and toggle **Reticle** for optical crosshair alignment.
- See **[HARDWARE_SETUP.md](./HARDWARE_SETUP.md)** for the full Pi & camera parts list and VFD EMI shielding checklist.

---

## 3. Managing Tools, Materials & Machine Profiles

Open **`Setup & Library ▾`** in the top bar (available in Import, Stock, and Slice):

### Tools & Endmills
- Click **+ New Tool** to add any of 8 cutter types: **Flat Endmill**, **Ball Nose**, **Bull Nose (Corner R)**, **Chamfer / V-Bit**, **Tapered Endmill**, **Corner Rounding**, **Slot / T-Slot Cutter**, or **Twist / Spot Drill**.
- **Tab 1 — Cutter Geometry:** Set physical dimensions while watching the live CAD profile drawing update (used directly by the 3D Stock Removal Simulator!).
- **Tab 2 — Material Profiles:** Add custom speeds & feeds for *this specific tool* on any material (`Contour`, `Pocket`, `Bore`, `Facing`, `Chamfer`). Everything saves automatically in your browser.

### Materials Library (Example: Adding "Oak Old Benchtop")
1. Open **`Setup & Library ▾ → Materials Library`**.
2. Click **+ New Material → Hardwood / Timber**.
3. Rename it **`Oak Old Benchtop`**, choose the **Solid Hardwood Grain** block texture and oak colors, add your shop notes (e.g., *"Reclaimed 40 mm oak — dense grain, dust shoe on"*), and set your **General Material Default Cutting Settings** (`RPM`, `Feed`, `DoC`, `WoC`).
4. Click **Use as Stock Material**! Because your tools don't yet have custom profiles for `Oak Old Benchtop`, CNC Slice will warn you and ask if you want to **Yes, Use Defaults**, **Save Defaults to Tool**, or **Configure Custom Settings in Tool Library**.

### Machine Profile
- Switch between **WorkBee 1500×1000 (Makita Router)** (manual spindle, no `M3`/`M5`) and **WorkBee 1500×1000 (G-Penny 2.2 kW VFD)** (emits `M3 S<rpm>`, spin-up dwell, `M5`).
- Adjust usable X/Y/Z travel, Safe Retract Z (`15 mm`), Clearance Z (`5 mm`), and Touch Probe Block thickness (`19 mm`).

---

## 4. Quick FAQ & Troubleshooting

- **My imported STEP/STL is standing sideways or upside-down!**
  Open **Import**, make sure **Lay Flat** is active, and click the face you want on the bottom (orbit underneath through the semi-transparent spoilboard if needed).
- **Why did an amber warning pop up saying "No `<Material>` Profile"?**
  One of your selected tools doesn't have saved speeds for the active stock material. Click **Yes, Use Defaults** to safely use that material's general default speeds, **Save Defaults to Tool** to store them permanently, or **Configure** to tune exact values.
- **I dropped the part at a rough spot on the virtual bed—will the machine crash into the wrong spot?**
  No! As long as you physically clamp the stock on your WorkBee and jog/probe **Work Zero (`X0, Y0, Z0`)** onto the same corner you picked in **Stock** (e.g., Front-Left Top), the machine cuts strictly relative to your real probed Work Zero.
- **What does a `⚠ Hole too small for Ø6mm tool` warning mean?**
  A flat endmill cannot helically interpolate a hole equal to or smaller than its own diameter. Select a smaller **Small Holes Tool** (like `3.175 mm`) in Auto-Slice or switch that operation's tool.
- **Always do a safe dry run on new setups:** Zero Z `25 mm` high in the air (or remove the bit) and watch the first few moves before cutting into aluminum!

For deeper technical details on how the CAM engine, coordinates, and simulator work, see **[WORKINGS.md](./WORKINGS.md)**.
