# Seguridad

Angie Dashboard es una app personal sin backend: los datos viven en el navegador (IndexedDB y almacenamiento local) y en los archivos UIBoard que guarda el usuario. Las conexiones externas son cartografía, búsqueda y servicios públicos de capas. Se mantiene la última versión publicada.

## Comunicar una vulnerabilidad

Usa el aviso privado de GitHub del repositorio: pestaña **Security → Advisories → Report a vulnerability**. El informe queda visible solo para Angie y quien lo envía. Funciona en repositorios públicos con *Private vulnerability reporting* activado en *Settings → Advanced Security*.

Incluye fecha, versión o revisión, navegador y sistema, pasos mínimos con datos ficticios, resultado esperado y observado e impacto. Deja fuera credenciales, datos personales y datos operativos reales.

## Dependencias

1. Revisa el estado con `npm audit` (árbol completo) y `npm audit --omit=dev` (lo que llega a la app publicada).
2. Para cada aviso, comprueba qué paquete lo trae, quién lo consume y si afecta a la app servida o solo a herramientas de desarrollo.
3. Corrige la causa (actualizar, sustituir o mitigar) con el visto bueno de Angie, y valida según [Operaciones](docs/OPERATIONS.md#validación).

Los overrides temporales y su revisión están en [Arquitectura](docs/architecture.md#overrides-temporales-de-herramientas). Las cabeceras HTTP del servidor incluido, en [Políticas HTTP](docs/architecture.md#políticas-http-del-servidor-estático).
