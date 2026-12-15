/**
 * WorldCard — ooc.ai style vertical media cover for game realms.
 * Full-bleed 2:3 realm volume artwork with rank badge, cast count pill,
 * hover play action, and clean typography placed underneath.
 */
import { useState, useRef, useEffect } from 'react'
import { Compass, Users, Bookmark, Pencil, Trash2, Play, MoreVertical } from 'lucide-react'

// Curated atmospheric grimoire themes for worlds without custom background artwork
const REALM_THEMES = [
  {
    bg: 'from-[#14120e] via-[#0d0c09] to-[#060504]',
    accent: '#f5dfb8',
    border: 'border-amber-600/40',
    glyph: '王国', // Kingdom
  },
  {
    bg: 'from-[#120e17] via-[#0b090f] to-[#050407]',
    accent: '#e2c5f7',
    border: 'border-purple-600/40',
    glyph: '異界', // Otherworld
  },
  {
    bg: 'from-[#0a1217] via-[#070b0e] to-[#030507]',
    accent: '#bae6fd',
    border: 'border-sky-600/40',
    glyph: '次元', // Dimension
  },
  {
    bg: 'from-[#0e1610] via-[#080e0a] to-[#040604]',
    accent: '#bbf7d0',
    border: 'border-emerald-600/40',
    glyph: '領域', // Realm
  },
]

function getRealmTheme(name = '') {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  return REALM_THEMES[Math.abs(hash) % REALM_THEMES.length]
}

