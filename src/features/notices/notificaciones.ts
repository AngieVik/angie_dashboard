import type { NoticeLevel } from './noticePreferences'

/**
 * Catálogo único de notificaciones. Cada entrada: tipo de aviso (`level`), nombre en Configuración (`label`),
 * texto corto del aviso emergente (`text`) y, si lo tiene, texto ampliado para el centro de notificaciones (`detalle`).
 * Huecos: `{detalle}` (motivo real, en los diagnósticos) y los datos con nombre de cada entrada (`{nombre}`, `{hora}`…).
 * `tipo: 'incidencia'`: situación pendiente de resolver; vive en «Incidencias activas» hasta que se resuelve.
 */
export interface DefinicionNotificacion { level: NoticeLevel; label: string; text: string; detalle?: string; tipo?: 'incidencia' }

export const NOTIFICACIONES = {
  validation: { level: 'error', label: 'Validación de datos', text: '{detalle}' },
  inputBudget: { level: 'error', label: 'Límite de texto', text: '{detalle}' },
  formValidation: { level: 'error', label: 'Validación de formularios', text: '{detalle}' },
  calendar: { level: 'error', label: 'Calendario · Error', text: '{detalle}' },
  timerStorage: { level: 'error', label: 'Reloj · Almacenamiento', text: '{detalle}' },
  timerAudio: { level: 'error', label: 'Reloj · Sonido', text: '{detalle}' },
  arrangement: { level: 'error', label: 'Vista · Distribución', text: '{detalle}' },
  viewRestoreError: { level: 'error', label: 'Vista · Error al recuperar', text: '{detalle}' },
  viewRestored: { level: 'success', label: 'Vista recuperada', text: 'Vista recuperada.' },
  cleanup: { level: 'error', label: 'Limpieza · Error', text: '{detalle}' },
  clipboardRead: { level: 'error', label: 'Coordenadas · Lectura del portapapeles', text: 'No se pudo leer el portapapeles.' },
  coordinateUnavailable: { level: 'error', label: 'Coordenadas · Conversión no disponible', text: '{detalle}' },
  clipboardPaste: { level: 'error', label: 'Coordenadas · Pegado', text: 'No se pudo pegar. Pega las coordenadas manualmente.' },
  copied: { level: 'success', label: 'Coordenadas copiadas', text: 'Copiado.' },
  copyError: { level: 'error', label: 'Coordenadas · Error al copiar', text: 'No se pudo copiar.' },
  boardImage: { level: 'error', label: 'Pizarra · Imagen de fondo', text: '{detalle}' },
  boardEdit: { level: 'error', label: 'Pizarra · Edición', text: '{detalle}' },
  boardPoints: { level: 'error', label: 'Pizarra · Límite de puntos', text: '{detalle}' },
  planEdit: { level: 'error', label: 'Plano operativo · Edición', text: '{detalle}' },
  planInput: { level: 'error', label: 'Plano operativo · Validación', text: '{detalle}' },
  planCopy: { level: 'error', label: 'Plano operativo · Copiar coordenadas', text: 'No se pudieron copiar las coordenadas.' },
  settingsError: { level: 'error', label: 'Configuración · Error', text: '{detalle}' },
  settingsSaved: { level: 'success', label: 'Configuración guardada', text: 'Configuración guardada.' },
  locationSearch: { level: 'error', label: 'Ubicación · Búsqueda', text: '{detalle}' },
  documentLocal: { level: 'error', label: 'Documento · Recuperación local', text: '{detalle}' },
  documentOperation: { level: 'error', label: 'Documento · Operación fallida', text: '{detalle}' },
  documentSaved: { level: 'success', label: 'Documento · Guardado', text: 'UIBoard guardado correctamente.',
    detalle: 'El archivo {nombre} se ha guardado correctamente a las {hora}.' },
  documentSavedAs: { level: 'success', label: 'Documento · Guardado como', text: 'Nuevo archivo guardado correctamente.',
    detalle: 'Se ha guardado una copia independiente de {original} como {nuevo} a las {hora}.' },
  documentRenamed: { level: 'success', label: 'Documento · Cambio de nombre', text: 'UIBoard renombrado correctamente.',
    detalle: 'El archivo {anterior} ha sido renombrado como {nuevo} a las {hora}.' },
  sessionConcurrent: { level: 'warning', label: 'Documento · Sesión concurrente', text: 'Sesión concurrente detectada.', tipo: 'incidencia' },
  writeBlockedConcurrent: { level: 'warning', label: 'Documento · Escritura bloqueada (concurrente)', text: 'Escritura bloqueada por modificación concurrente.', tipo: 'incidencia' },
  writeBlockedExternal: { level: 'warning', label: 'Documento · Escritura bloqueada (externa)', text: 'Escritura bloqueada por modificación externa.', tipo: 'incidencia' },
  storagePermission: { level: 'warning', label: 'Almacenamiento · Permiso', text: 'Almacenamiento persistente denegado por el navegador.', detalle: 'El navegador ha denegado el almacenamiento persistente. Los datos guardados en el navegador podrían borrarse si el equipo se queda sin espacio; los archivos de la carpeta de trabajo no se ven afectados.' },
  workFolderInfo: { level: 'success', label: 'Carpeta de trabajo · Información', text: '{detalle}' },
  workFolderError: { level: 'error', label: 'Carpeta de trabajo · Error', text: '{detalle}' },
  workFolderPermission: { level: 'warning', label: 'Carpeta de trabajo · Permiso', text: 'La carpeta de trabajo necesita permiso.',
    detalle: 'El navegador ha retirado el permiso de la carpeta de trabajo. Hasta darlo de nuevo no se leen ni se guardan en ella las imágenes y los tracks.' },
  dashboardDataAdopted: { level: 'info', label: 'Calendario y Reloj · Paso al dashboard', text: 'Agenda y temporizadores pasados a este dashboard.',
    detalle: 'El calendario y los temporizadores ahora son de cada dashboard. Los que había ({cantidad}) se han pasado a {nombre}.' },
  timersLeftRunning: { level: 'warning', label: 'Reloj · Temporizadores del dashboard cerrado', text: 'Hay temporizadores en marcha en el dashboard cerrado.',
    detalle: 'El dashboard {nombre} tiene {cantidad} en marcha. Siguen contando, pero no sonarán hasta volver a abrirlo.' },
  dashboardDataError: { level: 'error', label: 'Carpeta de trabajo · Calendario y temporizadores', text: 'No se pudo guardar {archivo} en la carpeta.',
    detalle: 'No se pudo leer o guardar {archivo} en la carpeta del dashboard: {detalle} Los datos siguen en este navegador y se volverá a intentar con el siguiente cambio.' },
  dashboardDataDamaged: { level: 'warning', label: 'Carpeta de trabajo · Archivo dañado', text: 'El archivo {archivo} estaba dañado.',
    detalle: 'No se pudo leer {archivo}. Se ha conservado como {copia} y se ha escrito de nuevo con los datos de este navegador.' },
  trashMoved: { level: 'success', label: 'Carpeta de trabajo · Papelera', text: 'Dashboard movido a la papelera.',
    detalle: 'El dashboard {nombre} se ha movido a la papelera a las {hora}.' },
  trashRestored: { level: 'success', label: 'Carpeta de trabajo · Restaurar', text: 'Dashboard restaurado.',
    detalle: 'El dashboard {nombre} se ha restaurado como {destino} a las {hora}.' },
  trashEmptied: { level: 'success', label: 'Carpeta de trabajo · Vaciar papelera', text: 'Papelera vaciada.',
    detalle: 'Se han borrado definitivamente {cantidad} de la papelera a las {hora}.' },
  trashError: { level: 'error', label: 'Carpeta de trabajo · Limpieza', text: '{detalle}' },
  workFolderUnsupported: { level: 'warning', label: 'Carpeta de trabajo · Navegador sin carpetas', text: 'Este navegador no usa la carpeta de trabajo.',
    detalle: 'Los UIBoard se guardan como archivo suelto o como descarga, sin copias de seguridad. Para usar la carpeta de trabajo, abre la app en Chrome o Edge.' },
  resourceStoreFailed: { level: 'warning', label: 'Carpeta de trabajo · Imágenes y tracks', text: 'No se pudo guardar una imagen o un track en la carpeta.',
    detalle: 'Una imagen o un track no se ha podido copiar a la carpeta del dashboard. Sigue disponible en esta sesión; se volverá a intentar con el siguiente cambio.' },
  resourcesRemoved: { level: 'success', label: 'Carpeta de trabajo · Archivos sin usar', text: 'Archivos sin usar quitados.',
    detalle: 'Se han quitado {cantidad} de imágenes y tracks que no usaba ningún dashboard ni sus copias de seguridad, a las {hora}.' },
  backupFailed: { level: 'warning', label: 'Carpeta de trabajo · Copia de seguridad', text: 'No se pudo crear la copia de seguridad.',
    detalle: 'Antes de guardar {nombre} a las {hora} no se pudo copiar la versión anterior. El archivo se ha guardado igualmente.' },
  backupRestored: { level: 'success', label: 'Carpeta de trabajo · Copia recuperada', text: 'Copia de seguridad recuperada.',
    detalle: 'La copia de {nombre} del {fecha} se ha abierto como el dashboard nuevo {destino} a las {hora}.' },
  backupError: { level: 'error', label: 'Carpeta de trabajo · Copias de seguridad', text: '{detalle}' },
  storageEstimateError: { level: 'error', label: 'Almacenamiento · Error al estimar espacio', text: '{detalle}' },
  storageEstimated: { level: 'success', label: 'Almacenamiento · Espacio actualizado', text: 'Estimación de espacio actualizada.' },
  mapSearch: { level: 'error', label: 'Mapa · Error de búsqueda', text: '{detalle}' },
  mapSearchEmpty: { level: 'message', label: 'Mapa · Búsqueda sin resultados', text: 'No se encontraron lugares.' },
  mapSave: { level: 'error', label: 'Mapa · Guardado', text: '{detalle}' },
  gpxPicker: { level: 'error', label: 'Mapa · Selector GPX', text: 'No se pudo abrir el selector GPX. Vuelve a seleccionar el archivo.' },
  gpxLoad: { level: 'error', label: 'Mapa · Carga GPX', text: 'No se pudieron cargar algunos archivos GPX.' },
  gpxPoint: { level: 'error', label: 'Mapa · Selección de punto GPX', text: '{detalle}' },
  gpxExported: { level: 'success', label: 'Mapa · GPX exportado', text: 'GPX exportado correctamente.',
    detalle: 'Se ha exportado {nombre} ({modo}) a las {hora}.' },
  gpxExport: { level: 'error', label: 'Mapa · Error al exportar GPX', text: '{detalle}' },
  mapCopy: { level: 'error', label: 'Mapa · Copiar coordenada', text: 'No se pudo copiar la coordenada.' },
  reportPreview: { level: 'error', label: 'Informes · Vista previa', text: '{detalle}' },
  reportGenerate: { level: 'error', label: 'Informes · Generación', text: '{detalle}' },
  reportSave: { level: 'error', label: 'Informes · Guardado', text: 'No se pudo guardar el informe.' },
  reportPrint: { level: 'error', label: 'Informes · Impresión', text: 'No se pudo abrir la impresión.' },
  centerLocal: { level: 'warning', label: 'Incidencias · Recuperación local', text: '{detalle}', tipo: 'incidencia' },
  centerFile: { level: 'warning', label: 'Incidencias · Archivo', text: '{detalle}', tipo: 'incidencia' },
  centerClock: { level: 'warning', label: 'Incidencias · Reloj', text: '{detalle}', tipo: 'incidencia' },
  centerBoard: { level: 'warning', label: 'Incidencias · Pizarra', text: '{detalle}', tipo: 'incidencia' },
  centerMap: { level: 'warning', label: 'Incidencias · Mapa', text: '{detalle}', tipo: 'incidencia' },
  centerPlan: { level: 'warning', label: 'Incidencias · Plano operativo', text: '{detalle}', tipo: 'incidencia' },
  centerReports: { level: 'warning', label: 'Incidencias · Informes', text: '{detalle}', tipo: 'incidencia' },
  // Textos fijos que antes estaban repartidos por los módulos (motivo por defecto de un error, avisos compuestos…).
  timerConflict: { level: 'error', label: 'Reloj · Cambios en otra pestaña', text: 'Los temporizadores han cambiado en otra pestaña.' },
  timerAutosave: { level: 'error', label: 'Reloj · Autoguardado no disponible', text: 'Autoguardado de temporizadores no disponible.' },
  viewRestoreFailed: { level: 'error', label: 'Vista · No se pudo recuperar', text: 'No se pudo recuperar la vista.' },
  editRestoreFailed: { level: 'error', label: 'Pizarra y Plano · No se pudo restaurar la edición', text: 'No se pudo restaurar la edición.' },
  saveTargetFailed: { level: 'error', label: 'Pizarra y Plano · Elegir dónde guardar', text: 'No se pudo elegir dónde guardar.' },
  exportSelectionEmpty: { level: 'error', label: 'Pizarra y Plano · Selección vacía al exportar', text: 'La selección no tiene nada que exportar.' },
  boardEditFailed: { level: 'error', label: 'Pizarra · No se pudo modificar', text: 'No se pudo modificar la Pizarra.' },
  boardExported: { level: 'success', label: 'Pizarra · Exportada', text: 'Pizarra exportada correctamente.',
    detalle: 'Se ha exportado {nombre} a las {hora}.' },
  boardExportEmpty: { level: 'error', label: 'Pizarra · Nada que exportar', text: 'La Pizarra no tiene nada que exportar.' },
  boardExportFailed: { level: 'error', label: 'Pizarra · Error al exportar', text: 'No se pudo exportar la Pizarra.' },
  planEditFailed: { level: 'error', label: 'Plano operativo · No se pudo actualizar', text: 'No se pudo actualizar el plano.' },
  planExported: { level: 'success', label: 'Plano operativo · Exportado', text: 'Plano exportado correctamente.',
    detalle: 'Se ha exportado {nombre} a las {hora}.' },
  planExportEmpty: { level: 'error', label: 'Plano operativo · Nada que exportar', text: 'El Plano no tiene nada que exportar.' },
  planExportFailed: { level: 'error', label: 'Plano operativo · Error al exportar', text: 'No se pudo exportar el Plano.' },
  reportPreviewFailed: { level: 'error', label: 'Informes · Vista previa no disponible', text: 'No se pudo preparar la vista previa del informe.' },
  reportGenerateFailed: { level: 'error', label: 'Informes · No se pudo generar', text: 'No se pudo generar el informe.' },
  storageEstimateUnavailable: { level: 'error', label: 'Almacenamiento · Estimación no disponible', text: 'Estimación de espacio no disponible.' },
  mapSaveFailed: { level: 'error', label: 'Mapa · No se pudieron guardar los cambios', text: 'No se pudieron guardar los cambios del mapa.' },
  mapServiceOffline: { level: 'warning', label: 'Mapa · Servicio sin conexión', text: 'Sin conexión con el servicio de {nombre}: se muestra la última copia descargada' },
  mapPointsFailed: { level: 'error', label: 'Mapa · Puntos no descargados', text: 'No se pudieron descargar los puntos de {nombre} y no hay copia guardada' },
  mapTilesFailed: { level: 'error', label: 'Mapa · Teselas no cargadas', text: 'No se pudieron cargar las teselas de {nombre}' },
  gpxExportFailed: { level: 'error', label: 'Mapa · No se pudo exportar el GPX', text: 'No se pudo exportar el GPX.' },
  gpxPointFailed: { level: 'error', label: 'Mapa · No se pudo seleccionar el punto GPX', text: 'No se pudo seleccionar el punto GPX.' },
  // Textos de las incidencias activas.
  gpxPending: { level: 'warning', label: 'Incidencias · GPX pendiente', text: 'GPX pendiente: {nombre}', tipo: 'incidencia' },
  localConflict: { level: 'warning', label: 'Incidencias · Copia local cambiada en otra pestaña', text: 'Otra pestaña cambió la copia local. Esta sesión no puede sobrescribirla. Usa Guardar como para conservar tus cambios en un archivo.', tipo: 'incidencia' },
  localUnreadable: { level: 'warning', label: 'Incidencias · Recuperación ilegible', text: 'No se pudo leer la recuperación de este dispositivo.', tipo: 'incidencia' },
  localUnconfirmed: { level: 'warning', label: 'Incidencias · Sin copia local confirmada', text: 'Los cambios de esta sesión no tienen una copia local confirmada.', tipo: 'incidencia' },
  timerStorageConflict: { level: 'warning', label: 'Incidencias · Temporizadores cambiados en otra pestaña', text: 'Otra pestaña ha cambiado los temporizadores. Recargar sustituirá los cambios locales pendientes.', tipo: 'incidencia' },
  timerStorageCorrupt: { level: 'warning', label: 'Incidencias · Registro de temporizadores dañado', text: 'El registro guardado de temporizadores está dañado. Las alarmas automáticas están bloqueadas hasta recuperar el almacén.', tipo: 'incidencia' },
  timerStorageUnavailable: { level: 'warning', label: 'Incidencias · Autoguardado no disponible', text: 'Autoguardado no disponible', tipo: 'incidencia' },
} as const satisfies Record<string, DefinicionNotificacion>
export type NotificacionId = keyof typeof NOTIFICACIONES

