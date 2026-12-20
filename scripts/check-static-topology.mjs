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

if (failed) process.exit(1)
console.log('3/3 static-topology pins passed')
