/**
 * Content module entry point.
 * OWNED BY NEON — exports `content: PortfolioContent` required by `src/types/portfolio.ts`.
 */
import type { ChapterId, PortfolioContent, Project } from '@/types/portfolio'
import { profile } from './profile'
import { projects } from './projects'
import { uiStrings } from './ui'

export const content: PortfolioContent = {
  profile,
  projects,
  ui: uiStrings,
}

export function getProjectById(id: string): Project | undefined {
  return projects.find((project) => project.id === id)
}

export function getProjectByChapter(chapter: ChapterId): Project | undefined {
  return projects.find((project) => project.chapter === chapter)
}

export { profile, projects, uiStrings }
export default content
