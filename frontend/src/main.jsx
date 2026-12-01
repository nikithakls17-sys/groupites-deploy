import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
import './index.css'
import App from './App.jsx'
import { applyMode, applyTheme, getStoredMode, getStoredTheme } from './utils/theme'
import { API_URL } from './utils/api'
import ErrorBoundary from './components/ErrorBoundary.jsx'

// Every page calls axios with paths like '/api/posts'; on the live site they go to the backend's URL
if (API_URL) axios.defaults.baseURL = API_URL

// Set the theme before the first paint so the page doesn't flash the default colours
applyTheme(getStoredTheme())
applyMode(getStoredMode())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
