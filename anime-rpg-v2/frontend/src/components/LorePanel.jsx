/**
 * LorePanel — sliding side panel for managing modular lore/memory notes.
 * Categorized by Lugares (locations), Personajes/Facciones, and General.
 * Injected intelligently into LLM prompts.
 */
import { useState, useEffect } from 'react'
import { X, Plus, Trash2, ChevronDown, ChevronUp, Eye, EyeOff, MapPin, Users, Shield, BookOpen, Filter, Search, ArrowDownAZ, ArrowUpDown } from 'lucide-react'
import { api } from '../lib/api.js'

const CATEGORIES = [
  { id: 'all', label: 'Todo', icon: BookOpen, color: 'text-zinc-300', bg: 'bg-zinc-800' },
  { id: 'location', label: 'Lugares', icon: MapPin, color: 'text-teal-400', bg: 'bg-teal-500/15 border-teal-500/30' },
  { id: 'character', label: 'Personajes', icon: Users, color: 'text-purple-400', bg: 'bg-purple-500/15 border-purple-500/30' },
  { id: 'faction', label: 'Facciones', icon: Shield, color: 'text-amber-400', bg: 'bg-amber-500/15 border-amber-500/30' },
  { id: 'sourcebook', label: 'Sourcebook', icon: BookOpen, color: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/30' },
  { id: 'general', label: 'General', icon: BookOpen, color: 'text-blue-400', bg: 'bg-blue-500/15 border-blue-500/30' },
]

import { useDialogA11y } from '../hooks/useDialogA11y.js'
export default function LorePanel({ conversationId, isOpen, onClose }) {
  const { ref: dialogRef, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Memoria y lore' })
  const [notes, setNotes]           = useState([])
  const [loading, setLoading]       = useState(false)
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [selectedEntity, setSelectedEntity]     = useState('all')
  const [searchQuery, setSearchQuery]           = useState('')
  const [sortMode, setSortMode]                 = useState('az') // 'az' | 'recent'
  const [expanded, setExpanded]     = useState({})
  const [editing, setEditing]       = useState(null) // { id, field, value }

  useEffect(() => {
    if (isOpen && conversationId) loadNotes()
  }, [isOpen, conversationId])

  async function loadNotes() {
    setLoading(true)
    try {
      const data = await api.getLore(conversationId)
      setNotes(data || [])
    } finally {
      setLoading(false)
    }
  }

  function handleCategoryChange(catId) {
    setSelectedCategory(catId)
    setSelectedEntity('all')
  }

  async function addNote() {
    const cat = selectedCategory === 'all' ? 'general' : selectedCategory
    const entityDefault = cat === 'location' ? 'Nuevo Lugar' : cat === 'character' ? (selectedEntity !== 'all' ? selectedEntity : 'Nuevo NPC') : ''
    const note = await api.createLore(conversationId, {
      title: 'Nueva nota de lore',
      content: '',
      category: cat,
      entity_name: entityDefault,
      is_active: true,
    })
    setNotes(prev => [...prev, note])
    setExpanded(prev => ({ ...prev, [note.id]: true }))
  }

  async function toggleActive(note) {
    const updated = await api.updateLore(note.id, { is_active: !note.is_active })
    setNotes(prev => prev.map(n => n.id === note.id ? updated : n))
  }

  async function saveEdit(note, field, value) {
    const updated = await api.updateLore(note.id, { [field]: value })
    setNotes(prev => prev.map(n => n.id === note.id ? updated : n))
    setEditing(null)
  }

  async function deleteNote(id) {
    await api.deleteLore(id)
    setNotes(prev => prev.filter(n => n.id !== id))
  }

  const currentCategoryNotes = notes.filter(n => {
    if (selectedCategory === 'all') return true
    return (n.category || 'general').toLowerCase() === selectedCategory
  })

  const entitiesInCat = Array.from(
    new Set(
      currentCategoryNotes
        .map(n => n.entity_name?.trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))

  const filteredNotes = currentCategoryNotes.filter(n => {
    if (selectedEntity !== 'all' && (n.entity_name || '').trim() !== selectedEntity) return false
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      const matchTitle = (n.title || '').toLowerCase().includes(q)
      const matchContent = (n.content || '').toLowerCase().includes(q)
      const matchEntity = (n.entity_name || '').toLowerCase().includes(q)
      if (!matchTitle && !matchContent && !matchEntity) return false
    }
    return true
  })

  const sortedNotes = [...filteredNotes].sort((a, b) => {
    if (sortMode === 'recent') {
      return (b.id || 0) - (a.id || 0)
    }
    // Alphabetical order:
    // If selectedEntity is 'all', sort primarily by entity_name if present
    const entA = (a.entity_name || '').trim()
    const entB = (b.entity_name || '').trim()
    if (selectedEntity === 'all' && (entA || entB)) {
      if (entA && !entB) return -1
      if (!entA && entB) return 1
      const entComp = entA.localeCompare(entB, 'es', { sensitivity: 'base' })
      if (entComp !== 0) return entComp
    }
    // Then sort alphabetically by title A-Z
    const titleA = (a.title || '').trim()
    const titleB = (b.title || '').trim()
    return titleA.localeCompare(titleB, 'es', { sensitivity: 'base' })
  })

  const activeCount = notes.filter(n => n.is_active).length

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 backdrop-blur-sm"
          onClick={onClose}
        />
      )}

      {/* Sliding Panel */}
      <div
      ref={dialogRef}
      {...dialogProps}
        inert={!isOpen ? '' : undefined}
        className={`fixed top-0 right-0 h-full w-96 max-w-[92vw] bg-obsidian-panel/95 backdrop-blur-2xl border-l border-white/[0.08] z-50
                    flex flex-col transition-transform duration-300 ease-out shadow-[0_0_60px_rgba(0,0,0,0.85)]
                    ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-white/[0.02]">
          <div>
            <div className="flex items-center gap-2">
              <BookOpen size={17} className="text-gold" />
              <h2 className="font-heading font-bold text-sm text-white tracking-wide">Lore y Memorias</h2>
              <span className="text-[10px] font-mono font-bold bg-gold/15 text-gold-light border border-gold/30 px-2 py-0.5 rounded-full">
                {notes.length}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {activeCount} activas · Modular por Lugar y Entidad
            </p>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition-colors cursor-pointer active:scale-95">
            <X size={18} />
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="px-4 py-2.5 border-b border-white/[0.06] bg-black/20 flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
          {CATEGORIES.map(cat => {
            const Icon = cat.icon
            const isSel = selectedCategory === cat.id
            const count = cat.id === 'all' ? notes.length : notes.filter(n => (n.category || 'general').toLowerCase() === cat.id).length
            return (
              <button
                key={cat.id}
                onClick={() => handleCategoryChange(cat.id)}
                className={`px-3 py-1 rounded-xl text-xs font-semibold shrink-0 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 border ${
                  isSel
                    ? 'bg-gold/15 text-gold-light border-gold/40 shadow-[0_0_12px_rgba(207,168,110,0.2)]'
                    : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.07] border-white/[0.06]'
                }`}
              >
                <Icon size={12} className={isSel ? 'text-gold-light' : cat.color} />
                <span>{cat.label}</span>
                <span className={`text-[10px] font-mono px-1 rounded ${isSel ? 'bg-black/30 text-gold-light' : 'bg-white/5 text-zinc-400'}`}>
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Search & Sort bar */}
        <div className="px-4 py-2 border-b border-white/5 bg-black/15 flex items-center gap-2">
          <Search size={13} className="text-zinc-400 shrink-0" />
          <input
            type="text"
            placeholder={
              selectedCategory === 'character' ? "Buscar personaje o recuerdo..." :
              selectedCategory === 'location' ? "Buscar lugar..." :
              selectedCategory === 'faction' ? "Buscar facción..." :
              "Buscar en lore y memorias..."
            }
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="bg-transparent text-xs text-white placeholder-zinc-400 focus:outline-none w-full"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="text-zinc-400 hover:text-white p-0.5">
              <X size={12} />
            </button>
          )}
          <button
            onClick={() => setSortMode(prev => prev === 'az' ? 'recent' : 'az')}
            className={`px-2 py-1 rounded text-xs flex items-center gap-1 border transition-all shrink-0 ${
              sortMode === 'az'
                ? 'bg-accent/20 border-accent/40 text-accent font-semibold shadow-glow-sm'
                : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white hover:bg-white/10'
            }`}
            title={sortMode === 'az' ? 'Orden actual: Alfabético (A-Z). Clic para ordenar por más recientes.' : 'Orden actual: Recientes primero. Clic para ordenar alfabéticamente (A-Z).'}
          >
            {sortMode === 'az' ? <ArrowDownAZ size={13} /> : <ArrowUpDown size={13} />}
            <span className="text-[10px] font-mono">{sortMode === 'az' ? 'A-Z' : 'Recientes'}</span>
          </button>
        </div>

        {/* Sub-pills for Entities (e.g. Blair, Alexis, etc.) */}
        {entitiesInCat.length > 1 && (
          <div className="px-4 py-1.5 border-b border-white/5 bg-black/10 flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
            <button
              onClick={() => setSelectedEntity('all')}
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 transition-colors ${
                selectedEntity === 'all'
                  ? 'bg-white/20 text-white font-semibold'
                  : 'bg-white/5 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Todos ({currentCategoryNotes.length})
            </button>
            {entitiesInCat.map(ent => {
              const isSel = selectedEntity === ent
              const count = currentCategoryNotes.filter(n => (n.entity_name || '').trim() === ent).length
              return (
                <button
                  key={ent}
                  onClick={() => setSelectedEntity(isSel ? 'all' : ent)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 transition-all flex items-center gap-1 ${
                    isSel
                      ? 'bg-accent/80 text-white font-semibold shadow-glow-sm'
                      : 'bg-white/5 text-zinc-400 hover:text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <span>{ent}</span>
                  <span className="opacity-70 text-[9px]">({count})</span>
                </button>
              )
            })}
          </div>
        )}

        {/* Notes list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
          {loading ? (
            <div className="text-center text-zinc-400 py-12 flex flex-col items-center gap-2">
              <span className="w-5 h-5 border-2 border-white/10 border-t-accent rounded-full animate-spin" />
              <span className="text-xs">Cargando lore modular...</span>
            </div>
          ) : sortedNotes.length === 0 ? (
            <div className="text-center text-zinc-400 py-12 px-4 border border-dashed border-white/[0.08] rounded-xl">
              <BookOpen size={28} className="mx-auto mb-2 text-zinc-400 opacity-60" />
              <p className="text-xs font-semibold text-zinc-400">Sin notas en esta categoría</p>
              <p className="text-[11px] mt-1 text-zinc-400">
                Añade notas sobre lugares (ej. Academia), facciones o reglas para que la IA las recuerde contextuales.
              </p>
            </div>
          ) : (
            sortedNotes.map(note => {
              const catObj = CATEGORIES.find(c => c.id === (note.category || 'general').toLowerCase()) || CATEGORIES[CATEGORIES.length - 1]
              const isExpanded = Boolean(expanded[note.id])
              return (
                <div
                  key={note.id}
                  className={`rounded-xl border transition-all duration-200 overflow-hidden ${
                    note.is_active
                      ? 'border-white/10 bg-[#161722] hover:border-white/20 shadow-sm'
                      : 'border-white/5 bg-black/30 opacity-50'
                  }`}
                >
                  {/* Note header */}
                  <div className="p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => toggleActive(note)}
                        className={`shrink-0 transition-colors p-1 rounded hover:bg-white/5 ${note.is_active ? 'text-accent' : 'text-zinc-400'}`}
                        title={note.is_active ? 'Desactivar de prompts' : 'Activar en prompts'}
                      >
                        {note.is_active ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>

                      {/* Title edit */}
                      {editing?.id === note.id && editing?.field === 'title' ? (
                        <input
                          autoFocus
                          className="flex-1 bg-black/50 border border-accent rounded px-2 py-0.5 text-xs text-white focus:outline-none"
                          value={editing.value}
                          onChange={e => setEditing(prev => ({ ...prev, value: e.target.value }))}
                          onBlur={() => saveEdit(note, 'title', editing.value)}
                          onKeyDown={e => e.key === 'Enter' && saveEdit(note, 'title', editing.value)}
                        />
                      ) : (
                        <span
                          className="flex-1 text-xs font-bold text-white cursor-pointer hover:text-accent truncate tracking-wide"
                          onClick={() => setEditing({ id: note.id, field: 'title', value: note.title })}
                          title="Click para editar título"
                        >
                          {note.title}
                        </span>
                      )}

                      <button
                        onClick={() => setExpanded(prev => ({ ...prev, [note.id]: !prev[note.id] }))}
                        className="text-zinc-400 hover:text-white p-1 rounded"
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                      <button
                        onClick={() => deleteNote(note.id)}
                        className="text-zinc-400 hover:text-rose-400 p-1 rounded transition-colors"
                        title="Eliminar nota"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    {/* Tag / Category line */}
                    <div className="flex items-center gap-2 text-[10px] pl-6">
                      <span className={`px-2 py-0.5 rounded-md border font-semibold flex items-center gap-1 ${catObj.bg} ${catObj.color}`}>
                        {note.category === 'location' && '📍 Lugar'}
                        {note.category === 'character' && '👥 Personaje'}
                        {note.category === 'faction' && '⚔️ Facción'}
                        {note.category === 'sourcebook' && '📖 Sourcebook'}
                        {(!note.category || note.category === 'general') && '📜 General'}
                      </span>
                      {note.entity_name && (
                        <span className="text-zinc-300 font-medium truncate max-w-[140px] bg-white/5 px-2 py-0.5 rounded border border-white/5">
                          {note.entity_name}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Expanded Edit Form */}
                  {isExpanded && (
                    <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-white/5 bg-black/20 animate-fade-in">
                      {/* Category & Entity Selector */}
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className="text-[10px] font-semibold text-zinc-400 block mb-1">Categoría</label>
                          <select
                            value={note.category || 'general'}
                            onChange={e => saveEdit(note, 'category', e.target.value)}
                            className="w-full bg-[#1a1b28] border border-white/10 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                          >
                            <option value="location">📍 Lugar / Ubicación</option>
                            <option value="character">👥 Personaje Clave</option>
                            <option value="faction">⚔️ Facción / Gremio</option>
                            <option value="sourcebook">📖 Sourcebook / Dinámicas</option>
                            <option value="general">📜 General / Regla</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-zinc-400 block mb-1">Nombre Entidad</label>
                          <input
                            type="text"
                            placeholder="Ej. Academia, Sergio..."
                            value={note.entity_name || ''}
                            onChange={e => {
                              const val = e.target.value
                              setNotes(prev => prev.map(n => n.id === note.id ? { ...n, entity_name: val } : n))
                            }}
                            onBlur={e => saveEdit(note, 'entity_name', e.target.value)}
                            className="w-full bg-[#1a1b28] border border-white/10 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Content textarea */}
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">Contenido de la Nota</label>
                        <textarea
                          className="w-full bg-[#1a1b28] border border-white/10 rounded-lg p-2.5 text-xs text-zinc-200 focus:outline-none focus:border-accent resize-none leading-relaxed"
                          rows={4}
                          value={note.content || ''}
                          placeholder="Escribe detalles clave que el narrador deba recordar sobre este lugar, facción o personaje..."
                          onChange={e => setNotes(prev => prev.map(n => n.id === note.id ? { ...n, content: e.target.value } : n))}
                          onBlur={e => saveEdit(note, 'content', e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* Footer with Add Note button */}
        <div className="p-4 border-t border-white/[0.08] bg-white/[0.02]">
          <button
            onClick={addNote}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-mono font-bold uppercase tracking-wider text-ink bg-gradient-to-r from-gold-bright via-gold to-gold-deep hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 transition-all cursor-pointer active:scale-95"
          >
            <Plus size={15} />
            <span>Añadir Nota de Lore {selectedCategory !== 'all' ? `(${selectedCategory})` : ''}</span>
          </button>
        </div>
      </div>
    </>
  )
}
