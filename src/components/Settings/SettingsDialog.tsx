import { Check, CircleAlert, Cpu, FolderOpen, LoaderCircle, LocateFixed, PlugZap, Unplug, X } from 'lucide-react'
import type { FormEvent } from 'react'
import type { EngineConfig, EngineStatusSnapshot } from '../../features/engine/types'

export type { EngineConfig } from '../../features/engine/types'

interface SettingsDialogProps {
  config: EngineConfig
  status: EngineStatusSnapshot
  onChange: (config: EngineConfig) => void
  onConnect: () => void
  onDisconnect: () => void
  onChooseExecutable: (size: 9 | 19) => void
  onChooseNetwork: (size: 9 | 19) => void
  onFindInstallations: () => Promise<string[]>
  onClose: () => void
}

export function SettingsDialog({ config, status, onChange, onConnect, onDisconnect, onChooseExecutable, onChooseNetwork, onFindInstallations, onClose }: SettingsDialogProps) {
  const busy = status.status === 'starting' || status.status === 'thinking' || status.status === 'analyzing'
  const connected = status.status === 'ready' || status.status === 'thinking' || status.status === 'analyzing'
  const feedbackKind = status.status === 'error' ? 'error' : connected ? 'success' : busy ? 'working' : 'idle'

  function submit(event: FormEvent) {
    event.preventDefault()
    onConnect()
  }

  async function findInstallation() {
    const paths = await onFindInstallations()
    if (paths[0]) onChange({ ...config, executablePath: paths[0] })
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" onMouseDown={(event) => event.stopPropagation()}>
        <header className="dialog-header">
          <div>
            <div className="eyebrow">ENGINE</div>
            <h2 id="settings-title">Leela Zero setup</h2>
          </div>
          <button className="icon-button" title="Close settings" aria-label="Close settings" onClick={onClose}><X size={18} /></button>
        </header>
        <form onSubmit={submit}>
          <label className="field-label" htmlFor="engine-path">19x19 Leela Zero executable</label>
          <div className="path-field">
            <Cpu size={16} />
            <input id="engine-path" value={config.executablePath} placeholder="/opt/homebrew/bin/leelaz" onChange={(event) => onChange({ ...config, executablePath: event.target.value })} />
            <button type="button" className="field-action" title="Choose 19x19 Leela Zero executable" aria-label="Choose 19x19 Leela Zero executable" onClick={() => onChooseExecutable(19)}><FolderOpen size={16} /></button>
          </div>
          <button type="button" className="path-helper" onClick={() => void findInstallation()}><LocateFixed size={13} />Find common macOS installs</button>

          <label className="field-label" htmlFor="engine-9-path">9x9 Leela Zero executable</label>
          <div className="path-field">
            <Cpu size={16} />
            <input id="engine-9-path" value={config.executablePath9 ?? ''} placeholder="leelaz-9x9" onChange={(event) => onChange({ ...config, executablePath9: event.target.value })} />
            <button type="button" className="field-action" title="Choose 9x9 Leela Zero executable" aria-label="Choose 9x9 Leela Zero executable" onClick={() => onChooseExecutable(9)}><FolderOpen size={16} /></button>
          </div>

          <label className="field-label" htmlFor="weights-path">19x19 network weights</label>
          <div className="path-field">
            <Cpu size={16} />
            <input id="weights-path" value={config.networkPath} placeholder="best-network.gz" onChange={(event) => onChange({ ...config, networkPath: event.target.value })} />
            <button type="button" className="field-action" title="Choose 19x19 network weights" aria-label="Choose 19x19 network weights" onClick={() => onChooseNetwork(19)}><FolderOpen size={16} /></button>
          </div>
          <label className="field-label" htmlFor="weights-9-path">9x9 network weights</label>
          <div className="path-field">
            <Cpu size={16} />
            <input id="weights-9-path" value={config.networkPath9 ?? ''} placeholder="9x9-network.gz" onChange={(event) => onChange({ ...config, networkPath9: event.target.value })} />
            <button type="button" className="field-action" title="Choose 9x9 network weights" aria-label="Choose 9x9 network weights" onClick={() => onChooseNetwork(9)}><FolderOpen size={16} /></button>
          </div>

          <div className="engine-options">
            <div>
              <label className="field-label" htmlFor="think-time">Thinking time</label>
              <div className="time-field">
                <input id="think-time" type="range" min="500" max="20000" step="500" value={config.defaultThinkTimeMs} onChange={(event) => onChange({ ...config, defaultThinkTimeMs: Number(event.target.value) })} />
                <span>{(config.defaultThinkTimeMs / 1000).toFixed(1)}s</span>
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="visit-limit">Strength</label>
              <select id="visit-limit" value={config.defaultVisits} onChange={(event) => onChange({ ...config, defaultVisits: Number(event.target.value) })}>
                <option value="150">Gentle</option>
                <option value="600">Steady</option>
                <option value="1600">Strong</option>
                <option value="0">Time controlled</option>
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="engine-backend">Backend</label>
              <select id="engine-backend" value={config.useCpuOnly === false ? 'auto' : 'cpu'} onChange={(event) => onChange({ ...config, useCpuOnly: event.target.value === 'cpu' })}>
                <option value="cpu">CPU stable</option>
                <option value="auto">Auto GPU</option>
              </select>
            </div>
          </div>

          {feedbackKind !== 'idle' && <div className={`connection-status ${feedbackKind}`}>
            {feedbackKind === 'working' ? <LoaderCircle size={16} className="spin" /> : feedbackKind === 'success' ? <Check size={16} /> : <CircleAlert size={16} />}
            <span>{status.message}{status.version ? ` · v${status.version}` : ''}</span>
          </div>}
          <footer className="dialog-actions">
            {connected && <button type="button" className="quiet-button danger-button" onClick={onDisconnect}><Unplug size={14} />Disconnect</button>}
            <button type="button" className="quiet-button" onClick={onClose}>Done</button>
            <button type="submit" className="primary-button" disabled={busy}><PlugZap size={15} />{busy ? 'Connecting...' : connected ? 'Reconnect' : 'Connect engine'}</button>
          </footer>
        </form>
      </section>
    </div>
  )
}
