/**
 * CharacterSheetSidebar.jsx — RPG Skills & Status Panel (OOC.ai style)
 * Displays on the right side of the conversation flow.
 * Renders Tier, Affiliation, Title, Status, Skills with ranks & XP progress bars,
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { 
  Sparkles, Copy, Check, Plus, Edit2, Trash2, X, RotateCcw,
  ChevronRight, ChevronLeft, Shield, Sword, Swords, Wand2, Star, BookOpen, 
  Briefcase, Heart, Flame, Coins, Compass, Zap, Brain, Target, Award, Crown,
  Eye, Activity, Dumbbell, User
} from 'lucide-react'
import clsx from 'clsx'
import { api } from '../lib/api.js'
import { hasActiveTrackerModules, TrackerEditModal, AnimatedNumber, AnimatedText } from './TrackerCard.jsx'

const CATEGORY_ICONS = {
  Magic: { icon: Wand2, label: 'Magia', color: 'text-rose-400', bg: 'bg-rose-500/15 border-rose-500/30' },
  Martial: { icon: Swords, label: 'Marcial', color: 'text-amber-400', bg: 'bg-amber-500/15 border-amber-500/30' },
  Soul: { icon: Star, label: 'Alma', color: 'text-accent', bg: 'bg-accent/15 border-accent/30' },
  Knowledge: { icon: Brain, label: 'Conocimiento', color: 'text-sky-400', bg: 'bg-sky-500/15 border-sky-500/30' },
  Life: { icon: Heart, label: 'Vital', color: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/30' },
}

const SLOT_CONFIG = [
  { id: 'helmet', label: 'Casco', icon: '🪖' },
  { id: 'chest', label: 'Pechera', icon: '🛡️' },
  { id: 'legs', label: 'Pantalones', icon: '👖' },
  { id: 'hands', label: 'Guantes', icon: '🧤' },
  { id: 'feet', label: 'Botas', icon: '👢' },
  { id: 'weapon', label: 'Arma', icon: '⚔️' },
  { id: 'offhand', label: 'Secundaria', icon: '🛡' },
  { id: 'accessory_1', label: 'Accesorio 1', icon: '💍' },
  { id: 'accessory_2', label: 'Accesorio 2', icon: '📿' },
]

function parseInventory(invStr) {
  if (!invStr || !invStr.trim()) return []
  const rawTokens = invStr.split(/[,;\n]+/).map(t => t.trim()).filter(Boolean)
  const itemsMap = new Map()

  for (const raw of rawTokens) {
    let name = raw
    let count = 1

    const matchPost = raw.match(/^(.*?)\s*[xX*]\s*(\d+)$/)
    const matchPre = raw.match(/^(\d+)\s*[xX*]\s*(.*?)$/)

    if (matchPost) {
      name = matchPost[1].trim()
      count = parseInt(matchPost[2], 10) || 1
    } else if (matchPre) {
      count = parseInt(matchPre[1], 10) || 1
      name = matchPre[2].trim()
    }

    if (!name) continue
    const lower = name.toLowerCase()
    if (itemsMap.has(lower)) {
      const existing = itemsMap.get(lower)
      existing.count += count
    } else {
      itemsMap.set(lower, { name, count })
    }
  }
  return Array.from(itemsMap.values())
}

export function getRankBadgeConfig(rank) {
  const r = (rank || 'F').toUpperCase().trim()
  if (r.startsWith('SSS') || r === 'EX') {
    return {
      badgeClass: 'bg-gradient-to-r from-accent/35 to-gold-light/30 text-white border border-gold-light/70 shadow-[0_0_14px_rgba(226,184,104,0.4)]',
      progressGrad: 'from-accent via-gold-light to-white',
      glow: 'rgba(245, 223, 184, 0.5)',
      textAccent: 'text-gold-light',
    }
  }
  if (r.startsWith('SS') || r.startsWith('S')) {
    return {
      badgeClass: 'bg-amber-500/20 text-gold-pale border border-amber-400/50 shadow-[0_0_12px_rgba(251,191,36,0.35)]',
      progressGrad: 'from-amber-600 via-accent to-[#fef08a]',
      glow: 'rgba(251, 191, 36, 0.35)',
      textAccent: 'text-amber-300',
    }
  }
  if (r.startsWith('A')) {
    return {
      badgeClass: 'bg-gold/20 text-gold-pale border border-gold/50 shadow-[0_0_10px_rgba(207,168,110,0.25)]',
      progressGrad: 'from-gold-deep via-gold to-gold-light',
      glow: 'rgba(207, 168, 110, 0.3)',
      textAccent: 'text-gold-light',
    }
  }
  if (r.startsWith('B')) {
    return {
      badgeClass: 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/35 shadow-[0_0_8px_rgba(52,211,153,0.2)]',
      progressGrad: 'from-emerald-700 via-emerald-500 to-teal-300',
      glow: 'rgba(52, 211, 153, 0.25)',
      textAccent: 'text-emerald-300',
    }
  }
  if (r.startsWith('C')) {
    return {
      badgeClass: 'bg-amber-800/20 text-amber-200 border border-amber-600/35',
      progressGrad: 'from-amber-800 via-amber-600 to-yellow-400',
      glow: 'rgba(217, 119, 6, 0.2)',
      textAccent: 'text-amber-300',
    }
  }
  if (r.startsWith('D')) {
    return {
      badgeClass: 'bg-slate-700/30 text-slate-300 border border-slate-600/30',
      progressGrad: 'from-slate-700 to-slate-400',
      glow: 'rgba(148, 163, 184, 0.15)',
      textAccent: 'text-slate-300',
    }
  }
  return {
    badgeClass: 'bg-zinc-800/80 text-zinc-400 border border-zinc-700/30',
    progressGrad: 'from-zinc-700 to-zinc-500',
    glow: 'rgba(161, 161, 170, 0.1)',
    textAccent: 'text-zinc-400',
  }
}

export function getRankBadgeStyle(rank) {
  return getRankBadgeConfig(rank).badgeClass
}

export function getSkillIcon(name = '', category = '') {
  const n = (name || '').toLowerCase()
  const c = (category || '').toLowerCase()
  if (n.includes('boxeo') || n.includes('cuerpo') || n.includes('combate') || n.includes('marcial') || n.includes('espada') || n.includes('golpe') || n.includes('lucha')) {
    return { Icon: Swords, color: 'text-amber-400', bg: 'bg-amber-500/15 border-amber-500/30' }
  }
  if (n.includes('deducci') || n.includes('forense') || n.includes('análisis') || n.includes('analisis') || n.includes('mente') || n.includes('táctico') || n.includes('tactico')) {
    return { Icon: Brain, color: 'text-cyan-400', bg: 'bg-cyan-500/15 border-cyan-500/30' }
  }
  if (n.includes('canto') || n.includes('presencia') || n.includes('escénica') || n.includes('escenica') || n.includes('voz') || n.includes('música') || n.includes('arte') || n.includes('baile')) {
    return { Icon: Sparkles, color: 'text-purple-400', bg: 'bg-purple-500/15 border-purple-500/30' }
  }
  if (n.includes('evasión') || n.includes('evasion') || n.includes('reflejo') || n.includes('velocidad') || n.includes('sigilo') || n.includes('agilidad') || n.includes('sombra')) {
    return { Icon: Zap, color: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/30' }
  }
  if (n.includes('magia') || n.includes('arcano') || n.includes('fuego') || n.includes('hielo') || n.includes('hechizo') || n.includes('rayo')) {
    return { Icon: Wand2, color: 'text-rose-400', bg: 'bg-rose-500/15 border-rose-500/30' }
  }
  if (c.includes('magic')) return { Icon: Wand2, color: 'text-rose-400', bg: 'bg-rose-500/15 border-rose-500/30' }
  if (c.includes('martial')) return { Icon: Swords, color: 'text-amber-400', bg: 'bg-amber-500/15 border-amber-500/30' }
  if (c.includes('knowledge')) return { Icon: BookOpen, color: 'text-sky-400', bg: 'bg-sky-500/15 border-sky-500/30' }
  if (c.includes('life')) return { Icon: Heart, color: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/30' }
  if (c.includes('soul')) return { Icon: Star, color: 'text-accent', bg: 'bg-accent/15 border-accent/30' }
  return { Icon: Target, color: 'text-amber-300', bg: 'bg-amber-500/10 border-amber-500/20' }
}

export function getStatIcon(name = '') {
  const n = (name || '').toLowerCase()
  if (n.includes('fuerza') || n.includes('combate') || n.includes('poder') || n.includes('físic')) {
    return { Icon: Flame, color: 'text-rose-400', bg: 'bg-rose-500/15 border-rose-500/30' }
  }
  if (n.includes('agilidad') || n.includes('reflejo') || n.includes('destreza') || n.includes('velocidad')) {
    return { Icon: Zap, color: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/30' }
  }
  if (n.includes('inteligencia') || n.includes('percepción') || n.includes('percepcion') || n.includes('mente') || n.includes('sabiduría')) {
    return { Icon: Brain, color: 'text-sky-400', bg: 'bg-sky-500/15 border-sky-500/30' }
  }
  if (n.includes('carisma') || n.includes('presencia') || n.includes('liderazgo') || n.includes('voluntad')) {
    return { Icon: Crown, color: 'text-amber-300', bg: 'bg-amber-500/15 border-amber-500/30' }
  }
  if (n.includes('vitalidad') || n.includes('constitución') || n.includes('resistencia') || n.includes('salud')) {
    return { Icon: Heart, color: 'text-red-400', bg: 'bg-red-500/15 border-red-500/30' }
  }
  return { Icon: Activity, color: 'text-accent', bg: 'bg-accent/15 border-accent/30' }
}

import { useDialogA11y } from '../hooks/useDialogA11y.js'

function CharacterSheetSidebar({ 
  conversationId, 
  isOpen, 
  onClose,
  latestUpdates = null,
  tracker = null,
  onUpdateTracker = null,
  onRefreshTracker = null,
  worldInfo = null,
}) {
  const [sheetData, setSheetData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  
  // Modals for editing / adding
  const [editingSkill, setEditingSkill] = useState(null)
  const [editingAttr, setEditingAttr] = useState(null)
  const [showAddSkill, setShowAddSkill] = useState(false)
  const [showAddAttr, setShowAddAttr] = useState(false)
  const [showEditSheet, setShowEditSheet] = useState(false)
  const [showTrackerModal, setShowTrackerModal] = useState(false)
  
  // Form states
  const [newSkillName, setNewSkillName] = useState('')
  const [newSkillRank, setNewSkillRank] = useState('F+')
  const [newSkillXp, setNewSkillXp] = useState(0)
  const [newSkillCat, setNewSkillCat] = useState('Martial')

  const [newAttrName, setNewAttrName] = useState('')
  const [newAttrRank, setNewAttrRank] = useState('F')
  const [newAttrXp, setNewAttrXp] = useState(0)

  const [editTier, setEditTier] = useState('Beginner')
  const [editAffiliation, setEditAffiliation] = useState('Ninguna')
  const [editInventory, setEditInventory] = useState('')
  const [editTitle, setEditTitle] = useState('')
  const [editStatus, setEditStatus] = useState('')

  // Equipment state
  const [equipment, setEquipment] = useState({})
  const [editingSlot, setEditingSlot] = useState(null)

  // Los modales internos de la ficha comparten un unico comportamiento de
  // dialogo modal. La bandera se deriva porque el componente no recibe un
  // isOpen propio para ellos.
  const childModalOpen = Boolean(
    editingSkill || editingAttr || showAddSkill || showAddAttr ||
    showEditSheet || showTrackerModal || editingSlot
  )
  const closeChildModals = useCallback(() => {
    setEditingSkill(null)
    setEditingAttr(null)
    setShowAddSkill(false)
    setShowAddAttr(false)
    setShowEditSheet(false)
    setShowTrackerModal(false)
    setEditingSlot(null)
  }, [])
  const { ref: dialogRef, dialogProps } = useDialogA11y(childModalOpen, closeChildModals, { label: 'Editor de ficha' })
  const [slotForm, setSlotForm] = useState({
    item_name: '',
    item_rank: 'F',
    item_rarity: 1,
    item_element: 'Neutral'
  })
  const [equipmentCollapsed, setEquipmentCollapsed] = useState(false)

  // Inventory notice state
  const [invNotice, setInvNotice] = useState(null)
  const inventoryItems = useMemo(() => parseInventory(sheetData?.sheet?.inventory), [sheetData?.sheet?.inventory])

  function showNotice(msg) {
    setInvNotice(msg)
    setTimeout(() => setInvNotice(null), 4000)
  }

  useEffect(() => {
    if (conversationId) {
      loadSheet()
    }
  }, [conversationId])

  // Re-fetch or highlight when AI awards XP or new skills
  useEffect(() => {
    if (latestUpdates && conversationId) {
      loadSheet()
    }
  }, [latestUpdates])

  async function loadSheet() {
    try {
      setLoading(true)
      const data = await api.getSheet(conversationId)
      setSheetData(data)
      if (data?.equipment) {
        setEquipment(data.equipment)
      }
      if (data?.sheet) {
        setEditTier(data.sheet.tier || 'Beginner')
        setEditAffiliation(data.sheet.affiliation || 'Ninguna')
        setEditInventory(data.sheet.inventory || '')
        setEditTitle(data.sheet.title || '')
        setEditStatus(data.sheet.status || '')
      }
    } catch (err) {
      console.error("Error loading character sheet:", err)
    } finally {
      setLoading(false)
    }
  }

  function openEquipModal(slotId) {
    const item = equipment?.[slotId]
    if (item && item.item_name) {
      setSlotForm({
        item_name: item.item_name || '',
        item_rank: item.item_rank || 'F',
        item_rarity: item.item_rarity || 1,
        item_element: item.item_element || 'Neutral',
      })
    } else {
      setSlotForm({
        item_name: '',
        item_rank: 'F',
        item_rarity: 1,
        item_element: 'Neutral',
      })
    }
    setEditingSlot(slotId)
  }

  async function handleEquip(e) {
    e.preventDefault()
    if (!editingSlot || !slotForm.item_name.trim()) return
    try {
      const trimmed = slotForm.item_name.trim()
      const isInInv = inventoryItems.some(it => it.name.toLowerCase() === trimmed.toLowerCase())
      let res
      if (isInInv) {
        res = await api.equipFromInventory(conversationId, {
          slot: editingSlot,
          item_name: trimmed,
          item_rank: slotForm.item_rank,
          item_rarity: parseInt(slotForm.item_rarity) || 1,
          item_element: slotForm.item_element,
        })
        showNotice(`⚔️ Equipaste [${trimmed}] desde tu mochila`)
      } else {
        res = await api.equipItem(conversationId, {
          slot: editingSlot,
          item_name: trimmed,
          item_rank: slotForm.item_rank,
          item_rarity: parseInt(slotForm.item_rarity) || 1,
          item_element: slotForm.item_element,
        })
      }
      if (res?.slots) {
        setEquipment(res.slots)
      }
      await loadSheet()
      setEditingSlot(null)
    } catch (err) {
      console.error("Error equipping item:", err)
    }
  }

  async function handleUnequip(slotId) {
    try {
      const res = await api.unequipItem(conversationId, slotId, true)
      showNotice(`🎒 Objeto devuelto a la mochila`)
      if (res?.slots) {
        setEquipment(res.slots)
      }
      await loadSheet()
      setEditingSlot(null)
    } catch (err) {
      console.error("Error unequipping item:", err)
    }
  }

  async function handleDiscardItem(itemName, count = 1) {
    if (!confirm(`¿Deseas tirar ${itemName} de tu mochila?`)) return
    try {
      await api.discardInventoryItem(conversationId, { item_name: itemName, count })
      showNotice(`🗑️ Tiraste ${itemName}`)
      await loadSheet()
    } catch (err) {
      console.error("Error discarding item:", err)
    }
  }

  async function handleSellItem(itemName, count = 1) {
    try {
      const res = await api.sellInventoryItem(conversationId, { item_name: itemName, count })
      showNotice(`💰 Vendiste ${itemName} por +${res.crystals_earned || 0} 💎 Cristales`)
      await loadSheet()
    } catch (err) {
      console.error("Error selling item:", err)
    }
  }

  // Copy full text formatted exactly as OOC.ai
  function handleCopyText() {
    if (!sheetData) return
    const { sheet, skills, attributes } = sheetData
    const eqLines = SLOT_CONFIG.map(sc => {
      const it = equipment?.[sc.id]
      return it && it.item_name ? `- ${sc.label}: ${it.item_name} (${it.item_rank})` : null
    }).filter(Boolean)

    const lines = [
      'INFO',
      `Tier: ${sheet.tier || 'Beginner'} | Affiliation: ${sheet.affiliation || 'Ninguna'}`,
      '--------',
      `Title: ${sheet.title || 'Ninguno'} | Status: ${sheet.status || 'Normal 🟢'}`,
      '--------',
      `Skills: [${skills.length > 0 ? skills.map(s => `${s.name} ${s.rank}[${s.xp}/100]`).join(', ') : 'Ninguna'}]`,
      '--------',
      'Stats:[F-SSS; growth gauge 100 max; training↑; talent affects growth]',
      ...attributes.map(a => `- ${a.name}: ${a.rank}[${a.xp}/100]`),
      ...(eqLines.length > 0 ? ['--------', 'Equipamiento:', ...eqLines] : []),
      '--------',
      '🔮[Magic] | ⚔️[Martial] | ⭐[Soul] | 📘[Knowledge]',
      '--------',
      `Condition: ${sheet.condition || 'Normal'}`,
      `💼: [${sheet.inventory || 'Ninguno'}]`
    ]
    navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function handleAddSkill(e) {
    e.preventDefault()
    if (!newSkillName.trim()) return
    try {
      await api.createSkill(conversationId, {
        name: newSkillName.trim(),
        rank: newSkillRank,
        xp: parseInt(newSkillXp) || 0,
        category: newSkillCat,
      })
      setNewSkillName('')
      setNewSkillXp(0)
      setShowAddSkill(false)
      loadSheet()
    } catch (err) {
      console.error("Error creating skill:", err)
    }
  }

  async function handleUpdateSkill(e) {
    e.preventDefault()
    if (!editingSkill) return
    try {
      await api.updateSkill(editingSkill.id, {
        name: editingSkill.name,
        rank: editingSkill.rank,
        xp: parseInt(editingSkill.xp) || 0,
        category: editingSkill.category,
      })
      setEditingSkill(null)
      loadSheet()
    } catch (err) {
      console.error("Error updating skill:", err)
    }
  }

  async function handleDeleteSkill(id) {
    if (!confirm('¿Eliminar esta habilidad?')) return
    try {
      await api.deleteSkill(id)
      setEditingSkill(null)
      loadSheet()
    } catch (err) {
      console.error("Error deleting skill:", err)
    }
  }

  async function handleUpdateAttribute(e) {
    e.preventDefault()
    if (!editingAttr) return
    try {
      await api.updateAttribute(editingAttr.id, {
        name: editingAttr.name.trim(),
        rank: editingAttr.rank,
        xp: parseInt(editingAttr.xp) || 0,
      })
      setEditingAttr(null)
      loadSheet()
    } catch (err) {
      console.error("Error updating attribute:", err)
    }
  }

  async function handleDeleteAttribute(id) {
    if (!confirm('¿Eliminar este atributo de la ficha del personaje?')) return
    try {
      await api.deleteAttribute(id)
      setEditingAttr(null)
      loadSheet()
    } catch (err) {
      console.error("Error deleting attribute:", err)
    }
  }

  async function handleAddAttribute(e) {
    e.preventDefault()
    if (!newAttrName.trim()) return
    try {
      await api.createAttribute(conversationId, {
        name: newAttrName.trim(),
        rank: newAttrRank,
        xp: parseInt(newAttrXp) || 0,
        sort_order: (sheetData?.attributes?.length || 0) + 1
      })
      setNewAttrName('')
      setNewAttrXp(0)
      setShowAddAttr(false)
      loadSheet()
    } catch (err) {
      console.error("Error creating attribute:", err)
    }
  }

  async function handleSaveSheetMeta(e) {
    e.preventDefault()
    try {
      await api.updateSheet(conversationId, {
        tier: editTier,
        affiliation: editAffiliation,
        inventory: editInventory,
        title: editTitle,
        status: editStatus,
      })
      setShowEditSheet(false)
      loadSheet()
    } catch (err) {
      console.error("Error updating sheet meta:", err)
    }
  }

  async function handleResetSheet() {
    if (!confirm('¿Reiniciar la ficha de esta historia a 0? Se eliminarán las habilidades y todos los atributos volverán a F [0/100].')) return
    try {
      setLoading(true)
      const data = await api.resetSheet(conversationId)
      setSheetData(data)
      setEquipment(data?.equipment || {})
      setShowEditSheet(false)
    } catch (err) {
      console.error("Error resetting sheet:", err)
    } finally {
      setLoading(false)
    }
  }

  if (!isOpen) return null

  const sheet = sheetData?.sheet || {}
  const skills = sheetData?.skills || []
  const attributes = sheetData?.attributes || []
  const tc = tracker?.tracker_config || worldInfo?.tracker_config || null
  const hasTracker = hasActiveTrackerModules(tc)

  return (
    <div className="w-full h-full flex flex-col gap-3.5 p-4 sm:p-5 text-xs select-none overflow-hidden relative">
      {/* Header Bar */}
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-gold/15 border border-gold/30 flex items-center justify-center text-gold shadow-sm">
            <Shield size={12} />
          </div>
          <span className="font-heading font-semibold text-xs tracking-wider uppercase text-zinc-100">
            Ficha de Personaje
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyText}
            className="p-1.5 text-zinc-400 hover:text-gold-light rounded-lg bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.08] transition-colors cursor-pointer"
            title="Copiar ficha completa"
          >
            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
          </button>
          <button
            type="button"
            onClick={() => setShowEditSheet(true)}
            className="p-1.5 text-zinc-400 hover:text-gold rounded-lg bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.08] transition-colors cursor-pointer"
            title="Editar estado / inventario"
          >
            <Edit2 size={13} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.08] active:scale-95 transition-all cursor-pointer"
            title="Cerrar ficha"
            aria-label="Cerrar ficha"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {loading && !sheetData ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400">
          <span className="w-5 h-5 border-2 border-white/10 border-t-gold rounded-full animate-spin" />
          <span className="text-[11px] font-mono">Cargando habilidades...</span>
        </div>
      ) : (
        <div className="space-y-4 overflow-y-auto flex-1 min-h-0 pr-1.5 custom-scrollbar">

          {/* Character Hero Identity Card */}
          <div className="bg-white/[0.02] border border-white/[0.07] rounded-xl p-3.5 space-y-2.5 shadow-sm">
            {/* Character Title / Epithet */}
            {sheet.title && (
              <div className="border-b border-white/[0.06] pb-2">
                <span className="text-[9.5px] text-gold uppercase tracking-wider block font-mono font-semibold mb-0.5">
                  Título Heroico
                </span>
                <p className="text-[12px] font-serif italic text-amber-200/95 font-medium leading-snug break-words">
                  "{sheet.title}"
                </p>
              </div>
            )}

            {/* Micro Grid for Tier & Status */}
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              {/* Tier */}
              <div className="bg-white/[0.02] p-2.5 rounded-xl border border-white/[0.06] flex flex-col justify-between">
                <span className="text-[9px] uppercase tracking-wider text-zinc-400 block mb-1">Tier / Rango</span>
                <span className="font-semibold text-zinc-100 flex items-start gap-1.5 min-w-0">
                  <Award size={13} className="text-gold shrink-0 mt-0.5" />
                  <span className="break-words text-[10.5px] leading-snug" title={sheet.tier}>{sheet.tier || 'Beginner'}</span>
                </span>
              </div>

              {/* Status */}
              <div className="bg-white/[0.02] p-2.5 rounded-xl border border-white/[0.06] flex flex-col justify-between">
                <span className="text-[9px] uppercase tracking-wider text-zinc-400 block mb-1">Estado</span>
                <span className="font-semibold text-zinc-200 flex items-start gap-1.5 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1 shadow-[0_0_6px_rgba(52,211,153,0.5)]" />
                  <span className="break-words text-[10.5px] leading-snug" title={sheet.status}>{sheet.status ? sheet.status.replace(/🟢|🔴|🟡/g, '').trim() : 'Normal'}</span>
                </span>
              </div>
            </div>

            {/* Affiliation Pill */}
            <div className="bg-white/[0.02] px-3 py-2 rounded-xl border border-white/[0.06] flex items-start gap-2.5 font-mono">
              <Shield size={13} className="text-gold shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <span className="text-[9px] uppercase tracking-wider text-zinc-400 block leading-tight">Afiliación</span>
                <span className="text-[11px] text-zinc-200 font-medium break-words leading-snug block" title={sheet.affiliation || 'Independiente'}>
                  {sheet.affiliation || 'Independiente'}
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-white/[0.06]" />

          {/* World Tracker Docked Widget (when active) */}
          {hasTracker && (
            <>
              <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-gold-light font-semibold text-[10px] uppercase tracking-wider font-mono">
                    <Compass size={12} className="text-gold" />
                    <span>Estado del Mundo</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTrackerModal(true)}
                    className="text-[10px] text-zinc-400 hover:text-gold-light flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.07] cursor-pointer font-mono transition-colors"
                    title="Editar tracker manualmente"
                  >
                    <Edit2 size={11} />
                    <span>Editar</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                  {tc.economy?.enabled && (
                    <div className="bg-white/[0.02] px-2.5 py-1.5 rounded-xl border border-white/[0.06]">
                      <span className="text-zinc-400 text-[9px] uppercase tracking-wider block font-mono">{tc.economy.currency_name || 'Dinero'}</span>
                      <span className="font-bold text-gold-soft">
                        <AnimatedNumber value={tracker?.economy_amount ?? tc.economy.starting_amount ?? 0} />
                      </span>
                    </div>
                  )}
                  {tc.rank?.enabled && (
                    <div className="bg-white/[0.02] px-2.5 py-1.5 rounded-xl border border-white/[0.06]">
                      <span className="text-zinc-400 text-[9px] uppercase tracking-wider block font-mono">Rango</span>
                      <span className="font-bold text-zinc-100 truncate block">
                        <AnimatedText text={tracker?.player_rank || tc.rank.ranks?.[0] || 'Iniciado'} />
                      </span>
                    </div>
                  )}
                </div>

                {tc.quests?.enabled && (tracker?.active_quest || tracker?.active_quest_data?.title) && (
                  <div className="bg-white/[0.02] px-3 py-2.5 rounded-xl border border-amber-500/20 text-[11px] font-mono space-y-1">
                    <div className="text-[9px] text-zinc-400 flex items-center justify-between">
                      <span className="text-amber-400 font-semibold flex items-center gap-1">
                        <span>⚜️ Misión Activa</span>
                        {tracker?.active_quest_data?.difficulty && (
                          <span className="text-amber-400 font-mono font-bold">({tracker.active_quest_data.difficulty})</span>
                        )}
                      </span>
                      {tracker?.threat_level && (
                        <span className="text-rose-400 font-bold font-mono text-[9px]">{tracker.threat_level}</span>
                      )}
                    </div>
                    <div className="font-semibold text-zinc-200 truncate">
                      <AnimatedText text={tracker?.active_quest_data?.title || tracker.active_quest} />
                    </div>
                    {tc.economy?.enabled && tracker?.active_quest_data?.reward_gold > 0 && (
                      <div className="text-[10px] text-emerald-400 font-medium flex items-center gap-1">
                        <span className="text-amber-300 font-bold">💰 +{tracker.active_quest_data.reward_gold} {tc.economy?.currency_name || 'Oro'}</span>
                        {tracker.active_quest_data.reward_factions && typeof tracker.active_quest_data.reward_factions === 'object' && (
                          <span className="text-zinc-400">
                            · {Object.entries(tracker.active_quest_data.reward_factions).map(([f, d]) => {
                              const bType = tc.factions?.balance_type || 'percentage'
                              const uSuffix = bType === 'percentage' ? '%' : bType === 'districts' ? ' Zonas' : ' pts'
                              return `${f} ${Number(d) >= 0 ? `+${d}` : d}${uSuffix}`
                            }).join(' · ')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="border-t border-white/[0.06]" />
            </>
          )}

          {/* Skills Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white tracking-wide flex items-center gap-1.5 text-xs font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-gold" />
                <span>Skills de Combate y Rol</span>
                <span className="text-[10px] text-zinc-400 font-mono font-normal">({skills.length})</span>
              </span>
              <button
                type="button"
                onClick={() => setShowAddSkill(true)}
                className="text-[10.5px] text-gold-light hover:text-white font-mono font-semibold flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.07] transition-colors cursor-pointer"
              >
                <Plus size={11} />
                <span>Añadir</span>
              </button>
            </div>

            {skills.length === 0 ? (
              <div className="bg-white/[0.02] border border-white/[0.07] rounded-xl p-3.5 text-center space-y-1 my-1">
                <p className="text-[11px] text-zinc-300 font-medium flex items-center justify-center gap-1.5">
                  <Compass size={12} className="text-gold" />
                  <span>Sin habilidades aprendidas aún</span>
                </p>
                <p className="text-[10px] text-zinc-400 leading-tight">
                  Se desbloquearán automáticamente durante la historia al entrenar o combatir, o puedes añadirlas con <span className="text-[#f5dfb0] font-semibold">+ Añadir</span>.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {skills.map(skill => {
                  const percent = Math.min(Math.max(skill.xp, 0), 100)
                  const rankCfg = getRankBadgeConfig(skill.rank)
                  const iconCfg = getSkillIcon(skill.name, skill.category)
                  const SkillIcon = iconCfg.Icon

                  return (
                    <div 
                      key={skill.id}
                      onClick={() => setEditingSkill(skill)}
                      className="group relative bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.07] hover:border-gold/50 rounded-xl p-3 transition-all duration-200 cursor-pointer shadow-sm overflow-hidden"
                      title="Click para ver o editar habilidad"
                    >
                      {/* Ambient corner aura */}
                      <div 
                        className="absolute -right-6 -top-6 w-20 h-20 rounded-full blur-xl pointer-events-none opacity-0 group-hover:opacity-25 transition-opacity duration-300"
                        style={{ background: rankCfg.glow }}
                      />

                      {/* Header Row: RPG Icon + Title + Rank Jewel */}
                      <div className="flex items-start justify-between gap-2.5 mb-2">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div className={clsx('w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 shadow-sm', iconCfg.bg)}>
                            <SkillIcon size={14} className={iconCfg.color} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-[12px] font-semibold text-zinc-100 group-hover:text-white leading-snug break-words">
                              {skill.name}
                            </h4>
                            {skill.category && (
                              <span className="text-[9.5px] text-zinc-400 font-sans tracking-wide">
                                {skill.category}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Rank Badge with jewel glow */}
                        <span className={clsx(
                          'text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg shrink-0 shadow-sm transition-transform group-hover:scale-105',
                          rankCfg.badgeClass
                        )}>
                          {skill.rank}
                        </span>
                      </div>

                      {/* XP Progress Bar & Metric */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-zinc-400 font-medium">Dominio</span>
                          <span className={clsx('font-semibold', rankCfg.textAccent)}>
                            {skill.xp}<span className="text-zinc-400 font-normal"> / 100 XP</span>
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-black/60 rounded-full overflow-hidden border border-white/[0.06] shadow-inner">
                          <div 
                            className={clsx('h-full rounded-full transition-all duration-500 bg-gradient-to-r', rankCfg.progressGrad)}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="border-t border-white/[0.06]" />

          {/* Stats / Attributes Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white tracking-wide flex items-center gap-1.5 text-xs font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-gold" />
                <span>Atributos Base</span>
                <span className="text-[10px] text-zinc-400 font-mono font-normal">({attributes.length})</span>
              </span>
              <button
                type="button"
                onClick={() => setShowAddAttr(true)}
                className="text-[10.5px] text-gold-light hover:text-white font-mono font-semibold flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.07] transition-colors cursor-pointer"
              >
                <Plus size={11} />
                <span>Añadir</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {attributes.map(attr => {
                const percent = Math.min(Math.max(attr.xp, 0), 100)
                const rankCfg = getRankBadgeConfig(attr.rank)
                const statIconCfg = getStatIcon(attr.name)
                const StatIcon = statIconCfg.Icon

                // Parse multi-part names like "Fuerza / Combate"
                const parts = (attr.name || '').split('/').map(p => p.trim())
                const primaryName = parts[0]
                const subName = parts.length > 1 ? parts.slice(1).join(' / ') : null

                return (
                  <div 
                    key={attr.id} 
                    onClick={() => setEditingAttr({ ...attr })}
                    className="group relative bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.07] hover:border-gold/50 rounded-xl p-2.5 shadow-sm transition-all duration-200 cursor-pointer overflow-hidden flex flex-col justify-between"
                    title="Click para modificar atributo"
                  >
                    <div>
                      {/* Top Header: Icon + Name + Rank Badge */}
                      <div className="flex items-start justify-between gap-1.5 mb-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <div className={clsx('w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 shadow-sm', statIconCfg.bg)}>
                            <StatIcon size={12} className={statIconCfg.color} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-zinc-100 text-[11.5px] truncate block group-hover:text-white transition-colors leading-tight" title={primaryName}>
                              {primaryName}
                            </span>
                            {subName && (
                              <span className="text-[9px] text-zinc-400 truncate block leading-none mt-0.5" title={subName}>
                                {subName}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={clsx('text-[9.5px] font-mono px-1.5 py-0.5 rounded-md font-bold shrink-0 shadow-sm', rankCfg.badgeClass)}>
                          {attr.rank}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar & XP Indicator */}
                    <div className="space-y-1 pt-1.5 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between text-[9px] font-mono text-zinc-400">
                        <span className="text-zinc-400">XP</span>
                        <span className={clsx('font-semibold', rankCfg.textAccent)}>{attr.xp}/100</span>
                      </div>
                      <div className="w-full h-1 bg-black/60 rounded-full overflow-hidden border border-white/[0.05]">
                        <div 
                          className={clsx('h-full rounded-full transition-all duration-500 bg-gradient-to-r', rankCfg.progressGrad)}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="border-t border-white/[0.06]" />

          {/* Equipment Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white tracking-wide flex items-center gap-1.5 font-mono text-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-gold" />
                <span>Equipamiento</span>
                <span className="text-[10px] text-zinc-400 font-mono font-normal">
                  ({Object.values(equipment || {}).filter(Boolean).length}/9)
                </span>
              </span>
              <button
                type="button"
                onClick={() => setEquipmentCollapsed(!equipmentCollapsed)}
                className="text-[10px] text-zinc-400 hover:text-gold-light font-mono font-medium flex items-center gap-0.5 cursor-pointer"
              >
                <span>[{equipmentCollapsed ? 'MOSTRAR' : 'OCULTAR'}]</span>
              </button>
            </div>

            {!equipmentCollapsed && (
              <div className="grid grid-cols-3 gap-1.5 font-mono">
                {SLOT_CONFIG.map(slot => {
                  const item = equipment?.[slot.id]
                  const isEquipped = Boolean(item && item.item_name)
                  const stars = isEquipped ? '★'.repeat(Math.max(1, Math.min(5, item.item_rarity || 1))) : ''

                  return (
                    <div
                      key={slot.id}
                      onClick={() => openEquipModal(slot.id)}
                      className={clsx(
                        'group rounded-xl p-2 transition-all cursor-pointer flex flex-col justify-between min-h-[64px] border',
                        isEquipped
                          ? 'bg-white/[0.03] border-white/10 hover:border-gold/60 shadow-sm'
                          : 'bg-white/[0.01] border-white/[0.06] border-dashed hover:border-white/20 hover:bg-white/[0.03]'
                      )}
                      title={isEquipped ? `${slot.label}: ${item.item_name} (${item.item_rank})` : `Equipar ${slot.label}`}
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="flex items-center gap-1 text-zinc-400 min-w-0">
                          <span className="shrink-0">{slot.icon}</span>
                          <span className="text-[9px] font-medium truncate max-w-[55px]">{slot.label}</span>
                        </span>
                        {isEquipped && (
                          <span className={clsx('text-[9px] font-mono font-bold px-1 rounded-md border shrink-0', getRankBadgeStyle(item.item_rank))}>
                            {item.item_rank}
                          </span>
                        )}
                      </div>

                      {isEquipped ? (
                        <div className="mt-1 min-w-0">
                          <div className="text-[10px] sm:text-[11px] font-semibold text-zinc-200 group-hover:text-white truncate" title={item.item_name}>
                            {item.item_name}
                          </div>
                          <div className="flex items-center justify-between text-[9px] text-amber-400/90 font-mono mt-0.5">
                            <span>{stars}</span>
                            {item.item_element && item.item_element !== 'Neutral' && (
                              <span className="text-zinc-400 text-[8px]">{item.item_element}</span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center py-1 text-zinc-400 group-hover:text-gold">
                          <Plus size={12} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="border-t border-dashed border-white/10" />

          {/* Affinity Tags row */}
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-zinc-400">
            <span className="px-2 py-0.5 rounded bg-purple-500/10 border border-purple-500/20 text-purple-300">
              🔮 [Magic]
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300">
              ⚔️ [Martial]
            </span>
            <span className="px-2 py-0.5 rounded bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">
              ⭐ [Soul]
            </span>
            <span className="px-2 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-300">
              📘 [Knowledge]
            </span>
          </div>

          <div className="border-t border-dashed border-white/10" />

          {/* Condition & Mochila / Inventario */}
          <div className="space-y-2">
            <div className="text-zinc-300 leading-relaxed font-sans">
              <span className="font-semibold text-white">Condition:</span> {sheet.condition || 'Normal'}
            </div>

            <div className="border-t border-dashed border-white/10" />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white tracking-wide flex items-center gap-1.5">
                  <Briefcase size={13} className="text-accent" />
                  <span>Mochila / Inventario:</span>
                  <span className="text-[10px] text-zinc-400 font-normal">({inventoryItems.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowEditSheet(true)}
                  className="text-[10px] text-zinc-400 hover:text-white font-medium flex items-center gap-0.5 cursor-pointer"
                  title="Editar texto libre de inventario"
                >
                  <Edit2 size={10} />
                  <span>Texto</span>
                </button>
              </div>

              {invNotice && (
                <div className="p-2 rounded-xl bg-accent/15 border border-accent/30 text-[11px] text-accent-light font-medium flex items-center justify-between animate-fade-in">
                  <span>{invNotice}</span>
                  <button type="button" onClick={() => setInvNotice(null)} className="text-zinc-400 hover:text-white">
                    <X size={12} />
                  </button>
                </div>
              )}

              {inventoryItems.length === 0 ? (
                <div className="bg-[#181820]/70 border border-white/5 border-dashed rounded-xl p-3 text-center space-y-1">
                  <p className="text-[11px] text-zinc-400 font-medium">Mochila vacía</p>
                  <p className="text-[10px] text-zinc-400">
                    Consigue objetos durante la historia o negociando con mercaderes.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
                  {inventoryItems.map((item, idx) => (
                    <div
                      key={`${item.name}-${idx}`}
                      className="group bg-[#1a1a24]/90 hover:bg-[#20202e] border border-white/5 hover:border-white/15 rounded-xl p-2 transition-all flex items-center justify-between gap-2 shadow-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-zinc-200 group-hover:text-white truncate" title={item.name}>
                            {item.name}
                          </span>
                          {item.count > 1 && (
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-accent/20 text-accent-light border border-accent/30">
                              x{item.count}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Quick action buttons */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const emptySlot = SLOT_CONFIG.find(sc => !equipment?.[sc.id]?.item_name)?.id || 'weapon'
                            setSlotForm({
                              item_name: item.name,
                              item_rank: 'F',
                              item_rarity: 1,
                              item_element: 'Neutral'
                            })
                            setEditingSlot(emptySlot)
                          }}
                          className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-accent hover:text-white text-zinc-300 text-[10px] font-semibold transition-colors cursor-pointer"
                          title="Equipar este objeto"
                        >
                          Equipar
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSellItem(item.name, 1)}
                          className="p-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
                          title="Vender 1 unidad por Cristales 💎"
                        >
                          <Coins size={12} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDiscardItem(item.name, 1)}
                          className="p-1 rounded-lg hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                          title="Tirar objeto de la mochila"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

        </div>
      )}

      {/* Modal: Add Skill */}
      {showAddSkill && (
        <div ref={dialogRef} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in">
          <div className="bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl p-5 w-full max-w-sm shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl space-y-4 animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-bold text-sm text-white font-sans">Añadir Nueva Habilidad</h3>
              <button onClick={() => setShowAddSkill(false)} className="p-1 text-zinc-400 hover:text-white cursor-pointer active:scale-95"><X size={16} /></button>
            </div>
            <form onSubmit={handleAddSkill} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Nombre de la Skill</label>
                <input
                  type="text"
                  value={newSkillName}
                  onChange={e => setNewSkillName(e.target.value)}
                  placeholder="Ej: Sigilo, Alquimia, Espada mágica..."
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Rango</label>
                  <select
                    value={newSkillRank}
                    onChange={e => setNewSkillRank(e.target.value)}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors font-mono"
                  >
                    {['F', 'F+', 'E-', 'E', 'E+', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S', 'SS', 'SSS'].map(r => (
                      <option key={r} value={r} className="bg-zinc-900">{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">XP [0-100]</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={newSkillXp}
                    onChange={e => setNewSkillXp(e.target.value)}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Categoría</label>
                  <select
                    value={newSkillCat}
                    onChange={e => setNewSkillCat(e.target.value)}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors"
                  >
                    <option value="Martial" className="bg-zinc-900">Martial</option>
                    <option value="Magic" className="bg-zinc-900">Magic</option>
                    <option value="Soul" className="bg-zinc-900">Soul</option>
                    <option value="Knowledge" className="bg-zinc-900">Knowledge</option>
                    <option value="Life" className="bg-zinc-900">Life</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setShowAddSkill(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/5 text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright via-gold to-gold-deep text-ink font-mono font-bold uppercase tracking-wider hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 transition-all cursor-pointer active:scale-95 text-xs"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Skill */}
      {editingSkill && (
        <div ref={dialogRef} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in">
          <div className="bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl p-5 w-full max-w-sm shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl space-y-4 animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-bold text-sm text-white font-sans">Editar Habilidad</h3>
              <button onClick={() => setEditingSkill(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer active:scale-95"><X size={16} /></button>
            </div>
            <form onSubmit={handleUpdateSkill} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Nombre</label>
                <input
                  type="text"
                  value={editingSkill.name}
                  onChange={e => setEditingSkill({ ...editingSkill, name: e.target.value })}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Rango</label>
                  <select
                    value={editingSkill.rank}
                    onChange={e => setEditingSkill({ ...editingSkill, rank: e.target.value })}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors font-mono"
                  >
                    {['F', 'F+', 'E-', 'E', 'E+', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S', 'SS', 'SSS'].map(r => (
                      <option key={r} value={r} className="bg-zinc-900">{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">XP [0-100]</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editingSkill.xp}
                    onChange={e => setEditingSkill({ ...editingSkill, xp: e.target.value })}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => handleDeleteSkill(editingSkill.id)}
                  className="text-red-400 hover:text-red-300 text-xs flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>Eliminar</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSkill(null)}
                    className="px-3.5 py-1.5 rounded-xl border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/5 text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright via-gold to-gold-deep text-ink font-mono font-bold uppercase tracking-wider hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 transition-all cursor-pointer active:scale-95 text-xs"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Sheet Meta (Tier, Affiliation, Title, Status, Inventory) */}
      {showEditSheet && (
        <div ref={dialogRef} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in">
          <div className="bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl p-5 w-full max-w-sm shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl space-y-4 animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-bold text-sm text-white font-sans">Editar Ficha de Rol</h3>
              <button onClick={() => setShowEditSheet(false)} className="p-1 text-zinc-400 hover:text-white cursor-pointer active:scale-95"><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveSheetMeta} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Tier / Rango</label>
                  <input
                    type="text"
                    value={editTier}
                    onChange={e => setEditTier(e.target.value)}
                    placeholder="Ej: Beginner, Novato..."
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Afiliación</label>
                  <input
                    type="text"
                    value={editAffiliation}
                    onChange={e => setEditAffiliation(e.target.value)}
                    placeholder="Ej: Ninguna, Gremio..."
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Título</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={e => setEditTitle(e.target.value)}
                  placeholder="Ej: Ninguno, Portador de la Llama..."
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Estado</label>
                <input
                  type="text"
                  value={editStatus}
                  onChange={e => setEditStatus(e.target.value)}
                  placeholder="Ej: Normal 🟢, Cansado 🟡..."
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Inventario (Items)</label>
                <textarea
                  value={editInventory}
                  onChange={e => setEditInventory(e.target.value)}
                  placeholder="Ej: Ninguno, Espada de madera..."
                  rows={2}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors resize-none"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleResetSheet}
                  className="text-red-400 hover:text-red-300 text-xs flex items-center gap-1 transition-colors cursor-pointer"
                  title="Eliminar habilidades y resetear atributos a F [0/100]"
                >
                  <RotateCcw size={12} />
                  <span>Empezar de 0</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEditSheet(false)}
                    className="px-3.5 py-1.5 rounded-xl border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/5 text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright via-gold to-gold-deep text-ink font-mono font-bold uppercase tracking-wider hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 transition-all cursor-pointer active:scale-95 text-xs"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Edit Attribute (Rank & XP) */}
      {editingAttr && (
        <div ref={dialogRef} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in">
          <div className="bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl p-5 w-full max-w-xs shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl space-y-4 animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-bold text-sm text-white font-sans">Editar Atributo: {editingAttr.name}</h3>
              <button onClick={() => setEditingAttr(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer active:scale-95"><X size={16} /></button>
            </div>
            <form onSubmit={handleUpdateAttribute} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Nombre del Atributo</label>
                <input
                  type="text"
                  required
                  value={editingAttr.name}
                  onChange={e => setEditingAttr({ ...editingAttr, name: e.target.value })}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 font-semibold transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Rango</label>
                  <select
                    value={editingAttr.rank}
                    onChange={e => setEditingAttr({ ...editingAttr, rank: e.target.value })}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-gold/60 font-mono transition-colors"
                  >
                    {['F', 'F+', 'E-', 'E', 'E+', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S', 'SS', 'SSS'].map(r => (
                      <option key={r} value={r} className="bg-zinc-900 text-white">{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">XP (0-100)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editingAttr.xp}
                    onChange={e => setEditingAttr({ ...editingAttr, xp: Math.min(100, Math.max(0, parseInt(e.target.value) || 0)) })}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => handleDeleteAttribute(editingAttr.id)}
                  className="text-red-400 hover:text-red-300 text-xs flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>Eliminar</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingAttr(null)}
                    className="px-3.5 py-1.5 rounded-xl border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/5 text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright via-gold to-gold-deep text-ink font-mono font-bold uppercase tracking-wider hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 transition-all cursor-pointer active:scale-95 text-xs"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Custom Attribute */}
      {showAddAttr && (
        <div ref={dialogRef} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in">
          <div className="bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl p-5 w-full max-w-xs shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl space-y-4 animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-bold text-sm text-white flex items-center gap-1.5 font-sans">
                <Plus size={15} className="text-gold" />
                <span>Nuevo Atributo</span>
              </h3>
              <button onClick={() => setShowAddAttr(false)} className="p-1 text-zinc-400 hover:text-white cursor-pointer active:scale-95"><X size={16} /></button>
            </div>
            <form onSubmit={handleAddAttribute} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Nombre (ej: Agilidad, Suerte, Carisma)</label>
                <input
                  type="text"
                  required
                  placeholder="Nombre de la stat"
                  value={newAttrName}
                  onChange={e => setNewAttrName(e.target.value)}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 font-semibold transition-colors"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Rango Inicial</label>
                  <select
                    value={newAttrRank}
                    onChange={e => setNewAttrRank(e.target.value)}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-gold/60 font-mono transition-colors"
                  >
                    {['F', 'F+', 'E-', 'E', 'E+', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S', 'SS', 'SSS'].map(r => (
                      <option key={r} value={r} className="bg-zinc-900 text-white">{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">XP Inicial</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={newAttrXp}
                    onChange={e => setNewAttrXp(Math.min(100, Math.max(0, parseInt(e.target.value) || 0)))}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors font-mono"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setShowAddAttr(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/5 text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright via-gold to-gold-deep text-ink font-mono font-bold uppercase tracking-wider hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 transition-all cursor-pointer active:scale-95 text-xs"
                >
                  Crear Atributo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Equip / Edit Slot */}
      {editingSlot && (
        <div ref={dialogRef} {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in">
          <div className="bg-obsidian-panel/95 border border-white/[0.08] rounded-2xl p-5 w-full max-w-xs shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl space-y-4 animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-bold text-sm text-white flex items-center gap-1.5 font-sans">
                <span>{SLOT_CONFIG.find(s => s.id === editingSlot)?.icon}</span>
                <span>Equipar {SLOT_CONFIG.find(s => s.id === editingSlot)?.label}</span>
              </h3>
              <button onClick={() => setEditingSlot(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer active:scale-95"><X size={16} /></button>
            </div>
            <form onSubmit={handleEquip} className="space-y-3">
              {inventoryItems.length > 0 && (
                <div>
                  <label className="text-[10px] font-semibold text-zinc-400 block mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1 text-gold-light">
                      <Briefcase size={11} className="text-gold" />
                      <span>De la Mochila:</span>
                    </span>
                    <span className="text-[9px] text-zinc-400 font-normal">Click para auto-completar</span>
                  </label>
                  <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 bg-black/30 rounded-xl border border-white/5 custom-scrollbar">
                    {inventoryItems.map((invItem, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setSlotForm(prev => ({
                            ...prev,
                            item_name: invItem.name,
                          }))
                        }}
                        className={clsx(
                          "px-2 py-0.5 rounded-lg text-[10px] font-medium transition-all text-left truncate max-w-[130px] cursor-pointer",
                          slotForm.item_name.toLowerCase() === invItem.name.toLowerCase()
                            ? "bg-gold/20 text-gold-light border border-gold/40 shadow-sm font-semibold"
                            : "bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white border border-transparent"
                        )}
                        title={`Usar ${invItem.name} (${invItem.count})`}
                      >
                        {invItem.name} {invItem.count > 1 ? `(x${invItem.count})` : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Nombre del Objeto</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Yelmo de Obsidiana, Espada rúnica..."
                  value={slotForm.item_name}
                  onChange={e => setSlotForm({ ...slotForm, item_name: e.target.value })}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-gold/60 font-semibold transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Rango</label>
                  <select
                    value={slotForm.item_rank}
                    onChange={e => setSlotForm({ ...slotForm, item_rank: e.target.value })}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-gold/60 font-mono transition-colors"
                  >
                    {['F', 'F+', 'E-', 'E', 'E+', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S', 'SS', 'SSS'].map(r => (
                      <option key={r} value={r} className="bg-zinc-900 text-white">{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Rareza</label>
                  <select
                    value={slotForm.item_rarity}
                    onChange={e => setSlotForm({ ...slotForm, item_rarity: parseInt(e.target.value) || 1 })}
                    className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-gold/60 text-amber-400 transition-colors"
                  >
                    <option value={1} className="bg-zinc-900 text-white">1 ★</option>
                    <option value={2} className="bg-zinc-900 text-white">2 ★★</option>
                    <option value={3} className="bg-zinc-900 text-white">3 ★★★</option>
                    <option value={4} className="bg-zinc-900 text-white">4 ★★★★</option>
                    <option value={5} className="bg-zinc-900 text-white">5 ★★★★★</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Elemento</label>
                <select
                  value={slotForm.item_element}
                  onChange={e => setSlotForm({ ...slotForm, item_element: e.target.value })}
                  className="w-full bg-black/40 border border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-gold/60 transition-colors"
                >
                  {['Neutral', 'Fuego', 'Agua', 'Viento', 'Tierra', 'Rayo', 'Luz', 'Oscuridad'].map(el => (
                    <option key={el} value={el} className="bg-zinc-900 text-white">{el}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                {equipment?.[editingSlot]?.item_name ? (
                  <button
                    type="button"
                    onClick={() => handleUnequip(editingSlot)}
                    className="text-red-400 hover:text-red-300 text-xs flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Desequipar</span>
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSlot(null)}
                    className="px-3.5 py-1.5 rounded-xl border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/5 text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright via-gold to-gold-deep text-ink font-mono font-bold uppercase tracking-wider hover:brightness-110 shadow-[0_2px_14px_rgba(201,149,76,0.25)] border border-gold-light/40 transition-all cursor-pointer active:scale-95 text-xs"
                  >
                    Equipar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tracker Edit Modal Triggered from Sidebar */}
      {showTrackerModal && (
        <TrackerEditModal
          isOpen={showTrackerModal}
          onClose={() => setShowTrackerModal(false)}
          tracker={tracker}
          trackerConfig={tc}
          worldInfo={worldInfo}
          onSave={onUpdateTracker}
        />
      )}

    </div>
  )
}

export default React.memo(CharacterSheetSidebar)

