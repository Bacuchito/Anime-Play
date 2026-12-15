import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import {
  Compass,
  ChevronDown,
  ChevronUp,
  Pencil,
  RefreshCw,
  Copy,
  Check,
  Shield,
  Coins,
  Scroll,
  Heart,
  Activity,
  Award,
  Users,
  Eye,
  BarChart2,
  X,
  Sparkles,
  AlertTriangle,
  Calendar,
  Clock
} from 'lucide-react'
import { getAffinityInfo, getAffinityPhase } from './CastManager.jsx'
import { extractAllSpeakers, findCastMember } from '../utils/dialogParser.js'

/**
 * Checks if a world's tracker_config has at least one active module.
 */
export function hasActiveTrackerModules(tc) {
  if (!tc || typeof tc !== 'object') return false
  return Boolean(
    tc.economy?.enabled ||
    tc.factions?.enabled ||
    tc.rank?.enabled ||
    tc.quests?.enabled ||
    tc.agenda?.enabled ||
    tc.survival?.enabled ||
    tc.reputation?.enabled ||
    tc.world_entities?.enabled ||
    tc.custom_metric?.enabled
  )
}

/**
 * Parses agenda items from tracker state, fallback subobjective, or message content.
 * Returns array of { time: string, text: string, status: 'active' | 'pending' | 'completed' }
 */
