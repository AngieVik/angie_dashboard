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

1. Hay muchas cosas «pendiente de prueba». El Plano sí se abre en la nube, sin el mapa de fondo, así que puedo probarlo yo. En una prueba rápida funcionan el dibujo, el menú y la regla. Unir puntos con Ctrl no me salió y tengo que revisarlo.

2. El código. Pizarra y Plano repiten unas 12 funciones de selección (borrar, voltear, girar, mover, color, unidad, teclas), y ShapeSurface.tsx tiene 830 líneas muy densas. Propongo:

juntar esas funciones en un hook común;
añadir pruebas automáticas de geometría.

Para completarlos (pensando en el puesto de mando):

Relleno de polígonos y circunferencias con opacidad.
Línea discontinua linea de puntos y flechas.
Área y perímetro de un polígono o figura.
Distancia de una linea, total de polilinea.
Copiar, pegar y duplicar (Ctrl+C/V/D) y mover con las flechas del teclado.
Traer al frente o enviar atrás, y bloquear objetos.
Imán a la malla.
Exportar SVG/PNG.
Circunferencias conectables.
Curva Bézier


Malla en el Plano, o usar la cuadrícula UTM que ya existe;
_**Trazados y líneas (Paths & Lines)**_

- _Mano alzada (Freehand / Pencil / Brush)_: Trazo continuo que captura los puntos por donde pasa el cursor o lápiz, generalmente suavizado después mediante algoritmos.
- _Línea o segmento (Line)_: Unión recta entre dos puntos (inicio y fin).
- _Polilínea (Polyline)_: Serie de segmentos rectos conectados entre sí que forman una figura abierta (no cierra el último punto con el primero).
- _Curva Bézier / Pluma (Pen Tool / Bézier Curve)_: Trazado profesional definido por nodos (anclas) y manejadores (handles) que controlan la curvatura tangencial.
- _Arco (Arc)_: Porción abierta del borde de una circunferencia o elipse.

_**Formas básicas (Basic Shapes / Primitives)**_

- _Rectángulo (Rectangle): La primitiva más común. Si bloqueas su proporción (1_:1) obtienes un cuadrado, y si modificas el radio de sus esquinas obtienes un rectángulo redondeado (Rounded Rectangle).
- _Elipse (Ellipse): Figura ovalada definida por su ancho y alto dentro de su bounding box. Si bloqueas la proporción (1_:1) obtienes un círculo (Circle).

_**Polígonos y derivados (Polygons)**_

- _Polígono regular (Polygon)_: Figura cerrada de N lados iguales controlada por un parámetro de cantidad de lados (3 para triángulo, 5 para pentágono, 6 para hexágono, etc.).
- _Polígono irregular (Custom Polygon)_: Figura cerrada dibujada clic a clic colocando vértices libres hasta cerrar en el punto inicial.
- _Estrella (Star)_: Variación del polígono que alterna vértices exteriores e interiores; se controla por el número de puntas y el radio interior.

_**Formas compuestas y diagramación (Smart Shapes / Connectors)**_

- _Flecha (Arrow)_: Línea o polilínea con terminadores (markers o caps) en uno o ambos extremos.
- _Conector (Connector / Elbow)_: Líneas ortogonales (en ángulo de 90°) o curvas que se anclan a los bordes de otras figuras para hacer diagramas de flujo.
- _Sector circular (Pie / Wedge)_: Porción cerrada de un círculo con forma de "porción de pizza" (muy usada en gráficos).
- _Anillo o corona (Ring / Donut)_: Dos círculos concéntricos donde el interior está hueco.
- _Bocadillo o llamada (Callout / Speech Bubble)_: Rectángulo o elipse fusionado con un triángulo puntero para texto o cómics.

En diseño, arte y fotografía. Representa el número áureo o proporción áurea (φ ≈ 1,618). Si lo ves en un editor de fotos o programa de diseño junto a la cuadrícula de los tercios, sirve para activar la cuadrícula Phi (una rejilla similar a la de los tercios, pero con líneas más juntas hacia el centro basadas en la proporción divina) o la espiral áurea.

Lo infinito dentro de lo finito. Un círculo es una figura cerrada, limitada y perfectamente contenida que puedes dibujar en una hoja de papel; sin embargo, el número que lo define (π) tiene decimales infinitos que jamás se repiten. Simboliza cómo lo eterno e inabarcable habita dentro de las cosas cotidianas y finitas.

