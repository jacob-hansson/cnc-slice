# How CNC Slice Works (Under the Hood & On the Real Machine)

This document explains how **CNC Slice** turns a 3D CAD file into safe, accurate G-code—and crucially, how every software concept maps to real-world physics on a **WorkBee 1500×1000 CNC**.

---

## 1. Coordinate Systems: Virtual Bed vs. Real-Life Work Zero

Understanding the difference between **Machine Coordinates (MCS)** and **Work Coordinates (WCS)** is the #1 way to avoid crashes on a CNC.

```mermaid
flowchart LR
  Bed["Virtual WorkBee Bed (MCS)<br/>1270 x 770 mm visual clamping check"]
  Stock["Stock Box + Selected Probe Point<br/>(Front-Left Top, Center, etc.)"]
  WCS["Exported G-Code (Local WCS 0,0,0)<br/>Independent of Bed X/Y!"]
  RealCNC["Physical WorkBee<br/>Jog & Probe Work 0 anywhere on table"]

  Bed -.->|"Travel & rotation check only"| Stock
  Stock -->|"All cut moves relative to Probe Point"| WCS
  WCS -->|"Manual Work 0 on machine always wins"| RealCNC
```

### Why Manual Work Zero Always Wins
- Moving the stock around in **Slice → Free Move** (`bedPositionX`, `bedPositionY`) **never shifts the exported G-code XY coordinates**. It exists purely so you can visually verify that your plate fits inside your WorkBee's usable travel (`1270 × 770 mm`) and plan clamps.
- Every `G0` / `G1` coordinate in the `.nc` file is emitted strictly **relative to the Stock Box's chosen Work Zero (`X0, Y0, Z0`)**—for example, `Front-Left, Stock Top`.
- **Real-world workflow:** Clamp your aluminum plate *anywhere* convenient on your real spoilboard, jog the router/spindle over to that plate's Front-Left corner, probe Z (or XYZ) with your 19 mm probe block to set **Work Zero**, and run the job. The physical Work Zero you set on the machine **always overrides** the approximate bed position in software.

### What Happens When You Rotate the Stock on the Bed (`Bed Rot Z`)?
- Unlike X/Y position, your WorkBee's physical X and Y gantry rails are fixed in orientation.
- If you have a long narrow plate (say `900 × 200 mm`) and rotate the stock **`90°`** on the bed so it runs lengthwise along the `1270 mm` X axis instead of the `770 mm` Y axis, **CNC Slice rotates all exported G-code `(X, Y)` coordinates around `WCS (0, 0)` by `stock.rotationZ`**.
- That guarantees what you see rotated on the virtual bed matches the physical direction your gantry moves.

### Stock Top Z0 vs. Spoilboard Z0
- **Stock Top Z0 (Recommended with touch probe block):** `Z = 0` is the top face of the raw billet. All cuts go into **negative Z** (e.g., `-0.500` facing, `-6.500` bearing seat floor, `-10.700` through-cut). Safe retract `Z+15.000` is always `15 mm` above the stock top.
- **Spoilboard Z0:** `Z = 0` is the MDF spoilboard surface. Cuts stay in positive Z (`+11.5` down to `0.0`), and safe retract automatically becomes `stockThickness + safeZ` so the cutter still clears the top of the stock safely.

---

## 2. Import, Face Detection & Lay-Flat Orientation

- **STEP (`.step` / `.stp`)** files are parsed directly in your browser using OpenCASCADE compiled to WebAssembly (`occt-import-js`), preserving exact millimeter scaling and clean curved geometry for bearing seats and bolt holes. **STL** files are also supported.
- **Planar Face Clustering (`src/geometry/faceClusters.ts`):** When you open **Import**, CNC Slice computes the geometric normal and plane offset of every triangle, groups coplanar triangles into flat face patches, and highlights them directly on the 3D model.
- **Lay Flat (Place on Face):** Clicking any highlighted face computes the exact 3D quaternion rotating that face's outward normal straight down to `(0, 0, -1)` (against the spoilboard), bakes the rotation cleanly into the model, centers XY, anchors `minZ = 0`, and re-detects all machinable Z-levels.

---

## 3. Stock Modes & Model Placement Inside Stock

In the **Stock** environment (`src/components/StockSetupView.tsx`), all three Fusion-style stock modes compute unified `EffectiveStockDims`:

1. **Snug Fit:** Stock hugs exact part bounds (`topOffsetZ = 0`, `bottomOffsetZ = 0`). No facing pass is auto-generated. Best when cutting a 6 mm plate from exact 6 mm sheet.
2. **Relative Box:** Adds configurable `±X` side margin, `±Y` side margin, `Top Offset` (facing allowance), and `Bottom Offset` around the part.
3. **Fixed Size Box:** Lets you type the exact physical dimensions of a scrap billet or sheet (e.g., `300 × 200 × 12 mm`) and position the part inside it (`From Top / Center / From Bottom` in Z; `Center / From Left / From Right` in X; `Center / From Front / From Back` in Y).

