import { useState, useEffect } from 'react'
import {
  X,
  Save,
  Settings,
  Eye,
  EyeOff,
  Sparkles,
  Check,
  Trash2,
  Plus,
  Bookmark,
  Cpu,
  CheckCircle,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  Sliders,
} from 'lucide-react'
import { api } from '../lib/api'

const PROVIDER_MODELS = {
  gemini: [
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-3-flash-preview',
    'gemini-3.6-flash',
    'gemini-3.1-flash-lite',
    'gemini-flash-latest',
  ],
  openrouter: [
    'google/gemini-2.5-flash',
    'deepseek/deepseek-v4-flash-0731',
    'deepseek/deepseek-chat',
    'openai/gpt-4o-mini',
    'openai/gpt-4o',
    'anthropic/claude-3.5-sonnet',
    'anthropic/claude-3-haiku',
    'meta-llama/llama-3.1-8b-instruct:free',
    'google/gemini-flash-1.5',
    'mistralai/mistral-7b-instruct:free',
  ],
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-3.5-turbo'],
  anthropic: ['claude-3-5-sonnet-20241022', 'claude-3-haiku-20240307'],
  ollama: [
    'mistral-nemo',
    'huihui_ai/qwen2.5-abliterate:14b',
    'qwen3.8-27b',
    'llama3.2',
    'llama3.1',
    'mistral',
    'phi3',
    'gemma2',
  ],
  nvidia: [
    'meta/llama-3.2-11b-vision-instruct',
    'openai/gpt-oss-20b',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    'z-ai/glm-5.3-flash',
  ],
}

const PROVIDER_URLS = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/',
  openrouter: 'https://openrouter.ai/api/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
  openai: '',
  anthropic: '',
  ollama: 'http://localhost:11434',
}

const STORAGE_KEY = 'animerpg_provider_memory'

function getSavedProviderMemory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (!parsed.gemini) {
        parsed.gemini = {
          model: 'gemini-3.6-flash',
          base_url: 'https://generativelanguage.googleapis.com/v1beta/openai/',
          api_key: '',
        }
      }
      return parsed
    }
  } catch (e) {
    console.error('Error reading provider memory:', e)
  }
  return {
    gemini: {
      model: 'gemini-3.6-flash',
      base_url: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      api_key: '',
    },
    ollama: { model: 'huihui_ai/qwen2.5-abliterate:14b', base_url: 'http://localhost:11434', api_key: '' },
    openrouter: { model: 'google/gemini-flash-1.5', base_url: 'https://openrouter.ai/api/v1', api_key: '' },
    openai: { model: 'gpt-4o-mini', base_url: '', api_key: '' },
    anthropic: { model: 'claude-3-5-sonnet-20241022', base_url: '', api_key: '' },
  }
}

function saveProviderMemory(mem) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mem))
  } catch (e) {
    console.error('Error saving provider memory:', e)
  }
}

