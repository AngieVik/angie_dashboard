# Checklist de prueba: 10 herramientas de dibujo (08-12)

Prueba en local (`npm run dev`). Si no se dice otra cosa, cada punto vale para la Pizarra y para el Plano. Marca cada casilla al probarla y apunta lo que falle.

Ya comprobado por mí: `tsc`, `eslint`, `build` y `npm run test:geometry` (79 pruebas OK en tu equipo). Las copias previas están en `docs/.temp/copia_*`.

## 1. Relleno

- [x] Selecciona un polígono, un rectángulo o una circunferencia y abre Edición: el color de relleno se aplica.
- [x] El slider de opacidad del relleno muestra el cambio en vivo mientras lo mueves.
- [x] Al hacer clic dentro del relleno NO se selecciona la figura: solo se selecciona por el contorno.
- [x] Con varias figuras seleccionadas, el relleno se aplica a todas.
- [x] Plano: el relleno se ve en el mapa.

## 2. Discontinua y flechas

- [x] En Edición, el trazo puede ser continuo, discontinuo o de puntos, y el patrón crece con el grosor.
- [x] Las flechas (ninguna, inicio, fin o ambas) salen solo en líneas abiertas y curvas abiertas, no en figuras cerradas.
- [x] Plano: la línea discontinua y las flechas se ven bien al hacer zoom.

## 3. Área y perímetro

- [x] Con una figura cerrada, Edición muestra Perímetro y Área en la unidad de la Pizarra (respeta Escala 1:N).
- [x] Plano: el área sale en m², ha o km² según el tamaño.
- [x] El botón «Etiqueta con la medida» deja una etiqueta fija unida a la figura.

## 4. Distancia por tramo y total

- [x] Con una línea, Edición muestra los Tramos y el Total.
- [x] El botón de etiqueta funciona igual que en el punto 3.
- [x] Una curva Bézier abierta muestra solo el Total.

## 5. Copiar, pegar, duplicar y mover con flechas

- [x] Ctrl+C y Ctrl+V pega la copia desplazada +10 px.
- [x] Ctrl+D duplica la selección.
- [x] Las figuras unidas entre sí siguen unidas en la copia, pero no a las originales.
- [x] Copiar en la Pizarra y pegar en el Plano (y al revés) la pega en el centro de la vista.
- [x] Las flechas del teclado mueven la selección 1 px, y con Mayús 10 px.
- [x] Los pines no se copian.

## 6. Orden y bloqueo

- [x] El clic derecho en una figura, un trazo, una etiqueta, un pin o una nota ofrece Traer al frente, Subir uno, Bajar uno y Enviar atrás.
- [x] Bloquear deja el objeto sin selección, sin arrastre y sin goma. El clic derecho sobre él ofrece Desbloquear.
- [x] Edición tiene la fila «Orden y bloqueo». Un objeto bloqueado solo muestra Desbloquear.
- [x] En Grupos funcionan el candado del grupo y el de cada miembro.
- [x] Ctrl+Z funciona justo después de usar el menú.

## 7. Imán a la malla (solo Pizarra)

- [x] El botón de la cuadrícula (tras «Conectar puntos») se activa y se desactiva.
- [x] Con el imán activo, los puntos nuevos de Polilínea y Circunferencia se ajustan a las líneas de la malla a 8 px o menos.
- [x] Al dibujar un rectángulo o un círculo arrastrando, también se ajustan su inicio y su fin.
- [x] Al arrastrar un vértice se ajusta a la malla.
- [x] Mover una figura entera NO se ajusta a la malla.

## 8. Circunferencias conectables

- [x] Con el conector (Alt o Cable), centro con centro: los dos centros quedan unidos.
- [x] Centro con borde y borde con centro funcionan en los dos sentidos.
- [x] Borde con borde: arrastra el centro de una circunferencia con el conector cerca de tocar a otra, por fuera o por dentro. Quedan tangentes y, si mueves una, la otra la sigue.
- [x] Desconectar en el punto de contacto las separa.
- [x] Borde con borde no funciona con elipses: solo con círculos.

## 9. Curva Bézier

- [x] Herramienta «Curva Bézier» (tras Circunferencia): el clic pone un punto y arrastrar saca tiradores simétricos.
- [x] Alt al arrastrar rompe la simetría de los tiradores.
- [x] La curva termina como la Polilínea: clic en el último punto o Enter. Se cierra en el primer punto con el conector.
- [x] Con Polilínea se mueven puntos y tiradores. Mayús sobre un punto saca sus tiradores.
- [x] Doble clic sobre la curva añade un punto.
- [x] Relleno (si está cerrada), discontinua, flechas (si está abierta), medidas y uniones con el conector funcionan.
- [x] Plano: se dibuja y se edita igual.

