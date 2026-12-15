/**
 * Dialog Parser Utilities — Pure parsing functions for visual novel / light novel text:
 * scene headers, dialogue lines, cast matching, avatar resolution, and suggested action options.
 */

export function findCastMember(name, castList) {
  if (!name || !castList || castList.length === 0) return null
  const cleanName = name.trim()
  const lower = cleanName.toLowerCase()

  // 1. Exact match in castList
  let found = castList.find(m => m.name?.toLowerCase().trim() === lower)
  if (found) return found

  // 2. Word boundary match:
  // e.g. "Reina Dia" inside "La Reina Dia", or "Lize" inside "Comandante Lize"
  // MUST use word boundary to prevent matching sub-words like "nero" in "cocinero" or "dinero"
  found = castList.find(m => {
    const mName = m.name?.trim()
    if (!mName || mName.length < 2) return false
    const escM = mName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`(?:^|[^a-záéíóúñ0-9])${escM}(?:$|[^a-záéíóúñ0-9])`, 'i').test(cleanName)) {
      return true
    }
    const escClean = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`(?:^|[^a-záéíóúñ0-9])${escClean}(?:$|[^a-záéíóúñ0-9])`, 'i').test(mName)) {
      return true
    }
    return false
  })
  if (found) return found

  // 3. Distinctive word token match (tokens >= 3 chars, excluding common Spanish particles)
  const stopWords = new Set(['del', 'los', 'las', 'por', 'con', 'una', 'uno', 'para', 'hacia', 'sobre', 'que'])
  const tokens = lower.split(/\s+/).filter(t => t.length >= 3 && !stopWords.has(t))
  found = castList.find(m => {
    const mTokens = m.name?.toLowerCase().trim().split(/\s+/).filter(t => t.length >= 3 && !stopWords.has(t)) || []
    return tokens.some(t => mTokens.includes(t))
  })
  return found || null
}

const BILINGUAL_FACTION_ROOTS = [
  ['demon', 'demonio', 'demonia', 'demoniac', 'infernal'],
  ['elf', 'elv', 'elfo', 'elfa', 'elfic'],
  ['human', 'humano', 'humana', 'mortal', 'aldean'],
  ['orco', 'orc'],
  ['enano', 'dwarf', 'dwarv'],
  ['bandid', 'ladron', 'thief', 'bandit', 'asaltante'],
  ['mercader', 'comerciante', 'merchant', 'vendedor', 'tendero'],
  ['guardia', 'soldado', 'guard', 'soldier', 'centinela', 'caballero', 'knight'],
  ['slifer', 'rojo'],
  ['obelisk', 'azul'],
  ['ra', 'amarillo'],
]

function normalizeForMatch(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]/gu, '')
    .trim()
}

