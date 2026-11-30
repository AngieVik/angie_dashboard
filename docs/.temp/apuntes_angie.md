# apuntes_angie

- Dejo aqui apuntadas cosas, apuntes, ideas, cosas para acordarme.
- Nada marca una instrucción a seguir, tarea a realizar, ni corrección pendiente.
- Puedes ignorar por completo este archivo si no te pido que leas algo de aqui, aunque si quieres puedes mirar (no es top secret).

---

## Generales, transversales, tarea, en proceso

1. Sistemas españoles completos en Transformar: añadir 4258, 4081-4083 y 23029-23031 (ED50). Sustituir el campo libre por un desplegable con nombre legible («ETRS89 UTM 30N (25830)») y mostrar la unidad. Cambio pequeño.
2. Etiquetas claras: «Longitud / Este» y «Latitud / Norte» según el sistema elegido, con un ejemplo en el placeholder.
3. Unir Transformar al mapa: botón «usar punto seleccionado» y botón «ver en el mapa» con el resultado.
4. Superposiciones prediseñadas: un catálogo de servicios españoles útiles (Catastro, cuadrícula UTM, hidrografía, carreteras) para activar con una casilla, sin rellenar el formulario. Revisar la «Mapa base IGN (WMTS)» opaca y la duplicada con PNOA.
5. Leer el GetCapabilities: pegar la URL y elegir la capa de una lista. Es el cambio más grande.
6. ETRS89 en Coordenadas: añadir una fila «UTM ETRS89 (25830)» al módulo Coordenadas, que hoy solo da UTM WGS84.

Mi recomendación: empezar por 1 y 2 juntos (pocos archivos y corrigen el fallo con el sistema oficial), luego 4.

Límites administrativos
Catastro
Cuadrícula utm
Hidrografía (ríos y embalses)
Red de transportes
Espacios naturales protegidos
Curvas de nivel o relieve sombreado
Montes públicos

## Apuntes

- Eje X (eje de abscisas): Recta horizontal. Los valores positivos están a la derecha del 0 y los negativos a la izquierda.
- Eje Y (eje de ordenadas): Recta vertical. Los valores positivos están por encima del 0 y los negativos por debajo.

IMÁGENES DE SATÉLITE SENTINEL Y ORTOFOTOS MÁXIMA ACTUALIDAD DEL PNOA
Imagen de satélite Sentinel2 a escalas menores de 1:70.000 y las ortofotografías PNOA de máxima actualidad para escalas mayores, para toda España. Las teselas se pregeneran en formato JPEG y hasta el nivel 19 (correspondiente con una escala aproximada 1:1.000) en el Sistema de Referencia por Coordenadas WGS84 Web Mercator (EPSG:3857).
https://www.ign.es/wms-inspire/pnoa-ma?Request=GetCapabilities&Service=WMS
https://www.ign.es/wms-inspire/pnoa-ma?Request=GetCapabilities&Service=WMTS

IBERPIX
Entre la información mostrada por Iberpix se encuentran las series nacionales del Mapa Topográfico Nacional, el mosaico Sentinel 2 más actual y las ortofotografías de máxima actualidad del proyecto PNOA.
http://www.ign.es/iberpix

MOSAICOS NACIONALES SENTINEL 2
https://centrodedescargas.cnig.es/CentroDescargas/buscar.do?filtro.codFamilia=SENT2

MOSAICOS NACIONALES HISTÓRICOS LANDSAT
https://centrodedescargas.cnig.es/CentroDescargas/buscar.do?filtro.codFamilia=LANDS

This section gives an overview on the APIs provided by Copernicus Data Space Ecosystem. This is a set of HTTP endpoints and libraries in Python that allow developers and data scientists to interact with the Copernicus Data Space Ecosystem from their own applications.
https://documentation.dataspace.copernicus.eu/APIs.html

COPERNICUS DATA SPACE ECOSYSTEM.
Consiste en un portal donde se pueden realizar búsquedas de imágenes con interfaz gráfica filtrando por sensor, producto, fecha de adquisición y zona geográfica, entre otros.
https://dataspace.copernicus.eu/


COPERNICUS DATA AND INFORMATION ACCESS SERVICES (DIAS).
Copernicus Data and Information Access Services (DIAS). Los DIAS son plataformas privadas que incluyen no sólo las imágenes Sentinel sino también imágenes de otras constelaciones, tanto públicas como privadas, datos y servicios Copernicus, algoritmos y otra información auxiliar. El objetivo de los DIAS es ofrecer un servicio Platform as a service o PaaS, donde los usuarios puedan desarrollar aplicaciones empleando datos y servicios Copernicus, sin necesidad de descargar las imágenes.

