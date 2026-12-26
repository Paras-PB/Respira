# Respira

[Production website](https://respira-beta-rouge.vercel.app/summary) · [Settings and installed build](https://respira-beta-rouge.vercel.app/profile)

Respira is an experimental, browser-based respiratory journal. Its measurements have not been clinically validated. Do not use it to diagnose illness or make treatment decisions.

## Using the dashboard

- Choose **Explore demo** for generated records. Demo edits disappear on exit. The demo uses no sensors, location requests or personal records.
- In **Live tracker**, enter a cough manually or enable the microphone. Leaving the page or hiding the tab stops listening. The model runs locally and can fall back to a simpler detector. Neither method saves raw audio.
- **Chest scan** requires a compatible phone with motion sensors. A completed scan needs a stable signal before saving. Moving surfaces and vibrations can cause false readings.
- **Check-in** records symptom ratings, triggers and notes. **Trends & history** shows a calendar, session durations, recorded bouts, sleep patterns and opt-in air data. **Doctor Brief** prints a short summary and exports 30 days of daily CSV values.
- Choose a range on the dashboard or in Trends. Counts include manual entries. Bouts group coughs separated by at most eight seconds and belong to the date of the first cough. Recording time combines overlapping intervals and splits at local midnight. Current US AQI and priority alerts are independent of the range.
- A rate comparison requires at least 30 tracked minutes on each of three recent days and three earlier days within two weeks. The earlier rate must be positive. The experimental index under advanced details excludes chest scans. Correlation uses at least 10 matched days of hourly PM2.5 averages and tracked bout rates. These are application rules without clinical validation.

## Privacy and storage

Settings provides backup, restore and clear. JSON and CSV files are unencrypted. Records belong to the browser and origin where they were created. Export before switching browsers or domains. Demo and preview sites cannot see production data.

The app reads older v3 records and writes one revisioned snapshot after an edit. Writes use Web Locks on a secure origin. A conflicting edit in another tab pauses writes until reload. A failed replacement leaves the existing snapshot intact. Clearing records retains the profile and preferences.

To restore, choose **Import backup** and review the counts and excluded rows. If you have records or a customized profile, choose **Save recovery copy**, then **Verify saved copy** and select the downloaded `respira-recovery.json`. Respira checks the file locally. **Replace records** becomes available when the copy matches your current data. Keep the recovery file private. You can import it later to undo the replacement.

Use the browser install menu or Add to Home Screen after the first online visit. Only the app shell and local assets are cached for offline use. The first model load and air quality requests require a connection. Reopen all tabs to activate a waiting update.

## Run locally

Use Node 24 and run these commands from the repository root.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run preview
```

For continuous development use `npm run dev`. After building, run the Chromium checks with the following commands.

```sh
npm install --prefix e2e --no-audit --no-fund
node e2e/node_modules/playwright/cli.js install chromium
node e2e/smoke.mjs
```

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
- Data is stored only in the browser's `localStorage` on the user's device. External data requests are air-quality/geocoding lookups (Open-Meteo, BigDataCloud) when the user requests them, and the model file downloads above.
- **Not a medical device:** Respira is an educational/hackathon prototype and does not diagnose or treat any medical condition.

---

## Inspiration & Credits

- Clinical workflow and patient-reported check-in concepts were inspired by Stanford's open-source [CS342/2025-CoughSync](https://github.com/CS342/2025-CoughSync) project.
- All code in this repository was written fresh for **Respira**.
