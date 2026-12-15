import { useState, useEffect, useMemo } from 'react'
import { X, Sparkles, Wand2, Shield, Swords, Scroll, Package, RotateCcw, ChevronRight, Star, Plus, Zap, Award, Info, Sliders, Check } from 'lucide-react'
import clsx from 'clsx'
import { api } from '../lib/api.js'

const GACHA_PRESETS = [
  { name: '🎯 Estándar RPG', rates: { rate_5: 1.5, rate_4: 8.5, rate_3: 25.0, rate_2: 35.0, rate_1: 30.0 }, desc: 'Equilibrado (Genshin/FGO)' },
  { name: '🌟 Generoso / Casual', rates: { rate_5: 5.0, rate_4: 15.0, rate_3: 30.0, rate_2: 30.0, rate_1: 20.0 }, desc: 'Mayor tasa de legendarios y épicos' },
  { name: '💀 Hardcore / Clásico', rates: { rate_5: 0.6, rate_4: 5.4, rate_3: 20.0, rate_2: 34.0, rate_1: 40.0 }, desc: 'Auténtico reto y escasez' },
  { name: '👑 Lluvia de Dioses', rates: { rate_5: 15.0, rate_4: 25.0, rate_3: 30.0, rate_2: 20.0, rate_1: 10.0 }, desc: 'Para partidas OP y diversión total' },
]

