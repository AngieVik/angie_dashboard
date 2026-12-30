import { Ambulance, Calculator, CalendarDays, ClipboardList, Clock3, FileText, Info, Map, MapPinned, MapPin, NotebookPen, Package, PanelsTopLeft, Radio, SunMoon } from 'lucide-react'
import type { ModuleId, Size } from './layoutTypes'

export type ModuleSizeMode = 'standard' | 'editable' | 'feed' | 'specific'
interface ModuleDefinition { name: string; initial: readonly [number, number]; minimum: readonly [number, number]; baseHeight: 'minimum-content' | 'fixed'; collapsedWidth?: number; autoHeightLimit?: number; compactInPlace?: boolean; remembersSize?: boolean; sizeMode: ModuleSizeMode }
const MODULE_AUTO_HEIGHT_LIMIT = 500
export const MODULE_REGISTRY = {
  board: { name: 'Pizarra', initial: [400, 420], minimum: [27, 27], baseHeight: 'fixed', remembersSize: true, sizeMode: 'specific' },
  elements: { name: 'Elementos', initial: [150, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, autoHeightLimit: MODULE_AUTO_HEIGHT_LIMIT, sizeMode: 'editable' },
  dotations: { name: 'Dotaciones', initial: [150, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, autoHeightLimit: MODULE_AUTO_HEIGHT_LIMIT, sizeMode: 'editable' },
  information: { name: 'Información', initial: [240, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, autoHeightLimit: MODULE_AUTO_HEIGHT_LIMIT, sizeMode: 'feed' },
  operations: { name: 'Operativo', initial: [150, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, remembersSize: true, sizeMode: 'specific' },
  coordinates: { name: 'Coordenadas', initial: [650, 30], collapsedWidth: 400, minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, remembersSize: true, sizeMode: 'standard' },
  map: { name: 'Mapa', initial: [400, 420], minimum: [27, 27], baseHeight: 'fixed', remembersSize: true, sizeMode: 'specific' },
  plan: { name: 'Plano operativo', initial: [510, 420], minimum: [27, 27], baseHeight: 'fixed', remembersSize: true, sizeMode: 'specific' },
  clock: { name: 'Reloj', initial: [240, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, autoHeightLimit: MODULE_AUTO_HEIGHT_LIMIT, remembersSize: true, sizeMode: 'editable' },
  calendar: { name: 'Calendario', initial: [150, 30], minimum: [27, 27], baseHeight: 'minimum-content', remembersSize: true, sizeMode: 'specific' },
  calculator: { name: 'Calculadora', initial: [150, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, remembersSize: true, sizeMode: 'standard' },
  solar: { name: 'Sol y crepúsculos', initial: [240, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, remembersSize: true, sizeMode: 'standard' },
  notebook: { name: 'Cuaderno', initial: [150, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, autoHeightLimit: MODULE_AUTO_HEIGHT_LIMIT, remembersSize: true, sizeMode: 'editable' },
  timeline: { name: 'Registro', initial: [240, 30], minimum: [27, 27], baseHeight: 'minimum-content', compactInPlace: true, autoHeightLimit: MODULE_AUTO_HEIGHT_LIMIT, sizeMode: 'feed' },
  reports: { name: 'Informes', initial: [400, 420], minimum: [27, 27], baseHeight: 'fixed', remembersSize: true, sizeMode: 'specific' },
} as const satisfies Record<ModuleId, ModuleDefinition>

// docs/design.md defines opening sizes and automatic height limits.
// 30px is a placeholder for measured initial heights; fixed surfaces keep their opening size.
export function moduleBaseSize(id: ModuleId): Size {
  const definition = MODULE_REGISTRY[id]
  return { width: definition.initial[0], height: definition.initial[1] }
}

// Opening sizes are independent of the content minimum used by manual resizing.
// Keep the expanded floor above the compact-state threshold (29px).
export function moduleExpandedMinimumSize(id?: ModuleId): Size {
  return { width: id ? MODULE_REGISTRY[id].minimum[0] : 27, height: 30 }
}

export function moduleAutoHeightLimit(id?: ModuleId): number {
  const definition: ModuleDefinition | undefined = id ? MODULE_REGISTRY[id] : undefined
  return definition?.autoHeightLimit ?? Infinity
}

// Compaction placement is independent of the automatic sizing capability.
/** Expanding from collapsed returns to the size the window had when it was collapsed (dialogs always do). */
export function moduleRemembersSize(id?: ModuleId): boolean {
  const definition: ModuleDefinition | undefined = id ? MODULE_REGISTRY[id] : undefined
  return !definition || definition.remembersSize === true
}
export function moduleCompactsInPlace(id?: ModuleId): boolean {
  const definition: ModuleDefinition | undefined = id ? MODULE_REGISTRY[id] : undefined
  return definition?.compactInPlace === true
}

// The collapsed bar is as wide as the opening size unless the module sets its own (Coordenadas opens in two columns).
export function moduleCollapsedWidth(id?: ModuleId): number {
  const definition: ModuleDefinition | undefined = id ? MODULE_REGISTRY[id] : undefined
  return definition ? definition.collapsedWidth ?? definition.initial[0] : 200
}

export const MODULE_ICONS = { board: PanelsTopLeft, elements: Package, dotations: Ambulance, information: Info, operations: Radio, coordinates: MapPin, map: Map, plan: MapPinned, clock: Clock3, calendar: CalendarDays, calculator: Calculator, solar: SunMoon, notebook: NotebookPen, timeline: ClipboardList, reports: FileText }
