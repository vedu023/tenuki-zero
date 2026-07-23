import { app } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { EngineConfig } from './engine/types'

const defaults: EngineConfig = {
  executablePath: '',
  executablePath9: '',
  networkPath: '',
  networkPath9: '',
  defaultThinkTimeMs: 5000,
  defaultVisits: 0,
  useCpuOnly: true,
}

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json')
}

export async function loadEngineConfig() {
  try {
    const value = JSON.parse(await fs.readFile(settingsPath(), 'utf8')) as Partial<EngineConfig>
    return { ...defaults, ...value }
  } catch {
    return defaults
  }
}

export async function saveEngineConfig(config: EngineConfig) {
  await fs.mkdir(path.dirname(settingsPath()), { recursive: true })
  await fs.writeFile(settingsPath(), `${JSON.stringify(config, null, 2)}\n`, 'utf8')
}
