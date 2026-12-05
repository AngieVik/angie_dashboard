# apuntes_angie

- Dejo aqui apuntadas cosas, apuntes, ideas, cosas para acordarme.
- Nada marca una instrucción a seguir, tarea a realizar, ni corrección pendiente.
- Puedes ignorar por completo este archivo si no te pido que leas algo de aqui, aunque si quieres puedes mirar (no es top secret).

---

**Generales, transversales, tarea, en proceso**

UIBoard solo guarda lo «portable» (elementos, Cuaderno, Registro y el texto de las notas)
Hay que ampliar el formato UIBoard (esquema y validación).

Paleta de colores
Poner colores usables
quitar aplicar

Dialogo cerrar
¿Cerrar «UIBoard»?

SVG

GPX


Circulo y cuadrado, poner tiradores en las esquinas para tirar de la fijura desde su esquina contraria
**Apuntes de mapas**

- DD (Decimal Degrees / Grados decimales) En este formato no se usan letras (N/S/E/O); el signo negativo (-) indica sur (en latitud) u oeste (en longitud).
36.8404, -2.4718 "Treinta y seis punto ocho cuatro cero cuatro grados de latitud, coma, menos dos punto cuatro siete uno ocho grados de longitud."

- DMM (Degrees and Decimal Minutes / Grados y minutos decimales) Muy habitual en navegación marítima y GPS de montaña porque elimina los segundos y deja los minutos con decimales.
36°50.424'N, 2°28.308'O (o W) "Treinta y seis grados, cincuenta punto cuatro dos cuatro minutos norte; dos grados, veintiocho punto tres cero ocho minutos oeste."

- DMS (Degrees, Minutes, Seconds / Grados, minutos y segundos) Es el formato tradicional de mapas impresos, topografía y aviación.
36°50'25.4"N, 2°28'18.5"O (o W) "Treinta y seis grados, cincuenta minutos, veinticinco punto cuatro segundos norte; dos grados, veintiocho minutos, dieciocho punto cinco segundos oeste."

**Cosas de mapas**
Eje X (eje de abscisas): Recta horizontal. Los valores positivos están a la derecha del 0 y los negativos a la izquierda.

- Eje Y (eje de ordenadas): Recta vertical. Los valores positivos están por encima del 0 y los negativos por debajo.

• Norte Geográfico (NG): Dirección hacia el polo norte terrestre (meridianos).
• Norte de Cuadrícula (NC o UTM): Dirección vertical de las líneas azules de la cuadrícula UTM del mapa. La diferencia respecto al NG se llama convergencia de meridianos (γ).
• Norte Magnético (NM): Dirección que señala la brújula. El ángulo entre el NG y el NM es la declinación magnética (δ).

**Mas cosas de mapas**
*Mapas visuales (Tiles):*
    - Si solo necesitas mostrar el mapa de fondo, te recomiendo usar librerías ligeras como *Leaflet* o *MapLibre GL JS* (en web), o *MapLibre Native / osmdroid* (en móvil). 
    - No descargues directamente los *tiles* desde los servidores gratuitos de OSM en apps con tráfico real (tienen límites estrictos); usa proveedores de *vector tiles* como MapTiler, Protomaps o Stadia Maps.

- *Búsqueda de sitios y direcciones (Geocoding):*
    - Usa la API de *Nominatim* para convertir direcciones en coordenadas (o viceversa). Si tu app tiene muchos usuarios, conviene alojar tu propia instancia o usar servicios basados en OSM como Photon o Pelias.
- *Datos concretos o puntos de interés (POIs):*
    - Usa *Overpass API* para pedir datos en tiempo real en formato JSON o GeoJSON (por ejemplo, "farmacias en un radio de 1 km"). Si los datos no cambian a diario, es mejor descargar un archivo `.geojson` previamente y servirlo desde tu propio *backend* para que la app cargue más rápido.
- *Cálculo de rutas (Routing):*
    - Integra motores como *OSRM*, *Valhalla* o *GraphHopper* para trazar caminos a pie, en bici o en coche.

---

