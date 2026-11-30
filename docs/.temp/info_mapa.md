

- **Mapas visuales (Tiles):**
    - Si solo necesitas mostrar el mapa de fondo, te recomiendo usar librerías ligeras como **Leaflet** o **MapLibre GL JS** (en web), o **MapLibre Native / osmdroid** (en móvil). No descargues directamente los *tiles* desde los servidores gratuitos de OSM en apps con tráfico real (tienen límites estrictos); usa proveedores de *vector tiles* como MapTiler, Protomaps o Stadia Maps.
- **Búsqueda de sitios y direcciones (Geocoding):**
    - Usa la API de **Nominatim** para convertir direcciones en coordenadas (o viceversa). Si tu app tiene muchos usuarios, conviene alojar tu propia instancia o usar servicios basados en OSM como Photon o Pelias.
- **Datos concretos o puntos de interés (POIs):**
    - Usa **Overpass API** para pedir datos en tiempo real en formato JSON o GeoJSON (por ejemplo, "farmacias en un radio de 1 km"). Si los datos no cambian a diario, es mejor descargar un archivo `.geojson` previamente y servirlo desde tu propio *backend* para que la app cargue más rápido.
- **Cálculo de rutas (Routing):**
    - Integra motores como **OSRM**, **Valhalla** o **GraphHopper** para trazar caminos a pie, en bici o en coche.

1. Cargar los datos en Leaflet (GeoJSON)
    • Si ya descargaste los puntos o polígonos desde Overpass Turbo en formato `.geojson`, puedes cargarlos directamente en tu mapa sin depender de llamadas externas constantes.
2. Consultas dinámicas (Opcional)
    • Si necesitas buscar sitios en tiempo real según dónde mueva el mapa el usuario, consulta la Overpass API desde JavaScript usando fetch hacia https://overpass-api.de pasando una consulta filtrada por el área visible (map.getBounds()). Hazlo solo al detener el movimiento del mapa (moveend) y con un debounce para evitar bloqueos por exceso de peticiones.
3. Claves para tu PWA
    • Modo offline: Añade tu archivo .geojson a la lista de recursos precacheados de tu Service Worker (o usa Workbox). Los tiles del mapa ocupan mucho espacio, así que limita el caché de tiles a las zonas que el usuario realmente visite.
    • Rendimiento: Si tu archivo GeoJSON supera los 2–3 MB o tiene miles de puntos, usa el plugin Leaflet.markercluster para agrupar marcadores y evitar que el navegador móvil se ralentice.

### **Servidores NASA**

Como **punto de atención a tener en cuenta en este servidor WMS**, no es posible tener activado más de un layer de manera simultánea.
WMS NASA: **https://neo.sci.gsfc.nasa.gov/wms/wms?**

### **Servidores NOAA**

Si buscas **datos meteorológicos**, NOAA te permite acceder a su servidor WMS para visualizar el panorama atmosférico en tiempo real a través del visible y el infrarrojo de onda corta y onda larga
WMS NOAA: **https://nowcoast.noaa.gov/arcgis/services/nowcoast/sat\_meteo\_imagery\_time/MapServer/WMSServer?**

### **Servidores EOX**

