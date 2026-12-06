# CNC Slice

A fast, slicer-style **2.5D CAM auto-slicer** for CNC routers—combining a **Bambu Studio–style Tool × Material workflow** with **Fusion-style 3D Stock Material Removal simulation** for WorkBee and desktop CNC machines.

## Features (v0.3)

- **Dedicated Tool Library Workspace (`Tool Library` tab):**
  - Build and customize **8 cutter types** with live CAD technical profile drawings: **Flat Endmill**, **Ball Nose**, **Bull Nose (Corner R)**, **Chamfer / V-Bit**, **Tapered Endmill**, **Corner Rounding (Roundover)**, **Slot / T-Slot Cutter**, and **Twist / Spot Drill**.
  - **Per-Tool Material Profiles tab:** Configure material-specific feeds, speeds, DoC, WoC, ramp angle, and finish allowance for each endmill (Aluminum 6061, POM/Delrin, HDPE, Birch Plywood, MDF, Brass, plus custom materials).
  - **Bambu Studio–style Material × Tool Warnings:** Automatically flags any tool missing a profile for the active stock material, with a 1-click **Configure** shortcut straight to that tool's Material Profiles tab.
- **Fusion-Style 3D Material Removal Simulation (`Stock Sim`):**
  - Real heightfield carving using exact cutter shapes (see 90° chamfer mills carve golden 45° bevels, roundover bits fillet edges, pockets scoop cleanly, through-holes open down to the spoilboard, and holding tabs stay intact).
  - Animated real-geometry 3D spindle cutter, **Color by Op** mode, **HD Mesh** mode, and **CAD Ghost** comparison overlay.
- **2.5D Feature Auto-Detection & One-Click Auto-Slice:**
  - Drag-and-drop `.step` / `.stp` (OpenCASCADE WASM) & `.stl` onto the virtual **WorkBee 1500×1000** bed.
  - Auto-slices **Facing → Blind Pockets → Bearing/Stepped Bores → Small Holes → 45° Edge Chamfer → Tabbed Outer Contour**.
- **WorkBee `.nc` G-Code Exporter:**
  - Clean `G21` / `G90` output with toggleable **Manual Router** (Makita) or **VFD PWM Spindle** (`M3 S<rpm>`, spin-up dwell, `M5`, `M0` tool-change pauses).

## Quick Start

```bash
cd ~/Documents/Prog/CNC_slice
npm install
npm run dev
```

Open the local URL printed by Vite. Click **Simulate Material Removal** on the bottom simulator bar to watch the 3D aluminum billet get machined in real time, or open **Tool Library** in the top bar to build endmills and material profiles.