1. Cargar los datos en Leaflet (GeoJSON)  
    • Si ya descargaste los puntos o polígonos desde Overpass Turbo en formato `.geojson`, puedes cargarlos directamente en tu mapa sin depender de llamadas externas constantes.  
2. Consultas dinámicas (Opcional)  
    *• Si necesitas buscar sitios en tiempo real según dónde mueva el mapa el usuario, consulta la Overpass API desde JavaScript usando fetch hacia https://overpass-api.de pasando una consulta filtrada por el área visible (map.getBounds()). Hazlo solo al detener el movimiento del mapa (moveend) y con un debounce para evitar bloqueos por exceso de peticiones.*  
3. Claves para tu PWA  
    • Modo offline: Añade tu archivo .geojson a la lista de recursos precacheados de tu Service Worker (o usa Workbox). Los tiles del mapa ocupan mucho espacio, así que limita el caché de tiles a las zonas que el usuario realmente visite.  
    • Rendimiento: Si tu archivo GeoJSON supera los 2–3 MB o tiene miles de puntos, usa el plugin Leaflet.markercluster para agrupar marcadores y evitar que el navegador móvil se ralentice.  

---

**IMÁGENES DE SATÉLITE SENTINEL Y ORTOFOTOS MÁXIMA ACTUALIDAD DEL PNOA**  

- Imagen de satélite Sentinel2 a escalas menores de 1:70.000 y las ortofotografías PNOA de máxima actualidad para escalas mayores, para toda España.  
- Las teselas se pregeneran en formato JPEG y hasta el nivel 19 (correspondiente con una escala aproximada 1:1.000) en el Sistema de Referencia por Coordenadas WGS84 Web Mercator (EPSG:3857).  
*https://www.ign.es/wms-inspire/pnoa-ma?Request=GetCapabilities&Service=WMS*  
*https://www.ign.es/wms-inspire/pnoa-ma?Request=GetCapabilities&Service=WMTS*  
  
**IBERPIX**  
Entre la información mostrada por Iberpix se encuentran las series nacionales del Mapa Topográfico Nacional, el mosaico Sentinel 2 más actual y las ortofotografías de máxima actualidad del proyecto PNOA.  
*http://www.ign.es/iberpix*  
  
**MOSAICOS NACIONALES SENTINEL 2**  
*https://centrodedescargas.cnig.es/CentroDescargas/buscar.do?filtro.codFamilia=SENT2*  
  
**MOSAICOS NACIONALES HISTÓRICOS LANDSAT**  
*https://centrodedescargas.cnig.es/CentroDescargas/buscar.do?filtro.codFamilia=LANDS*  
  
**APIs provided by Copernicus Data Space Ecosystem.**  
This section gives an overview on the APIs provided by Copernicus Data Space Ecosystem. This is a set of HTTP endpoints and libraries in Python that allow developers and data scientists to interact with the Copernicus Data Space Ecosystem from their own applications.  
*https://documentation.dataspace.copernicus.eu/APIs.html*  
  
**COPERNICUS DATA SPACE ECOSYSTEM.**  
Consiste en un portal donde se pueden realizar búsquedas de imágenes con interfaz gráfica filtrando por sensor, producto, fecha de adquisición y zona geográfica, entre otros.  
*https://dataspace.copernicus.eu/*  
  
**COPERNICUS DATA AND INFORMATION ACCESS SERVICES (DIAS).**  
Los DIAS son plataformas privadas que incluyen no sólo las imágenes Sentinel sino también imágenes de otras constelaciones, tanto públicas como privadas, datos y servicios Copernicus, algoritmos y otra información auxiliar.   
El objetivo de los DIAS es ofrecer un servicio Platform as a service o PaaS, donde los usuarios puedan desarrollar aplicaciones empleando datos y servicios Copernicus, sin necesidad de descargar las imágenes.  
*http://www.creodias.eu/*  
*http://www.mundiwebservices.com/*  
*http://www.onda-dias.eu/*  
*http://www.wekeo.eu/*  
  
**Mas cosas**  
  