---

## 4. Automatic 2.5D Feature Extraction (`src/cam/meshSlicer.ts`)

Instead of requiring manual sketch selection for every hole and pocket, CNC Slice treats 2.5D plates as a stack of horizontal Z-bands:

1. **Z-Level Detection:** Scans all horizontal triangles (`|nz| > 0.96`) using true geometric face normals (immune to vertex-normal smoothing) to find every flat top face, blind pocket floor, step, and bottom face.
2. **Mid-Band Cross-Section Slicing:** Slices the 3D mesh cleanly at the midpoint of each Z-band `(zLow + zHigh) / 2`—strictly between horizontal caps so vertical walls slice cleanly with zero coplanar artifacts—and stitches segments into closed Clipper2 polygons.
3. **Boolean Cavity Extraction:** Computes the **Outer Silhouette** (union of all solid bands), then subtracts each band's solid slice from the outer silhouette:
   $$\text{CutVoid}_{\text{band}} = \text{OuterSilhouette} \setminus \text{Solid}_{\text{band}}$$
4. **Contiguous Feature Merging & Stepped Bores:** Contiguous bands with matching centroid & area merge into a single continuous cavity. When a narrower bore sits below a wider pocket (e.g., a **Ø22 mm through-bore** centered beneath a **Ø42 mm × 6 mm deep bearing seat**):
   - The Ø42 mm bearing seat runs from `Z = 10 → 4 mm`.
   - The Ø22 mm through-bore automatically starts at `Z = 4 → 0 mm`—**zero wasted air-cutting** through the already-cleared bearing seat!
5. **Circle Recognition:** Cavities whose bounding-box aspect ratio, radial variance, and area match a true circle are classified as **Bores** with exact `(cx, cy, diameter)` so Auto-Slice routes small bolt holes to your detail endmill (e.g., 3.175 mm) and uses true helical interpolation.

---

## 5. How Each Toolpath Works in Real Metal & Wood (`src/cam/toolpathEngine.ts`)

| Operation | Real-World Machining Strategy Used | Why It Matters on a WorkBee |
| --- | --- | --- |
| **Facing** | Bidirectional zigzag across stock XY, **overshooting stock X edges by 0.7× tool radius** before stepping down. | The endmill plunges in clear air outside the billet and enters horizontally instead of burying its flat center into solid aluminum. |
| **2D Pockets** | Clipper2 inward concentric offsets ordered **inside → outside**, climb milling (CCW), **ramped Z entry** (`2°` default for aluminum), plus a dedicated radial **finishing pass** along the final wall. | Straight plunging snaps carbide endmills in aluminum. Inside-out spiraling + light radial finish pass eliminates chatter and holds tight dimensions. |
| **Helical Bores & Bearing Seats** | Holes `≤ 2.15× tool Ø` cut with one continuous **helical ramp** + flat bottom sweep + radial finish pass + center lead-out. Larger bores (like Ø42 mm bearing seats) spiral out per Z-step then run a full-depth wall finish pass. | Produces round, accurate press-fit bearing pockets without leaving vertical witness marks on the bore wall. |
| **45° Edge Chamfer & Roundover** | Offsets outer profiles outward and internal holes/pockets inward by $\text{offset} = r_{\text{tip}} + c_{\text{tip}} \tan(\theta/2)$ at depth $z = z_{\text{edge}} - w / \tan(\theta/2) - c_{\text{tip}}$. | Keeping a small `Tip Offset` (`0.5 mm`) ensures the outer cutting flutes do the work instead of the dead-center tip (where surface speed = 0), giving clean burr-free bevels. |
| **Outer Contour (Tabbed)** | Offsets outward by `toolRadius + finishAllowance` with rounded outer corners, climb milling (CW), ramped Z entry per stepdown, optional **Through-Cut Extra** (`0.2 mm`), and evenly spaced **Holding Tabs** lifted cleanly at the final passes. | Tabs keep the finished aluminum plate anchored to the surrounding sheet so it cannot break free, catch the spinning cutter, and get ruined (or become a projectile). |

### Manual Mode: Single-Side & Open-Edge Contours (`src/cam/edgeExtractor.ts`)
- Polygons are split into individual clickable CAD edges at sharp corners (`> 20°`) and straight-to-fillet transitions.
- **Chain ON:** Clicking any edge selects all edges sharing that `chainId` (full closed loop).
- **Chain OFF:** Clicking 1 edge (or stringing 2–3 adjacent edges together) stitches them into an **open polyline**, offset cleanly to the `Outside`, `Inside`, or `Center` side via mitered segment normals—letting you trim just one edge of a plate or chamfer specific edges.

---

## 6. Tool × Material Profile Resolution & Safety Warnings

When slicing an operation with a given `(Tool, Material, Operation)`, CNC Slice resolves cutting parameters in strict order:

