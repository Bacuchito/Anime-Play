import { useEffect, useState } from 'react'
import { X, Play, Loader2, BookOpen } from 'lucide-react'
import { api } from '../lib/api.js'
import { useDialogA11y } from '../hooks/useDialogA11y.js'

/**
 * Partidas guardadas de un mundo. Cada partida guarda su protagonista.
 * Sustituye a la antigua ficha de personaje: el personaje ya no existe suelto.
 */
export default function WorldSaves({ world, isOpen, onClose, onOpenConversation }) {
  const { ref, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Partidas del mundo' })

  const [partidas, setPartidas] = useState([])
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [creando, setCreando] = useState(false)
  const [nombre, setNombre] = useState('')
  const [descripcion, setDescripcion] = useState('')

  useEffect(() => {
    if (!isOpen || !world) return
    let vivo = true
    setCargando(true)
    setError('')
    // El mundo puede traer un protagonista de ejemplo; se puede cambiar antes de empezar.
    setNombre(world.protagonist_name || '')
    setDescripcion(world.protagonist_description || '')
    api.getConversations({ world_id: world.id })
      .then((lista) => { if (vivo) setPartidas(Array.isArray(lista) ? lista : []) })
      .catch(() => { if (vivo) setError('No se pudieron cargar las partidas.') })
      .finally(() => { if (vivo) setCargando(false) })
    return () => { vivo = false }
  }, [isOpen, world])

  if (!isOpen || !world) return null

  const empezar = async () => {
    if (creando || !nombre.trim()) return
    setCreando(true)
    setError('')
    try {
      const partida = await api.createConversation({
        world_id: world.id,
        title: 'Nueva aventura',
        protagonist_name: nombre.trim(),
        protagonist_description: descripcion,
        opening_message: world.opening_message || '',
      })
      setNombre(world.protagonist_name || '')
      setDescripcion(world.protagonist_description || '')
      onOpenConversation?.(partida)
    } catch (err) {
      setError(err?.message || 'No se pudo crear la partida.')
    } finally {
      setCreando(false)
    }
  }

  const portada = world.background_url || ''

  return (
    <div
      ref={ref}
      {...dialogProps}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm animate-fade-in"
    >
      <div className="w-full max-w-6xl max-h-[90vh] flex flex-col bg-[#0d0f17] border border-white/[0.08] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden animate-scale-in">

        {/* Cabecera con la portada del mundo */}
        <header className="flex items-center gap-4 px-5 sm:px-7 py-4 border-b border-white/[0.07] shrink-0">
          <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 ring-1 ring-white/10 bg-gradient-to-br from-gold-bronze/60 to-[#0a0c12] flex items-center justify-center">
            {portada ? (
              <img src={portada} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="font-heading text-lg text-gold-light">
                {(world.name || 'M').slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-lg sm:text-xl text-white tracking-wide truncate">
              {world.name}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Elige una partida guardada o empieza una nueva.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 min-h-0 grid lg:grid-cols-[1fr_390px]">

          {/* Partidas guardadas */}
          <section aria-label="Partidas guardadas" className="min-h-0 overflow-y-auto custom-scrollbar">
            {error && (
              <p role="alert" className="mx-5 sm:mx-7 mt-4 text-xs text-rose-300">{error}</p>
            )}

            {cargando ? (
              <div className="px-5 sm:px-7 py-5 space-y-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center justify-between gap-4 animate-pulse">
                    <div className="space-y-2">
                      <div className="h-3 w-40 rounded bg-white/[0.06]" />
                      <div className="h-2.5 w-24 rounded bg-white/[0.04]" />
                    </div>
                    <div className="h-7 w-24 rounded-lg bg-white/[0.04]" />
                  </div>
                ))}
              </div>
            ) : partidas.length === 0 ? (
              <div className="h-full min-h-[220px] flex flex-col items-center justify-center gap-3 px-8 text-center">
                <BookOpen size={26} className="text-gold/70" />
                <p className="text-sm text-zinc-300 font-medium">Todavía no hay partidas</p>
                <p className="text-xs text-zinc-500 max-w-[34ch] leading-relaxed">
                  Empieza una nueva: eliges quién eres y la historia arranca desde el principio.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.05]">
                {partidas.map((partida) => (
                  <li key={partida.id}>
                    <div className="group flex items-center justify-between gap-4 px-5 sm:px-7 py-4 hover:bg-white/[0.03] transition-colors">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {partida.protagonist_name || 'Protagonista'}
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {partida.title}
                          <span className="mx-1.5 text-zinc-600">·</span>
                          {String(partida.created_at || '').slice(0, 10)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenConversation?.(partida)}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-gold/50 hover:text-gold-light hover:bg-gold/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 transition-colors cursor-pointer"
                      >
                        <Play size={12} className="fill-current" />
                        Continuar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Nueva partida */}
          <section
            aria-label="Nueva partida"
            className="min-h-0 overflow-y-auto custom-scrollbar border-t lg:border-t-0 lg:border-l border-white/[0.07] bg-[#0b0d14] px-5 sm:px-7 py-5"
          >
            <h3 className="font-heading text-sm text-white tracking-wide">Nueva partida</h3>
            <p className="text-[11px] text-zinc-500 mt-1 mb-4 leading-relaxed">
              El mundo trae un protagonista de ejemplo. Cámbialo antes de empezar.
            </p>

            <div className="space-y-3">
              <div>
                <label htmlFor="protagonist-name" className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                  Nombre
                </label>
                <input
                  id="protagonist-name"
                  type="text"
                  maxLength={150}
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Cómo se llama tu personaje"
                  className="w-full bg-[#11131f] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-gold/60 focus:ring-1 focus:ring-gold/30 transition-colors"
                />
              </div>

              <div>
                <label htmlFor="protagonist-desc" className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                  Ficha
                </label>
                <textarea
                  id="protagonist-desc"
                  rows={10}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Quién es, qué busca y qué lo mueve (opcional)"
                  className="w-full min-h-[220px] bg-[#11131f] border border-white/[0.08] rounded-xl px-3.5 py-3 text-[12.5px] text-zinc-200 placeholder-zinc-400 focus:outline-none focus:border-gold/60 focus:ring-1 focus:ring-gold/30 transition-colors resize-y leading-relaxed custom-scrollbar"
                />
                <div className="flex items-center justify-between text-[10px] text-zinc-500 mt-1.5">
                  <span className="tabular-nums">{descripcion.length} caracteres</span>
                  <span>Se puede cambiar en cada partida</span>
                </div>
              </div>

              <button
                type="button"
                onClick={empezar}
                disabled={creando || !nombre.trim()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-gold-bright via-gold to-gold-deep px-5 py-2.5 text-sm font-semibold text-ink shadow-[0_6px_20px_rgba(207,168,110,0.22)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light/70 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:shadow-none"
              >
                {creando ? (
                  <>
                    <Loader2 size={15} className="animate-spin" /> Creando...
                  </>
                ) : (
                  <>
                    <Play size={14} className="fill-ink" /> Empezar
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
