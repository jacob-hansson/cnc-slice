# CNC Slice — Raspberry Pi & WorkBee Hardware Setup Guide

This document describes the target workshop hardware architecture for running **CNC Slice** with a **WorkBee 1500×1000 CNC**, a **Raspberry Pi host**, **dual live cameras** (bed overview + toolhead close-up), a **touch probe block**, and either a **Makita router** or a **2.2 kW G-Penny water-cooled VFD spindle**.

---

## 1. Target System Architecture

```mermaid
flowchart LR
  subgraph Client["Design / Operator Device"]
    Browser["Mac / Laptop / Tablet<br/>CNC Slice Web UI (3D Slicer + Control)"]
  end

  subgraph Pi["Raspberry Pi 4B / Pi 5 (Metal Case)"]
    WebHost["CNC Slice Static Host"]
    Bridge["Controller Bridge API<br/>:8080 (/api/status, /api/gcode)"]
    Cam1Srv["ustreamer CAM 1<br/>:8081 (Bed Overview)"]
    Cam2Srv["ustreamer CAM 2<br/>:8082 (Toolhead Close-Up)"]
  end

  subgraph CNC["WorkBee 1500x1000"]
    Ctrl["CNC Controller<br/>(Duet RRF / GRBL)"]
    Probe["XYZ Probe Block (19 mm)"]
    Estop["Physical Hardwired E-STOP"]
    VFD["G-Penny 2.2 kW VFD<br/>(or Manual Makita Router)"]
    Cam1["CAM 1: Wide-Angle Bed Overview"]
    Cam2["CAM 2: Toolhead / Spindle Cam"]
  end

  Browser <-->|"Ethernet / Wi-Fi"| WebHost
  Browser <-->|"REST / WebSocket"| Bridge
  Browser <--|"MJPEG Stream"| Cam1Srv
  Browser <--|"MJPEG Stream"| Cam2Srv

  Bridge <-->|"Ethernet or Shielded USB"| Ctrl
  Cam1 -->|"USB / CSI"| Cam1Srv
  Cam2 -->|"Shielded USB (Drag Chain)"| Cam2Srv
  Ctrl <--> Probe
  Ctrl -->|"0-10V / PWM + Run"| VFD
  Estop -.->|"Cuts Mains + Halt"| VFD
  Estop -.->|"Halt Input"| Ctrl
```

> **Why this split works well:** All heavy 3D WebGL rendering, STEP parsing (OpenCASCADE WASM), toolpath offsetting (Clipper2), and 3D Material Removal Simulation run in your laptop/desktop browser. The Raspberry Pi stays lightweight, reliable, and dedicated to **camera streaming + CNC controller communication**.

---

## 2. Recommended Parts List (BOM)

### A. Raspberry Pi Control Box

| Item | Recommended Spec | Notes |
| --- | --- | --- |
| **Single-Board Computer** | **Raspberry Pi 4B (4 GB)** *or* **Raspberry Pi 5 (4 GB / 8 GB)** | Pi 4B 4 GB is the value sweet spot. Choose **Pi 5** if buying new (has dual MIPI-CSI ports + enough GPU/CPU to also run the browser UI locally on a shop touchscreen). Avoid Pi Zero 2 W / Pi 3B+ for dual cameras. |
| **Power Supply** | Official **5 V 3 A** (Pi 4) or **5 V 5 A USB-C** (Pi 5) | Undervoltage brownouts cause USB dropouts and ruined cuts. Do not power from a random phone charger. |
| **Storage** | 32–64 GB **High-Endurance microSD** (e.g., SanDisk Max Endurance) or NVMe HAT (Pi 5) | Workshop vibration + power cycles kill cheap SD cards. |
| **Enclosure & Cooling** | **Aluminum heatsink / metal case** (e.g., Flirc or passive/active metal DIN-rail enclosure) | Metal case doubles as **RF/EMI shielding** against the VFD and keeps dust/aluminum chips out of the board. |
| **Networking** | **Cat6 Ethernet cable** (preferred) | Much more reliable than Wi-Fi for continuous dual MJPEG streams near a VFD. |

### B. Dual Live Cameras

