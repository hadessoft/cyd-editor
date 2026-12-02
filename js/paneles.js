/* ============================================================
   CYD STUDIO — paneles.js
   Pestañas Validación (diagnóstico del librojuego) y Chuleta CYD
   (referencia de comandos con ejemplos copiables). JS puro.
   ============================================================ */
(function() {
'use strict';

var App = null;

// ============================================================
// VALIDACIÓN
// ============================================================
function renderValidacion() {
  var caja = document.getElementById('validacion');
  if (!caja) return;
  var v = App.validacion();
  var html = '';

  html += '<div class="validacion-cab">' +
    '<span class="rotulo">DIAGNOSTICO</span>' +
    '<span class="meta">' + v.stats.scenes + ' escenas · ' + v.stats.links + ' enlaces · ' +
    v.stats.endings + ' finales</span>' +
    '<span class="err-n' + (v.stats.errors ? ' mal' : '') + '">✖ ' + v.stats.errors + ' errores</span>' +
    '<span class="av-n' + (v.stats.warnings ? ' mal' : '') + '">⚠ ' + v.stats.warnings + ' avisos</span>' +
    '</div>';

  if (v.issues.length === 0) {
    html += '<div class="validacion-lista">' +
      '<div class="retro-panel validacion-ok">' +
      '<p class="ok-titulo">✓ TODO CORRECTO</p>' +
      '<p>No hay enlaces rotos ni escenas atascadas. Exporta el .cyd y compila cuando quieras.</p>' +
      '</div></div>';
  } else {
    html += '<div class="validacion-lista"><ul>';
    v.issues.forEach(function(iss) {
      var escena = null;
      App.estado.project.scenes.forEach(function(s) { if (s.id === iss.sceneId) escena = s; });
      html += '<li><button type="button" class="validacion-item' + (iss.type === 'error' ? ' error' : '') +
        '" data-escena="' + (iss.sceneId || '') + '">' +
        '<span>' + (iss.type === 'error' ? '✖' : '⚠') + '</span> ' +
        '<span class="escena">[' + App.esc(escena ? (escena.label || 'sin_etiqueta') : 'proyecto') + ']</span> ' +
        App.esc(iss.message) + '</button></li>';
    });
    html += '</ul></div>';
  }
  caja.innerHTML = html;

  caja.querySelectorAll('.validacion-item').forEach(function(b) {
    b.addEventListener('click', function() {
      if (b.dataset.escena) App.select(b.dataset.escena);
    });
  });
}

// ============================================================
// CHULETA
// ============================================================
var CATEGORIA_LABEL = {
  pantalla: 'Pantalla y color',
  texto: 'Texto y cursor',
  graficos: 'Imagenes y graficos',
  sonido: 'Sonido y musica',
  flujo: 'Flujo y etiquetas',
  variables: 'Variables',
  opciones: 'Opciones y menus',
  esperas: 'Pausas y esperas',
};
var CATEGORIAS = ['pantalla', 'texto', 'graficos', 'sonido', 'flujo', 'variables', 'opciones', 'esperas'];

var EJEMPLO_ESCENA = [
  '[[',
  'PAPER 0    /* fondo negro */',
  'INK 7      /* texto blanco */',
  'BORDER 0   /* borde negro */',
  'CLEAR      /* borramos pantalla */',
  'DECLARE 10 AS Monedas   /* la variable 10 se llamara Monedas */',
  ']]Estas en la posada del dragon.',
  '[[IF @Monedas > 0 THEN]]Llevas monedas en el bolsillo.[[ENDIF]]',
  '¿Que quieres hacer?',
  '',
  '[[OPTION GOTO HablarTabernero]]Hablar con el tabernero',
  '[[OPTION GOTO SubirEscaleras]]Subir a la habitacion',
  '[[CHOOSE IF WAIT 500 THEN GOTO Dormir]]',
  '[[ #HablarTabernero : PAPER 0 : INK 6 : CLEAR ]]',
  'El tabernero te mira mal...',
  '[[ WAITKEY : END ]]',
  '[[ #SubirEscaleras ]]',
  'Escuchas pasos arriba.[[ LET Monedas += 1 : GOTO Dormir ]]',
  '[[ #Dormir ]]',
  'Duermes... y amanece.[[ WAITKEY : END ]]',
].join('\n');

function copiarAlPortapapeles(texto, btn) {
  function hecho(ok) {
    btn.textContent = ok ? '✓ copiado' : '⧉ copiar';
    setTimeout(function() { btn.textContent = '⧉ copiar'; }, 1400);
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texto).then(function() { hecho(true); }, function() { hecho(copiaLenta(texto)); });
  } else {
    hecho(copiaLenta(texto));
  }
}
function copiaLenta(texto) {
  try {
    var ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    var ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

function construirChuleta() {
  var caja = document.getElementById('chuleta');
  if (!caja) return;
  var html = '';

  html += '<div class="chuleta-cab">' +
    '<span class="rotulo">CHULETA CYD</span>' +
    '<span class="meta">Sintaxis del motor ChooseYourDestiny (wiki oficial)</span>' +
    '</div>';

  // reglas básicas
  html += '<div class="chuleta-reglas">' +
    '<div class="regla"><div class="titulo c-amar">Texto y codigo</div>' +
    'Todo lo que esta <em>fuera</em> de <code>[[</code> y <code>]]</code> se imprime, incluidos los ' +
    'saltos de linea, los <code>;</code> y los corchetes sueltos. El codigo va siempre entre ' +
    '<code>[[</code> y <code>]]</code>, en una linea o en varias.</div>' +
    '<div class="regla"><div class="titulo c-verde">Etiquetas #Nombre</div>' +
    'Letras, cifras y subrayado; empiezan por letra; sin acentos ni ñ; distinguen mayusculas. ' +
    '<code>#Nom</code> equivale a <code>LABEL Nom</code>.</div>' +
    '<div class="regla"><div class="titulo" style="color:#7dffab">Encadenar y comentar</div>' +
    'Varios comandos en una linea: <code>[[WAITKEY : END]]</code>. Comentarios solo ' +
    '<code>/* asi */</code> (no existe <code>//</code>). Sin <code>:</code> tras THEN/ELSE/DO ni antes de ' +
    'ENDIF/NEXT/WEND: <code>[[IF @0 = 1 THEN GOTO Sitio ENDIF]]</code>.</div>' +
    '<div class="regla"><div class="titulo c-cian">Variables</div>' +
    'Hay 256 variables de un byte (0-255, saturan). <code>DECLARE 10 AS Oro</code> pone nombre a la ' +
    'variable 10 (no le da valor); se leen con <code>@Oro</code> o <code>@10</code> y se cambian con ' +
    '<code>SET Oro TO @Oro + 1</code> o <code>LET Oro += 1</code>.</div>' +
    '<div class="regla regla-img"><div class="titulo c-cian">Imagenes e iconos</div>' +
    'Las imagenes viven <em>fuera</em> del .cyd: son archivos <code>NNN.scr</code> (000-255) en la ' +
    'carpeta que le pases al compilador con <code>-img</code>. Flujo: <code>PICTURE n</code> carga el ' +
    'búfer (no pinta), <code>DISPLAY 1</code> la vuelca en pantalla y <code>BLIT</code> copia solo un ' +
    'rectángulo (iconos, sprites). Añádelas con el botón <strong>▤ Imágenes</strong>: el simulador ' +
    'las muestra y «Export» genera un .zip con la carpeta <code>IMAGES/</code>. Las que no estén ' +
    'cargadas se ven como un marcador con su número.</div>' +
    '</div>';

  // comandos por categoría
  html += '<div class="chuleta-comandos">';
  CATEGORIAS.forEach(function(cat) {
    var items = CYD.CYD_COMMANDS.filter(function(c) { return c.category === cat; });
    if (!items.length) return;
    html += '<div class="cmd-grupo"><div class="cab">' + CATEGORIA_LABEL[cat] + '</div><table><tbody>';
    items.forEach(function(c) {
      html += '<tr><td class="sintaxis">' + App.esc(c.syntax) + '</td><td>' + App.esc(c.desc) + '</td></tr>';
    });
    html += '</tbody></table></div>';
  });
  html += '</div>';

  // ejemplo completo copiable
  html += '<div class="chuleta-ejemplo-cab">' +
    '<span class="retro-label">Ejemplo completo (copiable)</span>' +
    '<button type="button" class="retro-btn" id="chuleta-copiar" style="font-size:11px">⧉ copiar</button>' +
    '</div>' +
    '<pre class="cyd-code">' + (window.CYDUI.resaltarCyd ? resaltarHtml(EJEMPLO_ESCENA) : App.esc(EJEMPLO_ESCENA)) + '</pre>';

  // compilar
  html += '<div class="chuleta-compilar">' +
    '<div class="titulo">COMO COMPILAR EL .CYD</div>' +
    '<ol>' +
    '<li><strong style="color:#e8e3d5">CYD 1.7 o posterior:</strong> cada juego es una carpeta de proyecto. ' +
    'En la pestaña <strong style="color:#e8e3d5">⚙ Compilar</strong> pulsa <strong>⇩ Proyecto .zip</strong>: ' +
    'trae el .cyd, <code>cyd_project.ini</code>, <code>IMAGES/</code> y los scripts.</li>' +
    '<li>Descomprímelo junto a la carpeta ChooseYourDestiny y ejecuta <code>compilar.sh</code> (o ' +
    '<code>compilar.cmd</code>), o desde CYD <code>./make_adv.sh ../TuJuego 128k</code>: obtendrás un ' +
    '<code>.TAP</code> o <code>.DSK</code> en <code>OUTPUT/</code>.</li>' +
    '<li><strong style="color:#e8e3d5">CYD 1.6 o anterior:</strong> elige esa versión en Compilar, deja el ' +
    '.cyd en la carpeta de CYD y usa el comando o el script que se genera.</li>' +
    '</ol></div>' +
    '<p class="chuleta-pie">Referencia basada en el manual oficial: github.com/cronomantic/ChooseYourDestiny · ' +
    'La vista previa ejecuta el mismo código que se exporta, pero no simula sonido, atributos, arrays, ' +
    'DATA/READ ni SELECT: esos comandos se conservan en el .cyd y el compilador real sí los ejecuta.</p>';

  caja.innerHTML = html;

  var btn = document.getElementById('chuleta-copiar');
  if (btn) btn.addEventListener('click', function() { copiarAlPortapapeles(EJEMPLO_ESCENA, btn); });
}

function resaltarHtml(src) {
  var html = '';
  window.CYDUI.resaltarCyd(src).forEach(function(s) {
    html += '<span class="' + s.c + '">' + App.esc(s.t) + '</span>';
  });
  return html;
}

// ============================================================
var Paneles = {
  init: function() {
    App = window.CYDUI.App;
  },
  renderValidacion: renderValidacion,
  construirChuleta: construirChuleta,
};

window.CYDUI = window.CYDUI || {};
window.CYDUI.Paneles = Paneles;
})();
