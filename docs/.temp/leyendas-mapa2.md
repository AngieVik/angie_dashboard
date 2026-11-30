# Leyendas de los mapas

Una leyenda por mapa. El desplegable de leyenda que hay junto a «Mapas» muestra la del mapa **Base** seleccionado.

- **En la app:** ya se muestra hoy.
- **Nueva:** propuesta escrita a mano; hoy la app pone «Sin leyenda en la app».
- **Exacta:** sale de la leyenda oficial.
- **Aproximada:** colores escritos a mano. Hay que compararlos con el mapa.

---

## OpenStreetMap

- **Estado:** en la app. Es una selección de la leyenda oficial de OSM Carto, así que es exacta.
- **Referencia:** https://wiki.openstreetmap.org/wiki/OpenStreetMap_Carto/Key

| Muestra                            | Significado            |
| ---------------------------------- | ---------------------- |
| Relleno rosa con borde rosa fuerte | Autopista              |
| Imagen oficial                     | Carreteras principales |
| Línea marrón discontinua           | Pista                  |
| Línea verde discontinua            | Camino ecuestre        |
| Línea azul discontinua             | Vía ciclista           |
| Línea salmón discontinua           | Camino peatonal        |
| Línea gris con trazos blancos      | Ferrocarril            |
| Banda morada translúcida           | Límite administrativo  |
| Relleno azul claro                 | Lago o embalse         |
| Imagen oficial                     | Agua intermitente      |
| Relleno verde                      | Bosque                 |
| Relleno verde claro                | Prado o hierba         |
| Relleno crema                      | Cultivos               |
| Relleno verde muy claro            | Parque                 |
| Relleno gris claro                 | Zona residencial       |
| Relleno rosado                     | Zona industrial        |
| Relleno marrón grisáceo            | Edificio               |
| Imagen oficial                     | Cumbre                 |

## Foto aérea PNOA

- **Estado:** en la app.
- **Referencia:** https://pnoa.ign.es/

Es una fotografía aérea, así que no lleva símbolos. Si está activo el tema «Callejero y referencias», la app muestra la leyenda oficial de IGN Base Orto.

## Topográfico IGN

- **Estado:** en la app. Cambia con el zoom porque el IGN sirve una serie distinta en cada escala.

| Zoom     | Serie                       | Leyenda                         |
| -------- | --------------------------- | ------------------------------- |
| Hasta 7  | Atlas Nacional 1:11.000.000 | Resumida                        |
| 8–9      | Mapa de España 1:3.000.000  | Resumida                        |
| 10       | Mapa de España 1:1.250.000  | Resumida                        |
| 11       | Mapa de España 1:500.000    | Resumida                        |
| 12–13    | Mapa Provincial 1:200.000   | Resumida                        |
| 14       | MTN50 1:50.000              | Detallada                       |
| 15–16    | MTN25 1:25.000              | Imagen oficial del IGN (exacta) |
| 17 o más | MTN alta resolución         | Detallada                       |

**Resumida** (muestras esquemáticas):

| Elemento                | Significado                                |
| ----------------------- | ------------------------------------------ |
| Relieve                 | Tintas de altitud y sombreado              |
| Poblaciones             | Nombres y signos de ciudades y localidades |
| Vías principales        | Autopistas y autovías                      |
| Carreteras              | Red de carreteras                          |
| Ferrocarriles           | Red ferroviaria                            |
| Ríos                    | Cursos de agua                             |
| Lagos y embalses        | Superficies de agua                        |
| Límites administrativos | Delimitaciones territoriales               |

**Detallada** (muestras esquemáticas):

| Elemento                | Significado                   |
| ----------------------- | ----------------------------- |
| Autopistas y autovías   | Vías principales              |
| Carreteras              | Vías de comunicación          |
| Pistas y caminos        | Vías de menor entidad         |
| Ferrocarriles           | Vías ferroviarias             |
| Ríos y arroyos          | Cursos de agua                |
| Lagos y embalses        | Superficies de agua           |
| Curvas de nivel y cotas | Altitud y forma del terreno   |
| Edificaciones           | Construcciones y recintos     |
| Vegetación              | Coberturas y usos del suelo   |
| Límites administrativos | Delimitaciones territoriales  |
| Espacios protegidos     | Parques y áreas de protección |

## Callejero gris IGN

- **Estado:** nueva, aproximada.
- **Referencia:** https://www.ign.es/

| Muestra                            | Significado                              |
| ---------------------------------- | ---------------------------------------- |
| Línea gris oscura gruesa con borde | Autopista o autovía                      |
| Línea gris media                   | Carretera                                |
| Línea gris clara fina              | Calle                                    |
| Línea gris discontinua             | Ferrocarril                              |
| Relleno gris muy claro             | Zona urbana                              |
| Relleno gris azulado               | Agua                                     |
| Texto gris oscuro                  | Nombres de poblaciones, calles y lugares |

## Noche IGN

- **Estado:** nueva, exacta respecto al callejero gris.
- **Referencia:** https://www.ign.es/

Es el Callejero gris con los colores invertidos por la app. Usa la misma leyenda con los tonos al revés: fondo oscuro, vías claras y texto claro.

## Negro

- **Estado:** nueva, exacta.

Es un fondo negro liso, sin datos. Sirve para ver solo los temas, los dibujos y los GPX.

## Relieve sombreado IGN

- **Estado:** nueva, exacta en concepto.
- **Referencia:** https://www.idee.es/

| Muestra             | Significado                              |
| ------------------- | ---------------------------------------- |
| Gris claro          | Ladera iluminada (luz desde el noroeste) |
| Gris oscuro         | Ladera en sombra                         |
| Gris medio uniforme | Terreno llano                            |

No lleva colores de altitud: solo indica la forma del terreno.

## Mapa LiDAR

- **Estado:** nueva, aproximada.
- **Referencia:** https://www.idee.es/

| Muestra                      | Significado                                                           |
| ---------------------------- | --------------------------------------------------------------------- |
| Sombreado gris muy detallado | Forma del terreno según el vuelo LiDAR del PNOA                       |
| Texturas finas               | Taludes, caminos, cauces y bancales visibles por el detalle del LiDAR |

## OpenTopoMap

- **Estado:** nueva, aproximada.
- **Referencia:** https://opentopomap.org/about

| Muestra                           | Significado                                       |
| --------------------------------- | ------------------------------------------------- |
| Línea roja o naranja gruesa       | Autopista o carretera principal                   |
| Línea amarilla o blanca con borde | Carretera secundaria o local                      |
| Línea marrón discontinua          | Pista                                             |
| Línea negra fina discontinua      | Sendero o camino                                  |
| Línea negra con trazos blancos    | Ferrocarril                                       |
| Línea marrón fina                 | Curva de nivel (cada 20 m; más gruesa cada 100 m) |
| Sombreado gris                    | Relieve                                           |
| Relleno verde                     | Bosque                                            |
| Relleno azul claro con línea azul | Agua, ríos y embalses                             |
| Triángulo negro con cota          | Cumbre                                            |
| Relleno rosado o gris             | Zona urbana                                       |
