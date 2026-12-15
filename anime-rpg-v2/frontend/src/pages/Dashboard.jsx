/**
 * Dashboard — ooc.ai inspired dark luxury light novel & RPG hub.
 * Features:
 * - Left vertical navigation sidebar (* ANIME RPG branding, search, story/char/world tabs, LLM settings, + Nueva Historia)
 * - Hero Billboard showcase with big bold headline, logline, high-contrast CTA pill, and layered 3D fan cover stack preview with carousel controls
 * - Horizontal scrolling category filter pills bar (Principal, En Curso, Fantasía, Isekai, Cyberpunk, Mundos)
 * - Full-bleed 2:3 vertical manga/novel book cover grid with rank badges and typography underneath
 * - Bottom announcement banner
 */
import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Globe,
  Settings,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  Play,
  Sparkles,
  Compass,
  Menu,
  X,
  Flame,
  Bookmark,
} from 'lucide-react'
import WorldCard from '../components/WorldCard.jsx'
import WorldSaves from '../components/WorldSaves.jsx'
import LLMSettings from '../components/LLMSettings.jsx'
import WorldCastModal from '../components/WorldCastModal.jsx'
import WorldEditModal from '../components/WorldEditModal.jsx'
import WorldAssistant from '../components/WorldAssistant.jsx'
import { api } from '../lib/api.js'

