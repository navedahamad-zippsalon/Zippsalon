import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context API/AuthContext.jsx'

// Find the root element from index.html and give it to createRoot().
// render() displays App inside routing and login providers; no returned value is stored.
// StrictMode runs extra development checks, including effect setup and cleanup.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
    <AuthProvider>
      <App />
    </AuthProvider>
    </BrowserRouter>
   </StrictMode>,
)
