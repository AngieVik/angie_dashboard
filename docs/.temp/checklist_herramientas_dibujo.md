# Checklist de prueba: herramientas de dibujo (actualizada 09-12)

Prueba en local (`npm run dev`). Si no se dice otra cosa, cada punto vale para la Pizarra y para el Plano. Marca cada casilla al probarla y apunta lo que falle.

Ya comprobado por mí en tu equipo: `tsc`, `eslint`, `build` y `npm run test:geometry` (105 pruebas OK). Las copias previas están en `docs/.temp/copia_*`. La lista anterior (pasos 1-9, ya probados por ti) está en `copias/checklist_herramientas_dibujo_0812.md`.

Ya aprobado por ti: pasos 1-9 del plan, la cadencia de la malla y la Goma seleccionable.

## A. Exportar SVG/PNG (paso 10, solo Pizarra)
- [ ] En Edición, el botón «Exportar» (icono de descarga) abre un menú con «Incluir malla», SVG · todo, SVG · selección, PNG · todo y PNG · selección.
- [ ] La opción «selección» está desactivada si no hay nada elegido.
- [ ] El archivo se llama `título_AAAA-MM-DD_HHMM.svg/png`.
- [ ] El archivo incluye figuras, trazos, etiquetas, pines (con nombre) y notas rápidas, sobre el color de fondo de la Pizarra.
- [ ] «Incluir malla» añade la malla, los ejes y la cadencia remarcada.
- [ ] El PNG sale al doble de tamaño.
- [ ] El SVG se abre bien en el navegador o en Inkscape.

## B. Retoques F1: imán, Configuración y cursores
- [ ] Imán a la malla: solo ajusta a la malla; los imanes de puntos ganan cuando están cerca.
- [ ] Con Mayús pulsada, el imán a la malla deja de actuar mientras la mantienes.
- [ ] Mover una figura o un grupo ajusta a la malla el vértice o centro más cercano a donde la agarraste.
- [ ] Configuración > Pizarra: la malla se ve hasta 2 px de separación. La fila «Cadencia» (1/2, 1/5, 1/10, 1/50, 1/100) y «Ocultar» / «Remarcar [color][opacidad]» funcionan.
- [ ] La unidad se elige con 3 botones de radio (mm, cm, m).
- [ ] Los sliders de opacidad de Configuración van suaves, sin tirones.
- [ ] Grosor de línea de 1 a 50 px, también en Edición (fila «Línea»: color y slider de grosor, con una o varias figuras o trazos).
- [ ] La rueda pulsada mueve el lienzo o el mapa con cualquier herramienta (también Plumín y Circunferencia en el Plano).
- [ ] Circunferencia: no sale la mano sobre las líneas si no hay nada que hacer allí.
- [ ] Etiqueta: sale la mano solo sobre lo que se puede etiquetar (figura, pin, trazo).

## C. Retoques F2: goma, flechas y medidas en vivo
- [ ] La Goma borra el vértice que toca (no la figura entera). Una línea que se queda con 1 punto desaparece.
- [ ] Goma en un rectángulo lo pasa a polígono; en el centro de una circunferencia la borra; en una curva quita el punto con sus tiradores.
- [ ] Arrastrar un extremo de una línea de 2 puntos sobre el otro extremo borra la línea.
- [ ] Con Plumín, un extremo con cabeza de flecha se coge pulsando en cualquier parte de la flecha.
- [ ] Edición muestra las medidas en tiempo real mientras dibujas o reformas una figura.

## D. Plumín (antes Polilínea)
Seleccionar:
- [ ] Clic en un punto lo elige; clic en un segmento elige sus dos puntos. Clic en el relleno no elige la figura.
- [ ] Ctrl+clic suma o quita puntos y figuras.
- [ ] Arrastrar en vacío dibuja un rectángulo de selección que coge lo que toca, como el Selector.
- [ ] Ctrl+A elige todo. Supr borra los puntos elegidos.

