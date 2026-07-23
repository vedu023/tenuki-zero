export type EngineStatus = 'not-configured' | 'starting' | 'ready' | 'thinking' | 'analyzing' | 'error'

export interface EngineConfig {
  executablePath: string
  executablePath9: string
  networkPath: string
  networkPath9: string
  defaultThinkTimeMs: number
  defaultVisits: number
  useCpuOnly: boolean
}

export interface EngineStatusSnapshot {
  status: EngineStatus
  message: string
  name?: string
  version?: string
  analysisAvailable?: boolean
}

export interface EnginePositionRequest {
  size: number
  komi: number
  moves: Array<{ player: 'black' | 'white'; move: string }>
}

export interface CandidateMove {
  move: string
  visits: number
  winrate: number
  policy: number
  pv: string[]
}

export interface AnalysisUpdate {
  requestId: string
  candidates: CandidateMove[]
}

export interface EngineActionResult {
  ok: boolean
  message: string
}

export interface EngineMoveResult extends EngineActionResult {
  move?: string
}
