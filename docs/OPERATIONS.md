# Operaciones

## Validación

Desde la raíz, con las dependencias instaladas según [README.md](../README.md):

```powershell
npm run check
```

`check` ejecuta `lint` y `build`; el build comprueba tipos, regenera el catálogo de avisos y genera `dist/`. Para revisar solo tipos, `npm run typecheck`. Los demás comandos están en [la guía de scripts](guia_scripts.md).

### Comprobación manual

No hay pruebas automáticas de interfaz. Elige las áreas del cambio y sus consumidores, y pide a Angie pasos concretos con datos ficticios. Antes de publicar, recorre las áreas afectadas desde la última publicación. Los contratos están en [Arquitectura](architecture.md) y las medidas en [Diseño](design.md).

| Área | Qué comprobar |
| --- | --- |
| Documento y archivo | Crear, editar, guardar y reabrir un UIBoard: módulos abiertos, dibujos, pines, notas y marcadores vuelven igual. Cancelar el selector, descarga y archivo modificado fuera. |
| Recuperación local | Recargar tras guardar; con otra pestaña abierta, el conflicto se avisa y se recupera con una acción explícita. |
| Ventanas y gestos | Abrir, mover, redimensionar, plegar, recoger, ordenar y cerrar/reabrir; soltar fuera del escritorio; ratón y táctil; distintos zooms. |
| Pizarra y Plano | Herramientas de dibujo, selección múltiple, marco con tiradores, m/px, malla, pines y notas; menú contextual. |
| Mapa y capas | Fondos, temas y opacidad, búsqueda, créditos, marcadores, Coordenadas. |
| Módulos de listas | Elementos, Dotaciones, Información, Operativo y Registro: altas, estados, edición y crecimiento de la ventana. |
| Reloj y temporizadores | Iniciar, pausar, poner a cero, alarma y su apagado; recarga, segundo plano y dos pestañas. |
| Configuración | Cada control surte efecto al momento; Guardar persiste, Cerrar con cambios avisa, Restablecer. |
| Vistas y arranque | Arranque normal y F5 con recuperación; guardar y recuperar vistas del escritorio. |
| Avisos | Filtros por texto y nivel, acciones requeridas, historial tras recargar. |
| Informes | Selección, vista previa, HTML e impresión/PDF con la fuente local. |
| GPX | `npm run test:gpx` (lector y batería real). A mano: cargar recorridos pequeños y grandes, PK y perfil, encuadre, cancelar, exportar (original y sin horas); cruce del antimeridiano. |
| Límites de entrada | Valor justo por debajo, exacto y por encima; un rechazo conserva el contenido anterior. |
| PWA | Primera carga, instalación, reapertura sin red y actualización. |

Para simular fallos, cambiar la hora o los permisos, usa un perfil de navegador de prueba y restáuralo al terminar.

## Abrir la app en la tablet

Con la tablet en la misma red que el PC:

```powershell
npm run dev:tablet
```

Abre en la tablet la dirección `https://…:5174` que muestra el comando y acepta el aviso de certificado. `npm run dev` no sirve para la tablet: habla HTTP y el navegador bloquea funciones que la app necesita fuera de `localhost`. Los dos comandos pueden estar abiertos a la vez.

El certificado es propio de este PC, se guarda en `.vite/https/` (fuera de Git) y se reutiliza; se renueva solo si caduca o cambia la IP, y entonces la tablet repite el aviso. Los datos guardados en el navegador van ligados a la dirección: si cambia la IP, los anteriores no aparecen en la nueva. Para crearlo usa el OpenSSL incluido en Git para Windows.

## Servidor Node incluido

Con `dist/` compilado, `npm start` sirve la app en [http://127.0.0.1:4180](http://127.0.0.1:4180); Ctrl+C lo detiene. Necesita `package.json`, `server/` y `dist/`.

| Variable | Valor inicial | Uso |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Interfaz de escucha. |
| `PORT` | `4180` | Entero de 1 a 65535, o `0` para que el sistema elija uno libre. |

En PowerShell: `$env:PORT = '5180'` antes de iniciar. Los datos del navegador van ligados a la dirección con su puerto: en otro puerto la app sale vacía y los datos siguen en el original. El servidor habla HTTP; el alojamiento público aporta HTTPS. `npm run check:server` comprueba sus cabeceras y rutas.

## Publicar, actualizar o revertir

El alojamiento actual es Netlify: proyecto [angie-dashboard](https://app.netlify.com/projects/angie-dashboard), dirección [angie-dashboard.netlify.app](https://angie-dashboard.netlify.app/). Si cambia de alojamiento, actualiza esta sección. Publica cuando Angie lo pida.

1. Valida con `npm run check` y conserva el `dist/` resultante.
2. En Netlify, comprueba rama de producción, comando `npm run build`, carpeta `dist` y versión de Node.
3. Publica por Git (push a la rama de producción) o arrastrando el contenido completo de `dist/`. Confirma el deploy en la dirección principal.
4. Comprueba los flujos afectados y la PWA, y añade una entrada a [CHANGELOG.md](../CHANGELOG.md): fecha, versión, revisión, ID de deploy y qué se validó.

Para revertir, abre el deploy anterior correcto en Netlify y usa **Publish deploy** (reutiliza ese artefacto; **Retry deploy** reconstruye y puede dar otro). Revertir el código conserva los datos del usuario, que viven en su navegador y en sus archivos.

Para pasar un equipo a la versión publicada, pulsa **Archivo › Actualizar**; recargar no basta. Al pie de ese menú está la versión: fecha y hora de compilación del deploy, distinta en cada uno. Las versiones anteriores al 29-12-2026 no tienen el botón: cierra todas las ventanas de la app y vuelve a abrirla.

## Resolución de problemas

| Síntoma | Acción |
| --- | --- |
| Instalación o comprobación fallida | Anota el primer error (archivo y línea) y las versiones; contrasta `package.json` y el lock antes de tocar dependencias. |
| Falta el build | `npm run build` y después `npm start`. |
| Puerto ocupado | Otro `PORT` para la compilación o `npm run dev -- --port 5174` en desarrollo. |
| Puerto reservado (`EACCES`) | Comprueba con `netsh interface ipv4 show excludedportrange protocol=tcp` si el puerto cae en un intervalo reservado, y con `netsh interface ipv4 show dynamicport tcp` si el rango dinámico empieza por debajo de 49152, que es lo normal. Si empieza por debajo, ejecuta en PowerShell como administrador `netsh int ipv4 set dynamicport tcp start=49152 num=16384` y elige **Reiniciar** (Apagar no basta con el inicio rápido activado). |
| `ERR_SSL_PROTOCOL_ERROR` en la tablet | El servidor de ese puerto habla HTTP: usa `npm run dev:tablet` y [su dirección](#abrir-la-app-en-la-tablet). |
| Descarga iniciada | Comprueba que el archivo llegó antes de cerrar. |
| Copia local no disponible o en conflicto | Guarda la sesión en archivo y usa la recuperación del centro de avisos. |
| Módulo fallido | Reintenta; antes de recargar, guarda los datos. En un fallo global usa «Descargar copia recuperable». |
| Cartografía ausente | Comprueba conexión, servicio externo y avisos de Mapa o Plano. |
| Versión anterior tras publicar | **Archivo › Actualizar**. Si falla, cierra todas las ventanas de la app y vuelve a abrirla. |

Para investigar más, reúne pasos reproducibles con datos ficticios y el mensaje mínimo; los diagnósticos por área están en [la guía de scripts](guia_scripts.md).
