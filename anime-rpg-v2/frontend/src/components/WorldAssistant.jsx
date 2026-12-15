import React, { useEffect, useRef, useState } from 'react'
import { X, Send, Sparkles, Compass, Wand2, Copy, Upload, Trash2, Plus } from 'lucide-react'
import { api } from '../lib/api.js'
import { useDialogA11y } from '../hooks/useDialogA11y.js'

// El saludo vive solo en la interfaz: no entra en `messages` ni viaja al backend.
const GREETING = '¿Cómo se llama tu mundo y qué quieres que pase en él?'

const EMPTY_DRAFT = {
  name: '',
  description: '',
  rules: '',
  tone: '',
  world_type: 'story_chat',
  visual_style: '',
  image_prompt: '',
}

const WORLD_TYPES = [
  {
    value: 'story_chat',
    label: 'Historia por chat',
    description: 'La historia avanza mientras chateas',
  },
  {
    value: 'visual_novel',
    label: 'Novela visual',
    description: 'Escenas, arte y decisiones mueven la historia',
  },
]

const NETWORK_ERROR =
  'No se pudo contactar con el asistente. Revisa la conexión y vuelve a intentarlo.'

const MAX_CAST = 10

const FIELD_CLASS =
  'w-full bg-bg-card border border-bg-border rounded-xl px-3.5 py-2 text-sm text-text-primary placeholder-zinc-500 focus:outline-none focus:border-accent transition-colors'
const TEXTAREA_CLASS = `${FIELD_CLASS} resize-none leading-relaxed`

const SECONDARY_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 rounded-xl border border-bg-border bg-bg-card px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:border-accent/40 hover:text-white focus:outline-none focus:border-accent transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'

