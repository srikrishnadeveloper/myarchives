import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const declaration = source.match(/const STATIC_BROWSER_LOCAL = ([^\n]+)/)
let failed = false

if (!declaration) {
  console.error('FAIL STATIC_BROWSER_LOCAL declaration missing')
  process.exit(1)
}

if (declaration[1].includes('appwrite.network')) {
  console.error('FAIL Appwrite static host bypasses the configured backend before health probing')
  failed = true
} else {
  console.log('PASS Appwrite static host can probe the configured backend before fallback')
}

if (!declaration[1].includes("configuredApiBaseUrl === 'local-only'")) {
  console.error('FAIL explicit local-only build escape hatch missing')
  failed = true
} else {
  console.log('PASS explicit local-only build escape hatch retained')
}

if (!source.includes("setHealthInfo({ status: 'browser-local fallback'")) {
  console.error('FAIL runtime health-failure browser-local fallback missing')
  failed = true
} else {
  console.log('PASS runtime health-failure browser-local fallback retained')
}


if (/setInterval\s*\(/.test(source)) {
  console.error('FAIL health probing must not run on a recurring interval')
  failed = true
} else {
  console.log('PASS health probing has no recurring interval')
}

if (!source.includes('void checkBackendHealth()\n    // eslint-disable-next-line react-hooks/exhaustive-deps')) {
  console.error('FAIL exactly one initial automatic health probe is not pinned')
  failed = true
} else {
  console.log('PASS initial automatic health probe retained')
}

if (!source.includes("backendStatus === 'local' && (") || !source.includes('Retry API')) {
  console.error('FAIL user-directed retry control missing from runtime fallback')
  failed = true
} else {
  console.log('PASS runtime fallback exposes user-directed API retry')
}

if (!/if \(healthCheckInFlight\.current\) return\s+healthCheckInFlight\.current = true/.test(source)) {
  console.error('FAIL health retry can overlap itself')
  failed = true
} else {
  console.log('PASS health retry is synchronously non-overlapping')
}

if (!source.includes("void loadArchives('online')")) {
  console.error('FAIL successful retry can keep feeding stale local data after API recovery')
  failed = true
} else {
  console.log('PASS successful retry reloads remote archive evidence')
}

if (/onClick=\{loadArchives\}/.test(source)) {
  console.error('FAIL ledger refresh passes the click event as a status override')
  failed = true
} else {
  console.log('PASS ledger refresh cannot mistake a click event for backend status')
}

if (failed) process.exit(1)
console.log('9/9 static-topology pins passed')
