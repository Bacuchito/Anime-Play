/**
 * Acceso seguro a localStorage.
 *
 * En Safari en modo privado, con cookies de terceros bloqueadas o con la cuota
 * agotada, localStorage lanza una excepción al leer o al escribir. Sin
 * protección, esa excepción ocurre durante el render de un componente y sin
 * barrera de errores deja la aplicación en blanco.
 *
 * Devuelven un valor por defecto en lugar de propagar el error.
 */

export function readStorage(key, fallback = null) {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : value
  } catch {
    return fallback
  }
}

export function readStoredBool(key, fallback = false) {
  const value = readStorage(key, null)
  return value === null ? fallback : value === 'true'
}

export function writeStorage(key, value) {
  try {
    localStorage.setItem(key, String(value))
    return true
  } catch {
    return false
  }
}

export function removeStorage(key) {
  try {
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