function Bubble({ role, children }) {
  const isUser = role === 'user'
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
          isUser
            ? 'bg-accent/15 border border-accent/30 text-prose-player rounded-br-md'
            : 'bg-white/[0.045] border border-white/[0.08] text-prose rounded-bl-md'
        }`}
      >
        {children}
      </div>
    </div>
  )
}

function Field({ id, label, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-zinc-300 mb-1.5">
        {label}
      </label>
      {children}
    </div>
  )
}

export default function WorldAssistant({ isOpen, onClose, onCreated }) {
  const { ref, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Asistente de mundo' })

  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [backgroundUrl, setBackgroundUrl] = useState('')
  const [uploadingImage, setUploadingImage] = useState(false)
  const [imageError, setImageError] = useState('')
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [sourcebook, setSourcebook] = useState([])
  const [cast, setCast] = useState([])

  const endRef = useRef(null)
  const inputRef = useRef(null)
  const imageInputRef = useRef(null)
  const copyTimerRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  useEffect(() => () => clearTimeout(copyTimerRef.current), [])

  if (!isOpen) return null

  const setField = (key, value) => setDraft(prev => ({ ...prev, [key]: value }))

  // Secciones del sourcebook: reglas de conducta que recibe el narrador en cada turno.
  const addSection = () => setSourcebook(prev => [...prev, { title: '', tags: '', body: '' }])
  const updateSection = (index, key, value) =>
    setSourcebook(prev => prev.map((s, i) => (i === index ? { ...s, [key]: value } : s)))
  const removeSection = index => setSourcebook(prev => prev.filter((_, i) => i !== index))

  // Elenco del mundo: se copia a cada partida nueva.
  const addCastMember = () =>
    setCast(prev => (prev.length >= MAX_CAST ? prev : [...prev, { name: '', role: '', description: '' }]))
  const updateCastMember = (index, key, value) =>
    setCast(prev => prev.map((m, i) => (i === index ? { ...m, [key]: value } : m)))
  const removeCastMember = index => setCast(prev => prev.filter((_, i) => i !== index))

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(draft.image_prompt)
      setImageError('')
      setCopiedPrompt(true)
      clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopiedPrompt(false), 2000)
    } catch {
      setImageError('No se pudo copiar el prompt.')
    }
  }

  const handleImageChange = async event => {
    const fileInput = event.target
    const file = fileInput.files?.[0]
    if (!file) return

    setUploadingImage(true)
    setImageError('')

    try {
      const res = await api.uploadWorldImage(file)
      setBackgroundUrl(res?.background_url ?? '')
    } catch {
      setImageError('No se pudo subir la imagen. Prueba con otro archivo.')
    } finally {
      setUploadingImage(false)
      // Se vacía para poder elegir el mismo fichero otra vez.
      fileInput.value = ''
    }
  }

  const handleSend = async () => {
    const text = input.trim()
    if (!text || sending) return

    const previousMessages = messages
    const nextMessages = [...messages, { role: 'user', content: text }]
    setMessages(nextMessages)
    setSending(true)
    setError('')
    let delivered = false

    try {
      const res = await api.worldAssistantTurn(nextMessages, draft)
      setMessages(prev => [...prev, { role: 'assistant', content: res?.reply ?? '' }])
      // `res.draft` sustituye la ficha entera; los valores por defecto solo
      // cubren un campo que el backend omita.
      setDraft({ ...EMPTY_DRAFT, ...(res?.draft || {}) })
      delivered = true
    } catch {
      // Se revierte el historial: el texto sigue en el campo y al reenviar
      // el mensaje no aparece duplicado en lo que recibe el backend.
      setMessages(previousMessages)
      setError(NETWORK_ERROR)
    } finally {
      setSending(false)
      if (delivered) {
        setInput('')
        inputRef.current?.focus()
      }
    }
  }

  const handleCreateWorld = async () => {
    if (creating || !draft.name.trim()) return

    setCreating(true)
    setCreateError('')
    // `created` evita apagar el estado si el padre ya desmontó el asistente.
    let created = false

    try {
      const mundoCreado = await api.createWorld({
        name: draft.name.trim(),
        description: draft.description,
        rules: draft.rules,
        tone: draft.tone,
        visual_style: draft.visual_style,
        background_url: backgroundUrl,
        world_type: draft.world_type,
      })

      // El mundo ya existe: si una sección falla, no se pierde la creación.
      const secciones = sourcebook
        .map((s, i) => ({ ...s, orden: i }))
        .filter(s => s.title.trim() && s.body.trim())
      const personajes = cast
        .map((m, i) => ({ ...m, orden: i }))
        .filter(m => m.name.trim())
      try {
        await Promise.all(secciones.map(s => api.createWorldLore(mundoCreado.id, {
          title: s.title.trim(),
          content: s.body.trim(),
          category: 'sourcebook',
          entity_name: s.tags.trim(),
          sort_order: s.orden * 10,
          is_active: true,
        })))
      } catch (e) {
        console.warn('No se pudieron guardar todas las secciones del sourcebook:', e)
      }

      try {
        await Promise.all(personajes.map(m => api.createWorldCast(mundoCreado.id, {
          name: m.name.trim(),
          role: m.role.trim(),
          description: m.description.trim(),
          sort_order: m.orden,
        })))
      } catch (e) {
        console.warn('No se pudieron guardar todos los personajes del mundo:', e)
      }

      created = true
      onCreated?.(mundoCreado)
    } catch (err) {
      setCreateError(`No se pudo crear el mundo: ${err?.message ?? ''}`)
    } finally {
      if (!created) setCreating(false)
    }
  }

  const handleKeyDown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
      event.preventDefault()
      handleSend()
    }
  }

  return (
    <div
      ref={ref}
      {...dialogProps}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-fade-in overflow-y-auto"
    >
      <div className="w-full max-w-5xl bg-[#141524] border border-accent/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] my-auto">

        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-gradient-to-r from-accent/20 via-purple-950/30 to-transparent shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent/20 border border-accent/40 flex items-center justify-center text-accent-light shrink-0">
              <Sparkles size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white font-heading truncate">
                Asistente de mundo
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                Cuéntale tu idea y la ficha se rellena sola
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 flex-1 min-h-0 overflow-y-auto md:overflow-hidden">

          {/* Panel izquierdo: chat */}
          <section className="flex flex-col min-h-0 border-b border-white/10 md:border-b-0 md:border-r">
            <div className="px-5 py-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-white/5 shrink-0">
              <Wand2 size={13} className="text-accent" />
              Conversación
            </div>

            <div
              role="log"
              aria-live="polite"
              className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 sm:px-5 py-4 space-y-3 max-h-[45vh] md:max-h-none"
            >
              <Bubble role="assistant">{GREETING}</Bubble>
              {messages.map((message, index) => (
                <Bubble key={index} role={message.role}>
                  {message.content}
                </Bubble>
              ))}
              {sending && (
                <div className="flex items-center gap-2 pl-1 text-xs text-zinc-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                  El asistente está escribiendo...
                </div>
              )}
              <div ref={endRef} />
            </div>

            <div className="p-4 border-t border-white/10 space-y-2.5 shrink-0 bg-[#0e0f1a]/60">
              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs"
                >
                  {error}
                </div>
              )}

              <textarea
                ref={inputRef}
                rows={2}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                aria-label="Mensaje para el asistente"
                placeholder="Escribe tu idea para el mundo..."
                className="w-full bg-bg-card border border-bg-border rounded-xl px-3.5 py-2 text-sm text-text-primary placeholder-zinc-500 focus:outline-none focus:border-accent transition-colors resize-none leading-relaxed max-h-32"
              />

              <div className="flex items-center justify-between gap-3">
                <span className="hidden sm:block text-[10px] font-mono text-zinc-500">
                  Enter envía · Shift+Enter salto de línea
                </span>
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={sending || !input.trim()}
                  className="btn-accent text-xs px-5 py-2 flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ml-auto"
                >
                  {sending ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-obsidian-deep/30 border-t-obsidian-deep rounded-full animate-spin" />
                      <span>Enviando...</span>
                    </>
                  ) : (
                    <>
                      <Send size={13} />
                      <span>Enviar</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Panel derecho: vista previa editable */}
          <section className="flex flex-col min-h-0">
            <div className="px-5 py-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-white/5 shrink-0">
              <Compass size={13} className="text-accent" />
              Vista previa del mundo
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 py-4 space-y-4">
              <Field id="world-assistant-name" label="Nombre del mundo">
                <input
                  id="world-assistant-name"
                  type="text"
                  maxLength={150}
                  value={draft.name}
                  onChange={e => setField('name', e.target.value)}
                  placeholder="Ej. Academia Solaris"
                  className={FIELD_CLASS}
                />
              </Field>

              <div>
                <span
                  id="world-assistant-type-label"
                  className="block text-xs font-semibold text-zinc-300 mb-1.5"
                >
                  Tipo de mundo
                </span>
                <div
                  role="group"
                  aria-labelledby="world-assistant-type-label"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                >
                  {WORLD_TYPES.map(type => {
                    const active = draft.world_type === type.value
                    return (
                      <button
                        key={type.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setField('world_type', type.value)}
                        className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                          active
                            ? 'border-accent bg-accent/15'
                            : 'border-bg-border bg-bg-card hover:border-accent/40'
                        }`}
                      >
                        <span
                          className={`block text-sm font-semibold ${
                            active ? 'text-white' : 'text-text-primary'
                          }`}
                        >
                          {type.label}
                        </span>
                        <span className="block text-[11px] leading-snug text-zinc-400 mt-0.5">
                          {type.description}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <Field id="world-assistant-description" label="Descripción">
                <textarea
                  id="world-assistant-description"
                  rows={4}
                  maxLength={2000}
                  value={draft.description}
                  onChange={e => setField('description', e.target.value)}
                  placeholder="Época, geografía y atmósfera del mundo..."
                  className={TEXTAREA_CLASS}
                />
              </Field>

              <Field id="world-assistant-rules" label="Reglas">
                <textarea
                  id="world-assistant-rules"
                  rows={5}
                  maxLength={4000}
                  value={draft.rules}
                  onChange={e => setField('rules', e.target.value)}
                  placeholder="Cómo funciona la magia, qué está prohibido, qué reglas obedece el narrador..."
                  className={TEXTAREA_CLASS}
                />
              </Field>

              <div className="border-t border-white/10 pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-300">Personajes del mundo</h3>
                  <span className="text-[10px] font-mono text-zinc-500">{cast.length}/{MAX_CAST}</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  El elenco que aparece en cada partida de este mundo. Se copia al empezar cada historia,
                  así que define aquí a los que siempre están.
                </p>

                {cast.map((personaje, index) => (
                  <div
                    key={index}
                    className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={100}
                        value={personaje.name}
                        onChange={e => updateCastMember(index, 'name', e.target.value)}
                        placeholder="Nombre (ej. Lyra Silverwood)"
                        aria-label={`Nombre del personaje ${index + 1}`}
                        className={FIELD_CLASS}
                      />
                      <button
                        type="button"
                        onClick={() => removeCastMember(index)}
                        aria-label={`Quitar personaje ${index + 1}`}
                        className="p-2 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={100}
                      value={personaje.role}
                      onChange={e => updateCastMember(index, 'role', e.target.value)}
                      placeholder="Rol (ej. Compañera de clase)"
                      aria-label={`Rol del personaje ${index + 1}`}
                      className={FIELD_CLASS}
                    />
                    <textarea
                      rows={3}
                      maxLength={1200}
                      value={personaje.description}
                      onChange={e => updateCastMember(index, 'description', e.target.value)}
                      placeholder="Cómo es, cómo habla y qué busca..."
                      aria-label={`Descripción del personaje ${index + 1}`}
                      className={TEXTAREA_CLASS}
                    />
                  </div>
                ))}

                <button
                  type="button"
                  onClick={addCastMember}
                  disabled={cast.length >= MAX_CAST}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  <Plus size={13} />
                  <span>{cast.length >= MAX_CAST ? `Máximo ${MAX_CAST}` : 'Añadir personaje'}</span>
                </button>
              </div>

              <div className="border-t border-white/10 pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-300">Sourcebook</h3>
                  <button type="button" onClick={addSection} className={SECONDARY_BUTTON_CLASS}>
                    <Plus size={13} />
                    <span>Añadir sección</span>
                  </button>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Reglas de conducta: cómo reaccionan los personajes, qué tono tiene cada escena y qué límites hay.
                  El narrador las recibe en cada turno, así que gasta contexto. Máximo recomendado: 2.000 caracteres.
                </p>

                {sourcebook.length === 0 && (
                  <p className="text-[11px] text-zinc-500 italic">Sin secciones todavía.</p>
                )}

                {sourcebook.map((seccion, index) => (
                  <div
                    key={index}
                    className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={120}
                        value={seccion.title}
                        onChange={e => updateSection(index, 'title', e.target.value)}
                        placeholder="Título (ej. En la habitación)"
                        aria-label={`Título de la sección ${index + 1}`}
                        className={FIELD_CLASS}
                      />
                      <button
                        type="button"
                        onClick={() => removeSection(index)}
                        aria-label={`Quitar sección ${index + 1}`}
                        className="p-2 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={200}
                      value={seccion.tags}
                      onChange={e => updateSection(index, 'tags', e.target.value)}
                      placeholder="Etiquetas separadas por comas"
                      aria-label={`Etiquetas de la sección ${index + 1}`}
                      className={FIELD_CLASS}
                    />
                    <textarea
                      rows={3}
                      maxLength={1200}
                      value={seccion.body}
                      onChange={e => updateSection(index, 'body', e.target.value)}
                      placeholder="Qué debe hacer el narrador en estas escenas..."
                      aria-label={`Texto de la sección ${index + 1}`}
                      className={TEXTAREA_CLASS}
                    />
                  </div>
                ))}
              </div>

              <Field id="world-assistant-tone" label="Tono">
                <input
                  id="world-assistant-tone"
                  type="text"
                  maxLength={300}
                  value={draft.tone}
                  onChange={e => setField('tone', e.target.value)}
                  placeholder="Ej. Épico y melancólico, con humor ligero"
                  className={FIELD_CLASS}
                />
              </Field>

              <Field id="world-assistant-visual-style" label="Estilo visual">
                <input
                  id="world-assistant-visual-style"
                  type="text"
                  maxLength={500}
                  value={draft.visual_style}
                  onChange={e => setField('visual_style', e.target.value)}
                  placeholder="Ej. Anime moderno, cielos amplios, luz dorada de atardecer"
                  className={FIELD_CLASS}
                />
              </Field>

              <Field id="world-assistant-image-prompt" label="Prompt para la imagen de fondo">
                <textarea
                  id="world-assistant-image-prompt"
                  rows={3}
                  maxLength={1000}
                  value={draft.image_prompt}
                  onChange={e => setField('image_prompt', e.target.value)}
                  placeholder="Escena de fondo del mundo para generar la portada..."
                  className={TEXTAREA_CLASS}
                />
              </Field>

              <div className="border-t border-white/10 pt-4 space-y-2.5">
                <h3 className="text-xs font-semibold text-zinc-300">Imagen de fondo</h3>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    disabled={!draft.image_prompt.trim()}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    <Copy size={13} />
                    <span aria-live="polite">{copiedPrompt ? 'Copiado' : 'Copiar prompt'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    disabled={uploadingImage}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    {uploadingImage ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-zinc-600 border-t-zinc-300 rounded-full animate-spin" />
                        <span>Subiendo...</span>
                      </>
                    ) : (
                      <>
                        <Upload size={13} />
                        <span>Subir imagen</span>
                      </>
                    )}
                  </button>

                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                  />
                </div>

                {imageError && (
                  <p role="alert" className="text-xs text-rose-300">
                    {imageError}
                  </p>
                )}

                {backgroundUrl && (
                  <div className="space-y-2">
                    <img
                      src={backgroundUrl}
                      alt="Imagen de fondo del mundo"
                      className="w-full h-32 object-cover rounded-xl border border-bg-border"
                    />
                    <button
                      type="button"
                      onClick={() => setBackgroundUrl('')}
                      className={SECONDARY_BUTTON_CLASS}
                    >
                      <Trash2 size={13} />
                      <span>Quitar imagen</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-white/10 space-y-2 shrink-0 bg-[#0e0f1a]/60">
              {createError && (
                <p role="alert" className="text-xs text-rose-300">
                  {createError}
                </p>
              )}

              <button
                type="button"
                onClick={handleCreateWorld}
                disabled={creating || !draft.name.trim()}
                className="btn-accent text-sm px-5 py-2.5 flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed w-full justify-center"
              >
                {creating ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-obsidian-deep/30 border-t-obsidian-deep rounded-full animate-spin" />
                    <span>Creando...</span>
                  </>
                ) : (
                  <>
                    <Wand2 size={16} />
                    <span>Crear mundo</span>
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
