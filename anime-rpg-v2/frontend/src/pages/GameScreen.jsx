/**
 * GameScreen - OOC.ai interactive light novel reading & chatting experience.
 * Features centered novel reading stream, embedded character illustration cards,
 * scene headers, suggested action choices (3 clickable cards), and floating input bar.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, RefreshCw, Pencil, BookOpen, Settings, Play, X, Check, ChevronDown, Users, Sparkles, Wand2, Undo2, ArrowUp, Smile, Dices, Shield, Heart, History, MoreHorizontal, Compass, Menu, ChevronRight, Globe, Search } from 'lucide-react'
import clsx from 'clsx'
import { api } from '../lib/api.js'
import { useChat } from '../hooks/useChat.js'
import { useGameScreenData } from '../hooks/useGameScreenData.js'
import { useActivityLog } from '../hooks/useActivityLog.js'
import { useTracker } from '../hooks/useTracker.js'
import DialogBox from '../components/DialogBox.jsx'
import TrackerCard, { hasActiveTrackerModules } from '../components/TrackerCard.jsx'
import { extractAllSpeakers, extractLastSpeaker, extractSuggestedOptions } from '../utils/dialogParser.js'
import LorePanel from '../components/LorePanel.jsx'
import LLMSettings from '../components/LLMSettings.jsx'
import CastManager from '../components/CastManager.jsx'
import DiceRoller from '../components/DiceRoller.jsx'
import CharacterSheetSidebar from '../components/CharacterSheetSidebar.jsx'
import ActivityLogModal from '../components/ActivityLogModal.jsx'
import ChatInputBar from '../components/ChatInputBar.jsx'
import GachaModal from '../components/GachaModal.jsx'
import WorldEditModal from '../components/WorldEditModal.jsx'

const PLACEHOLDER_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='500' viewBox='0 0 300 500'%3E%3Crect width='300' height='500' fill='%231a1a2e'/%3E%3Ccircle cx='150' cy='160' r='80' fill='%232a2a45'/%3E%3Cellipse cx='150' cy='400' rx='120' ry='100' fill='%232a2a45'/%3E%3C/svg%3E"

function getInitials(name) {
  if (!name) return '??'
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

/**
 * MessageEditor — Self-contained editor for user or assistant messages.
 * Keeps local text state so editing never causes GameScreen or chat history to re-render.
 */
