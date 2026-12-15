/**
 * API client — centralized HTTP calls to the FastAPI backend.
 * All requests go through Vite's proxy to http://localhost:8000.
 */

const BASE = '/api'
const API_KEY = import.meta.env.VITE_ANIMERPG_API_KEY || ''

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY, ...options.headers },
    ...options,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || `HTTP ${res.status}`)
  }
  if (res.status === 204) return null
  return res.json()
}

// ─── Worlds & Characters ────────────────────────────────────────────────────────
export const api = {
  // Worlds
  getWorlds:       ()           => request('/worlds/'),
  getWorldSaves:   ()           => request('/worlds/saves'),
  openWorldSession:(id)         => request(`/worlds/${id}/session`, { method: 'POST' }),
  getWorld:        (id)         => request(`/worlds/${id}`),
  createWorld:     (data)       => request('/worlds/', { method: 'POST', body: JSON.stringify(data) }),
  updateWorld:     (id, data)   => request(`/worlds/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteWorld:     (id)         => request(`/worlds/${id}`, { method: 'DELETE' }),
  worldAssistantTurn: (messages, draft) => request('/worlds/assistant/turn', { method: 'POST', body: JSON.stringify({ messages, draft }) }),
  uploadWorldImage: (file, worldId = null) => {
    const form = new FormData()
    form.append('file', file)
    const endpoint = worldId ? `${BASE}/worlds/${worldId}/image` : `${BASE}/worlds/upload-image`
    return fetch(endpoint, {
      method: 'POST',
      headers: { 'X-API-Key': API_KEY },
      body: form
    }).then(async r => {
      if (!r.ok) {
        const err = await r.json().catch(() => ({}))
        throw new Error(err.detail || 'Error al subir imagen del mundo')
      }
      return r.json()
    })
  },

  // Conversations
  getConversations:    (params) => {
    const query = params && typeof params === 'object' ? new URLSearchParams(params).toString() : ''
    return request(`/conversations/${query ? `?${query}` : ''}`)
  },
  getConversation:     (id)     => request(`/conversations/${id}`),
  createConversation:  (data)   => request('/conversations/', { method: 'POST', body: JSON.stringify(data) }),
  deleteConversation:  (id)     => request(`/conversations/${id}`, { method: 'DELETE' }),

  // Messages
  getMessages:        (convId)        => request(`/conversations/${convId}/messages`),
  updateMessage:      (id, content, extra = {}) => request(`/messages/${id}`, { method: 'PUT', body: JSON.stringify({ content, ...extra }) }),
  deleteMessage:      (id)            => request(`/messages/${id}`, { method: 'DELETE' }),
  deleteLastMessage:  (convId)        => request(`/conversations/${convId}/messages/last`, { method: 'DELETE' }),
  deleteLastTwo:      (convId)        => request(`/conversations/${convId}/messages/last-two`, { method: 'DELETE' }),

  // Lore Notes
  getLore:         (convId, category) => request(`/conversations/${convId}/lore${category ? `?category=${category}` : ''}`),
  createLore:      (convId, data)     => request(`/conversations/${convId}/lore`, { method: 'POST', body: JSON.stringify(data) }),
  getWorldLore:    (worldId)          => request(`/worlds/${worldId}/lore`),
  createWorldLore: (worldId, data)    => request(`/worlds/${worldId}/lore`, { method: 'POST', body: JSON.stringify(data) }),
  updateLore:      (id, data)         => request(`/lore/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteLore:      (id)               => request(`/lore/${id}`, { method: 'DELETE' }),

  // LLM Config & Presets
  getLLMConfig:      ()           => request('/llm/config'),
  updateLLMConfig:   (data)       => request('/llm/config', { method: 'PUT', body: JSON.stringify(data) }),
  getProviders:      ()           => request('/llm/providers'),
  getLLMPresets:     ()           => request('/llm/presets'),
  createLLMPreset:   (data)       => request('/llm/presets', { method: 'POST', body: JSON.stringify(data) }),
  updateLLMPreset:   (id, data)   => request(`/llm/presets/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteLLMPreset:   (id)         => request(`/llm/presets/${id}`, { method: 'DELETE' }),
  activateLLMPreset: (id)         => request(`/llm/presets/${id}/activate`, { method: 'POST' }),

  // World Cast (Elenco de Mundo)
  getWorldCast:          (worldId)      => request(`/worlds/${worldId}/cast`),
  createWorldCast:       (worldId, data)=> request(`/worlds/${worldId}/cast`, { method: 'POST', body: JSON.stringify(data) }),
  updateWorldCast:       (id, data)     => request(`/world-cast/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteWorldCast:       (id)           => request(`/world-cast/${id}`, { method: 'DELETE' }),
  uploadWorldCastAvatar: (id, file)     => {
    const form = new FormData()
    form.append('file', file)
    return fetch(`/api/world-cast/${id}/avatar`, { method: 'POST', headers: { 'X-API-Key': API_KEY }, body: form }).then(async r => {
      if (!r.ok) {
        const err = await r.json().catch(() => ({}))
        throw new Error(err.detail || 'Error al subir avatar de elenco de mundo')
      }
      return r.json()
    })
  },

  // Cast Members (Conversación)
  getCast:          (convId)       => request(`/conversations/${convId}/cast`),
  createCast:       (convId, data) => request(`/conversations/${convId}/cast`, { method: 'POST', body: JSON.stringify(data) }),
  updateCast:       (id, data)     => request(`/cast/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCast:       (id)           => request(`/cast/${id}`, { method: 'DELETE' }),
  uploadCastAvatar: (id, file)     => {
    const form = new FormData()
    form.append('file', file)
    return fetch(`/api/cast/${id}/avatar`, { method: 'POST', headers: { 'X-API-Key': API_KEY }, body: form }).then(async r => {
      if (!r.ok) {
        const err = await r.json().catch(() => ({}))
        throw new Error(err.detail || 'Error al subir avatar de personaje')
      }
      return r.json()
    })
  },
  scanCastVisual:      (castId)       => request(`/cast/${castId}/visual-scan`, { method: 'POST' }),
  scanWorldCastVisual: (memberId)     => request(`/world-cast/${memberId}/visual-scan`, { method: 'POST' }),

  // Chat & Story Enhancement
  polishDialogue: (data) => request('/chat/polish', { method: 'POST', body: JSON.stringify(data) }),
  getSuggestions: (data) => request('/chat/suggestions', { method: 'POST', body: JSON.stringify(data) }),

  // RPG Character Sheet & Skills & Attributes
  getSheet:        (convId)       => request(`/conversations/${convId}/sheet`),
  updateSheet:    (convId, data) => request(`/conversations/${convId}/sheet`, { method: 'PUT', body: JSON.stringify(data) }),
  initSheet:      (convId, data) => request(`/conversations/${convId}/sheet/init`, { method: 'POST', body: JSON.stringify(data) }),
  resetSheet:     (convId)       => request(`/conversations/${convId}/sheet/reset`, { method: 'POST' }),
  createSkill:    (convId, data) => request(`/conversations/${convId}/skills`, { method: 'POST', body: JSON.stringify(data) }),
  updateSkill:    (id, data)     => request(`/skills/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSkill:    (id)           => request(`/skills/${id}`, { method: 'DELETE' }),
  createAttribute:(convId, data) => request(`/conversations/${convId}/attributes`, { method: 'POST', body: JSON.stringify(data) }),
  updateAttribute:(id, data)     => request(`/attributes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteAttribute:(id)           => request(`/attributes/${id}`, { method: 'DELETE' }),

  // Equipment
  getEquipment:   (convId)       => request(`/conversations/${convId}/equipment`),
  equipItem:      (convId, data) => request(`/conversations/${convId}/equipment`, { method: 'PUT', body: JSON.stringify(data) }),
  unequipItem:    (convId, slot, returnToInventory = true) => request(`/conversations/${convId}/equipment/${slot}?return_to_inventory=${returnToInventory}`, { method: 'DELETE' }),

  // Inventory Actions
  discardInventoryItem: (convId, data) => request(`/conversations/${convId}/inventory/discard`, { method: 'POST', body: JSON.stringify(data) }),
  sellInventoryItem:    (convId, data) => request(`/conversations/${convId}/inventory/sell`, { method: 'POST', body: JSON.stringify(data) }),
  equipFromInventory:   (convId, data) => request(`/conversations/${convId}/inventory/equip`, { method: 'POST', body: JSON.stringify(data) }),

  // Gacha Astral Wheel System
  getGachaBanners:    ()             => request('/gacha/banners'),
  getGachaState:      (convId)       => request(`/gacha/state/${convId}`),
  gachaPull:          (data)         => request('/gacha/pull', { method: 'POST', body: JSON.stringify(data) }),
  gachaPullCreation:  (data)         => request('/gacha/pull-creation', { method: 'POST', body: JSON.stringify(data) }),
  addGachaCrystals:   (data)         => request('/gacha/add-crystals', { method: 'POST', body: JSON.stringify(data) }),
  updateGachaRates:   (data)         => request('/gacha/update-rates', { method: 'POST', body: JSON.stringify(data) }),

  // World Tracker
  getTracker:         (convId)       => request(`/conversations/${convId}/tracker`),
  updateTracker:      (convId, data) => request(`/conversations/${convId}/tracker`, { method: 'PATCH', body: JSON.stringify(data) }),
  completeQuest:      (convId)       => request(`/conversations/${convId}/tracker/complete-quest`, { method: 'POST' }),
  failQuest:          (convId)       => request(`/conversations/${convId}/tracker/fail-quest`, { method: 'POST' }),
  cancelQuest:        (convId)       => request(`/conversations/${convId}/tracker/cancel-quest`, { method: 'POST' }),
}



