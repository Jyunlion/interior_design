import { useLayoutEffect } from 'react'
import { lookVars } from './studioLook.ts'
import '../styles/studio-look.css'

export function useStudioLook(color: string | undefined) {
  useLayoutEffect(() => {
    if (!color) {
      return
    }
    const root = document.documentElement
    const vars = Object.entries(lookVars(color))
    vars.forEach(([name, value]) => root.style.setProperty(name, value))
    root.classList.add('studio-look')
    return () => {
      vars.forEach(([name]) => root.style.removeProperty(name))
      root.classList.remove('studio-look')
    }
  }, [color])
}
