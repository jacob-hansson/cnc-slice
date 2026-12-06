# CNC Slice

A fast, slicer-style **2.5D CAM auto-slicer, manual CAM editor & Raspberry Pi CNC control workstation**—combining **Bambu Studio–style Tool × Material profiles**, **Fusion-style 3D edge/chain picking & material removal simulation**, and a **dual-camera live CNC control panel** for WorkBee and desktop CNC routers.

## Features (v0.5)

- **Auto-Slice + Manual CAM Mode (`Auto-Slice` | `Manual CAM` tabs):**
  - **Auto-Slice:** Drop a `.step` / `.stp` (OpenCASCADE WASM) or `.stl` plate onto the WorkBee 1500×1000 bed → one-click **Facing → Blind Pockets → Bearing/Stepped Bores → Small Holes → 45° Edge Chamfer → Tabbed Outer Contour**.
  - **Manual CAM & 3D Edge/Chain Picking:** Add any operation with **Auto** or **Select in 3D**—click individual edges right on the 3D part to machine just **one side** of a plate, string multiple connected edges into an open path, or toggle **Chain** to grab an entire closed loop (with `Outside / Inside / Center` compensation).
- **High-Resolution 3D Material Removal Simulation (`Stock Sim`):**
  - Continuous-capsule heightfield carving up to **624×417 (`0.39 mm/cell` HD)** with **3×3 Sobel smooth normals** and iso-diagonal quad splitting for crisp, smooth circular bores, golden 45° chamfer bevels, open through-holes, and intact holding tabs.
- **Dedicated Tool Library (`Tools` tab):**
  - Build **8 cutter types** (Flat, Ball Nose, Bull Nose, Chamfer/V-Bit, Tapered, Corner Rounding, Slot/T-Slot, Twist Drill) with live CAD drawings and per-material cut profiles.
- **Dedicated Material Library (`Materials` tab):**
  - Fusion-style **3D isometric material block icons** (Brushed Metal, Hardwood Grain, Layered Plywood, MDF, Satin Plastic, Carbon Weave), shop notes, cooling recommendations, and general default cutting speeds.
  - **Missing-Profile Warning & Confirmation Prompt:** Warns whenever a chosen tool lacks a profile for the active material and asks whether to use the material's general defaults, save them to the tool, or configure custom speeds.
- **Raspberry Pi–Ready CNC Control & Dual Cameras (`CNC Control` tab):**
  - Live DRO (`WCS` & `MCS`), Jog pad (`0.1 / 1 / 10 / 50 mm`), Probe Z / Probe XYZ corner block macros, Spindle/Feed/Rapid overrides, active sliced job runner, MDI G-code console, E-STOP, and **Dual Live Camera Views** (**CAM 1: Bed Overview** + **CAM 2: Toolhead Close-Up** with optical alignment crosshair reticle, Split / PiP / Focus layouts).
  - Includes an interactive **Virtual Demo** mode plus configurable Raspberry Pi controller & MJPEG stream URLs (`http://workbee-pi.local:8080`, `:8081/?action=stream`, `:8082/?action=stream`).
- **Light Mode / Dark Mode Toggle:** Instant switch across all workspaces and the 3D viewport.

## Quick Start

```bash
cd ~/Documents/Prog/CNC_slice
npm install
npm run dev
```

Open the local URL printed by Vite.

## Documentation

- **[HELP.md](./HELP.md)** — Getting started guide, 4-stage workflow walkthrough (`Import → Stock → Slice → Control`), tool/material setup & FAQ.
- **[WORKINGS.md](./WORKINGS.md)** — How the 2.5D slicer, local Work Zero vs. virtual bed placement, toolpaths, and 3D Stock Removal Simulator work under the hood and on a real WorkBee CNC.
- **[HARDWARE_SETUP.md](./HARDWARE_SETUP.md)** — WorkBee 1500×1000 + Raspberry Pi 4B/5 + dual camera + 2.2 kW VFD parts list, EMI/shielding notes, and port layout.
