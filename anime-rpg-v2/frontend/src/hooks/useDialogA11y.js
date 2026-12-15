import { useEffect, useRef } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/**
 * Comportamiento de diálogo modal para los modales escritos a mano.
 *
 * Aporta lo que a los 17 modales del proyecto les faltaba:
 *   - role="dialog" y aria-modal, para que el lector de pantalla anuncie un diálogo.
 *   - Trampa de foco: Tabulador no escapa al contenido de detrás.
 *   - Cierre con Escape.
 *   - Devolución del foco al elemento que abrió el diálogo.
 *   - Bloqueo del desplazamiento del cuerpo mientras está abierto.
 *
 * Uso:
 *   const { ref, dialogProps } = useDialogA11y(isOpen, onClose, { label: 'Ajustes' })
 *   return <div ref={ref} {...dialogProps} className="..."> ... </div>
 *
 * Debe llamarse antes de cualquier `return` temprano del componente.
 */
export function useDialogA11y(isOpen, onClose, { label } = {}) {
  const ref = useRef(null)
  const openerRef = useRef(null)
  // onClose se guarda en una referencia: si entrara en las dependencias, un
  // onClose definido en línea reiniciaría el efecto en cada render y volvería a
  // robar el foco una y otra vez.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!isOpen) return

    openerRef.current = document.activeElement
    const node = ref.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusables = () =>
      node ? Array.from(node.querySelectorAll(FOCUSABLE)) : []

    // Mueve el foco dentro del diálogo.
    const initial = focusables()[0]
    if (initial) initial.focus()
    else if (node) {
      node.setAttribute('tabindex', '-1')
      node.focus()
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onCloseRef.current?.()
        return
      }
      if (event.key !== 'Tab') return

      const list = focusables()
      if (list.length === 0) return
      const first = list[0]
      const last = list[list.length - 1]

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      openerRef.current?.focus?.()
    }
  }, [isOpen])

  return {
    ref,
    dialogProps: {
      role: 'dialog',
      'aria-modal': 'true',
      ...(label ? { 'aria-label': label } : {}),
    },
  }
}
