/**
 * WorldCastModal.jsx — Manage persistent NPC catalog associated with a World.
 * Characters created here form the world's permanent cast and are cloned into
 * any new story started in this world.
 */
import { useState, useEffect, useRef } from 'react'
import { X, Plus, Trash2, Users, Heart, Camera, Sparkles, Globe } from 'lucide-react'
import { api } from '../lib/api.js'
import { getAffinityInfo } from './CastManager.jsx'

const PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Crect width='80' height='80' fill='%231a1a2e'/%3E%3Ccircle cx='40' cy='30' r='16' fill='%232a2a45'/%3E%3Cellipse cx='40' cy='65' rx='24' ry='16' fill='%232a2a45'/%3E%3C/svg%3E"

import { useDialogA11y } from '../hooks/useDialogA11y.js'
export default function WorldCastModal({ world, isOpen, onClose, onWorldCastChanged }) {
  const { ref, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Elenco del mundo' })
  const [cast, setCast] = useState([])
  const [loading, setLoading] = useState(false)
  const [editingMember, setEditingMember] = useState(null)
  const [isCreating, setIsCreating] = useState(false)
  const [newMember, setNewMember] = useState({
    name: '',
    role: '',
    description: '',
    affinity_default: 0,
    avatar_path: '',
  })
  const fileInputRef = useRef(null)
  const editFileInputRef = useRef(null)

  useEffect(() => {
    if (isOpen && world?.id) {
      loadWorldCast()
    }
  }, [isOpen, world?.id])

  async function loadWorldCast() {
    setLoading(true)
    try {
      const data = await api.getWorldCast(world.id)
      setCast(data || [])
    } catch (err) {
      console.error('Error loading world cast:', err)
    } finally {
      setLoading(false)
    }
  }

  async function handleCreate(e) {
    e.preventDefault()
    if (!newMember.name.trim()) return
    try {
      const created = await api.createWorldCast(world.id, {
        name: newMember.name.trim(),
        role: newMember.role.trim(),
        description: newMember.description.trim(),
        affinity_default: parseInt(newMember.affinity_default) || 0,
        avatar_path: newMember.avatar_path || '',
        sort_order: cast.length + 1,
      })
      const updated = [...cast, created]
      setCast(updated)
      onWorldCastChanged?.(world.id, updated)
      setIsCreating(false)
      setNewMember({ name: '', role: '', description: '', affinity_default: 0, avatar_path: '' })
    } catch (err) {
      alert(`Error al añadir personaje: ${err.message}`)
    }
  }

  async function handleSaveEdit(e) {
    e.preventDefault()
    if (!editingMember || !editingMember.name.trim()) return
    try {
      const updated = await api.updateWorldCast(editingMember.id, {
        name: editingMember.name.trim(),
        role: editingMember.role.trim(),
        description: editingMember.description.trim(),
        affinity_default: parseInt(editingMember.affinity_default) || 0,
      })
      const newCast = cast.map(c => c.id === updated.id ? updated : c)
      setCast(newCast)
      onWorldCastChanged?.(world.id, newCast)
      setEditingMember(null)
    } catch (err) {
      alert(`Error al guardar cambios: ${err.message}`)
    }
  }

  async function handleDelete(id) {
    if (!confirm('¿Eliminar este personaje del elenco del mundo? Las partidas ya iniciadas conservarán su copia.')) return
    try {
      await api.deleteWorldCast(id)
      const updated = cast.filter(c => c.id !== id)
      setCast(updated)
      onWorldCastChanged?.(world.id, updated)
    } catch (err) {
      alert(`Error al eliminar: ${err.message}`)
    }
  }

  async function handleAvatarUpload(memberId, file) {
    if (!file) return
    try {
      const res = await api.uploadWorldCastAvatar(memberId, file)
      const updated = cast.map(c => c.id === memberId ? { ...c, avatar_path: res.avatar_path } : c)
      setCast(updated)
      if (editingMember?.id === memberId) {
        setEditingMember(prev => ({ ...prev, avatar_path: res.avatar_path }))
      }
      onWorldCastChanged?.(world.id, updated)
    } catch (err) {
      alert(`Error subiendo avatar: ${err.message}`)
    }
  }

  if (!isOpen || !world) return null

  return (
    <div ref={ref} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div 
        className="relative w-full max-w-2xl max-h-[88vh] bg-[#131424] border border-white/10 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-zinc-200 animate-scale-in"
        onClick={e => e.stopPropagation()}
      >
        {/* Ambient header glow */}
        <div className="absolute top-0 left-0 right-0 h-28 bg-gradient-to-b from-accent/15 via-rose-500/5 to-transparent pointer-events-none rounded-t-2xl" />

        {/* Modal Header */}
        <div className="relative flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent/20 border border-accent/30 flex items-center justify-center shadow-glow-sm">
              <Users size={18} className="text-accent" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-wide font-heading">Elenco de {world.name}</h2>
                <span className="text-[10px] font-mono font-bold bg-accent/15 text-accent border border-accent/25 px-2 py-0.5 rounded-full">
                  {cast.length} {cast.length === 1 ? 'NPC' : 'NPCs'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">Catálogo de personajes del mundo · Se heredan al iniciar partida</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isCreating && !editingMember && (
              <button
                onClick={() => setIsCreating(true)}
                className="btn-accent text-xs px-3 py-1.5 flex items-center gap-1.5 shadow-glow-sm"
              >
                <Plus size={14} /> Añadir NPC
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
          
          {/* Create form */}
          {isCreating && (
            <form onSubmit={handleCreate} className="bg-bg-elevated/90 border border-accent/30 rounded-xl p-4 space-y-3 animate-fade-in shadow-lg">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <span className="text-xs font-bold text-accent uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles size={13} /> Nuevo Personaje para este Mundo
                </span>
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Nombre *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Torvald Frostgard, Tabernero..."
                    value={newMember.name}
                    onChange={e => setNewMember(p => ({ ...p, name: e.target.value }))}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Rol o Título</label>
                  <input
                    type="text"
                    placeholder="Ej. Estudiante de Honor, Guardián..."
                    value={newMember.role}
                    onChange={e => setNewMember(p => ({ ...p, role: e.target.value }))}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Descripción y Personalidad</label>
                <textarea
                  rows={2}
                  placeholder="Personalidad, apariencia, relación inicial o secretos del personaje..."
                  value={newMember.description}
                  onChange={e => setNewMember(p => ({ ...p, description: e.target.value }))}
                  className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-accent resize-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-zinc-400">Afinidad Base con el Protagonista</label>
                  <span className="text-xs font-mono font-bold text-accent">{newMember.affinity_default} ({getAffinityInfo(newMember.affinity_default).badgeText})</span>
                </div>
                <input
                  type="range"
                  min="-100"
                  max="300"
                  step="5"
                  value={newMember.affinity_default}
                  onChange={e => setNewMember(p => ({ ...p, affinity_default: parseInt(e.target.value) }))}
                  className="w-full accent-accent cursor-pointer"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="px-3 py-1 rounded-lg text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-accent text-xs px-4 py-1.5 font-semibold"
                >
                  Guardar en el Elenco
                </button>
              </div>
            </form>
          )}

          {/* Edit form modal view */}
          {editingMember && (
            <form onSubmit={handleSaveEdit} className="bg-bg-elevated/90 border border-accent/40 rounded-xl p-4 space-y-3 animate-fade-in shadow-lg">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <span className="text-xs font-bold text-accent uppercase tracking-wider flex items-center gap-1.5">
                  ✏️ Editando: {editingMember.name}
                </span>
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cerrar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Nombre *</label>
                  <input
                    type="text"
                    required
                    value={editingMember.name}
                    onChange={e => setEditingMember(p => ({ ...p, name: e.target.value }))}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Rol</label>
                  <input
                    type="text"
                    value={editingMember.role || ''}
                    onChange={e => setEditingMember(p => ({ ...p, role: e.target.value }))}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Descripción</label>
                <textarea
                  rows={2}
                  value={editingMember.description || ''}
                  onChange={e => setEditingMember(p => ({ ...p, description: e.target.value }))}
                  className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-accent resize-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-zinc-400">Afinidad Base</label>
                  <span className="text-xs font-mono font-bold text-accent">{editingMember.affinity_default ?? 0} ({getAffinityInfo(editingMember.affinity_default ?? 0).badgeText})</span>
                </div>
                <input
                  type="range"
                  min="-100"
                  max="300"
                  step="5"
                  value={editingMember.affinity_default ?? 0}
                  onChange={e => setEditingMember(p => ({ ...p, affinity_default: parseInt(e.target.value) }))}
                  className="w-full accent-accent cursor-pointer"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-3 py-1 rounded-lg text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-accent text-xs px-4 py-1.5 font-semibold"
                >
                  Actualizar Personaje
                </button>
              </div>
            </form>
          )}

          {/* Cast list */}
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400">
              <span className="w-5 h-5 border-2 border-white/10 border-t-accent rounded-full animate-spin" />
              <span className="text-xs">Cargando elenco del mundo...</span>
            </div>
          ) : cast.length === 0 ? (
            <div className="py-12 text-center text-zinc-400 border border-dashed border-white/[0.08] rounded-xl p-6">
              <Users size={32} className="mx-auto mb-2 text-zinc-400 opacity-60" />
              <p className="text-sm font-semibold text-zinc-400">Aún no hay personajes en el elenco de {world.name}</p>
              <p className="text-xs mt-1 text-zinc-400">
                Añade rivales, mentores, aliados o comerciantes para enriquecer las historias de este mundo.
              </p>
              <button
                onClick={() => setIsCreating(true)}
                className="btn-accent text-xs px-3 py-1.5 mt-4 inline-flex items-center gap-1.5"
              >
                <Plus size={14} /> Crear primer personaje
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {cast.map(member => {
                const affInfo = getAffinityInfo(member.affinity_default)
                return (
                  <div
                    key={member.id}
                    className="group relative bg-[#171824] hover:bg-[#1c1e2e] border border-white/5 hover:border-white/15 rounded-xl p-3.5 flex flex-col justify-between transition-all shadow-sm"
                  >
                    <div>
                      <div className="flex items-start gap-3 mb-2.5">
                        {/* Avatar */}
                        <div className="relative shrink-0">
                          <img
                            src={member.avatar_path || PLACEHOLDER}
                            alt={member.name}
                            className="w-12 h-12 rounded-xl object-cover bg-black/40 border border-white/10"
                          />
                          <label className="absolute -bottom-1 -right-1 p-1 bg-black/80 hover:bg-accent text-white rounded-md cursor-pointer transition-colors shadow-sm">
                            <Camera size={10} />
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={e => e.target.files?.[0] && handleAvatarUpload(member.id, e.target.files[0])}
                            />
                          </label>
                        </div>

                        {/* Name & Role */}
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-white text-sm truncate">{member.name}</h4>
                          <p className="text-[11px] text-accent/80 font-medium truncate">{member.role || 'Sin rol definido'}</p>
                          <span className={`inline-block mt-1 text-[10px] font-mono px-1.5 py-0.5 rounded border ${affInfo.badgeBg} ${affInfo.color}`}>
                            {affInfo.icon} Afinidad base: {member.affinity_default > 0 ? `+${member.affinity_default}` : member.affinity_default}
                          </span>
                        </div>
                      </div>

                      {/* Description */}
                      <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                        {member.description || 'Sin descripción'}
                      </p>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-end gap-2 mt-3 pt-2 border-t border-white/5">
                      <button
                        onClick={() => setEditingMember(member)}
                        className="text-[11px] text-zinc-400 hover:text-accent font-medium px-2 py-0.5 rounded hover:bg-white/5 transition-colors"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => handleDelete(member.id)}
                        className="text-[11px] text-zinc-400 hover:text-rose-400 px-2 py-0.5 rounded hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/[0.08] bg-black/20 flex items-center justify-between text-xs text-zinc-400">
          <span>💡 Puedes seguir añadiendo y editando personajes en cualquier momento.</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold transition-colors"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  )
}
