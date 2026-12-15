import { useState, useEffect, useCallback } from 'react'
import { api } from '../lib/api.js'

/**
 * Hook to manage game screen data loading, resolution of the save and its world,
 * the protagonist stored in the save, and cast members.
 */
export function useGameScreenData(rawConvId, onExistingMessagesLoaded) {
  const [activeConvId, setActiveConvId] = useState(rawConvId ? parseInt(rawConvId) : null)
  const [character, setCharacter]       = useState(null)
  const [worldInfo, setWorldInfo]       = useState(null)
  const [castList, setCastList]         = useState([])
  const [loading, setLoading]           = useState(true)

  const loadData = useCallback(async () => {
    try {
      setLoading(true)
      const resolvedConvId = rawConvId ? parseInt(rawConvId) : null
      let currentWorldId = null

      if (resolvedConvId) {
        setActiveConvId(resolvedConvId)
        const conv = await api.getConversation(resolvedConvId)
        currentWorldId = conv?.world_id || null
        // El protagonista vive en la partida.
        setCharacter({
          id: 0,
          name: conv?.protagonist_name || 'Protagonista',
          description: conv?.protagonist_description || '',
          avatar_path: conv?.protagonist_avatar || '',
          background_url: conv?.protagonist_background_url || '',
          world_id: conv?.world_id ?? null,
        })
      }

      if (resolvedConvId) {
        try {
          const cast = await api.getCast(resolvedConvId)
          setCastList(cast || [])
        } catch (e) {
          console.warn("No se pudo cargar el elenco:", e)
        }

        // Load existing messages into state
        const existingMsgs = await api.getMessages(resolvedConvId)
        if (existingMsgs && existingMsgs.length > 0) {
          onExistingMessagesLoaded?.(existingMsgs)
        }
      }

      if (currentWorldId) {
        try {
          const w = await api.getWorld(currentWorldId)
          setWorldInfo(w)
        } catch (we) {
          console.warn("No se pudo cargar el mundo:", we)
        }
      }
    } catch (err) {
      console.error("Error cargando GameScreen:", err)
    } finally {
      setLoading(false)
    }
  }, [rawConvId, onExistingMessagesLoaded])

  useEffect(() => {
    loadData()
  }, [loadData])

  return {
    character,
    setCharacter,
    worldInfo,
    setWorldInfo,
    castList,
    setCastList,
    loading,
    setLoading,
    activeConvId,
    setActiveConvId,
    loadData,
  }
}
