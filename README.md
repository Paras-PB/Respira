# Respira

**On-device respiratory monitoring prototype: cough bout tracking, air-quality context, and a 1-page doctor visit brief.**

> **Accuracy status:** cough counting, chest-scan heart/breathing rates, HRV, the Flare-Up Score and the PM2.5 correlation have **not yet been validated** against reference measurements. They are labelled "Experimental — not validated" in the app. See [Accuracy validation](#accuracy-validation) for the test protocol and current (empty) results.

Built as a cross-platform web app so patients and judges can run it directly in any modern browser — no Mac, Xcode, or app-store install required.

---

## Key Features

- **Flare-Up Early Warning Score (0–100, experimental — not validated):** Combines 3-day cough bout acceleration, nocturnal cough share, PM2.5 air quality, and recent symptom check-ins with automatic red-flag alerts. Stale data expires (AQI: today only, vitals: 3 days, check-ins: 14 days) and empty data shows "Not enough data yet" instead of a fake low-risk score.
- **On-Device Live Acoustic Monitor (MediaPipe YAMNet ML):**
  - Runs Google’s pre-trained **YAMNet** model (521 AudioSet classes) locally in WebAssembly inside the browser — zero raw audio ever leaves the device.
  - Detects **Cough**, **Throat Clear**, **Sneeze / Sniff**, **Wheeze / Gasp**, and **Speech / Ambient**. Raw AudioSet predictions and other technical telemetry are hidden behind an **Advanced details** toggle (off by default).
  - Configurable **confidence threshold** and **debounce cooldown** (prevents overlapping-window double counting). Optional burst assist is off by default so the threshold is honest.
  - **Cough bout clustering** (groups coughs within 8 seconds into bouts), manual add/undo/delete for wrong detections, and **tracking-session recording** so counts come with a rate (coughs per tracked hour).
  - **Real-only local readings** — zero fake or pre-seeded cough events; includes an automatic offline spectral fallback if the ML CDN is unreachable.
  - Tracking runs only while the Live Tracker tab is open and listening. There is **no background tracking**.
- **SCG + GCG Cardio-Wave Scan (Seismocardiography + Gyrocardiography):**
  - Uses your smartphone’s 3-axis accelerometer **and** gyroscope (`DeviceMotionEvent`) resting flat on the sternum — **no camera, no lighting needed, works in complete darkness**.
  - Extracts **AO (Aortic Valve Opening)** cardiac vibrations + rotational recoil with **zero-phase Butterworth bandpass filtering**, dual **DFT + Autocorrelation** HR consensus, **Systole → Diastole ensemble beat template**, **beat-to-beat IBI distribution**, **HRV (`RMSSD` & `SDNN`)**, and **chest-wall tilt breathing rate (RPM)**.
  - Includes **30s / 60s scan modes**, **Screen Wake Lock**, iOS Safari permission handling, 3-second countdown, flatness & motion-artifact gates, spoken voice guidance (on by default, toggleable), beat beep (off by default), and **CSV export**.
  - Feeds resting **Heart Rate (BPM)**, **Breathing Rate (RPM)**, **HRV (ms, experimental)** and **signal quality (experimental)** into the Flare-Up Score, red-flag alerts, and Doctor Brief.
- **Weekly Burden Check-In:** Structured quality-of-life survey (bout frequency, sleep disruption, daily task interference, energy, suspected triggers, medication adherence, and doctor notes).
- **Trends & Environmental Correlation (experimental — not validated):**
  - Hour-aligned daily chart, 7-day daytime vs. nighttime split, and 30-day **Cough Bouts vs. PM2.5** overlay, each with a text summary and a data table.
  - Air quality from [Open-Meteo](https://open-meteo.com/) (free, no API key): live snapshot plus 30 days of hourly history stored as daily averages; missing values stay missing. Pearson correlation is shown only with at least 10 paired days and is a coincidence check, not proof of cause.
  - **Location privacy:** GPS is requested only when the user taps it. Coordinates/city are sent to Open-Meteo and BigDataCloud for air quality; audio never leaves the device.
- **Profile, backup and safety:** editable profile (name, age, condition, sleep window, city), validated local storage, full JSON export/import backup, confirm-before-delete, error boundary, CSP/security headers, and a Vitest test suite (`npm test`).
- **Patient-friendly UI:** light/dark mode, minimum 12px text, keyboard focus outlines, reduced-motion support, first-run onboarding, one URL per tab (`/summary`, `/tracker`, `/vitals`, `/checkin`, `/trends`, `/report`, `/profile`).
- **1-Page Printable Doctor Brief (SOAP-style):** PDF-ready summary (`window.print()`) with dates, tracking coverage and experimental-score disclaimers, plus 30-day CSV export.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4
- **Charts & Icons:** Recharts, Lucide React
- **Audio & Storage:** Web Audio API (`AnalyserNode` FFT), `localStorage`
- **Environmental Data:** Open-Meteo Air Quality & Forecast APIs

---

## Run Locally

```bash
npm install
npm run dev
npm test
```

Build for production:

```bash
npm run build
npm run preview
```

---

## Accuracy Validation

No accuracy study has been run yet. Until the protocol below is completed and results are published here, every score in the app is experimental.

**Protocol**

1. **Cough counting:** record at least 5 sessions in realistic rooms; count real coughs by hand from the recording; compare with the app count. Report sensitivity, false positives per hour, and overall error rate.
2. **SCG heart rate:** compare against a pulse oximeter on at least 5 people, 3 scans each (30s and 60s). Report mean absolute error in BPM and the share of scans that produced a reading.
3. **Breathing rate:** compare against a manual 60-second breath count, same sessions. Report mean absolute error in breaths/min.
4. **HRV / Flare Score / PM2.5 correlation:** no reference standard yet; keep the "Experimental — not validated" label regardless of the results above.

**Results**

| Measurement | Reference | Sample | Error | Status |
| --- | --- | --- | --- | --- |
| Cough count | Hand-counted recording | — | — | Not yet measured |
| Heart rate (SCG) | Pulse oximeter | — | — | Not yet measured |
| Breathing rate | Manual 60s count | — | — | Not yet measured |
| HRV (RMSSD) | — | — | — | Not yet measured |
| Flare-Up Score | — | — | — | Not yet measured |

---

## Architecture Note & Disclaimer

- The live microphone monitor runs Google's **MediaPipe YAMNet** model on-device in WebAssembly (model/WASM files are downloaded from CDNs on first use), with an offline spectral heuristic fallback if the CDN is unreachable. Neither path has been accuracy-validated for cough counting.
- Data is stored only in the browser's `localStorage` on the user's device. The only network calls are air-quality/geocoding lookups (Open-Meteo, BigDataCloud) when the user requests them, and the model file downloads above.
- **Not a medical device:** Respira is an educational/hackathon prototype and does not diagnose or treat any medical condition.

---

## Inspiration & Credits

- Clinical workflow and patient-reported check-in concepts were inspired by Stanford's open-source [CS342/2025-CoughSync](https://github.com/CS342/2025-CoughSync) project.
- All code in this repository was written fresh for **Respira**.
