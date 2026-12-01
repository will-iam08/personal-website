/**
 * Content module entry point.
 * OWNED BY NEON — exports `content: PortfolioContent` required by `src/types/portfolio.ts` (v2).
 */
import type { ChapterId, PortfolioContent, Project } from '@/types/portfolio'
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
}

export function getProjectById(id: string): Project | undefined {
  return projects.find((project) => project.id === id)
}

export function getProjectByChapter(chapter: ChapterId): Project | undefined {
  return projects.find((project) => project.chapter === chapter)
}

export { baySigns, profile, projects, splashes, stationSigns, uiStrings }
export default content
