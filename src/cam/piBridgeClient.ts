/**
 * Client for communicating with the Raspberry Pi CNC Bridge (and optional direct Duet RRF fallback).
 *
 * Supported Pi Bridge HTTP endpoints:
 * - GET  <url>/api/status           -> { online, state, controller, supportsSdUpload, mcs, wcs }
 * - POST <url>/api/jobs/upload      -> JSON { filename, gcode, target: 'controller-sd' | 'pi-stream', meta }
 * - POST <url>/api/jobs/start       -> JSON { filename, target }
 * - POST <url>/api/gcode            -> JSON { command }
 *
 * Direct Duet RepRapFirmware fallback (if user enters Duet WiFi/Ethernet IP directly):
 * - GET  <url>/rr_status?type=2     -> Duet JSON status (SD upload supported natively!)
 * - POST <url>/rr_upload?name=0:/gcodes/<filename> -> Direct upload to Duet onboard SD card
 */

export type TransferTarget = 'controller-sd' | 'pi-stream';

export interface PiConnectionConfig {
  mode: 'demo' | 'pi-live';
  controllerUrl: string;
  overviewCamUrl: string;
  toolheadCamUrl: string;
  showCrosshair: boolean;
  flipToolheadCam: boolean;
  defaultTransferTarget: TransferTarget;
}

export interface PiOnlineStatus {
  state: 'checking' | 'online' | 'offline';
  lastCheckedAt: number | null;
  protocol?: 'pi-bridge' | 'duet-rrf';
  machineState?: string;
  controllerName?: string;
  supportsSdUpload: boolean;
  latencyMs?: number;
  error?: string;
}

export interface MachineQueuedFile {
  id: string;
  filename: string;
  title: string;
  subtitle: string;
  toolSummary: string;
  estimatedTimeSec: number;
  lineCount: number;
  gcode: string;
  target: TransferTarget;
  destination: 'pi-live' | 'duet-sd' | 'virtual-demo';
  sentAt: number;
  status: 'ready' | 'running' | 'done';
}

export interface UploadFilePayload {
  filename: string;
  gcode: string;
  title: string;
  subtitle: string;
  toolSummary: string;
  estimatedTimeSec: number;
  lineCount: number;
}

export interface UploadResult {
  ok: boolean;
  destination: 'pi-live' | 'duet-sd';
  message: string;
  remotePath?: string;
}

export interface ProbePinReading {
  ok: boolean;
  triggered: boolean;
  rawValue?: number;
  source: 'pi-bridge' | 'duet-rrf' | 'unavailable';
  error?: string;
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return `http://${trimmed}`;
  return trimmed;
}

/**
 * Probes the configured Raspberry Pi CNC Bridge (and falls back to Duet RRF native status).
 * Fails fast cleanly within ~2.2s so the UI stays responsive when the machine is powered off.
 */
