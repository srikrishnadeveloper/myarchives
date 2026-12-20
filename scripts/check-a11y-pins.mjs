import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const errorParagraphs = [...source.matchAll(/\{errors\.([A-Za-z_][\w]*) && <p([^>]*)>/g)]
const expectedFields = ['number', 'unit', 'source', 'location', 'device_id', 'battery_level']
let failed = false

if (errorParagraphs.length !== expectedFields.length) {
  console.error(`FAIL expected ${expectedFields.length} composer error paragraphs, found ${errorParagraphs.length}`)
  failed = true
}

for (const field of expectedFields) {
  const match = errorParagraphs.find(([, name]) => name === field)
  if (!match) {
    console.error(`FAIL missing composer error paragraph for ${field}`)
    failed = true
    continue
  }
  if (!/\brole="alert"/.test(match[2])) {
    console.error(`FAIL composer error paragraph for ${field} is not announced with role="alert"`)
    failed = true
  } else {
    console.log(`PASS ${field} validation error is announced`)
  }
}

if (failed) process.exit(1)
console.log(`${expectedFields.length}/${expectedFields.length} validation-announcement pins passed`)
