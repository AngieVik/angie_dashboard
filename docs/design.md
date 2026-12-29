# Diseño

Guía común para que toda la interfaz sea homogénea. Recoge medidas, colores y el diseño general de los elementos; los detalles de cada módulo están en su código y en [Arquitectura](architecture.md).

- Las medidas son píxeles lógicos antes del zoom del módulo.
- Se nombra siempre el token (`src/styles/tokens.css`), nunca el valor de color.
- Un cambio de estilo transversal se aplica a toda la app.
- Nada debe mover la interfaz: campos, sliders y botones a tamaño fijo y siempre visibles, sin saltos de layout.

## Medidas comunes

| Elemento                                              | Medida                                                                                                                                         |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Control (campo, botón de texto, select)               | 25 px de alto, borde 1 px, padding `0 2px`                                                                                                     |
| Botón de solo icono                                   | 25 × 25 px, padding 0                                                                                                                          |
| Icono                                                 | 15 × 15 px                                                                                                                                     |
| Checkbox y radio                                      | 15 × 15 px                                                                                                                                     |
| Slider                                                | alto de control; pista 4 px; tirador 15 × 15 px                                                                                                |
| Panel de slider (popover)                             | 25 px de alto, sin texto encima; el valor se muestra junto al puntero                                                                          |
| Radio de esquinas                                     | 1 px en todo (`--radius-1`); salvo marcas y círculos del mapa                                                                                  |
| Barra de título                                       | 25 px, sin padding lateral, texto con margen `0 2px`                                                                                           |
| Barra de herramientas                                 | 27 px: padding 1 px, 1 px entre botones; entre grupos 1 px + línea 1 px + 1 px                                                                 |
| Barra inferior (solo Mapa y Plano)                    | `--attribution-bar-height`, contenido a `--attribution-bar-opacity`                                                                            |
| Fila de información                                   | flexible, mínimo 20 px; texto de una línea con alto de línea de 15 px y «…» si no cabe                                                         |
| Texto de una línea / dato técnico                     | contenedor de 17 px                                                                                                                            |
| Tarjeta de lista (Elementos, Dotaciones, Información) | `--pin-card-width` × `--pin-card-height` (226 × 40), borde incluido                                                                            |
| Lista de tarjetas                                     | padding y separación `--card-list-gap`                                                                                                         |
| Panel de iconos (crear elemento o dotación)           | celda 32 × 32 px, dibujo 28 × 28 px, separación 1 px; sin nombre (va en el tooltip)                                                            |
| Miniatura de pin                                      | 80 × 40 px                                                                                                                                     |
| Tirador de ventana                                    | icono 10 × 10 px a 1 px de la esquina, 50 % de opacidad; zona de agarre 4 px; táctil, 20 px                                                    |
| Barra de desplazamiento (única en la app)             | agarre `--scrollbar-size`; trazo 4 px que pasa a 6 px al pasar o arrastrar; pista transparente; extremos libres `--scrollbar-handle-clearance` |
| Separación entre controles / grupos                   | `--control-gap` / `--section-gap`                                                                                                              |
| Padding                                               | 1 px filas, campos y avisos del mapa; 2 px contenedores (popover, desplegables, diálogos, hojas, avisos, grupos con borde, editores, paneles); 0 px Registro, Operativo y barras de título. Fuera: Nota rápida, Informes impresos, marcas del mapa |
| Desplegable (select)                                  | sin borde ni en el botón ni en la lista (`--color-input-border`; visible en alto contraste); lista sobre `--surface-toolbar`; flecha lucide `chevron-down`; en la lista, la opción elegida lleva `chevron-right` a la izquierda (las demás reservan su hueco) |

## Colores

Regla: **nada de rojo ni de colores llamativos en la interfaz**. Solo negro y gris: `--palette-gray-04`, `-08`, `-12`, `-16`, `-20`, `-55`, `-60`, `-84` y `-96`, superficies lisas, sin degradados. Las alarmas, errores, notificaciones y localizar se distinguen con `--color-warning` (blanco), `--font-weight-warning` y su icono, sin color. «Hoy» del Calendario se marca solo con un subrayado blanco bajo el número. Excepción de interfaz: la luz azul de la sirena del centro de notificaciones. Quedan fuera porque son datos, no interfaz: estados operativos, rutas GPX, banderas, leyenda del mapa, Nota rápida, Informes y colores de dibujo.