export default function Dashboard() {
  const navigate = useNavigate()
  const [worlds, setWorlds] = useState([])
  const [worldSaves, setWorldSaves] = useState(null)
  const [partidas, setPartidas] = useState([])
  const [saves, setSaves] = useState({})
  const [loading, setLoading] = useState(true)
  const [showSettings, setShowSettings] = useState(false)
  const [showWorldAssistant, setShowWorldAssistant] = useState(false)
  const [selectedWorldForCast, setSelectedWorldForCast] = useState(null)
  const [editingWorld, setEditingWorld] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState('all') // 'all' | 'saved' | 'fantasy' | 'isekai' | 'cyberpunk' | 'magic'
  const [featuredIndex, setFeaturedIndex] = useState(0)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [deleteWorldConfirm, setDeleteWorldConfirm] = useState(null)
  const [preSelectedWorldId, setPreSelectedWorldId] = useState(null)

  useEffect(() => {
    loadAllData()
  }, [])

  async function loadAllData() {
    setLoading(true)
    try {
      const [wData, sData, pData] = await Promise.all([
        api.getWorlds(),
        api.getWorldSaves().catch(() => []),
        api.getConversations().catch(() => []),
      ])
      setPartidas(pData || [])
      setWorlds(wData || [])
      setSaves(Object.fromEntries((sData || []).map((s) => [s.world_id, s.conversation_id])))
    } catch (e) {
      console.warn('Error cargando datos:', e)
    } finally {
      setLoading(false)
    }
  }

  // Mundos filtrados por búsqueda y pastilla de categoría
  const filteredWorlds = useMemo(() => {
    return worlds.filter((w) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const coincide =
          w.name?.toLowerCase().includes(q) ||
          w.description?.toLowerCase().includes(q)
        if (!coincide) return false
      }

      if (activeFilter === 'all') return true
      if (activeFilter === 'saved') return Boolean(saves[w.id])

      const texto = `${w.name || ''} ${w.description || ''} ${w.tone || ''}`.toLowerCase()
      if (activeFilter === 'fantasy') {
        return texto.includes('magia') || texto.includes('fant') || texto.includes('reino')
      }
      if (activeFilter === 'isekai') {
        return texto.includes('isekai') || texto.includes('reencarna')
      }
      if (activeFilter === 'cyberpunk') {
        return texto.includes('cyber') || texto.includes('neón') || texto.includes('neon')
      }
      if (activeFilter === 'magic') {
        return texto.includes('magia') || texto.includes('rpg') || texto.includes('gacha')
      }
      return true
    })
  }, [worlds, saves, searchQuery, activeFilter])

  // Mundos del cartel destacado
  const featuredList = useMemo(() => {
    if (worlds.length === 0) return []
    const conPortada = worlds.filter((w) => Boolean(w.background_url))
    return conPortada.length > 0 ? conPortada : worlds
  }, [worlds])

  const [slideDir, setSlideDir] = useState('next')
  const [heroImgError, setHeroImgError] = useState(false)
  const activeFeatured = featuredList[featuredIndex % (featuredList.length || 1)]

  useEffect(() => {
    setHeroImgError(false)
  }, [activeFeatured?.id])

  const nextFeatured = () => {
    if (featuredList.length > 0) {
      setSlideDir('next')
      setFeaturedIndex((prev) => (prev + 1) % featuredList.length)
    }
  }

  const prevFeatured = () => {
    if (featuredList.length > 0) {
      setSlideDir('prev')
      setFeaturedIndex((prev) => (prev - 1 + featuredList.length) % featuredList.length)
    }
  }

  async function handleDeleteWorld(world) {
    if (deleteWorldConfirm?.id === world.id) {
      try {
        await api.deleteWorld(world.id)
        setWorlds((prev) => prev.filter((w) => w.id !== world.id))
        setPartidas((prev) => prev.filter((p) => p.world_id !== world.id))
      } catch (err) {
        alert(`Error al eliminar el mundo: ${err.message}`)
      }
      setDeleteWorldConfirm(null)
    } else {
      setDeleteWorldConfirm(world)
      setTimeout(() => setDeleteWorldConfirm(null), 6000)
    }
  }

  return (
    <div className="min-h-screen bg-[#0e0e12] text-zinc-100 flex selection:bg-amber-400/20 selection:text-white">
      {/* 1. LEFT SIDEBAR (ooc.ai layout) */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-white/[0.06] bg-[#0a0a0d] fixed inset-y-0 left-0 z-40 select-none justify-between p-4 overflow-y-auto custom-scrollbar">
        <div>
          {/* Top Logo / Brand */}
          <div className="flex items-center gap-2.5 px-2 py-3 mb-4">
            <span className="text-amber-400 font-mono text-xl font-bold leading-none">
              ✱
            </span>
            <span className="font-heading font-black text-white text-[19px] tracking-wider uppercase">
              ANIME<span className="text-amber-400 ml-0.5">RPG</span>
            </span>
          </div>

          {/* Search bar inside sidebar */}
          <div className="relative mb-5 px-1">
            <Search
              size={13}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar..."
              className="w-full bg-[#14141a] hover:bg-[#181820] focus:bg-[#181820] border border-white/[0.08] focus:border-amber-400/60 rounded-xl pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-400 focus:outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1">
            <button
              onClick={() => setActiveFilter('all')}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer bg-[#1e1e26] text-white shadow-sm"
            >
              <Globe size={16} className="text-amber-400" />
              <span>Mundos</span>
              <span className="ml-auto font-mono text-[10px] text-zinc-400">
                {worlds.length}
              </span>
            </button>

            <button
              onClick={() => setShowSettings(true)}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-all cursor-pointer mt-1"
            >
              <Settings size={16} className="text-zinc-400" />
              <span>Modelo LLM</span>
            </button>
          </nav>
        </div>

        {/* Bottom Sidebar Action Dock */}
        <div className="flex flex-col gap-2 pt-4 border-t border-white/[0.06]">
          <button
            onClick={() => setShowWorldAssistant(true)}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 text-black font-semibold text-xs shadow-lg hover:brightness-105 active:scale-95 transition-all cursor-pointer"
          >
            <Plus size={14} className="stroke-[2.5]" />
            <span>Nuevo Mundo</span>
          </button>

          <div className="flex items-center gap-1.5 px-2 pt-1 text-[10px] text-zinc-400 font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>IA Generativa Activa</span>
          </div>
        </div>
      </aside>

      {/* 2. MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 lg:ml-60 overflow-x-hidden">
        {/* Mobile Header */}
        <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-[#0a0a0d]/95 backdrop-blur-md sticky top-0 z-30 shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)] transform-gpu">
          <div className="flex items-center gap-2">
            <span className="text-amber-400 font-mono text-lg font-bold">✱</span>
            <span className="font-heading font-black text-white text-base uppercase tracking-wider">
              ANIME<span className="text-amber-400 ml-0.5">RPG</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowWorldAssistant(true)}
              aria-label="Nuevo mundo"
              className="p-1.5 rounded-lg bg-amber-400 text-black font-semibold text-xs flex items-center gap-1"
            >
              <Plus size={14} />
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-1.5 rounded-lg bg-white/[0.06] text-white"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-white/[0.08] bg-[#0f1016] p-4 flex flex-col gap-2 z-30 animate-fade-in">
            <button
              onClick={() => {
                setMobileMenuOpen(false)
              }}
              className="flex items-center gap-2.5 p-2 rounded-lg text-sm text-zinc-200"
            >
              <Globe size={16} /> <span>Mundos</span>
            </button>
            <button
              onClick={() => {
                setShowSettings(true)
                setMobileMenuOpen(false)
              }}
              className="flex items-center gap-2.5 p-2 rounded-lg text-sm text-zinc-200"
            >
              <Settings size={16} /> <span>Modelo LLM</span>
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {/* Top Notice Pill (ooc.ai style) */}
          <div className="flex items-center gap-2 mb-6 text-xs text-zinc-400">
            <span className="font-semibold text-zinc-200">Noticias</span>
            <span className="text-zinc-400">/</span>
            <span className="truncate hover:text-amber-300 transition-colors cursor-pointer">
              Sistema de Afinidad Dinámica, Roles y Decisiones v2 Activo ›
            </span>
          </div>

          {/* 3. HERO BILLBOARD BANNER (ooc.ai featured story showcase) */}
          {activeFeatured && (
            <div className="relative mb-8 rounded-3xl overflow-hidden bg-gradient-to-r from-[#12131b] via-[#101117] to-[#0c0d12] border border-white/[0.08] p-6 sm:p-8 lg:p-10 shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
              {/* Subtle background glow */}
              <div className="absolute top-0 right-1/4 w-96 h-96 bg-amber-500/[0.04] rounded-full blur-[100px] pointer-events-none" />

              <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-8">
                {/* Left Billboard Typography with Directional Transition */}
                <div 
                  key={`text_${activeFeatured.id}`}
                  className="flex-1 max-w-xl text-left animate-hero-text"
                >
                  <div className="flex items-center gap-2 mb-3">
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 font-mono text-[9px] font-bold uppercase tracking-wider">
                      ★ MUNDO DESTACADO
                    </span>
                    <span className="text-zinc-400 text-xs font-mono">
                      {partidas.filter((p) => p.world_id === activeFeatured.id).length} partidas
                    </span>
                  </div>

                  <h1 className="font-heading font-black text-2xl sm:text-3xl lg:text-4xl text-white tracking-tight uppercase leading-tight">
                    {activeFeatured.name}
                  </h1>

                  <p className="text-[#ded9cd] text-xs sm:text-sm mt-3 leading-relaxed line-clamp-2 sm:line-clamp-3">
                    {activeFeatured.description ||
                      'Elige tu destino. Entra a un mundo de fantasía e interacción viva. Cada elección altera las relaciones y el rumbo de la trama.'}
                  </p>

                  {/* High Contrast CTA Pill (ooc.ai Explore button) */}
                  <div className="flex items-center gap-3 mt-6">
                    <button
                      onClick={() => setWorldSaves(activeFeatured)}
                      className="px-6 py-2.5 rounded-full bg-white text-black font-semibold text-xs sm:text-sm hover:bg-zinc-200 transition-all shadow-[0_4px_16px_rgba(255,255,255,0.2)] active:scale-95 cursor-pointer flex items-center gap-2"
                    >
                      <Play size={14} className="fill-black" />
                      <span>Ver partidas</span>
                    </button>

                    <button
                      onClick={() => setEditingWorld(activeFeatured)}
                      className="px-5 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 font-medium text-xs sm:text-sm border border-white/10 transition-all active:scale-95 cursor-pointer"
                    >
                      Editar mundo
                    </button>
                  </div>
                </div>

                {/* Right Layered 3D Fan Cover Stack Preview */}
                <div className="relative flex flex-col items-center justify-center shrink-0 w-64 sm:w-80">
                  <div className="relative flex items-center justify-center w-full h-72">
                    {/* Chevron Left */}
                    <button
                      onClick={prevFeatured}
                      className="absolute left-0 z-30 w-9 h-9 rounded-full bg-black/70 hover:bg-black/95 border border-white/20 text-white/90 hover:text-white flex items-center justify-center cursor-pointer transition-all active:scale-90 hover:scale-105 shadow-xl backdrop-blur-md"
                      title="Historia anterior"
                    >
                      <ChevronLeft size={18} />
                    </button>

                    {/* Fanned out covers stack */}
                    <div className="relative w-44 h-64 flex items-center justify-center">
                      {/* Background angled card 1 */}
                      <div 
                        key={`bg1_${activeFeatured.id}`}
                        className="absolute w-36 h-52 rounded-xl bg-[#181924] border border-white/10 shadow-2xl -rotate-12 -translate-x-6 opacity-40 scale-90 overflow-hidden pointer-events-none transition-all duration-500 ease-out"
                      >
                        {featuredList[(featuredIndex + 1) % featuredList.length]?.background_url && (
                          <img
                            src={featuredList[(featuredIndex + 1) % featuredList.length].background_url}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={(e) => { e.currentTarget.style.display = 'none' }}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>

                      {/* Background angled card 2 */}
                      <div 
                        key={`bg2_${activeFeatured.id}`}
                        className="absolute w-36 h-52 rounded-xl bg-[#181924] border border-white/10 shadow-2xl rotate-12 translate-x-6 opacity-40 scale-90 overflow-hidden pointer-events-none transition-all duration-500 ease-out"
                      >
                        {featuredList[(featuredIndex + 2) % featuredList.length]?.background_url && (
                          <img
                            src={featuredList[(featuredIndex + 2) % featuredList.length].background_url}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={(e) => { e.currentTarget.style.display = 'none' }}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>

                      {/* Foreground Active Hero Cover with Directional Slide */}
                      <div 
                        key={`card_${activeFeatured.id}_${slideDir}`}
                        onClick={() => setWorldSaves(activeFeatured)}
                        className={`relative z-20 w-44 h-64 rounded-2xl overflow-hidden bg-[#161722] border border-white/20 shadow-[0_16px_36px_rgba(0,0,0,0.85)] cursor-pointer group hover:scale-[1.03] transition-all duration-300 ${
                          slideDir === 'next' ? 'animate-hero-next' : 'animate-hero-prev'
                        }`}
                      >
                        {activeFeatured.background_url && !heroImgError ? (
                          <img
                            src={activeFeatured.background_url}
                            alt={activeFeatured.name}
                            decoding="async"
                            onError={() => setHeroImgError(true)}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-b from-[#1a130e] to-[#080604] flex flex-col items-center justify-center p-4">
                            <span className="font-serif text-3xl font-black text-amber-300">
                              {(activeFeatured.name || 'M').slice(0, 2).toUpperCase()}
                            </span>
                            <span className="font-mono text-[9px] text-zinc-400 mt-2 uppercase tracking-widest">
                              MUNDO
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent flex items-end p-3">
                          <span className="font-semibold text-prose-speech text-xs truncate">
                            {activeFeatured.name}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Chevron Right */}
                    <button
                      onClick={nextFeatured}
                      className="absolute right-0 z-30 w-9 h-9 rounded-full bg-black/70 hover:bg-black/95 border border-white/20 text-white/90 hover:text-white flex items-center justify-center cursor-pointer transition-all active:scale-90 hover:scale-105 shadow-xl backdrop-blur-md"
                      title="Historia siguiente"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>

                  {/* Interactive Pagination Dots Indicator */}
                  {featuredList.length > 1 && (
                    <div className="flex items-center justify-center gap-1.5 mt-2 select-none">
                      {featuredList.map((item, idx) => {
                        const isCurrent = (featuredIndex % featuredList.length) === idx
                        return (
                          <button
                            key={idx}
                            onClick={() => {
                              setSlideDir(idx > (featuredIndex % featuredList.length) ? 'next' : 'prev')
                              setFeaturedIndex(idx)
                            }}
                            className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                              isCurrent 
                                ? "w-6 bg-accent shadow-[0_0_8px_rgba(226,184,104,0.6)]" 
                                : "w-1.5 bg-white/20 hover:bg-white/40"
                            }`}
                            title={item.name}
                          />
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 4. HORIZONTAL FILTER PILLS ROW (ooc.ai style) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6 custom-scrollbar select-none">
            {[
              { id: 'all', label: 'Principal', icon: Flame },
              { id: 'saved', label: 'En Curso', icon: Bookmark },
              { id: 'fantasy', label: 'Fantasía' },
              { id: 'isekai', label: 'Isekai' },
              { id: 'cyberpunk', label: 'Cyberpunk' },
              { id: 'magic', label: 'Magia & RPG' },
            ].map((pill) => {
              const isActive = activeFilter === pill.id
              const Icon = pill.icon
              return (
                <button
                  key={pill.id}
                  onClick={() => setActiveFilter(pill.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'border border-amber-400 text-amber-300 bg-amber-400/10 shadow-sm'
                      : 'border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {Icon && <Icon size={12} className={isActive ? 'text-amber-400' : 'text-zinc-400'} />}
                  <span>{pill.label}</span>
                </button>
              )
            })}
          </div>

          {/* 5. CONTENT SECTION HEADER */}
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <h2 className="font-heading font-black text-lg sm:text-xl text-white tracking-wide">
                {activeFilter === 'saved' ? 'Mundos en Curso' : 'Mundos de Aventura'}
              </h2>
              <span className="font-mono text-xs text-zinc-400">
                ({filteredWorlds.length})
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  const reciente = partidas[0]?.world_id
                  const mundo = worlds.find((w) => w.id === reciente) || worlds[0]
                  if (mundo) setWorldSaves(mundo)
                }}
                className="text-xs text-zinc-400 hover:text-amber-300 font-medium transition-colors cursor-pointer flex items-center gap-1"
              >
                <span>Nueva partida</span>
                <span>›</span>
              </button>
            </div>
          </div>

          {/* 6. MEDIA COVERS GRID (ooc.ai style 2:3 vertical covers) */}
          {loading ? (
            /* Shimmer skeleton grid */
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5">
              {[...Array(7)].map((_, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <div className="w-full aspect-[2/3] rounded-2xl bg-white/[0.03] animate-pulse" />
                  <div className="h-3 w-3/4 bg-white/[0.04] rounded" />
                  <div className="h-2.5 w-1/2 bg-white/[0.02] rounded" />
                </div>
              ))}
            </div>
          ) : filteredWorlds.length === 0 ? (
            <div className="py-20 text-center text-zinc-400">
              <p className="text-sm font-mono">No se encontraron mundos.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5">
              {filteredWorlds.map((w, i) => {
                const partidasDelMundo = partidas.filter((p) => p.world_id === w.id).length
                return (
                  <WorldCard
                    key={w.id}
                    world={w}
                    partidasCount={partidasDelMundo}
                    index={i}
                    isDeleting={deleteWorldConfirm?.id === w.id}
                    hasSave={Boolean(saves[w.id])}
                    onPlay={() => setWorldSaves(w)}
                    onEdit={(world) => setEditingWorld(world)}
                    onCast={(world) => setSelectedWorldForCast(world)}
                    onDelete={(world) => handleDeleteWorld(world)}
                  />
                )
              })}

              {/* Crear un mundo */}
              <button
                onClick={() => setShowWorldAssistant(true)}
                className="group flex flex-col items-center justify-center w-full aspect-[2/3] rounded-2xl border border-dashed border-white/10 hover:border-amber-400/60 bg-white/[0.015] hover:bg-white/[0.04] transition-all p-4 text-center cursor-pointer active:scale-95"
              >
                <div className="w-10 h-10 rounded-full bg-white/[0.05] border border-white/10 group-hover:border-amber-400/60 flex items-center justify-center text-amber-300 mb-2">
                  <Plus size={18} />
                </div>
                <span className="font-semibold text-xs text-zinc-300 group-hover:text-white">
                  Nuevo Mundo
                </span>
                <span className="text-[10px] text-zinc-400 mt-0.5">Crea un reino</span>
              </button>
            </div>
          )}

          {/* 7. BOTTOM TICKER / ANNOUNCEMENT BANNER (ooc.ai style) */}
          <div className="mt-12 rounded-2xl border border-white/[0.08] bg-gradient-to-r from-[#14121a] via-[#101018] to-[#121420] p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="px-2 py-0.5 rounded-md bg-amber-400 text-black font-mono font-bold text-[10px]">
                RPG v2
              </span>
              <span className="text-zinc-300 font-medium">
                Anime RPG: Simulación narrativa impulsada por LLMs con memoria de estado y tiradas D20.
              </span>
            </div>
            <button
              onClick={() => {
                const reciente = partidas[0]?.world_id
                const mundo = worlds.find((w) => w.id === reciente) || worlds[0]
                if (mundo) setWorldSaves(mundo)
              }}
              className="text-amber-300 hover:text-amber-200 font-semibold cursor-pointer whitespace-nowrap"
            >
              Comenzar Aventura ›
            </button>
          </div>
        </main>
      </div>

      {/* MODALS */}
      <LLMSettings isOpen={showSettings} onClose={() => setShowSettings(false)} />
      <WorldCastModal
        world={selectedWorldForCast}
        isOpen={Boolean(selectedWorldForCast)}
        onClose={() => setSelectedWorldForCast(null)}
        onWorldCastChanged={() => loadAllData()}
      />
      <WorldEditModal
        world={editingWorld}
        isOpen={Boolean(editingWorld)}
        onClose={() => setEditingWorld(null)}
        onWorldUpdated={() => loadAllData()}
      />
      <WorldAssistant
        isOpen={showWorldAssistant}
        onClose={() => setShowWorldAssistant(false)}
        onCreated={(mundo) => {
          setShowWorldAssistant(false)
          loadAllData()
          if (mundo) setWorldSaves(mundo)
        }}
      />
      <WorldSaves
        world={worldSaves}
        isOpen={Boolean(worldSaves)}
        onClose={() => setWorldSaves(null)}
        onOpenConversation={(partida) => {
          setWorldSaves(null)
          navigate(`/play/${partida.id}`)
        }}
      />
    </div>
  )
}
