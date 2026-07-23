import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { LeelaProcess } from './engine/leelaProcess'
import type { EngineConfig, EnginePositionRequest } from './engine/types'
import { loadEngineConfig, saveEngineConfig } from './settings'

app.setName('Tenuki')

const isDev = !app.isPackaged
const engine = new LeelaProcess()
let mainWindow: BrowserWindow | undefined

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1080,
    minHeight: 720,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#f5f3ee',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDev) {
    void window.loadURL('http://localhost:5173')
  } else {
    void window.loadURL(pathToFileURL(path.join(__dirname, '../dist/index.html')).toString())
  }
  mainWindow = window
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = undefined
  })
}

app.whenReady().then(() => {
  engine.onStatus((status) => mainWindow?.webContents.send('engine:status', status))
  engine.onAnalysis((update) => mainWindow?.webContents.send('engine:analysis', update))

  ipcMain.handle('file:open-sgf', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Open SGF game',
      properties: ['openFile'],
      filters: [{ name: 'Smart Game Format', extensions: ['sgf'] }],
    })

    if (result.canceled || !result.filePaths[0]) return null
    const filePath = result.filePaths[0]
    return { filePath, content: await fs.readFile(filePath, 'utf8') }
  })

  ipcMain.handle('file:save-sgf', async (_event, content: string, suggestedName: string) => {
    const result = await dialog.showSaveDialog({
      title: 'Save game',
      defaultPath: suggestedName.endsWith('.sgf') ? suggestedName : `${suggestedName}.sgf`,
      filters: [{ name: 'Smart Game Format', extensions: ['sgf'] }],
    })

    if (result.canceled || !result.filePath) return null
    await fs.writeFile(result.filePath, content, 'utf8')
    return result.filePath
  })

  ipcMain.handle('engine:get-config', () => loadEngineConfig())
  ipcMain.handle('engine:save-config', async (_event, config: EngineConfig) => {
    await saveEngineConfig(config)
    return config
  })
  ipcMain.handle('engine:get-status', () => engine.getStatus())
  ipcMain.handle('engine:connect', (_event, config: EngineConfig) => engine.connect(config))
  ipcMain.handle('engine:disconnect', () => engine.disconnect())
  ipcMain.handle('engine:generate-move', (_event, position: EnginePositionRequest, color: 'black' | 'white', thinkTimeMs: number) =>
    engine.generateMove(position, color, thinkTimeMs),
  )
  ipcMain.handle('engine:analyze', (_event, position: EnginePositionRequest, requestId: string) => engine.analyze(position, requestId))
  ipcMain.handle('engine:stop-analysis', () => engine.stopAnalysis())
  ipcMain.handle('engine:choose-executable', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Choose Leela Zero executable',
      properties: ['openFile'],
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })
  ipcMain.handle('engine:choose-network', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Choose Leela Zero network weights',
      properties: ['openFile'],
      filters: [{ name: 'Leela Zero network', extensions: ['gz', 'txt', 'weights'] }, { name: 'All files', extensions: ['*'] }],
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })
  ipcMain.handle('engine:find-executables', () => {
    const commonPaths = [
      '/opt/homebrew/bin/leelaz',
      '/opt/homebrew/bin/leela-zero',
      '/usr/local/bin/leelaz',
      '/usr/local/bin/leela-zero',
    ]
    return commonPaths.filter((candidate) => fsSync.existsSync(candidate))
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void engine.disconnect()
})