Alarma de temporizador: cifra en `--color-warning` y peso de aviso, campana junto al nombre, y sobre el Reloj la misma capa y brillo del destacado (`--color-highlight-layer`, `--shadow-highlight-inner`, `--shadow-highlight-outer`) parpadeando hasta que se pulsa en cualquier punto del Reloj.

- Foco, selección, ventana activa y checkbox: gris claro; el hover de filas no lleva borde (`--color-accent`, `--color-selection-border`, `--color-active-border`).
- Texto `--color-text`; texto activo o seleccionado `--color-text-active`.

| Uso                                | Token                                                     |
| ---------------------------------- | --------------------------------------------------------- |
| Escritorio / ventana / campo       | `--color-background` / `--color-module` / `--color-field` |
| Barra de título / herramientas     | `--surface-header` / `--surface-toolbar`                  |
| Barra inferior y franja de datos encima de ella (Mapa y Plano), panel Perfil GPX, fondo del Calendario, filas de Coordenadas y Registro, fondo tras las tarjetas de Elementos, Dotaciones, Información y Operativo, y columna de campos de Informes | `--surface-toolbar`, el mismo de la barra de herramientas |
| Tarjetas de Elementos, Dotaciones, Información y Operativo, grupos de Informes y separación entre las hojas de la vista previa | `--color-field`, el mismo de los campos y el Reloj |
| Botón / botón al pasar             | `--surface-button` / `--surface-button-hover`             |
| Borde de listas y casillas / separadores | `--color-field-border` / `--color-border`           |
| Borde de campo de texto, de los grupos y la columna de Informes, del estado en Información y de las tarjetas de Operativo | `--color-input-border` (transparente; visible en alto contraste) |
| Borde de ventana                   | `--color-frame-border`                                    |
| Texto / secundario                 | `--color-text` / `--color-text-secondary`                 |
| Título de ventana / ventana activa | `--color-module-title` / `--color-text`                   |
| Créditos y licencias               | `--color-credit`                                          |
| Acento                             | `--color-accent`                                          |
| Seleccionado                       | `--color-selected`, `--color-selected-text`, `--color-selected-border`, `--font-weight-selected` |
| Hover de filas y opciones          | `--color-row-hover`, `--color-row-hover-text`, `--color-row-hover-border`, `--font-weight-row-hover` |
| Borde del icono activo o al pasar  | `--color-icon-state-border` (transparente; visible en alto contraste) |
| Foco, hover de botones con texto, objeto seleccionado en lienzo o mapa | `--color-selection-border`, `--color-hover-border` |
| Colores iniciales de los selectores | `--color-default-*`; paleta de rutas y marcadores `--color-gpx-1…5` (el código los lee con `tokenColor()`) |
| Estados operativos                 | `--color-status-*`                                        |

## Tipografía

- Una sola fuente: `--font-interface` (Roboto Condensed).
- Texto general `--font-size-body`; títulos `--font-size-title`; datos `--font-size-technical`; créditos `--font-size-credit` en cursiva.
- Cifras que cambian (relojes, temporizadores): peso 600 y cifras de ancho igual.
- Frases en minúscula inicial (sentence case); los acrónimos conservan mayúsculas.

## Estados

Una regla para todos los controles:

- **Botón de solo icono** (29-12): sin borde ni fondo en ningún estado; lo distingue el color del icono: apagado `--color-text-secondary`, al pasar `--color-text`, activo `--color-text-active`. En alto contraste, el activo y el del puntero llevan borde (`--color-icon-state-border`). Conservan su fondo los botones que flotan sobre el mapa (+ y −). Las teclas de la Calculadora van en negro (`--color-field`), con negro entre ellas, sin borde y cuadradas en el tamaño mínimo; el teclado y la pantalla llevan alrededor 6 px (`--space-2`) de `--surface-toolbar`; al pasar y al pulsar se aclaran. En los paneles para elegir un dibujo (iconos de elemento, dotación y waypoint), el elegido lleva el estilo de seleccionado, porque la imagen no cambia de color.
- **Pasar el ratón por un botón con texto**: `--surface-button-hover`, borde `--color-hover-border`.
- **Pasar el ratón por una fila o tarjeta**: tokens `--color-row-hover*`. En las tarjetas negras, los estados de Operativo, los valores de Coordenadas y los días del Calendario el fondo no cambia y solo se resalta la letra.
- **Menús y desplegables** (menús de la cabecera, contextuales, exportar y `Select`, 29-12): solo se resalta la letra, sin fondo ni recuadro en las filas: señalada `--color-row-hover-text` y `--font-weight-row-hover`; elegida `--color-selected-text` y `--font-weight-selected`, con su chevron. En alto contraste, la señalada lleva borde; con teclado, el contorno del foco.
- **Seleccionado** (filas, tarjetas, opciones fuera de los desplegables, botones con texto activos y día del Calendario): un único estilo, tokens `--color-selected*`: fondo, color y peso, sin borde (`--color-selected-border` es transparente; visible en alto contraste).
- **Foco**: contorno gris claro (`--focus-color`) y brillo `--shadow-field-focus`. En los campos de texto, sin marco: el fondo se aclara (`--field-focus-fill`); en alto contraste, el contorno.
- **Marcado** (checkbox, radio): brillo del foco, con la marca en `--color-check-mark`.
- **Mantener pulsado** un botón: `--color-pressed`.
- Sin brillo interior de 1 px arriba en ningún elemento.

