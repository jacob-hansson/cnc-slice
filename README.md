# CNC Slice

A fast, slicer-style **2.5D CAM auto-slicer** for CNC routers—built for dropping aluminum plates (`.step` / `.stl`) onto a virtual **WorkBee 1500×1000** bed, setting stock & probe Z0 in seconds, and generating ready-to-run G-code without spending hours in Fusion CAM.

## Features

### Milestone 1 (Current)
- **3D WorkBee CNC Bed & Stock Viewport** (native CNC Z-up coordinate system)
- **Drag-and-drop `.step` / `.stp` & `.stl` import** (powered by OpenCASCADE WASM `occt-import-js`)
- **Stock & Probe Z0 Setup:** Stock Top vs Spoilboard Z0, 5-corner XY probe origin, top facing allowance, live out-of-bounds safety warnings
- **Automatic 2.5D Z-level detection:** Identifies top face, blind pocket floors (e.g., bearing seats), and through-cut depth
- **Machine Profiles:** WorkBee 1500×1000 with toggleable **Manual Router** (Makita) or **VFD PWM Spindle** (`M3`/`M5`, e.g., G-Penny 2.2kW)
- **Sample Plate:** Built-in Mobula aluminum bearing bulkhead plate for instant testing

### Roadmap
- **Milestone 2:** Editable Tool & Material cut recipe library (JSON import/export)
- **Milestone 3:** 2.5D Toolpath engine (Facing, Bearing/Blind Pockets, Helical Bores, Tabbed Outer Contour with ramped aluminum entry) + 3D animated simulator
- **Milestone 4:** One-click **Auto-Slice** + WorkBee RRF/GRBL `.nc` G-code exporter

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL printed by Vite and drag any `.step` or `.stl` plate directly onto the WorkBee bed.
