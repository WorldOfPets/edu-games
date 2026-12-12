import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import FlowFactoryGame from './FlowFactoryGame'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FlowFactoryGame />
  </StrictMode>,
)
