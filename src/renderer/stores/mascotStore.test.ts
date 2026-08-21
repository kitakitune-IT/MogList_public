import { beforeEach, describe, expect, it, vi } from 'vitest'

async function loadFreshMascotStore(): Promise<
  typeof import('./mascotStore').useMascotStore
> {
  vi.resetModules()
  return (await import('./mascotStore')).useMascotStore
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('mascot chatter preference persistence', () => {
  it('defaults to ON when no saved preference exists', async () => {
    const store = await loadFreshMascotStore()
    expect(store.getState().chatterEnabled).toBe(true)
  })

  it('persists ON to OFF and restores OFF after reinitialization', async () => {
    const store = await loadFreshMascotStore()
    store.getState().toggleChatter()

    expect(store.getState().chatterEnabled).toBe(false)
    expect(window.localStorage.getItem('mogulis-mascot-preferences')).toContain(
      '"chatterEnabled":false'
    )

    const restoredStore = await loadFreshMascotStore()
    expect(restoredStore.getState().chatterEnabled).toBe(false)
  })

  it('persists OFF to ON and restores ON after reinitialization', async () => {
    window.localStorage.setItem(
      'mogulis-mascot-preferences',
      JSON.stringify({ state: { chatterEnabled: false }, version: 0 })
    )
    const store = await loadFreshMascotStore()
    store.getState().toggleChatter()

    expect(store.getState().chatterEnabled).toBe(true)
    const restoredStore = await loadFreshMascotStore()
    expect(restoredStore.getState().chatterEnabled).toBe(true)
  })
})