«Pi es el puente entre lo finito y lo infinito: la prueba de que dentro de un simple círculo cerrado cabe una eternidad que nunca se repite.»

Cualquier lugar del cosmos puede atraparse con solo dos números, 0,0 es el primer latido que le da sentido. Desde ahí, cada trazo tiene un destino y cada idea encuentra su lugar en el espacio.

**Apuntes de mapas**

- DD (Decimal Degrees / Grados decimales) En este formato no se usan letras (N/S/E/O); el signo negativo (-) indica sur (en latitud) u oeste (en longitud).
36.8404, -2.4718 "Treinta y seis punto ocho cuatro cero cuatro grados de latitud, coma, menos dos punto cuatro siete uno ocho grados de longitud."

- DMM (Degrees and Decimal Minutes / Grados y minutos decimales) Muy habitual en navegación marítima y GPS de montaña porque elimina los segundos y deja los minutos con decimales.
36°50.424'N, 2°28.308'O (o W) "Treinta y seis grados, cincuenta punto cuatro dos cuatro minutos norte; dos grados, veintiocho punto tres cero ocho minutos oeste."

- DMS (Degrees, Minutes, Seconds / Grados, minutos y segundos) Es el formato tradicional de mapas impresos, topografía y aviación.
36°50'25.4"N, 2°28'18.5"O (o W) "Treinta y seis grados, cincuenta minutos, veinticinco punto cuatro segundos norte; dos grados, veintiocho minutos, dieciocho punto cinco segundos oeste."

**Cosas de mapas**
Ej*e X (eje de abscisas)*: Recta horizontal. Los valores positivos están a la derecha del 0 y los negativos a la izquierda.

- _Eje Y (eje de ordenadas)_: Recta vertical. Los valores positivos están por encima del 0 y los negativos por debajo.

- _Norte Geográfico (NG)_: Dirección hacia el polo norte terrestre (meridianos).
- _Norte de Cuadrícula (NC o UTM)_: Dirección vertical de las líneas azules de la cuadrícula UTM del mapa. La diferencia respecto al NG se llama convergencia de meridianos (γ).
- _Norte Magnético (NM)_: Dirección que señala la brújula. El ángulo entre el NG y el NM es la declinación magnética (δ).

**Mas cosas de mapas**
_M*apas visuales (Tiles)*:_
    - Si solo necesitas mostrar el mapa de fondo, te recomiendo usar librerías ligeras como _Leaflet_ o _MapLibre GL JS_ (en web), o _MapLibre Native / osmdroid_ (en móvil). 
    - No descargues directamente los _tiles_ desde los servidores gratuitos de OSM en apps con tráfico real (tienen límites estrictos); usa proveedores de _vector tiles_ como MapTiler, Protomaps o Stadia Maps.

- __Búsqueda de sitios y direcciones (Geocoding)_:_
    - Usa la API de _Nominatim_ para convertir direcciones en coordenadas (o viceversa). Si tu app tiene muchos usuarios, conviene alojar tu propia instancia o usar servicios basados en OSM como Photon o Pelias.
- __Datos concretos o puntos de interés (POIs)_:_
    - Usa _Overpass API_ para pedir datos en tiempo real en formato JSON o GeoJSON (por ejemplo, "farmacias en un radio de 1 km"). Si los datos no cambian a diario, es mejor descargar un archivo `.geojson` previamente y servirlo desde tu propio _backend_ para que la app cargue más rápido.
- __Cálculo de rutas (Routing)_:_
    - Integra motores como _OSRM_, _Valhalla_ o _GraphHopper_ para trazar caminos a pie, en bici o en coche.

---

1. Cargar los datos en Leaflet (GeoJSON)  
    - Si ya descargaste los puntos o polígonos desde Overpass Turbo en formato `.geojson`, puedes cargarlos directamente en tu mapa sin depender de llamadas externas constantes.  
2. Consultas dinámicas (Opcional)  
    _-* Si necesitas buscar sitios en tiempo real según dónde mueva el mapa el usuario, consulta la Overpass API desde JavaScript usando fetch hacia _*https*://overpass-api.de pasando una consulta filtrada por el área visible (map.getBounds()). Hazlo solo al detener el movimiento del mapa (moveend) y con un debounce para evitar bloqueos por exceso de peticiones._  *_