/** Rellena los huecos con nombre de una plantilla; un hueco sin dato se queda tal cual. */
export function rellenarNotificacion(plantilla: string, datos: Readonly<Record<string, string>>) {
  return plantilla.replace(/\{(\w+)\}/g, (hueco: string, clave: string) => Object.hasOwn(datos, clave) ? datos[clave]! : hueco)
}

/** Texto de una entrada del catálogo con sus datos. */
export function textoNotificacion(id: NotificacionId, datos: Readonly<Record<string, string>> = {}) {
  return rellenarNotificacion(NOTIFICACIONES[id].text, datos)
}
/** Motivo real de un error o, si no lo hay, el texto por defecto del catálogo. */
export function motivo(error: unknown, porDefecto: NotificacionId) {
  return error instanceof Error && error.message.trim() ? error.message : textoNotificacion(porDefecto)
}

/**
 * Cuadros de diálogo (17-12, D1–D6). Todos se abren como ventana con barra de título, icono y X; Esc = Cancelar.
 * Tipos: Información (solo Cancelar), Confirmación (verbo + Cancelar), Advertencia (verbo destacado + Cancelar; foco en Cancelar),
 * Selección (opciones + Cancelar) y Solicitud de datos (campos + Aceptar + Cancelar). Huecos con nombre como en las notificaciones.
 */