import { useDialogA11y } from '../hooks/useDialogA11y.js'
export default function GachaModal({ conversationId, isOpen, onClose, onPullCompleted }) {
  const { ref, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Invocacion astral' })
  const [banners, setBanners] = useState([])
  const [activeBannerIndex, setActiveBannerIndex] = useState(0)
  const [userState, setUserState] = useState({ crystals: 1600, pity_4_star: 0, pity_5_star: 0, total_pulls: 0 })
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(false)
  const [pulling, setPulling] = useState(false)
  const [animating, setAnimating] = useState(false)
  const [animationRarity, setAnimationRarity] = useState(3)
  const [pullResults, setPullResults] = useState(null)
  const [selectedCard, setSelectedCard] = useState(null)
  const [showHistory, setShowHistory] = useState(false)
  const [showRatesModal, setShowRatesModal] = useState(false)
  const [worldRates, setWorldRates] = useState({ rate_5: 1.5, rate_4: 8.5, rate_3: 25.0, rate_2: 35.0, rate_1: 30.0, pity_enabled: true, pity_4_threshold: 10, pity_5_threshold: 60 })
  const [savingRates, setSavingRates] = useState(false)
  const [ratesSavedToast, setRatesSavedToast] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)
  const [refillToast, setRefillToast] = useState(false)

  // Cargar estado inicial y banners
  useEffect(() => {
    if (!isOpen || !conversationId) return
    loadGachaData()
  }, [isOpen, conversationId])

  const loadGachaData = async () => {
    try {
      setLoading(true)
      const [bannersData, stateData, convData] = await Promise.all([
        api.getGachaBanners(),
        api.getGachaState(conversationId),
        api.getConversation(conversationId)
      ])
      setBanners(bannersData || [])
      if (stateData?.state) setUserState(stateData.state)
      if (stateData?.history) setHistory(stateData.history)
      if (convData?.world_gacha_rates) {
        setWorldRates({
          rate_5: 1.5, rate_4: 8.5, rate_3: 25.0, rate_2: 35.0, rate_1: 30.0,
          pity_enabled: true, pity_4_threshold: 10, pity_5_threshold: 60,
          ...convData.world_gacha_rates
        })
      }
    } catch (err) {
      console.error("Error loading gacha data:", err)
      setErrorMsg("No se pudieron cargar los datos del Gacha.")
    } finally {
      setLoading(false)
    }
  }

  const activeBanner = banners[activeBannerIndex] || null

  // Realizar tirada
  const handlePull = async (count) => {
    if (!activeBanner || pulling || loading) return
    const cost = count * (activeBanner.cost_per_pull || 160)
    if (userState.crystals < cost) {
      setErrorMsg(`¡Cristales insuficientes! Necesitas ${cost} 💎 (tienes ${userState.crystals} 💎). Usa el botón [+1,600] para recargar.`)
      setTimeout(() => setErrorMsg(null), 4000)
      return
    }

    try {
      setPulling(true)
      setErrorMsg(null)
      const res = await api.gachaPull({
        conversation_id: conversationId,
        banner_id: activeBanner.id,
        count
      })

      // Actualizar estado
      setUserState(res.state)
      setAnimationRarity(res.max_rarity || 3)
      setAnimating(true)

      // Guardar resultados
      setTimeout(() => {
        setAnimating(false)
        setPullResults(res.results)
        setPulling(false)
        if (onPullCompleted) onPullCompleted(res)
      }, 2600) // 2.6s de animación de meteoro

    } catch (err) {
      console.error("Error performing pull:", err)
      setErrorMsg(err.message || "Error al realizar la invocación.")
      setPulling(false)
      setAnimating(false)
    }
  }

  const ratesSum = useMemo(() => {
    const r = worldRates || {}
    return (r.rate_5 || 0) + (r.rate_4 || 0) + (r.rate_3 || 0) + (r.rate_2 || 0) + (r.rate_1 || 0)
  }, [worldRates])

  const handleRateChange = (starKey, val) => {
    setWorldRates(prev => ({
      ...prev,
      [starKey]: Math.max(0.1, Math.min(99, val))
    }))
  }

  const handleAutoBalanceRates = () => {
    setWorldRates(prev => {
      const r = prev || { rate_5: 1.5, rate_4: 8.5, rate_3: 25.0, rate_2: 35.0, rate_1: 30.0 }
      const sumTop = (r.rate_5 || 0) + (r.rate_4 || 0) + (r.rate_3 || 0)
      const remaining = Math.max(0, 100 - sumTop)
      const rate_2 = parseFloat((remaining * 0.55).toFixed(1))
      const rate_1 = parseFloat((remaining - rate_2).toFixed(1))
      return {
        ...r,
        rate_2,
        rate_1
      }
    })
  }

  const handleSaveRates = async (ratesToSave) => {
    const target = ratesToSave || worldRates
    try {
      setSavingRates(true)
      await api.updateGachaRates({ conversation_id: conversationId, rates: target })
      setWorldRates(target)
      setRatesSavedToast(true)
      setTimeout(() => setRatesSavedToast(false), 3000)
    } catch (err) {
      console.error("Error saving rates:", err)
      setErrorMsg("Error al guardar las probabilidades del gacha.")
      setTimeout(() => setErrorMsg(null), 4000)
    } finally {
      setSavingRates(false)
    }
  }

  const handleAddCrystals = async () => {
    try {
      const res = await api.addGachaCrystals({ conversation_id: conversationId, amount: 1600 })
      if (res?.state) {
        setUserState(res.state)
        setRefillToast(true)
        setTimeout(() => setRefillToast(false), 3000)
      }
    } catch (err) {
      console.error("Error adding crystals:", err)
    }
  }

  const handleSkipAnimation = () => {
    setAnimating(false)
  }

  const handleClose = () => {
    if (pulling && animating) return
    setPullResults(null)
    setSelectedCard(null)
    setShowRatesModal(false)
    setShowHistory(false)
    onClose()
  }

  if (!isOpen) return null

  return (
    <div ref={ref} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-xl animate-fade-in">
      <div 
        className="relative w-full max-w-5xl h-[92vh] max-h-[820px] bg-[#0c0d1a] border border-amber-500/25 rounded-3xl shadow-[0_0_80px_rgba(245,158,11,0.15)] flex flex-col overflow-hidden text-zinc-100"
        onClick={e => e.stopPropagation()}
      >
        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-0 right-0 h-40 bg-gradient-to-b from-amber-500/15 via-purple-600/10 to-transparent pointer-events-none" />

        {/* ─── HEADER BAR ─────────────────────────────────────────── */}
        <div className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#121324]/80 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.5)]">
              <Sparkles className="w-5 h-5 text-zinc-950 stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-wide text-white flex items-center gap-2">
                Rueda Astral de Invocación
                <span className="text-[10px] font-semibold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full">
                  Gacha World
                </span>
              </h2>
              <p className="text-xs text-zinc-400">Canaliza el cosmos para obtener héroes, armas celestiales y técnicas arcanas</p>
            </div>
          </div>

          {/* Currency and Controls */}
          <div className="flex items-center gap-3">
            {/* Cristales Estelares Pill */}
            <div className="flex items-center gap-2 bg-[#1b1c33] border border-amber-500/30 rounded-2xl px-3 py-1.5 shadow-inner">
              <span className="text-amber-400 text-sm">💎</span>
              <span className="font-bold text-sm tracking-tight text-amber-200">
                {userState.crystals.toLocaleString()}
              </span>
              <button
                onClick={handleAddCrystals}
                title="Obtener +1,600 Cristales de prueba"
                className="ml-1 p-1 hover:bg-amber-500/20 text-amber-400 rounded-lg transition-colors flex items-center text-xs font-semibold gap-0.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">1600</span>
              </button>
            </div>

            {/* Rates Toggle */}
            <button
              onClick={() => {
                setShowRatesModal(!showRatesModal)
                setShowHistory(false)
              }}
              className={clsx(
                "px-3 py-1.5 rounded-xl border text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer",
                showRatesModal 
                  ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                  : "bg-white/5 border-white/10 text-zinc-400 hover:text-white hover:bg-white/10"
              )}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Probabilidades</span>
            </button>

            {/* History Toggle */}
            <button
              onClick={() => {
                setShowHistory(!showHistory)
                setShowRatesModal(false)
              }}
              className={clsx(
                "px-3 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer",
                showHistory 
                  ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                  : "bg-white/5 border-white/10 text-zinc-400 hover:text-white hover:bg-white/10"
              )}
            >
              Historial
            </button>

            {/* Close Button */}
            <button
              onClick={handleClose}
              className="p-2 text-zinc-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Refill Toast */}
        {refillToast && (
          <div className="absolute top-16 right-8 z-30 bg-amber-500 text-zinc-950 text-xs font-bold px-4 py-2 rounded-xl shadow-lg animate-bounce flex items-center gap-1.5">
            <Zap className="w-4 h-4 fill-current" />
            ¡+1,600 Cristales Estelares añadidos con éxito!
          </div>
        )}

        {/* Rates Saved Toast */}
        {ratesSavedToast && (
          <div className="absolute top-16 right-36 z-30 bg-emerald-500 text-zinc-950 text-xs font-bold px-4 py-2 rounded-xl shadow-lg animate-bounce flex items-center gap-1.5">
            <Check className="w-4 h-4" />
            ¡Probabilidades guardadas con éxito para este mundo!
          </div>
        )}

        {/* Error Toast */}
        {errorMsg && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 bg-rose-950/90 border border-rose-500/50 text-rose-200 text-xs font-medium px-4 py-2 rounded-xl shadow-xl animate-fade-in flex items-center gap-2">
            <Info className="w-4 h-4 text-rose-400 shrink-0" />
            {errorMsg}
          </div>
        )}

        {/* ─── MAIN CONTENT VIEW ────────────────────────────────────── */}
        {!animating && !pullResults && !showHistory && !showRatesModal && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Banner Selector Tabs */}
            <div className="flex items-center gap-2 px-6 pt-4 pb-2 border-b border-white/5 bg-[#0f1021]/50 overflow-x-auto no-scrollbar">
              {banners.map((b, idx) => {
                const isActive = idx === activeBannerIndex
                return (
                  <button
                    key={b.id}
                    onClick={() => setActiveBannerIndex(idx)}
                    className={clsx(
                      "flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all duration-200 border",
                      isActive
                        ? "bg-gradient-to-r from-amber-500/20 via-purple-500/20 to-amber-500/20 border-amber-500/50 text-white shadow-[0_0_20px_rgba(245,158,11,0.2)]"
                        : "bg-white/5 border-white/5 text-zinc-400 hover:text-zinc-200 hover:bg-white/10"
                    )}
                  >
                    {b.type === 'character' && <Sparkles className="w-3.5 h-3.5 text-amber-400" />}
                    {b.type === 'weapon' && <Swords className="w-3.5 h-3.5 text-blue-400" />}
                    {b.type === 'standard' && <Zap className="w-3.5 h-3.5 text-purple-400" />}
                    {b.title}
                  </button>
                )
              })}
            </div>

            {/* Banner Showcase & Details */}
            {activeBanner && (
              <div className="flex-1 p-6 flex flex-col justify-between overflow-y-auto">
                {/* Banner Hero Card */}
                <div className="relative rounded-3xl overflow-hidden border border-white/15 bg-gradient-to-br from-[#181935] via-[#121326] to-[#0a0b16] p-6 sm:p-8 flex flex-col justify-between min-h-[320px] shadow-2xl">
                  {/* Decorative Cosmic Elements */}
                  <div className="absolute -right-20 -top-20 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
                  <div className="absolute -left-20 -bottom-20 w-80 h-80 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />

                  {/* Banner Content */}
                  <div className="relative z-10 max-w-xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-bold uppercase tracking-wider mb-3">
                      <Award className="w-3.5 h-3.5" />
                      {activeBanner.subtitle || 'Banner Destacado'}
                    </div>
                    <h3 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
                      {activeBanner.title}
                    </h3>
                    <p className="mt-3 text-sm text-zinc-300/90 leading-relaxed">
                      {activeBanner.description}
                    </p>

                    {/* Featured Rate Up Highlights */}
                    <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center gap-4">
                      {activeBanner.featured_5star && (
                        <div className="flex items-center gap-2 bg-gradient-to-r from-amber-500/20 to-amber-600/10 border border-amber-500/40 px-3 py-1.5 rounded-xl">
                          <div className="flex gap-0.5 text-amber-400">
                            {'★'.repeat(5)}
                          </div>
                          <span className="text-xs font-bold text-amber-200">
                            {activeBanner.featured_5star}
                          </span>
                        </div>
                      )}

                      {activeBanner.featured_4stars && (
                        <div className="text-xs text-purple-300/90 flex items-center gap-1.5 bg-purple-500/10 border border-purple-500/30 px-3 py-1.5 rounded-xl">
                          <span className="text-purple-400 font-bold">4★ Rate Up:</span>
                          <span className="truncate max-w-[280px]">{activeBanner.featured_4stars}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Pity Counters Status Bar */}
                  <div className="relative z-10 mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
                    <div className="flex items-center gap-4">
                      {worldRates.pity_enabled !== false ? (
                        <>
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
                            <span>Garantizado 4★ en:</span>
                            <strong className="text-purple-300 font-bold">
                              {Math.max(1, (worldRates.pity_4_threshold || 10) - (userState.pity_4_star || 0))} tiradas
                            </strong>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                            <span>Garantizado 5★ en:</span>
                            <strong className="text-amber-300 font-bold">
                              {Math.max(1, (worldRates.pity_5_threshold || 60) - (userState.pity_5_star || 0))} tiradas
                            </strong>
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center gap-1.5 text-zinc-400">
                          <span className="w-2 h-2 rounded-full bg-zinc-600" />
                          <span>Sistema de garantizados <strong className="text-rose-400">desactivado</strong> en este mundo</span>
                        </div>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Total invocaciones realizadas: <span className="text-zinc-300 font-semibold">{userState.total_pulls || 0}</span>
                    </div>
                  </div>
                </div>

                {/* Bottom Action Summon Buttons */}
                <div className="mt-6 flex flex-col sm:flex-row items-center justify-end gap-4">
                  {/* Pull x1 */}
                  <button
                    onClick={() => handlePull(1)}
                    disabled={pulling}
                    className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-[#1d1f3b] hover:bg-[#25284d] border border-white/15 text-zinc-200 font-bold text-sm transition-all duration-200 flex items-center justify-center gap-3 shadow-lg active:scale-95 disabled:opacity-50"
                  >
                    <span>1 Invocación</span>
                    <div className="flex items-center gap-1 bg-black/40 px-2.5 py-1 rounded-xl border border-white/10 text-amber-300 text-xs font-semibold">
                      <span>💎</span>
                      <span>160</span>
                    </div>
                  </button>

                  {/* Pull x10 */}
                  <button
                    onClick={() => handlePull(10)}
                    disabled={pulling}
                    className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-extrabold text-sm transition-all duration-200 flex items-center justify-center gap-3 shadow-[0_0_30px_rgba(245,158,11,0.4)] active:scale-95 disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4 stroke-[2.5]" />
                    <span>
                      {worldRates.pity_enabled !== false
                        ? `10 Invocaciones (Garantiza 4★ ×${worldRates.pity_4_threshold || 10})`
                        : '10 Invocaciones'}
                    </span>
                    <div className="flex items-center gap-1 bg-zinc-950/30 px-2.5 py-1 rounded-xl text-zinc-950 text-xs font-black">
                      <span>💎</span>
                      <span>1,600</span>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── COSMIC METEOR ANIMATION VIEW ────────────────────────── */}
        {animating && (
          <div className="flex-1 flex flex-col items-center justify-center relative bg-gradient-to-b from-[#060713] via-[#0f1026] to-[#04050d] overflow-hidden">
            {/* Stars background */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-indigo-900/30 via-black to-black" />

            {/* Skip Button */}
            <button
              onClick={handleSkipAnimation}
              className="absolute top-6 right-6 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold uppercase tracking-wider backdrop-blur-md transition-all flex items-center gap-1 z-30"
            >
              Saltar
            </button>

            <div className="relative flex flex-col items-center justify-center">
              {/* Radial shockwave pulse */}
              <div 
                className={clsx(
                  "w-72 h-72 rounded-full blur-3xl animate-scale-in opacity-60 pointer-events-none",
                  animationRarity === 5 && "bg-amber-400",
                  animationRarity === 4 && "bg-purple-500",
                  animationRarity === 3 && "bg-cyan-400",
                  animationRarity === 2 && "bg-emerald-400",
                  animationRarity === 1 && "bg-zinc-400"
                )} 
              />

              {/* Central Meteor Core */}
              <div 
                className={clsx(
                  "relative z-10 w-28 h-28 rounded-full flex items-center justify-center shadow-2xl animate-bounce",
                  animationRarity === 5 && "bg-gradient-to-tr from-amber-300 via-yellow-200 to-amber-500 shadow-[0_0_70px_rgba(245,158,11,0.6)]",
                  animationRarity === 4 && "bg-gradient-to-tr from-purple-400 via-fuchsia-300 to-purple-600 shadow-[0_0_70px_rgba(168,85,247,0.6)]",
                  animationRarity === 3 && "bg-gradient-to-tr from-cyan-400 via-sky-200 to-blue-500 shadow-[0_0_70px_rgba(6,182,212,0.6)]",
                  animationRarity === 2 && "bg-gradient-to-tr from-emerald-400 via-green-200 to-teal-500 shadow-[0_0_70px_rgba(16,185,129,0.6)]",
                  animationRarity === 1 && "bg-gradient-to-tr from-zinc-400 via-slate-200 to-gray-500 shadow-[0_0_80px_rgba(161,161,170,0.8)]"
                )}
              >
                <Sparkles className="w-12 h-12 text-zinc-950 stroke-[2.5] animate-spin" />
              </div>

              {/* Rarity Label */}
              <div className="mt-8 text-center">
                <span 
                  className={clsx(
                    "text-xl sm:text-2xl font-black tracking-widest uppercase",
                    animationRarity === 5 && "text-amber-300 drop-shadow-[0_0_20px_rgba(245,158,11,0.8)]",
                    animationRarity === 4 && "text-purple-300 drop-shadow-[0_0_20px_rgba(168,85,247,0.8)]",
                    animationRarity === 3 && "text-cyan-300 drop-shadow-[0_0_20px_rgba(6,182,212,0.8)]",
                    animationRarity === 2 && "text-emerald-300 drop-shadow-[0_0_20px_rgba(16,185,129,0.8)]",
                    animationRarity === 1 && "text-zinc-300 drop-shadow-[0_0_15px_rgba(161,161,170,0.6)]"
                  )}
                >
                  {animationRarity === 5 && '🌟 ¡DESTELLO DIVINO 5 ESTRELLAS! 🌟'}
                  {animationRarity === 4 && '✨ ¡BENDICIÓN ÉPICA 4 ESTRELLAS! ✨'}
                  {animationRarity === 3 && '💫 Bendición Astral 3 Estrellas'}
                  {animationRarity === 2 && '🌿 Invocación Común 2 Estrellas'}
                  {animationRarity === 1 && '⚪ Invocación Básica 1 Estrella'}
                </span>
                <p className="text-xs text-zinc-400 mt-1">Canalizando el destino a través de la Rueda...</p>
              </div>
            </div>
          </div>
        )}

        {/* ─── CARD REVEAL RESULTS VIEW ─────────────────────────────── */}
        {!animating && pullResults && (
          <div className="flex-1 p-6 flex flex-col justify-between overflow-y-auto bg-gradient-to-b from-[#090a16] to-[#0f1024]">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-400" />
                  Resultados de la Invocación ({pullResults.length} bendiciones)
                </h3>
                <span className="text-xs text-emerald-400 font-semibold bg-emerald-950/60 border border-emerald-500/30 px-3 py-1 rounded-xl">
                  ✓ Sincronizado automáticamente con tu hoja y elenco
                </span>
              </div>

              {/* Cards Grid */}
              <div className={clsx(
                "grid gap-3.5",
                pullResults.length === 1 
                  ? "grid-cols-1 max-w-sm mx-auto my-6"
                  : "grid-cols-2 sm:grid-cols-3 md:grid-cols-5"
              )}>
                {pullResults.map((item, idx) => {
                  const is5Star = item.rarity === 5
                  const is4Star = item.rarity === 4
                  const is3Star = item.rarity === 3
                  const is2Star = item.rarity === 2
                  return (
                    <div
                      key={idx}
                      onClick={() => setSelectedCard(item)}
                      className={clsx(
                        "relative rounded-2xl p-3 flex flex-col justify-between cursor-pointer transition-all duration-300 hover:scale-105 border",
                        is5Star && "bg-gradient-to-b from-amber-500/25 via-[#1a1829] to-[#121020] border-amber-400 shadow-[0_0_25px_rgba(245,158,11,0.35)]",
                        is4Star && "bg-gradient-to-b from-purple-500/25 via-[#17162e] to-[#0f0e1f] border-purple-400/80 shadow-[0_0_20px_rgba(168,85,247,0.25)]",
                        is3Star && "bg-gradient-to-b from-cyan-500/15 via-[#13172e] to-[#0e1220] border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.15)]",
                        is2Star && "bg-gradient-to-b from-emerald-500/15 via-[#10241b] to-[#0c1813] border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.15)]",
                        !is5Star && !is4Star && !is3Star && !is2Star && "bg-[#131428] border-white/10 hover:border-zinc-400/40"
                      )}
                    >
                      {/* Top Badges */}
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className={clsx(
                          "px-2 py-0.5 rounded-md uppercase tracking-wider",
                          item.type === 'character' && "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30",
                          item.type === 'weapon' && "bg-blue-500/20 text-blue-300 border border-blue-500/30",
                          item.type === 'skill' && "bg-purple-500/20 text-purple-300 border border-purple-500/30",
                          item.type === 'item' && "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                        )}>
                          {item.type === 'character' && '🎭 Héroe'}
                          {item.type === 'weapon' && '⚔️ Arma'}
                          {item.type === 'skill' && '🔮 Skill'}
                          {item.type === 'item' && '🧪 Ítem'}
                        </span>
                        <span className="text-zinc-400">{item.element || 'Neutro'}</span>
                      </div>

                      {/* Card Center Graphic */}
                      <div className="my-3 flex flex-col items-center justify-center text-center">
                        <div className={clsx(
                          "w-12 h-12 rounded-2xl flex items-center justify-center text-xl mb-2",
                          is5Star && "bg-amber-500/20 text-amber-300 border border-amber-500/40",
                          is4Star && "bg-purple-500/20 text-purple-300 border border-purple-500/40",
                          is3Star && "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40",
                          is2Star && "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40",
                          !is5Star && !is4Star && !is3Star && !is2Star && "bg-white/5 text-zinc-400"
                        )}>
                          {item.type === 'character' && '👤'}
                          {item.type === 'weapon' && '🗡️'}
                          {item.type === 'skill' && '🔮'}
                          {item.type === 'item' && '🧪'}
                        </div>
                        <h4 className="font-bold text-xs text-white line-clamp-2 leading-snug">
                          {item.name}
                        </h4>
                      </div>

                      {/* Card Bottom Stars */}
                      <div className="pt-2 border-t border-white/5 flex items-center justify-center gap-0.5 text-xs">
                        {is5Star && <span className="text-amber-400 font-bold">★★★★★</span>}
                        {is4Star && <span className="text-purple-400 font-bold">★★★★</span>}
                        {is3Star && <span className="text-cyan-400 font-bold">★★★</span>}
                        {is2Star && <span className="text-emerald-400 font-bold">★★</span>}
                        {!is5Star && !is4Star && !is3Star && !is2Star && <span className="text-zinc-400 font-bold">★</span>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Actions Bar */}
            <div className="mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-zinc-400">
                💡 Haz clic en cualquier carta para ver sus atributos y detalles de combate.
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setPullResults(null)}
                  className="px-6 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  Volver al Altar
                </button>
                <button
                  onClick={() => handlePull(pullResults.length === 10 ? 10 : 1)}
                  disabled={pulling}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-all shadow-[0_0_20px_rgba(245,158,11,0.3)] disabled:opacity-50 cursor-pointer"
                >
                  Invocación Otra Vez ({pullResults.length === 10 ? '1,600 💎' : '160 💎'})
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── CARD DETAIL MODAL ────────────────────────────────────── */}
        {selectedCard && (
          <div className="absolute inset-0 z-40 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-[#16172e] border border-white/15 rounded-3xl p-6 shadow-2xl relative animate-scale-in">
              <button
                onClick={() => setSelectedCard(null)}
                className="absolute top-4 right-4 p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-4">
                <div className={clsx(
                  "w-12 h-12 rounded-2xl flex items-center justify-center text-2xl",
                  selectedCard.rarity === 5 && "bg-amber-500/20 text-amber-300 border border-amber-500/40",
                  selectedCard.rarity === 4 && "bg-purple-500/20 text-purple-300 border border-purple-500/40",
                  selectedCard.rarity === 3 && "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40",
                  selectedCard.rarity === 2 && "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40",
                  selectedCard.rarity === 1 && "bg-zinc-500/20 text-zinc-300 border border-zinc-500/40"
                )}>
                  {selectedCard.type === 'character' && '👤'}
                  {selectedCard.type === 'weapon' && '🗡️'}
                  {selectedCard.type === 'skill' && '🔮'}
                  {selectedCard.type === 'item' && '🧪'}
                </div>
                <div>
                  <h4 className="font-extrabold text-white text-base leading-tight">
                    {selectedCard.name}
                  </h4>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={clsx(
                      "text-xs font-bold",
                      selectedCard.rarity === 5 && "text-amber-400",
                      selectedCard.rarity === 4 && "text-purple-400",
                      selectedCard.rarity === 3 && "text-cyan-400",
                      selectedCard.rarity === 2 && "text-emerald-400",
                      selectedCard.rarity === 1 && "text-zinc-400"
                    )}>
                      {'★'.repeat(selectedCard.rarity)}
                    </span>
                    <span className="text-xs text-zinc-400">
                      Elemento: <strong className="text-zinc-200">{selectedCard.element || 'Neutro'}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed bg-black/30 p-3.5 rounded-xl border border-white/5 mb-4">
                {selectedCard.description}
              </p>

              {/* Status and Destination */}
              <div className="text-xs space-y-1.5 text-zinc-400">
                <div className="flex justify-between border-b border-white/5 pb-1">
                  <span>Tipo de Invocación:</span>
                  <strong className="text-white capitalize">{selectedCard.type}</strong>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-1">
                  <span>Rango RPG:</span>
                  <strong className="text-amber-300">{selectedCard.rank || 'F'}</strong>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-1">
                  <span>Destino en el Juego:</span>
                  <strong className="text-emerald-300">
                    {selectedCard.type === 'character' && 'Comitiva (cast_members)'}
                    {selectedCard.type === 'skill' && 'Hoja de Skills (character_skills)'}
                    {selectedCard.type === 'weapon' && 'Inventario (character_sheets)'}
                    {selectedCard.type === 'item' && 'Inventario (character_sheets)'}
                  </strong>
                </div>
              </div>

              <button
                onClick={() => setSelectedCard(null)}
                className="w-full mt-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                Cerrar Detalle
              </button>
            </div>
          </div>
        )}

        {/* ─── HISTORY VIEW ─────────────────────────────────────────── */}
        {showHistory && (
          <div className="flex-1 p-6 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-amber-400" />
                Historial de Invocaciones Recientes
              </h3>
              <button
                onClick={() => setShowHistory(false)}
                className="text-xs text-amber-400 hover:underline cursor-pointer"
              >
                Volver al Altar
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {history.length === 0 ? (
                <div className="text-center py-12 text-zinc-400 text-xs">
                  Aún no has realizado ninguna invocación en esta historia.
                </div>
              ) : (
                history.map((h, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className={clsx(
                        "font-bold",
                        h.rarity === 5 && "text-amber-400",
                        h.rarity === 4 && "text-purple-400",
                        h.rarity === 3 && "text-cyan-400",
                        h.rarity === 2 && "text-emerald-400",
                        h.rarity === 1 && "text-zinc-400"
                      )}>
                        {'★'.repeat(h.rarity)}
                      </span>
                      <span className="font-semibold text-white">{h.item_name}</span>
                      <span className="text-[10px] text-zinc-400 uppercase bg-white/5 px-2 py-0.5 rounded">
                        {h.item_type}
                      </span>
                    </div>
                    <span className="text-[11px] text-zinc-400">{h.created_at}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ─── PROBABILIDADES / RATES VIEW ──────────────────────────── */}
        {showRatesModal && (
          <div className="flex-1 p-6 flex flex-col overflow-y-auto bg-gradient-to-b from-[#090a16] to-[#0f1024]">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 flex items-center justify-center border border-amber-500/40">
                  <Sliders className="w-4 h-4 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Probabilidades y Tasas de Invocación
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Ajusta las probabilidades de este mundo en cualquier momento o elige un preset
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowRatesModal(false)}
                className="text-xs text-amber-400 hover:underline cursor-pointer"
              >
                Volver al Altar
              </button>
            </div>

            {/* Presets Rápidos */}
            <div className="mb-4">
              <div className="text-xs font-bold text-zinc-300 uppercase tracking-wider mb-2">
                Presets Rápidos
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                {GACHA_PRESETS.map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSaveRates(p.rates)}
                    disabled={savingRates}
                    className="p-3 rounded-xl border border-white/10 bg-white/5 hover:bg-amber-500/15 hover:border-amber-500/40 text-left transition-all text-xs cursor-pointer group disabled:opacity-50"
                  >
                    <div className="font-bold text-zinc-200 group-hover:text-amber-300 text-xs">
                      {p.name}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-1 line-clamp-1">{p.desc}</div>
                    <div className="mt-2 text-[10px] font-mono text-zinc-300 flex flex-wrap gap-1">
                      <span className="text-amber-300">5★: {p.rates.rate_5}%</span>
                      <span className="text-purple-300">4★: {p.rates.rate_4}%</span>
                      <span className="text-cyan-300">3★: {p.rates.rate_3}%</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Distribución Actual y Sliders */}
            <div className="p-4 rounded-2xl bg-[#111228] border border-amber-500/25 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Tasas Activas de este Mundo
                </span>
                <span className="text-xs font-mono font-bold text-zinc-300 bg-black/40 px-2.5 py-1 rounded-lg border border-white/10">
                  Suma Total: <span className={Math.abs(ratesSum - 100) < 0.1 ? "text-emerald-400" : "text-amber-400"}>{ratesSum.toFixed(1)}%</span>
                </span>
              </div>

              {/* Barra de Distribución Visual 100% */}
              <div className="w-full h-3 rounded-full bg-zinc-800/80 overflow-hidden flex shadow-inner border border-white/10">
                <div style={{ width: `${((worldRates.rate_5 || 1.5) / ratesSum) * 100}%` }} className="bg-amber-400 transition-all duration-300" title={`5★: ${worldRates.rate_5}%`} />
                <div style={{ width: `${((worldRates.rate_4 || 8.5) / ratesSum) * 100}%` }} className="bg-purple-500 transition-all duration-300" title={`4★: ${worldRates.rate_4}%`} />
                <div style={{ width: `${((worldRates.rate_3 || 25.0) / ratesSum) * 100}%` }} className="bg-cyan-400 transition-all duration-300" title={`3★: ${worldRates.rate_3}%`} />
                <div style={{ width: `${((worldRates.rate_2 || 35.0) / ratesSum) * 100}%` }} className="bg-emerald-400 transition-all duration-300" title={`2★: ${worldRates.rate_2}%`} />
                <div style={{ width: `${((worldRates.rate_1 || 30.0) / ratesSum) * 100}%` }} className="bg-zinc-400 transition-all duration-300" title={`1★: ${worldRates.rate_1}%`} />
              </div>

              {/* Sliders Personalizados */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 5★ */}
                <div className="p-3 rounded-xl bg-black/40 border border-amber-500/30 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-amber-300">🌟 5★ Mítico / Legendario</div>
                    <div className="text-[10px] text-zinc-400">Héroes supremos y armas divinas</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="0.1"
                      max="30"
                      step="0.1"
                      value={worldRates.rate_5 || 1.5}
                      onChange={e => handleRateChange('rate_5', parseFloat(e.target.value))}
                      className="w-24 accent-amber-400 cursor-pointer"
                    />
                    <span className="text-xs font-mono font-bold text-amber-300 w-12 text-right">
                      {(worldRates.rate_5 || 1.5).toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* 4★ */}
                <div className="p-3 rounded-xl bg-black/40 border border-purple-500/30 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-purple-300">✨ 4★ Épico</div>
                    <div className="text-[10px] text-zinc-400">Aliados de élite y técnicas A</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="0.5"
                      max="40"
                      step="0.5"
                      value={worldRates.rate_4 || 8.5}
                      onChange={e => handleRateChange('rate_4', parseFloat(e.target.value))}
                      className="w-24 accent-purple-400 cursor-pointer"
                    />
                    <span className="text-xs font-mono font-bold text-purple-300 w-12 text-right">
                      {(worldRates.rate_4 || 8.5).toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* 3★ */}
                <div className="p-3 rounded-xl bg-black/40 border border-cyan-500/30 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-cyan-300">💫 3★ Raro</div>
                    <div className="text-[10px] text-zinc-400">Aventureros y equipo forjado</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="1"
                      max="60"
                      step="0.5"
                      value={worldRates.rate_3 || 25.0}
                      onChange={e => handleRateChange('rate_3', parseFloat(e.target.value))}
                      className="w-24 accent-cyan-400 cursor-pointer"
                    />
                    <span className="text-xs font-mono font-bold text-cyan-300 w-12 text-right">
                      {(worldRates.rate_3 || 25.0).toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* 2★ */}
                <div className="p-3 rounded-xl bg-black/40 border border-emerald-500/30 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-emerald-300">🌿 2★ Poco Común</div>
                    <div className="text-[10px] text-zinc-400">Milicianos y armas de bronce</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="1"
                      max="60"
                      step="0.5"
                      value={worldRates.rate_2 || 35.0}
                      onChange={e => handleRateChange('rate_2', parseFloat(e.target.value))}
                      className="w-24 accent-emerald-400 cursor-pointer"
                    />
                    <span className="text-xs font-mono font-bold text-emerald-300 w-12 text-right">
                      {(worldRates.rate_2 || 35.0).toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* 1★ */}
                <div className="p-3 rounded-xl bg-black/40 border border-zinc-500/30 flex items-center justify-between gap-3 sm:col-span-2">
                  <div>
                    <div className="text-xs font-bold text-zinc-300">⚪ 1★ Básico / Común</div>
                    <div className="text-[10px] text-zinc-400">Campesinos, garrotes, vendas y raciones</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="1"
                      max="80"
                      step="0.5"
                      value={worldRates.rate_1 || 30.0}
                      onChange={e => handleRateChange('rate_1', parseFloat(e.target.value))}
                      className="w-36 accent-zinc-400 cursor-pointer"
                    />
                    <span className="text-xs font-mono font-bold text-zinc-300 w-12 text-right">
                      {(worldRates.rate_1 || 30.0).toFixed(1)}%
                    </span>
                  </div>
                </div>
              </div>

              {/* ─── Pity / Garantizados ─── */}
              <div className="mt-4 p-4 rounded-2xl bg-[#0f1020] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-white uppercase tracking-wider">⚡ Sistema de Garantizados (Pity)</span>
                    <p className="text-[10px] text-zinc-400 mt-0.5">Controla cuándo se garantiza un drop de alta rareza</p>
                  </div>
                  {/* Toggle ON/OFF */}
                  <button
                    type="button"
                    onClick={() => setWorldRates(prev => ({ ...prev, pity_enabled: !(prev.pity_enabled !== false) }))}
                    className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                      worldRates.pity_enabled !== false ? 'bg-amber-500' : 'bg-white/10'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      worldRates.pity_enabled !== false ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {worldRates.pity_enabled !== false && (
                  <div className="grid grid-cols-2 gap-3">
                    {/* Pity 4★ */}
                    <div className="p-3 rounded-xl bg-black/40 border border-purple-500/30">
                      <div className="text-xs font-bold text-purple-300 mb-1">✨ Garantizado 4★ cada:</div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range" min="1" max="50" step="1"
                          value={worldRates.pity_4_threshold || 10}
                          onChange={e => setWorldRates(prev => ({ ...prev, pity_4_threshold: parseInt(e.target.value) }))}
                          className="flex-1 accent-purple-400 cursor-pointer"
                        />
                        <input
                          type="number" min="1" max="50"
                          value={worldRates.pity_4_threshold || 10}
                          onChange={e => setWorldRates(prev => ({ ...prev, pity_4_threshold: Math.max(1, Math.min(50, parseInt(e.target.value) || 10)) }))}
                          className="w-14 bg-black/50 border border-purple-500/30 rounded-lg px-2 py-1 text-xs font-mono font-bold text-purple-300 text-center focus:outline-none"
                        />
                        <span className="text-[10px] text-zinc-400">tiradas</span>
                      </div>
                    </div>

                    {/* Pity 5★ */}
                    <div className="p-3 rounded-xl bg-black/40 border border-amber-500/30">
                      <div className="text-xs font-bold text-amber-300 mb-1">🌟 Garantizado 5★ cada:</div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range" min="1" max="200" step="1"
                          value={worldRates.pity_5_threshold || 60}
                          onChange={e => setWorldRates(prev => ({ ...prev, pity_5_threshold: parseInt(e.target.value) }))}
                          className="flex-1 accent-amber-400 cursor-pointer"
                        />
                        <input
                          type="number" min="1" max="200"
                          value={worldRates.pity_5_threshold || 60}
                          onChange={e => setWorldRates(prev => ({ ...prev, pity_5_threshold: Math.max(1, Math.min(200, parseInt(e.target.value) || 60)) }))}
                          className="w-14 bg-black/50 border border-amber-500/30 rounded-lg px-2 py-1 text-xs font-mono font-bold text-amber-300 text-center focus:outline-none"
                        />
                        <span className="text-[10px] text-zinc-400">tiradas</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Botones de acción */}
              <div className="pt-2 flex items-center justify-between gap-3 border-t border-white/5">
                <button
                  type="button"
                  onClick={handleAutoBalanceRates}
                  className="px-3 py-1.5 rounded-xl border border-white/10 hover:bg-white/10 text-zinc-300 text-xs font-medium transition-colors cursor-pointer"
                >
                  Auto-equilibrar a 100%
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRatesModal(false)}
                    className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Cerrar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveRates(worldRates)}
                    disabled={savingRates}
                    className="px-5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-all shadow-[0_0_15px_rgba(245,158,11,0.3)] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingRates ? 'Guardando...' : 'Guardar Probabilidades'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
