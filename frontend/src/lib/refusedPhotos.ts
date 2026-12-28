const tooManyRequests = 429

type Answer = 'refused' | 'served' | 'missing'

function isSharedPhoto(target: EventTarget | null): target is HTMLImageElement {
  return target instanceof HTMLImageElement && new URL(target.src, location.href).pathname.startsWith('/api/share/')
}

async function answerOf(src: string): Promise<Answer> {
  try {
    const { ok, status } = await fetch(src, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' })
    return status === tooManyRequests ? 'refused' : ok ? 'served' : 'missing'
  } catch {
    return 'missing'
  }
}

function load(photo: HTMLImageElement) {
  const { src } = photo
  photo.src = src
}

export function refusedPhotos(onRefused: () => void) {
  const broken = new Set<HTMLImageElement>()
  const reloaded = new Set<string>()
  let state: 'watching' | 'asking' | 'refused' | 'stopped' = 'watching'

  async function ask() {
    if (state !== 'watching') {
      return
    }
    state = 'asking'
    for (const photo of broken) {
      const { src } = photo
      const answer = await answerOf(src)
      if (state !== 'asking') {
        return
      }
      if (answer === 'refused') {
        state = 'refused'
        onRefused()
        return
      }
      broken.delete(photo)
      if (answer === 'served' && !reloaded.has(src)) {
        reloaded.add(src)
        load(photo)
      }
    }
    state = 'watching'
  }

  function failed({ target }: Event) {
    if (isSharedPhoto(target)) {
      broken.add(target)
      void ask()
    }
  }

  document.addEventListener('error', failed, true)

  return {
    retry: () => {
      state = 'watching'
      reloaded.clear()
      const photos = [...broken].filter((photo) => photo.isConnected)
      broken.clear()
      photos.forEach(load)
    },
    stop: () => {
      state = 'stopped'
      document.removeEventListener('error', failed, true)
    },
  }
}
