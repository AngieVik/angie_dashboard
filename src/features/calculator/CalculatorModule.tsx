import { useContext, useId, useLayoutEffect, useRef, useState } from 'react'
import { Delete, History, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { evaluateExpression } from './expression'
import styles from './calculator.module.css'
import { ModuleSizeContext } from '../../layout/ModuleSizeContext'

interface Calculation { id: number; expression: string; result: string }
const HISTORY_LIMIT = 10

const keys = [
  ['7', '7'], ['8', '8'], ['9', '9'], ['÷', 'Dividir'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['×', 'Multiplicar'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['−', 'Restar'],
  ['%', 'Porcentaje'], ['0', '0'], [',', 'Separador decimal'], ['+', 'Sumar'],
] as const

export function CalculatorModule({ generation = 0 }: { generation?: number }) {
  const id = useId()
  const { blocked, blockedRef } = useViewportInteraction()
  const [expression, setExpression] = useState('')
  const [history, setHistory] = useState<Calculation[]>([])
  const [historyVisible, setHistoryVisible] = useState(false)
  const nextCalculationId = useRef(0)
  const [error, setError] = useValidationNotice(null, generation)
  // The window gains or loses exactly the height the history adds or removes (like the Clock timers).
  const requestSpace = useContext(ModuleSizeContext)
  const screen = useRef<HTMLDivElement>(null), screenHeight = useRef<number | null>(null)
  useLayoutEffect(() => {
    const node = screen.current
    if (!node) return
    const height = node.offsetHeight, previous = screenHeight.current
    screenHeight.current = height
    if (previous !== null && height !== previous) requestSpace({ contentDelta: { width: 0, height: height - previous } })
    // Track the screen at the current width, font size and zoom.
    const observer = new ResizeObserver(() => { screenHeight.current = node.offsetHeight })
    observer.observe(node)
    return () => observer.disconnect()
  }, [historyVisible, history.length, requestSpace])

  function edit(value: string) {
    if (blockedRef.current) return
    setExpression(value); setError(null)
  }
  function calculate() {
    if (blockedRef.current) return
    const next = evaluateExpression(expression)
    if (next.ok) {
      const calculation = { id: nextCalculationId.current++, expression, result: next.value.toLocaleString('es-ES', { useGrouping: false, maximumSignificantDigits: 15 }) }
      // The operation goes straight to the history; the entry keeps only the result to go on with.
      setHistory(previous => [...previous, calculation].slice(-HISTORY_LIMIT))
      setExpression(calculation.result)
    }
    setError(next.ok ? null : next.error)
  }
  function deleteLastCalculation() {
    if (blockedRef.current || history.length === 0) return
    const remaining = history.slice(0, -1)
    setHistory(remaining); setExpression(remaining.at(-1)?.result ?? ''); setError(null)
  }

  return <div data-slot="calculator-module" className={`${styles.base} calculator-module`}>
    <form className={styles.arithmetic} onSubmit={event => { event.preventDefault(); calculate() }}>
    <div ref={screen} className={`${styles.screen} technical-data`}>
      {historyVisible && <ol id={`${id}-history`} className={styles.history} aria-label="Historial de operaciones">
        {history.map(calculation => <li key={calculation.id} className={styles.historyRow}>
          <span tabIndex={0} className={styles.historyExpression}>{calculation.expression} =</span>
          <span tabIndex={0} className={styles.historyResult}>{calculation.result}</span>
        </li>)}
      </ol>}
      <div className={styles.entry}>
    <Input id={`${id}-expression`} aria-label="Operación" className="technical-data" value={expression} disabled={blocked}
      autoComplete="off" spellCheck={false} aria-invalid={Boolean(error)}
      onChange={event => edit(event.target.value)} onKeyDown={event => {
        if (event.key === '=') { event.preventDefault(); calculate() }
      }} />
      </div>
    </div>
    <div className="calculator-keypad">
      <Button aria-label="Limpiar" disabled={blocked} onClick={() => edit('')}>C</Button>
      <Button variant="text" aria-label="Borrar último carácter" disabled={blocked} onClick={() => edit(expression.slice(0, -1))}><Delete aria-hidden="true" /></Button>
      <Button aria-label="Abrir paréntesis" disabled={blocked} onClick={() => edit(expression + '(')}>(</Button>
      <Button aria-label="Cerrar paréntesis" disabled={blocked} onClick={() => edit(expression + ')')}>)</Button>
      {keys.map(([value, name]) => <Button key={name} aria-label={name} disabled={blocked} onClick={() => edit(expression + value)}>{value}</Button>)}
      <Button variant="text" aria-label="Historial" aria-pressed={historyVisible} aria-expanded={historyVisible} aria-controls={historyVisible ? `${id}-history` : undefined} disabled={blocked}
        onClick={() => { if (!blockedRef.current) setHistoryVisible(visible => !visible) }}><History aria-hidden="true" /></Button>
      <Button variant="text" aria-label="Borrar última operación" disabled={blocked || history.length === 0} onClick={deleteLastCalculation}><Undo2 aria-hidden="true" /></Button>
      <Button type="submit" className="calculator-equals" aria-label="Calcular" disabled={blocked}>=</Button>
    </div>
    </form>
  </div>
}
