import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import ScanifyApp from './ScanifyApp.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ScanifyApp />
  </StrictMode>,
)
