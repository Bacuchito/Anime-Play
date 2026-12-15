import React from 'react'

/**
 * Barrera de errores de render.
 *
 * Sin ella, cualquier excepción lanzada durante el render desmonta el árbol
 * completo de React y deja la pantalla en blanco: sin mensaje, sin causa y sin
 * forma de recuperarse. El jugador pierde la escena en curso sin saber por qué.
 *
 * Muestra el mensaje del error y ofrece recargar o reintentar el render.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Error de render no controlado:', error, info?.componentStack)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleRetry = () => {
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children

    const message = String(this.state.error?.message || this.state.error)

    return (
      <div className="min-h-[100dvh] bg-obsidian-deep flex items-center justify-center p-6 font-sans antialiased">
        <div className="max-w-md w-full rounded-2xl bg-obsidian-raised border border-white/10 p-6 shadow-[0_16px_50px_rgba(0,0,0,0.7)]">
          <h1 className="font-heading font-bold text-white text-lg mb-2">
            La escena se interrumpió
          </h1>
          <p className="text-sm text-zinc-300 leading-relaxed mb-4">
            Algo falló al dibujar la interfaz. Tu partida guardada no se ha modificado.
          </p>
          <pre className="text-[11px] text-rose-200 bg-black/40 border border-rose-500/20 rounded-xl p-3 mb-4 overflow-x-auto whitespace-pre-wrap font-mono">
            {message}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="tap-target px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-ink text-xs font-semibold transition-colors cursor-pointer active:scale-95"
            >
              Recargar la página
            </button>
            <button
              type="button"
              onClick={this.handleRetry}
              className="tap-target px-4 py-2 rounded-xl border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white text-xs font-medium transition-colors cursor-pointer active:scale-95"
            >
              Reintentar
            </button>
          </div>
        </div>
      </div>
    )
  }
}
