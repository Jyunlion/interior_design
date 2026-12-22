export const crewPhotoListId = 'crew-photo-list'

export function openCrewPhotoList() {
  const title = document.getElementById(crewPhotoListId)
  const fold = title?.closest('details')
  if (title && fold) {
    fold.open = true
    title.scrollIntoView?.({ block: 'start' })
  }
}
