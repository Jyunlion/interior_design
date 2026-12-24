const photoPatience = 6000

function loaded(photo: HTMLImageElement): Promise<void> {
  return new Promise((resolve) => {
    photo.addEventListener('load', () => resolve(), { once: true })
    photo.addEventListener('error', () => resolve(), { once: true })
  })
}

export async function printWithPhotos(): Promise<void> {
  const waiting = [...document.images].filter((photo) => !photo.complete)
  if (waiting.length > 0) {
    const all = Promise.all(waiting.map(loaded))
    waiting.forEach((photo) => {
      photo.loading = 'eager'
    })
    await Promise.race([all, new Promise((resolve) => setTimeout(resolve, photoPatience))])
  }
  window.print()
}
