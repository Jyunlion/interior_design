import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { caseSections, type CaseSection } from './caseAlerts.ts'
import { revealWhenSettled } from './reveal.ts'

export function sectionInHash(hash: string): CaseSection | null {
  return caseSections.find((section) => hash === `#${section}`) ?? null
}

type Opened = { section: CaseSection | null; reveal: boolean }

type CaseSectionState = {
  section: CaseSection | null
  openSection: (section: CaseSection) => void
  toggleInPlace: (section: CaseSection, open: boolean) => void
  closeSection: () => void
}

export function useCaseSection(content: unknown): CaseSectionState {
  const { hash, key } = useLocation()
  const arrival = `${key}${hash}`
  const [visit, setVisit] = useState(arrival)
  const [opened, setOpened] = useState<Opened>(() => ({ section: sectionInHash(hash), reveal: true }))
  const revealed = useRef<Opened | null>(null)
  if (visit !== arrival) {
    setVisit(arrival)
    const linked = sectionInHash(hash)
    if (linked) {
      setOpened({ section: linked, reveal: true })
    }
  }

  useEffect(() => {
    if (!opened.section || !opened.reveal || revealed.current === opened) {
      return
    }
    const element = document.getElementById(opened.section)
    if (element) {
      revealed.current = opened
      revealWhenSettled(element)
    }
  }, [opened, content])

  return {
    section: opened.section,
    openSection: (section) => setOpened({ section, reveal: true }),
    toggleInPlace: (section, open) => setOpened({ section: open ? section : null, reveal: false }),
    closeSection: () => setOpened({ section: null, reveal: false }),
  }
}
