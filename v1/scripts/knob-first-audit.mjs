// knob-first-audit.mjs — prints the T145 audit table (markdown) for the review.
import { auditKnobFirst } from '../src/canvas/lib/knob-first-audit.ts'

const rows = auditKnobFirst()
console.log('| # | path | knob | delta | return | leak | verdict |')
console.log('|---|---|---|---|---|---|---|')
rows.forEach((row, index) => {
  const verdict = Math.abs(row.delta) < 1e-4 ? 'FAIL no motion'
    : Math.abs(row.returned) > 1e-3 ? 'FAIL no return'
      : row.leak > 1e-6 ? 'WARN leak'
        : 'PASS'
  console.log(`| ${index + 1} | \`${row.path}\` | ${row.knob ? 'yes' : 'runtime only'} | ${row.delta.toFixed(4)} | ${row.returned.toFixed(4)} | ${row.leak.toExponential(1)} | ${verdict} |`)
})
const failures = rows.filter((row) => Math.abs(row.delta) < 1e-4 || Math.abs(row.returned) > 1e-3 || row.leak > 1e-6)
console.log(`\n${rows.length - failures.length}/${rows.length} pass, ${failures.length} findings`)
if (failures.length) console.log(failures.map((f) => f.path).join(', '))
process.exitCode = failures.some((f) => Math.abs(f.delta) < 1e-4) ? 1 : 0
