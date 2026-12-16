# Angie Dashboard

PWA personal para DRP, escritorio con ventanas modulares (Pizarra, Mapa, Plano operativo, listas, Reloj, Informes…) que se guarda en un documento UIBoard. La desarrolla Angie con ayuda de agentes; trabaja en español de España y decide paso a paso.

## Dónde está cada cosa

| Tema                                                             | Archivo                                      |
| ---------------------------------------------------------------- | -------------------------------------------- |
| Datos, contratos, persistencia y propietarios del código         | [docs/architecture.md](docs/architecture.md) |
| Medidas, colores, tipografía y estados comunes de la interfaz    | [docs/design.md](docs/design.md)             |
| Validar, comprobar a mano, servir, publicar y resolver problemas | [docs/OPERATIONS.md](docs/OPERATIONS.md)     |
| Scripts de diagnóstico y auditoría                               | [docs/guia_scripts.md](docs/guia_scripts.md) |
| Seguridad y dependencias                                         | [SECURITY.md](SECURITY.md)                   |

Cada tema vive en un solo archivo y los demás enlazan a él. En los largos, busca el encabezado y lee solo esa sección. Los informes de auditoría van a `output/` y los archivos de trabajo, copias y borradores a `docs/.temp/`.

### Archivos de trabajo (`docs/.temp/`, fuera de Git)

- `docs/.temp/estado.md`: estado actual del proyecto (hecho, pendiente de probar, pendiente de decidir). Léelo al empezar una sesión y actualízalo al terminar un encargo.
- `docs/.temp/checklist.md`: la única lista viva de lo que Angie tiene que probar. Lo nuevo entra ahí, en su formato; no crees checklists sueltos. Angie marca [👍] lo que va bien y escribe debajo lo que falla: esas notas son hallazgos por resolver aunque el punto esté marcado.
- Planteamientos y propuestas largas también van en `docs/.temp/` (por ejemplo `planteamiento_gpx_enrutado.md`).

## Entorno

- Copia de trabajo de Angie: Windows con PowerShell, Node.js 24.12.0 y npm 11.6.2.
- Angie gestiona Git. Trabaja directamente sobre el árbol local, que puede tener cambios suyos sin confirmar; respétalos.
- Si trabajas desde otro sistema (por ejemplo, una máquina Linux en la nube), compila en una copia aparte con `npm ci`: los `node_modules` de la copia local son de Windows.
- Consulta `package.json` antes de importar. Para añadir o actualizar una librería, propónla con su motivo y la alternativa sin ella; con el visto bueno, instala desde la raíz y deja el lock coherente.
- `public/assets` guarda los recursos originales: crea las variantes como archivos nuevos.

## Cómo trabajar

### Antes de editar

1. Localiza el propietario en [Capas y propietarios](docs/architecture.md#capas-y-propietarios) y sigue componente → consumidores → datos.
2. Contrasta la petición con contratos, casos borde, rendimiento, reutilización y deuda técnica. Si ves un problema, explica dónde está, qué consecuencia tiene y qué alternativa recomiendas.
3. Decide tú los detalles que no cambian el resultado ni el alcance, y menciónalos al entregar. Cuando una decisión cambie el resultado, amplíe el alcance o admita varias lecturas, pregunta con opciones y una recomendación, y avanza mientras en lo independiente.
4. En tareas complejas, propón un plan breve por pasos y espera el visto bueno de Angie antes de escribir código.

### Al editar

- Conserva los parámetros y comportamientos existentes salvo los que cambia la petición.
- Mantén las convenciones del área y reutiliza la base compartida: `src/components/ui`, tokens y CSS existentes.
- Al sustituir una implementación, retira el código que quede sin uso.
- Antes de sobrescribir o reestructurar un archivo importante (documentación, módulos enteros), guarda una copia en `docs/.temp/copia_<tema>/`.
- Los planes y análisis van en el chat; en el repositorio queda solo lo pedido.
- Cuando el código no confirme una decisión documentada, márcala «Pendiente» en su documento.
- Las decisiones anteriores se pueden revisar: si una regla o un contrato frena una solución mejor en rendimiento o funcionamiento, propón el cambio con su motivo.

### Interfaz

- [docs/design.md](docs/design.md) es la referencia común y la app actual el ejemplo. Al cambiar una medida o regla común, actualiza design.md en el mismo cambio.
- Usa los tokens de `src/styles/tokens.css` para colores, medidas y radios. Si falta uno para un uso nuevo, propónlo y añádelo allí.
- Antes de crear un estilo o componente, busca uno existente que sirva; si hace falta uno nuevo, propónlo.
- Una tarea funcional conserva la apariencia; una tarea visual aplica lo acordado. Para cambios visuales grandes, enseña capturas antes de darlos por hechos.
- Campos, sliders e iconos tienen tamaño fijo y siempre visible: la interfaz no se mueve ni salta al interactuar.
- Los controles de Configuración surten efecto en tiempo real (salvo los avisos); Guardar los persiste.
- Etiquetas breves y directas; el tooltip dice solo la función. Añade textos de ayuda si se piden y recomiéndalos cuando mejoren la claridad.
- Cuando Angie pide «sin X», aplícalo como regla estricta: cero X.
- Corrige directamente los ajustes menores evidentes (unos px, desbordes detectados al probar) y avisa después.

## Comprobar y entregar

1. Pasa `npm run check` (lint y build; el build comprueba tipos y regenera el catálogo de avisos). Si tocas los scripts de auditoría, pasa también `npm run test:audit`; si tocas la geometría de Pizarra y Plano (figuras, puntos unidos, circunferencia, pines, zoom, regla), pasa `npm run test:geometry`.
2. Relee los archivos afectados y revisa el resultado. Todo cambio respeta los [límites de entrada](docs/architecture.md#límites-de-entrada-y-procesamiento).
3. No hay pruebas automáticas de interfaz: Angie valida a mano. Pídele la prueba en el momento, en pocas líneas y paso a paso, eligiendo el área en la [comprobación manual](docs/OPERATIONS.md#comprobación-manual).
4. Respuesta final breve: qué has hecho, archivos modificados (enlazados), comprobaciones hechas y qué queda pendiente o debe probar Angie. Las comprobaciones rutinarias sin incidencias se resumen en una línea.

- Al depurar, imprime solo el error mínimo que identifica la línea que falla, sin volcar datos pesados ni el DOM completo.
- Las auditorías completas del proyecto se hacen cuando Angie las pide; usa [la guía de scripts](docs/guia_scripts.md).
- En revisiones, cada hallazgo lleva ubicación, consecuencia, evidencia y propuesta; distingue hechos comprobados de hipótesis y corrige dentro del alcance acordado.
- Si cambias documentación, comprueba que sus enlaces siguen funcionando.

## Git y publicación

- Ramas, commits, push, PR y publicación los hace Angie o se hacen cuando él los pide.
- Cuando se pidan: ramas en minúsculas con guiones y prefijo (`feat/`, `fix/`, `refactor/`) y mensajes que describan el cambio funcional. Para publicar, sigue [Publicar, actualizar o revertir](docs/OPERATIONS.md#publicar-actualizar-o-revertir).
