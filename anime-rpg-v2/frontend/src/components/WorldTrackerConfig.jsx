import React, { useState, useEffect } from 'react'
import ArchetypeAvatarsManager from './ArchetypeAvatarsManager.jsx'

/**
 * Subcomponent for factions list textarea with local text state
 * to preserve multi-line editing and newlines without jumping or losing focus.
 */
function FactionsInput({ config, onChange }) {
  const [text, setText] = useState(() => (config?.list || []).join('\n'))

  useEffect(() => {
    const currentList = text.split('\n').map(s => s.trim()).filter(Boolean)
    const propList = config?.list || []
    if (JSON.stringify(currentList) !== JSON.stringify(propList)) {
      setText(propList.join('\n'))
    }
  }, [config?.list])

  return (
    <div className="space-y-2">
      <label className="text-[10px] text-zinc-400 font-medium block">Tipo de balance</label>
      <div className="flex gap-2">
        {['percentage', 'districts', 'points'].map(t => (
          <button
            key={t}
            type="button"
            onClick={() => onChange({ balance_type: t })}
            className={`text-[10px] px-2.5 py-1 rounded-lg border transition-all cursor-pointer font-medium ${
              config?.balance_type === t
                ? 'bg-accent/20 border-accent text-accent'
                : 'bg-white/5 border-white/10 text-zinc-400 hover:border-white/20'
            }`}
          >
            {t === 'percentage' ? '% Poder' : t === 'districts' ? 'Distritos' : 'Puntos'}
          </button>
        ))}
      </div>
      <label className="text-[10px] text-zinc-400 font-medium block mt-2">
        Facciones territoriales o políticas (una por línea)
      </label>
      <textarea
        rows={3}
        placeholder={"⚔️ Humanos\n🌿 Elfos\n🔥 Demonios"}
        value={text}
        onChange={e => {
          const val = e.target.value
          setText(val)
          onChange({ list: val.split('\n').map(s => s.trim()).filter(Boolean) })
        }}
        className="w-full bg-bg-elevated border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent font-mono resize-none"
      />
      <p className="text-[10px] text-zinc-400 mt-1">
        Solo facciones que compiten por el territorio en el mundo. Para fotos de personajes y roles (bandidos, mercaderes, etc.), usa el módulo "Avatares Genéricos de NPCs" abajo.
      </p>
    </div>
  )
}

/**
 * Subcomponent for rank scale input with local text state
 */
function RanksInput({ config, onChange }) {
  const [text, setText] = useState(() => (config?.ranks || []).join(', '))

  useEffect(() => {
    const currentRanks = text.split(',').map(s => s.trim()).filter(Boolean)
    const propRanks = config?.ranks || []
    if (JSON.stringify(currentRanks) !== JSON.stringify(propRanks)) {
      setText(propRanks.join(', '))
    }
  }, [config?.ranks])

  return (
    <div>
      <label className="text-[10px] text-zinc-400 font-medium mb-1 block">
        Escala de rangos (separados por coma)
      </label>
      <input
        type="text"
        placeholder="Recluta, Soldado, Caballero, Campeón, Leyenda"
        value={text}
        onChange={e => {
          const val = e.target.value
          setText(val)
          onChange({ ranks: val.split(',').map(r => r.trim()).filter(Boolean) })
        }}
        className="w-full bg-bg-elevated border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent"
      />
    </div>
  )
}

/**
 * Subcomponent for world entities with local text state
 */