## Diseño general de los elementos

**Ventana**

- Marco con borde 1 px, radio 1 px y padding 0.
- Arriba la barra de título; debajo, si la hay, la barra de herramientas; luego el contenido.
- Sin barra inferior, salvo Mapa y Plano.
- Dos tiradores: abajo a la izquierda y abajo a la derecha. Los diálogos solo tienen el derecho.

**Cuadros de diálogo (17-12)**

- Todos como ventana: barra de título con icono y X; se mueven y se redimensionan con el tirador derecho.
- Botones abajo a la derecha, 1 px entre ellos, ancho mínimo `--dialog-button-width`: la acción primero y Cancelar al final. Nunca «Sí/No».
- Advertencia: icono de alerta en la barra y verbo en `--color-warning` con peso 600; el foco empieza en Cancelar.
- Se abren ajustados a su contenido; si la lista llega después de abrir, se ajustan otra vez (`fitKey`).
- Listas dentro de un cuadro (Abrir UIBoard, vista previa de Limpieza): filas de 20 px con líneas de 15 px; lo que no cabe se corta con «…» y se ve entero en el tooltip.
- Textos en el catálogo `DIALOGOS` de `notificaciones.ts`.

**Menús de la cabecera**

- Archivo, Módulos, Vista y Limpieza: sin fondo ni halo; al pasar y al estar abiertos solo cambia la letra.
- Contenedores sin aspecto de botón: icono en caja de 25×25 y texto en caja de 25 px de alto, 1 px entre ellos y entre filas, 2 px de margen interior del menú. Sin «…» en los nombres.
- Módulos: icono atenuado si el módulo está cerrado y activo si está abierto.
- Iconos de módulos abiertos en la cabecera: 1 clic trae al frente y pliega/despliega; 2 clics destacan 4 s (capa blanca al 30 % parpadeando y brillo, `--color-highlight-layer`, `--shadow-highlight-inner`, `--shadow-highlight-outer`); 3 clics lo recogen en barra arriba a la izquierda, encima de otros si no hay hueco.

**Barra de herramientas**

- Primero las acciones del módulo; los botones de paneles o columnas van al final, a la derecha.
- Columnas laterales (Mapa, Plano, Pizarra): cada grupo lleva una X a la derecha de su título, del alto del título. En Plano, la X del final de la barra cierra la columna entera.
- Los campos que vivan en la barra tienen ancho fijo.

**Listas**

- Tarjetas de tamaño fijo, alineadas arriba, sin separadores, con 2 px (`--card-list-gap`) entre ellas y hasta el borde. En una ventana más estrecha encogen con ella y el nombre se corta con «…». En Elementos, Dotaciones, Información e Informes, la barra de desplazamiento solo ocupa sitio cuando hace falta.
- Las filas de Registro y Coordenadas llevan línea debajo de cada una y otra encima de la primera.
- Coordenadas se abre a 650 px, con dos columnas: formatos y enlaces a la izquierda, datos del lugar a la derecha. Más estrecha pasa a una. Recogida en barra mide 400 px.
- Semana del Calendario: una fila por día con inicial (LMXJVSD), número, hasta 3 puntos de evento en hueco fijo y los eventos en una línea con «…»; pulsando ahí se escribe uno nuevo.
- El seleccionado usa el estilo único de seleccionado, sin franja lateral.
- Selección múltiple: mantener pulsada una fila saca las casillas a la DERECHA de cada fila (Elementos, Dotaciones, Registro, Pines, Marcadores; en temas a la izquierda de Leyenda). Pulsar fuera del módulo anula la selección múltiple.
- El nombre va en una línea, de hasta 20 caracteres (los pines TXT de UIBoards antiguos, 10).

**Filas de información**