3. Claves para tu PWA  
    - _Modo offline_: Añade tu archivo .geojson a la lista de recursos precacheados de tu Service Worker (o usa Workbox). Los tiles del mapa ocupan mucho espacio, así que limita el caché de tiles a las zonas que el usuario realmente visite.  
    - _Rendimiento_: Si tu archivo GeoJSON supera los 2–3 MB o tiene miles de puntos, usa el plugin Leaflet.markercluster para agrupar marcadores y evitar que el navegador móvil se ralentice.  

---

**IMÁGENES DE SATÉLITE SENTINEL Y ORTOFOTOS MÁXIMA ACTUALIDAD DEL PNOA**  

- _Imagen de satélite Sentinel2 a escalas menores de 1_:70.000 y las ortofotografías PNOA de máxima actualidad para escalas mayores, para toda España.  
- _Las teselas se pregeneran en formato JPEG y hasta el nivel 19 (correspondiente con una escala aproximada 1:1.000) en el Sistema de Referencia por Coordenadas WGS84 Web Mercator (EPSG_:3857).  
_h*ttps*://www.ign.es/wms-inspire/pnoa-ma?Request=GetCapabilities&Service=WMS_  
_h*ttps*://www.ign.es/wms-inspire/pnoa-ma?Request=GetCapabilities&Service=WMTS_  
  
**IBERPIX**  
Entre la información mostrada por Iberpix se encuentran las series nacionales del Mapa Topográfico Nacional, el mosaico Sentinel 2 más actual y las ortofotografías de máxima actualidad del proyecto PNOA.  
_h*ttp*://www.ign.es/iberpix_  
  
**MOSAICOS NACIONALES SENTINEL 2**  
_h*ttps*://centrodedescargas.cnig.es/CentroDescargas/buscar.do?filtro.codFamilia=SENT2_  
  
**MOSAICOS NACIONALES HISTÓRICOS LANDSAT**  
_h*ttps*://centrodedescargas.cnig.es/CentroDescargas/buscar.do?filtro.codFamilia=LANDS_  
  
**APIs provided by Copernicus Data Space Ecosystem.**  
This section gives an overview on the APIs provided by Copernicus Data Space Ecosystem. This is a set of HTTP endpoints and libraries in Python that allow developers and data scientists to interact with the Copernicus Data Space Ecosystem from their own applications.  
_h*ttps*://documentation.dataspace.copernicus.eu/APIs.html_  
  
**COPERNICUS DATA SPACE ECOSYSTEM.**  
Consiste en un portal donde se pueden realizar búsquedas de imágenes con interfaz gráfica filtrando por sensor, producto, fecha de adquisición y zona geográfica, entre otros.  
_h*ttps*://dataspace.copernicus.eu/_  
  
**COPERNICUS DATA AND INFORMATION ACCESS SERVICES (DIAS).**  
Los DIAS son plataformas privadas que incluyen no sólo las imágenes Sentinel sino también imágenes de otras constelaciones, tanto públicas como privadas, datos y servicios Copernicus, algoritmos y otra información auxiliar.   
El objetivo de los DIAS es ofrecer un servicio Platform as a service o PaaS, donde los usuarios puedan desarrollar aplicaciones empleando datos y servicios Copernicus, sin necesidad de descargar las imágenes.  
_h*ttp*://www.creodias.eu/_  
_h*ttp*://www.mundiwebservices.com/_  
_h*ttp*://www.onda-dias.eu/_  
_h*ttp*://www.wekeo.eu/_  
  
**Mas cosas**  
  
- _Ortoimágenes Verdaderas del PNOA - 3D Tiles. __*https_://servicios3d.idee.es/pnoa-ma/json/tileset.json_  *_
- _Teselas 3D Ortofotos Verdaderas PNOA de 2025 __*https_://www.idee.es/csw-inspire-idee/srv/spa/catalog.search?#/metadata/spaign3DPNOAOV2025_  *_
- Especificación TileJSON para cargar las teselas del mapa directamente en clientes.  
- _Configuración TileJSON 3.0.0 __*https_://tms-ign-base.idee.es/1.0.0/IGNBaseSimplificado/metadata.json_  *_
- _GeoNetwork Api Documentation __*https_://www.idee.es/csw-inspire-idee/doc/api/index.html_  *_
  
**Alguna cosilla de mapas suelta**  

**Servidores NASA**  

- Como _punto de atención a tener en cuenta en este servidor WMS_, no es posible tener activado más de un layer de manera simultánea.  
- _WMS NASA: __*https_://neo.sci.gsfc.nasa.gov/wms/wms?_  *_
  