​​​​​​​Existen varios  DIAS, a los cuales se puede acceder mediante los siguientes enlaces:

http://www.creodias.eu/
http://www.mundiwebservices.com/
http://www.onda-dias.eu/
http://www.wekeo.eu/

Acceso al servicio: Ortoimágenes Verdaderas del PNOA - 3D Tiles.
https://servicios3d.idee.es/pnoa-ma/json/tileset.json

Especificación TileJSON para cargar las teselas del mapa directamente en clientes.
Configuración TileJSON 3.0.0 https://tms-ign-base.idee.es/1.0.0/IGNBaseSimplificado/metadata.json
https://www.idee.es/csw-inspire-idee/srv/spa/catalog.search?#/metadata/spaign3DPNOAOV2025

https://www.idee.es/csw-inspire-idee/doc/api/index.html

Mapas (Superpuesto, Base, Subyacente)

Temas

| Red Natura 2000 WMS Espacios de la Red Natura 2000 (ZEC y ZEPA) Siempre miteco.gob.es

**Mapas (Superpuesto, Base, Subyacente)**

| Nombre                | Qué es        | Qué muestra                                                             | Desde zoom | Web oficial       |
| --------------------- | ------------- | ----------------------------------------------------------------------- | ---------- | ----------------- |
| OpenStreetMap         | Tesela        | Mapa general colaborativo: calles, caminos, edificios, servicios        | Siempre    | openstreetmap.org |
| Foto aérea PNOA       | Tesela        | Ortofoto aérea de España                                                | Siempre    | pnoa.ign.es       |
| OpenTopoMap           | Tesela        | Topográfico basado en OSM con curvas de nivel                           | Siempre    | opentopomap.org   |
| Topográfico IGN       | Tesela        | Mapa topográfico oficial: relieve, caminos, núcleos (MTN según el zoom) | Siempre    | ign.es            |
| Callejero gris IGN    | Tesela (WMTS) | IGN Base en grises: calles, carreteras, nombres                         | Siempre    | ign.es            |
| Noche IGN             | Tesela (WMTS) | El callejero gris con los colores invertidos por la app                 | Siempre    | ign.es            |
| Relieve sombreado IGN | Tesela (WMTS) | Sombreado del terreno a partir del modelo digital de elevaciones        | Siempre    | idee.es           |
| Mapa LiDAR            | WMS           | Relieve muy detallado a partir de los vuelos LiDAR del PNOA             | Siempre    | idee.es           |
| Negro                 | App           | Fondo negro liso, sin datos                                             | Siempre    | —                 |

**Temas**

| Nombre                        | Qué es              | Qué muestra                                                              | Desde zoom | Web oficial         |
| ----------------------------- | ------------------- | ------------------------------------------------------------------------ | ---------- | ------------------- |
| Cuadrícula UTM                | Dibujada por la app | Líneas y etiquetas de la cuadrícula UTM                                  | 6          | —                   |
| Callejero y referencias       | Tesela transparente | Calles, nombres y límites (IGN Base Orto) para poner sobre la foto aérea | Siempre    | ign.es              |
| Límites administrativos       | WMS                 | Límites de municipios, provincias y comunidades                          | Siempre    | ign.es              |
| Ríos y embalses               | WMS                 | Red de ríos y masas de agua                                              | 6          | idee.es             |
| Curvas de nivel               | WMS                 | Curvas de nivel del modelo del terreno                                   | 12         | idee.es             |
| Carreteras                    | WMS                 | Tramos de la red de carreteras                                           | Siempre    | idee.es             |
| Ferrocarril                   | WMS                 | Tramos de la red ferroviaria                                             | Siempre    | idee.es             |
| Senderos señalizados          | Tesela transparente | Rutas de senderismo señalizadas (GR, PR, SL) sacadas de OSM              | Siempre    | waymarkedtrails.org |
| Rutas BTT                     | Tesela transparente | Rutas de BTT señalizadas sacadas de OSM                                  | Siempre    | waymarkedtrails.org |
| Vías pecuarias                | WMS                 | Red de vías pecuarias de 2024 (cañadas, cordeles, veredas)               | Siempre    | miteco.gob.es       |
| Montes públicos               | WMS                 | Montes de propiedad pública, edición de 2025                             | Siempre    | miteco.gob.es       |
| Inundabilidad T100            | WMS                 | Zonas inundables con periodo de retorno de 100 años                      | Siempre    | miteco.gob.es       |
| Espacios naturales protegidos | WMS                 | Parques, reservas y otros espacios protegidos                            | Siempre    | miteco.gob.es       |
| Red Natura 2000               | WMS                 | Espacios de la Red Natura 2000 (ZEC y ZEPA)                              | Siempre    | miteco.gob.es       |
