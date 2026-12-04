# Colores de la interfaz: repaso del frontend

<time data-ts="&quot;2026-12-03&quot;" data-chip=date class=ldoc-chip data-atom=date datetime=2026-12-03>3 dic 2026</time> · @Angie

## Resumen

Casi todo el frontend usa tokens semánticos de `tokens.css`, pero hay cinco incoherencias que rompen la regla común de estados y unos 15 colores escritos a mano. Revisado el código de `src` en local el 03-12; no he cambiado nada.

**Incoherencias que propongo revisar**

- **Seleccionado**:
    - Fondo `--color-selected` (gris; Calculadora, Mapa, Plano, Cuaderno, Registro, Marcadores)
    - Borde/contorno rojo `--color-selection-border` (Nota rápida, bloques del Cuaderno, pines)
    - Fondo de campo con borde (solo el día del Calendario).

Eliminar->  2. **Franja lateral roja** al seleccionar: queda en las filas de la lista Pines de Pizarra/Plano y en las entradas de Registro (`inset 1px 0`). Elementos e Información ya no la llevan.

- **Hover distinto según el control**:
    - botones con borde rojo y superficie clara
    - Select con borde `--color-text-secondary` (no rojo)
    - Checkbox solo borde rojo
Hoover de brillo
    - menú principal con brillo de texto blanco
Hoover texto gris/blanco
    - botones de cabecera y 24/12 del Reloj solo cambian el color del texto

- **Paleta directa en vez de token semántico**: 
    - Popover usa `--palette-gray-750` y `--palette-gray-900`
    - cabecera principal `--palette-black-alpha-45`
    - Nota rápida `--palette-black-alpha-35`
    - dibujo `--palette-yellow`.

**Colores escritos a mano**
