import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'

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