export function findAvatarFor(name, character, castList, archetypes = [], role = '') {
  if (!name) return null
  const member = findCastMember(name, castList)
  if (member?.avatar_path) return member.avatar_path

  // Check character (protagonist)
  if (character?.name) {
    const cleanName = name.trim()
    const lower = cleanName.toLowerCase()
    const cName = character.name.trim()
    const cLow = cName.toLowerCase()
    const escC = cName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const escClean = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const matchesProtag =
      cLow === lower ||
      new RegExp(`(?:^|[^a-záéíóúñ0-9])${escC}(?:$|[^a-záéíóúñ0-9])`, 'i').test(cleanName) ||
      new RegExp(`(?:^|[^a-záéíóúñ0-9])${escClean}(?:$|[^a-záéíóúñ0-9])`, 'i').test(cName)
    if (matchesProtag && character.avatar_path) {
      return character.avatar_path
    }
  }

  // Check Archetypes / Generic Groups
  const archList = Array.isArray(archetypes)
    ? archetypes
    : Array.isArray(archetypes?.list)
      ? archetypes.list
      : []

  if (archList.length > 0) {
    const rawCombined = `${name} ${role || ''}`
    const normCombined = normalizeForMatch(rawCombined)
    const lowerName = normalizeForMatch(name)

    for (const arch of archList) {
      if (!arch) continue
      const hasAnyImg = arch.image_url || arch.image_male_url || arch.image_female_url
      if (!hasAnyImg) continue

      const normArchName = normalizeForMatch(arch.name)
      const rawKeywords = arch.keywords
        ? arch.keywords.split(/[,;]+/).map(normalizeForMatch).filter(Boolean)
        : []

      const allTerms = [normArchName, ...rawKeywords].filter(Boolean)

      // 1. Direct or substring matching
      let matched = allTerms.some(term => {
        if (!term || term.length < 3) return false
        return normCombined.includes(term) || term.includes(lowerName)
      })

      // 2. Bilingual root family matching (e.g. "Demons" matches "Guardia Demoníaco")
      if (!matched) {
        for (const family of BILINGUAL_FACTION_ROOTS) {
          const archInFamily = allTerms.some(t => family.some(root => t.includes(root)))
          const speakerInFamily = family.some(root => normCombined.includes(root))
          if (archInFamily && speakerInFamily) {
            matched = true
            break
          }
        }
      }

      // 3. Stems (remove plural endings like s, es, os, as)
      if (!matched) {
        const stems = allTerms
          .map(w => w.replace(/(s|es|os|as)$/i, ''))
          .filter(w => w.length >= 4)
        if (stems.some(s => normCombined.includes(s))) {
          matched = true
        }
      }

      if (matched) {
        const isFemale = /\b(elfa|demonia|humana|chica|mujer|femenin[ao]|guerrera|maga|sacerdotisa|dama|soldada|centinela elfa|reina|princesa|alumna|estudiante mujer|female|woman|girl)\b/i.test(normCombined)
        const isMale = /\b(elfo|demonio|demoniaco|humano|chico|hombre|masculin[ao]|guerrero|mago|sacerdote|caballero|soldado|centinela|rey|príncipe|alumno|estudiante hombre|male|man|boy)\b/i.test(normCombined)

        if (isFemale && arch.image_female_url) return arch.image_female_url
        if (isMale && arch.image_male_url) return arch.image_male_url
        return arch.image_url || arch.image_male_url || arch.image_female_url || null
      }
    }
  }

  return null
}

export function findRoleFor(name, character, castList) {
  if (!name) return null
  const member = findCastMember(name, castList)
  if (member?.role) return member.role
  return null
}

export function findRelationshipFor(name, character, castList) {
  if (!name) return null
  const member = findCastMember(name, castList)
  if (member?.relationship) return member.relationship
  return null
}

export function isAddressingMember(text, memberName) {
  if (!text || !memberName) return false
  const tokens = [memberName, ...memberName.split(/\s+/).filter(t => t.length >= 3)]
  for (const t of tokens) {
    const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Direct address at start of dialogue (e.g. "Blair,", "¡Blair!", "—Blair...", "Oye Blair,")
    const vocativeStart = new RegExp(`^[“"«'—–-]?\\s*(?:[¡¿])?\\s*(?:oye|mira|hola|vamos|tranquil[ao]|buenas?|shh|escucha)?\\s*${esc}[,!?:;.…—–-]`, 'i')
    if (vocativeStart.test(text)) return true

    // Vocative comma / dash in dialogue (e.g. "...lo sé, Blair, pero...", "...gracias, Blair.")
    const vocativeMid = new RegExp(`[,—–-]\\s*${esc}[,!?:;.…—–-]`, 'i')
    if (vocativeMid.test(text)) return true
  }
  return false
}

export function extractSuggestedOptions(raw) {
  if (!raw) return []
  const match = raw.match(/OPCIONES:\s*([\s\S]+?)(?:$)/i)
  if (!match) return []
  const lines = match[1].split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const results = []
  for (const l of lines) {
    const cleaned = l.replace(/^\d+[\.\)]\s*/, '').trim()
    if (!cleaned) continue
    const quoteMatch = cleaned.match(/^(.*?)[“"']([^"”']+)["”']\s*$/)
    if (quoteMatch) {
      results.push({
        rawText: cleaned,
        action: quoteMatch[1].trim(),
        quote: `“${quoteMatch[2].trim()}”`
      })
    } else {
      results.push({
        rawText: cleaned,
        action: '',
        quote: cleaned
      })
    }
  }
  return results.slice(0, 3)
}

