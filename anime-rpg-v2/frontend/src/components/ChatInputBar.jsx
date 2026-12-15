/**
 * ChatInputBar.jsx — Isolated high-performance floating input bar.
 * Keeps input state local to avoid re-rendering the entire GameScreen & message list on every keystroke.
 */
import React, { useState, useRef, useImperativeHandle, forwardRef, useCallback, useMemo, useEffect } from 'react'
import { Wand2, Undo2, Smile, Dices, Play, ChevronDown, Flame, Eye, X, Square } from 'lucide-react'
import { api } from '../lib/api.js'
import { readStorage, readStoredBool, writeStorage } from '../lib/storage.js'

function isTouchPrimaryDevice() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(hover: hover) and (pointer: fine)').matches
}

const ChatInputBar = forwardRef(function ChatInputBar({
  isStreaming,
  activeConvId,
  onSendMessage,
  onStop,
  onOpenDice,
  onScrollToBottom,
  showSheet,
  castList = [],
  sidebarOpen = false,
}, ref) {
  const [input, setInput] = useState('')
  const [originalInput, setOriginalInput] = useState(null)
  const [isPolishing, setIsPolishing] = useState(false)
  const [activeVisualCast, setActiveVisualCast] = useState(null)
  const [showVisualMenu, setShowVisualMenu] = useState(false)

  const castWithAvatars = useMemo(() => castList?.filter(c => c?.avatar_path?.trim()) || [], [castList])
  const [autoPolish, setAutoPolish] = useState(() => readStoredBool('auto_polish_dialogue'))
  const [intimateMode, setIntimateMode] = useState(() => readStoredBool('intimate_mode_active'))

  const textareaRef = useRef(null)
  const isTouchDevice = useMemo(() => isTouchPrimaryDevice(), [])

  // Mantiene la altura del área de texto sincronizada al escribir varias líneas o vaciar el mensaje.
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`
  }, [input])

  // Expose imperative methods to parent (e.g. for dice roll insertion or focus)
  useImperativeHandle(ref, () => ({
    insertText: (text) => {
      setInput(prev => (prev ? `${prev.trim()} ${text}` : text))
      setTimeout(() => {
        textareaRef.current?.focus()
      }, 20)
    },
    focus: () => {
      textareaRef.current?.focus()
    },
    clear: () => {
      setInput('')
      setOriginalInput(null)
    }
  }), [])

  function toggleAutoPolish() {
    setAutoPolish(prev => {
      const next = !prev
      writeStorage('auto_polish_dialogue', next)
      return next
    })
  }

  function toggleIntimateMode() {
    setIntimateMode(prev => {
      const next = !prev
      writeStorage('intimate_mode_active', next)
      return next
    })
  }

  const handleSend = useCallback(async () => {
    const text = input.trim() || 'Continuar'
    if (!text || isStreaming || isPolishing) return

    const visualIdToSend = activeVisualCast ? activeVisualCast.id : null
    setInput('')
    setOriginalInput(null)
    setActiveVisualCast(null)
    setShowVisualMenu(false)

    let messageToSend = text
    if (autoPolish && text !== 'Continuar') {
      setIsPolishing(true)
      try {
        const res = await api.polishDialogue({
          text,
          conversation_id: activeConvId,
        })
        if (res?.text) messageToSend = res.text
      } catch (err) {
        console.error("Error en auto-mejora de trama:", err)
      } finally {
        setIsPolishing(false)
      }
    }

    await onSendMessage(messageToSend, { is_intimate: intimateMode, visual_cast_id: visualIdToSend })
    textareaRef.current?.focus()
  }, [input, isStreaming, isPolishing, autoPolish, intimateMode, activeConvId, onSendMessage, activeVisualCast])

  function handleKeyDown(e) {
    if (e.key !== 'Enter' || e.nativeEvent?.isComposing) return
    if (isTouchDevice) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        handleSend()
      }
      return
    }
    if (!e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  function insertShortcut(wrapper) {
    const el = textareaRef.current
    if (!el) return
    const start = el.selectionStart ?? input.length
    const end = el.selectionEnd ?? input.length
    const selected = input.substring(start, end)

    let replacement = ''
    let newCursorPos = start

    if (wrapper === '*') {
      if (selected) {
        replacement = `*${selected}*`
        newCursorPos = start + replacement.length
      } else {
        replacement = '**'
        newCursorPos = start + 1
      }
    } else if (wrapper === '/') {
      replacement = `/${selected}`
      newCursorPos = start + replacement.length
    }

    const nextVal = input.substring(0, start) + replacement + input.substring(end)
    setInput(nextVal)
    setTimeout(() => {
      el.focus()
      el.setSelectionRange(newCursorPos, newCursorPos)
    }, 10)
  }

  async function handlePolish() {
    const text = input.trim()
    if (!text || isPolishing || isStreaming) return
    setIsPolishing(true)
    try {
      setOriginalInput(input)
      const res = await api.polishDialogue({
        text,
        conversation_id: activeConvId
      })
      if (res?.text) {
        setInput(res.text)
        textareaRef.current?.focus()
      }
    } catch (err) {
      console.error("Error al mejorar diálogo:", err)
    } finally {
      setIsPolishing(false)
    }
  }

  function handleUndoPolish() {
    if (originalInput !== null) {
      setInput(originalInput)
      setOriginalInput(null)
      textareaRef.current?.focus()
    }
  }

  const [showSlashTooltip, setShowSlashTooltip] = useState(() => {
    return readStorage('dismiss_slash_tooltip') !== 'true'
  })

  return (
    <div 
      className={`fixed bottom-3 sm:bottom-4 z-20 px-3 sm:px-6 pointer-events-none transition-all duration-300 ${
        sidebarOpen ? 'left-0 lg:left-64' : 'left-0'
      } ${
        showSheet ? 'right-0 lg:right-[410px]' : 'right-0'
      }`}
      style={{
        bottom: 'max(0.75rem, env(safe-area-inset-bottom, 0.75rem))',
      }}
    >
      <div className="w-full flex justify-center items-end relative mx-auto">
        
        {/* Main Input Column — strictly mirrors central reading flow */}
        <div className="w-full max-w-2xl sm:max-w-3xl min-w-0 pointer-events-auto relative mx-auto">
          
          {/* Floating Scroll-to-Bottom Button */}
          {onScrollToBottom && (
            <button 
              type="button"
              onClick={onScrollToBottom} 
              className="tap-target absolute -top-11 right-1 z-20 w-9 h-9 flex items-center justify-center rounded-full bg-obsidian-panel/90 border border-white/15 text-zinc-300 hover:text-white shadow-[0_4px_16px_rgba(0,0,0,0.6)] active:scale-90 transition-all duration-200 cursor-pointer backdrop-blur-xl touch-manipulation"
              title="Bajar al final"
            >
              <ChevronDown size={18} />
            </button>
          )}

          <div className={`bg-obsidian-sunken/90 border rounded-2xl p-3 sm:p-3.5 shadow-[0_16px_40px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl transition-all duration-300 space-y-2.5 relative ${
            isStreaming
              ? 'border-gold/35 shadow-[0_16px_40px_rgba(0,0,0,0.7),0_0_24px_rgba(207,168,110,0.1),inset_0_1px_0_rgba(255,255,255,0.15)]'
              : intimateMode
                ? 'border-rose-500/40 focus-within:border-rose-400/70 focus-within:shadow-[0_16px_40px_rgba(244,63,94,0.15)]'
                : 'border-white/[0.08] focus-within:border-white/30 focus-within:shadow-[0_16px_40px_rgba(0,0,0,0.8)]'
          }`}>
            {/* Streaming Active Floating Pill */}
            {isStreaming && (
              <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center pointer-events-none animate-fade-in select-none">
                <div className="px-3 py-0.5 rounded-full bg-obsidian-panel/95 border border-gold/40 shadow-[0_4px_16px_rgba(0,0,0,0.6)] backdrop-blur-xl flex items-center gap-1.5 text-[10px] font-mono text-gold-light">
                  <span className="w-1.5 h-1.5 rounded-full bg-gold animate-ping" />
                  <span>Game Master narrando...</span>
                </div>
              </div>
            )}
            {/* Intimate Mode Active Indicator */}
            {intimateMode && originalInput === null && (
              <div className="flex items-center justify-between bg-rose-950/30 border border-rose-500/30 text-rose-200/90 text-xs rounded-xl px-3 py-1.5 animate-fade-in shadow-sm font-mono">
                <span className="flex items-center gap-1.5 font-medium">
                  <Flame size={13} className="text-rose-400 shrink-0" />
                  <span>Modo Íntimo activo (Dolphin 12B)</span>
                </span>
                <span className="text-[10px] text-rose-400/80 font-mono hidden sm:inline">Sensual</span>
              </div>
            )}

            {/* Polish Undo Banner */}
            {originalInput !== null && (
              <div className="flex items-center justify-between bg-white/[0.03] border border-white/10 text-gold-light text-xs rounded-xl px-3 py-1.5 animate-fade-in font-mono">
                <span className="flex items-center gap-1.5 font-medium">
                  <Wand2 size={13} className="text-gold shrink-0" />
                  <span>Diálogo enriquecido con IA</span>
                </span>
                <button
                  type="button"
                  onClick={handleUndoPolish}
                  className="flex items-center gap-1 hover:text-white underline underline-offset-2 transition-colors font-medium cursor-pointer"
                >
                  <Undo2 size={12} /> Deshacer
                </button>
              </div>
            )}

            {/* Multimodal Active Visual Focus Chip */}
            {activeVisualCast && (
              <div className="flex items-center justify-between bg-black/40 border border-white/10 px-3 py-1.5 rounded-xl text-xs text-slate-200 animate-fade-in font-mono">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={activeVisualCast.avatar_path}
                    alt={activeVisualCast.name}
                    className="w-5 h-5 rounded-md object-cover shrink-0 border border-gold-brown/50"
                  />
                  <span className="font-medium text-gold shrink-0">Visión Activa:</span>
                  <span className="text-white font-medium truncate">{activeVisualCast.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveVisualCast(null)}
                  className="tap-target text-slate-400 hover:text-white p-0.5 rounded-md cursor-pointer transition-colors ml-2 shrink-0"
                  title="Quitar visión activa"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            {/* Input Textarea */}
            <textarea
              ref={textareaRef}
              enterKeyHint={isTouchDevice ? 'enter' : 'send'}
              className="w-full bg-transparent text-sm text-zinc-100 placeholder-zinc-400 focus:outline-none resize-none leading-relaxed min-h-[46px] max-h-36 font-sans"
              rows={2}
              placeholder={
                isPolishing
                  ? 'Enriqueciendo tu diálogo con la IA...'
                  : isStreaming
                  ? (intimateMode ? 'El narrador íntimo está escribiendo...' : 'El narrador está escribiendo...')
                  : intimateMode
                  ? 'Modo Íntimo activo... Describe tu acción íntima'
                  : 'Escribe tu acción o diálogo... (*acción*, /nota)'
              }
              value={input}
              onChange={e => {
                const val = e.target.value
                setInput(val)
                if (originalInput !== null && val === '') setOriginalInput(null)
              }}
              onKeyDown={handleKeyDown}
            />

            {/* Bottom Toolbar inside input card (ooc.ai layout) */}
            <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
              <div className="flex items-center gap-1.5 select-none flex-wrap">
                {/* ✱ Star action trigger */}
                <button
                  type="button"
                  onClick={() => insertShortcut('*')}
                  className="tap-target w-8 h-8 flex items-center justify-center font-mono font-bold text-sm text-zinc-400 hover:text-amber-300 hover:bg-white/[0.06] active:scale-90 rounded-lg transition-all cursor-pointer"
                  title="Acción dramática (*acción*)"
                >
                  ✱
                </button>

                {/* / Slash command trigger */}
                <button
                  type="button"
                  onClick={() => {
                    insertShortcut('/')
                    setShowSlashTooltip(false)
                    writeStorage('dismiss_slash_tooltip', true)
                  }}
                  className="tap-target w-8 h-8 flex items-center justify-center font-mono font-bold text-sm text-zinc-400 hover:text-white hover:bg-white/[0.06] active:scale-90 rounded-lg transition-all cursor-pointer"
                  title="Comando o susurro (/comando)"
                >
                  /
                </button>

                {/* 🎲 Dice trigger */}
                <button
                  type="button"
                  onClick={onOpenDice}
                  className="tap-target w-8 h-8 flex items-center justify-center text-zinc-400 hover:text-amber-300 hover:bg-white/[0.06] active:scale-90 rounded-lg transition-all cursor-pointer"
                  title="Tirar dados RPG (d20, d6, d100...)"
                >
                  <Dices size={16} />
                </button>

                {/* AI Dialogue Polish trigger */}
                <button
                  type="button"
                  onClick={handlePolish}
                  disabled={isStreaming || isPolishing || !input.trim()}
                  className="tap-target w-8 h-8 flex items-center justify-center text-zinc-400 hover:text-amber-300 hover:bg-white/[0.06] active:scale-90 rounded-lg transition-all cursor-pointer disabled:opacity-30"
                  title="Mejorar prosa con IA"
                >
                  <Smile size={16} />
                </button>

                {/* Subtle Divider */}
                <div className="w-[1px] h-3.5 bg-white/10 mx-1 hidden sm:block" />

                {/* Mode Toggles */}
                <button
                  type="button"
                  onClick={toggleAutoPolish}
                  className={`tap-target px-2.5 py-1 rounded-xl font-mono text-[10px] tracking-wider uppercase flex items-center gap-1 transition-all cursor-pointer active:scale-95 border ${
                    autoPolish
                      ? 'bg-amber-400/15 text-amber-300 border-amber-400/40 font-semibold'
                      : 'border-white/[0.08] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05]'
                  }`}
                  title="Auto-mejorar trama con IA"
                >
                  <Wand2 size={11} className={autoPolish ? "text-amber-400" : "text-zinc-400"} />
                  <span className="hidden sm:inline">Auto-IA</span>
                  <span>{autoPolish ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleIntimateMode}
                  className={`tap-target px-2.5 py-1 rounded-xl font-mono text-[10px] tracking-wider uppercase flex items-center gap-1 transition-all cursor-pointer active:scale-95 border ${
                    intimateMode
                      ? 'bg-rose-500/20 text-rose-200 border-rose-500/40 font-semibold'
                      : 'border-white/[0.08] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05]'
                  }`}
                  title="Modo Íntimo y Romance"
                >
                  <Flame size={11} className={intimateMode ? "text-rose-400" : "text-zinc-400"} />
                  <span className="hidden sm:inline">Íntimo</span>
                  <span>{intimateMode ? 'ON' : 'OFF'}</span>
                </button>

                {/* Vision Multimodal Focus Dropdown Button */}
                {castWithAvatars.length > 0 && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowVisualMenu(prev => !prev)}
                      className={`tap-target px-2.5 py-1 rounded-xl font-mono text-[10px] tracking-wider uppercase flex items-center gap-1 transition-all cursor-pointer active:scale-95 border ${
                        activeVisualCast
                          ? 'bg-amber-400/15 text-amber-300 border-amber-400/40 font-semibold'
                          : 'border-white/[0.08] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05]'
                      }`}
                      title="Visión IA: enfocar personaje"
                    >
                      <Eye size={12} className={activeVisualCast ? "text-amber-400" : "text-zinc-400"} />
                      <span className="hidden sm:inline">Visión</span>
                      {activeVisualCast && (
                        <span className="font-semibold text-white max-w-[65px] truncate">({activeVisualCast.name})</span>
                      )}
                    </button>

                    {showVisualMenu && (
                      <div className="absolute bottom-full mb-2 left-0 w-64 bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.85)] backdrop-blur-2xl p-2 z-50 animate-fade-in space-y-1 font-mono">
                        <div className="px-2 py-1.5 text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between border-b border-white/[0.08]">
                          <span>Enfocar Visión</span>
                          <button
                            type="button"
                            onClick={() => setShowVisualMenu(false)}
                            className="text-zinc-400 hover:text-white p-0.5 cursor-pointer rounded-md"
                          >
                            <X size={12} />
                          </button>
                        </div>
                        <div className="max-h-56 overflow-y-auto space-y-1 py-1 custom-scrollbar">
                          {castWithAvatars.map(char => (
                            <button
                              key={char.id}
                              type="button"
                              onClick={() => {
                                setActiveVisualCast(char)
                                setShowVisualMenu(false)
                                textareaRef.current?.focus()
                              }}
                              className={`w-full flex items-center gap-2.5 p-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                                activeVisualCast?.id === char.id
                                  ? 'bg-amber-400/15 text-amber-300 border border-amber-400/40'
                                  : 'hover:bg-white/[0.06] text-zinc-300 border border-transparent'
                              }`}
                            >
                              <img
                                src={char.avatar_path}
                                alt={char.name}
                                className="w-7 h-7 rounded-lg object-cover shrink-0 border border-white/10"
                              />
                              <div className="min-w-0 flex-1 font-sans">
                                <p className="font-medium truncate text-white">{char.name}</p>
                                <p className="text-[10px] text-zinc-400 truncate">{char.role || 'Elenco'}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Botón principal. Mientras el narrador escribe se convierte en
                  «Detener»: antes era un botón desactivado con un spinner, así
                  que no había forma de cancelar una respuesta en curso. */}
              <div className="flex items-center gap-2 select-none">
                <button
                  type="button"
                  onClick={() => insertShortcut('*')}
                  className="tap-target w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.06] border border-white/10 text-zinc-300 hover:text-white hover:bg-white/[0.12] flex items-center justify-center font-mono font-bold text-base transition-all duration-200 active:scale-95 cursor-pointer shrink-0"
                  title="Insertar * para una acción"
                >
                  *
                </button>
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStop}
                    className="tap-target w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gold hover:bg-accent-hover text-ink shadow-[0_4px_16px_rgba(207,168,110,0.35)] flex items-center justify-center transition-all duration-200 active:scale-95 cursor-pointer shrink-0"
                    title="Detener la generación"
                  >
                    <Square size={12} className="fill-ink" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSend}
                    disabled={isPolishing}
                    className="tap-target w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white hover:bg-zinc-200 text-black shadow-[0_4px_16px_rgba(255,255,255,0.2)] flex items-center justify-center transition-all duration-200 active:scale-95 cursor-pointer disabled:opacity-40 shrink-0"
                    title={input.trim() ? "Enviar mensaje" : "Continuar historia ▶"}
                  >
                    <Play size={14} className="fill-black ml-0.5" />
                  </button>
                )}
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  )
})

export default React.memo(ChatInputBar)