export default function WorldCard({
  world,
  partidasCount = 0,
  index = 0,
  onPlay,
  onEdit,
  onCast,
  onDelete,
  isDeleting = false,
  hasSave = false,
}) {
  const [imgError, setImgError] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const menuRef = useRef(null)

  // El menú se cierra al pulsar fuera o con Escape.
  useEffect(() => {
    if (!showMenu) return
    const alPulsar = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false)
    }
    const alTeclear = (e) => { if (e.key === 'Escape') setShowMenu(false) }
    document.addEventListener('pointerdown', alPulsar)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('pointerdown', alPulsar)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [showMenu])

  const hasBackground = Boolean(world.background_url && !imgError)
  const theme = getRealmTheme(world.name)
  const rank = index + 1

  return (
    <div
      className="group flex flex-col select-none relative animate-fade-in"
      style={{ animationDelay: `${index * 30}ms`, animationFillMode: 'both' }}
    >
      {/* 2:3 Vertical Cover Container (ooc.ai style full bleed artwork) */}
      <div
        onClick={() => onPlay(world)}
        className="relative w-full aspect-[2/3] rounded-2xl overflow-hidden bg-[#111218] border border-white/[0.08] group-hover:border-white/30 shadow-[0_8px_24px_rgba(0,0,0,0.6)] group-hover:shadow-[0_16px_36px_rgba(0,0,0,0.85),0_0_24px_rgba(207,168,110,0.2)] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-1.5 cursor-pointer"
      >
        {/* Top-Left: Rank Badge */}
        <div className="absolute top-2.5 left-2.5 z-20 flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-lg bg-black/80 border border-white/10 text-white font-mono text-[11px] font-bold shadow-md">
          {rank}
        </div>

        {/* Top-Right: Save Count Badge */}
        <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
          <div className="px-2 py-0.5 rounded-full bg-black/80 border border-white/10 text-amber-300/90 font-mono text-[9px] font-semibold tracking-wider uppercase flex items-center gap-1 shadow-md">
            <Bookmark size={10} className="text-gold" />
            <span>{partidasCount} {partidasCount === 1 ? 'Partida' : 'Partidas'}</span>
          </div>
        </div>

        {/* Cover Artwork */}
        {hasBackground ? (
          <>
            <img
              src={world.background_url}
              alt={world.name}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
              onError={() => setImgError(true)}
            />
            {/* Subtle atmospheric vignette gradient */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 pointer-events-none" />
          </>
        ) : (
          /* Realm Grimoire Artwork fallback */
          <div className={`w-full h-full bg-gradient-to-b ${theme.bg} relative flex flex-col items-center justify-between p-4 overflow-hidden`}>
            {/* Celestial watermark background */}
            <div className="absolute inset-0 bg-radial-gradient from-white/[0.06] via-transparent to-black/80 pointer-events-none" />
            <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full border border-white/[0.04] pointer-events-none" />
            <div className="absolute -bottom-12 -left-12 w-48 h-48 rounded-full border border-white/[0.04] pointer-events-none" />

            {/* Glyph watermark */}
            <div className="absolute inset-0 flex items-center justify-center opacity-[0.06] pointer-events-none select-none">
              <span className="font-serif text-[110px] text-white leading-none font-bold">
                {theme.glyph}
              </span>
            </div>

            {/* Top Tag */}
            <div className="w-full flex items-center justify-center mt-6 z-10">
              <span className="font-mono text-[8px] tracking-[0.25em] text-gold/80 uppercase font-semibold border-b border-gold/30 pb-0.5">
                AMBIENTACIÓN DE ROL
              </span>
            </div>

            {/* Middle Emblem */}
            <div className="relative z-10 flex flex-col items-center">
              <div className={`w-16 h-16 rounded-2xl bg-black/70 border ${theme.border} flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.2)] group-hover:scale-105 transition-transform duration-300`}>
                <Compass size={28} className="text-gold" />
              </div>
              <span className="font-serif text-[10px] text-zinc-400 mt-2 tracking-widest uppercase">
                REALM {rank.toString().padStart(2, '0')}
              </span>
            </div>

            {/* Bottom Trim */}
            <div className="w-full flex items-center justify-between border-t border-white/10 pt-2 z-10">
              <span className="font-mono text-[8px] text-zinc-400 uppercase tracking-widest">
                ARCHIVAL CODEX
              </span>
              <span className="font-mono text-[8px] text-gold font-semibold">
                LEYES & REINO
              </span>
            </div>
          </div>
        )}

        {/* Hover Centered Play Trigger */}
        <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center pointer-events-none">
          <div className="w-12 h-12 rounded-full bg-white text-black shadow-[0_10px_28px_rgba(0,0,0,0.6)] flex items-center justify-center transform scale-90 group-hover:scale-100 transition-transform duration-200">
            <Play size={18} className="fill-black ml-0.5" />
          </div>
        </div>

        {/* Floating Quick Action Button (Three dots menu) */}
        <div
          ref={menuRef}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 right-2.5 z-30"
        >
          <div
            onClick={(e) => {
              e.stopPropagation()
              setShowMenu(!showMenu)
            }}
            className="w-7 h-7 rounded-full bg-black/80 border border-white/15 text-white/80 hover:text-white hover:bg-black/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 cursor-pointer shadow-md"
            title="Opciones del mundo"
          >
            <MoreVertical size={13} />
          </div>

          {/* Dropdown Menu */}
          {showMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-9 right-0 z-40 w-40 rounded-xl bg-[#14151f]/95 backdrop-blur-xl border border-white/15 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.8)] animate-scale-in"
            >
            <button
              onClick={() => {
                setShowMenu(false)
                onCast(world)
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors font-medium text-left cursor-pointer"
            >
              <Users size={12} className="text-gold" />
              <span>Gestionar Elenco</span>
            </button>

            <button
              onClick={() => {
                setShowMenu(false)
                onEdit(world)
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors font-medium text-left cursor-pointer"
            >
              <Pencil size={12} className="text-amber-400" />
              <span>Editar Mundo</span>
            </button>

            <div className="h-[1px] bg-white/10 my-1" />

            <button
              onClick={(e) => {
                e.stopPropagation()
                // El primer clic pide confirmación y deja el menú abierto.
                // El segundo borra y cierra.
                if (isDeleting) setShowMenu(false)
                onDelete(world)
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left cursor-pointer transition-colors ${
                isDeleting
                  ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                  : 'text-rose-400 hover:text-rose-300 hover:bg-rose-500/10'
              }`}
            >
              <Trash2 size={12} />
              <span>{isDeleting ? '¿Seguro? Eliminar' : 'Eliminar'}</span>
            </button>
            </div>
          )}
        </div>
      </div>

      {/* Typography placed cleanly UNDER the cover (ooc.ai layout) */}
      <div className="mt-2.5 px-0.5">
        <h3
          onClick={() => onPlay(world)}
          className="font-semibold text-white text-[14px] leading-tight truncate group-hover:text-amber-200 transition-colors cursor-pointer"
          title={world.name}
        >
          {world.name}
        </h3>
        <p className="text-zinc-400 text-[11px] truncate mt-0.5 font-normal">
          {world.description || 'Ambientación lista para explorar'}
        </p>
        {hasSave && (
          <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-semibold text-amber-300">
            ▶ Continuar partida
          </span>
        )}
      </div>
    </div>
  )
}