export type TipoDialogo = 'informacion' | 'confirmacion' | 'advertencia' | 'seleccion' | 'solicitud'
export interface DefinicionDialogo { tipo: TipoDialogo; titulo: string; texto?: string; accion?: string }

export const DIALOGOS = {
  // Advertencias de borrado (solo donde no se puede deshacer, según Angie).
  timelineDelete: { tipo: 'advertencia', titulo: 'Eliminar entradas', texto: 'Se eliminarán {cantidad} del Registro. Esta acción no se puede deshacer.', accion: 'Eliminar' },
  elementsDelete: { tipo: 'advertencia', titulo: 'Eliminar elementos', texto: '{eliminado}, también de la Pizarra y del Plano operativo.', accion: 'Eliminar' },
  unitsDelete: { tipo: 'advertencia', titulo: 'Eliminar dotaciones', texto: '{eliminado}, también de la Pizarra y del Plano operativo.', accion: 'Eliminar' },
  calendarEventDelete: { tipo: 'advertencia', titulo: 'Eliminar evento', texto: 'Se eliminará «{evento}» del Calendario. Esta acción no se puede deshacer.', accion: 'Eliminar' },
  coordinatesClear: { tipo: 'advertencia', titulo: 'Borrar coordenadas', texto: 'Se borrarán las coordenadas introducidas. Esta acción no se puede deshacer.', accion: 'Borrar' },
  notebookBlockDelete: { tipo: 'advertencia', titulo: 'Eliminar bloque', texto: 'Se eliminará {bloque} del Cuaderno con todo su contenido. Esta acción no se puede deshacer.', accion: 'Eliminar' },
  notebookRowDelete: { tipo: 'advertencia', titulo: 'Eliminar fila', texto: 'Se eliminará la fila {fila} del checklist. Esta acción no se puede deshacer.', accion: 'Eliminar' },
  settingsReset: { tipo: 'advertencia', titulo: 'Restablecer los valores predeterminados', texto: 'Todos los ajustes volverán a sus valores predeterminados. No se guardan hasta pulsar Aplicar o Guardar.', accion: 'Restablecer' },
  resourcesUnused: { tipo: 'advertencia', titulo: 'Quitar archivos sin usar', texto: 'Se borrarán las imágenes y los tracks que no usa ningún dashboard ni sus copias de seguridad. Esta acción no se puede deshacer.', accion: 'Quitar' },
  trashEmpty: { tipo: 'advertencia', titulo: 'Vaciar papelera', texto: 'Se borrarán definitivamente {cantidad} de la papelera. Esta acción no se puede deshacer.', accion: 'Vaciar' },
  workFolderForget: { tipo: 'advertencia', titulo: 'Olvidar carpeta de trabajo', texto: 'La app dejará de usar la carpeta {carpeta}. Los archivos de la carpeta no se borran.', accion: 'Olvidar' },
  // Selección de opciones.
  settingsUnsaved: { tipo: 'seleccion', titulo: 'Cambios sin guardar', texto: 'Hay cambios sin guardar en Configuración.' },
  fileUnsaved: { tipo: 'seleccion', titulo: 'Cambios sin guardar' },
  fileOpen: { tipo: 'seleccion', titulo: 'Abrir UIBoard', accion: 'Abrir explorador' },
  fileBackups: { tipo: 'seleccion', titulo: 'Abrir copia de seguridad' },
  // Confirmación.
  fileClose: { tipo: 'confirmacion', titulo: 'Cerrar UIBoard', texto: '¿Cerrar {nombre}?', accion: 'Cerrar' },
  cleanup: { tipo: 'confirmacion', titulo: 'Limpieza', texto: 'Selecciona los módulos y revisa sus efectos antes de confirmar. Puedes incluir módulos cerrados. Las ventanas permanecerán abiertas.', accion: 'Limpiar' },
  // Advertencia.
  sessionConcurrent: { tipo: 'advertencia', titulo: 'Sesión concurrente detectada', accion: 'Abrir igualmente' },
  // Información.
  noticeHistory: { tipo: 'informacion', titulo: 'Historial de notificaciones', texto: 'El historial de esta sesión está vacío.' },
  // Solicitud de datos.
  fileNew: { tipo: 'solicitud', titulo: 'Nuevo UIBoard' },
  fileRename: { tipo: 'solicitud', titulo: 'Cambiar nombre' },
  trackNew: { tipo: 'solicitud', titulo: 'Nuevo track' },
  trackJoin: { tipo: 'solicitud', titulo: 'Unir tracks' },
} as const satisfies Record<string, DefinicionDialogo>
export type DialogoId = keyof typeof DIALOGOS