function WorldEntitiesInput({ config, onChange }) {
  const [text, setText] = useState(() =>
    Object.entries(config?.entities || {}).map(([k, v]) => `${k}: ${v}`).join('\n')
  )

  useEffect(() => {
    const currentObj = {}
    text.split('\n').forEach(line => {
      const [k, ...rest] = line.split(':')
      if (k?.trim()) currentObj[k.trim()] = rest.join(':').trim() || 'Unknown'
    })
    const propObj = config?.entities || {}
    if (JSON.stringify(currentObj) !== JSON.stringify(propObj)) {
      setText(Object.entries(propObj).map(([k, v]) => `${k}: ${v}`).join('\n'))
    }
  }, [config?.entities])

  return (
    <div>
      <label className="text-[10px] text-zinc-400 font-medium mb-1 block">
        Entidades clave y estado inicial (nombre: estado, una por línea)
      </label>
      <textarea
        rows={3}
        placeholder={"Beelzebub: Alive\nLeviathan: Alive\nWendigo: Unknown"}
        value={text}
        onChange={e => {
          const val = e.target.value
          setText(val)
          const obj = {}
          val.split('\n').forEach(line => {
            const [k, ...rest] = line.split(':')
            if (k?.trim()) obj[k.trim()] = rest.join(':').trim() || 'Unknown'
          })
          onChange({ entities: obj })
        }}
        className="w-full bg-bg-elevated border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent font-mono resize-none"
      />
    </div>
  )
}

/**
 * Top-level stable ToggleRow component (never declared inside a render function)
 */