Crear (con Alt o con el botón «Conectar puntos»):
- [ ] Alt+clic empieza una línea. Después, los clics no necesitan Alt: clic = punto normal, clic y arrastre = punto con tiradores (el punto anterior también recibe tirador).
- [ ] Termina con Enter o con clic en el último punto.
- [ ] Con Alt, clic en el primer punto cierra la figura; clic en un punto o segmento de otra figura la une y termina.
- [ ] Alt+clic en un extremo continúa esa línea; en un punto intermedio nace una línea nueva unida allí.
- [ ] Con el botón «Conectar puntos» activo (sin Alt): arrastrar en vacío selecciona y el clic empieza una línea.
- [ ] Al unir una curva que tenía 1 tirador, se completa con el segundo.
- [ ] Arrastrar un tirador encima de su punto lo elimina; si la curva se queda sin tiradores vuelve a ser línea o polígono.
- [ ] El doble clic ya no añade vértice en el Plumín (se hace con «Añadir vértice»).

Línea medida (solo con Alt, no con el botón):
- [ ] Alt+arrastre inicial dibuja la primera línea; las siguientes salen ya dibujadas con la misma longitud, un extremo en la anterior y el otro hacia el puntero.
- [ ] Mayús redondea la longitud (cada cm en las cortas, luego cada 10…).

## E. Moldeador (en Edición)
- [ ] Con puntos de una curva elegidos, la fila de 5 botones cambia el tipo: normal, tirador de un lado, tirador del otro lado, simétricos y asimétricos.
- [ ] El botón activo marca el tipo del punto elegido.

## F. Cuadro
- [ ] Arrastrar dibuja un rectángulo al momento, sin espera.
- [ ] Clic marca el centro y el lado sigue al puntero, como la circunferencia por radio.
- [ ] El clic siguiente crea otro cuadro (lo mismo en Circunferencia).

## G. Tijera
- [ ] El botón de Tijera (tras «Añadir vértice») corta líneas, polígonos, rectángulos, curvas y circunferencias en el punto del clic, creando dos puntos.
- [ ] La marca de corte solo sale donde se puede cortar.
- [ ] Una circunferencia cortada pasa a curva abierta.
- [ ] Tijera y Goma muestran todos los puntos del lienzo.

## H. Ajustes de herramientas
- [ ] Desconectar vuelve a funcionar. La Goma está en la barra y la Etiqueta en Edición, como antes.
- [ ] Dos extremos que coinciden sin estar unidos se ven como dos medios puntos separados.
- [ ] Pulsar otra vez Tijera, Añadir vértice, Desconectar, Regla, Goma, Circunferencia, Cuadro o Lápiz vuelve al último de Plumín o Seleccionar.

## I. Elipses conectables (F5)
- [ ] Con el conector, borde con borde funciona también con elipses, de forma aproximada, donde las colocas.
- [ ] Si mueves una elipse unida, la otra la sigue.

## J. Plano
- [ ] Repite en el Plano lo de D, E, F, G e I: en la nube no lo he podido probar con mapa.

## Supuestos míos (dime si alguno no te vale)
- Plano: el doble clic en una figura no abre Edición (en los pines sí).
- Orden de frente y atrás dentro de cada tipo; pines y notas sin orden. El imán a la malla no tiene tecla.
- Exportar: no incluye imágenes insertadas ni las coordenadas de esquina de la malla.
- Cuadro: el clic marca el centro y el lado se define con el puntero.
- Circunferencia y Cuadro: el clic siguiente crea otra figura sin deseleccionar antes.

## K. Pendientes resueltos (09-12)
- [ ] Plumín: Ctrl+clic sobre un trazo del Lápiz lo suma o lo quita de la selección.
- [ ] Plumín: con varios puntos elegidos, arrastrar uno mueve todos (con sus tiradores; las líneas unidas los siguen). Las flechas los mueven 1 px y con Mayús 10 px.
- [ ] Arrastrar con Alt el extremo de una línea sin tiradores sobre el extremo de una curva con un solo tirador: la línea pasa a curva con el tirador simétrico (y al revés).
- [ ] Tijera en una circunferencia con líneas unidas a su borde, puntos del borde o contacto borde con borde: la curva conserva esos puntos y lo unido la sigue. La otra circunferencia del contacto queda con un punto unido en su borde.
- [ ] La marca de la Tijera va fluida con muchas figuras.

## Pendiente
- Limpiar las carpetas `docs/.temp/copia_*` cuando lo hayas probado (con tu permiso).
