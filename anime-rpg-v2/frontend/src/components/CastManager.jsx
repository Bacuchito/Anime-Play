/**
 * CastManager — sliding panel to manage secondary characters (cast) in a story.
 * Includes individual character affinity system (-100 to 300) with manual override controls.
 */
import { useState, useEffect, useRef } from 'react'
import { X, Plus, Trash2, Users, ChevronDown, ChevronUp, Heart, HeartOff, Eye, Loader2 } from 'lucide-react'
import { api } from '../lib/api'

const PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Crect width='80' height='80' fill='%231a1a2e'/%3E%3Ccircle cx='40' cy='30' r='16' fill='%232a2a45'/%3E%3Cellipse cx='40' cy='65' rx='24' ry='16' fill='%232a2a45'/%3E%3C/svg%3E"

export function getAffinityInfo(val = 0) {
  const v = Math.max(-100, Math.min(300, Number(val) || 0))
  if (v <= -50) {
    return {
      level: 0,
      levelLabel: 'Hostil',
      percent: Math.abs(v),
      displayPct: `${Math.abs(v)}%`,
      badgeText: `Hostil · ${v}`,
      label: 'Hostil / Enemigo',
      phase: 'Hostil / Enemigo',
      phaseNumber: 'Enemigo',
      color: 'text-rose-400',
      badgeBg: 'bg-rose-500/10 border-rose-500/25',
      barBg: 'bg-rose-500/80',
      icon: '✕',
      heart: '✕',
      fillPct: Math.min(100, Math.abs(v)),
      directive: 'Enemigo jurado. No cooperará y buscará sabotear.'
    }
  }
  if (v < 0) {
    return {
      level: 0,
      levelLabel: 'Desconfiado',
      percent: Math.abs(v),
      displayPct: `${Math.abs(v)}%`,
      badgeText: `Desconfiado · ${v}`,
      label: 'Desconfiado / Frío',
      phase: 'Desconfiado / Frío',
      phaseNumber: 'Cauteloso',
      color: 'text-zinc-400',
      badgeBg: 'bg-white/5 border-white/10',
      barBg: 'bg-zinc-600',
      icon: '—',
      heart: '—',
      fillPct: Math.min(100, Math.abs(v)),
      directive: 'Mantiene distancia física, suspicaz, exige pruebas.'
    }
  }
  if (v < 100) {
    const pct = v
    return {
      level: 1,
      levelLabel: 'Nv. 1',
      percent: pct,
      displayPct: `${pct}%`,
      badgeText: `Nv. 1 · ${pct}%`,
      label: v < 30 ? 'Desconocido' : v < 70 ? 'Compañero Platónico' : 'Amigo Cercano',
      phase: `Nv. 1: ${v < 30 ? 'Desconocido' : v < 70 ? 'Compañero' : 'Amigo Platónico'}`,
      phaseNumber: 'Nv. 1',
      color: 'text-slate-200',
      badgeBg: 'bg-white/10 border-white/15',
      barBg: 'bg-slate-300',
      icon: '♡',
      heart: '♡',
      fillPct: pct,
      directive: 'Relación platónica. CERO romance, rechaza insinuaciones de plano.'
    }
  }
  if (v < 200) {
    const pct = v - 100
    return {
      level: 2,
      levelLabel: 'Nv. 2',
      percent: pct,
      displayPct: `${pct}%`,
      badgeText: `Nv. 2 · ${pct}%`,
      label: v < 150 ? 'Tensión Romántica' : 'Afecto / Atracción',
      phase: `Nv. 2: ${v < 150 ? 'Tensión Romántica' : 'Afecto'}`,
      phaseNumber: 'Nv. 2',
      color: 'text-amber-300',
      badgeBg: 'bg-amber-500/10 border-amber-500/25',
      barBg: 'bg-amber-400/80',
      icon: '♥',
      heart: '♥',
      fillPct: pct,
      directive: 'Apertura romántica. "Puede ser", coqueteo, sonrojos, citas, caricias/besos.'
    }
  }
  const pct = v >= 300 ? 100 : (v - 200)
  const isMax = v >= 300
  return {
    level: 3,
    levelLabel: 'Nv. 3',
    percent: pct,
    displayPct: isMax ? 'MAX' : `${pct}%`,
    badgeText: isMax ? 'Nv. 3 · MAX' : `Nv. 3 · ${pct}%`,
    label: isMax ? 'Devoción Absoluta (MAX)' : 'Amor / Pareja Consagrada',
    phase: isMax ? 'Nv. 3: Devoción Total' : 'Nv. 3: Amor',
    phaseNumber: 'Nv. 3',
    color: 'text-gold-soft',
    badgeBg: 'bg-accent/15 border-accent/30',
    barBg: 'bg-accent',
    icon: '♥',
    heart: '♥',
    fillPct: pct,
    directive: '100% permisiva contigo. Entrega física y emocional total, lealtad ciega.'
  }
}

