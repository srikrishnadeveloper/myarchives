import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const boundarySource = readFileSync(new URL('../src/components/ErrorBoundary.tsx', import.meta.url), 'utf8')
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


const scrollPins = [
  ['request payload preview', /max-h-\[330px\] overflow-auto whitespace-pre-wrap[^>]*tabIndex=\{0\}[^>]*aria-label="Request payload preview"/],
  ['inspection detail', /max-h-64 overflow-auto whitespace-pre-wrap[^>]*tabIndex=\{0\}[^>]*aria-label="Archive inspection payload"/],
]
for (const [name, pattern] of scrollPins) {
  if (!pattern.test(source)) {
    console.error(`FAIL ${name} scroll region is not keyboard-focusable and named`)
    failed = true
  } else {
    console.log(`PASS ${name} scroll region is keyboard-focusable and named`)
  }
}

if (!/flex flex-wrap items-center justify-between gap-3 border-b/.test(source)) {
  console.error('FAIL composer header cannot wrap on narrow screens')
  failed = true
} else {
  console.log('PASS composer header can wrap on narrow screens')
}

if (!/flex min-w-0 flex-col gap-5/.test(source) || !/flex min-h-\[620px\] min-w-0 flex-col/.test(source)) {
  console.error('FAIL primary grid columns do not permit narrow shrinkage')
  failed = true
} else {
  console.log('PASS primary grid columns can shrink on narrow screens')
}

if (!/const inputClass = '[^']*min-w-0/.test(source)) {
  console.error('FAIL form inputs do not override intrinsic minimum width')
  failed = true
} else {
  console.log('PASS form inputs can shrink inside narrow grids')
}

if (!/grid grid-cols-1 min-\[380px\]:grid-cols-\[1fr_118px\]/.test(source)) {
  console.error('FAIL narrow reading/unit grid does not stack below 380px')
  failed = true
} else {
  console.log('PASS narrow reading/unit grid stacks below 380px')
}

if (!/return \(\s*<main className="min-h-screen/.test(boundarySource) || !/<\/main>/.test(boundarySource)) {
  console.error('FAIL boundary fallback does not preserve a main landmark')
  failed = true
} else {
  console.log('PASS boundary fallback preserves a main landmark')
}

if (!/font-mono break-all">\{this\.state\.message\}/.test(boundarySource) || !/text-\[#52665f\] mb-6 font-mono/.test(boundarySource)) {
  console.error('FAIL boundary diagnostic text does not meet small-text contrast requirements')
  failed = true
} else {
  console.log('PASS boundary diagnostic text meets small-text contrast requirements')
}

if (/Nothing was lost/.test(boundarySource)) {
  console.error('FAIL boundary overclaims submission durability')
  failed = true
} else {
  console.log('PASS boundary avoids overclaiming submission durability')
}

const totalPins = expectedFields.length + checkboxLabels.length + scrollPins.length + 7
if (failed) process.exit(1)
console.log(`${totalPins}/${totalPins} accessibility pins passed`)