## 10. Exportar SVG/PNG (solo Pizarra)

- [ ] En Edición, el botón «Exportar» (icono de descarga) abre un menú con «Incluir malla», SVG · todo, SVG · selección, PNG · todo y PNG · selección.
- [ ] La opción «selección» está desactivada si no hay nada elegido.
- [ ] El archivo se llama `título_AAAA-MM-DD_HHMM.svg/png`.
- [ ] El archivo incluye figuras, trazos, etiquetas, pines (con nombre) y notas rápidas, sobre el color de fondo de la Pizarra.
- [ ] «Incluir malla» añade la malla y los ejes.
- [ ] El PNG sale al doble de tamaño.
- [ ] El SVG se abre bien en el navegador o en Inkscape.

## Supuestos míos (dime si alguno no te vale)

- Plano: el doble clic en una figura no abre Edición (en los pines sí).
- El orden de frente y atrás funciona dentro de cada tipo (figuras, trazos y etiquetas). Pines y notas no tienen orden.
- El imán a la malla no tiene tecla.
- Borde con borde solo funciona con círculos, arrastrando el centro con el conector.
- Curva: Mayús sobre un punto saca sus tiradores.
- Exportar: el archivo lleva el fondo de la Pizarra. No incluye las imágenes insertadas ni las coordenadas de esquina de la malla.

- Grid solo debe funcionar sobre la malla, todo lo demas funcionar igual (incluidos los hover)
Debe de funcionar totalmente sobre la malla, y cuando se pulsa algun boton /tecla para otro anclaje diferente se desactiva en ese momento. ejemplo al pulsar shift para un angulo mientras pulsas shift no hace iman a malla.
mover una figura si debe de ajustarse a la malla (si no hay otro ajuste, shift desactiva la malla para ajuste fino)

Configuración:
1mm x 1mm no se visualiza con el zoom al 100%, hay un punto que se "respawnea" la malla a menos de 1mm, en lugar de ese comportamiento, si no podemos arreglarlo, podemos hacer que se dejen de ver algunas lineas, (calculado y uniforme, no aleatorio)
El desplegable de unidad se ve cortado (prefiero tres radio buttons)
Los sliders de opacidad ralentizan

-Circunferencia:
al pasar el puntero por encima, activa el hoover (sin nada que señalar)

-Goma:
Si con la goma tocas un punto individual, debe borrar ese punto
En una linea (dos puntos, curva o recta) arrastrar un punto sobre el otro, borra la linea y los dos puntos

-Grosor:
Ampliar el grosor y añadir a edición

-Polilinea:
Al hacer hover sobre un punto con flecha debe de arrastrarlo

- Area y perimetro
En tiempo real, para calcurar areas

- Distancia por tramo y total
En tiempo real, desde el primer punto

- Ruleta de ratón
Para mover lienzo/mapa siempre mueve la pantalla/lienzo (aunque tenga una herramienta)

- Etiqueta:
El puntero debe de hacer hover al pasar sobre figuras o elementos a los que se pueda pegar

- Herramienta polilinea:
Vamos a cambiarle el nombre por "Plumín" y colocarle el icono "slice", con esta herramienta podremos seleccionar puntos individuales, clicando en una linea; la figura, forma o trazado ademas sumar o restar a la selección con ctrl+click (puntos, figuras, formas y trazados)
click/tap; crea punto
click/tap crea punto + click/tap arrastre; crea punto con tiradores (agregando un tirador al primer punto).
continua linea desde cualquier punto + click/tap arrastre; crea punto con tiradores.
Si unes una linea curva a otra linea curva con un solo tirador(la primera); Se unen y agrega otro tirador a este para completar la curva (a su figura como a otras).
Si unes una linea curva a otra linea curva con dos tiradores; Se unen y sigue con dos tiradores.

- Crea herramienta cuadro "vector-square"
click/tap + arrastre crea el cuadrado de la misma manera a la actual
click/tap crea un punto; click/tap creas otro punto y creas la linea; sigues creando lineas con la misma longitud.

- Crea la herramienta "Moldeador"
Con un punto seleccionado, esta herramienta modifica la naturaleza del punto
icono "rotate-3d" Punto normal
icono "git-branch" Un tirador a un lado
icono "git-merge" Un tirador al otro lado
icono "tangent" Dos tiradores simetricos
icono "git-pull-request" Dos tiradores asimetricos

- Crear herramienta tijera (corta cualquier trazo, figura o forma creando dos puntos en el punto de corte, icono "scissors-line-dashed"

- Agregar la union de las elipses, con formas, figuras, trazos, centros. como la circunferencia.