export async function probeMachineOnline(
  controllerUrl: string
): Promise<PiOnlineStatus> {
  const base = normalizeUrl(controllerUrl);
  const now = Date.now();
  if (!base) {
    return {
      state: 'offline',
      lastCheckedAt: now,
      supportsSdUpload: false,
      error: 'No Pi / controller URL configured',
    };
  }

  const t0 = performance.now();

  // 1. Try CNC Slice Raspberry Pi Bridge (/api/status)
  try {
    const res = await fetch(`${base}/api/status`, {
      method: 'GET',
      signal: AbortSignal.timeout(2200),
    });
    if (res.ok) {
      let data: Record<string, unknown> = {};
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // Non-JSON 200 OK still indicates reachable bridge
      }
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      return {
        state: 'online',
        lastCheckedAt: Date.now(),
        protocol: 'pi-bridge',
        machineState:
          typeof data.state === 'string' ? data.state.toUpperCase() : 'IDLE',
        controllerName:
          typeof data.controller === 'string'
            ? data.controller
            : 'Raspberry Pi CNC Bridge',
        supportsSdUpload:
          typeof data.supportsSdUpload === 'boolean'
            ? data.supportsSdUpload
            : true,
        latencyMs,
      };
    }
  } catch {
    // Fall through and try native Duet RRF status
  }

  // 2. Try native Duet RepRapFirmware HTTP API (/rr_status?type=2)
  try {
    const res = await fetch(`${base}/rr_status?type=2`, {
      method: 'GET',
      signal: AbortSignal.timeout(1800),
    });
    if (res.ok) {
      const data = (await res.json()) as Record<string, unknown>;
      if (typeof data.status === 'string') {
        const latencyMs = Math.max(1, Math.round(performance.now() - t0));
        const rrfStatusMap: Record<string, string> = {
          I: 'IDLE',
          P: 'RUNNING',
          S: 'HOLD',
          H: 'ESTOP',
          B: 'BUSY',
        };
        return {
          state: 'online',
          lastCheckedAt: Date.now(),
          protocol: 'duet-rrf',
          machineState: rrfStatusMap[data.status] ?? 'IDLE',
          controllerName:
            typeof data.name === 'string' && data.name.length > 0
              ? data.name
              : 'WorkBee Duet RRF',
          supportsSdUpload: true,
          latencyMs,
        };
      }
    }
  } catch {
    // Offline
  }

  return {
    state: 'offline',
    lastCheckedAt: Date.now(),
    supportsSdUpload: false,
    error: `Machine unreachable at ${base}`,
  };
}

/**
 * Uploads a single .nc file to the Raspberry Pi bridge (either for Pi live streaming
 * or for the Pi to offload directly onto the CNC controller's SD/internal storage),
 * or directly to a Duet RRF controller's SD card.
 */
