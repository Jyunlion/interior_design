type Run = (action: () => Promise<unknown>) => Promise<unknown>

export function deleteThenReload(run: Run, remove: () => Promise<unknown>): () => Promise<void> {
  return async () => {
    await remove()
    await run(() => Promise.resolve())
  }
}