function ToggleRow({ modKey, icon, title, desc, color = 'accent', config, onUpdateMod }) {
  const modConfig = config?.[modKey] || {}
  const rawArch = config?.archetypes
  const enabled = modKey === 'archetypes'
    ? (typeof rawArch === 'object' && !Array.isArray(rawArch)
        ? rawArch.enabled !== false
        : (Array.isArray(rawArch) ? rawArch.length > 0 : false))
    : !!modConfig.enabled

  const handleToggle = () => {
    if (modKey === 'archetypes') {
      const list = Array.isArray(rawArch) ? rawArch : (rawArch?.list || [])
      onUpdateMod('archetypes', { enabled: !enabled, list })
    } else {
      onUpdateMod(modKey, { enabled: !enabled })
    }
  }

  return (
    <div
      className={`p-3.5 rounded-xl border transition-all ${
        enabled
          ? `bg-${color}/8 border-${color}/40`
          : 'bg-bg-card border-bg-border hover:border-white/20'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center text-base shrink-0 transition-colors ${
              enabled ? `bg-${color}/20` : 'bg-white/5'
            }`}
          >
            {icon}
          </div>
          <div>
            <div className="text-sm font-bold text-white">{title}</div>
            <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">{desc}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
            enabled ? 'bg-accent' : 'bg-white/10'
          }`}
          aria-label={`Activar o desactivar ${title}`}
        >
          <div
            className={`w-5 h-5 rounded-full bg-white transition-transform ${
              enabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {enabled && (
        <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-2">
          {modKey === 'economy' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-zinc-400 font-medium mb-1 block">
                  Nombre de moneda
                </label>
                <input
                  type="text"
                  placeholder="Oro, Créditos, Zennies..."
                  value={modConfig.currency_name || ''}
                  onChange={e => onUpdateMod('economy', { currency_name: e.target.value })}
                  className="w-full bg-bg-elevated border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-400 font-medium mb-1 block">
                  Cantidad inicial
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="100"
                  value={modConfig.starting_amount ?? 100}
                  onChange={e =>
                    onUpdateMod('economy', {
                      starting_amount: e.target.value === '' ? 0 : parseInt(e.target.value) || 0
                    })
                  }
                  className="w-full bg-bg-elevated border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent font-mono"
                />
              </div>
            </div>
          )}

          {modKey === 'factions' && (
            <FactionsInput
              config={modConfig}
              onChange={patch => onUpdateMod('factions', patch)}
            />
          )}

          {modKey === 'archetypes' && (
            <ArchetypeAvatarsManager
              archetypes={Array.isArray(config?.archetypes) ? config.archetypes : (config?.archetypes?.list || [])}
              onChange={newList => onUpdateMod('archetypes', { enabled: true, list: newList })}
            />
          )}

          {modKey === 'rank' && (
            <RanksInput
              config={modConfig}
              onChange={patch => onUpdateMod('rank', patch)}
            />
          )}

          {modKey === 'world_entities' && (
            <WorldEntitiesInput
              config={modConfig}
              onChange={patch => onUpdateMod('world_entities', patch)}
            />
          )}

          {modKey === 'custom_metric' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-zinc-400 font-medium mb-1 block">
                  Nombre de la métrica
                </label>
                <input
                  type="text"
                  placeholder="Reputación, Karma..."
                  value={modConfig.name || ''}
                  onChange={e => onUpdateMod('custom_metric', { name: e.target.value })}
                  className="w-full bg-bg-elevated border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-400 font-medium mb-1 block">
                  Tipo
                </label>
                <select
                  value={modConfig.type || 'number'}
                  onChange={e => onUpdateMod('custom_metric', { type: e.target.value })}
                  className="w-full bg-bg-elevated border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent"
                >
                  <option value="number">Número</option>
                  <option value="percentage">Porcentaje</option>
                  <option value="text">Texto libre</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * WorldTrackerConfig
 * Displays and allows configuring all 9 world tracker modules with stable input focus.
 */
export default function WorldTrackerConfig({ trackerConfig = {}, onChange }) {
  const handleUpdateMod = (modKey, val) => {
    if (!onChange) return
    let updated
    if (modKey === 'archetypes') {
      const list = val.list !== undefined ? val.list : (Array.isArray(val) ? val : (trackerConfig?.archetypes?.list || []))
      const enabled = val.enabled !== undefined ? val.enabled : true
      updated = {
        ...trackerConfig,
        archetypes: { enabled, list }
      }
    } else {
      updated = {
        ...trackerConfig,
        [modKey]: {
          ...(trackerConfig?.[modKey] || {}),
          ...val
        }
      }
    }
    onChange(updated)
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-4 space-y-3">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-sm font-bold text-white flex items-center gap-1.5">
          ⚙️ Tracker del Mundo
        </span>
        <span className="text-[10px] text-zinc-400 ml-1">
          Información que aparece en el chat durante la partida (opcional)
        </span>
      </div>

      <ToggleRow
        modKey="economy"
        icon="💰"
        title="Economía / Moneda"
        desc="El jugador tiene dinero que puede ganar y gastar."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="factions"
        icon="⚔️"
        title="Facciones y Balance de Poder"
        desc="Muestra el balance de poder territorial o político (Humanos, Elfos, Demonios, etc.)."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="archetypes"
        icon="🎭"
        title="Avatares Genéricos de NPCs (Arquetipos, Roles y Razas)"
        desc="Sube fotos para cuando hablen personajes sin foto fija en la historia (Humanos, Elfos, Demonios, Bandidos, Mercaderes, Guardias...)."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="rank"
        icon="🎖️"
        title="Rango / Progresión del jugador"
        desc="El jugador sube de rango a lo largo de la historia."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="quests"
        icon="📋"
        title="Misiones y Objetivos"
        desc="Muestra la misión activa, sub-objetivos y nivel de amenaza."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="survival"
        icon="❤️"
        title="Stats de Supervivencia"
        desc="Salud, saciedad, condición y compañeros activos."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="reputation"
        icon="🏴"
        title="Reputación Global"
        desc="Nivel de reputación del jugador con un label descriptivo."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="world_entities"
        icon="👁️"
        title="Entidades Clave del Mundo"
        desc="Rastrea el estado (vivo/muerto/activo) de personajes o fuerzas globales."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="custom_metric"
        icon="📊"
        title="Métrica Personalizada"
        desc="Añade una dimensión única al mundo: Karma, Corrupción, etc."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
      <ToggleRow
        modKey="action_suggestions"
        icon="💡"
        title="Opciones de Acción (IA)"
        desc="La IA propone 3 acciones posibles con dificultad al final de cada respuesta."
        config={trackerConfig}
        onUpdateMod={handleUpdateMod}
      />
    </div>
  )
}
