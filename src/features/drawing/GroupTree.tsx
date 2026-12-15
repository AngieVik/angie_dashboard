import { useRef, useState, type MouseEvent } from 'react'
import { ChevronDown, ChevronRight, Eye, EyeOff, Lock, LockOpen, Opacity } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SliderButton } from '../elements/PinEditor'
import type { DrawingGroup, DrawingObjects } from '@/domain/document/types'
import { INPUT_BUDGETS } from '@/domain/input/inputBudgets'
import styles from './drawing.module.css'

export type Layers = Pick<DrawingObjects, 'groups' | 'hidden' | 'opacities'>
/** Name of the folder of the objects that are in no group. */
export const LOOSE_FOLDER = 'layer_1'

interface Props {
  /** Objects in drawing order, from the bottom up (the tree shows them the other way round). */
  groups: DrawingGroup[]; members: { id: string; name: string }[]
  hidden?: string[]; opacities?: DrawingObjects['opacities']; locked?: string[]
  selection: string[]; choose: (ids: string[]) => void
  save: (patch: Layers) => boolean
  /** Shows a change of opacity while its slider moves (null: back to what is saved). */
  preview: (patch: Layers | null) => void
  lock?: (ids: string[], on: boolean) => void
  blocked: boolean
}
interface Folder { id: string; name: string; members: string[]; group?: DrawingGroup }

