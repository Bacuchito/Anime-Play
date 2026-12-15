import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Dashboard from './pages/Dashboard.jsx'
import GameScreen from './pages/GameScreen.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/"                              element={<Dashboard />} />
                  <Route path="/play/:conversationId"          element={<GameScreen />} />
          <Route path="/play"                          element={<GameScreen />} />
          <Route path="/chat/:conversationId"          element={<GameScreen />} />
          <Route path="/chat"                          element={<GameScreen />} />
          <Route path="*"                              element={<Navigate to="/" replace />} />

        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
