// Application entry point: load global styles, enable URL routing, and share authentication state.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { AuthProvider } from './context API/AuthContext.jsx'
import './index.css'
import App from './App.jsx'

// Mount React into index.html's root element. StrictMode adds development checks;
// BrowserRouter supplies navigation, and AuthProvider makes the session available throughout App.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)