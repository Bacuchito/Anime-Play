import { useState, useRef, useCallback, useEffect } from 'react'
import { api } from '../lib/api.js'
import { removeStorage } from '../lib/storage.js'

const MAX_ACTIVITY_LOGS = 20

const SHEET_FIELD_LABELS = {
  status: 'Estado',
  tier: 'Rango / Tier',
  title: 'Título Honorífico',
  affiliation: 'Afiliación',
  condition: 'Condición',
  inventory: 'Inventario',
}

function normalizeLogItem(item) {
  if (!item) return item
  if (item.type === 'sheet' && (!item.title || !item.subtitle)) {
    let title = item.title
    let subtitle = item.subtitle
    let reason = item.reason
    if (item.text && item.text.includes('->')) {
      const parts = item.text.split('->')
      const rawField = parts[0].replace(/Ficha de Rol actualizada:\s*/i, '').trim().toLowerCase()
      const fieldLabel = SHEET_FIELD_LABELS[rawField] || parts[0].replace(/Ficha de Rol actualizada:\s*/i, '').trim()
      title = `Ficha: ${fieldLabel}`
      subtitle = `Actualizado a: ${parts[1].trim()}`
      reason = reason || `Actualización automática de ${fieldLabel.toLowerCase()} en la Ficha de Rol.`
    }
    return {
      ...item,
      title: title || 'Ficha de Rol',
      subtitle: subtitle || item.text,
      reason: reason || 'Actualización automática en la Ficha de Rol.',
      badge: item.badge || 'FICHA',
    }
  }
  return item
}

/**
 * Hook to manage activity logs (affinity changes, XP gain, skills unlocked, sheet updates),
 * persistent storage in localStorage, and notification toasts.
 */