export function parseAgendaItems(rawAgenda, rawSubobjective, messageContent) {
  // 1. If rawAgenda is array or object or string
  if (rawAgenda) {
    if (Array.isArray(rawAgenda) && rawAgenda.length > 0) {
      return rawAgenda.map((item, idx) => {
        if (typeof item === 'object' && item !== null) {
          return {
            time: item.time || '',
            text: item.text || item.event || item.title || '',
            status: item.status || (idx === 0 ? 'active' : 'pending'),
          }
        }
        const str = String(item).trim()
        const match = str.match(/^(?:[-*•]\s*)?(?:\[?(\d{1,2}\/\d{1,2}(?:\s+\d{1,2}:\d{2})?|\d{1,2}:\d{2})\]?)\s*[-:—]?\s*(.+)$/)
        if (match) {
          return { time: match[1], text: match[2].trim(), status: idx === 0 ? 'active' : 'pending' }
        }
        return { time: '', text: str.replace(/^[-*•]\s*/, ''), status: idx === 0 ? 'active' : 'pending' }
      }).filter(i => i.text)
    }
    if (typeof rawAgenda === 'string' && rawAgenda.trim()) {
      const lines = rawAgenda.split(/\r?\n|[·•]|;/).map(l => l.trim()).filter(Boolean)
      const parsed = lines.map((line, idx) => {
        const match = line.match(/^(?:[-*•]\s*)?(?:\[?(\d{1,2}\/\d{1,2}(?:\s+\d{1,2}:\d{2})?|\d{1,2}:\d{2})\]?)\s*[-:—]?\s*(.+)$/)
        if (match) {
          return { time: match[1], text: match[2].trim(), status: idx === 0 ? 'active' : 'pending' }
        }
        return { time: '', text: line.replace(/^[-*•]\s*/, ''), status: idx === 0 ? 'active' : 'pending' }
      }).filter(i => i.text)
      if (parsed.length > 0) return parsed
    }
  }

  // 2. Check messageContent for Agenda block (e.g. 🗓️ Agenda: - 26/09 15:35 ...)
  if (messageContent && typeof messageContent === 'string') {
    const agendaBlock = messageContent.match(/(?:🗓️\s*)?Agenda:\s*([\s\S]+?)(?=\n\s*(?:\[|⭐|💷|💰|🎯|📜|❤️|⚔️|\n\n)|$)/i)
    if (agendaBlock && agendaBlock[1]) {
      const lines = agendaBlock[1].split(/\r?\n|[·•]/).map(l => l.trim()).filter(Boolean)
      const parsed = lines.map((line, idx) => {
        const match = line.match(/^(?:[-*•]\s*)?(?:\[?(\d{1,2}\/\d{1,2}(?:\s+\d{1,2}:\d{2})?|\d{1,2}:\d{2})\]?)\s*[-:—]?\s*(.+)$/)
        if (match) {
          return { time: match[1], text: match[2].trim(), status: idx === 0 ? 'active' : 'pending' }
        }
        return { time: '', text: line.replace(/^[-*•]\s*/, ''), status: idx === 0 ? 'active' : 'pending' }
      }).filter(i => i.text)
      if (parsed.length > 0) return parsed
    }
  }

  // 3. Fallback: Check if rawSubobjective looks like an agenda with dates/times
  if (rawSubobjective && typeof rawSubobjective === 'string') {
    const hasTime = /\b\d{1,2}\/\d{1,2}|\b\d{1,2}:\d{2}\b/.test(rawSubobjective)
    if (hasTime) {
      const parts = rawSubobjective.split(/\r?\n|[·•]|;/).map(p => p.trim()).filter(Boolean)
      const parsed = parts.map((part, idx) => {
        const match = part.match(/^(?:[-*•]\s*)?(?:\[?(\d{1,2}\/\d{1,2}(?:\s+\d{1,2}:\d{2})?|\d{1,2}:\d{2})\]?)\s*[-:—]?\s*(.+)$/)
        if (match) {
          return { time: match[1], text: match[2].trim(), status: idx === 0 ? 'active' : 'pending' }
        }
        return { time: '', text: part, status: idx === 0 ? 'active' : 'pending' }
      }).filter(i => i.text)
      if (parsed.length > 0) return parsed
    }
  }

  return []
}

/**
 * Resolves full faction state by merging configured factions with state values.
 * Ensures no configured faction is ever dropped when partial updates occur.
 */
export function resolveFactionState(factionConfig, rawFactionState) {
  if (!factionConfig?.enabled) return {}
  const factionList = factionConfig?.list || []
  const balanceType = factionConfig?.balance_type || 'percentage'
  const defaultVal = balanceType === 'percentage'
    ? (factionList.length > 0 ? Math.floor(100 / factionList.length) : 33)
    : balanceType === 'districts' ? (factionList.length > 0 ? Math.floor(25 / factionList.length) : 5) : 10

  const resolved = {}
  // 1. Initialize all configured factions
  factionList.forEach(fac => {
    resolved[fac] = defaultVal
  })

  // 2. Overlay values from rawFactionState, matching fuzzy (case-insensitively, ignoring emojis)
  if (rawFactionState && typeof rawFactionState === 'object') {
    Object.entries(rawFactionState).forEach(([k, v]) => {
      const cleanK = k.replace(/^[^\w\s]+/, '').trim().toLowerCase()
      const matchedFac = factionList.find(fac => {
        if (fac === k) return true
        const cleanFac = fac.replace(/^[^\w\s]+/, '').trim().toLowerCase()
        return cleanFac === cleanK || cleanFac.includes(cleanK) || cleanK.includes(cleanFac)
      })

      if (matchedFac) {
        resolved[matchedFac] = Number(v) || 0
      } else {
        resolved[k] = Number(v) || 0
      }
    })
  }

  return resolved
}

/**
 * Animated number with visual flash and delta change badge (+100 / -50)
 */
export function AnimatedNumber({ value, suffix = '', prefix = '', className = '', diffClassName = '' }) {
  const [prevVal, setPrevVal] = useState(value)
  const [diff, setDiff] = useState(null)
  const [flashing, setFlashing] = useState(false)

  React.useEffect(() => {
    if (value !== undefined && prevVal !== undefined && value !== prevVal) {
      const numVal = Number(value)
      const numPrev = Number(prevVal)
      if (!isNaN(numVal) && !isNaN(numPrev)) {
        const delta = numVal - numPrev
        setDiff(delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString())
      }
      setFlashing(true)
      const t = setTimeout(() => {
        setFlashing(false)
        setDiff(null)
      }, 3000)
      setPrevVal(value)
      return () => clearTimeout(t)
    }
    setPrevVal(value)
  }, [value, prevVal])

  return (
    <span className={clsx("inline-flex items-center gap-1.5 transition-all duration-300", flashing && "scale-105", className)}>
      <span className={clsx("transition-colors duration-300", flashing && "text-yellow-300 font-extrabold drop-shadow-[0_0_8px_rgba(234,179,8,0.7)]")}>
        {prefix}{typeof value === 'number' ? value.toLocaleString() : value}{suffix}
      </span>
      {diff && (
        <span className={clsx(
          "text-[9px] px-1.5 py-0.5 rounded-[2px] font-bold font-mono tracking-tight animate-bounce shadow-sm",
          diff.startsWith('+') ? "bg-emerald-500/30 text-emerald-300 border border-emerald-400/40" : "bg-rose-500/30 text-rose-300 border border-rose-400/40",
          diffClassName
        )}>
          {diff}
        </span>
      )}
    </span>
  )
}

/**
 * Animated text that subtly pulses and highlights when its content changes
 */
export function AnimatedText({ text, className = '' }) {
  const [prevText, setPrevText] = useState(text)
  const [flashing, setFlashing] = useState(false)

  React.useEffect(() => {
    if (text && prevText && text !== prevText) {
      setFlashing(true)
      const t = setTimeout(() => setFlashing(false), 2500)
      setPrevText(text)
      return () => clearTimeout(t)
    }
    setPrevText(text)
  }, [text, prevText])

  return (
    <span className={clsx("transition-all duration-300", flashing && "bg-purple-500/30 text-purple-200 px-1.5 py-0.5 rounded animate-pulse shadow-[0_0_8px_rgba(168,85,247,0.5)]", className)}>
      {text}
    </span>
  )
}

/**
 * Resolves color for threat levels
 */
function getThreatColor(threat) {
  if (!threat) return 'text-zinc-400 bg-zinc-500/10 border-zinc-500/20'
  const t = threat.toLowerCase()
  if (t.includes('crític') || t.includes('s') || t.includes('extremo')) {
    return 'text-rose-400 bg-rose-500/20 border-rose-500/40 animate-pulse'
  }
  if (t.includes('alt') || t.includes('high') || t.includes('peligro')) {
    return 'text-red-400 bg-red-500/15 border-red-500/30'
  }
  if (t.includes('med') || t.includes('moderad')) {
    return 'text-amber-400 bg-amber-500/15 border-amber-500/30'
  }
  if (t.includes('baj') || t.includes('low') || t.includes('segur')) {
    return 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30'
  }
  return 'text-zinc-400 bg-zinc-500/10 border-zinc-500/20'
}

/**
 * Resolves entity status badge
 */
function getEntityStatusBadge(status) {
  const s = (status || '').toLowerCase()
  if (s.includes('alive') || s.includes('vivo') || s.includes('activ')) {
    return { text: status, color: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30', dot: 'bg-emerald-400' }
  }
  if (s.includes('dead') || s.includes('muert') || s.includes('caíd') || s.includes('defeated')) {
    return { text: status, color: 'text-rose-300 bg-rose-500/15 border-rose-500/30', dot: 'bg-rose-400' }
  }
  return { text: status || 'Desconocido', color: 'text-amber-300 bg-amber-500/15 border-amber-500/30', dot: 'bg-amber-400' }
}

const FACTION_PALETTES = [
  { bar: 'from-blue-500 to-cyan-400', text: 'text-cyan-400', border: 'border-cyan-500/30' },
  { bar: 'from-emerald-500 to-teal-400', text: 'text-emerald-400', border: 'border-emerald-500/30' },
  { bar: 'from-rose-500 to-red-400', text: 'text-rose-400', border: 'border-rose-500/30' },
  { bar: 'from-purple-500 to-violet-400', text: 'text-purple-400', border: 'border-purple-500/30' },
  { bar: 'from-amber-500 to-yellow-400', text: 'text-amber-400', border: 'border-amber-500/30' },
  { bar: 'from-indigo-500 to-blue-400', text: 'text-indigo-400', border: 'border-indigo-500/30' },
]

export default function TrackerCard({
  tracker,
  worldInfo = null,
  castList = [],
  messageContent = null,
  protagonistName = '',
  onUpdateTracker = null,
  onRefreshTracker = null,
}) {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [copied, setCopied] = useState(false)

  // Filter cast members to only those who actually spoke in this specific message
  const activeCastList = React.useMemo(() => {
    if (!castList || castList.length === 0) return []
    const trackedAll = castList.filter(m => m.track_affinity !== false && m.track_affinity !== 0)

    if (!messageContent) return trackedAll.slice(0, 4)

    const speakers = extractAllSpeakers(messageContent, castList, protagonistName)
    if (!speakers || speakers.length === 0) {
      return trackedAll.slice(0, 4)
    }

    const protagLower = (protagonistName || '').trim().toLowerCase()
    const matchedMembersMap = new Map()

    speakers.forEach(sp => {
      const spClean = (sp || '').trim()
      if (!spClean) return
      if (protagLower && spClean.toLowerCase() === protagLower) return

      const member = findCastMember(spClean, castList)
      if (member) {
        if (member.track_affinity === false || member.track_affinity === 0) return
        const memberKey = member.id || member.name
        if (!matchedMembersMap.has(memberKey)) {
          matchedMembersMap.set(memberKey, member)
        }
      }
    })

    const result = Array.from(matchedMembersMap.values())
    return result.length > 0 ? result : trackedAll.slice(0, 4)
  }, [castList, messageContent, protagonistName])

  // Edit form state
  const [editForm, setEditForm] = useState({})

  const tc = tracker?.tracker_config || worldInfo?.tracker_config || null

  // If no active modules in the tracker config, do not render anything
  if (!hasActiveTrackerModules(tc)) {
    return null
  }

  const {
    economy_amount = tc.economy?.starting_amount ?? 0,
    faction_state = null,
    player_rank = '',
    player_faction = '',
    player_affiliation = '',
    active_quest = '',
    active_quest_data = null,
    active_subobjective = '',
    threat_level = '',
    survival = null,
    reputation_label = '',
    reputation_level = 1,
    world_entities = null,
    custom_metric_value = '',
    agenda = null,
  } = tracker || {}

  // Parse agenda items
  const agendaItems = React.useMemo(() => {
    return parseAgendaItems(agenda, active_subobjective, messageContent)
  }, [agenda, active_subobjective, messageContent])

  const isSubobjectiveAgendaDuplicate = Boolean(
    tc.agenda?.enabled &&
    agendaItems.length > 0 &&
    active_subobjective &&
    agendaItems.some(i => i.time && active_subobjective.includes(i.time))
  )

  // Parse factions
  const factionList = tc.factions?.list || []
  const balanceType = tc.factions?.balance_type || 'percentage'

  // Pre-seed factions and merge with state values safely
  const resolvedFactionState = resolveFactionState(tc.factions, faction_state)

  // Pre-seed entities if not present in state
  const resolvedEntities = {}
  if (tc.world_entities?.enabled) {
    if (world_entities && Object.keys(world_entities).length > 0) {
      Object.assign(resolvedEntities, world_entities)
    } else if (tc.world_entities?.entities) {
      Object.assign(resolvedEntities, tc.world_entities.entities)
    }
  }

  // Pre-seed survival
  const resolvedSurvival = {
    health: survival?.health ?? 100,
    satiety: survival?.satiety || 'Normal',
    condition: survival?.condition || 'Saludable',
  }

  // Effective rank
  const effectiveRank = player_rank || tc.rank?.ranks?.[0] || 'Iniciado'

  // Open edit modal
  function handleOpenEdit() {
    setEditForm({
      economy_amount: economy_amount,
      player_rank: effectiveRank,
      player_affiliation: player_affiliation,
      player_faction: player_faction,
      active_quest: active_quest,
      active_subobjective: active_subobjective,
      threat_level: threat_level || 'None',
      reputation_label: reputation_label,
      reputation_level: reputation_level,
      custom_metric_value: custom_metric_value,
      agenda: tracker?.agenda || agendaItems,
      survival: { ...resolvedSurvival },
      faction_state: { ...resolvedFactionState },
    })
    setIsEditing(true)
  }

  async function handleSaveEdit(e) {
    e?.preventDefault()
    if (!onUpdateTracker) return
    try {
      await onUpdateTracker(editForm)
      setIsEditing(false)
    } catch (err) {
      console.error('Error saving tracker:', err)
    }
  }

  async function handleRefresh() {
    if (!onRefreshTracker) return
    setIsRefreshing(true)
    try {
      await onRefreshTracker()
    } finally {
      setTimeout(() => setIsRefreshing(false), 500)
    }
  }

  function handleCopySummary() {
    const lines = []
    lines.push(`[${worldInfo?.name || 'World Tracker'}]`)

    if (tc.rank?.enabled || tc.economy?.enabled || player_affiliation || player_faction) {
      lines.push('\n[Basic Info]')
      if (player_affiliation || player_faction) lines.push(`🏷️ Affiliation: ${player_affiliation || player_faction}`)
      if (tc.rank?.enabled) lines.push(`🎖️ Grade/Rank: ${effectiveRank}`)
      if (tc.economy?.enabled) lines.push(`💰 Currency: ${economy_amount.toLocaleString()} ${tc.economy?.currency_name || 'Oro'}`)
    }

    if (tc.factions?.enabled && Object.keys(resolvedFactionState).length > 0) {
      lines.push('\n[Territory Control by Faction]')
      Object.entries(resolvedFactionState).forEach(([fac, val]) => {
        const suffix = balanceType === 'percentage' ? '%' : balanceType === 'districts' ? '/25 Districts' : ' pts'
        lines.push(`${fac}: ${val}${suffix}`)
      })
    }

    if (tc.quests?.enabled) {
      lines.push('\n[Active Quests / Objectives]')
      lines.push(`📜 Main Objective: ${active_quest || 'None'}`)
      if (threat_level) lines.push(`⚠️ Threat Level: ${threat_level}`)
      if (active_subobjective) lines.push(`🎯 Sub-Objective: ${active_subobjective}`)
    }

    if (tc.survival?.enabled) {
      lines.push('\n[Survival Stats]')
      lines.push(`❤️ Health: ${resolvedSurvival.health}%`)
      lines.push(`🍖 Satiety: ${resolvedSurvival.satiety}`)
      lines.push(`🛡️ Condition: ${resolvedSurvival.condition}`)
    }

    if (tc.reputation?.enabled) {
      lines.push('\n[Reputation]')
      lines.push(`🏴 Reputation: Lv.${reputation_level} [${reputation_label || 'Nobody'}]`)
    }

    if (tc.agenda?.enabled && agendaItems.length > 0) {
      lines.push(`\n[${tc.agenda?.title || 'Agenda / Cronograma'}]`)
      agendaItems.forEach(it => {
        lines.push(`🗓️ ${it.time ? `[${it.time}] ` : ''}${it.text}`)
      })
    }

    if (tc.world_entities?.enabled && Object.keys(resolvedEntities).length > 0) {
      lines.push('\n[Key World Entities]')
      Object.entries(resolvedEntities).forEach(([ent, st]) => {
        lines.push(`👁️ ${ent}: ${st}`)
      })
    }

    if (tc.custom_metric?.enabled) {
      lines.push(`\n[${tc.custom_metric.name || 'Metric'}]`)
      lines.push(`📊 ${custom_metric_value || '0'}`)
    }

    if (activeCastList && activeCastList.length > 0) {
      lines.push('\n[Affection / Cast]')
      activeCastList.forEach(m => {
        const aff = m.affinity || 0
        const info = getAffinityInfo(aff)
        lines.push(`${info.heart} [${m.name}${m.role ? ` (${m.role})` : ''}]: ${info.badgeText} [${info.label}]`)
      })
    }

    navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const hasBasicInfo = tc.rank?.enabled || tc.economy?.enabled || Boolean(player_affiliation || player_faction)
  const hasAgenda = Boolean(tc.agenda?.enabled && (agendaItems.length > 0 || tc.agenda?.enabled))
  const hasFactions = tc.factions?.enabled && (factionList.length > 0 || Object.keys(resolvedFactionState).length > 0)
  const hasQuests = tc.quests?.enabled
  const hasSurvival = tc.survival?.enabled
  const hasReputation = tc.reputation?.enabled
  const hasEntities = tc.world_entities?.enabled && Object.keys(resolvedEntities).length > 0
  const hasCustomMetric = tc.custom_metric?.enabled
  const hasCast = activeCastList && activeCastList.length > 0

  return (
    <div className="my-5 rounded-2xl bg-obsidian-panel/90 backdrop-blur-2xl border border-white/[0.08] shadow-[0_8px_32px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-200 overflow-hidden font-mono text-xs sm:text-[13px] animate-fade-in group relative">
      {/* Top Header Bar */}
      <div className="px-4 py-3 bg-white/[0.02] border-b border-white/[0.07] flex items-center justify-between gap-3 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-gold/15 border border-gold/30 flex items-center justify-center text-gold shadow-sm shrink-0">
            <Compass size={13} />
          </div>
          <div className="flex items-center gap-2 truncate">
            <span className="font-heading font-semibold text-white tracking-wider text-xs uppercase">
              Estado del Mundo
            </span>
            {worldInfo?.name && (
              <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-gold-light truncate max-w-[140px] sm:max-w-[200px]">
                {worldInfo.name}
              </span>
            )}
          </div>
        </div>

        {/* Header Action Buttons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCopySummary}
            className="p-1.5 rounded-[2px] text-zinc-400 hover:text-gold-light hover:bg-gold-bronze/20 transition-colors cursor-pointer"
            title="Copiar resumen del tracker"
          >
            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
          </button>

          {onRefreshTracker && (
            <button
              type="button"
              onClick={handleRefresh}
              className="p-1.5 rounded-[2px] text-zinc-400 hover:text-gold-light hover:bg-gold-bronze/20 transition-colors cursor-pointer"
              title="Refrescar datos del tracker"
            >
              <RefreshCw size={13} className={clsx(isRefreshing && 'animate-spin text-gold')} />
            </button>
          )}

          {onUpdateTracker && (
            <button
              type="button"
              onClick={handleOpenEdit}
              className="p-1.5 rounded-[2px] text-zinc-400 hover:text-gold hover:bg-gold-bronze/20 transition-colors cursor-pointer"
              title="Editar valores manualmente"
            >
              <Pencil size={13} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsCollapsed(prev => !prev)}
            className="p-1.5 rounded-[2px] text-zinc-400 hover:text-gold-light hover:bg-gold-bronze/20 transition-colors cursor-pointer"
            title={isCollapsed ? "Expandir tracker" : "Colapsar tracker"}
          >
            {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      {/* Collapsed Compact Preview Bar */}
      {isCollapsed ? (
        <div className="px-4 py-2.5 flex items-center justify-between text-[11px] sm:text-xs text-zinc-300 flex-wrap gap-3 cursor-pointer" onClick={() => setIsCollapsed(false)}>
          <div className="flex items-center gap-3 flex-wrap">
            {tc.economy?.enabled && (
              <span className="flex items-center gap-1 text-gold-soft font-semibold">
                <Coins size={12} className="text-gold" />
                <span>{economy_amount.toLocaleString()} {tc.economy.currency_name || 'Oro'}</span>
              </span>
            )}
            {tc.rank?.enabled && (
              <span className="flex items-center gap-1 text-slate-300 font-medium">
                <Award size={12} className="text-zinc-400" />
                <span>{effectiveRank}</span>
              </span>
            )}
            {tc.quests?.enabled && (
              <span className="flex items-center gap-1 text-zinc-300 truncate max-w-[250px]">
                <Scroll size={12} className="text-zinc-400 shrink-0" />
                <span className="truncate">{active_quest || 'Sin misión activa'}</span>
              </span>
            )}
            {tc.agenda?.enabled && agendaItems.length > 0 && (
              <span className="flex items-center gap-1 text-slate-300 font-medium truncate max-w-[220px]">
                <Clock size={12} className="text-zinc-400 shrink-0" />
                <span className="truncate">{agendaItems[0].time ? `${agendaItems[0].time} - ` : ''}{agendaItems[0].text}</span>
              </span>
            )}
          </div>
          <span className="text-[10px] text-zinc-400 hover:text-zinc-300">Clic para desplegar</span>
        </div>
      ) : (
        /* Full Tracker Card Body */
        <div className="p-4 sm:p-5 space-y-4 text-zinc-300">
          
          {/* 1. Basic Info Section */}
          {hasBasicInfo && (
            <div className="space-y-1.5 border-b border-gold-bronze/25 pb-3">
              <div className="text-[10px] font-semibold text-[#b8956e] uppercase tracking-widest mb-1.5 flex items-center gap-1.5 font-mono">
                <span className="w-1.5 h-1.5 rotate-45 bg-gold-dim shrink-0" />
                <span>Información Básica</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-[13px]">
                {(player_affiliation || player_faction) && (
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-400">Afiliación:</span>
                    <span className="font-medium text-white truncate">
                      {player_affiliation || player_faction}
                    </span>
                  </div>
                )}
                {tc.rank?.enabled && (
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-400">Rango / Grado:</span>
                    <span className="font-semibold text-[#f5dfb0] bg-gold-bronze/15 border border-gold-brown/40 px-2 py-0.5 rounded-[2px] text-[11px] font-mono">
                      <AnimatedText text={effectiveRank} />
                    </span>
                  </div>
                )}
                {tc.economy?.enabled && (
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-400">{tc.economy.currency_name || 'Dinero'}:</span>
                    <span className="font-semibold text-[#f5dfb0] bg-gold-bronze/15 border border-gold-brown/40 px-2 py-0.5 rounded-[2px] text-[11px] font-mono">
                      <AnimatedNumber value={economy_amount} suffix={` ${tc.economy.currency_name || 'Oro'}`} />
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 1.5 Agenda / Cronograma Section */}
          {hasAgenda && agendaItems.length > 0 && (
            <div className="space-y-2 border-b border-white/5 pb-3.5">
              <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-400 tracking-widest uppercase mb-1.5 font-sans">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rotate-45 bg-gold-dim" />
                  <span>{tc.agenda?.title || 'Agenda y Eventos'}</span>
                </span>
                <span className="text-[10px] text-zinc-400 font-normal font-mono">
                  {agendaItems.length} evento{agendaItems.length > 1 ? 's' : ''}
                </span>
              </div>
              <div className="space-y-1.5">
                {agendaItems.map((item, idx) => {
                  const isActive = item.status === 'active' || idx === 0
                  const isDone = item.status === 'completed' || item.status === 'done'
                  return (
                    <div
                      key={idx}
                      className={clsx(
                        "flex items-start gap-2.5 p-2 rounded-[2px] border transition-all duration-200",
                        isActive && !isDone
                          ? "bg-cyan-950/25 border-cyan-500/35 shadow-[0_0_12px_rgba(6,182,212,0.12)]"
                          : isDone
                          ? "bg-emerald-950/15 border-emerald-500/20 opacity-75"
                          : "bg-obsidian-sunken/70 border border-gold-bronze/35 hover:border-gold-bronze/60"
                      )}
                    >
                      {item.time && (
                        <div className="shrink-0 flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-0.5 rounded-[2px] bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 shadow-sm">
                          <Clock size={11} className={clsx(isActive && !isDone && "animate-pulse text-cyan-400")} />
                          <span>{item.time}</span>
                        </div>
                      )}
                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className={clsx(
                          "text-xs leading-relaxed font-medium",
                          isDone ? "line-through text-zinc-400 decoration-emerald-500/50" : "text-zinc-200"
                        )}>
                          <AnimatedText text={item.text} />
                        </div>
                      </div>
                      {isActive && !isDone && (
                        <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-[2px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rotate-45 bg-cyan-400 animate-pulse" />
                          <span>En curso</span>
                        </span>
                      )}
                      {isDone && (
                        <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-[2px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          ✓ Listo
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* 2. Factions & Power Balance Section */}
          {hasFactions && (
            <div className="space-y-2.5 border-b border-white/[0.06] pb-3.5">
              <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-400 tracking-widest uppercase font-sans">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rotate-45 bg-gold-dim" />
                  <span>Control de Facciones</span>
                </span>
                <span className="text-[10px] text-zinc-400 font-normal">
                  {balanceType === 'percentage' ? '% Control' : balanceType === 'districts' ? 'Distritos' : 'Puntos'}
                </span>
              </div>
              <div className="space-y-2">
                {Object.entries(resolvedFactionState).map(([facName, val], idx) => {
                  const palette = FACTION_PALETTES[idx % FACTION_PALETTES.length]
                  const numVal = parseInt(val) || 0
                  const displaySuffix = balanceType === 'percentage' 
                    ? `${numVal}%` 
                    : balanceType === 'districts' ? `${numVal}/25 Distritos` : `${numVal} pts`
                  const barWidth = balanceType === 'percentage' 
                    ? Math.min(100, Math.max(0, numVal)) 
                    : balanceType === 'districts' ? Math.min(100, Math.max(0, (numVal / 25) * 100)) : Math.min(100, numVal)

                  return (
                    <div key={facName} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200 truncate max-w-[200px] sm:max-w-none">
                          {facName}
                        </span>
                        <span className={clsx("font-bold font-mono text-[11px]", palette.text)}>
                          <AnimatedNumber value={numVal} suffix={balanceType === 'percentage' ? '%' : balanceType === 'districts' ? '/25 Distritos' : ' pts'} />
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-[1px] bg-black/60 border border-gold-bronze/30 overflow-hidden">
                        <div
                          className={clsx("h-full rounded-[1px] bg-gradient-to-r transition-all duration-500", palette.bar)}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* 3. Active Quests & Objectives */}
          {hasQuests && (
            <div className="space-y-2 border-b border-white/[0.06] pb-3">
              <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-400 tracking-widest uppercase mb-1 font-sans">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rotate-45 bg-gold-dim" />
                  <span>Misiones y Objetivos</span>
                </span>
                {active_quest_data && active_quest_data.status === 'active' && onUpdateTracker && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await onUpdateTracker({ quest_completed: true })
                        } catch (err) {
                          console.error('Error completing quest:', err)
                        }
                      }}
                      className="text-[10px] text-emerald-400 hover:text-emerald-300 font-bold bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 rounded-[2px] transition-all cursor-pointer flex items-center gap-1 shadow-sm font-mono"
                      title="Liquidará automáticamente el dinero y aplicará el cambio de influencia de facciones"
                    >
                      <span>✓ Completar Misión</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await onUpdateTracker({ quest_failed: true })
                        } catch (err) {
                          console.error('Error failing quest:', err)
                        }
                      }}
                      className="text-[10px] text-rose-400 hover:text-rose-300 font-bold bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 px-2 py-0.5 rounded-[2px] transition-all cursor-pointer flex items-center gap-1 shadow-sm font-mono"
                      title="Aplicará la penalización de facciones y marcará la misión como fallida"
                    >
                      <span>✕ Fallar</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await onUpdateTracker({ quest_cancelled: true, active_quest: 'Ninguna' })
                        } catch (err) {
                          console.error('Error cancelling quest:', err)
                        }
                      }}
                      className="text-[10px] text-zinc-400 hover:text-zinc-200 font-bold bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-0.5 rounded-[2px] transition-all cursor-pointer flex items-center gap-1 shadow-sm font-mono"
                      title="Descarta, rechaza o cancela la misión sin ganar oro ni alterar facciones"
                    >
                      <span>✕ Cancelar</span>
                    </button>
                  </div>
                )}
              </div>

              {active_quest_data && active_quest_data.title && active_quest_data.status === 'active' ? (
                /* Rich Structured Mission Card matching user's spec */
                <div className="rounded-[2px] border border-gold-bronze/40 bg-obsidian-sunken/80 p-3 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-amber-400 select-none">⚜️</span>
                        <span className="font-bold text-white text-xs sm:text-[13px]">
                          {active_quest_data.title}
                        </span>
                        {active_quest_data.issuer && (
                          <span className="text-[10px] text-zinc-400 font-normal">
                            · Por <span className="text-zinc-300 font-medium">{active_quest_data.issuer}</span>
                          </span>
                        )}
                      </div>
                      {active_quest_data.description && (
                        <p className="text-zinc-300 text-[11px] leading-relaxed mt-1 pl-5">
                          {active_quest_data.description}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-amber-400 font-mono text-xs font-bold bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-[2px]">
                      {active_quest_data.difficulty || '★☆☆'}
                    </span>
                  </div>

                  {/* Rewards Row (Éxito) */}
                  <div className="flex items-center flex-wrap gap-1.5 pt-1.5 border-t border-white/5 pl-5 text-[11px]">
                    <span className="text-emerald-400 font-bold mr-1">Éxito:</span>
                    {tc.economy?.enabled && active_quest_data.reward_gold > 0 && (
                      <span className="inline-flex items-center gap-1 bg-amber-500/15 border border-amber-500/30 text-amber-300 px-2 py-0.5 rounded-[2px] font-bold text-[10px] font-mono">
                        💰 +{active_quest_data.reward_gold} {tc.economy?.currency_name || 'Oro'}
                      </span>
                    )}
                    {active_quest_data.reward_factions && typeof active_quest_data.reward_factions === 'object' && (
                      Object.entries(active_quest_data.reward_factions).map(([fac, delta]) => {
                        const unitSuffix = balanceType === 'percentage' ? '%' : balanceType === 'districts' ? ' Zonas' : ' pts'
                        return (
                          <span
                            key={fac}
                            className={clsx(
                              "inline-flex items-center gap-0.5 px-2 py-0.5 rounded-[2px] font-bold text-[10px] border font-mono",
                              Number(delta) >= 0 ? "bg-blue-500/15 border-blue-500/30 text-blue-300" : "bg-rose-500/15 border-rose-500/30 text-rose-300"
                            )}
                          >
                            {fac} {Number(delta) >= 0 ? `+${delta}` : delta}{unitSuffix}
                          </span>
                        )
                      })
                    )}
                  </div>

                  {/* Fallo Row */}
                  {(active_quest_data.failure_penalty || active_quest_data.failure_factions) && (() => {
                    let failFactions = active_quest_data.failure_factions
                    let failText = active_quest_data.failure_penalty || ''

                    // If failure_factions is not an object or empty, parse from failure_penalty string
                    if ((!failFactions || typeof failFactions !== 'object' || Object.keys(failFactions).length === 0) && failText) {
                      const matches = [...failText.matchAll(/([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*([+-]\d+)\s*(%|zonas?|distritos?|pts)?/gi)]
                      if (matches.length > 0) {
                        failFactions = {}
                        for (const m of matches) {
                          failFactions[m[1]] = parseInt(m[2], 10)
                        }
                      }
                    }

                    let cleanNarrative = failText
                    if (failFactions && Object.keys(failFactions).length > 0) {
                      cleanNarrative = failText
                        .replace(/([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*([+-]\d+)\s*(%|zonas?|distritos?|pts)?/gi, '')
                        .replace(/^[·•\s-]+|[·•\s-]+$/g, '')
                        .replace(/[·•]\s*[·•]/g, '·')
                        .trim()
                    }

                    const unitSuffix = balanceType === 'percentage' ? '%' : balanceType === 'districts' ? ' Zonas' : ' pts'

                    return (
                      <div className="flex items-center flex-wrap gap-1.5 pt-1 border-t border-white/5 pl-5 text-[11px]">
                        <span className="text-rose-400 font-bold mr-1">Fallo:</span>
                        {failFactions && typeof failFactions === 'object' && Object.keys(failFactions).length > 0 ? (
                          Object.entries(failFactions).map(([fac, delta]) => (
                            <span
                              key={fac}
                              className={clsx(
                                "inline-flex items-center gap-0.5 px-2 py-0.5 rounded-[2px] font-bold text-[10px] border shadow-sm font-mono",
                                Number(delta) < 0
                                  ? "bg-rose-500/15 border-rose-500/30 text-rose-300"
                                  : "bg-blue-500/15 border-blue-500/30 text-blue-300"
                              )}
                            >
                              {fac} {Number(delta) >= 0 ? `+${delta}` : delta}{unitSuffix}
                            </span>
                          ))
                        ) : null}
                        {cleanNarrative ? (
                          <span className="text-rose-300/80 text-[10px] font-medium">
                            {cleanNarrative}
                          </span>
                        ) : (!failFactions && failText) ? (
                          <span className="text-rose-300/80 text-[10px] font-medium">{failText}</span>
                        ) : null}
                      </div>
                    )
                  })()}
                </div>
              ) : (
                /* Fallback line */
                <div className="space-y-1.5 text-xs sm:text-[13px]">
                  <div className="flex items-start gap-2">
                    <span className="text-amber-400 select-none shrink-0">📜</span>
                    <div className="min-w-0 flex-1">
                      <span className="text-zinc-400 mr-1.5">Misión:</span>
                      <span className="font-semibold text-white">
                        <AnimatedText text={active_quest || 'En espera / Ninguna'} />
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {active_subobjective && !isSubobjectiveAgendaDuplicate && (
                <div className="flex items-start gap-2 pl-4 border-l border-gold-dim/40 text-xs sm:text-[13px]">
                  <span className="text-rose-400 select-none shrink-0">🎯</span>
                  <div className="min-w-0 flex-1">
                    <span className="text-zinc-400 mr-1.5">Sub-objetivo:</span>
                    <span className="text-zinc-200">
                      <AnimatedText text={active_subobjective} />
                    </span>
                  </div>
                </div>
              )}

              {threat_level && (
                <div className="flex items-center gap-2 text-xs sm:text-[13px]">
                  <span className="text-amber-400 select-none shrink-0">⚠️</span>
                  <span className="text-zinc-400">Nivel de Amenaza:</span>
                  <span className={clsx("px-2 py-0.5 rounded-[2px] text-[10px] font-bold border font-mono", getThreatColor(threat_level))}>
                    <AnimatedText text={threat_level} />
                  </span>
                </div>
              )}
            </div>
          )}

          {/* 4. Survival Section */}
          {hasSurvival && (
            <div className="space-y-2 border-b border-white/[0.06] pb-3">
              <div className="text-[10px] font-semibold text-zinc-400 tracking-widest uppercase mb-1.5 flex items-center gap-1.5 font-sans">
                <span className="w-1.5 h-1.5 rotate-45 bg-gold-dim" />
                <span>Supervivencia</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                {/* Health Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-rose-400 flex items-center gap-1 font-medium">
                      <Heart size={12} /> Salud
                    </span>
                    <span className="font-bold text-rose-300 font-mono text-[11px]">
                      <AnimatedNumber value={resolvedSurvival.health} suffix="%" />
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-[1px] bg-black/60 border border-gold-bronze/30 overflow-hidden">
                    <div
                      className="h-full rounded-[1px] bg-gradient-to-r from-red-600 to-rose-400 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, resolvedSurvival.health))}%` }}
                    />
                  </div>
                </div>

                {/* Satiety */}
                <div className="flex items-center gap-2 bg-obsidian-sunken/70 px-2.5 py-1.5 rounded-[2px] border border-gold-bronze/35">
                  <span className="text-amber-400 select-none">🍖</span>
                  <div>
                    <div className="text-[10px] text-zinc-400">Saciedad</div>
                    <div className="font-semibold text-zinc-200 text-xs">
                      <AnimatedText text={resolvedSurvival.satiety} />
                    </div>
                  </div>
                </div>

                {/* Condition */}
                <div className="flex items-center gap-2 bg-obsidian-sunken/70 px-2.5 py-1.5 rounded-[2px] border border-gold-bronze/35">
                  <span className="text-emerald-400 select-none">🛡️</span>
                  <div>
                    <div className="text-[10px] text-zinc-400">Condición</div>
                    <div className="font-semibold text-zinc-200 text-xs">
                      <AnimatedText text={resolvedSurvival.condition} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. Reputation Section */}
          {hasReputation && (
            <div className="space-y-1.5 border-b border-white/5 pb-3">
              <div className="text-[11px] font-bold text-zinc-400 tracking-wider uppercase mb-1 font-mono">
                [Reputación Global]
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-purple-400 select-none">🏴</span>
                <span className="text-zinc-400">Reputación:</span>
                <span className="font-semibold text-purple-200 bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 rounded-[2px] text-[11px] font-mono">
                  <AnimatedNumber value={reputation_level} prefix="Nivel " /> [{reputation_label || 'Desconocido'}]
                </span>
              </div>
            </div>
          )}

          {/* 6. Key World Entities Section */}
          {hasEntities && (
            <div className="space-y-2 border-b border-white/5 pb-3">
              <div className="text-[11px] font-bold text-zinc-400 tracking-wider uppercase mb-1 font-mono">
                [Entidades Clave del Mundo]
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {Object.entries(resolvedEntities).map(([entityName, st]) => {
                  const badge = getEntityStatusBadge(st)
                  return (
                    <div key={entityName} className="flex items-center justify-between bg-obsidian-sunken/70 px-2.5 py-1.5 rounded-[2px] border border-gold-bronze/35">
                      <span className="text-slate-200 font-medium truncate mr-2">
                        {entityName}
                      </span>
                      <span className={clsx("px-2 py-0.5 rounded-[2px] text-[10px] font-semibold border flex items-center gap-1.5 shrink-0 font-mono", badge.color)}>
                        <span className={clsx("w-1.5 h-1.5 rotate-45", badge.dot)} />
                        <span>{badge.text}</span>
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* 7. Custom Metric Section */}
          {hasCustomMetric && (
            <div className="space-y-1.5 border-b border-white/5 pb-3">
              <div className="text-[11px] font-bold text-zinc-400 tracking-wider uppercase mb-1">
                [{tc.custom_metric.name || 'Métrica Personalizada'}]
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-cyan-400 select-none">📊</span>
                <span className="text-zinc-400">{tc.custom_metric.name || 'Valor'}:</span>
                <span className="font-bold text-cyan-300 bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 rounded-md text-[11px]">
                  <AnimatedText text={custom_metric_value || (tc.custom_metric.type === 'percentage' ? '50%' : '0')} />
                </span>
              </div>
            </div>
          )}

          {/* 8. Affection / Cast Section */}
          {hasCast && (
            <div className="space-y-2 pt-1 border-t border-gold-bronze/25">
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#b8956e] tracking-widest uppercase font-mono">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rotate-45 bg-gold-dim shrink-0" />
                  <span>Afinidad del Elenco</span>
                </span>
                <span className="text-[10px] text-zinc-400 font-normal font-mono">
                  [ {activeCastList.length} PERSONAJES ]
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeCastList.map(member => {
                  const aff = member.affinity || 0
                  const info = getAffinityInfo(aff)
                  const phaseInfo = getAffinityPhase(aff)
                  const barPercent = info.fillPct

                  return (
                    <div
                      key={member.id}
                      className="p-2.5 rounded-[2px] bg-[#090b10] border border-gold-bronze/35 hover:border-gold-dim/60 transition-colors space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {member.avatar_path ? (
                            <img
                              src={member.avatar_path}
                              alt={member.name}
                              className={clsx("w-6 h-6 rounded-[2px] object-cover shrink-0 border", member.is_deceased ? "border-rose-500/60 grayscale brightness-90" : "border-gold-brown/50")}
                            />
                          ) : (
                            <span className="text-xs select-none">{member.is_deceased ? '💀' : '👤'}</span>
                          )}
                          <span className={clsx("font-bold text-xs truncate", member.is_deceased ? "text-zinc-400 line-through decoration-rose-500/60" : "text-white")}>
                            {member.name}
                          </span>
                          {member.is_deceased && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded-[2px] bg-rose-500/20 text-rose-300 border border-rose-500/40 shrink-0 font-bold font-mono">
                              💀 Caído
                            </span>
                          )}
                        </div>
                        <span className={clsx("text-[10px] font-mono font-bold px-2 py-0.5 rounded-[2px] border shrink-0 flex items-center gap-1", info.badgeBg, info.color)}>
                          <span>{info.heart}</span>
                          <span>{info.level > 0 ? `${info.levelLabel} [${info.displayPct}]` : (aff > 0 ? `+${aff}` : aff)}</span>
                        </span>
                      </div>

                      {member.role && (
                        <div className="text-[10px] text-zinc-400 truncate">
                          {member.role}
                        </div>
                      )}

                      {/* Mini affinity bar */}
                      <div className="w-full h-1.5 rounded-[1px] bg-black/60 border border-gold-bronze/30 overflow-hidden">
                        <div
                          className={clsx("h-full rounded-[1px] transition-all duration-300", info.barBg)}
                          style={{ width: `${barPercent}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[9px] text-zinc-400 font-mono">
                        <span className={clsx("font-semibold flex items-center gap-1", phaseInfo.color)}>
                          <span>[{phaseInfo.label}]</span>
                        </span>
                        <span className="text-zinc-400 font-medium">
                          {aff > 0 ? `+${aff}` : aff} / 300
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

        </div>
      )}

      {/* Reusable Quick-Edit Modal */}
      <TrackerEditModal
        isOpen={isEditing}
        onClose={() => setIsEditing(false)}
        tracker={tracker}
        trackerConfig={tc}
        worldInfo={worldInfo}
        onSave={onUpdateTracker}
      />
    </div>
  )
}

/**
 * Reusable Tracker Edit Modal for both TrackerCard and CharacterSheetSidebar
 */
import { useDialogA11y } from '../hooks/useDialogA11y.js'
export function TrackerEditModal({
  isOpen,
  onClose,
  tracker,
  trackerConfig,
  worldInfo = null,
  onSave,
}) {
  const { ref: dialogRef, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Editar seguimiento' })
  const tc = trackerConfig || tracker?.tracker_config || worldInfo?.tracker_config || {}
  const [editForm, setEditForm] = useState({})
  const [agendaText, setAgendaText] = useState('')

  React.useEffect(() => {
    if (isOpen) {
      const resolvedSurvival = {
        health: tracker?.survival?.health ?? 100,
        satiety: tracker?.survival?.satiety || 'Normal',
        condition: tracker?.survival?.condition || 'Saludable',
      }
      const resolvedFactionState = resolveFactionState(tc.factions, tracker?.faction_state)
      const rawAgenda = tracker?.agenda || []
      const agendaLines = Array.isArray(rawAgenda)
        ? rawAgenda.map(it => typeof it === 'object' && it !== null ? `${it.time ? `${it.time} ` : ''}${it.text || it.title || ''}` : String(it)).join('\n')
        : (typeof rawAgenda === 'string' ? rawAgenda : '')
      setAgendaText(agendaLines)

      setEditForm({
        economy_amount: tracker?.economy_amount ?? tc.economy?.starting_amount ?? 0,
        player_rank: tracker?.player_rank || tc.rank?.ranks?.[0] || 'Iniciado',
        player_affiliation: tracker?.player_affiliation || '',
        player_faction: tracker?.player_faction || '',
        active_quest: tracker?.active_quest || '',
        active_subobjective: tracker?.active_subobjective || '',
        threat_level: tracker?.threat_level || 'None',
        reputation_label: tracker?.reputation_label || '',
        reputation_level: tracker?.reputation_level ?? 1,
        custom_metric_value: tracker?.custom_metric_value || '',
        agenda: rawAgenda,
        survival: resolvedSurvival,
        faction_state: resolvedFactionState,
      })
    }
  }, [isOpen, tracker, tc])

  if (!isOpen) return null

  async function handleSave(e) {
    e?.preventDefault()
    if (!onSave) return
    try {
      await onSave(editForm)
      onClose()
    } catch (err) {
      console.error('Error saving tracker:', err)
    }
  }

  const modalContent = (
    <div
      ref={dialogRef}
      {...dialogProps}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fade-in font-sans"
    >
      <div className="relative w-full max-w-lg bg-obsidian-panel/[0.98] border border-white/[0.1] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[88vh] backdrop-blur-2xl">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between bg-white/[0.02] shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-gold" />
            <span className="font-heading font-semibold text-zinc-100 text-xs uppercase tracking-wider">
              Editar Tracker del Mundo
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto flex-1 font-sans text-xs">
          {tc.economy?.enabled && (
            <div>
              <label className="font-bold text-gold-light block mb-1 font-mono uppercase tracking-wide text-[11px]">
                💰 {tc.economy.currency_name || 'Dinero'}
              </label>
              <input
                type="number"
                value={editForm.economy_amount ?? 0}
                onChange={e => setEditForm(prev => ({ ...prev, economy_amount: parseInt(e.target.value) || 0 }))}
                className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-gold/60 transition-colors"
              />
            </div>
          )}

          {tc.rank?.enabled && (
            <div>
              <label className="font-bold text-gold-light block mb-1 font-mono uppercase tracking-wide text-[11px]">
                🎖️ Rango del Jugador
              </label>
              {tc.rank.ranks && tc.rank.ranks.length > 0 ? (
                <select
                  value={editForm.player_rank || ''}
                  onChange={e => setEditForm(prev => ({ ...prev, player_rank: e.target.value }))}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-gold/60 font-mono text-xs transition-colors"
                >
                  {tc.rank.ranks.map(r => (
                    <option key={r} value={r} className="bg-zinc-900 text-white">{r}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={editForm.player_rank || ''}
                  onChange={e => setEditForm(prev => ({ ...prev, player_rank: e.target.value }))}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-gold/60 font-mono text-xs transition-colors"
                />
              )}
            </div>
          )}

          <div>
            <label className="font-bold text-gold-light block mb-1 font-mono uppercase tracking-wide text-[11px]">
              🏷️ Afiliación / Facción del Jugador
            </label>
            <input
              type="text"
              placeholder="Gremio de Aventureros, Ninguna..."
              value={editForm.player_affiliation || ''}
              onChange={e => setEditForm(prev => ({ ...prev, player_affiliation: e.target.value }))}
              className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-gold/60 font-mono text-xs transition-colors"
            />
          </div>

          {tc.agenda?.enabled && (
            <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
              <label className="font-bold text-gold-light block mb-1 flex items-center gap-1.5 font-mono uppercase tracking-wide text-[11px]">
                <Calendar size={14} className="text-gold" />
                <span>🗓️ {tc.agenda.title || 'Agenda / Cronograma'}</span>
              </label>
              <p className="text-[11px] text-zinc-400 mb-1">
                Escribe un evento por línea (ej: <span className="text-gold-light font-mono">26/09 15:35 Evacuar por el túnel</span>)
              </p>
              <textarea
                rows={3}
                value={agendaText}
                onChange={e => {
                  const val = e.target.value
                  setAgendaText(val)
                  const lines = val.split('\n').map(l => l.trim()).filter(Boolean)
                  const items = lines.map((line, idx) => {
                    const m = line.match(/^(?:[-*•]\s*)?(?:\[?(\d{1,2}\/\d{1,2}(?:\s+\d{1,2}:\d{2})?|\d{1,2}:\d{2})\]?)\s*[-:—]?\s*(.+)$/)
                    if (m) {
                      return { time: m[1], text: m[2].trim(), status: idx === 0 ? 'active' : 'pending' }
                    }
                    return { time: '', text: line.replace(/^[-*•]\s*/, '').trim(), status: idx === 0 ? 'active' : 'pending' }
                  })
                  setEditForm(prev => ({ ...prev, agenda: items }))
                }}
                className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none focus:border-gold/60 leading-relaxed transition-colors"
                placeholder="26/09 15:35 Evacuar por el túnel de mantenimiento&#10;26/09 20:00 Encontrar refugio seguro"
              />
            </div>
          )}

          {tc.factions?.enabled && Object.keys(editForm.faction_state || {}).length > 0 && (
            <div className="space-y-3 border-t border-white/[0.06] pt-3">
              <label className="font-bold text-gold-light block font-mono uppercase tracking-wide text-[11px]">
                ⚔️ Control de Facciones ({tc.factions.balance_type === 'percentage' ? '%' : tc.factions.balance_type === 'districts' ? 'Distritos' : 'Puntos'})
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(editForm.faction_state || {}).map(([fac, val]) => (
                  <div key={fac} className="flex items-center gap-2 bg-black/40 px-3 py-2 rounded-xl border border-white/[0.08]">
                    <span className="text-zinc-200 text-xs truncate flex-1">{fac}</span>
                    <input
                      type="number"
                      min="0"
                      max={tc.factions.balance_type === 'percentage' ? 100 : 999}
                      value={val ?? 0}
                      onChange={e => {
                        const newVal = parseInt(e.target.value) || 0
                        setEditForm(prev => ({
                          ...prev,
                          faction_state: {
                            ...prev.faction_state,
                            [fac]: newVal
                          }
                        }))
                      }}
                      className="w-16 bg-black/50 border border-white/[0.08] rounded-lg px-2 py-1 text-gold-light text-right font-mono text-xs focus:outline-none focus:border-gold/60 transition-colors"
                    />
                    <span className="text-zinc-400 text-xs font-mono">
                      {tc.factions.balance_type === 'percentage' ? '%' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tc.quests?.enabled && (
            <div className="space-y-3 border-t border-white/[0.06] pt-3">
              <div>
                <label className="font-bold text-gold-light block mb-1 font-mono uppercase tracking-wide text-[11px]">
                  📜 Misión Activa
                </label>
                <input
                  type="text"
                  value={editForm.active_quest || ''}
                  onChange={e => setEditForm(prev => ({ ...prev, active_quest: e.target.value }))}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-gold/60 text-xs font-mono transition-colors"
                />
              </div>
              <div>
                <label className="font-bold text-gold-light block mb-1 font-mono uppercase tracking-wide text-[11px]">
                  🎯 Sub-objetivo
                </label>
                <input
                  type="text"
                  value={editForm.active_subobjective || ''}
                  onChange={e => setEditForm(prev => ({ ...prev, active_subobjective: e.target.value }))}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-gold/60 text-xs font-mono transition-colors"
                />
              </div>
              <div>
                <label className="font-bold text-gold-light block mb-1 font-mono uppercase tracking-wide text-[11px]">
                  ⚠️ Nivel de Amenaza
                </label>
                <select
                  value={editForm.threat_level || 'None'}
                  onChange={e => setEditForm(prev => ({ ...prev, threat_level: e.target.value }))}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-gold/60 text-xs font-mono transition-colors"
                >
                  <option value="None" className="bg-zinc-900 text-white">None (Sin peligro)</option>
                  <option value="Bajo" className="bg-zinc-900 text-white">Bajo</option>
                  <option value="Moderado" className="bg-zinc-900 text-white">Moderado</option>
                  <option value="Alto" className="bg-zinc-900 text-white">Alto</option>
                  <option value="Crítico" className="bg-zinc-900 text-white">Crítico</option>
                  <option value="Rango S" className="bg-zinc-900 text-white">Rango S</option>
                </select>
              </div>
            </div>
          )}

          {tc.survival?.enabled && (
            <div className="space-y-3 border-t border-white/[0.06] pt-3">
              <label className="font-bold text-gold-light block font-mono uppercase tracking-wide text-[11px]">
                ❤️ Supervivencia
              </label>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <span className="text-[10px] text-zinc-400 block mb-1 font-mono">Salud %</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editForm.survival?.health ?? 100}
                    onChange={e => setEditForm(prev => ({
                      ...prev,
                      survival: { ...prev.survival, health: parseInt(e.target.value) || 0 }
                    }))}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-1.5 text-slate-100 font-mono text-xs focus:outline-none focus:border-gold/60 transition-colors"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-zinc-400 block mb-1 font-mono">Saciedad</span>
                  <input
                    type="text"
                    value={editForm.survival?.satiety || 'Normal'}
                    onChange={e => setEditForm(prev => ({
                      ...prev,
                      survival: { ...prev.survival, satiety: e.target.value }
                    }))}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-1.5 text-slate-100 text-xs font-mono focus:outline-none focus:border-gold/60 transition-colors"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-zinc-400 block mb-1 font-mono">Condición</span>
                  <input
                    type="text"
                    value={editForm.survival?.condition || 'Saludable'}
                    onChange={e => setEditForm(prev => ({
                      ...prev,
                      survival: { ...prev.survival, condition: e.target.value }
                    }))}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-1.5 text-slate-100 text-xs font-mono focus:outline-none focus:border-gold/60 transition-colors"
                  />
                </div>
              </div>
            </div>
          )}

          {tc.custom_metric?.enabled && (
            <div className="border-t border-white/[0.06] pt-3">
              <label className="font-bold text-gold-light block mb-1 font-mono uppercase tracking-wide text-[11px]">
                📊 {tc.custom_metric.name || 'Métrica Personalizada'}
              </label>
              <input
                type="text"
                value={editForm.custom_metric_value || ''}
                onChange={e => setEditForm(prev => ({ ...prev, custom_metric_value: e.target.value }))}
                className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none focus:border-gold/60 transition-colors"
              />
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer text-xs font-mono"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-gold-bright via-gold to-gold-deep text-ink font-mono font-bold uppercase tracking-wider hover:brightness-110 transition-all shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 cursor-pointer flex items-center gap-1.5 text-xs active:scale-95"
            >
              <Check size={14} />
              <span>Guardar Cambios</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )

  if (typeof document === 'undefined') return modalContent
  return createPortal(modalContent, document.body)
}
