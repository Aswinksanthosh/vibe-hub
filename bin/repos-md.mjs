// Rewrites docs/REPOS-TO-TRY.md from src/trylist-data.json (the same list the Hub's Reference > Try page shows).
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reposMarkdown } from '../src/trylist.mjs'

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'REPOS-TO-TRY.md')
writeFileSync(file, reposMarkdown())
console.log(`Wrote ${file}`)
