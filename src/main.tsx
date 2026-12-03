import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Site from './landing/Site'

/**
 * Every visitor lands on the light About page (src/landing). The 3D lab (App, three.js, models) is a dynamic import started
 * from its "Visit my lab" button (desktop) or by `?view=3d`, so the first load never includes it.
 */
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Site />
  </StrictMode>,
)
