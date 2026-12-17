import Dexie from 'dexie'
import type { DexieOptions, Table } from 'dexie'
import type { WorkDirectoryHandle } from '../platform/files/workFolder'

/** Lo que se recuerda de la carpeta de trabajo en este origen: el acceso (handle) y su identidad. Los datos viven en la carpeta. */
export interface RememberedWorkFolder { handle: WorkDirectoryHandle; id: string; name: string }
interface WorkFolderRecord extends RememberedWorkFolder { key: 'active' }

export interface WorkFolderStorage {
  load(): Promise<RememberedWorkFolder | null>
  save(folder: RememberedWorkFolder): Promise<void>
  clear(): Promise<void>
}

function isRemembered(value: unknown): value is WorkFolderRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<WorkFolderRecord>
  const handle = record.handle as Partial<WorkDirectoryHandle> | undefined
  return typeof record.id === 'string' && typeof record.name === 'string'
    && !!handle && handle.kind === 'directory' && typeof handle.getDirectoryHandle === 'function' && typeof handle.queryPermission === 'function'
}

export class WorkFolderRepository implements WorkFolderStorage {
  private readonly db: Dexie
  private readonly table: Table<WorkFolderRecord, string>
  constructor(name = 'angie-dashboard-workfolder', options?: DexieOptions) {
    this.db = new Dexie(name, options)
    this.db.version(1).stores({ folder: 'key' })
    this.table = this.db.table<WorkFolderRecord, string>('folder')
  }
  async load() {
    const record = await this.table.get('active')
    if (!record) return null
    // Un registro dañado no bloquea: se trata como «sin carpeta» y el usuario la vuelve a elegir.
    if (!isRemembered(record)) return null
    return { handle: record.handle, id: record.id, name: record.name }
  }
  async save(folder: RememberedWorkFolder) {
    await this.table.put({ key: 'active', handle: folder.handle, id: folder.id, name: folder.name })
  }
  async clear() {
    await this.table.delete('active')
  }
}