export function useActivityLog(activeConvId, { setCastList, onRpgUpdate } = {}) {
  const [activityLogs, setActivityLogs] = useState(() => {
    try {
      const saved = activeConvId ? localStorage.getItem(`rpg_logs_${activeConvId}`) : null
      return saved ? JSON.parse(saved).slice(0, MAX_ACTIVITY_LOGS).map(normalizeLogItem) : []
    } catch {
      return []
    }
  })

  const [memoryToast, setMemoryToast]     = useState(null)
  const [affinityToast, setAffinityToast] = useState(null)
  const [rpgToast, setRpgToast]           = useState(null)

  // Un temporizador por aviso. clearTimeout del anterior evita que un aviso
  // viejo borre uno nuevo, y el efecto de limpieza los cancela al desmontar.
  const toastTimers = useRef({})
  const showToast = useCallback((setter, key, value, ms) => {
    clearTimeout(toastTimers.current[key])
    setter(value)
    toastTimers.current[key] = setTimeout(() => setter(null), ms)
  }, [])

  useEffect(() => () => {
    Object.values(toastTimers.current).forEach(clearTimeout)
  }, [])

  // Re-sync logs when activeConvId changes
  useEffect(() => {
    if (!activeConvId) return
    try {
      const saved = localStorage.getItem(`rpg_logs_${activeConvId}`)
      if (saved) {
        setActivityLogs(JSON.parse(saved).slice(0, MAX_ACTIVITY_LOGS).map(normalizeLogItem))
      } else {
        setActivityLogs([])
      }
    } catch {
      setActivityLogs([])
    }
  }, [activeConvId])

  const handleTurnCompleted = useCallback(async ({
    rpgUpdate,
    newLore,
    newCast,
    skillUpdates,
    statUpdates,
    newSkills,
    affinityUpdates,
    sheetUpdates,
    inventoryUpdates,
  }) => {
    if (rpgUpdate) {
      onRpgUpdate?.()
    }
    // 1. Cast and Lore discovery
    if ((newLore && newLore.length > 0) || (newCast && newCast.length > 0)) {
      if (activeConvId && setCastList) {
        try {
          const updatedCast = await api.getCast(activeConvId)
          setCastList(updatedCast || [])
        } catch (e) {
          console.error("Error refreshing cast:", e)
        }
      }

      const loreText = newLore?.length > 0 ? `💾 Memoria: "${newLore[0].title}"` : ''
      const castText = newCast?.length > 0 ? `🎭 Personaje: ${newCast[0].name}` : ''
      const text = [loreText, castText].filter(Boolean).join(' | ')

      showToast(setMemoryToast, 'MemoryToast', text, 5000)
    }

    // 2. Affinity shift feedback toast
    if (affinityUpdates && affinityUpdates.length > 0) {
      if (activeConvId && setCastList) {
        try {
          const updatedCast = await api.getCast(activeConvId)
          setCastList(updatedCast || [])
        } catch (e) {
          console.error("Error refreshing cast:", e)
        }
      }

      const aff = affinityUpdates[0]
      const icon = aff.delta > 0 ? '💖' : '💔'
      const sign = aff.delta > 0 ? `+${aff.delta}` : `${aff.delta}`
      const affText = `${icon} ${aff.name}: ${sign} Afinidad (${aff.new_affinity}/300)${aff.reason ? ` — ${aff.reason}` : ''}`
      showToast(setAffinityToast, 'AffinityToast', affText, 6500)
    }

    // 3. RPG Progression feedback toast
    if ((skillUpdates && skillUpdates.length > 0) || (statUpdates && statUpdates.length > 0) || (newSkills && newSkills.length > 0)) {
      onRpgUpdate?.()

      let toastMsg = ''
      if (newSkills && newSkills.length > 0) {
        toastMsg = `✨ ¡Nueva Skill Desbloqueada: ${newSkills[0].name} (${newSkills[0].rank})!`
      } else if (skillUpdates && skillUpdates.length > 0) {
        const u = skillUpdates[0]
        const upMsg = u.did_level_up ? ` ¡Subió a Rango ${u.new_rank}!` : ` (${u.new_xp}/100)`
        toastMsg = `⚔️ +${u.xp_gained} XP en ${u.name}${upMsg}`
      } else if (statUpdates && statUpdates.length > 0) {
        const a = statUpdates[0]
        const upMsg = a.did_level_up ? ` ¡Subió a Rango ${a.new_rank}!` : ` (${a.new_xp}/100)`
        toastMsg = `📊 +${a.xp_gained} XP en ${a.name}${upMsg}`
      }

      if (toastMsg) {
        showToast(setRpgToast, 'RpgToast', toastMsg, 6000)
      }
    }

    // 4. Sheet updates feedback (Tier, Affiliation, Title, Status)
    if (sheetUpdates && Object.keys(sheetUpdates).length > 0) {
      onRpgUpdate?.()
      if (sheetUpdates.title) {
        showToast(setRpgToast, 'RpgToast', `👑 ¡Nuevo Título Legendario: "${sheetUpdates.title}"!`, 7000)
      } else if (sheetUpdates.tier) {
        showToast(setRpgToast, 'RpgToast', `🏅 ¡Ascenso de Rango / Nivel: ${sheetUpdates.tier}!`, 6000)
      } else if (sheetUpdates.status) {
        showToast(setRpgToast, 'RpgToast', `⚡ Estado: ${sheetUpdates.status}`, 4500)
      }
    }

    // 4b. Inventory & Haggling updates feedback (Crystals, Items Sold/Bought)
    if (inventoryUpdates && (inventoryUpdates.crystals_delta || inventoryUpdates.items_removed?.length || inventoryUpdates.items_added?.length)) {
      onRpgUpdate?.()
      const cDelta = inventoryUpdates.crystals_delta || 0
      const cSign = cDelta >= 0 ? `+${cDelta}` : `${cDelta}`
      const itemsSold = inventoryUpdates.items_removed?.length > 0 ? inventoryUpdates.items_removed.join(', ') : ''
      const itemsGot = inventoryUpdates.items_added?.length > 0 ? inventoryUpdates.items_added.join(', ') : ''
      
      let invToast = ''
      if (cDelta !== 0 && itemsSold) {
        invToast = `💰 ¡Trato cerrado! ${cSign} 💎 Cristales por [${itemsSold}]`
      } else if (cDelta !== 0) {
        invToast = `💎 Cristales: ${cSign} (${inventoryUpdates.reason || 'Comercio'})`
      } else if (itemsGot) {
        invToast = `🎒 Nuevo objeto obtenido: [${itemsGot}]`
      }
      if (invToast) {
        showToast(setRpgToast, 'RpgToast', invToast, 7000)
      }
    }

    // 5. Accumulate events into Activity Log for user inspection
    const newEvents = []
    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

    if (inventoryUpdates && (inventoryUpdates.crystals_delta || inventoryUpdates.items_removed?.length || inventoryUpdates.items_added?.length)) {
      const cDelta = inventoryUpdates.crystals_delta || 0
      const cSign = cDelta >= 0 ? `+${cDelta}` : `${cDelta}`
      newEvents.push({
        id: `inv_${Date.now()}`,
        time: nowStr,
        type: 'inventory',
        title: 'Comercio / Regateo',
        subtitle: `${cSign} 💎 Cristales${inventoryUpdates.items_removed?.length ? ` | Vendido: ${inventoryUpdates.items_removed.join(', ')}` : ''}${inventoryUpdates.items_added?.length ? ` | Obtenido: ${inventoryUpdates.items_added.join(', ')}` : ''}`,
        badge: `${cSign} 💎`,
        reason: inventoryUpdates.reason || 'Transacción comercial',
      })
    }

    if (sheetUpdates && Object.keys(sheetUpdates).length > 0) {
      Object.entries(sheetUpdates).forEach(([k, v]) => {
        const fieldKey = k.toLowerCase()
        const label = SHEET_FIELD_LABELS[fieldKey] || k.toUpperCase()
        newEvents.push({
          id: `sheet_${Date.now()}_${k}`,
          time: nowStr,
          type: 'sheet',
          title: `Ficha: ${label}`,
          subtitle: `Actualizado a: ${v}`,
          badge: 'FICHA',
          badgeColor: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
          reason: `Actualización automática de ${label.toLowerCase()} en la Ficha de Rol del protagonista.`,
          text: `Ficha de Rol actualizada: ${label} -> ${v}`,
        })
      })
    }

    if (affinityUpdates && affinityUpdates.length > 0) {
      affinityUpdates.forEach((aff, i) => {
        const sign = aff.delta > 0 ? `+${aff.delta}` : `${aff.delta}`
        newEvents.push({
          id: `aff_${Date.now()}_${i}`,
          type: 'affinity',
          title: aff.name,
          subtitle: `Afinidad: ${sign} (${aff.new_affinity}/300)`,
          delta: aff.delta,
          badge: `${sign} AFINIDAD`,
          reason: aff.reason,
          time: nowStr,
        })
      })
    }

    if (newSkills && newSkills.length > 0) {
      newSkills.forEach((ns, i) => {
        newEvents.push({
          id: `nsk_${Date.now()}_${i}`,
          type: 'new_skill',
          title: ns.name,
          subtitle: `Desbloqueada en rango ${ns.rank} (${ns.category || 'Habilidad'})`,
          badge: 'NUEVA SKILL',
          reason: ns.reason,
          time: nowStr,
        })
      })
    }

    if (skillUpdates && skillUpdates.length > 0) {
      skillUpdates.forEach((sk, i) => {
        const upTxt = sk.did_level_up ? ` ¡Subió a Rango ${sk.new_rank}!` : ` (${sk.new_xp}/100)`
        newEvents.push({
          id: `sk_${Date.now()}_${i}`,
          type: 'skill',
          title: sk.name,
          subtitle: `+${sk.xp_gained} XP${upTxt}`,
          badge: `+${sk.xp_gained} XP`,
          reason: sk.reason,
          time: nowStr,
        })
      })
    }

    if (statUpdates && statUpdates.length > 0) {
      statUpdates.forEach((st, i) => {
        const upTxt = st.did_level_up ? ` ¡Subió a Rango ${st.new_rank}!` : ` (${st.new_xp}/100)`
        newEvents.push({
          id: `st_${Date.now()}_${i}`,
          type: 'stat',
          title: st.name,
          subtitle: `+${st.xp_gained} XP${upTxt}`,
          badge: `+${st.xp_gained} XP`,
          reason: st.reason,
          time: nowStr,
        })
      })
    }

    if (newEvents.length > 0) {
      setActivityLogs(prev => {
        const updated = [...newEvents, ...prev].slice(0, MAX_ACTIVITY_LOGS)
        try {
          if (activeConvId) {
            localStorage.setItem(`rpg_logs_${activeConvId}`, JSON.stringify(updated))
          }
        } catch {}
        return updated
      })
    }

    if (onRpgUpdate) {
      onRpgUpdate()
    }
  }, [activeConvId, setCastList, onRpgUpdate])

  const handleClearLogs = useCallback(() => {
    setActivityLogs([])
    if (activeConvId) {
      removeStorage(`rpg_logs_${activeConvId}`)
    }
  }, [activeConvId])

  return {
    activityLogs,
    setActivityLogs,
    handleTurnCompleted,
    handleClearLogs,
    memoryToast,
    affinityToast,
    rpgToast,
    setRpgToast,
  }
}
