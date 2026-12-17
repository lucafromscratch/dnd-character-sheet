// I selettori possono aprirsi sopra un modale e a loro volta aprire il manuale.
const stack = []
let overflow
const focusable = 'button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], summary, [tabindex="0"]'

export function dialogFocus(node, close) {
  const previous = document.activeElement
  if (!stack.length) overflow = document.body.style.overflow
  stack.push(node)
  document.body.style.overflow = 'hidden'
  const controls = () => [...node.querySelectorAll(focusable)].filter(el => el.getClientRects().length)
  const handleKeys = (event) => {
    if (stack.at(-1) !== node || event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'Tab') {
      const buttons = controls()
      const first = buttons[0], last = buttons.at(-1)
      if (!node.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first)?.focus()
      }
    }
  }
  window.addEventListener('keydown', handleKeys)
  controls()[0]?.focus({ preventScroll: true })
  return {
    destroy() {
      window.removeEventListener('keydown', handleKeys)
      stack.splice(stack.indexOf(node), 1)
      if (!stack.length) document.body.style.overflow = overflow
      const summary = previous?.closest('details:not([open])')?.querySelector('summary')
      const target = summary ?? previous
      target?.focus({ preventScroll: true })
    },
  }
}
