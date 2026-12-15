import React, { useState } from 'react'
import { X, History, Heart, Shield, Sparkles, TrendingUp, Trash2, Filter, Coins, FileText } from 'lucide-react'
import clsx from 'clsx'

const TYPE_CONFIG = {
  affinity: {
    positive: {
      icon: Heart,
      fill: true,
      bg: 'bg-rose-500/10 border-rose-500/20',
      text: 'text-rose-300',
      glow: '',
      badge: 'bg-rose-500/15 text-rose-200 border-rose-500/25',
    },
    negative: {
      icon: Heart,
      fill: false,
      bg: 'bg-black/30 border-white/10',
      text: 'text-zinc-400',
      glow: '',
      badge: 'bg-white/5 text-zinc-300 border-white/10',
    },
  },
  skill: {
    icon: Shield,
    bg: 'bg-amber-500/10 border-amber-500/20',
    text: 'text-gold-soft',
    glow: '',
    badge: 'bg-amber-500/15 text-gold-soft border-amber-500/25',
  },
  new_skill: {
    icon: Sparkles,
    bg: 'bg-accent/10 border-accent/25',
    text: 'text-accent-hover',
    glow: '',
    badge: 'bg-accent/15 text-gold-soft border-accent/30',
  },
  stat: {
    icon: TrendingUp,
    bg: 'bg-white/[0.04] border-white/10',
    text: 'text-slate-300',
    glow: '',
    badge: 'bg-white/10 text-slate-200 border-white/15',
  },
  sheet: {
    icon: FileText,
    bg: 'bg-white/[0.04] border-white/10',
    text: 'text-slate-300',
    glow: '',
    badge: 'bg-white/10 text-slate-200 border-white/15',
  },
  inventory: {
    icon: Coins,
    bg: 'bg-amber-500/10 border-amber-500/20',
    text: 'text-gold-soft',
    glow: '',
    badge: 'bg-amber-500/15 text-gold-soft border-amber-500/25',
  },
}

function getConfig(item) {
  if (item.type === 'affinity') {
    return item.delta >= 0 ? TYPE_CONFIG.affinity.positive : TYPE_CONFIG.affinity.negative
  }
  return TYPE_CONFIG[item.type] || TYPE_CONFIG.stat
}

