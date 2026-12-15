import React, { useId } from 'react'
import clsx from 'clsx'

export const DICE_CONFIG = {
  4: {
    sides: 4,
    name: 'd4',
    title: 'Tetraedro',
    colorName: 'Cyan Místico',
    primary: '#38bdf8',
    secondary: '#0284c7',
    glow: 'rgba(56, 189, 248, 0.45)',
    glowClass: 'group-hover:shadow-[0_0_16px_rgba(56,189,248,0.4)]',
    activeBg: 'bg-sky-500/15',
    activeBorder: 'border-sky-500/60',
    activeRing: 'ring-sky-400/50 shadow-[0_0_20px_rgba(56,189,248,0.35)]',
  },
  6: {
    sides: 6,
    name: 'd6',
    title: 'Cubo',
    colorName: 'Esmeralda',
    primary: '#34d399',
    secondary: '#059669',
    glow: 'rgba(52, 211, 153, 0.45)',
    glowClass: 'group-hover:shadow-[0_0_16px_rgba(52,211,153,0.4)]',
    activeBg: 'bg-emerald-500/15',
    activeBorder: 'border-emerald-500/60',
    activeRing: 'ring-emerald-400/50 shadow-[0_0_20px_rgba(52,211,153,0.35)]',
  },
  8: {
    sides: 8,
    name: 'd8',
    title: 'Octaedro',
    colorName: 'Ámbar Solar',
    primary: '#fbbf24',
    secondary: '#d97706',
    glow: 'rgba(251, 191, 36, 0.45)',
    glowClass: 'group-hover:shadow-[0_0_16px_rgba(251,191,36,0.4)]',
    activeBg: 'bg-amber-500/15',
    activeBorder: 'border-amber-500/60',
    activeRing: 'ring-amber-400/50 shadow-[0_0_20px_rgba(251,191,36,0.35)]',
  },
  10: {
    sides: 10,
    name: 'd10',
    title: 'Decaedro',
    colorName: 'Fuego Carmesí',
    primary: '#fb923c',
    secondary: '#ea580c',
    glow: 'rgba(251, 146, 60, 0.45)',
    glowClass: 'group-hover:shadow-[0_0_16px_rgba(251,146,60,0.4)]',
    activeBg: 'bg-orange-500/15',
    activeBorder: 'border-orange-500/60',
    activeRing: 'ring-orange-400/50 shadow-[0_0_20px_rgba(251,146,60,0.35)]',
  },
  12: {
    sides: 12,
    name: 'd12',
    title: 'Dodecaedro',
    colorName: 'Rubí Astral',
    primary: '#f43f5e',
    secondary: '#be123c',
    glow: 'rgba(244, 63, 94, 0.45)',
    glowClass: 'group-hover:shadow-[0_0_16px_rgba(244,63,94,0.4)]',
    activeBg: 'bg-rose-500/15',
    activeBorder: 'border-rose-500/60',
    activeRing: 'ring-rose-400/50 shadow-[0_0_20px_rgba(244,63,94,0.35)]',
  },
  20: {
    sides: 20,
    name: 'd20',
    title: 'Icosaedro',
    colorName: 'Oro de los Reyes',
    primary: '#e2b868',
    secondary: '#b88a38',
    glow: 'rgba(226, 184, 104, 0.6)',
    glowClass: 'group-hover:shadow-[0_0_20px_rgba(226,184,104,0.5)]',
    activeBg: 'bg-accent/20',
    activeBorder: 'border-accent/70',
    activeRing: 'ring-accent/60 shadow-[0_0_25px_rgba(226,184,104,0.4)]',
  },
  100: {
    sides: 100,
    name: 'd100',
    title: 'Porcentual',
    colorName: 'Vacío Cósmico',
    primary: '#c084fc',
    secondary: '#9333ea',
    glow: 'rgba(192, 132, 252, 0.45)',
    glowClass: 'group-hover:shadow-[0_0_16px_rgba(192,132,252,0.4)]',
    activeBg: 'bg-purple-500/15',
    activeBorder: 'border-purple-500/60',
    activeRing: 'ring-purple-400/50 shadow-[0_0_20px_rgba(192,132,252,0.35)]',
  },
}

export const DICE_TYPES = Object.values(DICE_CONFIG)

/**
 * PolyhedralDieIcon
 * Renders a crisp, 3D-shaded faceted RPG die in SVG with specular lighting and optional value display.
 */
