import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
let failed = false

function pin(name, pass) {
  if (pass) {
    console.log(`PASS ${name}`)
  } else {
    console.error(`FAIL ${name}`)
    failed = true
  }
}

pin('submit latch is synchronous before archive writes', /if \(submitInFlight\.current\) return\s+submitInFlight\.current = true/.test(source))
pin('submit latch resets in finally', /finally \{\s+submitInFlight\.current = false/.test(source))
pin('delete latch is keyed per archive id', /deleteInFlight\.current\.has\(id\)\) return\s+deleteInFlight\.current\.add\(id\)/.test(source))
pin('delete visual pending state is keyed per archive id', /useState<Set<string>>\(\(\) => new Set\(\)\)/.test(source) && (source.match(/deletingIds\.has\(archive\.id\)/g) || []).length >= 3)
pin('delete visual state cannot be cleared by a different overlapping delete', /setDeletingIds\(previous => \{\s+const next = new Set\(previous\)\s+next\.delete\(id\)\s+return next\s+\}\)/.test(source))

if (failed) process.exit(1)
console.log('5/5 mutation-latch pins passed')