1. **Exact Match:** Tool's profile for `Material + Operation` (`✓ Profile OK`).
2. **Same Tool + Material:** Tool's profile for `Material` (any operation) (`✓ Profile OK`).
3. **No Profile on Tool for This Material:** Falls back to the **Material's General Default Cutting Settings** (configured in **Materials Library**) AND pops an interactive **Missing Profile Confirmation Prompt** asking whether to:
   - **Yes, Use Defaults** (explicitly approves using that material's general defaults for this session),
   - **Save Defaults to Tool** (copies the material defaults permanently into that tool's Material Profiles), or
   - **Configure in Tool Library** (opens the tool's Material Profiles tab directly).

**Why this exists:** Switching stock from **Birch Plywood** (`F2200, DoC 3.0 mm`) to **Aluminum 6061** (`F950, DoC 0.5 mm`) with an uncalibrated endmill is one of the fastest ways to snap a bit. Requiring explicit confirmation prevents silent feedrate disasters.

---

## 7. High-Resolution 3D Material Removal Simulation (`src/cam/stockSimulator.ts`)

- Represents the raw stock billet as a dense 2.5D heightfield (**125k cells Standard ≈ 0.56 mm/cell**, **260k cells HD ≈ 0.39 mm/cell**).
- For every cutting move `(A → B)`, computes the **exact continuous 2D capsule distance** from every covered grid cell to segment `AB`, interpolates the cutter tip height $z_{\text{tip}}(t)$, and subtracts the exact analytic cutter shape $z_{\text{tool}}(r)$ (flat, ball nose, bull nose, conical chamfer/V-bit, tapered, concave roundover, drill point).
- **Smooth Circular Walls:** Computes **3×3 Sobel gradient normals** across the carved heightfield and splits boundary quads along the iso-height diagonal—so circular bolt holes, bearing pockets, and 45° golden chamfer bevels shade cleanly without blocky staircase artifacts.
- **See-Through Through-Cuts:** Quads cut completely down to the spoilboard (`≤ 0.08 mm`) are omitted from the mesh index buffer so through-holes and the separated outer cutout visually open straight down to the MDF spoilboard while leaving holding tabs visibly solid.
- **Per-Operation Inspection & Color-Coded Timeline (`src/cam/simTimeline.ts`):** Each operation's visibility can be toggled (`hiddenOpIds`) independently of its G-code `enabled` flag, dynamically rebuilding the synchronized heightfield and timeline segments with operation boundary lines and tool-change wrench markers.

---

## 8. WorkBee G-Code Dialect & Manual Tool-Change Export (`src/cam/gcodeGenerator.ts`, `src/cam/exportPlanner.ts`)

Generated `.nc` files target **Ooznest WorkBee (Duet RepRapFirmware)** and **GRBL / BlackBox** controllers:
- `G21` (millimeters), `G90` (absolute coordinates), `(parentheses comments)`, explicit `X Y Z F` moves.
- **Manual Router Mode (Makita):** Omits `M3`/`M5` and prints `(MANUAL ROUTER: Set spindle ON to ~18000 RPM)`.
- **VFD / PWM Spindle Mode (G-Penny 2.2 kW):** Emits `M3 S<rpm>`, spin-up dwell `G4 P<sec>`, and `M5` before tool changes and program end.
- **Manual Tool-Change Safety & Multi-File Export:**
  - **Why separate files by tool are safest on manual routers:** Swapping an endmill in a manual collet (Makita / ER20) changes the bit's Z stickout height. Standard GRBL / basic Duet jobs do not allow re-probing `Z0` while paused inside `M0` unless a custom tool-length sensor or pause/re-probe macro (`tfree.g`/`tpost.g`, FluidNC, CNCjs) is configured.
  - CNC Slice's **Export Page** defaults multi-tool jobs to **Separate Files by Tool** (plus **Individual File per Operation**, **Specific Toolpaths**, and **`.zip` bundle** export), so you keep `X0, Y0` fixed on the machine and simply re-zero `Z0` on the stock top between `.nc` files.
  - Selecting **Full Job in One File** with multiple tools raises a mandatory **Multi-Tool Safety Warning** blocking accidental unpaused multi-tool output, offering one-click switching to separate files or inserting a configurable **`M0` Pause + Retract Z + X0/Y0 Park** (or `T# M6` macro).
- **Direct Send-to-Machine & Live Online Check (`src/cam/piBridgeClient.ts`):**
  - CNC Slice periodically checks the configured Raspberry Pi Bridge (`GET /api/status`) or direct Duet RRF IP (`GET /rr_status?type=2`). When reachable, the **Send to Machine** button below Export turns solid green.
  - Supports both **Offload to CNC SD Card** (`POST /api/jobs/upload` with `target: 'controller-sd'`, or native Duet `POST /rr_upload?name=0:/gcodes/<file>`) for drop-proof standalone execution AND **Queue on Pi & Stream Live** (`target: 'pi-stream'`) for USB-only GRBL/BlackBox controllers, keeping the Control tab's multi-file job queue synchronized.