- Ortoimágenes Verdaderas del PNOA - 3D Tiles. *https://servicios3d.idee.es/pnoa-ma/json/tileset.json*  
- Teselas 3D Ortofotos Verdaderas PNOA de 2025 *https://www.idee.es/csw-inspire-idee/srv/spa/catalog.search?#/metadata/spaign3DPNOAOV2025*  
- Especificación TileJSON para cargar las teselas del mapa directamente en clientes.  
- Configuración TileJSON 3.0.0 *https://tms-ign-base.idee.es/1.0.0/IGNBaseSimplificado/metadata.json*  
- GeoNetwork Api Documentation *https://www.idee.es/csw-inspire-idee/doc/api/index.html*  
  
**Alguna cosilla de mapas suelta**  

**Servidores NASA**  

- Como *punto de atención a tener en cuenta en este servidor WMS*, no es posible tener activado más de un layer de manera simultánea.  
- WMS NASA: *https://neo.sci.gsfc.nasa.gov/wms/wms?*  
  
**Servidores NOAA**  
-Si buscas *datos meteorológicos*, NOAA te permite acceder a su servidor WMS para visualizar el panorama atmosférico en tiempo real a través del visible y el infrarrojo de onda corta y onda larga  
-WMS NOAA: *https://nowcoast.noaa.gov/arcgis/services/nowcoast/sat\_meteo\_imagery\_time/MapServer/WMSServer?*  
  