Desde los servidores de EOX dispones de mapas base de OpenStreetMap, [**Modelos Digitales de Elevación**](http://www.gisandbeers.com/descarga-alos-palsar-dem-alta-resolucion/), mallas y límites territoriales. Uno de los datasets interesantes que podrás encontrar es el [**mosaico global de Sentinel libre de nubes**](http://www.gisandbeers.com/sentinel-2-cloudless-imagenes-sentinel-libres-nubes/)y generado a partir de un conjunto de imágenes multitemporales durante 2017. Entre las imágenes satélite a manejar dentro del servidor WMS podrás encontrar:

- Sentinel 2 Cloudless
- Blue Marble
- Black Marble

**WMS EOX**: **https://tiles.maps.eox.at/wms?**
**WMTS EOX**: **https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml**

### **Servidores GEBCO**

Si lo que buscas es información batimétrica y topográfica mundial, a través del **GEBCO**, están disponibles diversas capas del modelo batimétrico mundial acompañadas de modelos topográficos terrestres en diferentes tramas de simbología.
**WMS GEBCO: https://www.gebco.net/data\_and\_products/gebco\_web\_services/web\_map\_service/mapserv**

### **Imágenes Landsat**

La flota Landsat también cuenta con un mosaico de imágenes que pueden ser conectadas a través de servidores WMS sin necesidad de descargar las bandas individualmente. La plataforma **LandsatLook** dispone de un servidor a través del cual acceder a dichas imágenes de manera continua y **desde el año 1972**.
**WMS Landsat: https://landsatlook.usgs.gov/arcgis/services/LandsatLook/ImageServer/WMSServer?**

### **Imágenes MODIS**

El WMS MODIS ofrece un repertorio bastante elevado de imágenes satélite y subproductos de teledetección basado en incendios, NDVI, productividad primaria, temperatura superficial o coberturas del suelo.
**WMS MODIS**: **https://lpdaacsvc.cr.usgs.gov/ogc/wms?**
Un arsenal de layers están disponibles a través del WMS de MODIS pudiendo identificar la siguiente nomenclatura, su descripción y la resolución temporal/espacial de cada producto que ofrece la conexión al servidor WMS:

- **MOD17A2H\_006**: Productividad primaria bruta (GPP), imagen compuesta bajo 8 días, 500 metros.
- **MOD15A2H\_006**: Índice de Área Foliar (LAI), imagen compuesta bajo 8 días, 500 metros.
- **MOD14A2\_006**: Identificación de incendios, imagen compuesta bajo 8 días, 1.000 metros.
- **MOD13Q1\_006**: Índice de Vegetación de Diferencia Normalizada ([**NDVI**](http://www.gisandbeers.com/calculo-del-indice-ndvi/)), imagen compuesta bajo 16 días, 250 metros.
- **MOD11A2\_006**: Temperatura superficial terrestre (LST), imagen compuesta bajo 8 días, 1.000 metros.
- **MOD44B\_006**: Porcentaje de Cobertura Arbórea ([**PTC**](http://www.gisandbeers.com/mapa-forestal-densidad-cobertura-arborea/)), composición durante 1 año, 250 metros.
- **MCD12Q1\_006**: Usos del suelo (IGBP), composición durante 1 año, 500 metros.
- **MOD09A1\_006**: Imagen a color real (RGB 1,4,3), imagen compuesta bajo 8 días, 500 metros.

Recuerda que, para identificar la descripción temática de cada producto, puedes incorporar su leyenda pinchando con el botón derecho de cada data set.

### **Modelo Digital de Elevación SRTM**

Los Modelos Digitales de Elevación también están disponibles dentro de los servidores WMS pudiendo acceder a uno de los DEM más descargados. Puedes disponer del DEM SRTM estando disponible bajo diferentes estilos de color.
**WMS SRTM: http://www.webservice-energy.org/mapserv/srtm**

### **Alaska Satellite Facility**

Desde los servidores de ASF puedes acceder a productos satélite como el modelo Blue Marble, uno de los mapas más empleados que podrás incorporar como mapa base dentro de tus mapas temáticos.

WMS ASF: **https://mapserver-prod.asf.alaska.edu/wms/baselayers**

Servidores Copernicus Dentro de los servidores de Copernicus encontrarás disponibles infinidad de capas temáticas de ámbito territorial europeo acompañadas de referencias de límites de países y mallas LAEA. Algunas de las capas temáticas disponibles para trabajar productos satélite las encontrarás en: WMS Modelo Digital de Elevación 25 m: https://image.discomap.eea.europa.eu/arcgis/rest/services/Elevation/EUElev\_DEM\_V11/MapServer WMS mapa de pendientes: https://image.discomap.eea.europa.eu/arcgis/services/Elevation/Slope/MapServer/WMSServer WMS Corine Land Cover 2018: https://image.discomap.eea.europa.eu/arcgis/services/Corine/CLC2018\_WM/MapServer/WMSServer WMS Masas de agua: https://image.discomap.eea.europa.eu/arcgis/services/DownloadLayers/HRL\_WAW\_2015\_DL/MapServer/WMSServer WMS Cobertura arbórea: https://image.discomap.eea.europa.eu/arcgis/services/DownloadLayers/HRL\_TCD\_2015\_DL/MapServer/WMSServer

### **Servidores PNOA**

Si estás trabajando en territorio español, dispones de servidores WMS específicos para los vuelos nacionales, tanto vuelos actuales como históricos. A través del servidor del IGN podrás acceder a las últimas coberturas de imágenes aéreas a color y con 25 cm de resolución o consultar imágenes históricas como el **[vuelo Americano de 1956](http://www.gisandbeers.com/descarga-imagenes-vuelo-americano-1956/)** o los vuelos interministeriales de 1973.

**WMS vuelos actuales: http://www.ign.es/wms-inspire/pnoa-ma?**
**WMTS vuelos actuales: http://www.ign.es/wmts/pnoa-ma?request=GetCapabilities&service=WMTS**
**WMS vuelos históricos: http://www.ign.es/wms/pnoa-historico?**