export function parseDialogueParts(text, isDashDialogue = false) {
  if (!text) return []
  const trimmed = text.trim()
  if (!trimmed) return []

  const startsWithDash = /^[—–]/.test(trimmed)
  const containsDash = /[—–]/.test(trimmed)

  // Acción primero y voz después: "*Ladea la cabeza.* —Dos que se esconden..."
  // Se separan en dos bloques. Va antes del guion largo, que si no se lo come.
  const accionPrimero = trimmed.match(/^\*([^*\n]+)\*\s*([\s\S]+)$/)
  if (accionPrimero && accionPrimero[2].trim()) {
    const voz = accionPrimero[2].trim().replace(/^[—–]\s*/, '')
    return [
      { type: 'narration', text: `*${accionPrimero[1].trim()}*` },
      { type: 'speech', text: voz },
    ]
  }

  // Em-dash dialogue line (Spanish novel typography convention: —Speech— Narration —Speech—)
  if (isDashDialogue || startsWithDash || (containsDash && !/^[“"«]/.test(trimmed))) {
    const cleanDashText = trimmed.replace(/^[—–\s-]+/, '').replace(/[—–\s-]+$/, '').trim()
    const pieces = cleanDashText.split(/[—–]/).map(p => p.trim()).filter(Boolean)
    if (pieces.length > 0) {
      const parts = []
      pieces.forEach((piece, idx) => {
        // Even index (0, 2, 4): Spoken dialogue
        // Odd index (1, 3, 5): Narrative reporting clause (e.g. "resonó la voz de Lilith...")
        if (idx % 2 === 0) {
          parts.push({ type: 'speech', text: piece })
        } else {
          parts.push({ type: 'narration', text: piece })
        }
      })
      return parts
    }
  }

  // If there are no quotes, check if it's purely an action *...* or speech
  if (!/["“”«»]/.test(trimmed)) {
    if (/^\*[^*]+\*$/.test(trimmed)) {
      return [{ type: 'narration', text: trimmed }]
    }
    return [{ type: 'speech', text: trimmed }]
  }

  const parts = []
  const quoteRegex = /([“"«])([^"”»]*?)([”"»]|$)/g
  let lastIndex = 0
  let match

  while ((match = quoteRegex.exec(trimmed)) !== null) {
    if (match.index > lastIndex) {
      const narrationText = trimmed.substring(lastIndex, match.index)
      if (narrationText.trim()) {
        parts.push({ type: 'narration', text: narrationText })
      }
    }

    const quoteContent = match[2]
    const closeQuote = match[3]

    if (quoteContent || closeQuote) {
      const formattedQuote = `“${quoteContent}${closeQuote ? '”' : ''}`
      parts.push({ type: 'speech', text: formattedQuote })
    }

    lastIndex = quoteRegex.lastIndex
    if (match[0].length === 0) {
      quoteRegex.lastIndex++
    }
  }

  if (lastIndex < trimmed.length) {
    const remaining = trimmed.substring(lastIndex)
    if (remaining.trim()) {
      parts.push({ type: 'narration', text: remaining })
    }
  }

  return parts.length > 0 ? parts : [{ type: 'speech', text: trimmed }]
}

export function splitLocationAndProse(str) {
  if (!str) return { loc: '', prose: '' }
  const trimmed = str.trim()
  if (trimmed.length < 100 && !trimmed.includes('.')) {
    return { loc: trimmed, prose: '' }
  }

  // 1. Academia GX or known world name followed by capital + lowercase narrative
  const mWorld = trimmed.match(/^([\s\S]*?\b(?:Academia\s+GX|Valoria|Isla\s+[A-ZÁÉÍÓÚÑ][a-zñáéíóú]+))\s+([A-ZÁÉÍÓÚÑ][a-zñáéíóú]+[\s\S]*)$/)
  if (mWorld) {
    return { loc: mWorld[1].trim(), prose: mWorld[2].trim() }
  }

  // 2. Sentence starter after at least 15 chars of location
  const mStarter = trimmed.match(/^(.{15,}?)\s+\b(Tus?|El|La|Los|Las|Un|Una|Unos|Unas|Te|Me|Se|Nos|Mi|Mis|Su|Sus|Sin embargo|Mientras|Cuando|Luego|Después|Al|Pronto|De repente|En eso|Sientes|Miras|Observas|Escuchas|Caminas|Avanzas|Corres|Ves|Notas|Quedas)\b\s+([a-zñáéíóú]+[\s\S]*)$/i)
  if (mStarter) {
    return { loc: mStarter[1].trim(), prose: (mStarter[2] + ' ' + mStarter[3]).trim() }
  }

  // 3. First period followed by capital letter
  const mPeriod = trimmed.match(/^(.{15,}?)\s+([A-ZÁÉÍÓÚÑ][a-zñáéíóú]+[^.?!]*[.?!][\s\S]*)$/)
  if (mPeriod) {
    return { loc: mPeriod[1].trim(), prose: mPeriod[2].trim() }
  }

  return { loc: trimmed, prose: '' }
}

export function parseMissionText(text) {
  if (!text) return null
  const headerMatch = text.match(/⚜️?\s*Misi[oó]n\s*[-—–]\s*([^\n·|•]+?)(?:\s*[·•]\s*([^\n|]+))?(?:\n|$)/i)
  const title = headerMatch ? headerMatch[1].trim() : 'Misión'
  const issuer = headerMatch && headerMatch[2] ? headerMatch[2].trim() : ''

  const diffMatch = text.match(/Dificultad\s*([★☆]+|\d+\/\d+)/i)
  const difficulty = diffMatch ? diffMatch[1].trim() : '★☆☆'

  const descMatch = text.match(/\|\s*Contenido\s*\|\s*([^|\n]+)/i)
  const description = descMatch ? descMatch[1].trim() : ''

  const exitoMatch = text.match(/\|\s*[ÉE]xito\s*\|\s*([^|\n]+)/i)
  const exitoStr = exitoMatch ? exitoMatch[1].trim() : ''

  const falloMatch = text.match(/\|\s*Fallo\s*\|\s*([^|\n]+)/i)
  const falloStr = falloMatch ? falloMatch[1].trim() : ''

  let rewardGold = 0
  if (exitoStr) {
    const goldMatch = exitoStr.match(/(?:\+|\b)(\d+)\s*(?:Oro|Cristales|Monedas|💎|Coins|Gold)/i) || exitoStr.match(/\+(\d+)/)
    if (goldMatch) {
      rewardGold = parseInt(goldMatch[1], 10) || 0
    }
  }

  // Parse factions
  const factionShifts = []
  if (exitoStr) {
    const facMatches = [...exitoStr.matchAll(/([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*([+-]\d+)\s*(%|zonas?|distritos?|pts)?/gi)]
    for (const m of facMatches) {
      factionShifts.push({
        name: m[1],
        delta: parseInt(m[2], 10),
        unit: m[3] ? m[3].trim() : ''
      })
    }
  }

  // Parse affinity target
  let affinityTarget = null
  if (exitoStr) {
    const affMatch = exitoStr.match(/(?:⚔️|🌿|🔥|💖)?\s*([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*[▲+]/)
    if (affMatch) {
      affinityTarget = affMatch[1].trim()
    }
  }

  // Parse failure factions
  const failureFactionShifts = []
  let failureNarrative = falloStr
  if (falloStr) {
    const failMatches = [...falloStr.matchAll(/([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*([+-]\d+)\s*(%|zonas?|distritos?|pts)?/gi)]
    for (const m of failMatches) {
      failureFactionShifts.push({
        name: m[1],
        delta: parseInt(m[2], 10),
        unit: m[3] ? m[3].trim() : ''
      })
    }
    if (failureFactionShifts.length > 0) {
      failureNarrative = falloStr
        .replace(/([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*([+-]\d+)\s*(%|zonas?|distritos?|pts)?/gi, '')
        .replace(/^[·•\s-]+|[·•\s-]+$/g, '')
        .replace(/[·•]\s*[·•]/g, '·')
        .trim()
    }
  }

  return {
    title,
    issuer,
    difficulty,
    description,
    exitoStr,
    falloStr,
    rewardGold,
    factionShifts,
    failureFactionShifts,
    failureNarrative,
    affinityTarget,
  }
}

export function parseContent(raw, castList = [], protagonistName = '') {
  if (!raw) return []

  // Replace any unescaped prompt variables before parsing
  const resolvedProtag = (protagonistName || '').trim() || 'tú'
  let cleanRaw = raw.replace(/\{\{user\}\}/gi, resolvedProtag)

  // If there's an OPCIONES section, remove it from prose parsing
  cleanRaw = cleanRaw.replace(/OPCIONES:\s*[\s\S]*$/i, '').trim()

  // Protocolo zeta: cada línea empieza por @Nombre: y el resto es diálogo.
  // Se convierte al formato interno 💬 Nombre | ... para no tocar el resto del parser.
  cleanRaw = cleanRaw.replace(
    /^[ \t]*[@\uFF20]\s*([^:\n\uFF1A]{1,50}?)[ \t]*[:\uFF1A][ \t]*(.*)$/gmu,
    (linea, nombre, resto) => {
      const n = (nombre || '').trim()
      if (!n) return resto
      if (/^(narrator|narrador|narradora|narraci[oó]n|[내나ナ]레?ーター)$/i.test(n)) return resto
      return `💬 ${n} | ${resto}`
    }
  )

  // 1. Ensure newlines before 💬 if merged onto the same line
  cleanRaw = cleanRaw.replace(/(?<!\n)\s*(💬\s*[^|\n:]+\s*[|:])/gu, '\n\n$1')

  const segments = []
  const lines = cleanRaw.split(/\r?\n/)
  let currentProse = []
  let lastSpeaker = null
  let pendingSpeaker = null

  const knownCastNames = (castList || []).map(c => c?.name?.trim()).filter(Boolean)
  const protagLower = (protagonistName || '').toLowerCase().trim()
  const protagTokens = protagLower ? protagLower.split(/\s+/).filter(t => t.length >= 3) : []

  const isProtagMentioned = (text) => {
    if (!protagLower || !text) return false
    const escaped = protagLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) return true
    return protagTokens.some(tok => {
      const escTok = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return new RegExp(`\\b${escTok}\\b`, 'i').test(text)
    })
  }

  const isProtagActionOrSpeech = (text) => {
    if (!text) return false
    if (isProtagMentioned(text)) return true
    // 2nd-person speech verbs (typical in Spanish second-person CYOA / RPG narrative)
    if (/\b(?:le\s+)?(?:dijiste|preguntaste|comentaste|susurraste|exclamaste|respondiste|murmuraste|declaraste|aseguraste|pediste|suplicaste|indicaste|ordenaste|gritaste|dices|preguntas|comentas|susurras)\b/i.test(text)) return true
    // Continuous / compound 2nd-person verbs
    if (/\b(?:estabas|estuviste|has estado)\s+(?:diciendo|hablando|explicando|susurrando|asegurando|preguntando)\b/i.test(text)) return true
    // 1st-person speech verbs (if written in first person)
    if (/\b(?:dije|respondí|comenté|pregunté|ordené|asentí|susurré|murmuré|declaré|aseguré|pedí)\b/i.test(text)) return true
    // 2nd-person physical/emotional actions directed at NPC
    if (/\b(?:te\s+acercaste|apoyaste\s+tus|le\s+colocaste|le\s+diste|le\s+tomaste|le\s+acariciaste|la\s+abrazaste|lo\s+abrazaste|mirándola|mirándolo|inclinabas|besaste)\b/i.test(text)) return true
    return false
  }

  function flushProse() {
    if (currentProse.length > 0) {
      const text = currentProse.join('\n').trim()
      if (text) {
        segments.push({ type: 'prose', content: text })
      }
      currentProse = []
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      currentProse.push('')
      continue
    }

    // 0. Mission Card (e.g. ⚜️ Misión — Title · Issuer)
    if (trimmed.startsWith('⚜️') || /^⚜️?\s*Misi[oó]n\s*[-—–]/i.test(trimmed)) {
      flushProse()
      const missionLines = [line]
      while (
        i + 1 < lines.length &&
        (lines[i + 1].trim().startsWith('|') || lines[i + 1].trim().startsWith('⚜️') || !lines[i + 1].trim() || lines[i + 1].trim().startsWith('-'))
      ) {
        if (/^\|?\s*D\d+\s*\|/i.test(lines[i + 1].trim()) || lines[i + 1].trim().startsWith('💬')) {
          break
        }
        i++
        missionLines.push(lines[i])
        if (/\|\s*Fallo\s*\|/i.test(lines[i])) {
          break
        }
      }
      const rawMissionText = missionLines.join('\n')
      const parsedMission = parseMissionText(rawMissionText)
      segments.push({ type: 'mission_card', mission: parsedMission, raw: rawMissionText })
      continue
    }

    // 1. Scene Header (e.g. | D9 | Año Imperial... | ... )
    const isSceneHeader = (/^\|?\s*D\d+\s*\|/i.test(trimmed) && trimmed.split('|').filter(Boolean).length >= 3) ||
      (/^\|?\s*D[íi]a\s*\d+\s*\|/i.test(trimmed) && trimmed.split('|').filter(Boolean).length >= 3) ||
      (trimmed.startsWith('|') && /Año Imperial|Año \d|Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo|\b\d{1,2}:\d{2}\b/i.test(trimmed) && trimmed.split('|').length >= 4)
    if (isSceneHeader) {
      const pipeParts = trimmed.split('|')
      if (pipeParts.length >= 7) {
        const locCandidate = pipeParts[6] || ''
        const extraPipes = pipeParts.slice(7).join('|').trim()
        const { loc, prose } = splitLocationAndProse(locCandidate)
        const cleanHeaderTokens = pipeParts.slice(0, 6)
        cleanHeaderTokens.push(` ${loc} `)
        const cleanHeader = cleanHeaderTokens.join('|').trim()

        flushProse()
        segments.push({ type: 'scene_header', raw: cleanHeader })

        const fullProse = [prose, extraPipes].filter(Boolean).join(' ').trim()
        if (fullProse) {
          currentProse.push(fullProse)
        }
        continue
      }
      flushProse()
      segments.push({ type: 'scene_header', raw: trimmed })
      continue
    }

    // 2. INFO / Status Box
    if (trimmed.startsWith('INFO') || trimmed.startsWith('ESTADO')) {
      flushProse()
      const infoLines = [line]
      while (
        i + 1 < lines.length &&
        !lines[i + 1].trim().startsWith('💬') &&
        !lines[i + 1].trim().startsWith('|') &&
        !lines[i + 1].trim().startsWith('OPCIONES')
      ) {
        i++
        infoLines.push(lines[i])
      }
      segments.push({ type: 'info', content: infoLines.join('\n') })
      continue
    }

    // 2b. RPG Status / HUD Block (e.g. ⭐ Grado / ⭐ Rango / 💷 Fondos / [Afinidad] / 🗓️ Agenda / [Comandos] / [Reputación])
    const isStatusStart = /^⭐\s*(?:Grado|Rango):/i.test(trimmed) || /^💷\s*Fondos:/i.test(trimmed) || trimmed === '[Afinidad]' || trimmed.startsWith('🎯 Misión:') || trimmed.startsWith('🗓️ Agenda:') || /^\[?(?:COMANDOS|REPUTACI[OÓ]N|ESTADO DE LA PARTIDA)\]?/i.test(trimmed)
    if (isStatusStart) {
      flushProse()
      const statusLines = [line]
      while (
        i + 1 < lines.length &&
        !lines[i + 1].trim().startsWith('💬') &&
        !lines[i + 1].trim().startsWith('|') &&
        !lines[i + 1].trim().startsWith('OPCIONES') &&
        !/^⚜️?\s*Misi[oó]n/i.test(lines[i + 1].trim())
      ) {
        i++
        statusLines.push(lines[i])
      }
      segments.push({ type: 'info', content: 'ESTADO DE LA PARTIDA\n' + statusLines.join('\n') })
      continue
    }

    // 3. Character dialogue with 💬 Name | "Quote" Narration
    const emojiMatch = trimmed.match(/^💬\s*([^|\n:]+)\s*[|:]\s*(.*)$/)
    if (emojiMatch) {
      flushProse()
      const speaker = emojiMatch[1].trim()
      const rest = emojiMatch[2].trim()

      const matchedMember = findCastMember(speaker, castList)
      const canonicalSpeaker = matchedMember?.name || speaker

      const parts = parseDialogueParts(rest)
      segments.push({
        type: 'dialog',
        speaker: canonicalSpeaker,
        parts,
        quote: rest,
        narration: ''
      })
      lastSpeaker = canonicalSpeaker
      pendingSpeaker = null
      continue
    }

    // 4. Legacy tag [PERSONAJE: Name]
    const personMatch = trimmed.match(/^\[PERSONAJE:\s*([^\]]+)\]\s*(.*)$/i)
    if (personMatch) {
      flushProse()
      const speaker = personMatch[1].trim()
      const rest = personMatch[2].trim()
      const matchedMember = findCastMember(speaker, castList)
      const canonicalSpeaker = matchedMember?.name || speaker
      segments.push({
        type: 'dialog',
        speaker: canonicalSpeaker,
        parts: parseDialogueParts(rest),
        quote: rest,
        narration: ''
      })
      lastSpeaker = canonicalSpeaker
      pendingSpeaker = null
      continue
    }

    // 5. Legacy tag [NARRADOR]
    const narratorMatch = trimmed.match(/^\[NARRADOR\]\s*(.*)$/i)
    if (narratorMatch) {
      flushProse()
      segments.push({
        type: 'prose',
        content: narratorMatch[1].trim()
      })
      continue
    }

    // 6. Explicit Name prefix e.g. Tobi: "..." or **Tobi**: "..." or Instructor: "..."
    const prefixMatch = trimmed.match(/^(?:\*\*)?([A-Za-zÁÉÍÓÚáéíóúñÑ0-9\s]+?)(?:\*\*)?\s*[:|]\s*(["“'—–-].*)$/)
    if (prefixMatch) {
      const candidate = prefixMatch[1].trim()
      const matchedMember = findCastMember(candidate, castList)
      if (matchedMember && !isProtagMentioned(candidate)) {
        flushProse()
        const rest = prefixMatch[2].trim()
        segments.push({
          type: 'dialog',
          speaker: matchedMember.name,
          parts: parseDialogueParts(rest),
          quote: rest,
          narration: ''
        })
        lastSpeaker = matchedMember.name
        pendingSpeaker = null
        continue
      }
    }

    // 7. Check if line is an NPC speech introduction ending in ':' (e.g. "Instructor entonces te invita:")
    if (trimmed.endsWith(':') && !isProtagActionOrSpeech(trimmed)) {
      let introSpeaker = null
      for (const m of (castList || [])) {
        if (!m?.name || isProtagMentioned(m.name)) continue
        const tokens = [m.name, ...m.name.split(/\s+/).filter(t => t.length >= 4)]
        if (tokens.some(t => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'i').test(trimmed))) {
          introSpeaker = m.name
          break
        }
      }
      if (introSpeaker) {
        pendingSpeaker = introSpeaker
        currentProse.push(line)
        continue
      }
    }

    // 8. Check if line starts with dialogue quotes and is spoken by an NPC
    const isQuotedLine = /^["“«]/.test(trimmed)
    if (isQuotedLine) {
      let speakerForLine = null

      if (pendingSpeaker && !isAddressingMember(trimmed, pendingSpeaker)) {
        speakerForLine = pendingSpeaker
      }

      // If no pending speaker, check if line attributes speech to an NPC outside quotes
      if (!speakerForLine) {
        const outsideQuotes = trimmed.replace(/["“«][^"”»]*["”»]/g, '').trim()
        if (outsideQuotes && !isProtagActionOrSpeech(outsideQuotes)) {
          for (const m of (castList || [])) {
            if (!m?.name || isProtagMentioned(m.name)) continue
            const tokens = [m.name, ...m.name.split(/\s+/).filter(t => t.length >= 4)]
            if (tokens.some(t => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'i').test(outsideQuotes))) {
              if (!isAddressingMember(trimmed, m.name)) {
                speakerForLine = m.name
                break
              }
            }
          }
        }
      }

      // If still no speaker, check if previous non-empty line introduced an NPC speaking
      if (!speakerForLine) {
        const nonEmptyProse = currentProse.filter(p => p.trim())
        const prevLine = nonEmptyProse.length > 0 ? nonEmptyProse[nonEmptyProse.length - 1] : ''
        if (prevLine && !isProtagActionOrSpeech(prevLine)) {
          const hasSpeechCue = prevLine.trim().endsWith(':') ||
            /\b(dijo|dice|coment[oó]|comenta|pregunt[oó]|pregunta|respondi[oó]|responde|orden[oó]|ordena|murmur[oó]|murmura|exclam[oó]|exclama|declar[oó]|declara|indic[oó]|indica|asinti[oó]|asiente)\b/i.test(prevLine)

          if (hasSpeechCue) {
            for (const m of (castList || [])) {
              if (!m?.name || isProtagMentioned(m.name)) continue
              const tokens = [m.name, ...m.name.split(/\s+/).filter(t => t.length >= 4)]
              if (tokens.some(t => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'i').test(prevLine))) {
                if (!isAddressingMember(trimmed, m.name)) {
                  speakerForLine = m.name
                  break
                }
              }
            }
          }
        }
      }

      if (speakerForLine) {
        flushProse()
        segments.push({
          type: 'dialog',
          speaker: speakerForLine,
          parts: parseDialogueParts(trimmed),
          quote: trimmed,
          narration: ''
        })
        lastSpeaker = speakerForLine
        pendingSpeaker = trimmed.endsWith(':') ? speakerForLine : null
        continue
      }
    }
    pendingSpeaker = null

    // 9. Em-dash dialogue line (e.g. —Tienes razón... or –Tienes razón... or --Tienes razón...)
    const isDashDialog = /^([—–]|--|- )/.test(trimmed)
    if (isDashDialog) {
      if (isProtagActionOrSpeech(trimmed)) {
        currentProse.push(line)
        continue
      }

      let detectedSpeaker = null
      for (const name of knownCastNames) {
        if (isProtagMentioned(name)) continue
        const reg = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'i')
        if (reg.test(trimmed) && !isAddressingMember(trimmed, name)) {
          detectedSpeaker = name
          break
        }
      }

      // If no speaker was mentioned on this exact line, check preceding prose or last active speaker
      if (!detectedSpeaker) {
        const nonEmptyProse = currentProse.filter(p => p.trim())
        const prevLine = nonEmptyProse.length > 0 ? nonEmptyProse[nonEmptyProse.length - 1] : ''
        if (prevLine && !isProtagActionOrSpeech(prevLine)) {
          for (const name of knownCastNames) {
            if (isProtagMentioned(name)) continue
            const reg = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'i')
            if (reg.test(prevLine)) {
              detectedSpeaker = name
              break
            }
          }
        }
      }

      if (!detectedSpeaker && lastSpeaker) {
        detectedSpeaker = lastSpeaker
      }

      if (detectedSpeaker) {
        flushProse()
        const cleanText = trimmed.replace(/^[—–\s-]+/, '').trim()
        segments.push({
          type: 'dialog',
          speaker: detectedSpeaker,
          parts: parseDialogueParts(cleanText, true),
          quote: cleanText,
          narration: ''
        })
        lastSpeaker = detectedSpeaker
        continue
      }

      currentProse.push(line)
      continue
    }

    currentProse.push(line)
  }

  flushProse()
  return segments
}

export function extractAllSpeakers(raw, castList = [], protagonistName = '') {
  if (!raw) return []
  const seen = new Set()
  const result = []

  // Match 💬 Name | or 💬 Name:
  const emojiMatches = [...raw.matchAll(/💬\s*([^|\n:"']+)\s*[|:]/gu)]
  for (const m of emojiMatches) {
    const name = m[1].trim()
    if (name && !seen.has(name)) {
      seen.add(name)
      result.push(name)
    }
  }

  // Match [PERSONAJE: Name]
  const tagMatches = [...raw.matchAll(/\[PERSONAJE:\s*([^\]]+)\]/gi)]
  for (const m of tagMatches) {
    const name = m[1].trim()
    if (name && !seen.has(name)) {
      seen.add(name)
      result.push(name)
    }
  }

  // Also check castList-detected dialogs
  if (castList && castList.length > 0) {
    const segs = parseContent(raw, castList, protagonistName)
    for (const s of segs) {
      if (s.type === 'dialog' && s.speaker && !seen.has(s.speaker)) {
        seen.add(s.speaker)
        result.push(s.speaker)
      }
    }
  }

  return result
}

export function extractLastSpeaker(raw, castList = [], protagonistName = '') {
  const all = extractAllSpeakers(raw, castList, protagonistName)
  return all.length > 0 ? all[all.length - 1] : null
}
