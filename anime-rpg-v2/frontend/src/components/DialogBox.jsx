/**
 * DialogBox — renders messages with light novel prose, scene headers,
 * embedded character illustrations with fantasy dividers, INFO status box,
 * and OOC.ai dialogue styling.
 */
import React, { useMemo } from 'react'
import clsx from 'clsx'
import { Wand2, Sparkles, MapPin, Copy, Check, Image, RotateCcw, MoreHorizontal, Pencil, Trash2, Clock, Maximize2, Minimize2, Crop, X, Heart, Shield, Scroll, Award, Compass } from 'lucide-react'
import {
  parseContent,
  extractAllSpeakers,
  extractLastSpeaker,
  extractSuggestedOptions,
  parseDialogueParts,
  findCastMember,
  findAvatarFor,
  findRoleFor,
  findRelationshipFor,
} from '../utils/dialogParser.js'
import { readStorage, writeStorage } from '../lib/storage.js'
import { useDialogA11y } from '../hooks/useDialogA11y.js'


export const FormattedText = React.memo(function FormattedText({ content, protagonistName = '' }) {
  if (!content) return null

  // Normalize any leftover {{user}} or {{char}} prompt tags
  const resolvedProtag = (protagonistName || '').trim() || 'tú'
  const normalizedContent = content
    .replace(/\{\{user\}\}/gi, resolvedProtag)
    .replace(/\{\{char\}\}/gi, '')

  // Delimiter regex: matches either a skill tag [SkillName] or a quote character ["“”«»]
  const pattern = /(\[[A-Za-zÁÉÍÓÚáéíóúñÑ0-9\s():/+\-_.]{2,50}\]|["“”«»])/g

  const lines = normalizedContent.split('\n')
  const outputTokens = []

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx]
    if (lineIdx > 0) {
      outputTokens.push({ type: 'newline', text: '\n' })
    }

    if (!line) continue

    let lastIdx = 0
    let inQuote = false
    let match

    pattern.lastIndex = 0

    while ((match = pattern.exec(line)) !== null) {
      const start = match.index
      const end = pattern.lastIndex
      const matched = match[1]

      // Text before match
      if (start > lastIdx) {
        const textBefore = line.substring(lastIdx, start)
        outputTokens.push({
          type: inQuote ? 'speech' : 'narration',
          text: textBefore
        })
      }

      if (matched.startsWith('[') && matched.endsWith(']')) {
        const skillName = matched.slice(1, -1)
        const isPureScore = /^[+-]?\d+[%]?$/.test(skillName.trim())
        const isStatusKeyword = /^(COMANDOS|MISI[OÓ]N|REPUTACI[OÓ]N|ESTADO|AFECTO|RESUMEN|DESCONOCIDO|VERMAPA|OPCIONES)$/i.test(skillName.trim())
        if (!skillName.startsWith('PERSONAJE') && !skillName.startsWith('NARRADOR') && !isPureScore && !isStatusKeyword) {
          outputTokens.push({ type: 'skill', text: skillName })
        } else {
          outputTokens.push({
            type: inQuote ? 'speech' : 'narration',
            text: matched
          })
        }
      } else if (['"', '“', '”', '«', '»'].includes(matched)) {
        if (!inQuote) {
          inQuote = true
          outputTokens.push({ type: 'speech', text: '“' })
        } else {
          inQuote = false
          outputTokens.push({ type: 'speech', text: '”' })
        }
      }

      lastIdx = end
      if (match[0].length === 0) pattern.lastIndex++
    }

    // Remaining text on line
    if (lastIdx < line.length) {
      const remaining = line.substring(lastIdx)
      outputTokens.push({
        type: inQuote ? 'speech' : 'narration',
        text: remaining
      })
    }
  }

  // Coalesce adjacent tokens of the same type (except skills)
  const merged = []
  for (let i = 0; i < outputTokens.length; i++) {
    const tok = outputTokens[i]
    if (merged.length > 0 && merged[merged.length - 1].type === tok.type && tok.type !== 'skill') {
      merged[merged.length - 1].text += tok.text
    } else {
      merged.push({ ...tok })
    }
  }

  return (
    <>
      {merged.map((tok, idx) => {
        if (tok.type === 'skill') {
          return (
            <span
              key={`sk_${idx}`}
              className="font-mono text-xs sm:text-[13px] text-amber-200/90 tracking-wide inline-block my-0.5 select-all font-medium"
            >
              [{tok.text}]
            </span>
          )
        }
        if (tok.type === 'speech') {
          return (
            <span key={`sp_${idx}`} className="text-prose-speech font-medium">
              {tok.text}
            </span>
          )
        }
        if (tok.type === 'narration') {
          // Los beats entre asteriscos van en cursiva y más apagados, como en zeta.
          const trozos = tok.text.split(/(\*[^*\n]+\*)/g)
          return (
            <span key={`nr_${idx}`}>
              {trozos.map((t, i) =>
                t.length > 2 && t.startsWith('*') && t.endsWith('*') ? (
                  <em key={i} className="italic text-white/60">{t.slice(1, -1)}</em>
                ) : (
                  <span key={i}>{t}</span>
                )
              )}
            </span>
          )
        }
        return <span key={`nr_${idx}`}>{tok.text}</span>
      })}
    </>
  )
})

function OrnateDivider() {
  return (
    <div className="w-full flex items-center justify-center my-4 text-white/10 select-none">
      <div className="w-24 h-[1px] bg-white/10" />
      <span className="mx-3 text-[10px] text-zinc-400 font-mono">✦</span>
      <div className="w-24 h-[1px] bg-white/10" />
    </div>
  )
}

