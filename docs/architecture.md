# Arquitectura de Angie Dashboard

Consulta el apartado del área afectada. [Diseño](design.md) reúne medidas, colores y reglas comunes; [Operaciones](OPERATIONS.md), los procedimientos. Los contratos de este archivo describen el estado actual: si una mejora de rendimiento o funcionamiento los necesita cambiar, propónlo y actualiza el apartado en el mismo cambio.

## Capas y propietarios

| Área | Responsabilidad |
| --- | --- |
| `src/app/` | `App.tsx` ensambla documento, ventanas, cámara y comunicación entre módulos; `recovery/` contiene la recuperación global. |
| `src/domain/` | Tipos, esquemas, comandos, validación, límites de entrada y estados operativos. |
| `src/features/` | Componentes, comandos y estilos de cada funcionalidad. Dotaciones reutiliza Elementos; Plano reutiliza Mapa y el dibujo de Pizarra. |
| `src/layout/` | Registro de módulos, marcos, medición, colocación, gestos y zoom. |
| `src/platform/` | Archivos, portapapeles, permisos, formatos y capacidades del navegador. |
| `src/storage/` | Adaptadores de almacenamiento, recuperación y recursos de sesión. |
| `src/components/ui/`, `src/styles/` | Componentes base y sistema visual compartido ([Diseño](design.md#css)). |

## Datos y persistencia

### Documento portable (UIBoard)

`domain/document/types.ts` define `UIBoardData`, el único contrato de archivo y recuperación; `uiBoardData.ts` lo proyecta y reabre en el formato estricto `angie-uiboard`, sin versiones históricas. Guarda:

- identidad y fechas, módulos abiertos;
- Elementos y Dotaciones (información operativa y referencia de catálogo o emoji), notas y checklists, Registro con revisiones;
- dibujos de Pizarra y Plano operativo (trazos, figuras con puntos unidos y trazos compuestos, etiquetas y grupos) y sus notas rápidas (texto, posición y tamaño);
- pines (posición y aspecto en Pizarra; posición en Plano) y marcadores del Mapa.

Quedan en la sesión: geometría y navegación de ventanas, imágenes y otros binarios, GPX, capas del mapa e informes generados. Al reabrir se descartan las referencias a objetos que no están en el archivo (imágenes, pines retirados).

`features/document/documentStore.ts` coordina edición, sustitución y guardado. `platform/files/fileAccess.ts` guarda `*.uiboard.json` con File System Access API o inicia una descarga cuando falta el selector; el resultado de archivo y el de copia local se confirman por separado.

### Recuperación local

`storage/uiBoardRecovery.ts` mantiene una sola copia `active` transaccional en IndexedDB, tras inactividad o al ocultar la página. Sus revisiones evitan sobrescribir desde una copia desactualizada de otra pestaña; ante fallos, conserva las ediciones en memoria y ofrece recuperación o guardado en archivo. Fechas y metadatos de archivo se validan aparte del documento: un nombre o fecha inválidos se descartan y un handle sin huella SHA-256 válida se desvincula para pedir otra selección. Cualquier descarte deja el documento pendiente de guardar con su contenido válido.

### Almacenes independientes

| Datos | Ciclo de vida |
| --- | --- |
| Temporizadores | Base `angie-dashboard-timers`, independiente del UIBoard. |
| Eventos de Calendario | Base `angie-dashboard-calendar`, compartida entre documentos. |
| Preferencias y vistas | Registro `AppSettings`, validado por `features/settings/appSettings.ts` y escrito por `settingsStore.ts` con revisión. |
| Historial de avisos | Memoria de la sesión ([Avisos](#avisos)). |
| Zoom de recarga | `layout/navigationStorage.ts`, en `sessionStorage` por documento. |

Los campos de preferencias ausentes en registros anteriores toman su valor predeterminado; añadir campos conserva la versión de IndexedDB y el contrato UIBoard.

Temporizadores: aceptan revisiones numéricas anteriores y escriben tokens únicos. Un registro corrupto bloquea las alarmas automáticas y ofrece en Mensajes → Reloj descargar el registro (JSON de diagnóstico) o «Rescatar y restablecer», que archiva el registro bajo `rescued:<uuid>` y sustituye `active` por los temporizadores de la sesión en una sola transacción. Los fallos de acceso o coordinación ofrecen reintento.

### Estados operativos

`domain/operations/statuses.ts` define fase, abreviatura, icono y descripción; los comandos de dominio mantienen la relación entre dotación, estado actual y Registro. `OperationalStatusIcon` usa los tokens `--color-status-*` (son datos, por eso conservan color dentro de la paleta gris de la interfaz).

| Estado | Indicador y significado |
| --- | --- |
| Disponible | Verde: preparado en su punto de cobertura. |
| Activada | Amarillo: activación ante aviso prioritario. |
| Aproximándose | Azul: en ruta al aviso. |
| Interviniendo | Rojo: asistencia en el aviso. |
| Trasladando | Símbolo de traslado: paciente hacia destino. |
| Transfiriendo | Naranja: transferencia al receptor. |
| Operativa | Verde: reactivación y retorno a cobertura. |
| Inoperativa | Gris oscuro: fuera de servicio temporalmente. |
| Personalizado | Indicador personalizable, sin significado predefinido. |

## Ventanas y navegación

`App` conserva la geometría de ventanas en React (`AngieDocument` no tiene `moduleLayouts`); solo la lista de módulos abiertos entra en el UIBoard. Cerrar descarta geometría y conserva contenido; reabrir pide una colocación nueva.

### Gestos

| Gesto | Efecto |
| --- | --- |
| Arrastre con botón izquierdo o táctil dentro de un módulo | `ModuleFrame` desplaza su contenido. En filas con `data-horizontal-drag` (lista de Pines) el arrastre lateral lleva el elemento a la superficie y solo el vertical desplaza. Umbral de inicio: 4 px. |
| Botón central mantenido | En Pizarra, Mapa y Plano mueve su superficie con cualquier herramienta y sobre cualquier objeto (en mapas, `map-area` llama a `panBy`); en el resto mueve el escritorio. |
| Rueda sobre Pizarra, Mapa o Plano | Zoom de la superficie, con cualquier herramienta e incluso sobre una nota en edición. |
| Rueda sobre otro módulo | Desplazamiento nativo de su contenido; una lista que solo desborda en horizontal se desplaza de lado. |
| Rueda sobre el fondo | Mueve el escritorio (`useViewportGestures`); Mayús + rueda, en horizontal. |
| Ctrl + rueda | Zoom del navegador en toda la app. |
| Ctrl + / − | Zoom del escritorio con el paso configurado. |
| Pellizco | Zoom del escritorio; dentro de los módulos solo desplaza. |

### Propietarios en `src/layout/`

| Archivo | Contrato |
| --- | --- |
| `moduleRegistry.ts` | Nombres, capacidades, tamaños de apertura y si recuerdan su tamaño al recoger. |
| `ModuleFrame.tsx`, `windowContentSize.ts` | Medición inicial, marco, estados compactos, zoom interior y peticiones de espacio del contenido. |
| `DashboardGrid.tsx` | Arrastre y redimensionado manual con superposición; fondo del escritorio (`desktop-backdrop`) bajo las ventanas con el menú contextual del escritorio (la rejilla deja pasar el puntero, `react-grid-layout.css`); reserva extensión durante el gesto. `onFit` escribe ancho y alto en el elemento para evitar el destello del fotograma que RGL pinta con la caja anterior. Envía el `mouseup` que Chrome omite al soltar sobre un control deshabilitado. |
| `findModulePlacement.ts` | Apila bajo columnas del mismo ancho dentro del viewport; busca huecos visibles antes de prolongar hacia abajo, sin solapamiento automático. |
| `repositionModules.ts` | Ordena por ancho descendente y catálogo; `collectModuleBars` recoge en barras por columnas. Ambas vuelven al origen conservando zoom. |
| `workspaceExtent.ts` | La extensión es el máximo entre área visible y bordes actuales; se libera al terminar el gesto. |
| `MobileViewport.tsx` | Desplaza el escritorio mediante cámara (`overflow: clip`, `overflow-anchor: none`). |
| `useViewportGestures.ts` | Separa navegación del escritorio, scroll interior y mapa; cierra el gesto al soltar fuera, perder el foco o quedar el ratón sin botones. |
| `keyboardResize.ts`, `WindowResize` | Redimensionado por teclado y tiradores (`sw`, `se`) con los mismos mínimos, origen e imán. |
| `ZoomControl.tsx`, `moduleZoomStore.ts`, `ModuleZoomContext.ts`, `ModuleSizeContext.ts` | Escala, ajuste y espacio del contenido. |

Tamaños: el mínimo expandido sale de `moduleExpandedMinimumSize` y `constrainWindowContentSize`. Los mínimos manuales de Elementos, Dotaciones, Información, Registro y temporizadores del Reloj cuentan solo título y herramientas (las listas se desplazan); el resto reserva una fila y Operativo muestra siempre todos sus estados. Con imán, `measureModuleContentFit` añade resistencia donde la lista cabe justa. Las listas siguen su tamaño natural (hasta `autoHeightLimit`) mediante `useContentSpace` mientras la ventana conserve el último tamaño automático; un redimensionado manual lo desactiva hasta reabrir.

### Imán

`layout/magnetSettings.ts`: distancia de 1–100 px de pantalla (18 por defecto) y alineación de bordes (activada). `snapModulePosition` y `snapModuleSize` dividen la distancia una sola vez por el zoom. `magnetByDefault` (desactivado) solo se aplica al iniciar.

### Zoom

- Escritorio y módulos: 25 %–200 % (`viewportMath.ts`). `zoomStep` entero de 1–175 puntos (1 por defecto) para flechas y slider; rueda, pellizco y escritura directa son continuos. Cada cambio del escritorio muestra el porcentaje junto al puntero 0,9 s (`ZoomFeedback.tsx`, `PointerFeedback`).
- El zoom de cada módulo se cambia en su sección de Configuración y se aplica al momento (`moduleZoomStore.ts`).
- Pizarra: el zoom del módulo solo escala la barra de herramientas; el lienzo tiene el suyo (25 %–400 %, `boardViewport.ts`), sin esquina fija y guardado en su navegación `.canvas`. El punto bajo el puntero no se mueve.
- Mapa y Plano: nivel de zoom y escala crecen con el zoom del módulo; la barra de escala mide una distancia redonda.

### Limpieza

`documentEdits.MODULE_CLEANUP` es el catálogo único de comandos, resúmenes y efectos; `clearDocumentModules` lo compone y retira del Plano los pines de recursos eliminados. `features/view/cleanupPlan.ts` prepara una vista previa sin mutar el documento y `applyCleanupPlan` exige la misma referencia de documento. Los temporizadores mantienen su guardado independiente.

## Pizarra y Plano operativo

Comparten `features/drawing/` (herramientas, selección, marco con tiradores, historial, goma, medida). Pizarra está en `features/board/` y Plano en `features/plan/`, sobre el mapa.

- **Unidades:** cada figura se dibuja en metros (tamaño a escala) o en píxeles de pantalla. En píxeles (salvo elipse) guarda `anchor` (centro en el mundo) y `points` como desplazamientos en px (`shapeGeometry.ts`, `planInk.ts`); sin `anchor` son metros. El grosor de línea va siempre en px de pantalla.
- **Escala real de Pizarra:** 96 px = 25,4 mm a zoom 100 % (`boardGrid.ts`); la malla y «Escala 1:» de Configuración parten de ahí. «Imán a la malla» (botón de la barra, solo Pizarra) lleva los puntos nuevos y arrastrados a las líneas de la malla a ≤ 8 px (`snapToGrid`, sin anillo al pasar); los imanes de puntos ganan; mover una figura o un grupo avanza en saltos de celda desde donde se agarra (`gridGap`). Dos cadencias (`cadence`, `cadence2`), cada una con dos desplegables en Configuración: frecuencia (0 = apagada, 1/N) y estilo (Sin estilo, Ocultar, Remarcar con su color); `lines` admite varias. Teclas mantenidas al dibujar o arrastrar: Mayús = libre (sin malla, sin imanes de puntos y sin unirse al soltar); Alt solo rompe la simetría de un tirador (no quita la malla); Ctrl = restringe (cuadrado, círculo; en el Plumín atracción suave, sin guías dibujadas, a rayos cada 15° desde el último punto y a la prolongación y longitud del lado anterior, solo a ≤ 8 px; giro en pasos de 15° con el ángulo a la vista; marco proporcional en todas las figuras; mover figuras enteras o grupos en línea recta por el eje en que más se mueven, `axisLock`). Mayús al pulsar = selección.
- **Puntos unidos:** `shapeLinks.ts` mantiene los nodos compartidos entre polilíneas, polígonos, rectángulos y el centro de las circunferencias; `shapeRing.ts` mantiene los puntos unidos sobre la circunferencia (`ring`). Soltar un punto encima de otro punto, lado o borde lo une siempre (sin botón Cable ni Alt); Desconectar (herramienta o clic derecho) separa por completo el vértice pulsado; los puntos creados en una circunferencia se guardan en `marks`. Soltar un punto sobre el otro extremo cierra la figura, sobre su vecino lo fusiona y sobre otro punto, lado o borde los une; los puntos del borde de una circunferencia se deslizan por él y se fusionan entre sí. Polilínea edita los puntos de líneas, polígonos y rectángulos (mover una esquina lo pasa a polígono); al cambiar de herramienta se conserva la selección (Polilínea y Circunferencia nunca muestran marco selector). Circunferencias entre sí: centro con centro, centro sobre el borde de otra (y al revés) y borde con borde: arrastrando el centro cerca de la tangencia (por fuera o por dentro) quedan en contacto (`contacts`, un ángulo y un id por circunferencia; `syncContacts` mueve la que no cambió). Las elipses también: el contacto es aproximado, a lo largo de la línea entre centros (`reach` en `shapeRing.ts`). `syncFigures` aplica contactos, puntos unidos y puntos sobre la circunferencia.
- **Plumín (antes Polilínea y Curva Bézier):** figuras `line`/`polygon`/`rectangle` y `curve` (`curveGeometry.ts`: `points` = ancla, tirador de salida, tirador de entrada, ancla…; abierta 3n−2, cerrada 3n; solo las anclas se unen). Clic en vacío empieza línea; clic en punto lo elige y un segundo clic en el punto elegido dibuja desde él (extremo = continúa; intermedio = línea nueva unida); clic en segmento o borde pone un punto; Mayús+clic suma/resta (también trazos y segmentos); arrastre en vacío = rectángulo de selección; Ctrl+A elige todos los puntos de la figura elegida; los objetos elegidos no llevan recuadro (solo los puntos elegidos, más gordos). Varios puntos elegidos (o un segmento elegido) se mueven juntos al arrastrar y con las flechas. Puntos: normales dentro del grosor de la línea, los de la figura elegida o los puntos elegidos algo más gordos (`PointDot`); tiradores azules con extremo rojo. Al dibujar: clic = punto normal, clic+arrastre = punto con tiradores (Alt rompe la simetría) (solo el primer punto recibe también tirador; volver al punto no crea tiradores); Ctrl ajusta el punto siguiente a la longitud y la línea del lado anterior, o si no a pasos de 15°; termina con Intro, Espacio, clic en el último punto, cerrando en el primero o uniéndose a otro punto o lado. Moldeador (Edición) y puntos elegidos en `penPoints.ts` (`createPointStore` compartido con `SelectionEditor`); un tirador soltado sobre su punto desaparece y una curva sin tiradores vuelve a línea; unir un extremo sin tiradores a uno con un solo tirador le da el simétrico (`completedHandles`). Cuadro (`square`): arrastre = rectángulo; clic = centro y el lado pasa por el puntero. Desconectar (`unplug`) y Tijera (`scissors`, ya fuera de la barra) van en `InkSurface` con `scissors.ts`; Desconectar separa primero el punto unido bajo el clic (`separateAt` de `ShapeSurface`, que se lo pasa con `onUnplug`) y si no hay, corta como la Tijera: un clic corta el trazo o la figura más cercana (8 px): abiertas en dos (la 1.ª conserva el id), cerradas se abren en el corte, circunferencias/elipses pasan a curva abierta que conserva como anclas unidas lo que tenía en el borde (`ring`, `marks`; un contacto pasa a punto unido en la otra con `cutPartners`); Desconectar también parte curvas; las partes van como `InkPiece.shape` (`inkReferences`). Las herramientas de la barra se colocan por su modo (`toolOf`), no por posición.
- **Lápiz regla (antes Regla, 14-12 tarde; modo `measure`):** en `ShapeSurface` (`measure` con `closed`, `measurePick`, `measureDrag`): clic en el primer punto solo = cancelar, en el último = terminar, en el primero con 3+ = cerrar; terminada, se arrastran puntos y lados y Supr quita el elegido (`removeMeasurePick`). El medidor ocupa el hueco de medidas del grupo «Información» (`InfoTools`, `rulerSlot`, `.rulerMeter`; desde el 15-12) y flota abajo a la izquierda si ese grupo está cerrado. Guardar crea la figura con etiquetas `DrawingLabel.measure` (número = lado, `'figure'` = total o área y perímetro) cuyo texto (y sitio, las de lado) calcula `liveLabel` (`figureMeasure.ts`) al dibujar en Pizarra, Plano y exportar.
- **Orden de la columna (14-12, cambiado 15-12):** Edición va dentro de «Objetos y formas» (sin panel `edit`), primero. Desde el 15-12 las medidas y los Datos geométricos van en su propio grupo «Información» (`info`, `InfoTools`, con el medidor del Lápiz regla; sin alto fijo) y todos los grupos, también Objetos y formas, se abren y cierran con su botón o su X (`useDrawingTools.toggle`); la columna sigue mientras quede alguno y su botón la oculta o la abre con Objetos y formas + Información. Orden: Objetos y formas, Información, Grupos, Marcadores, Pines, SRC/MapEngine, GPX, Importar y exportar (los de mapa solo en el Plano). El árbol de Grupos tiene alto fijo con `resize: vertical`.
- **Columna (14-12; lo que cambió el 15-12 manda: medidas en «Información», Lápiz regla, Pines sin voltear):** Edición (Moldeador; grupos Orientación —voltear V/H, girar 90° con `turnChosen`—, Posicionamiento, Color y grosor; Guiones —`dash` = 'dash', 'dot' o patrón en anchos de línea, `dashPattern`/`dashCap`— y Marcadores —`arrows` = extremos, `marker` = forma— en desplegables con dibujo: `Select` con `preview` y `columns`), «Objetos y formas» (panel `geometry`, `ObjectTools.tsx`: Nota rápida, Etiqueta, Etiqueta con la medida; Cuadro, Circunferencia, Regla; medidas de la figura dibujada o elegida en dos columnas fijas: tramos | total o perímetro y área, `describeFigure` devuelve `sides`/`totals`), «Importar y exportar» (panel `export`, `ImportExportTools`; el Plano solo Importar) y Pines (botón al final de la barra; Reubicar, nombre, opacidad, voltear y Retirar con `PinLookActions`; la Edición del pin solo deja nombre con tamaño de letra y contraste dentro del campo, e Información). Las etiquetas tienen `backgroundOpacity`.
- **Circunferencia (14-12):** arrastrar (sin espera) dibuja la elipse inscrita en la caja del arrastre; Ctrl la hace cuadrada (círculo, `squareEnd`); clic = centro y radio.
- **Nota rápida (14-12):** se crea con su esquina superior izquierda en el clic y se redimensiona desde ahí (`noteFromCorner`, `resizeQuickNote`; `position` sigue siendo el centro); la letra es la mayor que cabe entre 8 y 96 px (`fitNoteFont`, también al exportar); con la letra al mínimo y llena no admite más texto; un Intro que no cabe hace crecer la nota una fila.
- **Exportar (Pizarra y Plano):** dentro de «Importar y exportar» (`ExportTools` en `DrawingToolbar.tsx`): SVG o PNG (×2), todo o la selección, Fondo (con fondo, transparente o con fondo y malla) en desplegables (`ExportOptions.background`), y «Guardar en» (`chooseSaveTarget` con `showSaveFilePicker` solo elige el archivo; `saveExport` escribe en él cada vez, o descarga si no hay). Plano (14-12): `planExport.ts` (`planPicture`) pasa los objetos a px de pantalla con la proyección de la vista actual (etiquetas con `liveLabel` antes; pines con su escala de pantalla, `BoardExport.pinScale`, y colocados por su anclaje) y los dibuja el mismo `boardSvg`; sin mapa de fondo (solo transparente). `boardExport.ts` arma el SVG desde los datos a zoom 100 % (1 unidad = 1 px): fondo, malla y ejes, trazos, figuras, etiquetas, pines (icono en data URL) y notas rápidas; sin imágenes insertadas. El PNG lleva la fuente incrustada y se reduce si supera el tamaño de lienzo del navegador (16 000 px por lado). Nombre: título del UIBoard + fecha y hora.
- **Grupos (14-12):** panel en árbol (`GroupTree.tsx`): una carpeta plegable por grupo y «layer_1» con los objetos sueltos (`LOOSE_FOLDER`); miembros = pines, figuras, trazos, etiquetas y notas (`drawingMembers`). Cada tarjeta lleva ojo, candado y opacidad (transparentes hasta pasar el ratón o el foco). Datos de cada superficie: `hidden` (ocultos uno a uno), `opacities` (`{ id, opacity }`) y `DrawingGroup.opacity`; `groupVisible` respeta `hidden` y `objectOpacity` multiplica la del objeto por la de sus grupos (Pizarra, Plano y exportar). El deslizador enseña el cambio con `layerDraft` y lo guarda al soltar. Clic = elegir en el lienzo, Mayús/Ctrl = sumar o quitar, doble clic = renombrar grupo.
- **15-12 (Objetos y formas, medidas y herramientas):** título editable arriba de «Objetos y formas» (`ObjectTitle` en `SelectionEditor`; pines con `PinNameField`, también en cada tarjeta de Pines). Los nombres propios de figuras, trazos, etiquetas y notas van en `names` (`{ id, name }`) de cada superficie y `drawingMembers` los antepone; Grupos lista de arriba (delante) abajo. `MeasureBlock` es una tabla con Tramos, Total/Perímetro + Área y Ángulos (`vertexAngles`, ángulo menor de 180°). Etiquetas vivas nuevas: de tramo (`measure` = lado) y de ángulo (`DrawingLabel.angle` = vértice, `angleLabel` en `figureMeasure.ts`), con las herramientas `sideLabel` y `angleLabel`. El Lápiz regla (antes Regla, modo `measure`) usa imán a nodos y a la malla y la atracción suave de Ctrl (`restricted`), y al guardar marca la figura con `DrawingShape.ruler`, que se dibuja con la línea, los puntos y la letra de la medida. Triángulo (`triangle`): ángulo recto en el primer nodo, catetos por los lados de la caja; Ctrl = isósceles. Pentágono, Hexágono y Octógono (`pentagon`/`hexagon`/`octagon`, figura `polygon`): clic centro + clic vértice (`regularPolygon`, Ctrl = giro de 15°) o arrastre en caja (`boxedPolygon`, Ctrl = regular). Compás (`compass`): clic punta, clic abertura, el arco sigue el giro del puntero y el clic lo termina como `curve` (vuelta entera = `ellipse`); la abertura se guarda en unidades del mundo y vale para el siguiente punto (clic punta, clic inicio); Mayús+clic = abertura nueva; Esc o clic derecho cancela. La tarjeta de Pines lleva el campo de nombre junto a la miniatura y la cabecera solo la opacidad.
- **Datos geométricos (15-12):** `figureData.ts` clasifica la figura por su geometría (círculo, elipse, arco del Compás, triángulo, cuadrado, rectángulo, polígono regular, polígono, línea, curva) y da sus secciones (propia + «Caja delimitadora», OBB de área mínima o caja recta) sin repetir lo que ya dicen Tramos/Perímetro/Área/Ángulos o coincide por definición. Se calcula en pantalla y se mide con la escala del `Ruler` en su centro; `Ruler.place` escribe coordenadas (Pizarra x, y en su unidad; Plano lat, lng) y `Ruler.bearing` da los rumbos del Plano. `FigureDataBlock` (en «Información») solo muestra datos fuera del Selector (`select`/`pan`); cada fila publica sus guías (`Guide`) en `guideStore` al pasar el ratón o al tocarla, y el ojo las enciende todas; `ShapeSurface` las dibuja con `--color-canvas-guide` (Configuración › Color de guías, `canvas.guide`, 70 % por defecto). «Tramos (n)» en `MeasureBlock`.
- **Plumín (12-12 tarde):** un clic en vacío, segmento o nodo solo deja un marcador (`markerAt`, icono CircleDashed); un clic en otro sitio lo anula; clicar sobre él: en vacío empieza línea (`startFromMarker`), en un segmento pone un nodo (`insertVertex`), en un nodo dibuja desde él. Clic en nodo = solo ese nodo; rectángulo = solo nodos (`nodesIn`); selección del Plumín = solo nodos (12-12, `docs/.temp/modelo_seleccion.md`): figura entera = todos sus nodos elegidos (desde el 14-12 una figura recién hecha o venida del Selector ya no los recibe todos: en las herramientas de nodos solo se marcan los elegidos a propósito, `nodeTool`; un clic del Plumín en un compuesto o una circunferencia elige todos sus nodos); pulsar un nodo elegido y arrastrar mueve todos los elegidos de cualquier figura, clic sin arrastrar deja ese; arrastrar un segmento no elegido coge sus dos nodos (`Drag.taken`); Mayús+clic en segmento alterna segmento ↔ trazado entero; quitar el último nodo de una figura la saca de la selección. Selector: un objeto = una figura o un trazado compuesto (`compoundOf`); las unidas por nodos son independientes. Combinar (Ctrl+K, `combine`, `combinable`) = mismo `compound` y un estilo (`syncCompounds` en `syncFigures` lo mantiene); relleno par-impar de todo el compuesto bajo su primera figura (`compoundFill.ts`, también Plano y exportar). Agrupar (Ctrl+G) = grupo del panel Grupos; en el Selector un miembro trae el grupo (efecto en `useDrawingSelection`). Las uniones también caen en segmentos curvos (`LinkTarget.curve`, `splitCurve` en `joinPoint`). Estilo de nodos y selección: `.node`, `.selectedLine`, `.chosenSegment` con los tokens `--color-canvas-*`. Punteros de herramienta: `--cursor-tool-*` en `iconCursors.ts`.
- **Goma:** borra entera la selección «entera» (trazos elegidos o figuras con todos sus nodos elegidos, `wholeSelection` en `InkSurface`, 14-12); sin selección borra el nodo que toca o, si no, el segmento (`sweptSides`/`figureSides` en `eraseInk.ts`, `withoutSides` en `vertexErase.ts`); circunferencias siempre enteras.
- **Selección:** pines, figuras y trazos en una sola selección (Mayús+clic alterna; el rectángulo incluye pines; Ctrl queda para atajos). El grupo mueve, gira y voltea; flechas mueven 1 px (Mayús 10 px); Supr retira. Orden: figuras, trazos y etiquetas por su lista; pines entre pines y notas entre notas por `stack` de la superficie (`stacked`/`restack` en `drawingOrder.ts`). Con la Goma o Desconectar activos, el clic derecho pasa de su capa (`InkSurface`) a la de figuras, que busca la figura bajo el clic (`shapeNear`). Ctrl+C/V/D copian, pegan y duplican figuras y trazos con sus etiquetas, también entre Pizarra y Plano (`drawingClipboard.ts`; los pines no se copian). El menú contextual (solo las opciones que se pueden usar) ofrece sobre un objeto Editar, Copiar, Duplicar, Agrupar/Desagrupar, Combinar, Separar, Desconectar, Añadir vértice, Voltear, orden, Bloquear/Desbloquear y Eliminar; en vacío, con Seleccionar, Pegar aquí y Desbloquear todo (`clipboard` de `useDrawingSelection`).
- **Orden y bloqueo:** el orden es el de cada lista (figuras, trazos, etiquetas; la última encima). `locked` de cada superficie guarda los ids bloqueados (figuras, trazos, etiquetas, pines por elemento y notas rápidas): se dibujan, pero no se seleccionan, editan, borran con la goma ni atraen imanes; se desbloquean con clic derecho, Edición o Grupos (`drawingOrder.ts`).

## Configuración

`SettingsDialog` se abre desde `FileMenu` y mantiene sus paneles montados; los nombres vienen de `MODULE_REGISTRY` y el orden de `settingsModuleOrder.ts`.

- **Tiempo real:** `createSettingsDraft` trabaja sobre un borrador y `setPreview` lo aplica al momento a toda la app (también Formatos y Accesibilidad); cada edición del borrador es una sola actualización, sin el paso de guardado, para que los sliders no pierdan valores.
- **Botones:** Aplicar guarda y sigue, Guardar guarda y cierra, Cerrar cierra. Guardar persiste el borrador en una escritura con la revisión original; un fallo conserva el borrador. Cerrar con cambios usa `requiredAction` (Guardar o Cerrar) y Cerrar descarta la vista previa.
- `settingsNumberDrafts.ts` conserva textos numéricos y los confirma con Intro, al salir del campo o al guardar. Restablecer prepara `emptySettings()` y conserva vistas, contenido y permisos.
- Permisos, cargar vista y zoom de módulo son acciones inmediatas.

### Arranque y vistas guardadas

- `initialModules: null` restaura la sesión previa y `[]` abre sin módulos; `initialArrangement` admite `ordered` (por defecto) y `bars`; `initialZoom` empieza en 100 %. `App` espera las preferencias antes de colocar ventanas.
- En una recarga con UIBoard recuperado mandan sus módulos abiertos y el zoom de `navigationStorage`; abrir otro archivo usa sus módulos.
- `features/settings/savedDesktopViews.ts` valida hasta 50 vistas con nombre único (hasta 80 caracteres): módulos, posición, tamaño, capas, activo y cámara. Recuperar una vista abre y cierra ventanas y puede marcar el UIBoard como modificado. Las vistas son locales al dispositivo.

### Formatos y accesibilidad

`formatPreferences.ts`: fecha DD/MM/AAAA (por defecto), MM/DD/AAAA o AAAA-MM-DD; 24 h (por defecto) o 12 h; unidades métricas (por defecto) o imperiales. `platform/formatting.ts` centraliza presentación y conversiones; los datos internos siguen en metros, ISO y HH:mm. Zulu usa UTC; Registro y guardado, Europe/Madrid; Reloj y cálculo solar, su zona; avisos y GPX, la del dispositivo.

`accessibilityPreferences.ts`: tamaño de texto 100/125/150/200 %, alto contraste y movimiento (sistema o reducido). `AccessibilityRuntime` se monta en `main.tsx` fuera de `GlobalErrorBoundary`, así que también cubre portales y la recuperación global. En movimiento reducido, Mapa y Plano quitan animación e inercia.

### Avisos

`features/notices/noticePreferences.ts`: duración de 1–120 s (5 por defecto) y niveles Aviso, Completado, Información, Advertencia, Error y En curso, todos habilitados al inicio. `features/settings/noticeSelection.ts` une catálogo, historial y selecciones guardadas por texto original. El catálogo `NOTICE_MESSAGES` se genera desde los literales del código ([guía de scripts](guia_scripts.md#catálogo-de-avisos)).

`components/ui/sonner/toast.ts` filtra por texto original y registra también los suprimidos; `noticeHistoryStore` guarda las últimas 200 entradas en memoria. Los avisos persistentes de archivo, recuperación, Reloj, Pizarra, mapas e Informes se publican sin duplicar una fuente sin cambios.

`PermissionsDialog.tsx` pide el almacenamiento persistente (`platform/pwaPermissions.ts`) desde la pulsación y presenta concesión, rechazo, API ausente o error según el resultado real.

## Procesamiento y recuperación de fallos

Los workers de documento leen y validan JSON; los de GPX analizan XML, métricas y geometría y transfieren `ArrayBuffer`. Cada operación lleva la generación del documento para descartar resultados obsoletos. Las cargas pesadas usan `React.lazy`/`Suspense`; cada ventana tiene `ModuleErrorBoundary` con reintento y cierre, y `GlobalErrorBoundary` ofrece «Descargar copia recuperable».

Temporizadores: tiempo monotónico en marcha y marcas civiles para presentar y guardar; la suspensión se reconcilia sin contar dos veces. Web Locks y BroadcastChannel coordinan pestañas; sin Web Locks se avisa y las alarmas automáticas se desactivan. `timerStore` separa la lista del pulso de 250 ms y solo las filas en marcha se suscriben a él.

## Cartografía, informes y sin conexión

- `mapBackgrounds.ts` declara los mapas y `mapOverlays.ts` los temas (WMS/XYZ, cuadrícula UTM y puntos como DEA de OpenAEDMap). El panel MapEngine (botón en Mapa; columna `src` en Plano) apila Mapa de detalle (TopMap), Mapa base (CoreMap) y Mapa de apoyo (BackgroundMap) más los temas con su opacidad.
- `mapAttributionText.ts` define los créditos exigidos por cada licencia y los combina en la barra inferior; los enlaces abren en pestaña nueva.
- `mapSearch.ts` y la elevación requieren conexión. La PWA (`vite.config.ts`) precachea la app y recursos locales; mapas y servicios externos siguen online. La actualización espera a que se cierren las pestañas de la versión anterior.
- Informes: `ReportsModule.tsx` coordina selección, vista previa (iframe), HTML e impresión; `documentStore.generateReport` captura una instantánea y carga `reportEngine.ts`, `documentReport.ts` y `reportPagination.ts`. `reportTypography.ts` incrusta Roboto Condensed local con plazo de 5 s y fallback fijado antes de paginar.

### Políticas HTTP del servidor estático

`server/server.mjs` sirve `dist/` con `Content-Security-Policy`, `X-Frame-Options: DENY` y `X-Content-Type-Options: nosniff`, también en HEAD y errores. La CSP impide enmarcar la app, bases alternativas, objetos y envíos de formularios; scripts, workers, manifiesto y audio solo del mismo origen; imágenes del mismo origen, HTTPS, `data:` y `blob:`.

Excepciones actuales: `script-src 'unsafe-eval'` porque Ajv compila el esquema en ejecución y `tzf-wasm` lo necesita; `style-src 'unsafe-inline'` para estilos dinámicos e informes; `connect-src 'self' https:` para búsqueda, elevación y servicios de capas. Quitarlas requiere precompilar validadores y revisar esos consumidores. Vite y el alojamiento público tienen su propia configuración (HTTPS/HSTS los aporta el alojamiento).

## Límites de entrada y procesamiento

Consulta [inputBudgets.ts](../src/domain/input/inputBudgets.ts) antes de cambiar admisión, edición, recuperación o serialización. Se aplican juntos los límites individuales y los agregados; el texto cuenta unidades UTF-16 y 1 MiB = 1.048.576 bytes. Son límites de capacidad: el rendimiento se comprueba en el dispositivo.

| Entrada | Límite |
| --- | --- |
| Coordenadas / texto / texto total | 1.024 / 100.000 / 1.000.000 caracteres. |
| Colección / total / revisiones | 2.000 / 10.000 entradas; 100 revisiones. |
| Temporizadores | 10 para nuevas altas (`MAX_TIMER_COUNT`, `timerEngine.ts`); listas anteriores mayores se conservan. |
| JSON | 80 MiB, 50.000 objetos, 100.000 propiedades, profundidad 32. |
| Trazo / trazos agregados | 50.000 / 150.000 puntos. |
| Imagen | 50 MiB, 8.192 px por lado y 16.777.216 píxeles; se reduce a 4.096 px en el lado mayor. |
| GPX | 10 MiB por archivo; 20 archivos y 50 MiB por sesión (`gpxResources.ts`); 150.000 puntos (`gpxParser.ts`); geometría estimada 64 MiB (`gpxBudget.ts`); nombres de 200 caracteres. |

`validateDocument.ts` limita los diagnósticos a 20 incidencias (rutas de 160 y mensajes de 180 caracteres). Un rechazo conserva el contenido anterior.

### Fases GPX

| Fase | Propietario |
| --- | --- |
| Análisis | `gpxWorkerClient.ts` crea un worker por análisis; `gpx.worker.ts` comprueba, calcula huella y devuelve buffers reutilizables por huella. |
| Desempaquetado | `gpxTransfer.ts` cede el hilo principal cada 512 unidades. |
| Selección | `gpxSelectionClient.ts` envía tandas de hasta 1.024 puntos conservando la continuidad por segmento. |
| Dibujo | `gpxLayers.ts` pinta tramos de hasta 256 vértices; `gpxMetrics.ts` cede cada 256 unidades en el barrido PK. |

Cancelar termina el worker y aborta el desempaquetado. Los segmentos conservan su continuidad interior, su separación y la geometría corta en el antimeridiano.

## Overrides temporales de herramientas

[package.json](../package.json) los configura y el lock los resuelve:

| Selector | Versión | Motivo |
| --- | --- | --- |
| `minimatch@10 \|\| 11` | `11.0.4` | Unifica las ramas 10/11 que piden las herramientas. |
| `workbox-build → glob` | `14.0.3` | Coordina Glob con minimatch 11 fuera del rango original de Workbox. |

Revísalos juntos al actualizar ESLint, Workbox o la PWA, o cuando sus consumidores publiquen versiones compatibles. Al retirarlos, comprueba `npm ci` limpio, `npm run check`, `npm audit` (completo y `--omit=dev`), el precaché y la PWA. La política de dependencias está en [SECURITY.md](../SECURITY.md).
