import { act } from '@testing-library/react'

export async function settleEffects() {
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0))
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))
  })
}
