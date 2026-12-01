/**
 * Content module entry point.
 * OWNED BY NEON — exports `content: PortfolioContent` required by `src/types/portfolio.ts` (v3.3).
 */
import type { ChapterId, PortfolioContent, Project } from '@/types/portfolio'
import { hobbies, movieCardStrings } from './hobbies'
import { npcs } from './npcs'
import { profile } from './profile'
import { projects } from './projects'
import { baySigns, stationSigns } from './signs'
import { splashes } from './splashes'
import { uiStrings } from './ui'

export const content: PortfolioContent = {
  profile,
  projects,
  ui: uiStrings,
  splashes,
  hobbies,
  npcs,
}

export function getProjectById(id: string): Project | undefined {
  return projects.find((project) => project.id === id)
}

export function getProjectByChapter(chapter: ChapterId): Project | undefined {
  return projects.find((project) => project.chapter === chapter)
}

export { baySigns, hobbies, movieCardStrings, npcs, profile, projects, splashes, stationSigns, uiStrings }
export default content
