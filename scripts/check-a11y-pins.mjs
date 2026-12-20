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

const checkboxLabels = ['Calibrated', 'Updated']
for (const label of checkboxLabels) {
  const pattern = new RegExp(`<Checkbox id="${label.toLowerCase()}" aria-label="${label}"`)
  if (!pattern.test(source)) {
    console.error(`FAIL ${label} checkbox lacks an explicit accessible name`)
    failed = true
  } else {
    console.log(`PASS ${label} checkbox has an explicit accessible name`)
  }
}

const totalPins = expectedFields.length + checkboxLabels.length
if (failed) process.exit(1)
console.log(`${totalPins}/${totalPins} accessibility pins passed`)
