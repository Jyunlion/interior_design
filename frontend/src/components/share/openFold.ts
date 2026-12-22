export const crewPhotoListId = 'crew-photo-list'

export function openFold(titleId: string) {
  const title = document.getElementById(titleId)
  const fold = title?.closest('details')
  if (title && fold) {
    fold.open = true
    title.scrollIntoView?.({ block: 'start' })
  }
}
