import { readFileSync } from 'node:fs'

const viteConfig = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8')
let failed = false

function pin(name, pass) {
  if (pass) {
    console.log(`PASS ${name}`)
  } else {
    console.error(`FAIL ${name}`)
    failed = true
  }
}

pin('meta CSP uses head-prepend injection', /Content-Security-Policy[\s\S]*?injectTo: 'head-prepend'/.test(viteConfig))
pin('build identity uses head-prepend injection', /build-commit[\s\S]*?injectTo: 'head-prepend'/.test(viteConfig))
pin('dirty guard ignores only vite config evaluation artifacts', /vite\\\.config\\\.\[cm\]\?\[jt\]s\\\.timestamp-/.test(viteConfig))
pin('dirty guard does not broadly hide every timestamp-like path', !/includes\('\.timestamp-'\)/.test(viteConfig))
pin('connect-src is derived from the configured API deployment', /process\.env\.VITE_API_BASE_URL/.test(viteConfig) && /loadEnv\(mode, process\.cwd\(\), 'VITE_'\)/.test(viteConfig) && /new URL\(configuredApiBaseUrl\)/.test(viteConfig))
pin('default Render backend remains in connect-src', /https:\/\/myarchives-backend\.onrender\.com/.test(viteConfig))

if (failed) process.exit(1)
console.log('6/6 security-policy pins passed')
