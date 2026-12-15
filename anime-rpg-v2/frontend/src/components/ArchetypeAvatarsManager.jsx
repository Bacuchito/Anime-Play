import React, { useState, useRef } from 'react'
import { Plus, Trash2, Upload, Sparkles, Image as ImageIcon, Link as LinkIcon, Camera, X } from 'lucide-react'
import { api } from '../lib/api.js'

/**
 * Single Archetype Item Card
 */
function ArchetypeItem({
  archetype = {},
  onUpdate,
  onDelete,
}) {
  const fileInputRef = useRef(null)
  const maleFileRef = useRef(null)
  const femaleFileRef = useRef(null)
  const [isUploading, setIsUploading] = useState(false)
  const [showGenderSplit, setShowGenderSplit] = useState(() => 
    Boolean(archetype.image_male_url || archetype.image_female_url)
  )
  const [showUrlInput, setShowUrlInput] = useState(false)

  const handleUpload = async (file, field = 'image_url') => {
    if (!file) return
    setIsUploading(true)
    try {
      const res = await api.uploadWorldImage(file)
      if (res?.image_url) {
        onUpdate({
          ...archetype,
          [field]: res.image_url,
          // If uploading general photo and male is empty, sync
          ...(field === 'image_url' && !archetype.image_male_url ? { image_male_url: res.image_url } : {})
        })
      }
    } catch (err) {
      console.error('Error subiendo foto de arquetipo:', err)
      alert(`Error al subir imagen: ${err.message}`)
    } finally {
      setIsUploading(false)
    }
  }

  const hasAnyImg = Boolean(archetype.image_url || archetype.image_male_url || archetype.image_female_url)
  const previewImg = archetype.image_url || archetype.image_male_url || archetype.image_female_url

  return (
    <div className="p-3.5 rounded-xl border border-white/10 bg-bg-card/80 hover:border-white/20 transition-all space-y-3">
      {/* Header: Name + Gender Split Toggle + Delete */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1">
          <input
            type="text"
            placeholder="Nombre del arquetipo, rol o raza (ej. Bandido, Mercader, Elfo, Humano...)"
            value={archetype.name || ''}
            onChange={(e) => {
              const name = e.target.value
              onUpdate({
                ...archetype,
                name,
                keywords: name.toLowerCase().trim()
              })
            }}
            className="w-full bg-bg-elevated border border-bg-border rounded-lg px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-accent"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowGenderSplit(!showGenderSplit)}
            className={`text-[10px] px-2.5 py-1 rounded-lg border transition-all cursor-pointer font-medium ${
              showGenderSplit
                ? 'bg-accent/20 border-accent text-accent'
                : 'bg-white/5 border-white/10 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Dividir en foto de hombre y mujer"
          >
            {showGenderSplit ? '♂ ♀ 2 Fotos' : '1 Foto'}
          </button>

          <button
            type="button"
            onClick={onDelete}
            className="text-zinc-400 hover:text-rose-400 p-1.5 rounded-lg hover:bg-rose-500/10 transition-colors cursor-pointer"
            title="Eliminar este arquetipo"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Mode 1: Single General Photo */}
      {!showGenderSplit ? (
        <div className="flex items-center gap-3 bg-white/[0.02] p-2.5 rounded-lg border border-white/5">
          {hasAnyImg ? (
            <div className="relative group w-14 h-14 rounded-lg overflow-hidden border border-white/20 shrink-0 shadow">
              <img
                src={previewImg}
                alt={archetype.name}
                className="w-full h-full object-cover object-top"
                onError={(e) => { e.currentTarget.style.display = 'none' }}
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer text-white"
                title="Cambiar foto"
              >
                <Upload size={14} />
              </div>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-14 h-14 rounded-lg border border-dashed border-white/20 hover:border-accent/50 bg-white/5 flex flex-col items-center justify-center cursor-pointer text-zinc-400 hover:text-accent transition-colors shrink-0"
              title="Subir foto genérica"
            >
              <Camera size={16} />
              <span className="text-[8px] font-semibold mt-0.5">Subir</span>
            </div>
          )}

          <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-zinc-300">
                {hasAnyImg ? 'Foto asignada' : 'Sin foto asignada'}
              </span>
              {hasAnyImg && (
                <button
                  type="button"
                  onClick={() => onUpdate({ ...archetype, image_url: '', image_male_url: '', image_female_url: '' })}
                  className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                >
                  Quitar foto
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="text-[10px] bg-accent/20 hover:bg-accent/30 text-accent font-semibold px-2.5 py-1 rounded-md border border-accent/30 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Upload size={11} />
                <span>{isUploading ? 'Subiendo...' : hasAnyImg ? 'Cambiar foto' : 'Subir archivo'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowUrlInput(!showUrlInput)}
                className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <LinkIcon size={10} /> {showUrlInput ? 'Ocultar URL' : 'Pegar URL'}
              </button>
            </div>

            {showUrlInput && (
              <input
                type="text"
                placeholder="https://... o /uploads/..."
                value={archetype.image_url || ''}
                onChange={(e) => onUpdate({ ...archetype, image_url: e.target.value })}
                className="w-full bg-bg-elevated border border-bg-border rounded px-2 py-1 text-[10px] text-text-primary focus:outline-none focus:border-accent font-mono mt-1"
              />
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleUpload(e.target.files?.[0], 'image_url')}
          />
        </div>
      ) : (
        /* Mode 2: Separate Male and Female Variants */
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white/[0.02] p-2.5 rounded-lg border border-white/5">
          {/* Male Slot */}
          <div className="flex items-center gap-2.5 bg-black/30 p-2 rounded-lg border border-white/5">
            {archetype.image_male_url ? (
              <div className="relative group w-12 h-12 rounded-lg overflow-hidden border border-white/20 shrink-0">
                <img
                  src={archetype.image_male_url}
                  alt="Hombre"
                  className="w-full h-full object-cover object-top"
                  onError={(e) => { e.currentTarget.style.display = 'none' }}
                />
                <div
                  onClick={() => maleFileRef.current?.click()}
                  className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer text-white"
                  title="Cambiar foto masculina"
                >
                  <Upload size={12} />
                </div>
              </div>
            ) : (
              <div
                onClick={() => maleFileRef.current?.click()}
                className="w-12 h-12 rounded-lg border border-dashed border-white/20 hover:border-accent/50 bg-white/5 flex flex-col items-center justify-center cursor-pointer text-zinc-400 hover:text-accent transition-colors shrink-0"
              >
                <Camera size={14} />
                <span className="text-[8px] font-semibold">♂ Foto</span>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <span className="text-[10px] font-bold text-zinc-300 block">♂ Variante Masculina</span>
              <div className="flex items-center gap-2 mt-0.5">
                <button
                  type="button"
                  onClick={() => maleFileRef.current?.click()}
                  disabled={isUploading}
                  className="text-[9px] text-accent hover:underline cursor-pointer"
                >
                  {archetype.image_male_url ? 'Cambiar foto' : 'Subir archivo'}
                </button>
                {archetype.image_male_url && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ ...archetype, image_male_url: '' })}
                    className="text-[9px] text-rose-400 hover:underline cursor-pointer"
                  >
                    Quitar
                  </button>
                )}
              </div>
            </div>
            <input
              ref={maleFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleUpload(e.target.files?.[0], 'image_male_url')}
            />
          </div>

          {/* Female Slot */}
          <div className="flex items-center gap-2.5 bg-black/30 p-2 rounded-lg border border-white/5">
            {archetype.image_female_url ? (
              <div className="relative group w-12 h-12 rounded-lg overflow-hidden border border-white/20 shrink-0">
                <img
                  src={archetype.image_female_url}
                  alt="Mujer"
                  className="w-full h-full object-cover object-top"
                  onError={(e) => { e.currentTarget.style.display = 'none' }}
                />
                <div
                  onClick={() => femaleFileRef.current?.click()}
                  className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer text-white"
                  title="Cambiar foto femenina"
                >
                  <Upload size={12} />
                </div>
              </div>
            ) : (
              <div
                onClick={() => femaleFileRef.current?.click()}
                className="w-12 h-12 rounded-lg border border-dashed border-white/20 hover:border-rose-400/50 bg-white/5 flex flex-col items-center justify-center cursor-pointer text-zinc-400 hover:text-rose-400 transition-colors shrink-0"
              >
                <Camera size={14} />
                <span className="text-[8px] font-semibold">♀ Foto</span>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <span className="text-[10px] font-bold text-zinc-300 block">♀ Variante Femenina</span>
              <div className="flex items-center gap-2 mt-0.5">
                <button
                  type="button"
                  onClick={() => femaleFileRef.current?.click()}
                  disabled={isUploading}
                  className="text-[9px] text-rose-400 hover:underline cursor-pointer"
                >
                  {archetype.image_female_url ? 'Cambiar foto' : 'Subir archivo'}
                </button>
                {archetype.image_female_url && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ ...archetype, image_female_url: '' })}
                    className="text-[9px] text-rose-400 hover:underline cursor-pointer"
                  >
                    Quitar
                  </button>
                )}
              </div>
            </div>
            <input
              ref={femaleFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleUpload(e.target.files?.[0], 'image_female_url')}
            />
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * ArchetypeAvatarsManager
 * Independent manager for generic character / NPC archetype illustrations.
 * Never pollutes territorial faction balance of power.
 */
export default function ArchetypeAvatarsManager({ archetypes = [], onChange }) {
  // Normalize input: can be array or { list: [] }
  const archList = Array.isArray(archetypes)
    ? archetypes
    : Array.isArray(archetypes?.list)
      ? archetypes.list
      : []

  const handleUpdateItem = (index, updatedItem) => {
    const nextList = [...archList]
    nextList[index] = updatedItem
    onChange(nextList)
  }

  const handleDeleteItem = (index) => {
    const nextList = archList.filter((_, i) => i !== index)
    onChange(nextList)
  }

  const handleAddItem = (suggestedName = '') => {
    const newName = suggestedName || `Nuevo Arquetipo ${archList.length + 1}`
    const newItem = {
      id: `arch_${Date.now()}`,
      name: newName,
      keywords: newName.toLowerCase().trim(),
      image_url: '',
      image_male_url: '',
      image_female_url: '',
    }
    onChange([...archList, newItem])
  }

  return (
    <div className="space-y-3">
      {/* Helper text explaining separation from balance of power */}
      <div className="text-[11px] text-zinc-400 leading-relaxed bg-white/[0.02] p-2.5 rounded-xl border border-white/5 space-y-1">
        <p>
          Configura fotos para cualquier grupo, raza, profesión o clase cuando hablen en el chat (ej. <strong>Humanos, Elfos, Demonios, Bandidos, Mercaderes, Guardias, Soldados, Slifer Red</strong>).
        </p>
        <p className="text-zinc-400 text-[10px]">
          ✨ Estas imágenes <strong>NO alteran el balance de poder</strong> territorial del mundo; son puramente visuales para enriquecer los diálogos.
        </p>
      </div>

      {/* Item List */}
      <div className="space-y-2.5">
        {archList.map((item, idx) => (
          <ArchetypeItem
            key={item.id || idx}
            archetype={item}
            onUpdate={(updated) => handleUpdateItem(idx, updated)}
            onDelete={() => handleDeleteItem(idx)}
          />
        ))}

        {archList.length === 0 && (
          <div className="p-4 rounded-xl border border-dashed border-white/10 text-center text-xs text-zinc-400">
            No hay arquetipos o roles configurados todavía. Haz clic abajo para añadir el primero.
          </div>
        )}

        {/* Add Archetype Button */}
        <button
          type="button"
          onClick={() => handleAddItem()}
          className="w-full py-2.5 rounded-xl border border-dashed border-accent/40 hover:border-accent hover:bg-accent/5 text-accent text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer mt-2"
        >
          <Plus size={14} />
          <span>Añadir Arquetipo o Rol (Bandido, Mercader, Raza...)</span>
        </button>
      </div>
    </div>
  )
}
