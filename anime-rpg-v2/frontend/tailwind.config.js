/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  // Tailwind extrae candidatos a clase con expresiones regulares del contenido.
  // Las expresiones regulares de JavaScript de TrackerCard.jsx contienen la clase
  // de caracteres [-:—], y Tailwind la interpreta como una propiedad arbitraria:
  // genera la regla invalida `.\[-\:\2014\] { -: —; }`, que ensucia el CSS y hace
  // fallar al minificador. blocklist existe para descartar estos falsos positivos.
  blocklist: ['[-:—]'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Rajdhani', 'sans-serif'],
        title: ['Cinzel', 'serif'],
        tactical: ['Rajdhani', 'monospace', 'sans-serif'],
      },
      colors: {
        // Calm Dark Obsidian palette
        bg: {
          base:      '#0a0c14',
          primary:   '#0e101a',
          secondary: '#131622',
          card:      '#161926',
          elevated:  '#1a1d2e',
          border:    'rgba(255, 255, 255, 0.07)',
        },
        // Restrained Champagne Gold & Muted Accents
        accent: {
          DEFAULT:  '#e2b868',
          hover:    '#edd38c',
          cyan:     '#38bdf8',
          purple:   '#a78bfa',
          rose:     '#f43f5e',
          light:    '#edd38c',
          dark:     '#c69b4e',
        },
        // Tinta oscura. Se usa como texto sobre las superficies doradas.
        ink: '#0c0906',
        // Rampa de oro realmente en uso. DESIGN.md declaraba unicamente #e2b868,
        // pero el codigo usa #cfa86e en 205 sitios y #f5dfb8 en 103. Estos tokens
        // nombran los valores reales para poder sustituir los hex fijos.
        gold: {
          DEFAULT: '#cfa86e',
          light:   '#f5dfb8',
          pale:    '#fcedc7',
          soft:    '#f3d99d',
          bright:  '#d9aa61',
          dim:     '#c9954c',
          deep:    '#b3843b',
          bronze:  '#7d562b',
          brown:   '#8c6239',
        },
        // Superficies obsidiana realmente en uso.
        obsidian: {
          deepest: '#08090f',
          deep:    '#0a0c14',
          sunken:  '#0c0e14',
          panel:   '#0d0f17',
          sheet:   '#0a0c12',
          raised:  '#11131f',
        },
        // Jerarquia de lectura. PRODUCT.md la llama "Jerarquia Narrativa Sagrada".
        // DESIGN.md declaraba #ffffff y #94a3b8, que el codigo no usa: la prosa
        // real es esta rama calida.
        prose: {
          DEFAULT: '#dcd7cc',
          speech:  '#f5f2ea',
          player:  '#ede9df',
          dim:     '#cdc7b9',
          action:  '#b5afa2',
        },
        // Text hierarchy
        text: {
          primary:   '#f1f5f9',
          secondary: '#94a3b8',
          muted:     '#64748b',
          narrator:  '#94a3b8',
          dialog:    '#ffffff',
          gold:      '#e2b868',
        },
      },
      backdropBlur: {
        xs: '2px',
      },
      animation: {
        'fade-in':        'fadeIn 0.4s ease-out',
        'slide-up':       'slideUp 0.4s ease-out',
        'slide-in-left':  'slideInLeft 0.3s ease-out',
        'slide-in-right': 'slideInRight 0.35s cubic-bezier(0.16,1,0.3,1)',
        'slide-in-down':  'slideInDown 0.35s cubic-bezier(0.16,1,0.3,1)',
        'pulse-glow':     'pulseGlow 2s ease-in-out infinite',
        'typing':         'typing 0.05s steps(1)',
        'float':          'float 3s ease-in-out infinite',
        'item-appear':    'itemAppear 0.4s cubic-bezier(0.16,1,0.3,1) both',
        'shimmer':        'shimmer 1.8s linear infinite',
        'glow-pulse':     'glowPulse 2s ease-in-out infinite',
        'scale-in':       'scaleIn 0.25s cubic-bezier(0.16,1,0.3,1)',
        'border-dance':   'borderDance 4s linear infinite',
      },
      keyframes: {
        fadeIn: {
          from: { opacity: '0' },
          to:   { opacity: '1' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(16px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        slideInLeft: {
          from: { opacity: '0', transform: 'translateX(-16px)' },
          to:   { opacity: '1', transform: 'translateX(0)' },
        },
        slideInRight: {
          from: { opacity: '0', transform: 'translateX(20px)' },
          to:   { opacity: '1', transform: 'translateX(0)' },
        },
        slideInDown: {
          from: { opacity: '0', transform: 'translateY(-12px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(226,184,104,0.15)' },
          '50%':       { boxShadow: '0 0 16px rgba(226,184,104,0.3)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%':      { transform: 'translateY(-3px)' },
        },
        itemAppear: {
          from: { opacity: '0', transform: 'translateX(-10px) scale(0.97)' },
          to:   { opacity: '1', transform: 'translateX(0) scale(1)' },
        },
        shimmer: {
          '0%':   { backgroundPosition: '-200% center' },
          '100%': { backgroundPosition: '200% center' },
        },
        glowPulse: {
          '0%, 100%': { opacity: '0.6', transform: 'scale(1)' },
          '50%':      { opacity: '1',   transform: 'scale(1.05)' },
        },
        scaleIn: {
          from: { opacity: '0', transform: 'scale(0.92)' },
          to:   { opacity: '1', transform: 'scale(1)' },
        },
        borderDance: {
          '0%':   { backgroundPosition: '0% 50%' },
          '50%':  { backgroundPosition: '100% 50%' },
          '100%': { backgroundPosition: '0% 50%' },
        },
      },
      boxShadow: {
        'glow-sm':   '0 0 10px rgba(226,184,104,0.15)',
        'glow':      '0 0 16px rgba(226,184,104,0.2)',
        'glow-lg':   '0 0 28px rgba(226,184,104,0.25)',
        'glow-pink': '0 0 12px rgba(244,63,94,0.15)',
        'glow-cyan': '0 0 12px rgba(56,189,248,0.15)',
        'glow-amber':'0 0 12px rgba(245,158,11,0.15)',
        'card':      '0 4px 24px rgba(0,0,0,0.4)',
        'card-hover':'0 8px 40px rgba(0,0,0,0.6)',
        'float':     '0 12px 35px rgba(0,0,0,0.5)',
      },
    },
  },
  plugins: [],
}
