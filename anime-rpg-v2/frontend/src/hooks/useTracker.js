import { useState, useEffect, useCallback } from 'react'
import { api } from '../lib/api.js'

/**
 * Hook to manage conversation world tracker state and manual updates.
 */
export function useTracker(conversationId) {
  const [tracker, setTracker] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const fetchTracker = useCallback(async () => {
    if (!conversationId) {
      setTracker(null)
      return null
    }
    try {
      setLoading(true)
      const data = await api.getTracker(conversationId)
      setTracker(data)
      setError(null)
      return data
    } catch (err) {
      console.warn('Error loading tracker for conversation', conversationId, err)
      setError(err.message || 'Error cargando tracker')
      return null
    } finally {
      setLoading(false)
    }
  }, [conversationId])

  useEffect(() => {
    fetchTracker()
  }, [fetchTracker])

  const updateTracker = useCallback(async (partialUpdate) => {
    if (!conversationId) return null
    try {
      const updated = await api.updateTracker(conversationId, partialUpdate)
      setTracker(updated)
      return updated
    } catch (err) {
      console.error('Error updating tracker:', err)
      throw err
    }
  }, [conversationId])

  return {
    tracker,
    loading,
    error,
    refreshTracker: fetchTracker,
    updateTracker,
    setTracker,
  }
}