export function getAffinityPhase(val = 0) {
  return getAffinityInfo(val)
}

import { useDialogA11y } from '../hooks/useDialogA11y.js'
export default function CastManager({ conversationId, isOpen, onClose, onCastChange }) {
  const { ref: dialogRef, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Elenco de personajes' })
  const [cast, setCast]         = useState([])
  const [loading, setLoading]   = useState(false)
  const [expanded, setExpanded] = useState({})
  const [scanningId, setScanningId] = useState(null)
  const fileRefs                = useRef({})

  useEffect(() => {
    if (isOpen && conversationId) loadCast()
  }, [isOpen, conversationId])

  async function loadCast() {
    setLoading(true)
    try {
      const data = await api.getCast(conversationId)
      setCast(data)
      onCastChange?.(data)
    } catch (e) {
      console.error('Error loading cast:', e)
    } finally {
      setLoading(false)
    }
  }

  async function handleVisualScan(member) {
    if (!member.avatar_path) {
      alert(`El personaje "${member.name}" no tiene imagen asignada. Sube o asigna una imagen primero.`)
      return
    }
    setScanningId(member.id)
    try {
      const updated = await api.scanCastVisual(member.id)
      const newCast = cast.map(m => m.id === member.id ? updated : m)
      setCast(newCast)
      onCastChange?.(newCast)
      setExpanded(prev => ({ ...prev, [member.id]: true }))
    } catch (e) {
      console.error(e)
      alert(`No se pudo realizar el escaneo visual de ${member.name}: ${e.message}`)
    } finally {
      setScanningId(null)
    }
  }

  async function addMember() {
    try {
      const member = await api.createCast(conversationId, { name: 'Nuevo personaje', avatar_path: '', role: '', relationship: '', description: '', affinity: 0 })
      const updated = [...cast, member]
      setCast(updated)
      onCastChange?.(updated)
      setExpanded(prev => ({ ...prev, [member.id]: true }))
    } catch (e) { console.error(e) }
  }

  async function updateField(member, field, value) {
    try {
      const updated = await api.updateCast(member.id, { [field]: value })
      const newCast = cast.map(m => m.id === member.id ? updated : m)
      setCast(newCast)
      onCastChange?.(newCast)
    } catch (e) { console.error(e) }
  }

  async function adjustAffinity(member, delta) {
    const current = member.affinity || 0
    const nextVal = Math.max(-100, Math.min(300, current + delta))
    await updateField(member, 'affinity', nextVal)
  }

  async function handleAvatarUpload(member, file) {
    if (!file) return
    try {
      const result = await api.uploadCastAvatar(member.id, file)
      if (result && result.avatar_path) {
        const updated = cast.map(m => m.id === member.id ? { ...m, avatar_path: result.avatar_path } : m)
        setCast(updated)
        onCastChange?.(updated)
      } else {
        throw new Error('No se recibió la ruta de la imagen guardada.')
      }
    } catch (e) {
      console.error(e)
      alert(`No se pudo subir la imagen para ${member.name}: ${e.message}`)
    }
  }

  async function deleteMember(id) {
    try {
      await api.deleteCast(id)
      const updated = cast.filter(m => m.id !== id)
      setCast(updated)
      onCastChange?.(updated)
    } catch (e) { console.error(e) }
  }

  const sortedCast = [...cast].sort((a, b) => {
    const trackA = a.track_affinity !== false && a.track_affinity !== 0 ? 1 : 0
    const trackB = b.track_affinity !== false && b.track_affinity !== 0 ? 1 : 0
    if (trackB !== trackA) {
      return trackB - trackA // Activos primero
    }
    const affA = a.affinity ?? 0
    const affB = b.affinity ?? 0
    if (affB !== affA) {
      return affB - affA // Mayor afinidad primero
    }
    return (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' })
  })

  return (
    <>
      {isOpen && <div className="fixed inset-0 bg-black/60 z-40 backdrop-blur-sm animate-fade-in" onClick={onClose} />}
      <div ref={dialogRef} {...dialogProps} inert={!isOpen ? '' : undefined} className={`fixed top-0 right-0 h-full w-96 max-w-[90vw] bg-obsidian-panel/95 backdrop-blur-2xl border-l border-white/[0.08] z-50 flex flex-col transition-transform duration-300 ease-out shadow-[0_0_60px_rgba(0,0,0,0.85)] ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-white/[0.02]">
          <div>
            <h2 className="font-heading font-bold text-white flex items-center gap-2 text-base">
              <Users size={17} className="text-gold" />
              <span>Elenco de Personajes</span>
            </h2>
            <p className="text-[11px] text-zinc-400 mt-0.5">{cast.length} personajes · ordenados por afinidad y A-Z</p>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition-colors cursor-pointer active:scale-95"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
          {loading ? (
            <div className="text-center text-zinc-400 py-8 flex flex-col items-center gap-2">
              <div className="w-6 h-6 border-2 border-gold border-t-transparent rounded-full animate-spin" />
              <span className="text-xs">Cargando elenco...</span>
            </div>
          ) : sortedCast.length === 0 ? (
            <div className="text-center text-zinc-400 py-8">
              <Users size={32} className="mx-auto mb-3 opacity-30 text-gold" />
              <p className="text-sm">Sin personajes secundarios.</p>
              <p className="text-xs mt-1 max-w-xs mx-auto">Añade personajes para que el LLM los interprete y gestione su afinidad contigo.</p>
            </div>
          ) : sortedCast.map(member => {
            const aff = member.affinity || 0
            const info = getAffinityInfo(aff)
            const fillPct = Math.max(0, Math.min(100, ((aff + 100) / 200) * 100))

            return (
              <div key={member.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.04] hover:border-white/[0.14] overflow-hidden shadow-sm transition-all backdrop-blur-md">
                <div className="p-3">
                  <div className="flex items-center gap-3">
                    <div className="relative shrink-0">
                      <div
                        className={`w-11 h-11 rounded-full overflow-hidden bg-bg-elevated cursor-pointer ring-2 ${
                          member.is_deceased
                            ? 'ring-rose-500/70 grayscale brightness-90 contrast-125'
                            : 'ring-transparent hover:ring-accent/50'
                        } transition-all shadow-inner`}
                        onClick={() => fileRefs.current[member.id]?.click()}
                        title="Click para cambiar imagen"
                      >
                        <img src={member.avatar_path || PLACEHOLDER} alt={member.name} referrerPolicy="no-referrer" className="w-full h-full object-cover object-top" onError={e => { e.target.src = PLACEHOLDER }} />
                      </div>

                      {/* Calaverita en la esquina (toggleable) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          const nextVal = !member.is_deceased
                          setCast(prev => prev.map(m => m.id === member.id ? { ...m, is_deceased: nextVal } : m))
                          updateField(member, 'is_deceased', nextVal)
                        }}
                        title={member.is_deceased ? "💀 Personaje caído / fallecido (Click para revivir)" : "Marcar como muerto / derrotado (Click para activar calaverita)"}
                        className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-[10px] transition-all shadow-md cursor-pointer border select-none ${
                          member.is_deceased
                            ? 'bg-rose-950 text-rose-200 border-rose-500 ring-2 ring-rose-500/50 shadow-[0_0_8px_rgba(244,63,94,0.6)]'
                            : 'bg-zinc-900/90 text-zinc-400 border-zinc-700/80 hover:text-white hover:bg-zinc-800 opacity-40 hover:opacity-100 hover:scale-110'
                        }`}
                      >
                        💀
                      </button>
                    </div>
                    <input type="file" accept="image/*" className="hidden" ref={el => { fileRefs.current[member.id] = el }} onChange={e => e.target.files[0] && handleAvatarUpload(member, e.target.files[0])} />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <input
                          className={`input-base text-sm py-0.5 px-1.5 font-semibold w-full border-transparent hover:border-bg-border focus:border-accent ${
                            member.is_deceased ? 'text-zinc-400 line-through decoration-rose-500/60' : 'text-white'
                          }`}
                          value={member.name}
                          placeholder="Nombre"
                          onChange={e => setCast(prev => prev.map(m => m.id === member.id ? { ...m, name: e.target.value } : m))}
                          onBlur={e => updateField(member, 'name', e.target.value)}
                        />
                      </div>
                      <div className="flex items-center gap-1.5 px-1 mt-0.5 text-[11px] text-text-muted truncate flex-wrap">
                        <span className="truncate">{member.role || 'Sin rol definido'}</span>
                        {member.is_deceased && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm shrink-0">
                            💀 Fallecido
                          </span>
                        )}
                        {member.relationship && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm shrink-0">
                            💖 {member.relationship}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5">
                      {member.avatar_path && (
                        <button
                          type="button"
                          disabled={scanningId === member.id}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleVisualScan(member)
                          }}
                          className={`p-1 rounded transition-colors cursor-pointer ${
                            scanningId === member.id
                              ? 'text-cyan-400 bg-cyan-500/20'
                              : 'text-text-muted hover:text-cyan-300 hover:bg-cyan-500/10'
                          }`}
                          title="Escanear y memorizar apariencia física con Visión IA"
                        >
                          {scanningId === member.id ? <Loader2 size={15} className="animate-spin text-cyan-300" /> : <Eye size={15} />}
                        </button>
                      )}
                      <button onClick={() => setExpanded(prev => ({ ...prev, [member.id]: !prev[member.id] }))} className="text-text-muted hover:text-text-primary p-1 rounded hover:bg-white/5">
                        {expanded[member.id] ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      <button onClick={() => deleteMember(member.id)} className="text-text-muted hover:text-rose-400 transition-colors p-1 rounded hover:bg-rose-500/10"><Trash2 size={15} /></button>
                    </div>
                  </div>

                  {/* Compact Affinity Row */}
                  {member.track_affinity === false || member.track_affinity === 0 ? (
                    <div className="mt-2.5 pt-2 border-t border-white/5 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-medium px-2 py-0.5 rounded-full border text-[11px] bg-zinc-800/80 text-zinc-400 border-zinc-700/60">
                        <HeartOff size={11} className="text-zinc-400" />
                        <span>Afinidad inactiva</span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          updateField(member, 'track_affinity', true)
                        }}
                        className="text-[10px] text-purple-400 hover:text-purple-300 hover:underline cursor-pointer"
                      >
                        + Activar seguimiento
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="mt-2.5 pt-2 border-t border-white/5 flex items-center justify-between text-xs">
                        <span className={`flex items-center gap-1.5 font-medium px-2 py-0.5 rounded-full border text-[11px] ${info.badgeBg} ${info.color}`}>
                          <span>{info.heart}</span>
                          <span>{info.badgeText}</span>
                        </span>
                        <span className="font-mono text-[11px] font-bold text-white/90">
                          {aff > 0 ? `+${aff}` : aff} <span className="text-zinc-400 font-normal">/ 300</span>
                        </span>
                      </div>

                      {/* Affinity Meter Bar */}
                      <div className="mt-1.5 w-full bg-black/40 h-1.5 rounded-full overflow-hidden border border-white/5">
                        <div 
                          className={`h-full transition-all duration-500 ${info.barBg}`} 
                          style={{ width: `${info.fillPct}%` }}
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Expanded Details & Manual Override */}
                {expanded[member.id] && (
                  <div className="px-3 pb-3 space-y-3 border-t border-bg-border pt-3 bg-black/10">
                    {/* Vital Status Toggle */}
                    <div className="bg-bg-elevated/60 border border-white/10 rounded-xl p-2.5 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                          <span>💀 Estado Vital:</span>
                          <span className={member.is_deceased ? "text-rose-400 font-bold" : "text-emerald-400 font-medium"}>
                            {member.is_deceased ? "Fallecido / Caído" : "Vivo"}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-0.5">
                          {member.is_deceased ? "No intervendrá vivo en escenas presentes." : "Participa normalmente en la historia."}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const nextVal = !member.is_deceased
                          setCast(prev => prev.map(m => m.id === member.id ? { ...m, is_deceased: nextVal } : m))
                          updateField(member, 'is_deceased', nextVal)
                        }}
                        className={`text-xs px-2.5 py-1 rounded-lg border font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                          member.is_deceased
                            ? 'bg-rose-500/20 text-rose-200 border-rose-500/50 hover:bg-rose-500/30 shadow-[0_0_8px_rgba(244,63,94,0.3)]'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                        }`}
                      >
                        <span>💀</span>
                        <span>{member.is_deceased ? 'Fallecido (Revivir)' : 'Marcar Caído'}</span>
                      </button>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider block mb-1">Rol o Título</label>
                      <input className="input-base w-full text-xs" placeholder="Rol / Título (ej: Estudiante de Slifer Red, Profesora...)" value={member.role}
                        onChange={e => setCast(prev => prev.map(m => m.id === member.id ? { ...m, role: e.target.value } : m))}
                        onBlur={e => updateField(member, 'role', e.target.value)} />
                    </div>

                    {/* Relationship with Protagonist Field */}
                    <div className="bg-rose-500/5 border border-rose-500/20 rounded-xl p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold text-rose-300 uppercase tracking-wider flex items-center gap-1">
                          <span>💕 Relación / Vínculo (Etiqueta)</span>
                        </label>
                        {member.relationship && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-rose-500/25 text-rose-200 border border-rose-500/40">
                            💖 {member.relationship}
                          </span>
                        )}
                      </div>
                      <input
                        className="input-base w-full text-xs bg-black/40 border-rose-500/20 focus:border-rose-400"
                        placeholder="ej: Novia, Prometida, Amiga, Rival..."
                        value={member.relationship || ''}
                        onChange={e => setCast(prev => prev.map(m => m.id === member.id ? { ...m, relationship: e.target.value } : m))}
                        onBlur={e => updateField(member, 'relationship', e.target.value)}
                      />
                      {/* Presets */}
                      <div className="flex flex-wrap gap-1 pt-1">
                        {['Novia', 'Pareja', 'Prometida', 'Amiga de la infancia', 'Compañera', 'Rival'].map(preset => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              const newVal = member.relationship === preset ? '' : preset
                              setCast(prev => prev.map(m => m.id === member.id ? { ...m, relationship: newVal } : m))
                              updateField(member, 'relationship', newVal)
                            }}
                            className={`text-[10px] px-2 py-0.5 rounded-full border transition-all cursor-pointer ${
                              member.relationship === preset
                                ? 'bg-rose-500 text-white font-bold border-rose-400 shadow-[0_0_8px_rgba(236,72,153,0.5)]'
                                : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10 hover:border-rose-500/30'
                            }`}
                          >
                            {preset === 'Novia' || preset === 'Pareja' ? '💖 ' : preset === 'Prometida' ? '💍 ' : preset === 'Rival' ? '⚔️ ' : '✨ '}
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Manual Affinity Controls */}
                    {(() => {
                      const isTracked = member.track_affinity !== false && member.track_affinity !== 0
                      return (
                        <div className="bg-bg-elevated/60 border border-white/10 rounded-xl p-2.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                              {isTracked ? (
                                <Heart size={13} className="text-rose-400 fill-rose-400/40" />
                              ) : (
                                <HeartOff size={13} className="text-zinc-400" />
                              )}
                              <span>Afinidad ({isTracked ? `${info.badgeText} (${aff > 0 ? `+${aff}` : aff}/300)` : 'Desactivada'})</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => updateField(member, 'track_affinity', !isTracked)}
                              className={`text-[10px] px-2 py-0.5 rounded-full border transition-all flex items-center gap-1 cursor-pointer ${
                                isTracked
                                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                                  : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700'
                              }`}
                              title={isTracked ? "Desactivar seguimiento de afinidad para este personaje" : "Activar seguimiento de afinidad"}
                            >
                              {isTracked ? '❤️ Activa' : '🔇 Inactiva'}
                            </button>
                          </div>

                          {isTracked ? (
                            <>
                              <input 
                                type="range" 
                                min="-100" 
                                max="300" 
                                step="1"
                                value={aff}
                                onChange={e => {
                                  const val = parseInt(e.target.value) || 0
                                  setCast(prev => prev.map(m => m.id === member.id ? { ...m, affinity: val } : m))
                                }}
                                onMouseUp={e => updateField(member, 'affinity', parseInt(e.target.value) || 0)}
                                onTouchEnd={e => updateField(member, 'affinity', parseInt(e.target.value) || 0)}
                                className="w-full h-1.5 bg-black/40 rounded-lg appearance-none cursor-pointer accent-accent"
                              />

                              <div className="flex items-center justify-between gap-1 pt-1">
                                <button 
                                  onClick={() => adjustAffinity(member, -10)} 
                                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-rose-500/20 text-rose-300 text-[11px] font-mono transition-colors"
                                  title="Restar 10 puntos"
                                >
                                  -10
                                </button>
                                <button 
                                  onClick={() => adjustAffinity(member, -5)} 
                                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-rose-500/20 text-rose-300 text-[11px] font-mono transition-colors"
                                  title="Restar 5 puntos"
                                >
                                  -5
                                </button>
                                <button 
                                  onClick={() => updateField(member, 'affinity', 0)} 
                                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-zinc-500/20 text-zinc-300 text-[11px] font-mono transition-colors"
                                  title="Restablecer a Neutral (0)"
                                >
                                  0
                                </button>
                                <button 
                                  onClick={() => adjustAffinity(member, 5)} 
                                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-emerald-500/20 text-emerald-300 text-[11px] font-mono transition-colors"
                                  title="Sumar 5 puntos"
                                >
                                  +5
                                </button>
                                <button 
                                  onClick={() => adjustAffinity(member, 10)} 
                                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-emerald-500/20 text-emerald-300 text-[11px] font-mono transition-colors"
                                  title="Sumar 10 puntos"
                                >
                                  +10
                                </button>
                              </div>
                              <p className="text-[10px] text-zinc-400 leading-tight">
                                *Límites de IA por evento: max +5 / min -30 (a menos que indiques override).
                              </p>
                            </>
                          ) : (
                            <p className="text-[11px] text-zinc-400 bg-black/20 p-2 rounded-lg border border-white/5">
                              Este personaje se recuerda como conocido en el mundo pero su afinidad está desactivada para no saturar el Tracker ni las relaciones.
                            </p>
                          )}
                        </div>
                      )
                    })()}

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider block">
                          Descripción, Voz y Personalidad
                        </label>
                        <span className={`text-[10px] font-mono ${(member.description?.length || 0) > 900 ? 'text-amber-400' : 'text-zinc-400'}`}>
                          {member.description?.length || 0} / 1000 chars
                        </span>
                      </div>

                      {/* Quick voice & personality helpers */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {member.avatar_path && (
                          <button
                            type="button"
                            disabled={scanningId === member.id}
                            onClick={() => handleVisualScan(member)}
                            className="text-[10px] px-2.5 py-0.5 rounded border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 font-semibold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm hover:border-cyan-400 disabled:opacity-50"
                            title="Analiza la imagen oficial del personaje con Visión IA para armonizar su ficha y memorizar su apariencia física"
                          >
                            {scanningId === member.id ? (
                              <>
                                <Loader2 size={12} className="animate-spin text-cyan-300" />
                                <span>Memorizando visión...</span>
                              </>
                            ) : (
                              <>
                                <Eye size={12} className="text-cyan-400" />
                                <span>👁️ Escanear Visión IA</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const template = "Tono de voz: [Sarcástico / Enérgico / Formal / Frío]. Modismos: [Evitar 'muchacho', usa jerga juvenil]. Actitud: [Rebelde, protector]. Rasgos/Armas: [Espada motorizada Red Queen]."
                            const newVal = member.description ? `${member.description.trim()}\n${template}` : template
                            setCast(prev => prev.map(m => m.id === member.id ? { ...m, description: newVal } : m))
                            updateField(member, 'description', newVal)
                          }}
                          className="text-[10px] px-2 py-0.5 rounded border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 font-medium transition-colors cursor-pointer flex items-center gap-1"
                        >
                          <span>🎭</span>
                          <span>+ Plantilla de Voz</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const snippet = "Tono: Punk rebelde callejero, sarcástico y directo. PROHIBIDO hablar solemne o decir 'muchacho'."
                            const newVal = member.description ? `${member.description.trim()} | ${snippet}` : snippet
                            setCast(prev => prev.map(m => m.id === member.id ? { ...m, description: newVal } : m))
                            updateField(member, 'description', newVal)
                          }}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
                        >
                          ⚡ Punk/Rebelde
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const snippet = "Tono: Frío, solemne, disciplinado y culto. Rara vez muestra emociones."
                            const newVal = member.description ? `${member.description.trim()} | ${snippet}` : snippet
                            setCast(prev => prev.map(m => m.id === member.id ? { ...m, description: newVal } : m))
                            updateField(member, 'description', newVal)
                          }}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
                        >
                          ❄️ Estoico/Frío
                        </button>
                      </div>

                      <textarea
                        className="input-base w-full text-xs min-h-[96px] resize-y leading-relaxed font-sans"
                        rows={4}
                        placeholder="Define aquí su personalidad, actitud, tono al hablar, modismos o frases que NUNCA debe decir, armas y secretos..."
                        value={member.description || ''}
                        onChange={e => setCast(prev => prev.map(m => m.id === member.id ? { ...m, description: e.target.value } : m))}
                        onBlur={e => updateField(member, 'description', e.target.value)}
                      />
                      <p className="text-[10px] text-zinc-400 leading-tight">
                        💡 Hasta 1,000 caracteres se inyectan directamente al prompt del Game Master para asegurar fidelidad total a su personalidad.
                      </p>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider block mb-1">URL de Imagen Alternativa</label>
                      <input className="input-base w-full text-xs" placeholder="https://..."
                        value={member.avatar_path && member.avatar_path.startsWith('/uploads') ? '' : (member.avatar_path || '')}
                        onChange={e => setCast(prev => prev.map(m => m.id === member.id ? { ...m, avatar_path: e.target.value } : m))}
                        onKeyDown={e => { if (e.key === 'Enter') { e.target.blur(); updateField(member, 'avatar_path', e.target.value) } }}
                        onBlur={e => updateField(member, 'avatar_path', e.target.value)} />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <div className="p-4 border-t border-white/[0.08] bg-white/[0.02]">
          <button
            onClick={addMember}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-mono font-bold uppercase tracking-wider text-ink bg-gradient-to-r from-gold-bright via-gold to-gold-deep hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 transition-all cursor-pointer active:scale-95"
          >
            <Plus size={15} /> Añadir personaje al elenco
          </button>
        </div>
      </div>
    </>
  )
}