export function PolyhedralDieIcon({
  sides = 20,
  value = undefined,
  size = 40,
  className = '',
  isCritSuccess = false,
  isCritFail = false,
  isMax = false,
}) {
  const rawId = useId()
  const uid = rawId.replace(/[:]/g, '')
  const cfg = DICE_CONFIG[sides] || DICE_CONFIG[20]

  // Render d4 Tetrahedron
  if (sides === 4) {
    const f1 = `${uid}-d4-f1`
    const f2 = `${uid}-d4-f2`
    const f3 = `${uid}-d4-f3`
    const glow = `${uid}-d4-glow`
    return (
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className={clsx('overflow-visible shrink-0 transition-transform duration-200', className)}
      >
        <defs>
          <linearGradient id={f1} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#bae6fd" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
          <linearGradient id={f2} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0369a1" />
          </linearGradient>
          <linearGradient id={f3} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#0c4a6e" />
            <stop offset="100%" stopColor="#075985" />
          </linearGradient>
          <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#38bdf8" floodOpacity="0.45" />
          </filter>
        </defs>
        <g filter={`url(#${glow})`}>
          {/* Left Face */}
          <polygon points="24,6 24,28 7,39" fill={`url(#${f1})`} stroke="rgba(255,255,255,0.7)" strokeWidth="0.8" strokeLinejoin="round" />
          {/* Right Face */}
          <polygon points="24,6 41,39 24,28" fill={`url(#${f2})`} stroke="rgba(255,255,255,0.7)" strokeWidth="0.8" strokeLinejoin="round" />
          {/* Bottom Face */}
          <polygon points="7,39 24,28 41,39" fill={`url(#${f3})`} stroke="rgba(255,255,255,0.35)" strokeWidth="0.8" strokeLinejoin="round" />
          {/* Center Ridge Highlight */}
          <line x1="24" y1="6" x2="24" y2="28" stroke="rgba(255,255,255,0.85)" strokeWidth="1" strokeLinecap="round" />
        </g>
        <text
          x="24"
          y="27"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#ffffff"
          fontSize={value !== undefined ? "13" : "10"}
          fontWeight="bold"
          fontFamily="ui-monospace, monospace"
          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}
        >
          {value !== undefined ? value : '4'}
        </text>
      </svg>
    )
  }

  // Render d6 Cube
  if (sides === 6) {
    const top = `${uid}-d6-top`
    const left = `${uid}-d6-left`
    const right = `${uid}-d6-right`
    const glow = `${uid}-d6-glow`
    return (
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className={clsx('overflow-visible shrink-0 transition-transform duration-200', className)}
      >
        <defs>
          <linearGradient id={top} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a7f3d0" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
          <linearGradient id={left} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#059669" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          <linearGradient id={right} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#047857" />
            <stop offset="100%" stopColor="#064e3b" />
          </linearGradient>
          <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#34d399" floodOpacity="0.45" />
          </filter>
        </defs>
        <g filter={`url(#${glow})`}>
          {/* Top Face */}
          <polygon points="24,7 40,16 24,25 8,16" fill={`url(#${top})`} stroke="rgba(255,255,255,0.7)" strokeWidth="0.8" strokeLinejoin="round" />
          {/* Left Face */}
          <polygon points="8,16 24,25 24,41 8,32" fill={`url(#${left})`} stroke="rgba(255,255,255,0.5)" strokeWidth="0.8" strokeLinejoin="round" />
          {/* Right Face */}
          <polygon points="24,25 40,16 40,32 24,41" fill={`url(#${right})`} stroke="rgba(255,255,255,0.35)" strokeWidth="0.8" strokeLinejoin="round" />
          {/* Ridge Highlight */}
          <line x1="24" y1="25" x2="24" y2="41" stroke="rgba(255,255,255,0.85)" strokeWidth="1" strokeLinecap="round" />
        </g>
        <text
          x="24"
          y="28"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#ffffff"
          fontSize={value !== undefined ? "13" : "10"}
          fontWeight="bold"
          fontFamily="ui-monospace, monospace"
          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}
        >
          {value !== undefined ? value : '6'}
        </text>
      </svg>
    )
  }

  // Render d8 Octahedron
  if (sides === 8) {
    const tl = `${uid}-d8-tl`
    const tr = `${uid}-d8-tr`
    const bl = `${uid}-d8-bl`
    const br = `${uid}-d8-br`
    const glow = `${uid}-d8-glow`
    return (
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className={clsx('overflow-visible shrink-0 transition-transform duration-200', className)}
      >
        <defs>
          <linearGradient id={tl} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <linearGradient id={tr} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <linearGradient id={bl} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#b45309" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={br} x1="1" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#78350f" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#fbbf24" floodOpacity="0.45" />
          </filter>
        </defs>
        <g filter={`url(#${glow})`}>
          <polygon points="24,5 8,24 24,25" fill={`url(#${tl})`} stroke="rgba(255,255,255,0.7)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon points="24,5 24,25 40,24" fill={`url(#${tr})`} stroke="rgba(255,255,255,0.7)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon points="8,24 24,43 24,25" fill={`url(#${bl})`} stroke="rgba(255,255,255,0.4)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon points="24,25 24,43 40,24" fill={`url(#${br})`} stroke="rgba(255,255,255,0.3)" strokeWidth="0.8" strokeLinejoin="round" />
          <line x1="8" y1="24" x2="40" y2="24" stroke="rgba(255,255,255,0.7)" strokeWidth="0.9" />
        </g>
        <text
          x="24"
          y="25"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#ffffff"
          fontSize={value !== undefined ? "13" : "10"}
          fontWeight="bold"
          fontFamily="ui-monospace, monospace"
          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}
        >
          {value !== undefined ? value : '8'}
        </text>
      </svg>
    )
  }

  // Render d10 Decahedron
  if (sides === 10) {
    const t1 = `${uid}-d10-t1`
    const t2 = `${uid}-d10-t2`
    const b1 = `${uid}-d10-b1`
    const b2 = `${uid}-d10-b2`
    const glow = `${uid}-d10-glow`
    return (
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className={clsx('overflow-visible shrink-0 transition-transform duration-200', className)}
      >
        <defs>
          <linearGradient id={t1} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fed7aa" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
          <linearGradient id={t2} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
          <linearGradient id={b1} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#c2410c" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
          <linearGradient id={b2} x1="1" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#7c2d12" />
            <stop offset="100%" stopColor="#9a3412" />
          </linearGradient>
          <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#fb923c" floodOpacity="0.45" />
          </filter>
        </defs>
        <g filter={`url(#${glow})`}>
          <polygon points="24,5 24,24 8,19" fill={`url(#${t1})`} stroke="rgba(255,255,255,0.7)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon points="24,5 40,19 24,24" fill={`url(#${t2})`} stroke="rgba(255,255,255,0.7)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon points="8,19 24,24 13,36" fill={`url(#${t1})`} stroke="rgba(255,255,255,0.4)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon points="40,19 35,36 24,24" fill={`url(#${t2})`} stroke="rgba(255,255,255,0.3)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon points="13,36 24,24 24,43" fill={`url(#${b1})`} stroke="rgba(255,255,255,0.4)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon points="35,36 24,43 24,24" fill={`url(#${b2})`} stroke="rgba(255,255,255,0.3)" strokeWidth="0.8" strokeLinejoin="round" />
        </g>
        <text
          x="24"
          y="25"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#ffffff"
          fontSize={value !== undefined ? "13" : "10"}
          fontWeight="bold"
          fontFamily="ui-monospace, monospace"
          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}
        >
          {value !== undefined ? value : '10'}
        </text>
      </svg>
    )
  }

  // Render d12 Dodecahedron (Mathematically regular decagon silhouette + central regular pentagon)
  if (sides === 12) {
    const center = `${uid}-d12-center`
    const f0 = `${uid}-d12-f0`
    const f1 = `${uid}-d12-f1`
    const f2 = `${uid}-d12-f2`
    const f3 = `${uid}-d12-f3`
    const f4 = `${uid}-d12-f4`
    const glow = `${uid}-d12-glow`

    return (
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className={clsx('overflow-visible shrink-0 transition-transform duration-200', className)}
      >
        <defs>
          <linearGradient id={center} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffe4e6" />
            <stop offset="50%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#be123c" />
          </linearGradient>
          <linearGradient id={f0} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="100%" stopColor="#e11d48" />
          </linearGradient>
          <linearGradient id={f1} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#be123c" />
            <stop offset="100%" stopColor="#9f1239" />
          </linearGradient>
          <linearGradient id={f2} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#881337" />
            <stop offset="100%" stopColor="#4c0519" />
          </linearGradient>
          <linearGradient id={f3} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9f1239" />
            <stop offset="100%" stopColor="#881337" />
          </linearGradient>
          <linearGradient id={f4} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fda4af" />
            <stop offset="100%" stopColor="#f43f5e" />
          </linearGradient>
          <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#f43f5e" floodOpacity="0.45" />
          </filter>
        </defs>
        <g filter={`url(#${glow})`}>
          {/* Face 4: Top-Left */}
          <polygon points="14.0,20.8 24.0,13.5 24.0,4.0 13.1,9.0 5.0,17.8" fill={`url(#${f4})`} stroke="rgba(255,255,255,0.6)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Face 0: Top-Right */}
          <polygon points="24.0,13.5 34.0,20.8 43.0,17.8 34.9,9.0 24.0,4.0" fill={`url(#${f0})`} stroke="rgba(255,255,255,0.6)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Face 1: Bottom-Right */}
          <polygon points="34.0,20.8 30.2,32.5 35.8,40.2 41.6,29.7 43.0,17.8" fill={`url(#${f1})`} stroke="rgba(255,255,255,0.45)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Face 2: Bottom */}
          <polygon points="30.2,32.5 17.8,32.5 12.2,40.2 24.0,42.5 35.8,40.2" fill={`url(#${f2})`} stroke="rgba(255,255,255,0.4)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Face 3: Bottom-Left */}
          <polygon points="17.8,32.5 14.0,20.8 5.0,17.8 6.4,29.7 12.2,40.2" fill={`url(#${f3})`} stroke="rgba(255,255,255,0.45)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Central Pentagon Face */}
          <polygon points="24.0,13.5 34.0,20.8 30.2,32.5 17.8,32.5 14.0,20.8" fill={`url(#${center})`} stroke="rgba(255,255,255,0.85)" strokeWidth="0.9" strokeLinejoin="round" />
        </g>
        <text
          x="24"
          y="24.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#ffffff"
          fontSize={value !== undefined ? "13" : "10"}
          fontWeight="bold"
          fontFamily="ui-monospace, monospace"
          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
        >
          {value !== undefined ? value : '12'}
        </text>
      </svg>
    )
  }

  // Render d20 Icosahedron (Mathematically regular icosahedron 10-face orthographic projection)
  if (sides === 20) {
    const main = `${uid}-d20-gold-main`
    const t1 = `${uid}-d20-t1`
    const t2 = `${uid}-d20-t2`
    const t3 = `${uid}-d20-t3`
    const t4 = `${uid}-d20-t4`
    const t5 = `${uid}-d20-t5`
    const t6 = `${uid}-d20-t6`
    const t7 = `${uid}-d20-t7`
    const t8 = `${uid}-d20-t8`
    const t9 = `${uid}-d20-t9`
    const critSucc = `${uid}-d20-crit-success`
    const critFailGrad = `${uid}-d20-crit-fail`
    const glow = `${uid}-d20-glow`

    return (
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className={clsx('overflow-visible shrink-0 transition-transform duration-200', className)}
      >
        <defs>
          {/* Central Face Gradient */}
          <linearGradient id={main} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="45%" stopColor="#e2b868" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          {/* Surrounding Facets with Consistent Specular Light from Top-Left */}
          <linearGradient id={t1} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="100%" stopColor="#fbbf24" />
          </linearGradient>
          <linearGradient id={t2} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <linearGradient id={t3} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={t4} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#b45309" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={t5} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#78350f" />
            <stop offset="100%" stopColor="#451a03" />
          </linearGradient>
          <linearGradient id={t6} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#78350f" />
            <stop offset="100%" stopColor="#451a03" />
          </linearGradient>
          <linearGradient id={t7} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#92400e" />
            <stop offset="100%" stopColor="#78350f" />
          </linearGradient>
          <linearGradient id={t8} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={t9} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          {/* Critical Success Gradient (Emerald Aura) */}
          <linearGradient id={critSucc} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6ee7b7" />
            <stop offset="50%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          {/* Critical Fail Gradient (Fiery Crimson) */}
          <linearGradient id={critFailGrad} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fca5a5" />
            <stop offset="50%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#991b1b" />
          </linearGradient>
          <filter id={glow} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow 
              dx="0" 
              dy="1" 
              stdDeviation={isCritSuccess || isCritFail ? "3" : "2"} 
              floodColor={isCritSuccess ? "#10b981" : isCritFail ? "#ef4444" : "#e2b868"} 
              floodOpacity={isCritSuccess || isCritFail ? "0.85" : "0.55"} 
            />
          </filter>
        </defs>
        <g filter={`url(#${glow})`}>
          {/* Tri 1: Top-Left */}
          <polygon points="7.1,14.25 24.0,4.5 24.0,13.5" fill={`url(#${t1})`} stroke="rgba(255,255,255,0.6)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Tri 2: Top-Right */}
          <polygon points="24.0,4.5 40.9,14.25 24.0,13.5" fill={`url(#${t2})`} stroke="rgba(255,255,255,0.6)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Tri 3: Upper-Right */}
          <polygon points="24.0,13.5 40.9,14.25 33.1,29.25" fill={`url(#${t3})`} stroke="rgba(255,255,255,0.5)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Tri 4: Mid-Right */}
          <polygon points="40.9,14.25 40.9,33.75 33.1,29.25" fill={`url(#${t4})`} stroke="rgba(255,255,255,0.45)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Tri 5: Bottom-Right */}
          <polygon points="33.1,29.25 40.9,33.75 24.0,43.5" fill={`url(#${t5})`} stroke="rgba(255,255,255,0.4)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Tri 6: Bottom-Center */}
          <polygon points="33.1,29.25 24.0,43.5 14.9,29.25" fill={`url(#${t6})`} stroke="rgba(255,255,255,0.4)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Tri 7: Bottom-Left */}
          <polygon points="14.9,29.25 24.0,43.5 7.1,33.75" fill={`url(#${t7})`} stroke="rgba(255,255,255,0.4)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Tri 8: Mid-Left */}
          <polygon points="7.1,33.75 7.1,14.25 14.9,29.25" fill={`url(#${t8})`} stroke="rgba(255,255,255,0.45)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Tri 9: Upper-Left */}
          <polygon points="24.0,13.5 14.9,29.25 7.1,14.25" fill={`url(#${t9})`} stroke="rgba(255,255,255,0.5)" strokeWidth="0.75" strokeLinejoin="round" />
          {/* Central Equilateral Triangle Face */}
          <polygon
            points="24.0,13.5 33.1,29.25 14.9,29.25"
            fill={isCritSuccess ? `url(#${critSucc})` : isCritFail ? `url(#${critFailGrad})` : `url(#${main})`}
            stroke={isCritSuccess ? "#a7f3d0" : isCritFail ? "#fca5a5" : "rgba(255,255,255,0.9)"}
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
        </g>
        <text
          x="24"
          y="23.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#ffffff"
          fontSize={value !== undefined ? "13" : "11"}
          fontWeight="900"
          fontFamily="ui-monospace, monospace"
          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
        >
          {value !== undefined ? value : '20'}
        </text>
      </svg>
    )
  }

  // Render d100 Percentile Celestial Orb
  const orb = `${uid}-d100-orb`
  const ring = `${uid}-d100-ring`
  const orbGlow = `${uid}-d100-glow`

  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={clsx('overflow-visible shrink-0 transition-transform duration-200', className)}
    >
      <defs>
        <radialGradient id={orb} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#f3e8ff" />
          <stop offset="35%" stopColor="#c084fc" />
          <stop offset="75%" stopColor="#7e22ce" />
          <stop offset="100%" stopColor="#3b0764" />
        </radialGradient>
        <linearGradient id={ring} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f5d0fe" />
          <stop offset="100%" stopColor="#a855f7" />
        </linearGradient>
        <filter id={orbGlow} x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="0" dy="1" stdDeviation="2" floodColor="#c084fc" floodOpacity="0.5" />
        </filter>
      </defs>
      <g filter={`url(#${orbGlow})`}>
        {/* Orbital celestial ring */}
        <ellipse cx="24" cy="24" rx="21" ry="8" fill="none" stroke={`url(#${ring})`} strokeWidth="1.4" transform="rotate(-28 24 24)" opacity="0.85" />
        {/* Crystal Orb */}
        <circle cx="24" cy="24" r="15" fill={`url(#${orb})`} stroke="rgba(255,255,255,0.7)" strokeWidth="0.9" />
        <circle cx="24" cy="24" r="11" fill="none" stroke="rgba(255,255,255,0.3)" strokeDasharray="3 2" />
      </g>
      <text
        x="24"
        y="25"
        textAnchor="middle"
        dominantBaseline="middle"
        fill="#ffffff"
        fontSize={value !== undefined ? "11" : "10"}
        fontWeight="bold"
        fontFamily="ui-monospace, monospace"
        style={{ textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
      >
        {value !== undefined ? `${value}%` : '%'}
      </text>
    </svg>
  )
}