import { useDialogA11y } from '../hooks/useDialogA11y.js'
export default function LLMSettings({ isOpen, onClose }) {
  const { ref, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Modelos de IA y presets' })
  const [config, setConfig]             = useState(null)
  const [providerList, setProviderList] = useState(PROVIDER_MODELS)
  const [presets, setPresets]           = useState([])
  const [selectedPresetId, setSelectedPresetId] = useState(null)
  const [saving, setSaving]             = useState(false)
  const [activating, setActivating]     = useState(false)
  const [showKey, setShowKey]           = useState(false)
  const [saved, setSaved]               = useState(false)
  const [statusNotice, setStatusNotice] = useState(null)

  // New preset inline modal state
  const [isCreatingPreset, setIsCreatingPreset] = useState(false)
  const [newPresetName, setNewPresetName]       = useState('')
  const [isCustomModel, setIsCustomModel]       = useState(false)

  useEffect(() => {
    if (isOpen) {
      loadAll()
    }
  }, [isOpen])

  async function loadAll() {
    await Promise.all([loadConfig(), loadPresets(), loadProviders()])
  }

  async function loadProviders() {
    try {
      const providers = await api.getProviders()
      const modelMap = {}
      for (const [key, val] of Object.entries(providers)) {
        modelMap[key] = val.models || []
      }
      setProviderList(prev => ({ ...prev, ...modelMap }))
    } catch (e) {
      console.error('Error loading providers:', e)
    }
  }

  async function loadConfig() {
    try {
      const data = await api.getLLMConfig()
      setConfig(data)
      if (data && data.provider) {
        const mem = getSavedProviderMemory()
        mem[data.provider] = {
          model: data.model || mem[data.provider]?.model || '',
          base_url: data.base_url !== undefined ? data.base_url : (mem[data.provider]?.base_url || ''),
          api_key: (data.api_key && data.api_key !== '********') ? data.api_key : (mem[data.provider]?.api_key || ''),
        }
        saveProviderMemory(mem)
      }
    } catch (e) {
      console.error('Error loading config:', e)
    }
  }

  async function loadPresets() {
    try {
      const list = await api.getLLMPresets()
      setPresets(list || [])
      const active = (list || []).find(p => p.is_active)
      if (active) {
        setSelectedPresetId(active.id)
      } else if (list && list.length > 0) {
        setSelectedPresetId(list[0].id)
      }
    } catch (e) {
      console.error('Error loading presets:', e)
    }
  }

  function notify(msg) {
    setStatusNotice(msg)
    setTimeout(() => setStatusNotice(null), 3500)
  }

  function update(field, value) {
    setConfig(prev => {
      const next = { ...prev, [field]: value }
      const mem = getSavedProviderMemory()

      if (field === 'provider') {
        // Switching provider: retrieve from memory so user DOES NOT lose custom remote URL or model!
        const remembered = mem[value]
        if (remembered && (remembered.model || remembered.base_url)) {
          next.base_url = remembered.base_url !== undefined ? remembered.base_url : (PROVIDER_URLS[value] || '')
          next.model = remembered.model || (PROVIDER_MODELS[value]?.[0] || '')
          if (remembered.api_key) {
            next.api_key = remembered.api_key
          }
        } else {
          next.base_url = PROVIDER_URLS[value] || ''
          next.model = PROVIDER_MODELS[value]?.[0] || ''
        }
      } else {
        // Record field change in provider memory
        const currentProv = prev.provider
        if (!mem[currentProv]) mem[currentProv] = {}
        if (field === 'model') mem[currentProv].model = value
        if (field === 'base_url') mem[currentProv].base_url = value
        if (field === 'api_key' && value !== '********') mem[currentProv].api_key = value
        saveProviderMemory(mem)
      }
      return next
    })
  }

  function handleSelectPreset(presetId) {
    const p = presets.find(item => item.id === Number(presetId))
    if (!p) return
    setSelectedPresetId(p.id)
    setConfig({
      provider: p.provider,
      model: p.model,
      api_key: p.api_key || '',
      base_url: p.base_url || '',
      temperature: p.temperature ?? 0.7,
      max_tokens: p.max_tokens ?? 4096,
      context_messages: p.context_messages ?? 80,
    })

    // Update provider memory with this preset's values
    const mem = getSavedProviderMemory()
    mem[p.provider] = {
      model: p.model,
      base_url: p.base_url || '',
      api_key: (p.api_key && p.api_key !== '********') ? p.api_key : (mem[p.provider]?.api_key || ''),
    }
    saveProviderMemory(mem)
    notify(`Perfil cargado: "${p.name}"`)
  }

  async function activateCurrentPreset() {
    if (!selectedPresetId) return
    setActivating(true)
    try {
      const activeCfg = await api.activateLLMPreset(selectedPresetId)
      setConfig(activeCfg)
      await loadPresets()
      notify('✓ ¡IA activada para el juego!')
    } catch (e) {
      console.error('Error activating preset:', e)
      notify(`Error: ${e.message}`)
    } finally {
      setActivating(false)
    }
  }

  async function handleCreatePreset() {
    if (!newPresetName.trim()) return
    setSaving(true)
    try {
      const created = await api.createLLMPreset({
        name: newPresetName.trim(),
        provider: config.provider,
        model: config.model,
        api_key: config.api_key || '',
        base_url: config.base_url || '',
        temperature: config.temperature ?? 0.7,
        max_tokens: config.max_tokens ?? 4096,
        context_messages: config.context_messages ?? 80,
        is_active: true,
      })
      setIsCreatingPreset(false)
      setNewPresetName('')
      await loadPresets()
      setSelectedPresetId(created.id)
      notify(`✓ Perfil guardado y activado: "${created.name}"`)
    } catch (e) {
      console.error('Error creating preset:', e)
      notify(`Error: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function handleUpdateExistingPreset() {
    if (!selectedPresetId) return
    const currentPreset = presets.find(p => p.id === selectedPresetId)
    if (!currentPreset) return
    setSaving(true)
    try {
      await api.updateLLMPreset(selectedPresetId, {
        name: currentPreset.name,
        provider: config.provider,
        model: config.model,
        api_key: config.api_key || '',
        base_url: config.base_url || '',
        temperature: config.temperature,
        max_tokens: config.max_tokens,
        context_messages: config.context_messages,
        is_active: currentPreset.is_active,
      })
      await loadPresets()
      notify(`✓ Perfil "${currentPreset.name}" actualizado`)
    } catch (e) {
      console.error('Error updating preset:', e)
      notify(`Error: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function handleDeletePreset() {
    if (!selectedPresetId) return
    const currentPreset = presets.find(p => p.id === selectedPresetId)
    if (!currentPreset) return
    if (!window.confirm(`¿Seguro que deseas eliminar el perfil "${currentPreset.name}"?`)) return
    setSaving(true)
    try {
      await api.deleteLLMPreset(selectedPresetId)
      notify(`Perfil "${currentPreset.name}" eliminado`)
      await loadPresets()
      await loadConfig()
    } catch (e) {
      console.error('Error deleting preset:', e)
      notify(`Error: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function save() {
    setSaving(true)
    try {
      await api.updateLLMConfig(config)
      if (selectedPresetId) {
        const curPreset = presets.find(p => p.id === selectedPresetId)
        if (curPreset) {
          await api.updateLLMPreset(selectedPresetId, {
            name: curPreset.name,
            provider: config.provider,
            model: config.model,
            api_key: config.api_key || '',
            base_url: config.base_url || '',
            temperature: config.temperature,
            max_tokens: config.max_tokens,
            context_messages: config.context_messages,
            is_active: true,
          }).catch(console.error)
        }
      }
      setSaved(true)
      await loadPresets()
      notify('✓ Configuración guardada y sincronizada')
      setTimeout(() => setSaved(false), 2000)
    } catch (e) {
      console.error('Error saving config:', e)
      notify(`Error al guardar: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  if (!isOpen || !config) return null

  const models = (providerList && providerList[config.provider]) || PROVIDER_MODELS[config.provider] || []
  const isCustom = isCustomModel || (Boolean(config.model) && !models.includes(config.model))
  const needsKey = config.provider !== 'ollama'
  const activePreset = presets.find(p => p.is_active)
  const isSelectedActive = selectedPresetId && activePreset && selectedPresetId === activePreset.id

  return (
    <div ref={ref} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />

      {/* Modal Card */}
      <div className="relative bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl w-full max-w-2xl max-h-[92vh] flex flex-col animate-scale-in overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] shrink-0 bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-gold shadow-inner">
              <Cpu size={18} />
            </div>
            <div>
              <h2 className="font-heading font-bold text-white text-base">Modelos de IA & Presets</h2>
              <p className="text-xs text-zinc-400">Guarda perfiles para cambiar de IA sin volver a escribir URLs ni claves</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition-colors cursor-pointer active:scale-95"
          >
            <X size={18} />
          </button>
        </div>

        {/* Status Toast Banner */}
        {statusNotice && (
          <div className="bg-gold/15 border-b border-gold/30 px-6 py-2 text-xs font-medium text-gold-light flex items-center gap-2 animate-fade-in shrink-0">
            <CheckCircle size={14} className="shrink-0 text-emerald-400" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="p-6 space-y-6 overflow-y-auto overflow-x-hidden custom-scrollbar flex-1">
          {/* Presets Management Section */}
          <div className="bg-white/[0.02] border border-white/[0.08] rounded-2xl p-5 space-y-3 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-gold" />
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300 font-mono">
                  Perfiles Guardados (Presets de IA)
                </span>
              </div>
              {activePreset && (
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Activa: <strong className="font-semibold">{activePreset.name}</strong>
                </div>
              )}
            </div>

            {/* Presets selector bar (Full width select + action buttons row) */}
            <div className="space-y-2.5">
              <select
                className="input-base w-full text-sm bg-bg-secondary font-medium"
                value={selectedPresetId || ''}
                onChange={e => handleSelectPreset(e.target.value)}
              >
                {presets.length === 0 ? (
                  <option value="">Sin perfiles guardados</option>
                ) : (
                  presets.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.is_active ? '⭐ ' : ''}
                      {p.name} — [{p.provider.toUpperCase()}: {p.model.split('/').pop()}]
                    </option>
                  ))
                )}
              </select>

              {/* Action buttons row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={activateCurrentPreset}
                  disabled={activating || isSelectedActive || !selectedPresetId}
                  className={`flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl transition-all select-none ${
                    isSelectedActive
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default shadow-glow-sm'
                      : 'btn-accent'
                  }`}
                  title={isSelectedActive ? 'Esta IA ya está activa para las historias' : 'Activar este modelo de IA para el juego'}
                >
                  {activating ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : isSelectedActive ? (
                    <>
                      <Check size={13} /> IA Activa en Partida
                    </>
                  ) : (
                    <>
                      <Cpu size={13} /> Activar esta IA
                    </>
                  )}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreatingPreset(true)
                      setNewPresetName(`${config.model.split('/').pop()} (${config.provider.toUpperCase()})`)
                    }}
                    className="btn-ghost flex items-center gap-1.5 text-xs py-2 px-3 rounded-xl"
                    title="Guardar la configuración actual como un nuevo perfil de IA"
                  >
                    <Plus size={13} className="text-accent" />
                    <span>Guardar como nuevo</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleUpdateExistingPreset}
                    disabled={!selectedPresetId || saving}
                    className="btn-ghost flex items-center gap-1.5 text-xs py-2 px-3 rounded-xl"
                    title="Actualizar este perfil con los valores de abajo"
                  >
                    <Bookmark size={13} />
                    <span>Actualizar</span>
                  </button>

                  {presets.length > 1 && (
                    <button
                      type="button"
                      onClick={handleDeletePreset}
                      disabled={!selectedPresetId || saving}
                      className="p-2 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 border border-white/10 hover:border-rose-500/30 rounded-xl transition-all"
                      title="Eliminar este perfil guardado"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Inline "Save As New Preset" Form */}
            {isCreatingPreset && (
              <div className="bg-bg-secondary/90 border border-accent/40 rounded-xl p-3 space-y-2.5 animate-fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                    <Bookmark size={13} className="text-accent" />
                    Guardar como nuevo Perfil de IA
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCreatingPreset(false)}
                    className="text-text-muted hover:text-text-primary p-0.5"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="input-base flex-1 text-sm"
                    placeholder="Ej: Qwen 2.5 14B Remoto, Gemini Flash 1.5, Claude Sonnet..."
                    value={newPresetName}
                    onChange={e => setNewPresetName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleCreatePreset()
                    }}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleCreatePreset}
                    disabled={saving || !newPresetName.trim()}
                    className="btn-accent btn-sm px-4 text-xs font-medium shrink-0"
                  >
                    {saving ? 'Guardando...' : 'Guardar y Activar'}
                  </button>
                </div>
                <p className="text-[11px] text-text-muted">
                  Guardará el proveedor, modelo actual, URL remota y clave API en tu perfil.
                </p>
              </div>
            )}
          </div>

          {/* Configuration Form Fields */}
          <div className="space-y-4">
            {/* Provider */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  Proveedor de IA
                </label>
                <span className="text-[11px] text-text-muted">
                  Los datos de cada proveedor se recuerdan automáticamente
                </span>
              </div>
              <select
                className="input-base w-full text-sm font-medium"
                value={config.provider}
                onChange={e => update('provider', e.target.value)}
              >
                <option value="nvidia">NVIDIA NIM (Build Directo)</option>
                <option value="gemini">Google Gemini (Directo Oficial)</option>
                <option value="openrouter">OpenRouter (Gemini, DeepSeek, Claude, Llama...)</option>
                <option value="ollama">Ollama (Servidor Local o Remoto)</option>
                <option value="openai">OpenAI (Directo)</option>
                <option value="anthropic">Anthropic (Directo)</option>
              </select>
            </div>

            {/* Model */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  Modelo
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomModel(prev => {
                      const next = !prev
                      if (!next && models.length > 0 && !models.includes(config.model)) {
                        update('model', models[0])
                      }
                      return next
                    })
                  }}
                  className="text-[11px] text-accent hover:text-accent-light hover:underline flex items-center gap-1 font-medium transition-colors cursor-pointer"
                >
                  {isCustom ? '📋 Elegir de la lista' : '✏️ Escribir tag manual'}
                </button>
              </div>

              {isCustom ? (
                <div className="relative">
                  <input
                    className="input-base w-full text-xs font-mono pr-20"
                    placeholder="Ej: gemini-3.5-flash-lite, huihui_ai/qwen2.5-abliterate:14b..."
                    value={config.model}
                    onChange={e => update('model', e.target.value)}
                    autoFocus
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-accent font-mono bg-accent/15 border border-accent/30 px-2 py-0.5 rounded">
                    Manual
                  </span>
                </div>
              ) : (
                <select
                  className="input-base w-full text-sm font-medium"
                  value={models.includes(config.model) ? config.model : '__custom__'}
                  onChange={e => {
                    if (e.target.value === '__custom__') {
                      setIsCustomModel(true)
                    } else {
                      update('model', e.target.value)
                    }
                  }}
                >
                  {models.map(m => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  <option value="__custom__">✏️ Escribir otro modelo personalizado...</option>
                </select>
              )}
            </div>

            {/* Base URL */}
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-1.5 gap-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  Base URL del Servicio
                </label>
                {config.provider === 'ollama' && (
                  <span className="text-[10px] text-accent font-mono">
                    Local: http://localhost:11434 o IP pública
                  </span>
                )}
                {config.provider === 'gemini' && (
                  <span className="text-[10px] text-accent font-mono truncate max-w-xs" title="https://generativelanguage.googleapis.com/v1beta/openai/">
                    Endpoint oficial: v1beta/openai
                  </span>
                )}
              </div>
              <input
                className="input-base w-full text-xs font-mono truncate"
                value={config.base_url || ''}
                onChange={e => update('base_url', e.target.value)}
                placeholder={config.provider === 'ollama' ? 'http://localhost:11434 o http://IP:11434' : 'https://...'}
              />
            </div>

            {/* API Key */}
            {needsKey && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1.5">
                  API Key
                </label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    className="input-base w-full pr-10 text-xs font-mono"
                    placeholder="sk-or-v1-... o sk-..."
                    value={config.api_key || ''}
                    onChange={e => update('api_key', e.target.value)}
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary p-1 cursor-pointer"
                    onClick={() => setShowKey(s => !s)}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <p className="text-[11px] text-text-muted mt-1">
                  Tu clave se almacena de forma segura en tu backend local.
                </p>
              </div>
            )}

            {/* Generation Parameters */}
            <div className="bg-[#121320]/80 border border-white/10 rounded-2xl p-5 space-y-4 shadow-inner">
              <div className="flex items-center gap-2">
                <Sliders size={16} className="text-accent" />
                <span className="text-xs font-bold uppercase tracking-wider text-text-secondary font-heading">
                  Parámetros de Generación
                </span>
              </div>

              {/* Temperature & Max Tokens Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-medium text-zinc-300">Temperatura</label>
                    <span className="text-xs font-bold text-accent font-mono bg-accent/10 px-2 py-0.5 rounded-md border border-accent/20">
                      {config.temperature}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.05"
                    className="w-full cursor-pointer"
                    value={config.temperature}
                    onChange={e => update('temperature', parseFloat(e.target.value))}
                  />
                  <p className="text-[10px] text-zinc-400 leading-tight">
                    Creatividad del modelo (0 = preciso, 1 = balanceado, 1.5+ = muy creativo)
                  </p>
                </div>

                <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-medium text-zinc-300">Max Tokens</label>
                    <span className="text-xs font-bold text-accent font-mono bg-accent/10 px-2 py-0.5 rounded-md border border-accent/20">
                      {config.max_tokens}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="512"
                    max="8192"
                    step="256"
                    className="w-full cursor-pointer"
                    value={config.max_tokens}
                    onChange={e => update('max_tokens', parseInt(e.target.value) || 2048)}
                  />
                  <p className="text-[10px] text-zinc-400 leading-tight">
                    Longitud máxima de cada respuesta generada por la IA
                  </p>
                </div>
              </div>

              {/* Context window */}
              <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 space-y-2.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-medium text-zinc-300">Mensajes de Contexto Histórico</label>
                  <span className="text-xs font-bold text-accent font-mono bg-accent/10 px-2 py-0.5 rounded-md border border-accent/20">
                    {config.context_messages} turnos
                  </span>
                </div>
                <input
                  type="range"
                  min="4"
                  max="150"
                  step="2"
                  className="w-full cursor-pointer"
                  value={config.context_messages}
                  onChange={e => update('context_messages', parseInt(e.target.value))}
                />
                <p className="text-[10px] text-zinc-400 leading-tight">
                  Cuántos turnos previos de la historia se envían al LLM en cada mensaje.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-white/[0.08] flex items-center justify-between gap-3 shrink-0 bg-white/[0.02]">
          <div className="text-[11px] text-zinc-400 hidden sm:block font-mono">
            {activePreset ? (
              <span>IA Activa: <strong className="text-gold-light">{activePreset.name}</strong></span>
            ) : (
              <span>Configuración personalizada</span>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              onClick={onClose}
              className="text-xs px-3.5 py-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              Cerrar
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-2 min-w-[130px] justify-center text-xs font-mono font-bold uppercase tracking-wider text-ink bg-gradient-to-r from-gold-bright via-gold to-gold-deep hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 rounded-xl px-4 py-2 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
            >
              {saving ? (
                <span className="w-4 h-4 border-2 border-ink/30 border-t-ink rounded-full animate-spin" />
              ) : saved ? (
                <>
                  <Check size={14} /> Guardado
                </>
              ) : (
                <>
                  <Save size={14} /> Guardar Cambios
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
