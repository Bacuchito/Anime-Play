/**
 * useChat â€” custom hook for streaming LLM responses via SSE.
 *
 * Manages message history, sends messages to the backend,
 * handles streaming chunks, and exposes regenerate/edit actions.
 */
import { useState, useCallback, useRef } from 'react'
import { api } from '../lib/api'
import { readStoredBool } from '../lib/storage.js'

export function useChat(conversationId, onTurnCompleted, protagonistName = '') {
  const [messages, setMessages]     = useState([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [streamingText, setStreamingText] = useState('')
  const [error, setError]           = useState(null)
  const abortRef                    = useRef(null)
  const isSendingRef                = useRef(false)
  const activeRequestIdRef          = useRef(0)

  // El texto en streaming se agrupa a un fotograma como máximo. Sin esto, cada
  // fragmento SSE provocaba un re-render del árbol completo y un re-parseo del
  // texto ya acumulado: coste cuadrático con la longitud de la respuesta.
  const pendingTextRef              = useRef('')
  const rafRef                      = useRef(0)

  const flushStreamingText = useCallback(() => {
    rafRef.current = 0
    setStreamingText(pendingTextRef.current)
  }, [])

  const scheduleStreamingText = useCallback((text) => {
    pendingTextRef.current = text
    if (!rafRef.current) rafRef.current = requestAnimationFrame(flushStreamingText)
  }, [flushStreamingText])

  const cancelPendingStream = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    pendingTextRef.current = ''
  }, [])

  // Detiene la generación en curso. abortRef guarda un AbortController real:
  // antes guardaba un ReadableStreamDefaultReader, que no cancela la petición.
  const stopStreaming = useCallback(() => {
    abortRef.current?.abort()
    cancelPendingStream()
    setStreamingText('')
    setIsStreaming(false)
    isSendingRef.current = false
  }, [cancelPendingStream])

  // ── Load history ────────────────────────────────────────────────────────────
  const loadMessages = useCallback(async () => {
    if (!conversationId) return
    try {
      const msgs = await api.getMessages(conversationId)
      setMessages(msgs)
    } catch (e) {
      setError(e.message)
    }
  }, [conversationId])

  // ── Send message with SSE streaming ─────────────────────────────────────────
  const sendMessage = useCallback(async (userText, options = {}) => {
    if (!userText.trim() || isStreaming || isSendingRef.current) return
    isSendingRef.current = true
    const currentReqId = ++activeRequestIdRef.current
    setError(null)

    // Optimistically add user message
    const userMsg = {
      id: Date.now(),
      role: 'user',
      content: userText,
      created_at: new Date().toISOString(),
      conversation_id: conversationId,
    }
    setMessages(prev => [...prev, userMsg])
    setIsStreaming(true)
    setStreamingText('')

    try {
      const controller = new AbortController()
      abortRef.current = controller

      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': import.meta.env.VITE_ANIMERPG_API_KEY || '',
        },
        body: JSON.stringify({
          conversation_id: conversationId,
          message: userText,
          protagonist_name: protagonistName || '',
          is_intimate: options?.is_intimate !== undefined
            ? Boolean(options.is_intimate)
            : (readStoredBool('intimate_mode_active')),
          visual_cast_id: options?.visual_cast_id || null,
        }),
      })

      if (!response.ok) {
        throw new Error(`Error del servidor: ${response.status}`)
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let fullText = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() // keep incomplete line

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const raw = line.slice(6).trim()
          if (!raw) continue

          let parsed = null
          try {
            parsed = JSON.parse(raw)
          } catch (parseErr) {
            // Skip malformed lines
            continue
          }

          if (parsed.error) {
            setError(parsed.error)
            throw new Error(parsed.error)
          }

          if (parsed.chunk) {
            fullText += parsed.chunk
            scheduleStreamingText(fullText)
          }

          if (parsed.done) {
            // ── Unblock UI immediately ────────────────────────────────────────
            const assistantMsg = {
              id: parsed.assistant_message_id || (Date.now() + 1),
              role: 'assistant',
              content: parsed.full || fullText,
              created_at: new Date().toISOString(),
              conversation_id: conversationId,
            }
            setMessages(prev => {
              const updated = [...prev]
              if (parsed.user_message_id) {
                for (let i = updated.length - 1; i >= 0; i--) {
                  if (updated[i].role === 'user' && (typeof updated[i].id !== 'number' || updated[i].id > 1000000000000)) {
                    updated[i] = { ...updated[i], id: parsed.user_message_id }
                    break
                  }
                }
              }
              return [...updated, assistantMsg]
            })
            cancelPendingStream()
            setStreamingText('')
            // Allow the user to type again right away — don't wait for rpg_update
            setIsStreaming(false)
            isSendingRef.current = false

            // 'done' carries empty arrays now; real RPG data arrives in 'rpg_update'
            // Still call onTurnCompleted so lore/cast from 'done' (if any) are handled
            if (onTurnCompleted) {
              onTurnCompleted({
                newLore: parsed.new_lore || [],
                newCast: parsed.new_cast || [],
                skillUpdates: parsed.skill_updates || [],
                statUpdates: parsed.stat_updates || [],
                newSkills: parsed.new_skills || [],
                affinityUpdates: parsed.affinity_updates || [],
                sheetUpdates: parsed.sheet_updates || {},
                inventoryUpdates: parsed.inventory_updates || null,
              })
            }
          }

          // ── RPG update arrives ~5-25s later from background extraction ─────
          if (parsed.rpg_update && onTurnCompleted) {
            onTurnCompleted({
              rpgUpdate: true,
              newLore: parsed.new_lore || [],
              newCast: parsed.new_cast || [],
              skillUpdates: parsed.skill_updates || [],
              statUpdates: parsed.stat_updates || [],
              newSkills: parsed.new_skills || [],
              affinityUpdates: parsed.affinity_updates || [],
              sheetUpdates: parsed.sheet_updates || {},
              inventoryUpdates: parsed.inventory_updates || null,
              trackerUpdated: parsed.tracker_updated || false,
            })
          }
        }
      }
    } catch (e) {
      cancelPendingStream()
      if (e.name === 'AbortError') {
        // El jugador detuvo la generación. No es un error: el estado ya lo
        // limpió stopStreaming. Queda el CTA "Generar respuesta del narrador".
        setStreamingText('')
      } else if (activeRequestIdRef.current === currentReqId) {
        setError(e.message)
        setStreamingText('')
      }
    } finally {
      if (activeRequestIdRef.current === currentReqId) {
        isSendingRef.current = false
        setIsStreaming(false)
        abortRef.current = null
      }
    }
  }, [conversationId, isStreaming, onTurnCompleted, scheduleStreamingText, cancelPendingStream])


  // ── Regenerate / Retry last response ──────────────────────────────────────
  const regenerate = useCallback(async (options = {}) => {
    if (isStreaming) return
    setError(null)

    // Find last user message
    const msgs = [...messages]
    let lastUserMsg = null
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') {
        lastUserMsg = msgs[i].content
        break
      }
    }
    if (!lastUserMsg) return

    const isLastMsgUser = msgs.length > 0 && msgs[msgs.length - 1].role === 'user'

    // Remove from UI
    setMessages(prev => {
      const copy = [...prev]
      if (isLastMsgUser) {
        if (copy.length && copy[copy.length - 1].role === 'user') copy.pop()
      } else {
        while (copy.length && copy[copy.length - 1].role === 'assistant') copy.pop()
        if (copy.length && copy[copy.length - 1].role === 'user') copy.pop()
      }
      return copy
    })

    // Delete trailing turn from DB safely
    try {
      await api.deleteLastTwo(conversationId)
    } catch (err) {
      console.warn('Could not delete last turn before retry:', err)
    }

    // Re-send user message to trigger generation
    await sendMessage(lastUserMsg, options)
  }, [messages, conversationId, isStreaming, sendMessage])

  // ── Edit a message ────────────────────────────────────────────────────────────────
  const editMessage = useCallback(async (messageId, newContent, extra = {}) => {
    const payloadExtra = {
      conversation_id: conversationId,
      ...extra,
    }
    const updated = await api.updateMessage(messageId, newContent, payloadExtra)
    setMessages(prev =>
      prev.map(m => {
        if (m.id === messageId || (updated?.id && m.id === updated.id)) {
          return updated ? { ...m, ...updated, content: newContent } : { ...m, content: newContent }
        }
        return m
      })
    )
    return updated
  }, [conversationId])

  // ── Delete a message ─────────────────────────────────────────────────────────────
  const deleteMessage = useCallback(async (messageId) => {
    try {
      await api.deleteMessage(messageId)
    } catch (e) {
      console.warn("Error deleting message from backend:", e)
    }
    setMessages(prev => prev.filter(m => m.id !== messageId))
  }, [])

  return {
    messages,
    setMessages,
    isStreaming,
    streamingText,
    error,
    loadMessages,
    sendMessage,
    stopStreaming,
    regenerate,
    editMessage,
    deleteMessage,
  }
}
