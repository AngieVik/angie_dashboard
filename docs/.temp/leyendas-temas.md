# Leyendas de los temas

Cada tema lleva su propia leyenda, por separado. El desplegable de leyenda junto a «Mapas» solo muestra la del mapa base.

- *Exacta:* la leyenda coincide con lo que dibuja la capa.
- *Aproximada:* colores escritos a mano según el estilo habitual del servicio. Hay que compararlos con el mapa y corregirlos.

---

## **Cuadrícula UTM**

- *Tipo:* dibujada por la app.
- *Fiabilidad:* exacta.
- *Desde zoom:* 6.

| Muestra                                                     | Significado                             |
| ----------------------------------------------------------- | --------------------------------------- |
| Línea negra de 1 px con trazos blancos encima (6 px y 6 px) | Línea de la cuadrícula UTM              |
| Número en los bordes superior e izquierdo                   | Coordenada X o Y de la línea, en metros |

Usa el huso del centro del mapa. La separación cambia con el zoom: 100, 200 o 500 m; 1, 2, 5, 10, 20, 50 o 100 km.

## **Callejero y referencias**

- *Tipo:* tesela transparente IGN Base Orto.
- *Fiabilidad:* exacta (imagen oficial del IGN guardada en la app).
- *Desde zoom:* siempre.
- *Referencia:* https://www.ign.es/wms-inspire/ign-base/leyendas/ignbase_orto.png

| Grupo                   | Elementos                                                            |
| ----------------------- | -------------------------------------------------------------------- |
| Transportes             | Autopista o autovía, carretera nacional, carretera autonómica, túnel |
| Hidrografía             | Masa de agua, humedal                                                |
| Límites administrativos | Comunidad autónoma, provincia, municipio                             |

## **Carreteras**

- *Tipo:* WMS IDEE (transportes INSPIRE).
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://www.idee.es/

| Muestra              | Significado        |
| -------------------- | ------------------ |
| Línea negra continua | Tramo de carretera |

## **Ferrocarril**

- *Tipo:* WMS IDEE (transportes INSPIRE).
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://www.idee.es/

| Muestra                 | Significado          |
| ----------------------- | -------------------- |
| Línea negra discontinua | Tramo de ferrocarril |

## **Senderos señalizados**

- *Tipo:* tesela transparente de Waymarked Trails, con datos de OSM.
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://hiking.waymarkedtrails.org/

| Muestra       | Significado                      |
| ------------- | -------------------------------- |
| Línea roja    | Sendero internacional (p. ej. E) |
| Línea azul    | Sendero nacional (p. ej. GR)     |
| Línea naranja | Sendero regional (p. ej. PR)     |
| Línea morada  | Sendero local (p. ej. SL)        |

## **Rutas BTT**

- *Tipo:* tesela transparente de Waymarked Trails, con datos de OSM.
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://mtb.waymarkedtrails.org/

| Muestra       | Significado        |
| ------------- | ------------------ |
| Línea roja    | Ruta internacional |
| Línea azul    | Ruta nacional      |
| Línea naranja | Ruta regional      |
| Línea morada  | Ruta local         |

## **Vías pecuarias**

- *Tipo:* WMS MITECO (red general de vías pecuarias 2024).
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://www.miteco.gob.es/es/biodiversidad/temas/vias-pecuarias.html
https://www.miteco.gob.es/es/biodiversidad/servicios/banco-datos-naturaleza/informacion-disponible/vias_pecuarias_descargas.html
https://www.miteco.gob.es/content/dam/miteco/es/biodiversidad/servicios/banco-datos-naturaleza/vias-pecuarias/RNVP_MapaWEB_BDN.pdf
https://www.miteco.gob.es/es/cartografia-y-sig/ide/directorio_datos_servicios/biodiversidad/wms_bdn.html

| Muestra      | Significado                                   |
| ------------ | --------------------------------------------- |
| Línea marrón | Vía pecuaria (cañada, cordel, vereda, colada) |

## **Ríos y embalses**

- *Tipo:* WMS IDEE (hidrografía INSPIRE).
- *Fiabilidad:* aproximada.
- *Desde zoom:* 6.
- *Referencia:* https://www.idee.es/

| Muestra                           | Significado    |
| --------------------------------- | -------------- |
| Línea azul                        | Río o arroyo   |
| Relleno azul claro con borde azul | Embalse o lago |

## **Curvas de nivel**

- *Tipo:* WMS IDEE (MDT INSPIRE).
- *Fiabilidad:* aproximada.
- *Desde zoom:* 12.
- *Referencia:* https://www.idee.es/

| Muestra                      | Significado    |
| ---------------------------- | -------------- |
| Línea fina marrón anaranjada | Curva de nivel |

## **Límites administrativos**

