# MyArchives sensor intake

Frontend for the Archives telemetry system: validate, submit and inspect timestamped numerical measurements with device metadata. It pairs with [myarchivesbackend](https://github.com/srikrishnadeveloper/myarchivesbackend).

## Stack

- React 18 + TypeScript + Vite
- Tailwind CSS + shadcn/ui
- React Hook Form validation
- REST API integration with a live archive feed

## Run locally

```bash
npm install
npm run dev
npm run build
npm run lint
```

By default the frontend targets the deployed Render backend. For a same-origin backend deployment build with:

```bash
VITE_API_BASE_URL=same-origin npm run build
```

For an explicit credential-free review build use:

```bash
VITE_API_BASE_URL=same-origin VITE_ARCHIVE_DEMO=true npm run build
```

`VITE_ARCHIVE_DEMO=true` only labels the interface; it does not fabricate data in the frontend. Demo records come from the backend when the backend is started with `ARCHIVE_DEMO=true`.

Static hosting fallback: when the API cannot be reached — or the build is made with `VITE_API_BASE_URL=local-only` — the interface explicitly switches into a browser-local telemetry store. The fallback keeps create, inspect, edit and delete usable for review while labeling the storage boundary as localStorage rather than pretending the Express API is online. Builds served on `.vercel.app` use this static browser-local mode automatically. The canonical Appwrite static deployment still probes the configured API first so it can surface transport-degraded backend truth when reachable; if that probe fails, the same explicit browser-local fallback applies.

Transport-degraded API mode is different from browser-local fallback: when the Express API is reachable but production archive storage is not, list/detail reads may be labeled `demo:true` + `degraded:true`. The interface then becomes explicitly read-only. Inspection remains available for the exact fallback records, while composer inputs are read-only and create/update/delete controls are disabled because the backend correctly fails writes closed instead of accepting non-persistent telemetry.

## Features

- Required numeric measurement validation
- Source, location, unit, device and battery metadata
- Backend health monitoring with latency and explicit demo/static-boundary visibility
- Transport-degraded read-only mode with inspectable fallback evidence, non-mutable composer controls and fail-closed writes
- Browser-local static fallback preserving create, inspect, edit and delete workflows when no API is reachable
- Live `GET /api/archives` ledger with calibrated/battery statistics
- Create, inspect, edit/update and delete archive records through the real API
- Outgoing JSON payload frame with a deterministic checksum
- Per-record `GET /api/archives/:id` detail inspector inside the interface
- Responsive telemetry-console desktop/mobile layout

## License

MIT
