# FLYBY — Browser 3D Flight Simulator

> **Live Demo:** `[Live Deployment URL — Coming Soon]`
> **Demo Capture:** `![FLYBY Gameplay Preview](path/to/flyby-demo.gif)`

**FLYBY** is a Three.js and TypeScript browser flight simulator featuring the fictional **AUREL Aerospace FX-01 "Wraith"** multirole fighter operating across the **CVX-01 ATLAS** aircraft carrier and three coastal/inland airfields (`AUREL`, `KSTRL`, `HRBR`).

---

## Architecture Highlights

- **Fixed-Timestep Flight Physics & Propulsion (`src/physics/`, `src/core/`)**
  - Decoupled fixed-step `PhysicsEngine` integrating 6-DOF aerodynamics (`FlightModel`, `FlightForces`) with ISA standard atmosphere (`Atmosphere`) and smooth subsonic, transonic, and supersonic wave-drag transitions up to Mach 2.
  - Turbine spool dynamics (`IDLE` / `MIL` / `AB`), manual afterburner engagement, fuel burn, carrier/runway gear contact and rollover protection (`GroundHandling`), and ocean crash/submersion physics.
- **Dynamic World & Time-of-Day Lighting (`src/world/`)**
  - Custom GLSL ocean surface shader (`Ocean.ts`) synchronized with wave height sampling, sky gradient dome, multi-layer procedural clouds, dynamic underwater fog transition, carrier deck geometry (`CVX-01`), and three procedural land airfields (`AirfieldManager`, `AirfieldRenderer`).
  - Live `DAY` / `SUNSET` / `NIGHT` lighting presets (`timeOfDay.ts`) plus `localStorage`-backed visual and audio settings accessible from the live-orbit Main Menu (`MainMenu.ts`) and quick bar (`T`).
- **Glass Cockpit HUD, Avionics & ILS Guidance (`src/ui/`, `src/avionics/`, `src/radar/`, `src/stealth/`)**
  - Responsive glass cockpit primary flight display (`FlightHud.ts`) with moving airspeed, altitude, and heading tapes, attitude ladder, VSI, Mach regime readout, propulsion gauges, stealth indicator, and cockpit ILS localizer / 3° glideslope diamond cue within 6 NM (`ApproachGuidance.ts`).
  - Five-page Multifunction Display (`AvionicsMfd.ts`), range/mode-switchable tactical radar (`RadarHud.ts`, `SurfaceBeacons.ts`), stealth signature attenuation (`StealthSystem.ts`), and regional AI flight traffic (`src/traffic/`).
- **Missions, Flight School & Debrief Telemetry (`src/missions/`, `src/flight-school/`, `src/progression/`)**
  - Interactive mission sorties (`MissionManager.ts`), step-guided Flight School lessons (`TutorialController.ts`), persistent pilot XP/rank progression (`ProgressionManager.ts`), procedural Web Audio synthesis (`FlightAudio.ts`), and a 2 Hz bounded `FlightRecorder` rendering dual-trace Altitude & Airspeed inline SVG debrief charts inside `MissionPanel.ts`.
- **Automated Verification (`tests/e2e/`, `*.test.ts`)**
  - Vitest unit test suite covering aerodynamics, ground handling, atmosphere, radar, avionics, missions, approach guidance, and flight telemetry recording.
  - Playwright Chromium end-to-end suite verifying WebGL rendering, HUD telemetry updates, Main Menu & visual settings, responsive layout (`1280×720` and `390×844`), and dev-only gating of `window.__FLYBY_QA__`.

---

## Controls

| Action | Keys |
| --- | --- |
| Pitch Down / Up | `W` / `S` |
| Roll Left / Right | `A` / `D` |
| Yaw / Nose-Wheel Steer Left / Right | `Q` / `E` |
| Throttle Up | `Shift` or `↑` |
| Throttle Down | `X` or `↓` |
| Afterburner Request (at high throttle) | `B` |
| Toggle Chase / Free Orbit Camera | `V` |
| Toggle Stealth Mode | `G` |
| Cycle Radar Range / Orientation | `R` / `H` |
| Switch MFD Pages / Cycle MFD / Next Waypoint | `1`–`5` / `M` / `N` |
| Cycle Time of Day (`DAY` / `SUNSET` / `NIGHT`) | `T` |
| Flight School / Missions Terminal / Legacy Controls | `F1` / `F2` / `F3` / `Tab` |
| Restart Flight / Return to Main Menu | `Backspace` / `Esc` |

Free camera mouse controls: left-drag to orbit, right-drag to pan, scroll wheel to zoom, double-click to return to chase view.

---

## Local Development & Testing

```bash
npm install
npm run dev          # Starts Vite dev server at http://127.0.0.1:5173/
npm run typecheck    # Runs TypeScript type checking (tsc --noEmit)
npm test             # Runs Vitest unit test suite
npm run build        # Runs typecheck and builds production bundle into dist/
npm run test:e2e     # Runs Playwright Chromium E2E test suite
npm run test:e2e:headed
```

_Note on Windows PowerShell: run `npm.cmd` and `npx.cmd` if script execution policy blocks `.ps1` shims._