function SceneHeader({ rawLine }) {
  const tokens = rawLine
    .split('|')
    .map(t => t.trim())
    .filter(Boolean)

  if (tokens.length === 0) return null

  // Separate location (usually the last token when it's not a time or weather emoji)
  let location = null
  let metaTokens = tokens

  if (tokens.length >= 2) {
    const lastTok = tokens[tokens.length - 1]
    const isTime = /\b\d{1,2}:\d{2}\b/.test(lastTok)
    const isWeather = /^[🌞☀️⛅🌧️⛈️❄️🌙⭐🌤️]+$/.test(lastTok)
    const isDay = /^D\d+/i.test(lastTok)
    if (!isTime && !isWeather && !isDay) {
      location = lastTok
      metaTokens = tokens.slice(0, -1)
    }
  }

  return (
    <div className="my-5 p-3 sm:px-4 sm:py-3 rounded-2xl bg-[#0c0e15]/80 border border-white/[0.08] shadow-[0_4px_24px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-xl flex flex-col gap-2 select-none">
      {/* Top row: Chronomancy & Time Chips */}
      <div className="flex items-center flex-wrap gap-2 text-xs">
        <span className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_8px_rgba(226,184,104,0.6)] shrink-0" />
        {metaTokens.map((tok, idx) => {
          const isDay = /^D\d+/i.test(tok) || idx === 0
          const hasTime = /\b\d{1,2}:\d{2}\b/.test(tok)
          const isWeather = /^[🌞☀️⛅🌧️⛈️❄️🌙⭐🌤️]/.test(tok)

          return (
            <span
              key={idx}
              className={clsx(
                "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] transition-colors",
                isDay && "bg-accent/15 border-accent/35 text-gold-pale font-mono font-bold tracking-wider",
                hasTime && "bg-white/[0.04] border-white/[0.08] text-zinc-200 font-mono",
                isWeather && "bg-amber-500/10 border-amber-500/20 text-sm py-0 px-1.5",
                !isDay && !hasTime && !isWeather && "bg-white/[0.025] border-white/[0.06] text-zinc-300 font-medium"
              )}
            >
              {hasTime && <Clock size={11} className="text-accent shrink-0" />}
              <span>{tok}</span>
            </span>
          )
        })}
      </div>

      {/* Bottom row: Scene Location */}
      {location && (
        <div className="flex items-center gap-2 pt-2 border-t border-white/[0.05] text-xs text-zinc-100 font-medium">
          <MapPin size={13} className="text-accent shrink-0" />
          <span className="tracking-wide text-zinc-200">{location}</span>
        </div>
      )}
    </div>
  )
}

function parseGameStateHUD(content) {
  if (!content) return null
  const isStatus = /ESTADO DE LA PARTIDA|\[(?:COMANDOS|MISI[OÓ]N|REPUTACI[OÓ]N|AFECTO)\]/i.test(content)
  if (!isStatus) return null

  const lines = content.split(/\r?\n/)
  let currentSection = null
  const sections = {
    commands: [],
    mission: [],
    reputation: [],
    affinity: [],
    other: [],
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line === 'ESTADO DE LA PARTIDA' || line.startsWith('• ESTADO')) continue

    if (/^\[?COMANDOS\]?/i.test(line)) {
      currentSection = 'commands'
      continue
    }
    if (/^\[?MISI[OÓ]N\]?/i.test(line)) {
      currentSection = 'mission'
      continue
    }
    if (/^\[?REPUTACI[OÓ]N\]?/i.test(line)) {
      currentSection = 'reputation'
      continue
    }
    if (/^\[?(?:AFECTO|AFINIDAD|V[IÍ]NCULOS)\]?/i.test(line)) {
      currentSection = 'affinity'
      continue
    }

    if (currentSection) {
      sections[currentSection].push(line)
    } else {
      sections.other.push(line)
    }
  }

  // Mission
  const missionText = sections.mission
    .map(m => m.replace(/^[📄📜•\s-]+/g, '').trim())
    .filter(Boolean)
    .join(' ')

  // Reputation
  let repLevel = null
  let repPercent = null
  let repRankTitle = null
  const factions = []

  for (const rLine of sections.reputation) {
    const repMatch = rLine.match(/Reputaci[oó]n:\s*(?:(?:Lv\.?|Nivel)\s*(\d+))?\s*(\d+)%?\s*(?:\[(.*?)\])?/i)
    if (repMatch) {
      repLevel = repMatch[1] || '1'
      repPercent = parseInt(repMatch[2]) || 0
      repRankTitle = repMatch[3] || ''
    }

    if (/Facciones:/i.test(rLine)) {
      const cleanLine = rLine.replace(/^.*?Facciones:\s*/i, '')
      const parts = cleanLine.split(/[·•|]/)
      for (const p of parts) {
        const item = p.trim()
        if (!item) continue
        const facMatch = item.match(/^(.*?)\s*\((.*?)\)$/)
        if (facMatch) {
          factions.push({ name: facMatch[1].trim(), status: facMatch[2].trim() })
        } else {
          factions.push({ name: item, status: '' })
        }
      }
    }
  }

  // Affinity
  const affinityList = []
  let pendingChar = null

  for (let i = 0; i < sections.affinity.length; i++) {
    const aLine = sections.affinity[i].trim()
    if (!aLine) continue

    const singleMatch = aLine.match(/^[✨🖤•\s-]*([A-Za-zÁÉÍÓÚáéíóúñÑ\s]+?)\s*:\s*(?:(?:Nivel|Lv\.?)\s*(\d+))?\s*(?:\[?(\d+)%\]?)/i)
    if (singleMatch && singleMatch[3] !== undefined) {
      affinityList.push({
        name: singleMatch[1].trim(),
        level: singleMatch[2] ? `Nivel ${singleMatch[2]}` : 'Nivel 1',
        percent: parseInt(singleMatch[3]) || 0,
      })
      continue
    }

    if (/^[✨•-]\s*([A-Za-zÁÉÍÓÚáéíóúñÑ\s]+)/.test(aLine) && !/Afecto/i.test(aLine)) {
      pendingChar = aLine.replace(/^[✨•\s-]+/, '').trim()
    } else if (/Afecto/i.test(aLine)) {
      const match = aLine.match(/Afecto:\s*(?:(?:Nivel|Lv\.?)\s*(\d+))?\s*(?:\[?(\d+)%\]?)/i)
      const name = pendingChar || 'Personaje'
      const level = match?.[1] ? `Nivel ${match[1]}` : 'Nivel 1'
      const percent = match?.[2] ? parseInt(match[2]) : 0
      affinityList.push({ name, level, percent })
      pendingChar = null
    }
  }

  // Commands
  const commands = sections.commands
    .map(c => {
      const clean = c.replace(/[\[\]🗺️📄•]/g, '').trim()
      if (/^VerMapa$/i.test(clean)) return '🗺️ Ver Mapa'
      return clean
    })
    .filter(Boolean)

  const hasAnyData = missionText || factions.length > 0 || affinityList.length > 0 || repPercent !== null || commands.length > 0
  if (!hasAnyData) return null

  return {
    missionText,
    repLevel,
    repPercent,
    repRankTitle,
    factions,
    affinityList,
    commands,
    other: sections.other,
  }
}

