# CYD Studio

**Editor visual de librojuegos para [Choose Your Destiny](https://github.com/cronomantic/ChooseYourDestiny)**,
el motor de aventuras de texto para ZX Spectrum creado por [Cronomantic](https://github.com/cronomantic).

Dibuja tu historia como un grafo de escenas, pruébala en un simulador de Spectrum y exporta el
`.cyd` listo para el compilador `cydc`.

Versión actual: **2.1.0**.

---

## Qué es

CYD Studio es una página web hecha solo con HTML, CSS y JavaScript, sin dependencias, sin
Node y sin compilar nada. Se abre en el navegador y funciona también sin conexión.

- **Grafo de escenas.** Cada escena es una tarjeta, y cada opción, una línea de color hacia su
  destino. Los enlaces rotos se ven en rojo.
- **Editor de escena.** Texto con la sintaxis real de CYD (`[[ … ]]`, comentarios `/* … */`),
  colores, fragmentos listos para insertar y autocompletado.
- **Simulador de Spectrum.** Ejecuta el mismo código que se exporta, sobre una pantalla de
  256×192 con la fuente del motor, FLASH/BRIGHT, imágenes `.scr` y menús de opciones.
- **Validación.** Detecta enlaces rotos, escenas sin salida y otros problemas antes de compilar.
- **Chuleta CYD.** Todos los comandos del motor con ejemplos que se pueden copiar.
- **Imágenes.** Gestor de pantallas `.scr` (convierte PNG/JPG) para usar con `PICTURE n`.
- **Compilar.** Genera el proyecto `.zip` con el `.cyd`, `cyd_project.ini`, `IMAGES/` y los
  scripts de compilación.
- **Autoguardado** en el navegador, y proyecto completo en `.json` para seguir otro día.
- **Funciona en el móvil.** Se ve un panel cada vez, el grafo se maneja con el dedo y se amplía
  pellizcando.

## Cómo usarlo

### Abrirlo

Haz doble clic en `index.html`. Funciona en Firefox, Chrome y Edge, abriendo el fichero
directamente.

Si prefieres un servidor local (no hace falta):

```sh
python3 -m http.server 8000
# y abre http://localhost:8000
```

También se puede publicar tal cual con GitHub Pages.

### Crear un librojuego

1. Pulsa **▢ Nuevo** para empezar de cero, o **▣ Ejemplo** para cargar una aventura de muestra.
2. Pulsa **+ Escena**, o haz doble clic en el fondo del grafo, para crear escenas.
3. Selecciona una escena y escribe su texto en el editor del panel derecho. Ponle una etiqueta
   (`#Nombre`) para poder enlazarla.
4. Añade opciones y enlázalas:
   - escribe la etiqueta de destino en la opción, o
   - arrastra el círculo de color de la opción hasta otra tarjeta.
   Si lo sueltas en el vacío, se crea una escena nueva ya enlazada.
5. Pulsa **▶ Probar desde aquí** o **▶ Ejecutar** en el simulador para jugarla.
6. Revisa la pestaña **✎ Validación** hasta que no quede ningún error.

### Manejo del grafo

| Acción | Ratón / teclado | Móvil |
|---|---|---|
| Mover el lienzo | arrastrar el fondo, trackpad | arrastrar con un dedo |
| Zoom | rueda, Ctrl+rueda, botones + / − | pellizcar con dos dedos |
| Encajar todo | botón ⤢ | botón ⤢ |
| Reordenar | ⌗ Organizar | ⌗ Organizar |
| Borrar / duplicar escena | Supr / Ctrl+D | botones del editor de escena |
| Deshacer / rehacer | Ctrl+Z / Ctrl+Y | ↶ ↷ (menú ☰) |

En el móvil, la barra inferior cambia entre **◈ Grafo**, **✎ Escena** y **⚒ Herramientas**.

### Guardar y exportar

- **⇩ Guardar .json**: guarda el proyecto completo (escenas, posiciones e imágenes) para
  seguir editándolo. Se abre con **⇪ Cargar**.
- **⇩ Export .cyd**: descarga el fuente para el compilador. Si el proyecto tiene imágenes,
  descarga un `.zip` con la carpeta `IMAGES/`.
- **⇪ Cargar** también abre ficheros `.cyd` existentes, incluidos los ejemplos oficiales.

El proyecto se autoguarda en el navegador. Si cierras la pestaña, lo encontrarás tal como lo
dejaste. Para no perder nada, guarda de vez en cuando el `.json`.

### Compilar el juego

Hace falta [Choose Your Destiny](https://github.com/cronomantic/ChooseYourDestiny/releases).

- **CYD 1.7 o posterior:**
  1. En la pestaña **⚙ Compilar**, pulsa **⇩ Proyecto .zip**.
  2. Descomprímelo junto a la carpeta `ChooseYourDestiny`.
  3. Ejecuta `compilar.sh` (Linux/macOS) o `compilar.cmd` (Windows).
  4. Obtendrás un `.TAP` o un `.DSK` en `OUTPUT/`.
- **CYD 1.6 o anterior:** elige esa versión en la pestaña Compilar y usa el comando o el
  script que se genera.

## Qué hay dentro

| Fichero | Contenido |
|---|---|
| `index.html` | Estructura de la página: cabecera, grafo, editor, pestañas y diálogos |
| `css/estilos.css` | Estilo retro de 8 bits, adaptado también al móvil |
| `js/cyd-nucleo.js` | Motor del lenguaje CYD: intérprete, parser, validador y pantalla ZX |
| `js/app.js` | Estado del proyecto, deshacer/rehacer, autoguardado, cabecera y pestañas |
| `js/grafo.js` | Lienzo del grafo: tarjetas, líneas SVG, enlaces, zoom y gestos táctiles |
| `js/escena.js` | Editor de escena y editor de código CYD |
| `js/simulador.js` | Simulador de Spectrum sobre canvas |
| `js/paneles.js` | Validación y chuleta |
| `js/compilar.js` | Pestaña Compilar: ajustes, comando y scripts |
| `js/imagenes.js` | Gestor de imágenes `.scr` y conversor PNG/JPG |

Las tipografías retro (Press Start 2P y VT323) se cargan de Google Fonts si hay conexión. Sin
conexión se usa la monoespaciada del sistema y todo funciona igual.

## Limitaciones del simulador

El simulador no reproduce sonido, atributos (`FILLATTR`, `PUTATTR`, `FADEOUT`), arrays,
`DATA/READ` ni `SELECT/CASE`. Esos comandos se conservan en el `.cyd` y el compilador real sí
los ejecuta.

## Créditos

- **Choose Your Destiny**, el motor y el compilador, es obra de
  [Cronomantic](https://github.com/cronomantic): https://github.com/cronomantic/ChooseYourDestiny
- **CYD Studio**, este editor, es obra de Tranqui69.

## Licencia

CYD Studio se distribuye bajo la misma licencia que Choose Your Destiny: la
[GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0).

---

<p align="center">Made with ❤️ by Tranqui69</p>
