import Dexie from 'dexie'
import type { Table } from 'dexie'

/**
 * Originales que aún no se han podido copiar a la carpeta del dashboard (sin permiso o con un fallo del disco).
 * Se quedan en el navegador, por UIBoard y dashboard, hasta que se copian; así sobreviven a una recarga.
 * Son la única copia que tiene la app: no caducan solos.
 */
export interface PendingOriginals {
  put(documentId: string, dashboard: string, id: string, blob: Blob): Promise<void>
  /** El original, lo dejara el dashboard que lo dejara: su identificador es la huella de su contenido. */
  get(documentId: string, id: string): Promise<Blob | null>
  keys(documentId: string, dashboard: string): Promise<string[]>
  remove(documentId: string, dashboard: string, ids: readonly string[]): Promise<void>
}
interface PendingRecord { documentId: string; dashboard: string; id: string; blob: Blob }

export class PendingOriginalsRepository implements PendingOriginals {
  private readonly table: Table<PendingRecord, [string, string, string]>

  constructor(name = 'angie-dashboard-originales') {
    const db = new Dexie(name)
    db.version(1).stores({ originals: '[documentId+dashboard+id], [documentId+id], [documentId+dashboard]' })
    this.table = db.table('originals')
  }
  async put(documentId: string, dashboard: string, id: string, blob: Blob) { await this.table.put({ documentId, dashboard, id, blob }) }
  async get(documentId: string, id: string) { return (await this.table.where('[documentId+id]').equals([documentId, id]).first())?.blob ?? null }
  async keys(documentId: string, dashboard: string) {
    return (await this.table.where('[documentId+dashboard]').equals([documentId, dashboard]).primaryKeys()).map(key => key[2])
  }
  async remove(documentId: string, dashboard: string, ids: readonly string[]) {
    await this.table.bulkDelete(ids.map((id): [string, string, string] => [documentId, dashboard, id]))
  }
}
