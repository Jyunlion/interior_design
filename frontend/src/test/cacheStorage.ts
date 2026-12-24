const origin = 'http://app.test'

class FakeCache {
  readonly entries = new Map<string, Response>()

  async match(request: RequestInfo | URL) {
    return this.entries.get(keyOf(request))?.clone()
  }

  async put(request: RequestInfo | URL, response: Response) {
    this.entries.delete(keyOf(request))
    this.entries.set(keyOf(request), response)
  }

  async delete(request: RequestInfo | URL) {
    return this.entries.delete(keyOf(request))
  }

  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url))
  }
}

function keyOf(request: RequestInfo | URL): string {
  return new URL(request instanceof Request ? request.url : request, origin).href
}

export class FakeCacheStorage {
  readonly named = new Map<string, FakeCache>()

  async open(name: string) {
    const cache = this.named.get(name) ?? new FakeCache()
    this.named.set(name, cache)
    return cache
  }

  async match(request: RequestInfo | URL) {
    for (const cache of this.named.values()) {
      const found = await cache.match(request)
      if (found) {
        return found
      }
    }
    return undefined
  }

  async delete(name: string) {
    return this.named.delete(name)
  }

  async keys() {
    return [...this.named.keys()]
  }

  paths(name: string): string[] {
    return [...(this.named.get(name)?.entries.keys() ?? [])].map((url) => url.replace(origin, ''))
  }
}