| Camera | Recommended Spec | Mounting & Notes |
| --- | --- | --- |
| **CAM 1 — Bed Overview** | 1080p Wide-Angle USB Webcam (**90°–120° FOV**) with **native hardware `MJPG`** output (e.g., Logitech C920 / ELP wide-angle USB module) | Mount above the front/side frame so the entire 1270×770 mm spoilboard is visible. Hardware `MJPG` keeps Pi CPU usage under ~5%. |
| **CAM 2 — Toolhead / Spindle** | Compact **1080p USB camera module / short-focus borescope** (fixed/manual focus for **50–150 mm working distance**, native `MJPG`) + small 5 V diffused LED ring | Mount rigidly to the Z-carriage aimed at the collet & cutter tip. Use with **CNC Slice → CNC Control → Reticle** overlay for visual XY corner checks and watching chip evacuation live. |
| **Toolhead Camera Cable** | **Flexible shielded USB cable** (silicone or drag-chain rated) + strain relief | Standard stiff USB cables fatigue and break inside drag chains. Route away from the spindle power cable (see EMI section). |

### C. EMI & Electrical Noise Protection (Critical for 2.2 kW VFD!)

| Item | Recommended Spec | Why It Matters |
| --- | --- | --- |
| **Spindle Power Cable** | **4-core shielded CY cable (1.5 mm²)**, flexible drag-chain rated | Contains high-frequency PWM switching noise from the VFD. Connect shield drain wire to **Earth/PE at the VFD end only** (single-point star ground to avoid ground loops). |
| **Clip-On Ferrite Chokes** | **Mix 31 / Mix 43 snap-on ferrites** (6–10 pcs) | Snap onto both ends of USB camera cables, the CNC controller USB cable, and the probe wire. |
| **AC Mains EMI Filter** | **16 A / 20 A single-phase EMI line filter** (e.g., Schaffner) | Wired immediately before the VFD mains input so VFD noise doesn't pollute the Pi's power supply. |
| **Physical Separation** | Mount VFD **outside/away** from the Pi and CNC controller box | Never zip-tie the spindle cable tightly against USB or probe wiring if avoidable. |

### D. Spindle & Cooling (Makita vs. G-Penny 2.2 kW Water-Cooled VFD)

- **Current setup (Makita clone router):** ~1.8 kg, manual speed dial (`CNC Slice → Machine Profile → Manual Router`, omits `M3`/`M5`). Lightest load on the WorkBee Z-axis.
- **Upgrade option (G-Penny 2.2 kW Water-Cooled ER20 + VFD):**
  - **Weight check:** A 2.2 kW Ø80 mm water-cooled spindle weighs **~5.2–5.5 kg** (nearly 3× the Makita). Before committing it to the WorkBee 1500×1000:
    1. Check Z-axis stepper holding torque (does the Z-axis drop when power is cut? Consider a spring/gas-strut counterbalance or keeping a 1.5 kW spindle if the Z carriage flexes).
    2. Inspect X-gantry deflection at the center of the 1500 mm span when cutting aluminum.
    3. Use a proper heavy-duty **80 mm cast aluminum spindle clamp**.
  - **Cooling loop parts:** 8 mm OD / 5 mm ID polyurethane tubing, submersible 12 V/24 V or 230 V brushless pump (or PC 240 mm radiator + fan loop), sealed reservoir (~5–10 L), **distilled water + 10–20% automotive coolant/biocide** (never plain tap water—corrodes passages and grows algae), plus an inline **visual flow spinner or flow switch**.
  - **VFD speed control:** If your WorkBee controller outputs 3.3 V / 5 V PWM, add an **isolated PWM-to-0–10 V converter** board + VFD `FWD`/`DCM` relay enable, then flip **CNC Slice → Setup & Library → Machine Profile → VFD / PWM Spindle (`M3`/`M5`)**.

### E. Safety & Probing

| Item | Recommended Spec | Notes |
| --- | --- | --- |
| **Physical E-STOP** | Latching **NC mushroom Emergency Stop button** + contactor/relay | **Always hardwired.** Must cut power to the spindle/VFD and assert the controller E-Stop/Halt pin independently of the Raspberry Pi or browser. |
| **Touch Probe Block** | **19 mm aluminum XYZ corner probe block** + shielded 2-core cable | Matches `Probe Block Z: 19 mm` in Machine Profile. Add a small `100 nF` debounce capacitor across the controller probe input if VFD noise causes false triggers. |
| **Chip Evacuation / Cooling (Aluminum)** | **Compressed air blast** or **Fogless MQL mist** (ethanol / light cutting fluid) | Crucial for aluminum plates (6061/5083) to prevent chip welding on 1-flute carbide endmills. |

