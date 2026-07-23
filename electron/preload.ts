import { contextBridge, ipcRenderer } from 'electron'
import type { AnalysisUpdate, EngineActionResult, EngineConfig, EngineMoveResult, EnginePositionRequest, EngineStatusSnapshot } from './engine/types'

contextBridge.exposeInMainWorld('tenuki', {
  openSgf: () => ipcRenderer.invoke('file:open-sgf') as Promise<{ filePath: string; content: string } | null>,
  saveSgf: (content: string, suggestedName: string) =>
    ipcRenderer.invoke('file:save-sgf', content, suggestedName) as Promise<string | null>,
  getEngineConfig: () => ipcRenderer.invoke('engine:get-config') as Promise<EngineConfig>,
  saveEngineConfig: (config: EngineConfig) => ipcRenderer.invoke('engine:save-config', config) as Promise<EngineConfig>,
  getEngineStatus: () => ipcRenderer.invoke('engine:get-status') as Promise<EngineStatusSnapshot>,
  connectEngine: (config: EngineConfig) => ipcRenderer.invoke('engine:connect', config) as Promise<EngineStatusSnapshot>,
  disconnectEngine: () => ipcRenderer.invoke('engine:disconnect') as Promise<EngineActionResult>,
  generateEngineMove: (position: EnginePositionRequest, color: 'black' | 'white', thinkTimeMs: number) =>
    ipcRenderer.invoke('engine:generate-move', position, color, thinkTimeMs) as Promise<EngineMoveResult>,
  analyzePosition: (position: EnginePositionRequest, requestId: string) =>
    ipcRenderer.invoke('engine:analyze', position, requestId) as Promise<EngineActionResult>,
  stopAnalysis: () => ipcRenderer.invoke('engine:stop-analysis') as Promise<EngineActionResult>,
  chooseEngineExecutable: () => ipcRenderer.invoke('engine:choose-executable') as Promise<string | null>,
  chooseNetworkFile: () => ipcRenderer.invoke('engine:choose-network') as Promise<string | null>,
  findEngineExecutables: () => ipcRenderer.invoke('engine:find-executables') as Promise<string[]>,
  onEngineStatus: (callback: (status: EngineStatusSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: EngineStatusSnapshot) => callback(status)
    ipcRenderer.on('engine:status', listener)
    return () => ipcRenderer.removeListener('engine:status', listener)
  },
  onEngineAnalysis: (callback: (update: AnalysisUpdate) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, update: AnalysisUpdate) => callback(update)
    ipcRenderer.on('engine:analysis', listener)
    return () => ipcRenderer.removeListener('engine:analysis', listener)
  },
})
