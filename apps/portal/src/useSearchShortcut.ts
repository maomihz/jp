import * as React from 'react'

export function useSearchShortcut(
  inputRef: React.RefObject<HTMLInputElement | null>,
  { enabled = true, onEscape }: { enabled?: boolean; onEscape?: () => void } = {},
): void {
  const onEscapeRef = React.useRef(onEscape)

  React.useEffect(() => {
    onEscapeRef.current = onEscape
  }, [onEscape])

  React.useEffect(() => {
    if (!enabled) {
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = document.activeElement as HTMLElement | null
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable)
      if (event.key === '/' && !isEditing) {
        event.preventDefault()
        inputRef.current?.focus()
      } else if (event.key === 'Escape' && document.activeElement === inputRef.current) {
        onEscapeRef.current?.()
        inputRef.current?.blur()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled, inputRef])
}
