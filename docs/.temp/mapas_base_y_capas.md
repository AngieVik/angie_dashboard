| Los que tenemos |
| --------------- |
| OpenStreetMap   |
| Foto aérea PNOA |
| Topográfico IGN |


| Mapa para el selector     | Cobertura                  | Qué aporta a la app                                                                                                                                                                                                                                                                                                     |
| ------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Híbrido IGN**           | España                     | Reutilizas la foto PNOA que ya tienes y le superpones **IGNBaseOrto**. Ves el cruce o el edificio en la foto y, encima, los nombres de calles, carreteras y poblaciones. Se puede presentar como un único botón. ([api-maps.idee.es][1])                                                                                |
| **Callejero gris IGN**    | España                     | Fondo en escala de grises con calles y poblaciones. Es el que elegiría para la **pizarra operativa**: una ruta roja, un perímetro amarillo y los iconos de dotaciones se distinguen de un vistazo. Servicio **IGNBaseGris**. ([api-maps.idee.es][2])                                                                    |
| **Relieve sombreado IGN** | España                     | Muestra la forma del terreno a partir de un modelo con malla de 25 m. Con un GPX encima se aprecia dónde la ruta sigue un valle, cruza una ladera o alcanza una divisoria. Disponible como teselas de imagen. ([Instituto Geográfico Nacional][3])                                                                      |
| **Mapa LiDAR de España**  | España                     | Combina relieve sombreado, vegetación, edificaciones e hidrografía. El color distingue la altura del arbolado y de los edificios. Aporta una vista distinta tanto en monte como en zonas urbanizadas. Disponible por **WMTS**. ([Plan Nacional de Ortofotografía Aérea][4])                                             |
| **OpenFreeMap Dark**      | Mundial                    | Un **mapa nocturno** de verdad, con calles y rótulos diseñados para fondo oscuro. Usa datos de OSM. Su servicio público es gratuito, sin registro ni clave API. Al ser vectorial, en Leaflet se integra mediante **MapLibre GL Leaflet**. ([openfreemap.org][5])                                                        |
| **OpenTopoMap**           | Mundial                    | Topográfico de alto contraste. Su mayor ventaja para vosotros es **poder seguir un track al cruzar la frontera**, por ejemplo en Pirineos. Ofrece teselas ráster y permite integrarlas con atribución. El servidor comunitario pide evitar descargas masivas y no garantiza disponibilidad. ([wiki.opentopomap.org][6]) |
| **Ortofotos históricas**  | España, según zona y vuelo | Permiten comparar el PNOA actual con imágenes de otros años para ver cómo ha cambiado un camino, una urbanización o un cauce. Aquí pondría **un selector de año o vuelo** dentro de «Foto histórica». Disponible por **WMS**. ([Plan Nacional de Ortofotografía Aérea][7])                                              |

| Opción                             | Qué verías                                                                                                              | Cómo llevarlo a la app                                                                                                                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **OpenFreeMap Dark personalizado** | Puedes dejar solo costas, ríos y vías principales, quitar todos los rótulos y elegir el color de cada línea.            | El servicio público es gratuito, admite uso comercial y funciona sin clave. En Leaflet se integra con MapLibre GL Leaflet y se mantiene la atribución.                                    |
| **Negro con retícula**             | Pantalla negra, líneas finas y coordenadas en los bordes. Encima aparecen únicamente las capas y elementos que actives. | Lo haría dentro de la app, sin pedir teselas para el fondo. La retícula iría **anclada a coordenadas reales**: al mover el mapa, la misma intersección seguiría señalando el mismo lugar. |



| Capa                                   | Qué puedes encender sobre el mapa                                                                                                                                                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Carreteras y ferrocarril**           | La red de transporte sobre el fondo negro o sobre PNOA. Útil para seguir un trazado entre poblaciones.                                                                                                                                        |
| **Callejero y referencias sobre foto** | Calles, carreteras, topónimos y, al acercarte, portales y puntos kilométricos. Es la capa más práctica si estás mirando una ortofoto y necesitas decir **en qué calle o en qué kilómetro** está un punto.                                     |
| **Curvas de nivel**                    | Solo las líneas de altitud. Sobre negro dan justo ese aspecto de pantalla técnica y, con un GPX encima, permiten leer las laderas que atraviesa.                                                                                              |
| **Hidrografía**                        | Cauces y masas de agua. Puedes resaltar la red fluvial aunque el mapa base apenas la muestre.                                                                                                                                                 |
| **Límites administrativos**            | Términos municipales, provincias y comunidades autónomas. Sirve para situar a qué municipio pertenece una zona o dónde cruza una ruta al siguiente.                                                                                           |
| **Parcelas catastrales**               | Los contornos de las parcelas urbanas y rústicas sobre la ortofoto. El servicio estatal es gratuito y cubre España salvo **Navarra y País Vasco**, que tienen servicios propios. Catastro recomienda pedir una imagen por vista.              |
| **Recintos agrícolas**                 | Las divisiones de uso **dentro** de una parcela. Por eso tiene sentido ofrecer SIGPAC y Catastro como dos interruptores distintos.                                                                                                            |
| **Zonas inundables**                   | La extensión modelizada de una inundación en los tramos estudiados. La capa enlazada corresponde al escenario de **100 años de periodo de retorno**. En el selector la llamaría **«Inundabilidad T100»** para que se entienda qué representa. |
| **Profundidad marina**                 | **Isóbatas**: líneas que unen puntos del fondo marino a igual profundidad. Si quieres ese aspecto de submarino con **datos reales**, esta es la capa.                                                                                         |

### Temas (transparentes)

- Carreteras y ferrocarril
- Caminos y pistas
- Ríos y embalses
- Curvas de nivel
- Límites administrativos ya está
- Cuadrícula UTM
- Catastro (parcelas)
- Espacios naturales protegidos
- Montes públicos
- Nombres geográficos


**Ortofotos históricas** borrar
**OpenFreeMap Dark** en la app se llama Noche IGN
**Híbrido IGN** es el topografico¿