function MessageEditor({
  message,
  index,
  onConfirm,
  onConfirmAndRegenerate,
  onCancel,
  hasSubsequentResponse,
}) {
  const [content, setContent] = useState(message.content || '')
  const [isSaving, setIsSaving] = useState(false)
  const [isRegenerating, setIsRegenerating] = useState(false)
  const [error, setError] = useState(null)
  const textareaRef = useRef(null)

  // Auto-resize textarea to fit content without causing parent re-renders
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = `${Math.max(90, Math.min(500, textareaRef.current.scrollHeight))}px`
    }
  }, [content])

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      handleSave()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onCancel()
    }
  }

  const handleSave = async () => {
    if (isSaving || isRegenerating) return
    const trimmed = content.trim()
    if (!trimmed) return
    setIsSaving(true)
    setError(null)
    try {
      await onConfirm(message, trimmed)
    } catch (err) {
      console.error("Error al guardar mensaje:", err)
      setError(err?.message || "No se pudo guardar el mensaje. Inténtalo de nuevo.")
      setIsSaving(false)
    }
  }

  const handleSaveAndRegenerate = async () => {
    if (isSaving || isRegenerating) return
    const trimmed = content.trim()
    if (!trimmed) return
    setIsRegenerating(true)
    setError(null)
    try {
      await onConfirmAndRegenerate(message, trimmed, index)
    } catch (err) {
      console.error("Error al guardar y regenerar:", err)
      setError(err?.message || "No se pudo regenerar. Inténtalo de nuevo.")
      setIsRegenerating(false)
    }
  }

  const isBusy = isSaving || isRegenerating

  return (
    <div className="relative my-4 animate-fade-in bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-[0_12px_40px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl">
      <div className="flex items-center justify-between mb-2.5 text-xs text-zinc-400">
        <span className="font-mono font-bold text-gold-light text-[11px] uppercase tracking-wider flex items-center gap-1.5">
          <Pencil size={12} className="text-gold" /> Editando mensaje {message.role === 'user' ? 'del jugador' : 'de la narración'}
        </span>
        <span className="text-[10px] text-zinc-400 font-mono hidden sm:inline">Ctrl+Enter: guardar · Esc: cancelar</span>
      </div>

      <textarea
        ref={textareaRef}
        className="w-full bg-black/40 border border-white/[0.08] focus:border-gold/60 rounded-xl p-3.5 text-sm text-slate-100 placeholder-zinc-400 focus:outline-none leading-relaxed transition-all resize-none min-h-[96px] font-sans shadow-inner"
        value={content}
        onChange={e => setContent(e.target.value)}
        onKeyDown={handleKeyDown}
        autoFocus
        disabled={isBusy}
        placeholder="Escribe el nuevo texto del mensaje..."
      />

      {error && (
        <div className="mt-2 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2 flex items-center gap-1.5 font-mono">
          <span>⚠️ {error}</span>
        </div>
      )}

      <div className="flex gap-2 mt-3.5 justify-end items-center flex-wrap">
        <button
          type="button"
          onClick={onCancel}
          disabled={isBusy}
          className="text-xs font-mono text-zinc-400 hover:text-white py-1.5 px-3 flex items-center gap-1.5 rounded-xl border border-white/[0.08] hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50 active:scale-95"
        >
          <X size={13} /> Cancelar
        </button>

        {message.role === 'user' && hasSubsequentResponse && (
          <button
            type="button"
            onClick={handleSaveAndRegenerate}
            disabled={isBusy || !content.trim()}
            className="bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-gold-light text-xs font-mono font-semibold py-1.5 px-3.5 rounded-xl flex items-center gap-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-50 uppercase tracking-wide active:scale-95"
            title="Guarda tu cambio y genera una nueva respuesta del Game Master para este turno"
          >
            {isRegenerating ? (
              <>
                <RefreshCw size={12} className="animate-spin text-gold" />
                <span>Regenerando...</span>
              </>
            ) : (
              <>
                <RefreshCw size={12} className="text-gold" /> Guardar y Regenerar
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={handleSave}
          disabled={isBusy || !content.trim()}
          className="bg-gradient-to-r from-gold-bright to-gold-deep text-ink text-xs font-mono font-bold py-1.5 px-4 rounded-xl flex items-center gap-1.5 transition-all shadow-md hover:brightness-110 cursor-pointer disabled:opacity-50 uppercase tracking-wider active:scale-95"
        >
          {isSaving ? (
            <>
              <RefreshCw size={12} className="animate-spin" />
              <span>Guardando...</span>
            </>
          ) : (
            <>
              <Check size={13} /> Confirmar
            </>
          )}
        </button>
      </div>
    </div>
  )
}

export default function GameScreen() {
  const params         = useParams()
  const navigate       = useNavigate()
  
  const rawConvId = params.conversationId

  // UI Modals and local state
  const [avatarError, setAvatarError]           = useState(false)
  const [showLore, setShowLore]                 = useState(false)
  const [showSettings, setShowSettings]         = useState(false)
  const [showCast, setShowCast]                 = useState(false)
  const [showDiceModal, setShowDiceModal]       = useState(false)
  const [showSheet, setShowSheet]               = useState(false)
  const [showGachaModal, setShowGachaModal]     = useState(false)
  const [showActivityLogs, setShowActivityLogs] = useState(false)
  const [rpgUpdatesTrigger, setRpgUpdatesTrigger] = useState(null)
  const [editingId, setEditingId]               = useState(null)
  const [polishingMsgId, setPolishingMsgId]     = useState(null)
  const [dynamicSuggestions, setDynamicSuggestions] = useState({})
  const [loadingSuggestionsId, setLoadingSuggestionsId] = useState(null)
  const [showMobileMenu, setShowMobileMenu]     = useState(false)
  const [showWorldEdit, setShowWorldEdit]       = useState(false)
  const [sidebarOpen, setSidebarOpen]           = useState(true)
  const [historyConvs, setHistoryConvs]         = useState([])
  const [historyTab, setHistoryTab]             = useState('story')

  // Active model label (short) shown in sidebar footer
  function shortenModel(provider, model) {
    if (!model) return provider || 'IA'
    const m = model.toLowerCase()
    // Strip provider prefix (e.g. "google/", "anthropic/")
    const name = model.includes('/') ? model.split('/').pop() : model
    if (m.includes('gemini')) {
      // gemini-3.5-flash-lite -> Gemini 3.5 Lite
      // gemini-2.5-flash -> Gemini 2.5
      const ver = name.match(/(\d+\.\d+|\d+)/)?.[1] || ''
      const lite = name.includes('lite') ? ' Lite' : ''
      return `Gemini ${ver}${lite}`.trim()
    }
    if (m.includes('gpt')) {
      return name.replace('gpt-', 'GPT-').replace('-mini', ' Mini').replace('-turbo', '')
    }
    if (m.includes('claude')) {
      const ver = name.match(/(\d+\.\d+|\d+)/)?.[0] || ''
      return `Claude ${ver}`.trim()
    }
    if (m.includes('deepseek')) {
      const ver = name.match(/v(\d+)/i)?.[0] || ''
      return `DeepSeek ${ver}`.trim()
    }
    if (m.includes('llama')) {
      const ver = name.match(/(\d+\.\d+|\d+)/)?.[0] || ''
      return `Llama ${ver}`.trim()
    }
    if (m.includes('mistral')) return 'Mistral'
    if (m.includes('phi')) return 'Phi'
    if (m.includes('gemma')) return 'Gemma'
    // Fallback: capitalize first word
    return name.split(/[-_]/)[0].charAt(0).toUpperCase() + name.split(/[-_]/)[0].slice(1)
  }

  const [activeModelLabel, setActiveModelLabel] = useState('IA')

  // Load active model label from backend on mount
  useEffect(() => {
    api.getLLMConfig().then(data => {
      if (data?.provider && data?.model) {
        setActiveModelLabel(shortenModel(data.provider, data.model))
      }
    }).catch(() => {})
  }, [])

  // Refresh label when LLMSettings closes
  async function handleSettingsClose() {
    setShowSettings(false)
    try {
      const data = await api.getLLMConfig()
      if (data?.provider && data?.model) {
        setActiveModelLabel(shortenModel(data.provider, data.model))
      }
    } catch {}
  }

  const messagesEndRef   = useRef(null)
  const inputBarRef      = useRef(null)
  const autoOpeningFired = useRef(false)
  const setMessagesRef   = useRef(null)

  // Callback to receive messages loaded from backend
  const handleExistingMessages = useCallback((existingMsgs) => {
    setMessagesRef.current?.(existingMsgs)
    autoOpeningFired.current = true
  }, [])

  const refreshTrackerRef = useRef(null)

  // Callback to trigger RPG sheet updates
  const onRpgUpdate = useCallback(() => {
    setRpgUpdatesTrigger(Date.now())
    refreshTrackerRef.current?.()
  }, [])

  // Hook 1: Data management (character, world, cast, active conversation)
  const {
    character,
    worldInfo,
    castList,
    setCastList,
    loading,
    activeConvId,
  } = useGameScreenData(rawConvId, handleExistingMessages)

  // Load conversation sessions for the ooc.ai sidebar history
  useEffect(() => {
    async function loadHistory() {
      try {
        const convs = await api.getConversations()
        if (convs && Array.isArray(convs)) {
          setHistoryConvs(convs.filter(c => !c.title?.startsWith('[QA')))
        }
      } catch (e) {
        console.warn("Error cargando historial de partidas:", e)
      }
    }
    loadHistory()
  }, [activeConvId])

  // Hook 2: Activity logs & toasts (affinity, XP, skill unlocks, sheet updates)
  const {
    activityLogs,
    handleTurnCompleted,
    handleClearLogs,
    memoryToast,
    affinityToast,
    rpgToast,
    setRpgToast,
  } = useActivityLog(activeConvId, { setCastList, onRpgUpdate })

  // Hook 3: Chat streaming & message mutations
  const { messages, sendMessage, isStreaming, streamingText, error, regenerate, editMessage, deleteMessage, setMessages, stopStreaming } =
    useChat(activeConvId, handleTurnCompleted, character?.name || '')
  setMessagesRef.current = setMessages

  // Hook 4: World Tracker state & real-time updates
  const {
    tracker,
    loading: trackerLoading,
    refreshTracker,
    updateTracker,
  } = useTracker(activeConvId)
  refreshTrackerRef.current = refreshTracker

  const trackerCardRef = useRef(null)

  // Auto-refresh tracker whenever streaming ends
  const prevStreamingRef = useRef(false)
  useEffect(() => {
    if (prevStreamingRef.current && !isStreaming) {
      refreshTracker()
    }
    prevStreamingRef.current = isStreaming
  }, [isStreaming, refreshTracker])

  const handleGachaPullCompleted = useCallback(async (res) => {
    // Refrescar elenco de compañeros
    if (activeConvId) {
      try {
        const updatedCast = await api.getCast(activeConvId)
        setCastList(updatedCast || [])
      } catch (e) {
        console.error("Error refreshing cast after gacha:", e)
      }
    }
    // Refrescar ficha de personaje (skills e inventario)
    setRpgUpdatesTrigger(Date.now())

    // Feedback visual toast
    const maxR = res?.max_rarity || 3
    const starIcon = maxR === 5 ? '🌟 5★ Mítico' : maxR === 4 ? '✨ 4★ Épico' : '💫 3★'
    setRpgToast(`¡Invocación Astral Exitosa (${starIcon})! Tus nuevos héroes y reliquias han sido sincronizados.`)
  }, [activeConvId, setCastList, setRpgToast])

  // Auto-generate epic AI opening on brand-new conversations (no messages yet)
  useEffect(() => {
    if (loading) return
    if (autoOpeningFired.current) return
    if (!activeConvId || !character) return
    if (messages.length > 0) { autoOpeningFired.current = true; return }

    autoOpeningFired.current = true

    const worldName = worldInfo?.name || 'este mundo'
    const worldDesc = worldInfo?.description || ''
    const worldRules = worldInfo?.rules || ''
    const charName = character?.name || 'el protagonista'
    const charDesc = character?.description || ''

    const openingPrompt = [
      `[INICIO DE HISTORIA — APERTURA ÉPICA]`,
      `Eres el narrador omnisciente de una novela ligera de fantasía. Escribe la escena de apertura cinematográfica y épica del mundo "${worldName}".`,
      worldDesc ? `Descripción del mundo: ${worldDesc}` : '',
      worldRules ? `Leyes y sistema de magia: ${worldRules}` : '',
      `El protagonista es ${charName}${charDesc ? `. ${charDesc}` : ''}.`,
      `Escribe en español. Usa un estilo novelístico, épico y evocador con mucha atmósfera. Describe el escenario, los sonidos, los olores y la sensación de llegar a este mundo. Finaliza invitando al jugador a actuar.`,
      `(No incluyas opciones de acción numeradas — solo la narrativa de apertura.)`
    ].filter(Boolean).join('\n')

    sendMessage(openingPrompt)
  }, [loading, activeConvId, character, worldInfo, messages.length])

  const hasInitialScrolledRef = useRef(false)

  const scrollToBottom = useCallback((smooth = false) => {
    const behavior = smooth ? 'smooth' : 'auto'
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior, block: 'end' })
    }
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior
    })
  }, [])

  // Reset scroll state on conversation change
  useEffect(() => {
    hasInitialScrolledRef.current = false
  }, [activeConvId])

  // Initial scroll to bottom when entering conversation and loading finishes
  useEffect(() => {
    if (!loading && messages.length > 0 && !hasInitialScrolledRef.current) {
      scrollToBottom(false)

      const raf = requestAnimationFrame(() => scrollToBottom(false))
      const t1 = setTimeout(() => scrollToBottom(false), 60)
      const t2 = setTimeout(() => scrollToBottom(false), 150)
      const t3 = setTimeout(() => {
        scrollToBottom(false)
        hasInitialScrolledRef.current = true
      }, 350)

      return () => {
        cancelAnimationFrame(raf)
        clearTimeout(t1)
        clearTimeout(t2)
        clearTimeout(t3)
      }
    }
  }, [loading, messages.length, activeConvId, scrollToBottom])

  // Only scroll smoothly once when the user sends a message
  const handleSend = useCallback(async (customText = null, options = {}) => {
    const text = (customText && customText.trim()) ? customText.trim() : 'Continuar'
    if (!text || isStreaming) return
    scrollToBottom(true)
    await sendMessage(text, options)
  }, [isStreaming, sendMessage, scrollToBottom])

  function handleInsertDiceResult(text) {
    inputBarRef.current?.insertText(text)
    setShowDiceModal(false)
  }


  const handlePolishSentMessage = useCallback(async (msg, explicitIdx = null) => {
    if (isStreaming || polishingMsgId !== null) return
    setPolishingMsgId(msg.id)
    try {
      const res = await api.polishDialogue({
        text: msg.content,
        conversation_id: activeConvId,
      })
      const improvedText = res?.text || msg.content

      const targetIdx = typeof explicitIdx === 'number' ? explicitIdx : messages.findIndex(m => m.id === msg.id)
      const msgsToDelete = targetIdx >= 0 ? messages.slice(targetIdx) : []
      for (const m of msgsToDelete) {
        try {
          if (m.id && m.id !== 'opening') {
            await api.deleteMessage(m.id)
          }
        } catch (e) {
          console.error("Error eliminando mensaje posterior:", e)
        }
      }

      if (targetIdx >= 0) {
        setMessages(prev => prev.slice(0, targetIdx))
      }
      await sendMessage(improvedText)
    } catch (err) {
      console.error("Error al mejorar diálogo enviado:", err)
    } finally {
      setPolishingMsgId(null)
    }
  }, [isStreaming, polishingMsgId, activeConvId, messages, setMessages, sendMessage])

  const handleDeleteMessage = useCallback((msgOrId) => {
    const id = typeof msgOrId === 'object' && msgOrId !== null ? msgOrId.id : msgOrId
    if (id) deleteMessage(id)
  }, [deleteMessage])

  const handleContinueGenerating = useCallback(() => {
    handleSend('Continuar')
  }, [handleSend])

  const lastAssistantIdx = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return i
    }
    return -1
  }, [messages])

  const lastUserIdx = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') return i
    }
    return -1
  }, [messages])

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) { 
      e.preventDefault()
      handleSend() 
    }
  }

  const startEdit = useCallback((msg) => {
    setEditingId(msg.id)
  }, [])

  const cancelEdit = useCallback(() => {
    setEditingId(null)
  }, [])

  const confirmEdit = useCallback(async (msg, newText) => {
    await editMessage(msg.id, newText, { role: msg.role })
    setEditingId(null)
  }, [editMessage])

  const confirmEditAndRegenerate = useCallback(async (msg, newText, idx) => {
    const msgsToDelete = messages.slice(idx)
    for (const m of msgsToDelete) {
      try {
        if (m.id && m.id !== 'opening') {
          await api.deleteMessage(m.id)
        }
      } catch (e) {
        console.warn("Error eliminando mensaje para regeneración:", e)
      }
    }
    setMessages(prev => prev.slice(0, idx))
    setEditingId(null)
    await sendMessage(newText)
  }, [messages, setMessages, sendMessage])

  const archetypes = useMemo(() => {
    return Array.isArray(worldInfo?.tracker_config?.archetypes)
      ? worldInfo.tracker_config.archetypes
      : (worldInfo?.tracker_config?.archetypes?.list || [])
  }, [worldInfo?.tracker_config?.archetypes])

  // Get the last assistant message
  const lastAssistant = useMemo(() => {
    return [...messages].reverse().find(m => m.role === 'assistant')
  }, [messages])

  // Fetch contextual choices from AI for the current scene (strictly on-demand)
  const fetchAiSuggestions = useCallback(async (msgId, force = false) => {
    if (!activeConvId || !msgId) return
    if (!force && dynamicSuggestions[msgId] && dynamicSuggestions[msgId].length > 0) return

    setLoadingSuggestionsId(msgId)
    try {
      const res = await api.getSuggestions({
        conversation_id: activeConvId,
      })
      if (res?.options && res.options.length > 0) {
        setDynamicSuggestions(prev => ({
          ...prev,
          [msgId]: res.options
        }))
      } else {
        // Fallback: check if target message had legacy text options
        const targetMsg = messages.find(m => m.id === msgId)
        if (targetMsg) {
          const parsed = extractSuggestedOptions(targetMsg.content)
          if (parsed.length > 0) {
            setDynamicSuggestions(prev => ({
              ...prev,
              [msgId]: parsed
            }))
          }
        }
      }
    } catch (err) {
      console.error("Error obteniendo sugerencias de la IA:", err)
      const targetMsg = messages.find(m => m.id === msgId)
      if (targetMsg) {
        const parsed = extractSuggestedOptions(targetMsg.content)
        if (parsed.length > 0) {
          setDynamicSuggestions(prev => ({
            ...prev,
            [msgId]: parsed
          }))
        }
      }
    } finally {
      setLoadingSuggestionsId(null)
    }
  }, [activeConvId, dynamicSuggestions, messages])

  // Options to render: strictly on-demand when requested by the user
  const suggestedChoices = useMemo(() => {
    if (messages.length === 0) return []
    if (!lastAssistant || !lastAssistant.id) return []
    
    return dynamicSuggestions[lastAssistant.id] || []
  }, [messages, lastAssistant, dynamicSuggestions])

  if (loading) {
    return (
      <div className="min-h-screen bg-obsidian-deep flex flex-col items-center justify-center gap-5 relative">
        {/* Minimalist spinner */}
        <div className="relative w-12 h-12">
          <div className="absolute inset-0 rounded-full border border-white/10" />
          <div className="absolute inset-0 rounded-full border border-t-accent border-r-accent/50 border-b-transparent border-l-transparent animate-spin" />
        </div>
        <div className="flex flex-col items-center gap-1.5 text-center">
          <p className="text-slate-200 text-xs font-medium tracking-widest uppercase">Cargando historia</p>
          <p className="text-zinc-400 text-xs">Preparando el mundo...</p>
        </div>
      </div>
    )
  }

  const charName = character?.name || 'Historia'

  return (
    <div className="relative min-h-screen flex bg-obsidian-deepest text-[#f8fafc] font-sans antialiased selection:bg-gold/25 selection:text-white">
      {/* ─── Luxury Dark Fantasy Ambient Lighting Layers ───
          Van dentro de un recortador fijo. Sin él, la capa de 1200px de ancho
          desborda el viewport en móvil y crea desplazamiento horizontal.
          No se usa overflow-x-hidden en la raíz: eso convertiría la raíz en
          contenedor de scroll y rompería el encabezado sticky. */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1200px] h-[340px] bg-gradient-to-b from-gold/[0.035] via-gold-brown/[0.015] to-transparent blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-[600px] h-[600px] bg-gradient-to-tr from-amber-950/[0.04] to-transparent blur-3xl" />
      </div>

      {/* ─── Notification Toast Stack (top-right, calm dark glass) ─── */}
      <div className="fixed top-16 right-3 z-[60] flex flex-col gap-2 pointer-events-none" style={{ maxWidth: 'min(340px, calc(100vw - 1.5rem))' }}>
        {memoryToast && (
          <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-obsidian-panel/95 border border-white/10 text-slate-200 shadow-xl backdrop-blur-md">
            <Sparkles size={13} className="text-gold shrink-0" />
            <span className="truncate text-xs font-medium">{memoryToast}</span>
          </div>
        )}
        {rpgToast && (
          <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-obsidian-panel/95 border border-gold/30 text-slate-200 shadow-xl backdrop-blur-md">
            <Sparkles size={13} className="text-gold animate-spin shrink-0" />
            <span className="truncate text-xs font-medium">{rpgToast}</span>
          </div>
        )}
        {affinityToast && (
          <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-obsidian-panel/95 border border-rose-500/25 text-slate-200 shadow-xl backdrop-blur-md">
            <Heart size={13} className="text-rose-400 fill-rose-400/40 shrink-0" />
            <span className="truncate text-xs font-medium">{affinityToast}</span>
          </div>
        )}
      </div>

      {/* ─── Collapsible Left Sidebar (ooc.ai style) ─── */}
      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)} 
        />
      )}

      <aside className={clsx(
        // Cajón fuera de flujo en móvil; columna en flujo desde lg.
        // Antes convivían `fixed` y `sticky`: ganaba sticky (se emite después),
        // así que el panel ocupaba 256px del flex incluso cerrado y comprimía
        // el contenido a ~119px en un móvil de 375px. `lg:sticky` resuelve el
        // conflicto de forma explícita y en el orden correcto de la cascada.
        "fixed lg:sticky inset-y-0 left-0 top-0 z-50 w-64 bg-obsidian-sheet border-r border-white/[0.07] flex flex-col transition-all duration-300 ease-in-out shrink-0 h-[100dvh] pb-[env(safe-area-inset-bottom)]",
        sidebarOpen ? "translate-x-0" : "-translate-x-full lg:hidden"
      )}>
        {/* Top Header of Sidebar */}
        <div className="p-3.5 flex items-center justify-between border-b border-white/[0.06]">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => navigate('/')}>
            <span className="text-gold font-serif text-lg font-black leading-none">✱</span>
            <span className="font-heading font-black tracking-widest text-sm text-white uppercase">OOC</span>
          </div>
          <button 
            onClick={() => setSidebarOpen(false)}
            className="tap-target w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
            title="Colapsar panel lateral"
          >
            <div className="w-3.5 h-3.5 border border-zinc-400/80 rounded-sm flex items-center">
              <div className="w-1 h-full bg-zinc-400/60" />
            </div>
          </button>
        </div>

        {/* Navigation links */}
        <div className="px-2 py-2 flex flex-col gap-0.5 text-xs text-zinc-400 border-b border-white/[0.06]">
          <button 
            onClick={() => navigate('/')} 
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:text-white hover:bg-white/[0.04] transition-colors text-left cursor-pointer"
          >
            <Search size={14} className="text-zinc-400" />
            <span>Search</span>
          </button>
          <button 
            onClick={() => navigate('/')} 
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-white bg-white/[0.08] font-medium transition-colors text-left cursor-pointer"
          >
            <BookOpen size={14} className="text-gold" />
            <span>Story</span>
          </button>
          <button 
            onClick={() => setShowCast(true)} 
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:text-white hover:bg-white/[0.04] transition-colors text-left cursor-pointer"
          >
            <Smile size={14} className="text-zinc-400" />
            <span>Character</span>
          </button>
          <button 
            onClick={() => setShowLore(true)} 
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:text-white hover:bg-white/[0.04] transition-colors text-left cursor-pointer"
          >
            <Heart size={14} className="text-zinc-400" />
            <span>My Titles</span>
          </button>
          <button 
            onClick={() => setShowActivityLogs(true)} 
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:text-white hover:bg-white/[0.04] transition-colors text-left cursor-pointer"
          >
            <Sparkles size={14} className="text-zinc-400" />
            <span>Notifications</span>
          </button>
        </div>

        {/* History Section */}
        <div className="flex-1 overflow-hidden px-2 py-3 flex flex-col gap-2 min-h-0">
          <div className="px-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-zinc-400 tracking-wider font-mono">History</span>
          </div>

          {/* Story / Character tabs */}
          <div className="flex bg-white/[0.03] p-0.5 rounded-lg border border-white/[0.06] text-[11px]">
            <button 
              onClick={() => setHistoryTab('story')} 
              className={clsx(
                "flex-1 py-1 rounded-md text-center font-medium transition-all cursor-pointer", 
                historyTab === 'story' ? "bg-white/10 text-white shadow-sm" : "text-zinc-400 hover:text-white"
              )}
            >
              Story
            </button>
            <button 
              onClick={() => setHistoryTab('character')} 
              className={clsx(
                "flex-1 py-1 rounded-md text-center font-medium transition-all cursor-pointer", 
                historyTab === 'character' ? "bg-white/10 text-white shadow-sm" : "text-zinc-400 hover:text-white"
              )}
            >
              Character
            </button>
          </div>

          {/* Session Cards */}
          <div className="flex-1 overflow-y-auto flex flex-col justify-end gap-1 pr-0.5">
            {historyConvs.length === 0 ? (
              <p className="text-[11px] text-zinc-400 italic px-2 py-3 text-center">No hay partidas previas</p>
            ) : (
              historyConvs.slice(0, 15).map((c) => {
                const isActive = c.id === activeConvId
                const title = c.title || c.world_name || 'Partida'
                const snippet = c.last_message || (c.world_name ? `Mundo: ${c.world_name}` : 'Aventura activa')
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      if (c.id !== activeConvId) {
                        navigate(`/play/${c.id}`)
                      }
                    }}
                    className={clsx(
                      "w-full flex items-center gap-2.5 p-2 rounded-xl text-left transition-all group relative cursor-pointer",
                      isActive 
                        ? "bg-white/[0.09] text-white border border-white/10 shadow-sm" 
                        : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]"
                    )}
                  >
                    <div className="w-7 h-9 rounded-md overflow-hidden bg-zinc-800 shrink-0 border border-white/10 flex items-center justify-center">
                      {c.avatar_path ? (
                        <img src={c.avatar_path} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[9px] font-bold text-zinc-400 uppercase">{getInitials(title)}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold truncate text-zinc-200 group-hover:text-white">
                        {title}
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate mt-0.5">
                        {snippet}
                      </div>
                    </div>
                    {isActive && (
                      <div className="w-1.5 h-1.5 rounded-full bg-gold shrink-0" />
                    )}
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* Model Footer */}
        <button
          onClick={() => setShowSettings(true)}
          className="p-3 border-t border-white/[0.06] flex items-center gap-2 text-xs text-zinc-400 bg-white/[0.01] hover:bg-white/[0.04] transition-colors cursor-pointer w-full"
          title="Cambiar modelo de IA"
        >
          <div className="w-6 h-6 rounded-full bg-gold/20 border border-gold/40 flex items-center justify-center text-[10px] text-gold-light font-bold shrink-0">
            ✱
          </div>
          <span className="font-medium text-zinc-300 truncate">{activeModelLabel}</span>
          <ChevronRight size={14} className="text-zinc-400 shrink-0 ml-auto" />
        </button>
      </aside>

      {/* Main Content Column (HUD Header + Reading Stream + Chat Bar) */}
      <div className={clsx(
        "flex-1 flex flex-col min-w-0 transition-[padding] duration-300",
        showSheet && "lg:pr-[410px]"
      )}>
        {/* Top HUD Navigation Bar (ooc.ai breadcrumb + model pill + quick actions) */}
        <header className="sticky top-0 z-30 flex items-center justify-between px-3 sm:px-6 py-2.5 bg-obsidian-deepest/90 backdrop-blur-2xl border-b border-white/[0.08] shadow-[0_4px_30px_rgba(0,0,0,0.6)] transform-gpu">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Sidebar toggle button */}
            <button
              onClick={() => setSidebarOpen(prev => !prev)}
              className="tap-target w-8 h-8 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-all cursor-pointer"
              title={sidebarOpen ? "Ocultar panel lateral" : "Mostrar panel lateral"}
              aria-label="Panel lateral"
            >
              <div className="w-3.5 h-3.5 border border-current rounded-sm flex items-center">
                <div className="w-1 h-full bg-current opacity-60" />
              </div>
            </button>

            {/* Breadcrumb: [Avatar] Lumencia Academy > */}
            <div className="flex items-center gap-2 min-w-0">
              {character?.avatar_path && !avatarError ? (
                <img
                  src={character.avatar_path}
                  alt={charName}
                  className="w-7 h-7 rounded-full object-cover border border-gold/40 shadow-sm shrink-0 ring-1 ring-white/10"
                  onError={() => setAvatarError(true)}
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-gradient-to-b from-white/[0.08] to-black/40 border border-gold/30 flex items-center justify-center font-title font-bold text-xs text-gold-light shrink-0">
                  {getInitials(worldInfo?.name || charName)}
                </div>
              )}
              <span className="text-sm font-semibold text-zinc-100 truncate max-w-[180px] sm:max-w-xs">
                {worldInfo?.name || charName}
              </span>
              <ChevronRight size={14} className="text-zinc-400 shrink-0" />
              {worldInfo && (
                <button
                  type="button"
                  onClick={() => setShowWorldEdit(true)}
                  className="text-xs font-normal text-zinc-400 hover:text-gold-light bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 px-2 py-0.5 rounded-lg transition-all hidden md:inline-flex items-center gap-1 group font-mono cursor-pointer active:scale-95"
                  title="Editar este mundo"
                >
                  <Pencil size={10} className="text-zinc-400 group-hover:text-gold shrink-0" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Model Selector Pill: ✱ IA ⌄ */}
            <button
              onClick={() => setShowSettings(true)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 text-xs text-zinc-300 hover:text-white transition-all cursor-pointer font-sans"
              title="Configurar Modelo LLM"
            >
              <span className="text-gold text-xs font-serif font-black">✱</span>
              <span className="font-medium text-xs hidden sm:inline">IA</span>
              <ChevronDown size={12} className="text-zinc-400 ml-0.5" />
            </button>

            {/* Gacha Astral Summon Pill */}
            {Boolean(worldInfo?.has_gacha) && (
              <button 
                onClick={() => setShowGachaModal(true)} 
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-mono font-bold uppercase tracking-wider text-ink bg-gradient-to-r from-gold-bright via-gold to-gold-deep hover:brightness-110 transition-all cursor-pointer active:scale-95 border border-gold-light/40 shadow-sm" 
                title="Invocación Astral / Gacha"
              >
                <Compass size={13} className="text-ink" />
                <span className="hidden sm:inline">Gacha</span>
                <span className="text-[10px] bg-ink text-gold-light font-mono font-bold px-1 py-0.5 rounded-full">★</span>
              </button>
            )}

            {/* Architectural Tool Dock */}
            <div className="hidden sm:flex items-center bg-white/[0.03] backdrop-blur-2xl border border-white/[0.08] p-1 rounded-xl shadow-inner font-mono">

              <button 
                onClick={() => setShowSheet(prev => !prev)} 
                className={clsx(
                  "px-2.5 py-1 rounded-lg text-[11px] font-medium uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer active:scale-95",
                  showSheet 
                    ? "bg-gold/15 text-gold-light border border-gold/40 shadow-[0_0_12px_rgba(207,168,110,0.2)]" 
                    : "text-zinc-400 hover:text-gold-light hover:bg-white/[0.06]"
                )}
                title="Mostrar / Ocultar Ficha RPG y Skills"
              >
                <Shield size={12} className={showSheet ? "text-gold" : "text-zinc-400"} />
                <span>Skills</span>
              </button>
              <button 
                onClick={() => setShowDiceModal(true)} 
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium uppercase tracking-wider text-zinc-400 hover:text-gold-light hover:bg-white/[0.06] active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer" 
                title="Lanzador de Dados RPG"
              >
                <Dices size={12} className="text-zinc-400" />
                <span>Dados</span>
              </button>

            </div>

            {/* Mobile "More" Menu Button & Popover */}
            <div className="relative sm:hidden">
              <button
                onClick={() => setShowMobileMenu(prev => !prev)}
                className="tap-target w-8 h-8 flex items-center justify-center rounded-xl text-zinc-300 hover:text-white bg-white/[0.04] border border-white/[0.08] transition-all cursor-pointer relative active:scale-95"
                title="Más opciones"
              >
                <MoreHorizontal size={16} />
              </button>

              {showMobileMenu && (
                <>
                  <div 
                    className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
                    onClick={() => setShowMobileMenu(false)} 
                  />
                  <div className="absolute top-full right-0 mt-2 z-50 w-56 py-2 bg-obsidian-panel/[0.98] border border-white/[0.08] rounded-2xl shadow-[0_16px_50px_rgba(0,0,0,0.8)] backdrop-blur-2xl animate-fade-in divide-y divide-white/[0.06]">
                    <div className="py-1">
                      <button
                        onClick={() => { setShowSheet(prev => !prev); setShowMobileMenu(false) }}
                        className="w-full px-3.5 py-2 flex items-center gap-3 text-xs font-mono font-medium text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                      >
                        <Shield size={14} className="text-gold shrink-0" />
                        <span className="flex-1">Ficha y Skills</span>
                      </button>
                      <button
                        onClick={() => { setShowDiceModal(true); setShowMobileMenu(false) }}
                        className="w-full px-3.5 py-2 flex items-center gap-3 text-xs font-mono font-medium text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                      >
                        <Dices size={14} className="text-gold shrink-0" />
                        <span>Tirar Dados</span>
                      </button>
                      <button
                        onClick={() => { setShowActivityLogs(true); setShowMobileMenu(false) }}
                        className="w-full px-3.5 py-2 flex items-center gap-3 text-xs font-mono font-medium text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                      >
                        <History size={14} className="text-slate-400 shrink-0" />
                        <span className="flex-1">Registro y XP</span>
                      </button>
                      <button
                        onClick={() => { setShowCast(true); setShowMobileMenu(false) }}
                        className="w-full px-3.5 py-2 flex items-center gap-3 text-xs font-mono font-medium text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                      >
                        <Users size={14} className="text-slate-400 shrink-0" />
                        <span>Elenco ({castList.length})</span>
                      </button>
                      <button
                        onClick={() => { setShowLore(true); setShowMobileMenu(false) }}
                        className="w-full px-3.5 py-2 flex items-center gap-3 text-xs font-mono font-medium text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                      >
                        <BookOpen size={14} className="text-slate-400 shrink-0" />
                        <span>Memoria / Lore</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

      {/* Main Content Area: Centered Reading Stream */}
      <div className="flex-1 flex justify-center px-3 sm:px-6 pt-6 pb-64 w-full mx-auto">
        {/* Main Central Reading Flow (strictly centered OOC.ai layout) */}
        <main className="w-full max-w-2xl sm:max-w-3xl min-w-0 mx-auto">
        {messages.map((msg, idx) => {
          const isTargetAssistant = idx === lastAssistantIdx
          const isTargetUser = idx === lastUserIdx
          return (
            <div key={msg.id} className="group relative scroll-mt-24 message-item">
              {editingId === msg.id ? (
                <MessageEditor
                  message={msg}
                  index={idx}
                  onConfirm={confirmEdit}
                  onConfirmAndRegenerate={confirmEditAndRegenerate}
                  onCancel={cancelEdit}
                  hasSubsequentResponse={idx < messages.length - 1}
                />
              ) : (
                <DialogBox
                  message={msg}
                  characterName={charName}
                  character={character}
                  protagonistName={character?.name || ''}
                  castList={castList}
                  worldInfo={worldInfo}
                  archetypes={archetypes}
                  isStreaming={isStreaming && idx === messages.length - 1}
                  onPolish={msg.role === 'user' ? handlePolishSentMessage : null}
                  isPolishing={polishingMsgId === msg.id}
                  onRegenerate={isTargetAssistant || isTargetUser ? regenerate : null}
                  onContinueGenerating={isTargetAssistant ? handleContinueGenerating : null}
                  onEdit={startEdit}
                  onDelete={handleDeleteMessage}
                />
              )}

              {/* Action Toolbar on Message */}
              {!editingId && (
                <div
                  className={clsx(
                    "absolute z-20 flex items-center gap-0.5 bg-obsidian-panel/95 border border-white/[0.08] rounded-xl px-1.5 py-1 shadow-[0_8px_30px_rgba(0,0,0,0.6)] backdrop-blur-xl transition-all opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto",
                    msg.role === 'user' ? "top-3 right-3" : "top-3 right-2"
                  )}
                >
                  {msg.role === 'user' && (
                    <button
                      onClick={() => handlePolishSentMessage(msg, idx)}
                      disabled={isStreaming || polishingMsgId !== null}
                      className="tap-target text-zinc-400 hover:text-amber-300 hover:bg-amber-500/10 p-1.5 rounded-lg transition-all disabled:opacity-40"
                      title="Mejorar lo que dije y actualizar escena"
                    >
                      <Wand2 size={13} />
                    </button>
                  )}
                  <button onClick={() => startEdit(msg)} className="tap-target text-zinc-400 hover:text-gold-light hover:bg-white/5 p-1.5 rounded-lg transition-all" title="Editar"><Pencil size={13} /></button>
                  {(isTargetAssistant || isTargetUser) && (
                    <button onClick={regenerate} className="tap-target text-zinc-400 hover:text-gold-light hover:bg-white/5 p-1.5 rounded-lg transition-all" title={isTargetUser ? "Generar respuesta" : "Regenerar"}>
                      <RefreshCw size={13} />
                    </button>
                  )}
                  <button onClick={() => handleDeleteMessage(msg.id)} className="tap-target text-zinc-400 hover:text-red-400 hover:bg-red-500/10 p-1.5 rounded-lg transition-all" title="Eliminar"><X size={13} /></button>
                </div>
              )}

              {/* World Tracker Card at the end of the latest assistant message */}
              {msg.role === 'assistant' && !isStreaming && idx === lastAssistantIdx && (
                <div ref={trackerCardRef} className="pt-2">
                  <TrackerCard
                    tracker={tracker}
                    worldInfo={worldInfo}
                    castList={castList}
                    messageContent={msg.content}
                    protagonistName={character?.name || ''}
                    onUpdateTracker={updateTracker}
                    onRefreshTracker={refreshTracker}
                  />
                </div>
              )}
            </div>
          )
        })}

        {/* Unanswered user message CTA if stream was interrupted */}
        {!isStreaming && messages.length > 0 && messages[messages.length - 1].role === 'user' && !error && (
          <div className="my-6 flex items-center justify-center animate-fade-in">
            <button
              type="button"
              onClick={regenerate}
              className="px-5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-accent/40 text-slate-200 hover:text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer active:scale-95"
              title="Generar la respuesta del narrador para tu mensaje"
            >
              <Play size={13} fill="currentColor" className="text-accent" />
              <span>Generar respuesta del narrador</span>
            </button>
          </div>
        )}

        {/* Streaming In-Progress */}
        {isStreaming && !streamingText && (
          <div className="my-8 flex flex-col items-center gap-2.5 animate-fade-in">
            <div className="relative w-6 h-6">
              <div className="absolute inset-0 rounded-full border border-white/10" />
              <span className="absolute inset-0 rounded-full border border-t-accent border-r-accent/60 border-b-transparent border-l-transparent animate-spin" />
            </div>
            <p className="text-zinc-400 text-xs font-mono">Escribiendo escena...</p>
          </div>
        )}

        {isStreaming && streamingText && (
          <DialogBox
            message={{ role: 'assistant', content: '' }}
            characterName={charName}
            character={character}
            protagonistName={character?.name || ''}
            castList={castList}
            worldInfo={worldInfo}
            archetypes={Array.isArray(worldInfo?.tracker_config?.archetypes) ? worldInfo.tracker_config.archetypes : (worldInfo?.tracker_config?.archetypes?.list || [])}
            isStreaming={true}
            streamingText={streamingText}
            isCurrentStreaming={true}
          />
        )}

        {error && (
          <div className="my-4 bg-red-950/40 border border-red-500/40 text-red-200 rounded-[2px] px-4 py-3 text-xs flex items-center justify-between gap-3 animate-fade-in font-mono">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-sm shrink-0">⚠️</span>
              <span className="font-normal text-red-200/90 font-sans">{error}</span>
            </div>
            <button
              onClick={regenerate}
              disabled={isStreaming}
              className="px-3 py-1 rounded-[2px] bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-100 text-xs font-mono font-medium flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
              title="Reintentar generar respuesta"
            >
              <RefreshCw size={11} className={isStreaming ? "animate-spin" : ""} />
              <span>Reintentar</span>
            </button>
          </div>
        )}

        {/* On-demand Button to generate suggested choices with AI */}
        {!isStreaming && lastAssistant && suggestedChoices.length === 0 && loadingSuggestionsId !== lastAssistant.id && (
          <div className="my-6 flex items-center justify-center animate-fade-in">
            <button
              type="button"
              onClick={() => fetchAiSuggestions(lastAssistant.id, false)}
              className="px-5 py-2.5 rounded-2xl bg-obsidian-panel/90 hover:bg-[#151824]/95 border border-white/[0.08] hover:border-gold/60 text-zinc-300 hover:text-gold-light text-xs font-mono font-semibold uppercase tracking-wider flex items-center gap-2.5 transition-all duration-200 cursor-pointer shadow-[0_8px_30px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl active:scale-95 group"
              title="Pedir a la IA 3 sugerencias para responder y enriquecer la escena"
            >
              <Compass size={14} className="text-gold group-hover:rotate-45 transition-transform" />
              <span>Sugerir opciones de acción</span>
            </button>
          </div>
        )}

        {/* Loading AI Suggestions */}
        {!isStreaming && loadingSuggestionsId === lastAssistant?.id && suggestedChoices.length === 0 && (
          <div className="my-5 space-y-2 animate-fade-in">
            <div className="text-[11px] font-mono font-medium text-zinc-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Compass size={11} className="text-gold animate-spin" />
              <span>Generando opciones de acción...</span>
            </div>
            {[1, 2, 3].map(n => (
              <div key={n} className="h-11 rounded-xl bg-white/[0.02] border border-white/[0.06] animate-pulse flex items-center px-4">
                <div className="h-2 rounded-full bg-white/[0.06] flex-1 max-w-[65%]" />
              </div>
            ))}
          </div>
        )}

        {/* 3 Interactive Suggested Choice Cards inside the scroll stream */}
        {!isStreaming && suggestedChoices.length > 0 && (
          <div className="my-6 space-y-2.5 animate-fade-in">
            <div className="flex items-center justify-between mb-1.5 px-0.5">
              <div className="text-[11px] font-mono font-medium text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                <Compass size={11} className="text-gold" />
                <span>Opciones de acción</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => lastAssistant?.id && fetchAiSuggestions(lastAssistant.id, true)}
                  className="text-[11px] font-mono text-zinc-400 hover:text-gold-light flex items-center gap-1 transition-colors px-2 py-0.5 rounded-lg hover:bg-white/[0.06] active:scale-95"
                  title="Generar 3 opciones nuevas con la IA"
                  disabled={loadingSuggestionsId === lastAssistant?.id}
                >
                  <RefreshCw size={11} className={clsx(loadingSuggestionsId === lastAssistant?.id && 'animate-spin')} />
                  <span>Nuevas ideas</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDynamicSuggestions(prev => ({ ...prev, [lastAssistant.id]: [] }))}
                  className="text-[11px] text-zinc-400 hover:text-zinc-300 p-1 rounded-lg hover:bg-white/5 transition-colors"
                  title="Ocultar sugerencias"
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            {suggestedChoices.map((choice, i) => (
              <div
                key={i}
                onClick={() => {
                  inputBarRef.current?.insertText(choice.rawText)
                }}
                style={{
                  animationDelay: `${i * 50}ms`,
                  animationFillMode: 'both'
                }}
                className="group relative bg-obsidian-sunken/90 hover:bg-[#151824]/95 border border-white/[0.08] hover:border-gold/60 rounded-2xl px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition-all duration-200 shadow-[0_8px_30px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl active:scale-[0.98] animate-item-appear"
                title="Hacer clic para insertar en el chat y personalizar"
              >
                <div className="p-1 text-zinc-400 group-hover:text-gold transition-colors shrink-0">
                  <Pencil size={13} />
                </div>

                <p className="flex-1 text-xs sm:text-[13.5px] leading-relaxed select-none">
                  {choice.action && <span className="text-prose-action italic mr-2">{choice.action}</span>}
                  <span className="font-medium text-prose-player group-hover:text-[#fbf9f5] transition-colors">{choice.quote}</span>
                </p>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleSend(choice.rawText)
                  }}
                  className="tap-target w-8 h-8 rounded-xl border border-gold/30 bg-gold/15 text-gold hover:bg-gold hover:text-ink flex items-center justify-center transition-all shrink-0 shadow-sm active:scale-90 cursor-pointer"
                  title="Enviar directamente ▶"
                >
                  <ArrowUp size={14} className="hover:-translate-y-0.5 transition-transform" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div ref={messagesEndRef} />
      </main>
      </div>
      </div>

      {/* ─── Persistent Right Sidebar (Ficha y Skills) ─── */}
      {showSheet && (
        <>
          {/* Mobile Overlay (tap outside to close on phone) */}
          <div 
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
            onClick={() => setShowSheet(false)} 
          />

          <aside 
            className="fixed inset-y-0 right-0 z-40 w-full sm:w-[390px] lg:w-[410px] h-[100dvh] pb-[env(safe-area-inset-bottom)] bg-obsidian-sheet/[0.98] border-l border-white/[0.08] shadow-[-16px_0_40px_rgba(0,0,0,0.7)] backdrop-blur-2xl flex flex-col animate-slide-in-right"
          >
            <CharacterSheetSidebar 
              conversationId={activeConvId} 
              isOpen={showSheet} 
              onClose={() => setShowSheet(false)}
              latestUpdates={rpgUpdatesTrigger}
              tracker={tracker}
              onUpdateTracker={updateTracker}
              onRefreshTracker={refreshTracker}
              worldInfo={worldInfo}
            />
          </aside>
        </>
      )}

      {/* Floating Bottom Input Bar */}
      <ChatInputBar
        ref={inputBarRef}
        isStreaming={isStreaming}
        activeConvId={activeConvId}
        onSendMessage={sendMessage}
        onStop={stopStreaming}
        onOpenDice={() => setShowDiceModal(true)}
        onScrollToBottom={() => scrollToBottom(true)}
        showSheet={showSheet}
        castList={castList}
        sidebarOpen={sidebarOpen}
      />

      {/* Panels */}
      {activeConvId && (
        <CastManager conversationId={activeConvId} isOpen={showCast} onClose={() => setShowCast(false)} onCastChange={setCastList} />
      )}
      <LorePanel conversationId={activeConvId} isOpen={showLore} onClose={() => setShowLore(false)} />
      <LLMSettings isOpen={showSettings} onClose={handleSettingsClose} />
      <DiceRoller isOpen={showDiceModal} onClose={() => setShowDiceModal(false)} onInsertToChat={handleInsertDiceResult} />
      <ActivityLogModal 
        isOpen={showActivityLogs} 
        onClose={() => setShowActivityLogs(false)} 
        logs={activityLogs} 
        onClear={handleClearLogs} 
      />
      {Boolean(worldInfo?.has_gacha) && (
        <GachaModal
          conversationId={activeConvId}
          isOpen={showGachaModal}
          onClose={() => setShowGachaModal(false)}
          onPullCompleted={handleGachaPullCompleted}
        />
      )}
      {/* World Edit Modal */}
      {showWorldEdit && worldInfo && (
        <WorldEditModal
          world={worldInfo}
          isOpen={showWorldEdit}
          onClose={() => setShowWorldEdit(false)}
          onWorldUpdated={async (updated) => {
            if (worldInfo?.id) {
              try {
                const fresh = await api.getWorld(worldInfo.id)
                setWorldInfo(fresh)
              } catch (e) {
                if (updated) setWorldInfo(updated)
              }
            }
            setShowWorldEdit(false)
          }}
        />
      )}
    </div>
  )
}