---

## 3. Target Raspberry Pi Software & Ports

The **CNC Control** workspace in CNC Slice is pre-wired for this exact port layout on the Pi (all URLs are configurable in **CNC Control → Pi & Cameras Setup**):

| Service | Default Endpoint | Recommended Tool on Pi |
| --- | --- | --- |
| **CNC Controller Bridge** | `http://workbee-pi.local:8080` | Lightweight FastAPI / Node bridge exposing `/api/status` and `/api/gcode` (proxies to Duet RRF HTTP API or GRBL serial `/dev/ttyUSB0`) |
| **CAM 1 (Bed Overview)** | `http://workbee-pi.local:8081/?action=stream` | `ustreamer --device=/dev/video0 --format=MJPEG --resolution=1280x720 --fps=20 --host=0.0.0.0 --port=8081` |
| **CAM 2 (Toolhead)** | `http://workbee-pi.local:8082/?action=stream` | `ustreamer --device=/dev/video2 --format=MJPEG --resolution=1280x720 --fps=25 --host=0.0.0.0 --port=8082` |

> **Tip — Stable Linux Camera Device Names:** USB ports can swap `/dev/video0` and `/dev/video2` on reboot. Always point `ustreamer` at `/dev/v4l/by-id/<camera-id>` or `/dev/v4l/by-path/<usb-port-path>` in your `systemd` unit files so CAM 1 and CAM 2 never swap!

---

## 4. Things to Keep in Mind Before Cutting Aluminum

1. **Dry-run in air first:** On any newly exported `.nc` file, zero Z **25 mm above the stock** (or remove the endmill) and verify rapid heights (`Z15`), ramp entries, and travel bounds before cutting metal.
2. **Test VFD + USB stability under load:** Spin the 2.2 kW spindle from 8,000 → 24,000 RPM while watching **both camera streams and the controller status** for 5 minutes. If either camera freezes or serial drops when the VFD starts, add ferrites, verify single-point spindle shield grounding, and separate cables before running a real job.
3. **Never rely on browser E-STOP:** The red E-STOP button in **CNC Control** sends `M112` over the network, which cannot stop a runaway machine if Wi-Fi drops or the Pi hangs. Keep the physical mushroom E-STOP within arm's reach of the WorkBee at all times.
4. **Workholding for Mobula plates:** Use toe clamps, blue-tape + CA glue, or fixture screws outside the outer contour—and verify **Holding Tabs** (e.g., 4 tabs, 8 mm wide × 2.5 mm tall) are enabled in CNC Slice before cutting through an aluminum plate.

---

## 7. Raspberry Pi Bridge HTTP API (Used by "Send to Machine" & Live Check)

CNC Slice probes and uploads directly to the Pi URL configured in **Control → Pi & Cameras Setup** (default `http://workbee-pi.local:8080`):

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/status` | `GET` | Online check (turns **Send to Machine** green). Returns `{ online: true, state: "IDLE", controller: "WorkBee Duet", supportsSdUpload: true }`. |
| `/api/probe` | `GET` | Live touch-probe continuity sensor for the pre-probe **Safety Tap-Test**. Returns `{ triggered: true \| false, value?: 0..1000 }` (or GRBL pin string `{ pins: "P" }`). |
| `/api/jobs/upload` | `POST` | Receives `{ filename, gcode, target: "controller-sd" \| "pi-stream", meta }`. In `controller-sd` mode the Pi forwards the file straight to the CNC controller's SD card (`/gcodes/`) so cuts run reliably without USB/Wi-Fi streaming risk; in `pi-stream` mode it stores the file on Pi disk for local USB streaming. |
| `/api/jobs/start` | `POST` | Starts a queued job `{ filename, target }` when clicked in the **Control** tab. |
| `/api/gcode` | `POST` | Sends a single jog/probe/MDI command `{ command }`. |

> **Direct Duet RRF Fallback:** If you point CNC Slice directly at a **WorkBee Duet 2/3 Ethernet/Wi-Fi IP**, CNC Slice automatically falls back to RepRapFirmware's native `GET /rr_status?type=2`, `POST /rr_upload?name=0:/gcodes/<filename>`, and `M32` start commands with zero extra software required!