export async function uploadFileToMachine(params: {
  controllerUrl: string;
  protocol?: 'pi-bridge' | 'duet-rrf';
  target: TransferTarget;
  file: UploadFilePayload;
}): Promise<UploadResult> {
  const { controllerUrl, protocol, target, file } = params;
  const base = normalizeUrl(controllerUrl);
  if (!base) {
    return {
      ok: false,
      destination: 'pi-live',
      message: 'No controller URL configured.',
    };
  }

  // Direct Duet RRF onboard SD card upload
  if (protocol === 'duet-rrf') {
    const remotePath = `0:/gcodes/${file.filename}`;
    const res = await fetch(
      `${base}/rr_upload?name=${encodeURIComponent(remotePath)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: file.gcode,
        signal: AbortSignal.timeout(20000),
      }
    );
    if (!res.ok) {
      throw new Error(`Duet SD upload failed (HTTP ${res.status})`);
    }
    return {
      ok: true,
      destination: 'duet-sd',
      remotePath,
      message: `Saved to Duet SD card (${remotePath})`,
    };
  }

  // Raspberry Pi CNC Bridge upload
  const res = await fetch(`${base}/api/jobs/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: file.filename,
      gcode: file.gcode,
      target, // 'controller-sd' tells Pi to offload to CNC SD/storage; 'pi-stream' saves to Pi job queue
      meta: {
        title: file.title,
        subtitle: file.subtitle,
        toolSummary: file.toolSummary,
        estimatedTimeSec: file.estimatedTimeSec,
        lineCount: file.lineCount,
      },
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    throw new Error(`Pi upload failed (HTTP ${res.status})`);
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // plain 200 OK
  }

  const savedToSd =
    target === 'controller-sd' &&
    data.storedOn !== 'pi-fallback';

  return {
    ok: true,
    destination: savedToSd ? 'duet-sd' : 'pi-live',
    remotePath:
      typeof data.path === 'string'
        ? data.path
        : savedToSd
        ? `0:/gcodes/${file.filename}`
        : `/jobs/${file.filename}`,
    message:
      typeof data.message === 'string'
        ? data.message
        : savedToSd
        ? `Offloaded via Pi to CNC SD storage (${file.filename})`
        : `Uploaded to Raspberry Pi queue (${file.filename})`,
  };
}

/**
 * Polls the live hardware touch-probe input pin on the Raspberry Pi bridge or Duet RRF controller
 * so the operator can perform a safe continuity tap-test before probing!
 *
 * Expected responses:
 * - Pi Bridge GET /api/probe (or /api/status):
 *     { triggered: boolean, value?: number }  OR  { probeTriggered: boolean }  OR  { pins: "P..." }
 * - Duet RRF GET /rr_status?type=2:
 *     sensors.probeValue >= 500 (RRF2) or sensors.probes[0].value[0] >= threshold (RRF3)
 */
export async function pollProbePinState(
  controllerUrl: string,
  protocol?: 'pi-bridge' | 'duet-rrf'
): Promise<ProbePinReading> {
  const base = normalizeUrl(controllerUrl);
  if (!base) {
    return { ok: false, triggered: false, source: 'unavailable', error: 'No URL' };
  }

  // Direct Duet RRF status probe reading
  if (protocol === 'duet-rrf') {
    try {
      const res = await fetch(`${base}/rr_status?type=2`, {
        method: 'GET',
        signal: AbortSignal.timeout(900),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Record<string, unknown>;
      const sensors = (data.sensors ?? {}) as Record<string, unknown>;

      // RRF2 style: sensors.probeValue (0..1000)
      if (typeof sensors.probeValue === 'number') {
        return {
          ok: true,
          triggered: sensors.probeValue >= 500,
          rawValue: sensors.probeValue,
          source: 'duet-rrf',
        };
      }
      // RRF3 style: sensors.probes[0].value[0] vs threshold
      if (Array.isArray(sensors.probes) && sensors.probes.length > 0) {
        const p0 = sensors.probes[0] as Record<string, unknown>;
        const threshold = typeof p0.threshold === 'number' ? p0.threshold : 500;
        const val = Array.isArray(p0.value) && typeof p0.value[0] === 'number'
          ? p0.value[0]
          : typeof p0.value === 'number'
          ? p0.value
          : 0;
        return {
          ok: true,
          triggered: val >= threshold,
          rawValue: val,
          source: 'duet-rrf',
        };
      }
      return {
        ok: false,
        triggered: false,
        source: 'unavailable',
        error: 'Duet response did not include probe sensor value',
      };
    } catch (err) {
      return {
        ok: false,
        triggered: false,
        source: 'unavailable',
        error: err instanceof Error ? err.message : 'Probe read failed',
      };
    }
  }

  // Raspberry Pi Bridge: try dedicated /api/probe first, fall back to /api/status
  for (const endpoint of ['/api/probe', '/api/status']) {
    try {
      const res = await fetch(`${base}${endpoint}`, {
        method: 'GET',
        signal: AbortSignal.timeout(900),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as Record<string, unknown>;
      if (typeof data.triggered === 'boolean') {
        return {
          ok: true,
          triggered: data.triggered,
          rawValue: typeof data.value === 'number' ? data.value : data.triggered ? 1 : 0,
          source: 'pi-bridge',
        };
      }
      if (typeof data.probeTriggered === 'boolean') {
        return {
          ok: true,
          triggered: data.probeTriggered,
          rawValue: data.probeTriggered ? 1 : 0,
          source: 'pi-bridge',
        };
      }
      if (typeof data.probe === 'boolean' || typeof data.probe === 'number') {
        const trig = Boolean(data.probe);
        return {
          ok: true,
          triggered: trig,
          rawValue: typeof data.probe === 'number' ? data.probe : trig ? 1 : 0,
          source: 'pi-bridge',
        };
      }
      if (typeof data.pins === 'string') {
        const trig = data.pins.toUpperCase().includes('P');
        return {
          ok: true,
          triggered: trig,
          rawValue: trig ? 1 : 0,
          source: 'pi-bridge',
        };
      }
    } catch {
      // Try next endpoint
    }
  }

  return {
    ok: false,
    triggered: false,
    source: 'unavailable',
    error: 'Pi bridge did not return live probe pin state',
  };
}
