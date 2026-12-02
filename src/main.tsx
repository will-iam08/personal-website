import { StrictMode, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { pickExperience } from './mobile/detect'

/**
 * Phones get a light single-page About (src/mobile); desktops get the full 3D site (App).
 * Both are dynamic imports, so a phone never downloads the App, three.js or any model.
 */
const experience = pickExperience()
document.documentElement.dataset.experience = experience

const load: Promise<{ default: ComponentType }> =
  experience === 'about'
    ? (() => {
        // the About page is a normal document: let people pinch-zoom it
        document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
        return import('./mobile/MobileAbout')
      })()
    : import('./App')

void load.then(({ default: Root }) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  )
})
