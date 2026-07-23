/// <reference types="vite/client" />

import type { AnalysisUpdate, EngineActionResult, EngineConfig, EngineMoveResult, EnginePositionRequest, EngineStatusSnapshot } from './features/engine/types'

declare global {
  interface Window {
    tenuki?: {
      openSgf: () => Promise<{ filePath: string; content: string } | null>
      saveSgf: (content: string, suggestedName: string) => Promise<string | null>
      getEngineConfig: () => Promise<EngineConfig>
      saveEngineConfig: (config: EngineConfig) => Promise<EngineConfig>
      getEngineStatus: () => Promise<EngineStatusSnapshot>
      connectEngine: (config: EngineConfig) => Promise<EngineStatusSnapshot>
      disconnectEngine: () => Promise<EngineActionResult>
      generateEngineMove: (position: EnginePositionRequest, color: 'black' | 'white', thinkTimeMs: number) => Promise<EngineMoveResult>
      analyzePosition: (position: EnginePositionRequest, requestId: string) => Promise<EngineActionResult>
      stopAnalysis: () => Promise<EngineActionResult>
      chooseEngineExecutable: () => Promise<string | null>
      chooseNetworkFile: () => Promise<string | null>
      findEngineExecutables: () => Promise<string[]>
      onEngineStatus: (callback: (status: EngineStatusSnapshot) => void) => () => void
      onEngineAnalysis: (callback: (update: AnalysisUpdate) => void) => () => void
    }
  }
}
