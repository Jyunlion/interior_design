import { type RefObject, useLayoutEffect, useState } from 'react'
import { NavigationType, useLocation, useNavigationType } from 'react-router'
import type { Material } from '../api/types.ts'
import { everyMaterial, type MaterialFind } from './materials.ts'

type KeptPlace = { find: MaterialFind; order: number[]; tile: number | null; tileTop: number; scrollY: number }

export const backToPlace = { backToPlace: true }

let kept: KeptPlace | null = null

export function keepMaterialPlace(find: MaterialFind, materials: Material[], tile?: { id: number; element: Element }): void {
  kept = { find, order: materials.map(({ id }) => id), tile: tile?.id ?? null, tileTop: tile?.element.getBoundingClientRect().top ?? 0, scrollY: window.scrollY }
}

export function inKeptOrder(materials: Material[], order: number[]): Material[] {
  const places = new Map(order.map((id, index) => [id, index]))
  const placeOf = ({ id }: Material) => places.get(id) ?? -1
  return [...materials].sort((a, b) => placeOf(a) - placeOf(b))
}

function returnTo({ tile, tileTop, scrollY }: KeptPlace, grid: HTMLElement | null) {
  const element = tile === null ? null : grid?.querySelector(`[data-tile="${tile}"]`)
  window.scrollTo({ top: element ? window.scrollY + element.getBoundingClientRect().top - tileTop : scrollY, behavior: 'instant' })
}

export function useKeptMaterialPlace(grid: RefObject<HTMLElement | null>, ready: boolean): { find: MaterialFind; order: number[] } {
  const { state } = useLocation()
  const returning = useNavigationType() === NavigationType.Pop || (state as Partial<typeof backToPlace> | null)?.backToPlace === true
  const [place] = useState(returning ? kept : null)

  useLayoutEffect(() => {
    if (!ready) {
      return
    }
    if (place) {
      returnTo(place, grid.current)
    }
    kept = null
  }, [ready, place, grid])

  return { find: place?.find ?? everyMaterial, order: place?.order ?? [] }
}
