import { homedir } from 'node:os'
import { join } from 'node:path'

/** Where vibe-hub keeps its own files (settings, paired phones, log). Never inside a project. */
export function dataPaths(home = homedir()) {
  const dir = join(home, '.vibehub')
  return { dir, config: join(dir, 'config.json'), phones: join(dir, 'phones.json'), links: join(dir, 'links.json'), tryMarks: join(dir, 'try-marks.json'), log: join(dir, 'hub.log'), pairPage: join(dir, 'pair.html') }
}