import { useDialogA11y } from '../hooks/useDialogA11y.js'
export default function ActivityLogModal({ isOpen, onClose, logs = [], onClear }) {
  const { ref, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Registro de actividad' })
  const [filter, setFilter] = useState('all')

  if (!isOpen) return null

  const filteredLogs = logs.filter(item => {
    if (filter === 'affinity')  return item.type === 'affinity'
    if (filter === 'skills')    return item.type === 'skill' || item.type === 'new_skill'
    if (filter === 'stats')     return item.type === 'stat'
    if (filter === 'sheet')     return item.type === 'sheet'
    if (filter === 'inventory') return item.type === 'inventory'
    return true
  })

  const counts = {
    all:       logs.length,
    affinity:  logs.filter(l => l.type === 'affinity').length,
    skills:    logs.filter(l => l.type === 'skill' || l.type === 'new_skill').length,
    stats:     logs.filter(l => l.type === 'stat').length,
    sheet:     logs.filter(l => l.type === 'sheet').length,
    inventory: logs.filter(l => l.type === 'inventory').length,
  }

  return (
    <div ref={ref} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />

      {/* Modal Card */}
      <div 
        className="relative w-full max-w-xl max-h-[85vh] bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl flex flex-col overflow-hidden text-zinc-200 animate-scale-in"
        onClick={e => e.stopPropagation()}
      >
        {/* Ambient top glow */}
        <div className="absolute top-0 left-0 right-0 h-20 bg-gradient-to-b from-gold/10 to-transparent pointer-events-none rounded-t-2xl" />

        {/* Modal Header */}
        <div className="relative flex items-center justify-between px-6 py-4 border-b border-white/[0.06] bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-gold shadow-inner">
              <History size={16} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white tracking-wide font-sans">Registro de Actividad</h2>
              <p className="text-[11px] text-zinc-400">Afinidad · XP · Skills · Ficha · Comercio (máx. 20)</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Capacity badge */}
            <span className="text-[10px] font-mono font-medium text-gold-light bg-white/[0.04] border border-white/10 rounded-lg px-2 py-0.5">
              {logs.length}/20
            </span>

            {/* Summary stats */}
            {logs.length > 0 && (
              <div className="hidden sm:flex items-center gap-1 bg-white/[0.04] border border-white/[0.08] rounded-xl px-2.5 py-1">
                <span className="text-[11px] text-rose-400 font-bold">{counts.affinity}</span>
                <span className="text-zinc-400 text-[10px]">aff</span>
                <span className="text-zinc-700 mx-0.5">·</span>
                <span className="text-[11px] text-amber-400 font-bold">{counts.skills}</span>
                <span className="text-zinc-400 text-[10px]">xp</span>
                <span className="text-zinc-700 mx-0.5">·</span>
                <span className="text-[11px] text-blue-400 font-bold">{counts.stats}</span>
                <span className="text-zinc-400 text-[10px]">stats</span>
                {counts.sheet > 0 && (
                  <>
                    <span className="text-zinc-700 mx-0.5">·</span>
                    <span className="text-[11px] text-cyan-400 font-bold">{counts.sheet}</span>
                    <span className="text-zinc-400 text-[10px]">ficha</span>
                  </>
                )}
                {counts.inventory > 0 && (
                  <>
                    <span className="text-zinc-700 mx-0.5">·</span>
                    <span className="text-[11px] text-emerald-400 font-bold">{counts.inventory}</span>
                    <span className="text-zinc-400 text-[10px]">💎</span>
                  </>
                )}
              </div>
            )}
            {logs.length > 0 && (
              <button
                onClick={onClear}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-all duration-200 cursor-pointer active:scale-95"
                title="Limpiar registro"
              >
                <Trash2 size={15} />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-all duration-200 cursor-pointer active:scale-95"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 px-5 py-2.5 border-b border-white/[0.06] bg-black/20">
          <Filter size={11} className="text-zinc-400 shrink-0" />
          <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
            {[
              { id: 'all',       label: 'Todos',       emoji: '📋' },
              { id: 'affinity',  label: 'Afinidad',    emoji: '💖' },
              { id: 'skills',    label: 'Skills & XP', emoji: '⚔️' },
              { id: 'stats',     label: 'Atributos',   emoji: '📊' },
              { id: 'sheet',     label: 'Ficha',       emoji: '📜' },
              { id: 'inventory', label: 'Comercio',    emoji: '💎' },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={clsx(
                  "px-3 py-1 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95",
                  filter === tab.id
                    ? "bg-gold/15 text-gold-light border border-gold/40 shadow-[0_0_12px_rgba(207,168,110,0.2)]"
                    : "text-zinc-400 hover:text-zinc-200 bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06]"
                )}
              >
                <span>{tab.emoji}</span>
                <span>{tab.label}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/40 text-zinc-400 font-mono">
                  {counts[tab.id]}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Log Entries — Timeline */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {filteredLogs.length === 0 ? (
            <div className="py-16 text-center text-zinc-400 flex flex-col items-center gap-4 animate-fade-in">
              <div className="w-16 h-16 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center text-zinc-400 shadow-inner">
                <History size={28} />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-300">Sin registros todavía</p>
                <p className="text-xs text-zinc-400 max-w-xs mt-1.5 leading-relaxed">
                  Habla, canta, pelea o entrena en la historia — cada acción genera afinidad y XP.
                </p>
              </div>
            </div>
          ) : (
            <div className="relative">
              {/* Timeline vertical line */}
              <div className="absolute left-[18px] top-4 bottom-4 w-px bg-gradient-to-b from-gold/40 via-white/10 to-transparent" />

              <div className="space-y-1">
                {filteredLogs.map((item, i) => {
                  const cfg = getConfig(item)
                  const Icon = cfg.icon

                  let title = item.title
                  let subtitle = item.subtitle
                  let reason = item.reason
                  let badge = item.badge

                  // Normalize display values for sheet and legacy logs
                  if (item.type === 'sheet' || !title) {
                    if (!title && item.text) {
                      if (item.text.includes('->')) {
                        const parts = item.text.split('->')
                        const rawField = parts[0].replace(/Ficha de Rol actualizada:\s*/i, '').trim().toUpperCase()
                        const FIELD_NAMES = {
                          STATUS: 'Estado',
                          TIER: 'Rango / Tier',
                          TITLE: 'Título Honorífico',
                          AFFILIATION: 'Afiliación',
                          CONDITION: 'Condición',
                          INVENTORY: 'Inventario',
                        }
                        const fieldLabel = FIELD_NAMES[rawField] || rawField
                        title = `Ficha: ${fieldLabel}`
                        subtitle = `Actualizado a: ${parts[1].trim()}`
                        badge = badge || 'FICHA'
                      } else {
                        title = item.text
                      }
                    } else if (!title) {
                      title = 'Ficha de Rol'
                    }
                    if (!reason && item.type === 'sheet') {
                      reason = 'Actualización automática en la Ficha de Rol del protagonista.'
                    }
                  }

                  return (
                    <div
                      key={item.id}
                      className="relative pl-11 animate-item-appear group"
                      style={{
                        animationDelay: `${Math.min(i * 40, 400)}ms`,
                        animationFillMode: 'both',
                      }}
                    >
                      {/* Timeline dot / icon */}
                      <div className={clsx(
                        "absolute left-0 top-3 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border",
                        cfg.bg, cfg.glow,
                        "transition-transform group-hover:scale-110 duration-200"
                      )}>
                        <Icon
                          size={15}
                          className={cfg.text}
                          fill={cfg.fill ? 'currentColor' : 'none'}
                          fillOpacity={cfg.fill ? 0.5 : undefined}
                        />
                      </div>

                      {/* Content card */}
                      <div className="bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.06] hover:border-white/10 rounded-xl px-3.5 py-2.5 mb-2 transition-all duration-200">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-white tracking-wide">{title}</span>
                              {badge && (
                                <span className={clsx(
                                  "text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase font-mono tracking-widest border",
                                  cfg.badge
                                )}>
                                  {badge}
                                </span>
                              )}
                            </div>
                            {subtitle && (
                              <p className="text-xs text-zinc-300 mt-0.5 font-medium">{subtitle}</p>
                            )}
                            {reason && (
                              <p className="text-[11px] text-zinc-400 mt-1.5 italic leading-relaxed border-l-2 border-white/10 pl-2">
                                {reason}
                              </p>
                            )}
                          </div>
                          <span className="text-[10px] text-zinc-400 whitespace-nowrap font-mono pt-0.5 shrink-0">
                            {item.time}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/[0.08] bg-white/[0.02] flex items-center justify-between text-xs text-zinc-400">
          <span>
            <strong className="text-zinc-300">{filteredLogs.length}</strong>
            {filter !== 'all' ? ` de ${logs.length}` : ''} eventos
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-300 hover:text-white font-semibold text-xs transition-all duration-200"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}