- Nombre a la izquierda y valor a la derecha.
- Una sola línea, con «…» si no cabe.
- La ayuda va en el nombre y no en el valor.

**Créditos**

- Solo el texto que pide cada licencia, sin «©».
- Cursiva, enlaces en pestaña nueva.

**Paneles flotantes**

- Popovers compactos, sin texto superfluo.
- Las notificaciones emergentes (Sonner) aparecen abajo a la derecha: superficie lisa sin borde de color, icono y X sin caja (25 px de zona, icono de 15 px); texto en peso normal, y en Error y Advertencia `--color-warning` con `--font-weight-warning`.
- Centro de notificaciones: sirena (`Siren`) en la cabecera (siempre o solo con avisos, según Configuración), más clara con notificaciones sin leer y sin número. Con incidencias activas se enciende con luz azul (`--color-siren-light`, `--color-siren-glow`), que puede salir del icono de 15 px sin pasar del botón de 25 px; con movimiento reducido, sin parpadeo. Es la única excepción a la paleta gris (Angie, 17-12).

## Accesibilidad

- `--accessibility-text-scale` agranda texto y controles; las barras de título no cambian.
- En alto contraste: superficies planas, bordes reforzados y foco gris claro (`--color-selection-border`).
- Con movimiento reducido no hay animaciones; el destacado y la alarma se ven fijos, sin parpadeo.
- Todo icono sin texto lleva tooltip con su función y nada más (sin consejos ni atajos ni nombre del módulo). `Button` lo pone solo a partir de `aria-label`. Botones de la barra de título: «Recoger»/«Restaurar», «Plegar»/«Desplegar», «Cerrar».
- PC y tablet son la misma interfaz: mismos tamaños y mismas zonas de toque y de agarre con ratón, dedo o lápiz. Sin reglas `pointer: coarse` / `any-pointer: coarse` ni radios distintos para táctil. Única excepción: el agarre para redimensionar ventanas, más ancho en táctil (20 px).
- Entradas comunes: clic derecho = pulsación larga de 0,9 s sin mover el dedo (`platform/longPress.ts`; en Pizarra, Plano y Mapa sustituye a la del navegador, y con una figura a medio dibujar no hace nada) (menú contextual común `components/ui/context-menu`; en las listas, «Seleccionar varias»); Mayús/Ctrl+clic suma o quita en listas; Supr = el botón de borrar de esa lista (con su aviso, si lo tiene; nunca dentro de un campo de texto); Intro = confirmar o iniciar; Esc retrocede un paso: cancela lo que está en marcha, luego cierra, luego deselecciona (`hooks/listKeys.ts`); doble clic en la barra de título = Ajustar al contenido.
- Menú contextual: solo atajos a acciones que ya existen; muestra solo las opciones que se pueden usar en ese momento (las demás no salen, no van en gris); en campos de texto queda el menú del navegador (salvo la duración de los temporizadores, que abre el de su fila); donde no hay acciones útiles no hay menú. Barra de título: Plegar/Desplegar, Recoger/Restaurar, Ajustar al contenido, Cerrar. Escritorio vacío: Ordenar módulos, Recoger todos en barras. Mapa y Plano en vacío: Copiar coordenadas (formato del buscador), Agregar marcador; sobre un marcador: Quitar marcador. Pizarra y Plano: el menú de vacío (Pegar aquí, Desbloquear todo) sale con cualquier herramienta y se cierra con un clic fuera; la barra de herramientas no tiene menú. En las listas, el menú actúa sobre la fila pulsada o, si está marcada en la selección múltiple, sobre todas las marcadas (Elementos y Dotaciones: Duplicar, Borrar, Seleccionar varias). Coordenadas: Abrir enlace (Plus Code, Maps, OsmAnd), Seleccionar todo y Copiar (si hay texto elegido); el clic en un valor ya lo copia. Doble clic en el lienzo no abre Edición (Editar está en el menú).
- Un dedo sobre Pizarra o Plano: con el Selector selecciona (la vista no se mueve) y con la mano mueve la vista; en el Mapa, mueve.
- Dos dedos sobre Pizarra, Plano o Mapa: mueven y amplían ese lienzo con cualquier herramienta, sin perder lo que se está dibujando; lo que hay entre los dedos se queda entre ellos.

## CSS

- Capas: `reset, vendor, base, components, overrides, utilities` (`layers.css`).
- Componentes base en `src/components/ui/`; cada módulo especializa con su CSS Module.
- Inline solo para posiciones, tamaños, colores elegidos por el usuario y zoom.