**Servidores EOX**  
Desde los servidores de EOX dispones de mapas base de OpenStreetMap, [*Modelos Digitales de Elevación*](http://www.gisandbeers.com/descarga-alos-palsar-dem-alta-resolucion/), mallas y límites territoriales. 
Uno de los datasets interesantes que podrás encontrar es el [*mosaico global de Sentinel libre de nubes*](http://www.gisandbeers.com/sentinel-2-cloudless-imagenes-sentinel-libres-nubes/)y generado a partir de un conjunto de imágenes multitemporales durante 2017. 
Entre las imágenes satélite a manejar dentro del servidor WMS podrás encontrar:  

- Sentinel 2 Cloudless  
- Blue Marble  
- Black Marble  
*WMS EOX*: *https://tiles.maps.eox.at/wms?* *WMTS EOX*: *https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml*  
  
**Servidores GEBCO**  
Si lo que buscas es información batimétrica y topográfica mundial, a través del *GEBCO*, están disponibles diversas capas del modelo batimétrico mundial acompañadas de modelos topográficos terrestres en diferentes tramas de simbología.  
*WMS GEBCO: https://www.gebco.net/data\_and\_products/gebco\_web\_services/web\_map\_service/mapserv*  
  
**Imágenes Landsat**  
La flota Landsat también cuenta con un mosaico de imágenes que pueden ser conectadas a través de servidores WMS sin necesidad de descargar las bandas individualmente. 
La plataforma *LandsatLook* dispone de un servidor a través del cual acceder a dichas imágenes de manera continua y *desde el año 1972*.  
*WMS Landsat: https://landsatlook.usgs.gov/arcgis/services/LandsatLook/ImageServer/WMSServer?*  
  
**Imágenes MODIS**  
El WMS MODIS ofrece un repertorio bastante elevado de imágenes satélite y subproductos de teledetección basado en incendios, NDVI, productividad primaria, temperatura superficial o coberturas del suelo.  
*WMS MODIS*: *https://lpdaacsvc.cr.usgs.gov/ogc/wms?*  
Un arsenal de layers están disponibles a través del WMS de MODIS pudiendo identificar la siguiente nomenclatura, su descripción y la resolución temporal/espacial de cada producto que ofrece la conexión al servidor WMS:  
*MOD17A2H\_006*: Productividad primaria bruta (GPP), imagen compuesta bajo 8 días, 500 metros.  
*MOD15A2H\_006*: Índice de Área Foliar (LAI), imagen compuesta bajo 8 días, 500 metros.  
*MOD14A2\_006*: Identificación de incendios, imagen compuesta bajo 8 días, 1.000 metros.  
*MOD13Q1\_006*: Índice de Vegetación de Diferencia Normalizada ([*NDVI*](http://www.gisandbeers.com/calculo-del-indice-ndvi/)), imagen compuesta bajo 16 días, 250 metros.  
*MOD11A2\_006*: Temperatura superficial terrestre (LST), imagen compuesta bajo 8 días, 1.000 metros.  
*MOD44B\_006*: Porcentaje de Cobertura Arbórea ([*PTC*](http://www.gisandbeers.com/mapa-forestal-densidad-cobertura-arborea/)), composición durante 1 año, 250 metros.  
*MCD12Q1\_006*: Usos del suelo (IGBP), composición durante 1 año, 500 metros.  
*MOD09A1\_006*: Imagen a color real (RGB 1,4,3), imagen compuesta bajo 8 días, 500 metros.  
  
Recuerda que, para identificar la descripción temática de cada producto, puedes incorporar su leyenda pinchando con el botón derecho de cada data set.  
  
**Modelo Digital de Elevación SRTM**  
Los Modelos Digitales de Elevación también están disponibles dentro de los servidores WMS pudiendo acceder a uno de los DEM más descargados. Puedes disponer del DEM SRTM estando disponible bajo diferentes estilos de color.  
*WMS SRTM: http://www.webservice-energy.org/mapserv/srtm*  
  
**Alaska Satellite Facility**  
Desde los servidores de ASF puedes acceder a productos satélite como el modelo Blue Marble, uno de los mapas más empleados que podrás incorporar como mapa base dentro de tus mapas temáticos.  
WMS ASF: *https://mapserver-prod.asf.alaska.edu/wms/baselayers*  
  
Servidores Copernicus Dentro de los servidores de Copernicus encontrarás disponibles infinidad de capas temáticas de ámbito territorial europeo acompañadas de referencias de límites de países y mallas LAEA. 
Algunas de las capas temáticas disponibles para trabajar productos satélite las encontrarás en: 
WMS Modelo Digital de Elevación 25 m: https://image.discomap.eea.europa.eu/arcgis/rest/services/Elevation/EUElev\_DEM\_V11/MapServer 
WMS mapa de pendientes: https://image.discomap.eea.europa.eu/arcgis/services/Elevation/Slope/MapServer/WMSServer 
WMS Corine Land Cover 2018: https://image.discomap.eea.europa.eu/arcgis/services/Corine/CLC2018\_WM/MapServer/WMSServer 
WMS Masas de agua: https://image.discomap.eea.europa.eu/arcgis/services/DownloadLayers/HRL\_WAW\_2015\_DL/MapServer/WMSServer 
WMS Cobertura arbórea: https://image.discomap.eea.europa.eu/arcgis/services/DownloadLayers/HRL\_TCD\_2015\_DL/MapServer/WMSServer  
  
**Servidores PNOA**  
Si estás trabajando en territorio español, dispones de servidores WMS específicos para los vuelos nacionales, tanto vuelos actuales como históricos. 
A través del servidor del IGN podrás acceder a las últimas coberturas de imágenes aéreas a color y con 25 cm de resolución o consultar imágenes históricas como el 
*[vuelo Americano de 1956](http://www.gisandbeers.com/descarga-imagenes-vuelo-americano-1956/)* o los vuelos interministeriales de 1973.  
  
*WMS vuelos actuales: http://www.ign.es/wms-inspire/pnoa-ma?*  
*WMTS vuelos actuales: http://www.ign.es/wmts/pnoa-ma?request=GetCapabilities&service=WMTS*  
*WMS vuelos históricos: http://www.ign.es/wms/pnoa-historico?*  

**Basemaps**

| Nombre                  | Qué es        | Qué muestra                                                             | Desde zoom | Web oficial       |
| ----------------------- | ------------- | ----------------------------------------------------------------------- | ---------- | ----------------- |
| *OpenStreetMap*         | Tesela        | Mapa general colaborativo: calles, caminos, edificios, servicios        | Siempre    | openstreetmap.org |
| *Foto aérea PNOA*       | Tesela        | Ortofoto aérea de España                                                | Siempre    | pnoa.ign.es       |
| *OpenTopoMap*           | Tesela        | Topográfico basado en OSM con curvas de nivel                           | Siempre    | opentopomap.org   |
| *Topográfico IGN*       | Tesela        | Mapa topográfico oficial: relieve, caminos, núcleos (MTN según el zoom) | Siempre    | ign.es            |
| *Callejero gris IGN*    | Tesela (WMTS) | IGN Base en grises: calles, carreteras, nombres                         | Siempre    | ign.es            |
| *Noche IGN*             | Tesela (WMTS) | El callejero gris con los colores invertidos por la app                 | Siempre    | ign.es            |
| *Relieve sombreado IGN* | Tesela (WMTS) | Sombreado del terreno a partir del modelo digital de elevaciones        | Siempre    | idee.es           |
| *Mapa LiDAR*            | WMS           | Relieve muy detallado a partir de los vuelos LiDAR del PNOA             | Siempre    | idee.es           |
| *Negro*                 | App           | Fondo negro liso, sin datos                                             | Siempre    | —                 |


**Overlays**

| Nombre                          | Qué es              | Qué muestra                                                              | Desde zoom | Web oficial         |
| ------------------------------- | ------------------- | ------------------------------------------------------------------------ | ---------- | ------------------- |
| *Cuadrícula UTM*                | Core                | Líneas y etiquetas de la cuadrícula UTM                                  | 6          | —                   |
| *Callejero y referencias*       | Tesela transparente | Calles, nombres y límites (IGN Base Orto) para poner sobre la foto aérea | Siempre    | ign.es              |
| *Límites administrativos*       | WMS                 | Límites de municipios, provincias y comunidades                          | Siempre    | ign.es              |
| *Ríos y embalses*               | WMS                 | Red de ríos y masas de agua                                              | 6          | idee.es             |
| *Curvas de nivel*               | WMS                 | Curvas de nivel del modelo del terreno                                   | 12         | idee.es             |
| *Carreteras*                    | WMS                 | Tramos de la red de carreteras                                           | Siempre    | idee.es             |
| *Ferrocarril*                   | WMS                 | Tramos de la red ferroviaria                                             | Siempre    | idee.es             |
| *Senderos señalizados*          | Tesela transparente | Rutas de senderismo señalizadas (GR, PR, SL) sacadas de OSM              | Siempre    | waymarkedtrails.org |
| *Rutas BTT*                     | Tesela transparente | Rutas de BTT señalizadas sacadas de OSM                                  | Siempre    | waymarkedtrails.org |
| *Vías pecuarias*                | WMS                 | Red de vías pecuarias de 2024 (cañadas, cordeles, veredas)               | Siempre    | miteco.gob.es       |
| *Montes públicos*               | WMS                 | Montes de propiedad pública, edición de 2025                             | Siempre    | miteco.gob.es       |
| *Inundabilidad T100*            | WMS                 | Zonas inundables con periodo de retorno de 100 años                      | Siempre    | miteco.gob.es       |
| *Espacios naturales protegidos* | WMS                 | Parques, reservas y otros espacios protegidos                            | Siempre    | miteco.gob.es       |
| *Red Natura 2000*               | WMS                 | Espacios de la Red Natura 2000 (ZEC y ZEPA)                              | Siempre    | miteco.gob.es       |

**Otros basemaps que me gustan**

|                                  |                                                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| *OpenFreeMap Dark*               | Mundial                                                                                                                                                                                                                               |
|                                  | Un *mapa nocturno* de verdad, con calles y rótulos diseñados para fondo oscuro. Usa datos de OSM. Su servicio público es gratuito, sin registro ni clave API. Al ser vectorial, en Leaflet se integra mediante *MapLibre GL Leaflet*. |
| *OpenFreeMap Dark personalizado* | Puedes dejar solo costas, ríos y vías principales, quitar todos los rótulos y elegir el color de cada línea.                                                                                                                          |
|                                  | El servicio público es gratuito, admite uso comercial y funciona sin clave. En Leaflet se integra con MapLibre GL Leaflet y se mantiene la atribución.                                                                                |
