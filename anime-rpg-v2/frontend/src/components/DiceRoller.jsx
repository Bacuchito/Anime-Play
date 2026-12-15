import React, { useState, useEffect, useRef } from 'react'
import { 
  Dices, X, RotateCcw, Plus, Minus, Sparkles, Copy, Check, 
  ChevronRight, History, Flame, Send, Volume2, VolumeX 
} from 'lucide-react'
import clsx from 'clsx'
import { DICE_TYPES, DICE_CONFIG, PolyhedralDieIcon } from './PolyhedralDice.jsx'
import { readStorage, writeStorage } from '../lib/storage.js'


import { useDialogA11y } from '../hooks/useDialogA11y.js'
export default function DiceRoller({ isOpen, onClose, onInsertToChat }) {
  const { ref, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Lanzador de dados' })
  // Pool of dice to roll: { 20: 1, 6: 2 } means 1d20 + 2d6
  const [dicePool, setDicePool] = useState({ 20: 1 })
  const [modifier, setModifier] = useState(0)
  const [isRolling, setIsRolling] = useState(false)
  const [displayRolls, setDisplayRolls] = useState([]) // currently animated or final
  const [lastResult, setLastResult] = useState(null)
  const [history, setHistory] = useState([])
  const [activeTab, setActiveTab] = useState('roller') // 'roller' | 'history'
  const [copied, setCopied] = useState(false)
  const rollIntervalRef = useRef(null)

  // Sound toggle (persisted)
  const [soundEnabled, setSoundEnabled] = useState(() => {
    return readStorage('rpg_dice_sound') !== 'false'
  })

  function toggleSound() {
    setSoundEnabled(prev => {
      const next = !prev
      writeStorage('rpg_dice_sound', next)
      return next
    })
  }

  function playDiceSound(type = 'roll') {
    if (!soundEnabled) return
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      if (ctx.state === 'suspended') {
        ctx.resume()
      }
      if (type === 'roll') {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(300 + Math.random() * 180, ctx.currentTime)
        osc.frequency.exponentialRampToValueAtTime(70, ctx.currentTime + 0.04)
        gain.gain.setValueAtTime(0.12, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.04)
      } else if (type === 'crit-success') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.055)
          gain.gain.setValueAtTime(0.12, ctx.currentTime + i * 0.055)
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.055 + 0.28)
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start(ctx.currentTime + i * 0.055)
          osc.stop(ctx.currentTime + i * 0.055 + 0.28)
        })
      } else if (type === 'crit-fail') {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(140, ctx.currentTime)
        osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.28)
        gain.gain.setValueAtTime(0.14, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.28)
      } else {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(280, ctx.currentTime)
        osc.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.08)
        gain.gain.setValueAtTime(0.18, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.08)
      }
    } catch (e) {}
  }

  // Calculate total number of dice in current pool
  const totalDiceCount = Object.values(dicePool).reduce((a, b) => a + b, 0)

  // Add die to pool
  function addDie(sides) {
    if (isRolling) return
    playDiceSound('roll')
    setDicePool(prev => ({
      ...prev,
      [sides]: (prev[sides] || 0) + 1
    }))
  }

  // Remove die from pool
  function removeDie(sides) {
    if (isRolling) return
    setDicePool(prev => {
      const next = { ...prev }
      if (next[sides] > 1) {
        next[sides] -= 1
      } else {
        delete next[sides]
      }
      return next
    })
  }

  // Reset pool
  function clearPool() {
    if (isRolling) return
    setDicePool({})
    setModifier(0)
  }

  // Quick set pool (e.g. just 1d20)
  function setSingleDie(sides) {
    if (isRolling) return
    playDiceSound('roll')
    setDicePool({ [sides]: 1 })
    setModifier(0)
  }

  // Execute roll
  function rollDice() {
    if (totalDiceCount === 0 || isRolling) return

    setIsRolling(true)
    setLastResult(null)
    playDiceSound('roll')

    // Build the list of dice to roll
    const diceList = []
    Object.entries(dicePool).forEach(([sidesStr, count]) => {
      const sides = parseInt(sidesStr)
      for (let i = 0; i < count; i++) {
        diceList.push({ sides, id: `${sides}-${i}-${Date.now()}` })
      }
    })

    // Animation: rapidly randomize numbers for 650ms
    const startTime = Date.now()
    const duration = 650

    if (rollIntervalRef.current) clearInterval(rollIntervalRef.current)

    rollIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime
      if (elapsed >= duration) {
        clearInterval(rollIntervalRef.current)

        // Final true roll
        const finalResults = diceList.map(d => {
          const val = Math.floor(Math.random() * d.sides) + 1
          return {
            sides: d.sides,
            value: val,
            isCritSuccess: d.sides === 20 && val === 20,
            isCritFail: d.sides === 20 && val === 1,
            isMax: val === d.sides
          }
        })

        const hasCritSuccess = finalResults.some(d => d.isCritSuccess)
        const hasCritFail = finalResults.some(d => d.isCritFail)
        if (hasCritSuccess) {
          playDiceSound('crit-success')
        } else if (hasCritFail) {
          playDiceSound('crit-fail')
        } else {
          playDiceSound('final')
        }

        const diceSum = finalResults.reduce((sum, d) => sum + d.value, 0)
        const total = diceSum + modifier

        // Generate formula string (e.g. "1d20 + 2d6 + 3")
        const formulaParts = []
        Object.entries(dicePool).forEach(([sides, count]) => {
          if (count > 0) formulaParts.push(`${count}d${sides}`)
        })
        let formula = formulaParts.join(' + ')
        if (modifier > 0) formula += ` + ${modifier}`
        if (modifier < 0) formula += ` - ${Math.abs(modifier)}`

        const rollData = {
          id: Date.now(),
          formula,
          dice: finalResults,
          modifier,
          diceSum,
          total,
          hasCritSuccess,
          hasCritFail,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        }

        setDisplayRolls(finalResults)
        setLastResult(rollData)
        setHistory(prev => [rollData, ...prev].slice(0, 30))
        setIsRolling(false)
      } else {
        // Tumbling numbers & sound
        if (Math.random() > 0.45) {
          playDiceSound('roll')
        }
        setDisplayRolls(diceList.map(d => ({
          sides: d.sides,
          value: Math.floor(Math.random() * d.sides) + 1,
          isCritSuccess: false,
          isCritFail: false,
          isMax: false
        })))
      }
    }, 55)
  }


  // Format roll for chat insertion
  function formatRollChatText(roll) {
    if (!roll) return ''
    const isCritFail = roll.hasCritFail ?? roll.dice?.some(d => d.sides === 20 && d.value === 1)
    const isCritSuccess = roll.hasCritSuccess ?? roll.dice?.some(d => d.sides === 20 && d.value === 20)

    if (isCritFail) {
      return `*Tirada de dados [${roll.formula}]: ¡PIFIA CRÍTICA! (d20 = 1, Fallo Automático, Total: ${roll.total})*`
    }
    if (isCritSuccess) {
      return `*Tirada de dados [${roll.formula}]: ¡ÉXITO CRÍTICO! (d20 = 20, Éxito Automático, Total: ${roll.total})*`
    }
    return `*Tirada de dados [${roll.formula}]: Resultado = ${roll.total}*`
  }

  // Insert roll into chat input
  function handleInsert(roll) {
    if (!roll) return
    const text = formatRollChatText(roll)
    if (onInsertToChat) {
      onInsertToChat(text)
    }
  }

  // Copy result to clipboard
  function handleCopy(roll) {
    if (!roll) return
    const isCritFail = roll.hasCritFail ?? roll.dice?.some(d => d.sides === 20 && d.value === 1)
    const isCritSuccess = roll.hasCritSuccess ?? roll.dice?.some(d => d.sides === 20 && d.value === 20)

    let text = `Tirada [${roll.formula}] = ${roll.total}`
    if (isCritFail) {
      text = `Tirada [${roll.formula}] = ¡PIFIA CRÍTICA! (d20 = 1, Fallo Automático, Total: ${roll.total})`
    } else if (isCritSuccess) {
      text = `Tirada [${roll.formula}] = ¡ÉXITO CRÍTICO! (d20 = 20, Éxito Automático, Total: ${roll.total})`
    }
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (!isOpen) return null

  return (
    <div ref={ref} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />

      {/* Modal Card */}
      <div 
        className="relative bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl w-full max-w-lg shadow-[0_24px_80px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[90vh] animate-scale-in backdrop-blur-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Ambient top gold glow */}
        <div className="absolute top-0 left-0 right-0 h-20 bg-gradient-to-b from-gold/10 to-transparent pointer-events-none" />

        {/* Header */}
        <div className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-white/[0.01]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gold/15 border border-gold/30 flex items-center justify-center text-gold shadow-sm">
              <PolyhedralDieIcon sides={20} size={20} className="hover:rotate-45 transition-transform duration-300" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold text-gold-light tracking-wider uppercase flex items-center gap-1.5">
                <span>Dados de Rol</span>
                <span className="text-[10px] uppercase font-bold text-gold px-2 py-0.5 rounded-full bg-gold/15 border border-gold/30">
                  RPG
                </span>
              </h2>
              <p className="text-[10px] text-zinc-400 font-mono">Dados poliédricos con físicas y resultados críticos</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-black/40 p-1 rounded-xl border border-white/[0.08] text-xs font-mono">
              <button
                type="button"
                onClick={() => setActiveTab('roller')}
                className={clsx(
                  'px-3 py-1 rounded-lg transition-all font-semibold text-xs cursor-pointer active:scale-95',
                  activeTab === 'roller' ? 'bg-gold/20 text-gold-light border border-gold/40 shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
                )}
              >
                Tiradas
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={clsx(
                  'px-3 py-1 rounded-lg transition-all font-semibold text-xs flex items-center gap-1.5 cursor-pointer active:scale-95',
                  activeTab === 'history' ? 'bg-gold/20 text-gold-light border border-gold/40 shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
                )}
              >
                <History size={12} />
                <span>Historial</span>
                {history.length > 0 && (
                  <span className="text-[9px] bg-gold/30 text-gold-light px-1.5 py-0.5 rounded-full font-mono">{history.length}</span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={toggleSound}
              className={clsx(
                "p-2 rounded-xl border transition-all cursor-pointer active:scale-90",
                soundEnabled 
                  ? "text-gold hover:text-gold-light border-gold/40 bg-gold/15 shadow-sm" 
                  : "text-zinc-400 hover:text-zinc-300 border-white/[0.08] hover:bg-white/5"
              )}
              title={soundEnabled ? "Silenciar sonido de dados" : "Activar sonido de dados"}
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>

            <button
              onClick={onClose}
              className="p-2 text-zinc-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer active:scale-90"
              title="Cerrar dados"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
          {activeTab === 'roller' ? (
            <>
              {/* Polyhedral 3D Dice Selection Grid */}
              <div>
                <div className="text-[10px] font-mono font-bold uppercase text-zinc-400 tracking-wider mb-2.5 flex items-center justify-between">
                  <span>[ SELECCIONAR DADOS DE ROL ]</span>
                  <span className="text-[10px] text-zinc-400 font-normal">Toca para añadir</span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {DICE_TYPES.map(die => {
                    const count = dicePool[die.sides] || 0
                    return (
                      <button
                        key={die.sides}
                        type="button"
                        onClick={() => addDie(die.sides)}
                        disabled={isRolling}
                        className={clsx(
                          'relative flex flex-col items-center justify-between p-2 rounded-xl border transition-all duration-200 cursor-pointer active:scale-95 group overflow-hidden',
                          count > 0 
                            ? 'bg-gold/20 border-gold/60 shadow-md ring-1 ring-gold/30 text-white'
                            : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/[0.08] hover:border-gold/40 text-zinc-300 hover:text-white'
                        )}
                        title={`Añadir 1 ${die.name} (${die.title} - ${die.colorName})`}
                      >
                        {/* Count Badge */}
                        {count > 0 && (
                          <span 
                            className="absolute -top-0.5 -right-0.5 font-mono font-bold text-[9px] w-4 h-4 rounded-full flex items-center justify-center shadow-sm border border-black/40 z-10 bg-gold text-ink"
                          >
                            {count}
                          </span>
                        )}

                        {/* 3D Polyhedral Die SVG Icon */}
                        <div className="relative py-1 flex items-center justify-center group-hover:scale-105 transition-transform duration-200">
                          <PolyhedralDieIcon sides={die.sides} size={34} />
                        </div>

                        {/* Labels */}
                        <div className="relative text-center mt-1 w-full">
                          <div className="text-[11px] font-mono font-bold leading-tight tracking-tight text-gold-light">
                            {die.name}
                          </div>
                          <div className="text-[8px] sm:text-[9px] text-zinc-400 font-mono leading-none mt-0.5 tracking-tight px-0.5">
                            {die.title}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Pool & Modifier Bar */}
              <div className="bg-black/40 border border-white/[0.08] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-inner">
                {/* Active Pool Chips */}
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                  <span className="text-[10px] text-zinc-400 font-mono uppercase tracking-wide mr-1">[ GRUPO ]:</span>
                  {totalDiceCount === 0 ? (
                    <span className="text-xs text-zinc-400 italic font-mono">Ningún dado seleccionado</span>
                  ) : (
                    Object.entries(dicePool).map(([sides, count]) => {
                      if (!count) return null
                      return (
                        <div 
                          key={sides}
                          className="flex items-center gap-1.5 bg-gold/15 border border-gold/35 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold text-gold-light shadow-sm"
                        >
                          <PolyhedralDieIcon sides={parseInt(sides)} size={14} />
                          <span className="font-mono">{count}d{sides}</span>
                          <button
                            type="button"
                            onClick={() => removeDie(parseInt(sides))}
                            disabled={isRolling}
                            className="text-zinc-400 hover:text-red-400 p-0.5 ml-0.5 transition-colors cursor-pointer"
                            title="Quitar 1"
                          >
                            <Minus size={11} />
                          </button>
                        </div>
                      )
                    })
                  )}
                  {totalDiceCount > 0 && (
                    <button
                      type="button"
                      onClick={clearPool}
                      disabled={isRolling}
                      className="text-[10px] text-zinc-400 hover:text-zinc-300 ml-1 underline transition-colors cursor-pointer font-mono"
                    >
                      Limpiar
                    </button>
                  )}
                </div>

                {/* Modifier Controls */}
                <div className="flex items-center gap-2 border-l border-white/[0.08] pl-3">
                  <span className="text-[10px] text-zinc-400 font-mono uppercase">MOD:</span>
                  <div className="flex items-center bg-black/60 rounded-lg border border-white/[0.08] overflow-hidden shadow-inner">
                    <button
                      type="button"
                      onClick={() => !isRolling && setModifier(m => m - 1)}
                      className="w-8 h-8 flex items-center justify-center text-zinc-400 hover:text-gold-light hover:bg-white/[0.06] transition-all cursor-pointer active:scale-90"
                      title="Restar 1"
                      aria-label="Restar 1"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="w-8 text-center text-xs font-bold text-gold-light font-mono">
                      {modifier >= 0 ? `+${modifier}` : modifier}
                    </span>
                    <button
                      type="button"
                      onClick={() => !isRolling && setModifier(m => m + 1)}
                      className="w-8 h-8 flex items-center justify-center text-zinc-400 hover:text-gold-light hover:bg-white/[0.06] transition-all cursor-pointer active:scale-90"
                      title="Sumar 1"
                      aria-label="Sumar 1"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Presets row with Mini Polyhedral Dice Icons */}
              <div className="flex items-center gap-2 text-xs text-zinc-400 flex-wrap">
                <span className="text-[10px] font-mono text-zinc-400 uppercase">[ RÁPIDO ]:</span>
                <button
                  type="button"
                  onClick={() => setSingleDie(20)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] text-zinc-300 hover:text-gold-light transition-colors border border-white/[0.08] hover:border-gold/40 cursor-pointer font-mono text-xs shadow-sm active:scale-95"
                >
                  <PolyhedralDieIcon sides={20} size={14} />
                  <span>1d20 Prueba</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setDicePool({ 6: 2 }); setModifier(0) }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] text-zinc-300 hover:text-gold-light transition-colors border border-white/[0.08] hover:border-gold/40 cursor-pointer font-mono text-xs shadow-sm active:scale-95"
                >
                  <PolyhedralDieIcon sides={6} size={14} />
                  <span>2d6 Daño</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setDicePool({ 6: 4 }); setModifier(0) }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] text-zinc-300 hover:text-gold-light transition-colors border border-white/[0.08] hover:border-gold/40 cursor-pointer font-mono text-xs shadow-sm active:scale-95"
                >
                  <PolyhedralDieIcon sides={6} size={14} />
                  <span>4d6 Atributo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSingleDie(100)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] text-zinc-300 hover:text-gold-light transition-colors border border-white/[0.08] hover:border-gold/40 cursor-pointer font-mono text-xs shadow-sm active:scale-95"
                >
                  <PolyhedralDieIcon sides={100} size={14} />
                  <span>1d100 Azar</span>
                </button>
              </div>

              {/* Main Roll Action Button */}
              <button
                type="button"
                onClick={rollDice}
                disabled={totalDiceCount === 0 || isRolling}
                className={clsx(
                  'relative w-full py-3.5 px-5 rounded-xl font-mono font-bold text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2.5 transition-all duration-200 cursor-pointer select-none overflow-hidden active:scale-95',
                  totalDiceCount === 0
                    ? 'bg-zinc-800/80 text-zinc-400 cursor-not-allowed opacity-50 border border-white/5'
                    : isRolling
                    ? 'bg-gradient-to-r from-gold-bright to-gold-deep text-ink opacity-90'
                    : 'bg-gradient-to-r from-gold-bright to-gold-deep text-ink hover:brightness-110 border border-gold-light/50 shadow-[0_4px_20px_rgba(207,168,110,0.3)]'
                )}
              >
                <Dices size={16} className={clsx(isRolling && 'animate-spin')} />
                <span>
                  {isRolling ? 'Lanzando los dados sagrados...' : totalDiceCount === 0 ? 'Selecciona al menos un dado' : '¡Lanzar Dados RPG!'}
                </span>
              </button>

              {/* Roll Visualizer & Results Showcase */}
              {(isRolling || lastResult) && (
                <div className="relative bg-black/40 border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-3.5 animate-fade-in shadow-xl backdrop-blur-xl">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span className="font-mono text-zinc-300">
                      [ TIRADA ]: <span className="text-gold-light font-bold">{lastResult?.formula || 'Lanzando...'}</span>
                    </span>
                    {lastResult && (
                      <span className="text-[10px] text-zinc-400 font-mono">{lastResult.timestamp}</span>
                    )}
                  </div>

                  {/* Individual 3D Polyhedral Dice Display */}
                  <div className="flex flex-wrap items-center justify-center gap-3 py-2">
                    {displayRolls.map((die, idx) => (
                      <div
                        key={idx}
                        className={clsx(
                          'relative flex flex-col items-center justify-center transition-all duration-200 select-none p-3 rounded-xl border',
                          isRolling
                            ? 'animate-bounce bg-white/[0.04] border-white/15'
                            : die.isCritSuccess
                            ? 'bg-emerald-950/70 border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.35)] scale-105'
                            : die.isCritFail
                            ? 'bg-red-950/70 border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.35)] scale-105'
                            : die.isMax
                            ? 'bg-amber-950/50 border-amber-400/80 shadow-[0_0_15px_rgba(251,191,36,0.25)]'
                            : 'bg-black/60 border-white/[0.08] hover:border-gold/50'
                        )}
                      >
                        <PolyhedralDieIcon 
                          sides={die.sides} 
                          value={die.value} 
                          size={48} 
                          isCritSuccess={die.isCritSuccess}
                          isCritFail={die.isCritFail}
                          isMax={die.isMax}
                        />
                        <div className="mt-1.5 flex items-center gap-1">
                          <span className="text-[10px] font-mono font-semibold text-zinc-400">
                            d{die.sides}
                          </span>
                          {die.isCritSuccess && (
                            <span className="text-[9px] font-mono font-bold uppercase tracking-wider bg-emerald-500 text-black px-1.5 py-0.5 rounded-md shadow-sm">
                              CRIT
                            </span>
                          )}
                          {die.isCritFail && (
                            <span className="text-[9px] font-mono font-bold uppercase tracking-wider bg-red-600 text-white px-1.5 py-0.5 rounded-md shadow-sm">
                              PIFIA
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Total Banner */}
                  {lastResult && !isRolling && (
                    <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between">
                      <div>
                        <div className="text-[11px] text-zinc-400 font-mono">
                          Dados: <span className="text-gold-light">{lastResult.diceSum}</span>
                          {lastResult.modifier !== 0 && (
                            <span> {lastResult.modifier > 0 ? `+ ${lastResult.modifier}` : `- ${Math.abs(lastResult.modifier)}`}</span>
                          )}
                          {lastResult.hasCritFail && (
                            <span className="text-red-400 font-bold ml-1.5 font-mono">(1 natural)</span>
                          )}
                          {lastResult.hasCritSuccess && (
                            <span className="text-emerald-400 font-bold ml-1.5 font-mono">(20 natural)</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap mt-0.5">
                          <span className="text-xs uppercase font-mono font-bold text-zinc-400 tracking-wider">Total:</span>
                          <span className={clsx(
                            "text-2xl font-black font-mono tracking-tight",
                            lastResult.hasCritFail ? "text-red-400" : lastResult.hasCritSuccess ? "text-emerald-400" : "text-gold-light"
                          )}>
                            {lastResult.total}
                          </span>
                          {lastResult.hasCritFail && (
                            <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-red-600/25 text-red-300 border border-red-500/40">
                              ¡PIFIA CRÍTICA!
                            </span>
                          )}
                          {lastResult.hasCritSuccess && (
                            <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-600/25 text-emerald-300 border border-emerald-500/40">
                              ¡ÉXITO CRÍTICO!
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(lastResult)}
                          className="p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] text-zinc-300 hover:text-white transition-colors border border-white/[0.08] cursor-pointer active:scale-95"
                          title="Copiar resultado"
                        >
                          {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                        </button>
                        {onInsertToChat && (
                          <button
                            type="button"
                            onClick={() => handleInsert(lastResult)}
                            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-gold-bright to-gold-deep text-ink text-xs font-mono font-bold uppercase tracking-wider hover:brightness-110 transition-all shadow-sm cursor-pointer active:scale-95"
                            title="Insertar en la caja de mensaje"
                          >
                            <Send size={12} />
                            <span>Añadir al chat</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            /* History Tab */
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-2 font-mono">
                <span className="font-bold text-gold-light">[ TIRADAS RECIENTES ({history.length}) ]</span>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="text-[10px] text-zinc-400 hover:text-red-400 underline transition-colors cursor-pointer"
                  >
                    Borrar historial
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <div className="text-center py-8 text-zinc-400 text-xs italic font-mono">
                  Aún no has hecho ninguna tirada en esta sesión.
                </div>
              ) : (
                history.map(roll => {
                  const isCritFail = roll.hasCritFail ?? roll.dice?.some(d => d.sides === 20 && d.value === 1)
                  const isCritSuccess = roll.hasCritSuccess ?? roll.dice?.some(d => d.sides === 20 && d.value === 20)

                  return (
                    <div
                      key={roll.id}
                      className="bg-white/[0.02] border border-white/[0.06] hover:border-gold/40 rounded-xl p-3 flex items-center justify-between gap-3 text-xs transition-colors shadow-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-gold-light">{roll.formula}</span>
                          {isCritFail && (
                            <span className="text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-red-600/30 text-red-400 border border-red-500/40">
                              PIFIA
                            </span>
                          )}
                          {isCritSuccess && (
                            <span className="text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-600/30 text-emerald-400 border border-emerald-500/40">
                              CRIT
                            </span>
                          )}
                          <span className="text-zinc-400 text-[10px] font-mono">{roll.timestamp}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 mt-1 flex-wrap font-mono">
                          <div className="flex items-center gap-1">
                            {roll.dice.map((d, i) => (
                              <PolyhedralDieIcon key={i} sides={d.sides} value={d.value} size={16} />
                            ))}
                          </div>
                          {roll.modifier !== 0 && (
                            <span className="text-gold">
                              {roll.modifier > 0 ? `+${roll.modifier}` : roll.modifier}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className={clsx(
                          "font-mono text-base font-bold px-2.5 py-0.5 rounded-lg border",
                          isCritFail
                            ? "bg-red-950/40 text-red-400 border-red-500/30"
                            : isCritSuccess
                            ? "bg-emerald-950/40 text-emerald-400 border-emerald-500/30"
                            : "bg-black/50 text-gold-light border-white/[0.08]"
                        )}>
                          {roll.total}
                        </span>
                        {onInsertToChat && (
                          <button
                            type="button"
                            onClick={() => handleInsert(roll)}
                            className="p-1.5 text-zinc-400 hover:text-gold rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer active:scale-90"
                            title="Insertar en el chat"
                          >
                            <Send size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
