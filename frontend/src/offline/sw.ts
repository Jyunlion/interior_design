import { createWorker, type Shell } from './worker.ts'

declare const self: ServiceWorkerGlobalScope
declare const __SHELL__: Shell

const worker = createWorker({
  shell: __SHELL__,
  origin: self.location.origin,
  caches: self.caches,
  fetch: (...request) => self.fetch(...request),
  now: Date.now,
})

self.addEventListener('install', (event) => {
  event.waitUntil(worker.install().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(worker.activate().then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    event.waitUntil(worker.wrote(event.request))
    return
  }
  const answer = worker.answer(event.request, (work) => event.waitUntil(work))
  if (answer) {
    event.respondWith(answer)
  }
})
