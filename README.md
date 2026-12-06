# CNC Slice

A fast, slicer-style **2.5D CAM auto-slicer** for CNC routers—built for dropping aluminum plates (`.step` / `.stl`) onto a virtual **WorkBee 1500×1000** bed, setting stock & probe Z0 in seconds, and generating ready-to-run `.nc` G-code without spending hours in Fusion CAM.

## What Works Today (v0.2 Auto-Slicer)

- **3D WorkBee 1500×1000 Bed & Stock Viewport:** Native CNC Z-up coordinates, translucent stock block, 5-corner XY probe origin, Stock Top vs Spoilboard Z0, and live travel/stock bounds safety warnings.
- **Drag-and-Drop STEP & STL Import:** Browser-native OpenCASCADE WASM (`occt-import-js`) + STL support with automatic lay-flat orientation.
- **2.5D Feature Auto-Detection:** Slices any 2.5D plate with Clipper2 to automatically extract top face, blind pockets (e.g., bearing seats & lightening pockets), stepped through-bores (starting cleanly from pocket floors with zero air-cutting), bolt holes, and outer silhouettes.
- **One-Click Auto-Slice + Operation Stack:**
  - **Facing / Surfacing** (zigzag top clearance passes)
  - **2D Pockets** (inward Clipper2 offsets, ramped aluminum entry, radial finishing pass)
  - **Helical Bores & Bearing Seats** (continuous helical ramp for small holes, concentric rings + precision wall finish pass for bearing pockets)
  - **Tabbed Outer Contour** (outward tool offset, ramped entry, automatic holding tabs, finishing pass)
- **Editable Tool & Material Recipe Library:** Add/edit endmills and material-specific feeds, speeds, stepdown (DoC), stepover (WoC), and finishing allowances (saved locally in browser storage).
- **3D Color-Coded Toolpath Viewer & Animated Spindle Simulator:** Scrub or play at 1×–40× speed with color-coded Cut, Ramp, Finish, Tab, and Rapid paths.
- **WorkBee `.nc` G-Code Exporter:** Clean `G21` / `G90` output with toggleable **Manual Router** (Makita, no `M3`/`M5`) or **VFD PWM Spindle** (`M3 S<rpm>`, spin-up dwell, `M5`, and `M0` tool-change pauses for a 2.2kW G-Penny VFD).

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. A sample **Mobula 10mm aluminum bearing bulkhead plate** is pre-loaded and auto-sliced out of the box—or drag any `.step` / `.stl` plate directly onto the bed.
