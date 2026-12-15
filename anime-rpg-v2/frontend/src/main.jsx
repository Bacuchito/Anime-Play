import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Sin service worker: la app vive del backend y del build servido.
// Se desregistra el que hubiera y se limpian sus copias para evitar HTML caducado.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then((registros) => Promise.all(registros.map((r) => r.unregister())))
    .then(() => (window.caches ? caches.keys() : []))
    .then((claves) => Promise.all((claves || []).map((k) => caches.delete(k))))
    .catch(() => {})
}
