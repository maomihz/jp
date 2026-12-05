import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  window.scrollTo = () => {}
})

afterEach(() => {
  cleanup()
  try {
    window.localStorage.clear()
  } catch {
    // Ignore when localStorage is unavailable.
  }
})