function GameStateHUD({ status, onCopy, copied, castList = [], character = null, worldInfo = null }) {
  const trackerCfg = worldInfo?.tracker_config || {}
  const archetypes = trackerCfg.archetypes?.list || trackerCfg.archetypes || []

  return (
    <div className="my-6 rounded-2xl bg-obsidian-deep/95 border border-white/[0.08] shadow-[0_16px_50px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl p-4 sm:p-5 relative animate-fade-in font-sans select-none overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.06] mb-4">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-gold/15 border border-gold/30 flex items-center justify-center text-gold shadow-sm">
            <Compass size={12} />
          </div>
          <span className="font-mono font-bold text-xs uppercase tracking-wider text-gold-light">
            Estado de la Partida
          </span>
          <span className="w-1.5 h-1.5 rounded-full bg-gold shadow-[0_0_8px_rgba(207,168,110,0.6)] animate-pulse ml-0.5" />
        </div>

        <button
          type="button"
          onClick={onCopy}
          className="text-zinc-400 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/5 cursor-pointer font-mono text-[11px] flex items-center gap-1.5 border border-white/[0.06] active:scale-95"
          title="Copiar estado en texto"
        >
          {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          <span className="text-[10px] hidden sm:inline">{copied ? "Copiado" : "Copiar"}</span>
        </button>
      </div>

      <div className="space-y-4">
        {/* Row 1: Misión & Reputación */}
        {(status.missionText || status.repPercent !== null) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Active Mission */}
            {status.missionText && (
              <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-3 flex flex-col justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 mb-1.5">
                  <Scroll size={12} className="text-amber-400" />
                  <span>Misión Activa</span>
                </span>
                <p className="text-xs sm:text-[13px] font-medium text-zinc-200 leading-snug">
                  {status.missionText}
                </p>
              </div>
            )}

            {/* General Reputation */}
            {status.repPercent !== null && (
              <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-3 flex flex-col justify-between">
                <div className="flex items-center justify-between text-[10px] font-mono mb-1.5">
                  <span className="uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <Award size={12} className="text-gold" />
                    <span>Reputación</span>
                  </span>
                  <span className="text-zinc-300 font-semibold">
                    {status.repLevel ? `Nv. ${status.repLevel}` : ''} {status.repRankTitle ? `· ${status.repRankTitle}` : ''}
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-mono text-gold-light font-bold">
                    <span>Progreso</span>
                    <span>{status.repPercent}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-black/60 rounded-full overflow-hidden border border-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-600 via-gold to-[#fef08a] transition-all duration-500"
                      style={{ width: `${Math.min(Math.max(status.repPercent, 0), 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Row 2: Facciones */}
        {status.factions && status.factions.length > 0 && (
          <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-3 space-y-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Shield size={12} className="text-gold" />
              <span>Relaciones con Facciones</span>
            </span>
            <div className="flex flex-wrap gap-2">
              {status.factions.map((fac, idx) => {
                const sLow = (fac.status || '').toLowerCase()
                const isHostile = sLow.includes('hostil') || sLow.includes('enemig') || sLow.includes('odio')
                const isAlly = sLow.includes('alia') || sLow.includes('amist') || sLow.includes('leal')
                const isTense = sLow.includes('tensi') || sLow.includes('cautel') || sLow.includes('neutral')

                const badgeColor = isHostile
                  ? 'bg-rose-500/10 text-rose-300 border-rose-500/25'
                  : isAlly
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                  : isTense
                  ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                  : 'bg-white/[0.04] text-zinc-300 border-white/10'

                const dotColor = isHostile
                  ? 'bg-rose-400'
                  : isAlly
                  ? 'bg-emerald-400'
                  : isTense
                  ? 'bg-amber-400'
                  : 'bg-zinc-400'

                return (
                  <div
                    key={idx}
                    className={clsx(
                      "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono border shadow-sm transition-all",
                      badgeColor
                    )}
                  >
                    <span className={clsx("w-1.5 h-1.5 rounded-full shrink-0", dotColor)} />
                    <span className="font-semibold text-white">{fac.name}</span>
                    {fac.status && (
                      <span className="opacity-80 text-[11px] font-normal">({fac.status})</span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Row 3: Vínculos & Afecto */}
        {status.affinityList && status.affinityList.length > 0 && (
          <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Heart size={12} className="text-rose-400" />
                <span>Vínculos y Afecto de Personajes</span>
              </span>
              <span className="text-[10px] font-mono text-zinc-400">
                {status.affinityList.length} registrados
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {status.affinityList.map((charAff, idx) => {
                const charAvatar = findAvatarFor(charAff.name, character, castList, archetypes)
                const percent = Math.min(Math.max(charAff.percent, 0), 100)

                return (
                  <div
                    key={idx}
                    className="bg-black/40 border border-white/[0.06] rounded-xl p-2.5 space-y-2 hover:border-gold/40 transition-colors shadow-sm"
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full overflow-hidden border border-gold/30 bg-black/60 shrink-0 flex items-center justify-center">
                        {charAvatar ? (
                          <img src={charAvatar} alt={charAff.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-[10px] font-bold text-gold font-mono leading-none">
                            {charAff.name.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-zinc-200 truncate leading-tight">
                          {charAff.name}
                        </p>
                        <p className="text-[10px] text-zinc-400 font-mono leading-none mt-0.5">
                          {charAff.level}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-rose-300 shrink-0">
                        {charAff.percent}%
                      </span>
                    </div>

                    <div className="w-full h-1.5 bg-black/60 rounded-full overflow-hidden border border-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 via-[#e07a8b] to-[#f43f5e] transition-all duration-500"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Row 4: Comandos / Atajos de Entorno */}
        {status.commands && status.commands.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1 mr-1">
              <span>Atajos:</span>
            </span>
            {status.commands.map((cmd, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-gold-light transition-colors shadow-sm"
              >
                <span>{cmd}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function InfoCard({ content, castList = [], character = null, worldInfo = null }) {
  const [copied, setCopied] = React.useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      // El navegador puede denegar el portapapeles (contexto no seguro o
      // permisos denegados). No se confirma una copia que no ocurrio.
      console.error('No se pudo copiar al portapapeles:', err)
    }
  }

  const parsedStatus = React.useMemo(() => parseGameStateHUD(content), [content])

  if (parsedStatus) {
    return (
      <GameStateHUD
        status={parsedStatus}
        onCopy={handleCopy}
        copied={copied}
        castList={castList}
        character={character}
        worldInfo={worldInfo}
      />
    )
  }

  const lines = content.split(/\r?\n/)
  const title = lines[0] || 'INFO'
  const bodyLines = lines.slice(1)

  return (
    <div className="my-5 rounded-2xl bg-[#0d0f18]/95 border border-white/[0.08] p-4 sm:p-5 font-mono text-xs text-slate-300 shadow-xl relative animate-fade-in backdrop-blur-2xl">
      <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5 mb-3">
        <span className="font-semibold text-slate-200 tracking-wider text-xs uppercase flex items-center gap-2">
          <span className="w-1.5 h-1.5 bg-accent rounded-full shadow-[0_0_6px_rgba(226,184,104,0.6)]" />
          <span>{title}</span>
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="text-slate-400 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/5 cursor-pointer border border-white/[0.06] active:scale-95"
          title="Copiar información"
        >
          {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
        </button>
      </div>
      <div className="space-y-1.5 leading-relaxed overflow-x-auto whitespace-pre-wrap">
        {bodyLines.map((line, idx) => {
          if (line.trim().startsWith('----')) {
            return <div key={idx} className="border-t border-white/5 my-1.5" />
          }
          return (
            <div key={idx} className="text-slate-300">
              <FormattedText content={line} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MissionCard({ mission, rawText }) {
  if (!mission) {
    return (
      <div className="my-5 rounded-2xl bg-[#151624] border border-amber-500/20 p-4 font-mono text-xs text-zinc-300">
        <FormattedText content={rawText} />
      </div>
    )
  }

  const {
    title,
    issuer,
    difficulty,
    description,
    exitoStr,
    falloStr,
    rewardGold,
    factionShifts,
    failureFactionShifts,
    failureNarrative,
    affinityTarget
  } = mission

  return (
    <div className="my-6 rounded-2xl bg-gradient-to-br from-[#18192c]/95 via-[#1c1e33]/95 to-[#131422]/95 border border-amber-500/35 p-4 sm:p-5 shadow-[0_6px_25px_rgba(245,158,11,0.08)] backdrop-blur-md animate-fade-in relative overflow-hidden select-none">
      {/* Top Banner */}
      <div className="flex items-center justify-between border-b border-amber-500/20 pb-3 mb-3.5 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="text-amber-400 text-lg select-none">⚜️</span>
          <div>
            <span className="font-heading font-bold text-amber-200 text-sm sm:text-[15px] tracking-wide">
              Misión — {title}
            </span>
            {issuer && (
              <span className="text-zinc-400 text-xs ml-2 font-sans font-normal">
                · Asignada por <span className="text-zinc-200 font-semibold">{issuer}</span>
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-full text-amber-300 font-mono text-xs font-bold">
          <span>Dificultad</span>
          <span className="text-amber-400 tracking-widest">{difficulty}</span>
        </div>
      </div>

      {/* Structured Card Grid matching user spec */}
      <div className="border border-white/10 rounded-xl overflow-hidden bg-black/40 text-xs sm:text-[13px] font-sans divide-y divide-white/10">
        {/* Row 1: Contenido */}
        <div className="grid grid-cols-12 p-3 sm:p-3.5 gap-2.5 items-start">
          <div className="col-span-3 sm:col-span-2 font-bold text-zinc-400 flex items-center gap-1.5">
            <span>📜 Contenido</span>
          </div>
          <div className="col-span-9 sm:col-span-10 text-zinc-200 leading-relaxed font-normal">
            <FormattedText content={description || 'Sin descripción detallada.'} />
          </div>
        </div>

        {/* Row 2: Éxito */}
        <div className="grid grid-cols-12 p-3 sm:p-3.5 gap-2.5 items-start bg-emerald-500/[0.04]">
          <div className="col-span-3 sm:col-span-2 font-bold text-emerald-400 flex items-center gap-1.5">
            <span>🏆 Éxito</span>
          </div>
          <div className="col-span-9 sm:col-span-10 flex items-center flex-wrap gap-2">
            {rewardGold > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-xs shadow-sm">
                💰 +{rewardGold} Oro / Monedas
              </span>
            )}
            {factionShifts && factionShifts.length > 0 ? (
              factionShifts.map((fac, fIdx) => (
                <span
                  key={fIdx}
                  className={clsx(
                    "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold text-xs border shadow-sm",
                    fac.delta >= 0
                      ? "bg-blue-500/15 border-blue-500/35 text-blue-300"
                      : "bg-rose-500/15 border-rose-500/35 text-rose-300"
                  )}
                >
                  {fac.name} {fac.delta >= 0 ? `+${fac.delta}` : fac.delta}{fac.unit ? (fac.unit.toLowerCase().startsWith('zona') || fac.unit.toLowerCase().startsWith('distrito') ? ` ${fac.unit}` : fac.unit) : ''}
                </span>
              ))
            ) : null}
            {affinityTarget && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300 font-bold text-xs shadow-sm">
                ⚔️ {affinityTarget} ▲
              </span>
            )}
            {!rewardGold && (!factionShifts || factionShifts.length === 0) && (
              <span className="text-zinc-300">{exitoStr || 'Progreso en la historia'}</span>
            )}
          </div>
        </div>

        {/* Row 3: Fallo */}
        {falloStr && (
          <div className="grid grid-cols-12 p-3 sm:p-3.5 gap-2.5 items-start bg-rose-500/[0.03]">
            <div className="col-span-3 sm:col-span-2 font-bold text-rose-400 flex items-center gap-1.5">
              <span>⚠️ Fallo</span>
            </div>
            <div className="col-span-9 sm:col-span-10 flex items-center flex-wrap gap-2 text-rose-300/90 font-medium">
              {failureFactionShifts && failureFactionShifts.length > 0 ? (
                failureFactionShifts.map((fac, fIdx) => (
                  <span
                    key={fIdx}
                    className={clsx(
                      "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold text-xs border shadow-sm",
                      fac.delta < 0
                        ? "bg-rose-500/15 border-rose-500/35 text-rose-300"
                        : "bg-blue-500/15 border-blue-500/35 text-blue-300"
                    )}
                  >
                    {fac.name} {fac.delta >= 0 ? `+${fac.delta}` : fac.delta}{fac.unit ? (fac.unit.toLowerCase().startsWith('zona') || fac.unit.toLowerCase().startsWith('distrito') ? ` ${fac.unit}` : fac.unit) : ''}
                  </span>
                ))
              ) : null}
              {failureNarrative ? (
                <span className="text-rose-200/90 font-normal">
                  <FormattedText content={failureNarrative} />
                </span>
              ) : (!failureFactionShifts || failureFactionShifts.length === 0) ? (
                <FormattedText content={falloStr} />
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function getPlaceholderAvatar(name, role = '') {
  const initial = (name || '?').charAt(0).toUpperCase()
  let hash = 0
  for (let i = 0; i < (name || '').length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  const hue = Math.abs(hash % 360)
  const hue2 = (hue + 45) % 360

  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='420' viewBox='0 0 600 420'%3E%3Cdefs%3E%3ClinearGradient id='bg' x1='0%25' y1='0%25' x2='100%25' y2='100%25'%3E%3Cstop offset='0%25' stop-color='hsl(${hue}, 40%25, 18%25)'/%3E%3Cstop offset='50%25' stop-color='hsl(${hue2}, 35%25, 12%25)'/%3E%3Cstop offset='100%25' stop-color='%230f101a'/%3E%3C/linearGradient%3E%3CradialGradient id='glow' cx='50%25' cy='40%25' r='50%25'%3E%3Cstop offset='0%25' stop-color='hsl(${hue}, 80%25, 60%25)' stop-opacity='0.25'/%3E%3Cstop offset='100%25' stop-color='transparent'/%3E%3C/radialGradient%3E%3C/defs%3E%3Crect width='600' height='420' fill='url(%23bg)'/%3E%3Ccircle cx='300' cy='180' r='120' fill='url(%23glow)'/%3E%3Ccircle cx='300' cy='180' r='68' fill='hsl(${hue}, 50%25, 25%25)' stroke='hsl(${hue}, 70%25, 65%25)' stroke-width='2.5' stroke-dasharray='4 3'/%3E%3Ctext x='300' y='208' font-family='sans-serif' font-size='64' font-weight='800' fill='hsl(${hue}, 90%25, 88%25)' text-anchor='middle'%3E${encodeURIComponent(initial)}%3C/text%3E%3Ctext x='300' y='295' font-family='sans-serif' font-size='22' font-weight='700' fill='%23f8fafc' text-anchor='middle'%3E${encodeURIComponent(name || 'Personaje')}%3C/text%3E${role ? `%3Ctext x='300' y='325' font-family='sans-serif' font-size='14' font-weight='500' fill='hsl(${hue}, 80%25, 75%25)' text-anchor='middle'%3E${encodeURIComponent(role)}%3C/text%3E` : ''}%3C/svg%3E`
}

function DialogBox({
  message,
  characterName,
  character = null,
  protagonistName = '',
  castList = [],
  archetypes = [],
  worldInfo = null,
  isStreaming = false,
  streamingText = '',
  isCurrentStreaming = false,
  onPolish = null,
  isPolishing = false,
  onRegenerate = null,
  onContinueGenerating = null,
  onEdit = null,
  onDelete = null
}) {
  const [showIllustrations, setShowIllustrations] = React.useState(() => {
    return readStorage('rpg_show_character_images') !== 'false'
  })
  const [imageFitMode, setImageFitMode] = React.useState(() => {
    return readStorage('rpg_image_fit_mode') || 'contain'
  })
  const [zoomedImage, setZoomedImage] = React.useState(null)
  // Retratos que fallaron al cargar. Sin esto, el manejador de error solo
  // ocultaba la imagen y dejaba el marco ornamentado vacio de 320px con su
  // placa de identificacion flotando encima.
  const [failedAvatars, setFailedAvatars] = React.useState(() => new Set())

  const { ref: lightboxRef, dialogProps: lightboxProps } = useDialogA11y(
    Boolean(zoomedImage),
    () => setZoomedImage(null),
    { label: 'Vista ampliada del retrato' }
  )
  const [showMoreMenu, setShowMoreMenu] = React.useState(false)
  const [openUpwards, setOpenUpwards] = React.useState(false)
  const moreMenuBtnRef = React.useRef(null)
  const moreMenuContainerRef = React.useRef(null)
  const [copiedMsg, setCopiedMsg] = React.useState(false)

  function handleToggleMoreMenu() {
    if (!showMoreMenu && moreMenuBtnRef.current) {
      const rect = moreMenuBtnRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      const spaceAbove = rect.top - 60 // 60px reserved for sticky top HUD
      // If space below is tight (< 150px) and there's more room above, open upwards.
      // Otherwise (especially in new/short conversations), open downwards so it won't be cut off by the header.
      setOpenUpwards(spaceBelow < 150 && spaceAbove > spaceBelow)
    }
    setShowMoreMenu(prev => !prev)
  }

  // Close dropdown on click outside or Escape key
  React.useEffect(() => {
    if (!showMoreMenu) return

    function handleClickOutside(event) {
      if (moreMenuContainerRef.current && !moreMenuContainerRef.current.contains(event.target)) {
        setShowMoreMenu(false)
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setShowMoreMenu(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [showMoreMenu])

  React.useEffect(() => {
    const handleSync = (e) => {
      if (e.detail !== undefined) {
        setShowIllustrations(e.detail)
      }
    }
    const handleFitSync = (e) => {
      if (e.detail !== undefined) {
        setImageFitMode(e.detail)
      }
    }
    window.addEventListener('rpg_illustrations_changed', handleSync)
    window.addEventListener('rpg_image_fit_mode_changed', handleFitSync)
    return () => {
      window.removeEventListener('rpg_illustrations_changed', handleSync)
      window.removeEventListener('rpg_image_fit_mode_changed', handleFitSync)
    }
  }, [])

  React.useEffect(() => {
    if (!zoomedImage) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setZoomedImage(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [zoomedImage])

  function toggleIllustrations() {
    setShowIllustrations(prev => {
      const next = !prev
      writeStorage('rpg_show_character_images', next)
      window.dispatchEvent(new CustomEvent('rpg_illustrations_changed', { detail: next }))
      return next
    })
  }

  function toggleImageFitMode() {
    setImageFitMode(prev => {
      const next = prev === 'contain' ? 'cover' : 'contain'
      writeStorage('rpg_image_fit_mode', next)
      window.dispatchEvent(new CustomEvent('rpg_image_fit_mode_changed', { detail: next }))
      return next
    })
  }

  const isUser = message?.role === 'user'
  const rawContent = isCurrentStreaming ? streamingText : (message?.content || '')
  const effectiveProtagName = protagonistName || character?.name || ''
  const segments = useMemo(() => {
    return isUser ? [] : parseContent(rawContent, castList, effectiveProtagName)
  }, [isUser, rawContent, castList, effectiveProtagName])

  const illustratedSpeakers = new Set()

  async function handleCopyMessage() {
    try {
      await navigator.clipboard.writeText(rawContent)
      setCopiedMsg(true)
      setTimeout(() => {
        setCopiedMsg(false)
        setShowMoreMenu(false)
      }, 1500)
    } catch (err) {
      console.error('No se pudo copiar al portapapeles:', err)
    }
  }

  if (isUser) {
    return (
      <div className="my-4 animate-fade-in group flex flex-col items-end">
        <div className="max-w-[85%] p-3.5 rounded-2xl rounded-tr-sm border border-accent/25 bg-accent/15 backdrop-blur-sm relative">
          <div className="flex items-center justify-between gap-2 mb-2 select-none">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-accent font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              <span>Tú</span>
            </span>
            {onPolish && (
              <button
                type="button"
                onClick={() => onPolish(message)}
                disabled={isStreaming || isPolishing}
                className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-accent bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.08] rounded-lg px-2.5 py-1 transition-all cursor-pointer disabled:cursor-not-allowed"
                title="Mejorar y enriquecer este diálogo"
              >
                {isPolishing ? (
                  <>
                    <span className="w-2.5 h-2.5 border border-white/40 border-t-white rounded-full animate-spin block" />
                    <span>Mejorando...</span>
                  </>
                ) : (
                  <>
                    <Wand2 size={11} className="text-accent" />
                    <span>Mejorar diálogo</span>
                  </>
                )}
              </button>
            )}
          </div>
          <p className="text-prose-player text-[15px] sm:text-[15.5px] leading-relaxed whitespace-pre-wrap font-sans">
            <FormattedText content={rawContent} />
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="my-5 space-y-4 animate-fade-in">
      {segments.length > 0 ? (
        segments.map((seg, i) => {
          if (seg.type === 'scene_header') {
            return <SceneHeader key={i} rawLine={seg.raw} />
          }

          if (seg.type === 'info') {
            return <InfoCard key={i} content={seg.content} castList={castList} character={character} worldInfo={worldInfo} />
          }

          if (seg.type === 'mission_card') {
            return <MissionCard key={i} mission={seg.mission} rawText={seg.raw} />
          }

          if (seg.type === 'dialog') {
            const speaker = seg.speaker || characterName || 'Personaje'
            const member = findCastMember(speaker, castList)
            const role = member?.role || findRoleFor(speaker, character, castList)
            const relationship = member?.relationship || findRelationshipFor(speaker, character, castList)
            const canonicalKey = member ? `cast_${member.id}` : speaker.toLowerCase().trim()

            const trackerCfg = worldInfo?.tracker_config || {}
            const fromArchetypes = (Array.isArray(archetypes) && archetypes.length > 0)
              ? archetypes
              : Array.isArray(trackerCfg.archetypes)
                ? trackerCfg.archetypes
                : trackerCfg.archetypes?.list || []

            const fromFactions = (trackerCfg.factions?.list && trackerCfg.factions?.avatars)
              ? trackerCfg.factions.list.map(facName => {
                  const av = trackerCfg.factions.avatars[facName] || {}
                  return {
                    id: `fac_${facName}`,
                    name: facName,
                    keywords: facName,
                    image_url: av.image_url || '',
                    image_male_url: av.image_male_url || '',
                    image_female_url: av.image_female_url || '',
                  }
                })
              : []

            const effectiveArchetypes = [...fromArchetypes, ...fromFactions]

            const avatarSrc = member?.avatar_path || findAvatarFor(speaker, character, castList, effectiveArchetypes, role)

            let showIllustration = false
            if (showIllustrations && avatarSrc && !failedAvatars.has(avatarSrc) && !illustratedSpeakers.has(canonicalKey)) {
              illustratedSpeakers.add(canonicalKey)
              showIllustration = true
            }

            return (
              <React.Fragment key={i}>
                {/* Embedded Character Illustration Card with Ornate Victorian/Fantasy Filigree Framing & Dossier */}
                {showIllustration && avatarSrc && (
                  <div className="my-6 w-full animate-fade-in">
                    <OrnateDivider />
                    <div className="w-full max-w-2xl mx-auto overflow-hidden rounded-2xl border border-white/15 shadow-[0_16px_50px_rgba(0,0,0,0.8)] bg-[#080912] group relative flex flex-col items-center justify-center min-h-[320px]">
                      {/* Ambient colored aura in background */}
                      <div
                        className="absolute inset-0 bg-cover bg-center scale-125 blur-3xl opacity-35 pointer-events-none transition-all duration-700"
                        style={{ backgroundImage: `url(${avatarSrc})` }}
                      />

                      {/* Ornate Victorian / Light Novel Filigree Double-Line Inset Frame */}
                      <div className="absolute inset-2.5 sm:inset-3 border border-white/25 rounded-xl pointer-events-none z-20" />
                      <div className="absolute inset-3.5 sm:inset-4 border border-white/10 rounded-lg pointer-events-none z-20" />

                      {/* Ornate Corner Flourishes (4 corners) */}
                      <div className="absolute top-3 left-3 z-20 pointer-events-none select-none text-white/50">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <path d="M2 14V4C2 2.89 2.89 2 4 2H14" strokeLinecap="round" />
                          <path d="M5 10V5H10" strokeLinecap="round" opacity="0.6" />
                          <circle cx="5" cy="5" r="1.5" fill="currentColor" />
                        </svg>
                      </div>
                      <div className="absolute top-3 right-3 z-20 pointer-events-none select-none text-white/50 rotate-90">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <path d="M2 14V4C2 2.89 2.89 2 4 2H14" strokeLinecap="round" />
                          <path d="M5 10V5H10" strokeLinecap="round" opacity="0.6" />
                          <circle cx="5" cy="5" r="1.5" fill="currentColor" />
                        </svg>
                      </div>
                      <div className="absolute bottom-3 left-3 z-20 pointer-events-none select-none text-white/50 -rotate-90">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <path d="M2 14V4C2 2.89 2.89 2 4 2H14" strokeLinecap="round" />
                          <path d="M5 10V5H10" strokeLinecap="round" opacity="0.6" />
                          <circle cx="5" cy="5" r="1.5" fill="currentColor" />
                        </svg>
                      </div>
                      <div className="absolute bottom-3 right-3 z-20 pointer-events-none select-none text-white/50 rotate-180">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <path d="M2 14V4C2 2.89 2.89 2 4 2H14" strokeLinecap="round" />
                          <path d="M5 10V5H10" strokeLinecap="round" opacity="0.6" />
                          <circle cx="5" cy="5" r="1.5" fill="currentColor" />
                        </svg>
                      </div>

                      {/* Floating Micro Controls: Fit Mode & Lightbox Zoom */}
                      <div className="absolute top-4 right-4 z-30 flex items-center gap-1.5 opacity-90 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleImageFitMode()
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:text-white bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/20 rounded-full shadow-lg transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                          title={imageFitMode === 'contain' ? "Cambiar a modo Rellenar" : "Cambiar a modo Completo"}
                        >
                          {imageFitMode === 'contain' ? (
                            <>
                              <Crop size={12} className="text-purple-300" />
                              <span className="hidden sm:inline">Rellenar</span>
                            </>
                          ) : (
                            <>
                              <Minimize2 size={12} className="text-cyan-300" />
                              <span className="hidden sm:inline">Completa</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setZoomedImage({ src: avatarSrc, speaker, role, relationship })
                          }}
                          className="p-1.5 text-zinc-200 hover:text-white bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/20 rounded-full shadow-lg transition-all cursor-pointer active:scale-95"
                          title="Ver en pantalla completa"
                        >
                          <Maximize2 size={12} />
                        </button>
                      </div>

                      {/* Foreground Anime Illustration */}
                      <img
                        src={avatarSrc}
                        alt={speaker}
                        referrerPolicy="no-referrer"
                        onClick={() => setZoomedImage({ src: avatarSrc, speaker, role, relationship })}
                        className={clsx(
                          "relative z-10 transition-all duration-500 cursor-zoom-in",
                          imageFitMode === 'cover'
                            ? "w-full max-h-[460px] sm:max-h-[520px] object-cover object-top group-hover:scale-[1.01]"
                            : "w-auto max-w-full h-auto max-h-[580px] sm:max-h-[660px] object-contain drop-shadow-[0_12px_30px_rgba(0,0,0,0.7)] group-hover:scale-[1.01]"
                        )}
                        onError={() => {
                          // Se registra el fallo para no volver a dibujar el
                          // bloque entero, en lugar de ocultar solo la imagen.
                          setFailedAvatars(prev => new Set(prev).add(avatarSrc))
                        }}
                      />

                      {/* Embedded Character Identification Dossier Plaque (Lower Right, ooc.ai style) */}
                      <div className="absolute bottom-5 right-5 z-20 bg-black/80 backdrop-blur-md border border-white/20 rounded-xl p-3 sm:p-3.5 max-w-xs sm:max-w-sm text-left shadow-[0_8px_32px_rgba(0,0,0,0.8)] pointer-events-none animate-fade-in select-none">
                        <div className="flex items-center justify-between text-[10px] font-mono tracking-wider uppercase text-zinc-300 border-b border-white/10 pb-1 mb-1">
                          <span className="font-semibold text-gold-light">{role || 'Personaje'}</span>
                          {relationship && (
                            <span className="text-amber-300 font-bold ml-2 shrink-0">{relationship}</span>
                          )}
                        </div>
                        <div className="font-heading font-black text-white text-base sm:text-lg tracking-wide leading-tight">
                          Name: <span className="text-amber-200">{speaker}</span>
                        </div>
                        {(member?.personality || character?.personality) && (
                          <div className="text-[10.5px] text-zinc-300 mt-1 line-clamp-2 leading-snug font-sans">
                            Personality: {member?.personality || character?.personality}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Character Dialogue Block (burbuja con avatar, estilo zeta) */}
                <div className="my-3 flex items-start gap-2 max-w-[94%] group/dialog">
                  <img
                    src={findAvatarFor(speaker, character, castList, archetypes || [], role) || '/avatar-fallback.png'}
                    alt={speaker}
                    loading="lazy"
                    decoding="async"
                    className="w-8 h-8 rounded-full object-cover border border-white/10 shrink-0 mt-1"
                    onError={(e) => { e.currentTarget.src = '/avatar-fallback.png' }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold tracking-wide text-white/55 mb-1 select-none">
                      {speaker}
                    </div>
                    <div className="rounded-2xl rounded-tl-sm bg-white/[0.055] border border-white/[0.07] px-3.5 py-2.5 transition-colors hover:border-white/15">
                      <div className="text-[15px] sm:text-[16px] leading-[1.7] text-prose font-sans">
                    {seg.parts && seg.parts.length > 0 ? (
                      seg.parts.length === 2 && seg.parts[0].type === 'narration' && seg.parts[1].type === 'speech' ? (
                        // Acción y voz en dos bloques: se lee como una novela ligera.
                        <div className="space-y-2.5">
                          <p className="text-prose-dim">
                            <FormattedText content={seg.parts[0].text} protagonistName={effectiveProtagName} />
                          </p>
                          <p className="font-medium text-prose-speech">
                            <FormattedText content={seg.parts[1].text} protagonistName={effectiveProtagName} />
                          </p>
                        </div>
                      ) : (
                        seg.parts.map((part, pIdx) => {
                          if (part.type === 'speech') {
                            return (
                              <span key={pIdx} className="font-medium text-prose-speech mr-1.5">
                                <FormattedText content={part.text} protagonistName={effectiveProtagName} />
                              </span>
                            )
                          }
                          return (
                            <span key={pIdx} className="text-prose-dim mr-1.5 font-normal">
                              <FormattedText content={part.text} protagonistName={effectiveProtagName} />
                            </span>
                          )
                        })
                      )
                    ) : (
                      <>
                        {seg.quote && (
                          <span className="font-medium text-prose-speech mr-1.5">
                            <FormattedText content={seg.quote} protagonistName={effectiveProtagName} />
                          </span>
                        )}
                        {seg.narration && (
                          <span className="text-prose-dim font-normal">
                            <FormattedText content={seg.narration} protagonistName={effectiveProtagName} />
                          </span>
                        )}
                      </>
                    )}
                  </div>
                    </div>
                  </div>
                </div>
              </React.Fragment>
            )
          }

          // Normal prose novel paragraph
          return (
            <p
              key={i}
              className="text-prose text-[15.5px] sm:text-[16.5px] leading-[1.88] whitespace-pre-wrap my-4 font-normal"
            >
              <FormattedText content={seg.content} protagonistName={effectiveProtagName} />
            </p>
          )
        })
      ) : (
        <p className="text-prose text-[15.5px] sm:text-[16.5px] leading-[1.88] whitespace-pre-wrap font-normal">
          <FormattedText content={rawContent} protagonistName={effectiveProtagName} />
        </p>
      )}

      {isCurrentStreaming && <span className="typing-cursor inline-block ml-1" />}

      {/* Turn Action Bar (Apple Frosted Glass Micro-Dock below completed assistant message) */}
      {!isCurrentStreaming && !isUser && (
        <div className={clsx(
          "flex items-center justify-between pt-3 mt-4 text-zinc-400 select-none relative border-t border-white/[0.05]",
          showMoreMenu && "z-30"
        )}>
          {/* Integrated Action Cluster */}
          <div className="flex items-center bg-obsidian-panel/90 backdrop-blur-2xl rounded-xl p-1 border border-white/[0.08] shadow-[0_4px_20px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)]">
            <button
              type="button"
              onClick={toggleIllustrations}
              className={clsx(
                "px-2.5 py-1.5 rounded-lg transition-all text-xs cursor-pointer flex items-center gap-1.5 font-medium font-mono uppercase tracking-wider active:scale-95",
                showIllustrations
                  ? "text-gold-light bg-gold-bronze/30 border border-gold-dim/60 shadow-sm"
                  : "text-zinc-400 hover:text-gold-light hover:bg-white/[0.05]"
              )}
              title={showIllustrations ? "Desactivar retratos ilustrados" : "Activar retratos ilustrados"}
            >
              <Image size={13} className={clsx(showIllustrations ? "text-gold" : "text-zinc-400")} />
              <span className="text-[10px] hidden sm:inline">
                {showIllustrations ? "Imágenes" : "Solo texto"}
              </span>
            </button>

            {onRegenerate && (
              <>
                <div className="w-[1px] h-3.5 bg-white/10 mx-1" />
                <button
                  type="button"
                  onClick={onRegenerate}
                  disabled={isStreaming}
                  className="tap-target p-1.5 rounded-lg hover:text-gold-light hover:bg-white/[0.06] transition-all text-xs disabled:opacity-30 cursor-pointer active:scale-90"
                  title="Regenerar respuesta"
                >
                  <RotateCcw size={13} />
                </button>
              </>
            )}

            <div className="w-[1px] h-3.5 bg-white/10 mx-1" />

            <div ref={moreMenuContainerRef} className={clsx("relative", showMoreMenu && "z-50")}>
              <button
                ref={moreMenuBtnRef}
                type="button"
                onClick={handleToggleMoreMenu}
                className={clsx(
                  "p-1.5 rounded-lg transition-all text-xs cursor-pointer active:scale-90",
                  showMoreMenu ? "text-gold-light bg-gold-bronze/30" : "text-zinc-400 hover:text-gold-light hover:bg-white/[0.06]"
                )}
                title="Más opciones"
              >
                <MoreHorizontal size={13} />
              </button>

              {/* Popup menu */}
              {showMoreMenu && (
                <div
                  className={clsx(
                    "absolute left-0 z-50 bg-obsidian-panel/95 border border-white/10 rounded-xl shadow-2xl p-1 min-w-[145px] backdrop-blur-2xl animate-scale-in text-xs text-zinc-300 font-mono",
                    openUpwards ? "bottom-full mb-2" : "top-full mt-2"
                  )}
                >
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
                  >
                    {copiedMsg ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    <span>{copiedMsg ? "¡Copiado!" : "Copiar texto"}</span>
                  </button>
                  {onEdit && (
                    <button
                      type="button"
                      onClick={() => { setShowMoreMenu(false); onEdit(message); }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
                    >
                      <Pencil size={13} />
                      <span>Editar</span>
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => { setShowMoreMenu(false); onDelete(message?.id); }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-rose-500/15 hover:text-rose-300 text-rose-400 transition-colors cursor-pointer text-left"
                    >
                      <Trash2 size={13} />
                      <span>Eliminar</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Continue CTA */}
          {onContinueGenerating && (
            <button
              type="button"
              onClick={onContinueGenerating}
              disabled={isStreaming}
              className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-ink bg-gradient-to-r from-gold-bright to-gold-deep hover:brightness-110 shadow-[0_2px_14px_rgba(180,125,60,0.3)] border border-gold-light/40 rounded-xl px-4 py-2 transition-all duration-200 cursor-pointer disabled:opacity-40 active:scale-95"
            >
              <span className="w-1.5 h-1.5 rotate-45 bg-ink" />
              <span>Continuar generación</span>
            </button>
          )}
        </div>
      )}
      {/* Fullscreen Lightbox Modal for Character Artwork */}
      {zoomedImage && (
        <div
          ref={lightboxRef}
          {...lightboxProps}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-xl animate-fade-in"
          onClick={() => setZoomedImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[92vh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="tap-target absolute -top-3 -right-3 sm:-top-4 sm:-right-4 z-10 w-9 h-9 rounded-full bg-zinc-800/90 hover:bg-zinc-700 text-white border border-white/20 flex items-center justify-center transition-all shadow-xl cursor-pointer"
              title="Cerrar (Esc)"
            >
              <X size={18} />
            </button>
            <img
              src={zoomedImage.src}
              alt={zoomedImage.speaker}
              className="max-h-[82vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-white/15"
            />
            <div className="mt-3 flex items-center gap-2 flex-wrap justify-center">
              <span className="bg-black/80 backdrop-blur-md border border-white/20 text-white font-bold text-sm px-3.5 py-1 rounded-full shadow-lg">
                {zoomedImage.speaker}
              </span>
              {zoomedImage.role && (
                <span className="bg-accent/90 backdrop-blur-md text-ink text-xs font-semibold px-3 py-1 rounded-full">
                  {zoomedImage.role}
                </span>
              )}
              {zoomedImage.relationship && (
                <span className="bg-rose-500/20 border border-rose-500/30 backdrop-blur-md text-rose-200 text-xs font-medium px-2.5 py-0.5 rounded-lg flex items-center gap-1">
                  <span>♥</span> <span>{zoomedImage.relationship}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default React.memo(DialogBox)