// Grupos (Angie, 14-12): folders that fold, as the layers of a drawing program; the objects in no group go in «layer_1».
// Eye, padlock and opacity at the right of each card, shown on hover (and always while they are not at rest).
export function GroupTree(p: Props) {
  const [folded, setFolded] = useState<Set<string>>(() => new Set())
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const pending = useRef<Layers | null>(null)
  const names = new Map(p.members.map(m => [m.id, m.name]))
  const grouped = new Set(p.groups.flatMap(g => g.members))
  // Top of the list = drawn on top (Angie, 15-12: Elevar went down the list): `members` come from the bottom up.
  const place = new Map(p.members.map((m, i) => [m.id, i]))
  const topFirst = (ids: string[]) => [...ids].sort((a, b) => (place.get(b) ?? -1) - (place.get(a) ?? -1))
  const folders: Folder[] = [...p.groups.map(g => ({ id: g.id, name: g.name, members: topFirst(g.members.filter(id => names.has(id))), group: g })),
    { id: LOOSE_FOLDER, name: LOOSE_FOLDER, members: topFirst(p.members.map(m => m.id).filter(id => !grouped.has(id))) }]
  const hidden = new Set(p.hidden ?? []), locked = new Set(p.locked ?? []), chosen = new Set(p.selection)
  const ownOpacity = (id: string) => p.opacities?.find(item => item.id === id)?.opacity ?? 1

  // Click: only these on the canvas; Mayús (or Ctrl) + click adds them to the selection or takes them out.
  function pick(event: MouseEvent, ids: string[]) {
    if (!ids.length) return
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      const all = ids.every(id => chosen.has(id))
      p.choose(all ? p.selection.filter(id => !ids.includes(id)) : [...new Set([...p.selection, ...ids])])
    } else p.choose(ids)
  }
  function withOpacity(ids: string[], value: number): Layers {
    const rest = (p.opacities ?? []).filter(item => !ids.includes(item.id))
    return { opacities: value >= 1 ? rest : [...rest, ...ids.map(id => ({ id, opacity: value }))] }
  }
  function setHidden(ids: string[], hide: boolean) {
    const rest = (p.hidden ?? []).filter(id => !ids.includes(id))
    p.save({ hidden: hide ? [...rest, ...ids] : rest })
  }
  function rename() {
    if (!renaming) return
    const name = renaming.name.trim()
    setRenaming(null)
    if (name) p.save({ groups: p.groups.map(g => g.id === renaming.id ? { ...g, name } : g) })
  }
  // The three icons of a card; they keep their place whether they are shown or not.
  function controls(label: string, state: { hidden: boolean; locked: boolean; opacity: number }, act: { hide: (on: boolean) => void; lock: (on: boolean) => void; opacity: (value: number) => Layers }) {
    const percent = Math.round(state.opacity * 100)
    return <span className={styles.layerTools} data-active={state.hidden || state.locked || state.opacity < 1 || undefined}>
      <Button appearance="integrated" disabled={p.blocked} aria-pressed={state.hidden} aria-label={(state.hidden ? 'Mostrar ' : 'Ocultar ') + label} title={state.hidden ? 'Mostrar' : 'Ocultar'}
        data-on={state.hidden || undefined} onClick={() => act.hide(!state.hidden)}>{state.hidden ? <EyeOff /> : <Eye />}</Button>
      <Button appearance="integrated" disabled={p.blocked || !p.lock} aria-pressed={state.locked} aria-label={(state.locked ? 'Desbloquear ' : 'Bloquear ') + label} title={state.locked ? 'Desbloquear' : 'Bloquear'}
        data-on={state.locked || undefined} onClick={() => act.lock(!state.locked)}>{state.locked ? <Lock /> : <LockOpen />}</Button>
      <span className={styles.layerSlider} data-on={state.opacity < 1 || undefined}>
        <SliderButton title={'Opacidad de ' + label} icon={Opacity} integrated translucent disabled={p.blocked} min={10} max={100} step={5} value={percent} text={percent + ' %'}
          onChange={value => { pending.current = act.opacity(value / 100); p.preview(pending.current) }}
          onCommit={() => { const patch = pending.current; pending.current = null; p.preview(null); if (patch) p.save(patch) }} />
      </span>
    </span>
  }

  return <div className={styles.layerTree} role="tree" aria-label="Grupos">
    {folders.map(folder => {
      const open = !folded.has(folder.id), ids = folder.members, g = folder.group
      const shut = ids.length > 0 && ids.every(id => locked.has(id))
      const folderHidden = g ? g.visible === false : ids.length > 0 && ids.every(id => hidden.has(id))
      const opacity = g ? g.opacity ?? 1 : ids.length ? ownOpacity(ids[0]!) : 1
      const selected = ids.length > 0 && ids.every(id => chosen.has(id))
      return <div key={folder.id} role="treeitem" aria-expanded={open} aria-selected={selected}>
        <div className={styles.layerRow} data-folder data-selected={selected || undefined}>
          <Button appearance="integrated" aria-label={(open ? 'Plegar ' : 'Desplegar ') + folder.name} title={open ? 'Plegar' : 'Desplegar'}
            onClick={() => setFolded(current => { const next = new Set(current); if (open) next.add(folder.id); else next.delete(folder.id); return next })}>
            {open ? <ChevronDown /> : <ChevronRight />}</Button>
          {renaming?.id === folder.id
            ? <Input autoFocus aria-label="Nombre del grupo" value={renaming.name} maxLength={INPUT_BUDGETS.textCharacters} onChange={e => setRenaming({ id: folder.id, name: e.target.value })}
              onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); rename() } if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null) } }} />
            : <button type="button" className={styles.layerName} disabled={p.blocked} title={g ? 'Doble clic para cambiar el nombre' : undefined}
              onMouseDown={e => { if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault() }} onClick={e => pick(e, ids)}
              onDoubleClick={() => { if (g) setRenaming({ id: g.id, name: g.name }) }}><strong>{folder.name}</strong></button>}
          {controls(folder.name, { hidden: folderHidden, locked: shut, opacity }, {
            hide: on => g ? p.save({ groups: p.groups.map(item => item.id === g.id ? { ...item, visible: !on } : item) }) : setHidden(ids, on),
            lock: on => { if (ids.length) p.lock?.(ids, on) },
            opacity: value => g ? { groups: p.groups.map(item => item.id === g.id ? { ...item, opacity: value >= 1 ? undefined : value } : item) } : withOpacity(ids, value),
          })}
        </div>
        {open && <div role="group">
          {ids.length === 0 && <p className={styles.layerEmpty}>Vacío</p>}
          {ids.map(id => {
            const name = names.get(id) ?? id
            return <div key={id} role="treeitem" aria-selected={chosen.has(id)} className={styles.layerRow} data-selected={chosen.has(id) || undefined}>
              <button type="button" className={styles.layerName} disabled={p.blocked} onMouseDown={e => { if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault() }} onClick={e => pick(e, [id])}>{name}</button>
              {controls(name, { hidden: hidden.has(id), locked: locked.has(id), opacity: ownOpacity(id) }, {
                hide: on => setHidden([id], on), lock: on => p.lock?.([id], on), opacity: value => withOpacity([id], value) })}
            </div>
          })}
        </div>}
      </div>
    })}
  </div>
}
