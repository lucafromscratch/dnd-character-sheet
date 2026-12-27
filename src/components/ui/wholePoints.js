// I PF si arrotondano per difetto. Un tiro fisico deve invece essere
// una faccia valida del dado, quindi un risultato frazionario va reinserito.
export function wholePoints(input, mode) {
  const die = mode === 'roll'
  const controller = new AbortController()
  const listen = (type, fn) => input.addEventListener(type, fn, { capture: true, signal: controller.signal })
  input.inputMode = 'numeric'
  input.step = '1'

  // Bloccare solo il separatore trasformerebbe "2,5" in 25.
  let fraction = false
  const reset = () => { fraction = false }
  const decimal = /^\d+[.,]\d*$/
  function replace(value) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function separator(event) {
    event.preventDefault()
    if (die && input.value) replace('')
    fraction = true
  }

  listen('blur', reset)
  listen('pointerdown', reset)
  listen('keydown', event => {
    if (event.ctrlKey || event.metaKey || ['Backspace', 'Delete', 'Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) reset()
    else if (event.key === ',' || event.key === '.') separator(event)
  })
  function filter(event) {
    if (event.inputType?.startsWith('delete')) return reset()
    const text = event.clipboardData?.getData('text/plain') ?? event.data
    if (!text) return
    if (text === ',' || text === '.') return separator(event)
    if (event.type === 'paste' || event.inputType === 'insertFromPaste') reset()
    if (!fraction && /^\d+$/.test(text)) return
    event.preventDefault()
    if (decimal.test(text.trim())) replace(die ? '' : text.trim().split(/[.,]/)[0])
  }
  listen('paste', filter)
  listen('beforeinput', filter)
  // Copre anche i browser che saltano beforeinput. Il listener precede
  // bind:value così il modello riceve soltanto il valore normalizzato.
  listen('input', () => {
    const value = input.value
    if (!value) return reset()
    if (!/^\d+$/.test(value)) {
      input.value = !die && decimal.test(value) ? value.split(/[.,]/)[0] : ''
    }
  })
  return { destroy: () => controller.abort() }
}
