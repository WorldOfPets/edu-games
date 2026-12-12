import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import CivicStackGame from './CivicStackGame'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CivicStackGame />
  </StrictMode>,
)