- *Tipo:* WMS IGN (unidades administrativas INSPIRE).
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://www.ign.es/

| Muestra                            | Significado       |
| ---------------------------------- | ----------------- |
| Línea negra gruesa de raya y punto | Límite autonómico |
| Línea negra media discontinua      | Límite provincial |
| Línea negra fina discontinua       | Límite municipal  |

## **Montes públicos**

- *Tipo:* WMS MITECO (propiedad de montes 2025).
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://www.miteco.gob.es/es/biodiversidad/temas/inventarios-nacionales.html

| Muestra                                               | Significado   |
| ----------------------------------------------------- | ------------- |
| Relleno verde semitransparente con borde verde oscuro | Monte público |

## **Inundabilidad T100**

- *Tipo:* WMS MITECO (SNCZI).
- *Fiabilidad:* aproximada. El nombre de la capa también está por confirmar.
- *Desde zoom:* siempre.
- *Referencia:* https://www.miteco.gob.es/es/agua/temas/gestion-de-los-riesgos-de-inundacion/snczi.html

| Muestra                                      | Significado                                       |
| -------------------------------------------- | ------------------------------------------------- |
| Relleno azul semitransparente con borde azul | Zona inundable con periodo de retorno de 100 años |

## **Espacios naturales protegidos**

- *Tipo:* WMS MITECO (IEPNB).
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://www.miteco.gob.es/es/biodiversidad/temas/espacios-protegidos.html
https://www.miteco.gob.es/es/biodiversidad/servicios/banco-datos-naturaleza/informacion-disponible/enp_descargas.html
https://www.miteco.gob.es/content/dam/miteco/es/biodiversidad/servicios/banco-datos-naturaleza/enp/ENPDINA_Diciembre2025.pdf
https://iepnb.gob.es/geoserver/ENP/enp/wms?request=getcapabilities&service=wms

| Muestra                                                     | Significado                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------- |
| Relleno verde claro semitransparente con borde verde oscuro | Espacio natural protegido (parque, reserva, monumento natural…) |

## **Red Natura 2000**

- *Tipo:* WMS MITECO (IEPNB).
- *Fiabilidad:* aproximada.
- *Desde zoom:* siempre.
- *Referencia:* https://www.miteco.gob.es/es/biodiversidad/temas/espacios-protegidos/red-natura-2000.html
https://www.miteco.gob.es/es/biodiversidad/servicios/banco-datos-naturaleza/informacion-disponible/rednatura2000_descargas.html
https://www.miteco.gob.es/content/dam/miteco/es/biodiversidad/servicios/banco-datos-naturaleza/3-rn2000/RN2000_Dic2025.pdf
https://www.miteco.gob.es/es/cartografia-y-sig/ide/directorio_datos_servicios/biodiversidad/wms_bdn.html

| Muestra                                 | Significado                                     |
| --------------------------------------- | ----------------------------------------------- |
| Relleno verde claro con borde verde     | ZEC, zona especial de conservación (hábitats)   |
| Relleno naranja claro con borde naranja | ZEPA, zona de especial protección para las aves |


|     | Capa                                 | Qué puedes encender sobre el mapa                                                                                                                                                                                                         |
| --- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|     | *Callejero y referencias sobre foto* | Calles, carreteras, topónimos y, al acercarte, portales y puntos kilométricos. Es la capa más práctica si estás mirando una ortofoto y necesitas decir *en qué calle o en qué kilómetro* está un punto.                                   |
|     | *Profundidad marina*                 | *Isóbatas*: líneas que unen puntos del fondo marino a igual profundidad. Si quieres ese aspecto de submarino con *datos reales*, esta es la capa.                                                                                         |
|     | *Curvas de nivel*                    | Solo las líneas de altitud. Sobre negro dan justo ese aspecto de pantalla técnica y, con un GPX encima, permiten leer las laderas que atraviesa.                                                                                          |
|     | *Límites administrativos*            | Términos municipales, provincias y comunidades autónomas. Sirve para situar a qué municipio pertenece una zona o dónde cruza una ruta al siguiente.                                                                                       |
|     | *Hidrografía*                        | Cauces y masas de agua. Puedes resaltar la red fluvial aunque el mapa base apenas la muestre.                                                                                                                                             |
|     | *Zonas inundables*                   | La extensión modelizada de una inundación en los tramos estudiados. La capa enlazada corresponde al escenario de *100 años de periodo de retorno*. En el selector la llamaría *«Inundabilidad T100»* para que se entienda qué representa. |
|     | *Carreteras y ferrocarril*           | La red de transporte sobre el fondo negro o sobre PNOA. Útil para seguir un trazado entre poblaciones.                                                                                                                                    |


- *RED NATURA 2000*

- *Vias Pecuarias*