**Servidores NOAA**  
-Si buscas _datos meteorológicos_, NOAA te permite acceder a su servidor WMS para visualizar el panorama atmosférico en tiempo real a través del visible y el infrarrojo de onda corta y onda larga  
-W*MS NOAA: __*https*://nowcoast.noaa.gov/arcgis/services/nowcoast/sat\_meteo\_imagery\_time/MapServer/WMSServer?_  *_
  
**Servidores EOX**  
De*sde los servidores de EOX dispones de mapas base de OpenStreetMap, [_Modelos Digitales de Elevación_](http*://www.gisandbeers.com/descarga-alos-palsar-dem-alta-resolucion/), mallas y límites territoriales. 
Un*o de los datasets interesantes que podrás encontrar es el [_mosaico global de Sentinel libre de nubes_](http*://www.gisandbeers.com/sentinel-2-cloudless-imagenes-sentinel-libres-nubes/)y generado a partir de un conjunto de imágenes multitemporales durante 2017. 
En*tre las imágenes satélite a manejar dentro del servidor WMS podrás encontrar*:  

- Sentinel 2 Cloudless  
- Blue Marble  
- Black Marble  
_W*MS EOX_: __*https://tiles.maps.eox.at/wms?_ _WMTS EOX_: _https*://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml_  *_
  
**Servidores GEBCO**  
Si lo que buscas es información batimétrica y topográfica mundial, a través del _GEBCO_, están disponibles diversas capas del modelo batimétrico mundial acompañadas de modelos topográficos terrestres en diferentes tramas de simbología.  
_W*MS GEBCO: _*https*://www.gebco.net/data\_and\_products/gebco\_web\_services/web\_map\_service/mapserv_  *_
  
**Imágenes Landsat**  
La flota Landsat también cuenta con un mosaico de imágenes que pueden ser conectadas a través de servidores WMS sin necesidad de descargar las bandas individualmente. 
La plataforma _LandsatLook_ dispone de un servidor a través del cual acceder a dichas imágenes de manera continua y _desde el año 1972_.  
_W*MS Landsat: _*https*://landsatlook.usgs.gov/arcgis/services/LandsatLook/ImageServer/WMSServer?_  *_
  
**Imágenes MODIS**  
El WMS MODIS ofrece un repertorio bastante elevado de imágenes satélite y subproductos de teledetección basado en incendios, NDVI, productividad primaria, temperatura superficial o coberturas del suelo.  
_W*MS MODIS_: __*https*://lpdaacsvc.cr.usgs.gov/ogc/wms?_  *_
Un*arsenal de layers están disponibles a través del WMS de MODIS pudiendo identificar la siguiente nomenclatura, su descripción y la resolución temporal/espacial de cada producto que ofrece la conexión al servidor WMS*:  
_M*OD17A2H\_006_*: Productividad primaria bruta (GPP), imagen compuesta bajo 8 días, 500 metros.  
_M*OD15A2H\_006_*: Índice de Área Foliar (LAI), imagen compuesta bajo 8 días, 500 metros.  
_M*OD14A2\_006_*: Identificación de incendios, imagen compuesta bajo 8 días, 1.000 metros.  
_M*OD13Q1\_006_: Índice de Vegetación de Diferencia Normalizada ([_NDVI_](http*://www.gisandbeers.com/calculo-del-indice-ndvi/)), imagen compuesta bajo 16 días, 250 metros.  
_M*OD11A2\_006_*: Temperatura superficial terrestre (LST), imagen compuesta bajo 8 días, 1.000 metros.  
_M*OD44B\_006_: Porcentaje de Cobertura Arbórea ([_PTC_](http*://www.gisandbeers.com/mapa-forestal-densidad-cobertura-arborea/)), composición durante 1 año, 250 metros.  
_M*CD12Q1\_006_*: Usos del suelo (IGBP), composición durante 1 año, 500 metros.  
_M*OD09A1\_006_*: Imagen a color real (RGB 1,4,3), imagen compuesta bajo 8 días, 500 metros.  
  
Recuerda que, para identificar la descripción temática de cada producto, puedes incorporar su leyenda pinchando con el botón derecho de cada data set.  
  
**Modelo Digital de Elevación SRTM**  
Los Modelos Digitales de Elevación también están disponibles dentro de los servidores WMS pudiendo acceder a uno de los DEM más descargados. Puedes disponer del DEM SRTM estando disponible bajo diferentes estilos de color.  
_W*MS SRTM: http*://www.webservice-energy.org/mapserv/srtm_  
  
**Alaska Satellite Facility**  
Desde los servidores de ASF puedes acceder a productos satélite como el modelo Blue Marble, uno de los mapas más empleados que podrás incorporar como mapa base dentro de tus mapas temáticos.  
WM*S ASF: __*https*://mapserver-prod.asf.alaska.edu/wms/baselayers_  *_
  
Servidores Copernicus Dentro de los servidores de Copernicus encontrarás disponibles infinidad de capas temáticas de ámbito territorial europeo acompañadas de referencias de límites de países y mallas LAEA. 
Al*gunas de las capas temáticas disponibles para trabajar productos satélite las encontrarás en*: 
WM*S Modelo Digital de Elevación 25 m: _*https*://image.discomap.eea.europa.eu/arcgis/rest/services/Elevation/EUElev\_DEM\_V11/MapServer *_
WM*S mapa de pendientes: _*https*://image.discomap.eea.europa.eu/arcgis/services/Elevation/Slope/MapServer/WMSServer *_
WM*S Corine Land Cover 2018: _*https*://image.discomap.eea.europa.eu/arcgis/services/Corine/CLC2018\_WM/MapServer/WMSServer *_
WM*S Masas de agua: _*https*://image.discomap.eea.europa.eu/arcgis/services/DownloadLayers/HRL\_WAW\_2015\_DL/MapServer/WMSServer *_
WM*S Cobertura arbórea: _*https*://image.discomap.eea.europa.eu/arcgis/services/DownloadLayers/HRL\_TCD\_2015\_DL/MapServer/WMSServer  *_
  
**Servidores PNOA**  
Si estás trabajando en territorio español, dispones de servidores WMS específicos para los vuelos nacionales, tanto vuelos actuales como históricos. 
A través del servidor del IGN podrás acceder a las últimas coberturas de imágenes aéreas a color y con 25 cm de resolución o consultar imágenes históricas como el 
_[*vuelo Americano de 1956](http*://www.gisandbeers.com/descarga-imagenes-vuelo-americano-1956/)_ o los vuelos interministeriales de 1973.  
  
_W*MS vuelos actuales: http*://www.ign.es/wms-inspire/pnoa-ma?_  
_W*MTS vuelos actuales: http*://www.ign.es/wmts/pnoa-ma?request=GetCapabilities&service=WMTS_  
_W*MS vuelos históricos: http*://www.ign.es/wms/pnoa-historico?_  

**Basemaps**

| Nombre                  | Qué es        | Qué muestra                                                              | Desde zoom | Web oficial       |
| ----------------------- | ------------- | ------------------------------------------------------------------------ | ---------- | ----------------- |
| *_OpenStreetMap_        | Tesela        | Mapa general colaborativo*: calles, caminos, edificios, servicios        | Siempre    | openstreetmap.org |
| _Foto aérea PNOA_       | Tesela        | Ortofoto aérea de España                                                 | Siempre    | pnoa.ign.es       |
| _OpenTopoMap_           | Tesela        | Topográfico basado en OSM con curvas de nivel                            | Siempre    | opentopomap.org   |
| *_Topográfico IGN_      | Tesela        | Mapa topográfico oficial*: relieve, caminos, núcleos (MTN según el zoom) | Siempre    | ign.es            |
| *_Callejero gris IGN_   | Tesela (WMTS) | IGN Base en grises*: calles, carreteras, nombres                         | Siempre    | ign.es            |
| _Noche IGN_             | Tesela (WMTS) | El callejero gris con los colores invertidos por la app                  | Siempre    | ign.es            |
| _Relieve sombreado IGN_ | Tesela (WMTS) | Sombreado del terreno a partir del modelo digital de elevaciones         | Siempre    | idee.es           |
| _Mapa LiDAR_            | WMS           | Relieve muy detallado a partir de los vuelos LiDAR del PNOA              | Siempre    | idee.es           |
| _Negro_                 | App           | Fondo negro liso, sin datos                                              | Siempre    | —                 |


**Overlays**

| Nombre                          | Qué es              | Qué muestra                                                              | Desde zoom | Web oficial         |
| ------------------------------- | ------------------- | ------------------------------------------------------------------------ | ---------- | ------------------- |
| _Cuadrícula UTM_                | Core                | Líneas y etiquetas de la cuadrícula UTM                                  | 6          | —                   |
| _Callejero y referencias_       | Tesela transparente | Calles, nombres y límites (IGN Base Orto) para poner sobre la foto aérea | Siempre    | ign.es              |
| _Límites administrativos_       | WMS                 | Límites de municipios, provincias y comunidades                          | Siempre    | ign.es              |
| _Ríos y embalses_               | WMS                 | Red de ríos y masas de agua                                              | 6          | idee.es             |
| _Curvas de nivel_               | WMS                 | Curvas de nivel del modelo del terreno                                   | 12         | idee.es             |
| _Carreteras_                    | WMS                 | Tramos de la red de carreteras                                           | Siempre    | idee.es             |
| _Ferrocarril_                   | WMS                 | Tramos de la red ferroviaria                                             | Siempre    | idee.es             |
| _Senderos señalizados_          | Tesela transparente | Rutas de senderismo señalizadas (GR, PR, SL) sacadas de OSM              | Siempre    | waymarkedtrails.org |
| _Rutas BTT_                     | Tesela transparente | Rutas de BTT señalizadas sacadas de OSM                                  | Siempre    | waymarkedtrails.org |
| _Vías pecuarias_                | WMS                 | Red de vías pecuarias de 2024 (cañadas, cordeles, veredas)               | Siempre    | miteco.gob.es       |
| _Montes públicos_               | WMS                 | Montes de propiedad pública, edición de 2025                             | Siempre    | miteco.gob.es       |
| _Inundabilidad T100_            | WMS                 | Zonas inundables con periodo de retorno de 100 años                      | Siempre    | miteco.gob.es       |
| _Espacios naturales protegidos_ | WMS                 | Parques, reservas y otros espacios protegidos                            | Siempre    | miteco.gob.es       |
| _Red Natura 2000_               | WMS                 | Espacios de la Red Natura 2000 (ZEC y ZEPA)                              | Siempre    | miteco.gob.es       |

**Otros basemaps que me gustan**

|                                  |                                                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _OpenFreeMap Dark_               | Mundial                                                                                                                                                                                                                               |
|                                  | Un _mapa nocturno_ de verdad, con calles y rótulos diseñados para fondo oscuro. Usa datos de OSM. Su servicio público es gratuito, sin registro ni clave API. Al ser vectorial, en Leaflet se integra mediante _MapLibre GL Leaflet_. |
| _OpenFreeMap Dark personalizado_ | Puedes dejar solo costas, ríos y vías principales, quitar todos los rótulos y elegir el color de cada línea.                                                                                                                          |
|                                  | El servicio público es gratuito, admite uso comercial y funciona sin clave. En Leaflet se integra con MapLibre GL Leaflet y se mantiene la atribución.                                                                                |

**Cosas que no sabia sobre mapaas**

En cartografía, meter capas a ciegas sin saber qué representa cada color o qué datos reales hay detrás solo ensucia el mapa.

Para que tengas el control total de qué metes, cómo se llama exactamente cada capa y cuál es su leyenda oficial, los propios servicios WMS traen dentro "su manual de instrucciones" (un archivo XML llamado GetCapabilities).
Aquí tienes el método rápido para inspeccionar cualquier servicio antes de tocar una línea de código:

**1. Cómo leer las entrañas de un WMS (Capas y Leyendas)
**
Cuando encuentres una URL de un servicio WMS, si le añades al final ?SERVICE=WMS&REQUEST=GetCapabilities y la abres en tu navegador, te mostrará un archivo de texto con todo lo que contiene ese servidor. Solo tienes que buscar (Ctrl + F) estas etiquetas:
<Layer> y <Name>: Es el nombre técnico exacto de la capa (el que luego usarás). Justo debajo suele venir <Title> y <Abstract>, que te explican en español qué dibuja exactamente esa capa.
<LegendURL>: ¡La joya! Casi todos los servicios oficiales incluyen aquí un enlace directo (OnlineResource) a una imagen PNG con la leyenda oficial (qué significa cada color, grosor de línea o símbolo). Puedes abrir ese enlace en otra pestaña y guardar la imagen de la leyenda para tu documentación.


**busca GeoJSON o WMS**
WMS (o WMTS): Son imágenes transparentes que se ponen encima de tu mapa (como las rayas del Catastro o las carreteras del IGN).
GeoJSON (o Overpass): Son puntos y líneas de datos (como gasolineras, hospitales o incidencias).

Si activas toda la capa Transporte del IGN, te pinta hasta los senderos de cabras y parece una telaraña. Para ver solo autovías y carreteras principales, pide el WMS de Redes de Transporte del IGN filtrando solo la capa de carreteras principales:
URL base del servicio WMS: _*https://ign.es?*_
Nombre de la capa (LAYERS) que debes poner en tu código: TN.RoadTransportNetwork.RoadLink (en el estilo por defecto, a zooms medios/alejados, prioriza las vías de gran capacidad como autovías y nacionales).

**Truco visual sin código: QGIS**
Si alguna vez quieres ver cómo queda un WMS, consultar su leyenda y hacer clic encima de una línea para ver qué datos tiene antes de decidir si lo metes en tu aplicación, descárgate QGIS (es gratuito y estándar en cartografía). Te permite pegar cualquier URL de estas, ver la leyenda en el panel lateral y probar combinaciones de capas en segundos.

**Catastro (Parcelario)**
URL del servicio: 
_*https://meh.es*_
Qué contiene:
 PARCELA: Solo el contorno (línea) de las fincas y parcelas.
 SUBPARCE: Subparcelas de cultivo (útil en campo para saber qué hay plantado o si es terreno baldío).
 CONSTRU: La huella de los edificios y naves.
 Catastro: Todo junto (textos, números de policía, calles, parcelas).
Leyenda oficial: La propia Dirección General del Catastro publica su simbología en su guía de servicios WMS del Catastro, pero en resumen: líneas verdes/grises marcan límites de parcela y en zonas urbanas aparecen las masas y números de manzana.

**Redes de Transporte del IGN (Para aislar carreteras sin "telarañas")**
URL del servicio: 
_*https://ign.es*_
Capas principales:
 TN.RoadTransportNetwork.RoadLink: Red viaria (autovías, carreteras nacionales, autonómicas y locales). A zooms alejados filtra las secundarias para no saturar.
 TN.RailTransportNetwork.RailwayLink: Vías de ferrocarril (muy útiles como referencia visual inequívoca en el terreno).
Cómo sacar su leyenda exacta: Si pides una imagen GetLegendGraphic al servidor del IGN con esta URL en tu navegador, te descarga directamente el dibujito de cada color de carretera:
_*https://ign.es*_

**Vías Pecuarias y Montes Públicos de Andalucía (REDIAM - Junta de Andalucía)**
(Muy útil para tu zona en Almería si sales de carretera)
Directorio oficial: Catálogo de servicios WMS de la REDIAM.
Qué buscar ahí: El servicio de Vías Pecuarias (te diferencia con colores si un camino es Cañada Real, Cordel, Vereda o Colada, además de indicar si está deslindado o no) y el de Montes Públicos de Andalucía (para saber qué terreno es público y cuál es coto o finca privada).

**Directorio de Servicios WMS del IGN (España)**: Aquí tienes el listado oficial de URLs de ortofotos, mapas base, transportes, hidrografía y relieve.
**Catálogo de Servicios de la IDEE** (Infraestructura de Datos Espaciales de España): Es el directorio nacional donde puedes filtrar por WMS o WMTS y copiar directamente el enlace de cada capa (tráfico, carreteras, medio ambiente, puertos, etc.).

**Enlaces y prueba real de OpenStreetMap - Overpass API (Sin API Key)**
Overpass no es una web con botones, es un motor al que le envías una frase por URL y te devuelve los puntos exactos.

1. Para probarlo visualmente ahora mismo en tu navegador: Entra en Overpass Turbo. Es el laboratorio visual gratuito. Dale arriba a "Asistente", escribe gasolinera o hospital y dale a "Construir y ejecutar consulta". Te los pintará en el mapa al segundo.
2. El enlace directo (API) para meter en tu código React (sin registro):
Si haces un fetch() en JavaScript a esta URL exacta, te devuelve en JSON todas las gasolineras en un radio de 5 km alrededor de tus coordenadas en Huércal de Almería (36.8861, -2.4726):text
_*https://overpass-api.de/api/interpreter?data=[out:json];node[around:5000,36.8861,-2.4726]("amenity"="fuel");out;*_

Usa el código con precaución. (Si cambias "fuel" por "hospital", "pharmacy" o "police", te devuelve esos puntos al instante).
