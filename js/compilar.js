/* ============================================================
   CYD STUDIO — compilar.js
   Pestaña inferior «⚙ Compilar»: formulario para configurar la
   compilación del librojuego. Replica make_adventure_gui.py en JS
   puro. Genera tres salidas:
     1) cyd_gui_settings.json  — compatible con make_adventure_gui.py
     2) comando cydc completo  — para copiar/pegar en la terminal
     3) script .cmd / .sh      — equivalente a make_adv.cmd / make_adv.sh
   No ejecuta nada: el navegador no puede lanzar Python/sjasmplus.
   ============================================================ */
(function() {
'use strict';

var App = null;

// ============================================================
// i18n (ES por defecto, EN como respaldo)
// ============================================================
var LANG = 'es';
var STR = {
  es: {
    tab: '⚙ Compilar',
    cabecera: 'CONFIGURACION DE COMPILACION',
    subcab: 'Genera el JSON de settings, el comando cydc o un script .cmd/.sh listo para ejecutar.',
    // secciones
    sec_proyecto: 'Proyecto',
    cyd_version: 'Versión de CYD',
    cyd_path: 'Carpeta de ChooseYourDestiny',
    cyd_path_help: 'Vista desde la carpeta del proyecto (la usan los scripts compilar.sh / compilar.cmd).',
    opt_keep_temp: 'Conservar ficheros temporales',
    btn_proyecto: '⇩ Proyecto .zip',
    salida_ini_help: 'Va en la carpeta del proyecto (CYD 1.7+). «⇩ Proyecto .zip» ya lo incluye.',
    sec_paths: 'Rutas',
    sec_compiler: 'Compilador',
    sec_post: 'Post-build',
    sec_appearance: 'Apariencia',
    // proyecto
    game_name: 'Nombre del juego',
    game_name_help: 'Por defecto, el nombre del fichero que descarga «Export .cyd».',
    target: 'Destino',
    // rutas
    output_path: 'Carpeta de salida',
    images_path: 'Carpeta de imágenes (.scr)',
    tracks_path: 'Carpeta de música (.ym/.ay)',
    sfx_file: 'Archivo SFX (.asm)',
    load_scr: 'Pantalla de carga (.scr)',
    tokens_file: 'Archivo de tokens (tokens.json)',
    charset_file: 'Archivo de charset (charset.json)',
    sjasmplus: 'Ejecutable sjasmplus',
    // compilador
    image_lines: 'Líneas de imagen (1-192)',
    image_lines_help: 'Líneas horizontales usadas en archivos SCR',
    min_length: 'Longitud mín. abreviatura',
    max_length: 'Longitud máx. abreviatura',
    superset_limit: 'Límite superset',
    max_errors: 'Máx. errores de parser',
    token_format: 'Formato de abreviatura',
    token_format_auto: 'auto',
    token_format_flat: 'flat',
    token_format_nested: 'nested',
    pause_after_load: 'Pausa tras cargar (segundos)',
    pause_after_load_help: 'vacío = sin pausa',
    // grupos de opciones
    grp_optimizacion: 'Optimización',
    grp_warnings: 'Avisos',
    grp_debug: 'Depuración',
    grp_compat: 'Compatibilidad',
    opt_trim_interpreter: 'Recortar intérprete sin usar',
    opt_dead_code: 'Eliminar código muerto',
    opt_slice_texts: 'Repartir textos entre bancos',
    opt_warn_unused: 'Avisar de símbolos sin usar',
    opt_warn_gosub: 'Avisar de GOSUB/RETURN',
    opt_warn_shared: 'Avisar de variables compartidas',
    opt_debug_stack: 'Revisar pila GOSUB (debug)',
    opt_debug_errors: 'Mostrar dónde ocurren los errores (debug)',
    opt_show_bytecode: 'Mostrar bytecode generado',
    opt_verbose: 'Salida verbosa',
    opt_no_strict_colons: 'Permitir statements sin :',
    opt_use_wyz: 'Usar WYZ Tracker (no Vortex)',
    opt_disk_720: 'Discos de 720KB (+3)',
    opt_autoboot: 'Autoboot en SD (esxdos)',
    // post-build
    run_emulator: 'Emulador tras compilar',
    emu_none: 'No hacer nada',
    emu_internal: 'Interno (Zesarux en ./tools/)',
    emu_default: 'Aplicación por defecto del sistema',
    backup_cyd: 'Backup del .cyd tras compilar (a ./BACKUP/)',
    // apariencia
    app_font_size: 'Tamaño fuente general',
    app_font_size_help: '(requiere reiniciar)',
    log_font_family: 'Fuente del log',
    log_font_size: 'Tamaño fuente del log',
    log_fg_color: 'Color del texto del log',
    log_bg_color: 'Color de fondo del log',
    // botones
    btn_generar: '⚙ Generar',
    btn_copiar: '⧉ Copiar',
    btn_descargar: '⇩ Descargar',
    btn_reset: '↺ Reset a defaults',
    btn_importar: '⇪ Importar JSON',
    btn_check: '✔ Modo --check (sólo validar)',
    // salidas
    salidas_titulo: 'SALIDAS GENERADAS',
    salida_json: 'JSON de settings',
    salida_json_help: 'Compatible con make_adventure_gui.py (cyd_gui_settings.json)',
    salida_cmd: 'Comando de compilación',
    salida_cmd_help: 'Ejecútalo en la carpeta de ChooseYourDestiny (como make_adv: usa make_adventure.py, que solo pasa tokens/charset/SFX/pantalla de carga si existen)',
    salida_script: 'Script .cmd / .sh',
    salida_script_help: 'Equivalente a make_adv.cmd / make_adv.sh',
    // toasts
    toast_generado: 'Salidas generadas correctamente',
    toast_copiado: 'Copiado al portapapeles',
    toast_descargado: 'Archivo descargado',
    toast_importado: 'Settings importados',
    toast_reset: 'Valores por defecto restaurados',
    toast_error_json: 'El JSON no tiene la estructura esperada',
    // misc
    check_label: 'Sólo comprobar (cydc --check)',
    windows: 'Windows (.cmd)',
    unix: 'Linux/Mac (.sh)',
  },
  en: {
    tab: '⚙ Compile',
    cabecera: 'COMPILATION SETTINGS',
    subcab: 'Generate the settings JSON, the cydc command or a .cmd/.sh script ready to run.',
    sec_proyecto: 'Project',
    cyd_version: 'CYD version',
    cyd_path: 'ChooseYourDestiny folder',
    cyd_path_help: 'As seen from the project folder (used by the compilar.sh / compilar.cmd scripts).',
    opt_keep_temp: 'Keep temporary files',
    btn_proyecto: '⇩ Project .zip',
    salida_ini_help: 'Goes in the project folder (CYD 1.7+). «⇩ Project .zip» already includes it.',
    sec_paths: 'Paths',
    sec_compiler: 'Compiler',
    sec_post: 'Post-build',
    sec_appearance: 'Appearance',
    game_name: 'Game name',
    game_name_help: 'By default, the name of the file downloaded by «Export .cyd».',
    target: 'Target',
    output_path: 'Output folder',
    images_path: 'Images folder (.scr)',
    tracks_path: 'Music folder (.ym/.ay)',
    sfx_file: 'SFX file (.asm)',
    load_scr: 'Loading screen (.scr)',
    tokens_file: 'Tokens file (tokens.json)',
    charset_file: 'Charset file (charset.json)',
    sjasmplus: 'sjasmplus executable',
    image_lines: 'Image lines (1-192)',
    image_lines_help: 'Horizontal lines used in SCR files',
    min_length: 'Min abbreviation length',
    max_length: 'Max abbreviation length',
    superset_limit: 'Superset limit',
    max_errors: 'Max parser errors',
    token_format: 'Abbreviation format',
    token_format_auto: 'auto',
    token_format_flat: 'flat',
    token_format_nested: 'nested',
    pause_after_load: 'Pause after load (seconds)',
    pause_after_load_help: 'empty = no pause',
    grp_optimizacion: 'Optimization',
    grp_warnings: 'Warnings',
    grp_debug: 'Debugging',
    grp_compat: 'Compatibility',
    opt_trim_interpreter: 'Trim unused interpreter code',
    opt_dead_code: 'Dead code elimination',
    opt_slice_texts: 'Slice texts between banks',
    opt_warn_unused: 'Warn about unused symbols',
    opt_warn_gosub: 'Warn about GOSUB/RETURN',
    opt_warn_shared: 'Warn about shared variables',
    opt_debug_stack: 'Check GOSUB stack (debug)',
    opt_debug_errors: 'Show where errors happen (debug)',
    opt_show_bytecode: 'Show generated bytecode',
    opt_verbose: 'Verbose output',
    opt_no_strict_colons: 'Allow statements without :',
    opt_use_wyz: 'Use WYZ Tracker (not Vortex)',
    opt_disk_720: '720KB disk images (+3)',
    opt_autoboot: 'Autoboot from SD (esxdos)',
    run_emulator: 'Run emulator after compile',
    emu_none: 'Do nothing',
    emu_internal: 'Internal (Zesarux in ./tools/)',
    emu_default: 'System default application',
    backup_cyd: 'Backup .cyd after compile (to ./BACKUP/)',
    app_font_size: 'App font size',
    app_font_size_help: '(requires restart)',
    log_font_family: 'Log font family',
    log_font_size: 'Log font size',
    log_fg_color: 'Log text color',
    log_bg_color: 'Log background color',
    btn_generar: '⚙ Generate',
    btn_copiar: '⧉ Copy',
    btn_descargar: '⇩ Download',
    btn_reset: '↺ Reset to defaults',
    btn_importar: '⇪ Import JSON',
    btn_check: '✔ --check mode (validate only)',
    salidas_titulo: 'GENERATED OUTPUTS',
    salida_json: 'Settings JSON',
    salida_json_help: 'Compatible with make_adventure_gui.py (cyd_gui_settings.json)',
    salida_cmd: 'Build command',
    salida_cmd_help: 'Run it in the ChooseYourDestiny folder (like make_adv: uses make_adventure.py, which only passes tokens/charset/SFX/loading screen if they exist)',
    salida_script: '.cmd / .sh script',
    salida_script_help: 'Equivalent to make_adv.cmd / make_adv.sh',
    toast_generado: 'Outputs generated successfully',
    toast_copiado: 'Copied to clipboard',
    toast_descargado: 'File downloaded',
    toast_importado: 'Settings imported',
    toast_reset: 'Defaults restored',
    toast_error_json: 'JSON does not have the expected structure',
    check_label: 'Check only (cydc --check)',
    windows: 'Windows (.cmd)',
    unix: 'Linux/Mac (.sh)',
  },
};
function _(s) { return (STR[LANG] && STR[LANG][s]) || STR.es[s] || s; }

// ============================================================
// Estado: defaults (réplica de _set_defaults en make_adventure_gui.py)
// ============================================================
var SETTINGS_VERSION = 2;
var STORAGE_KEY = 'cyd-studio-compilar-settings-v1';

// Catálogo: define cada campo. clave = json_key del Python.
// type: 'str' | 'int' | 'bool' | 'path-dir' | 'path-file' | 'select' | 'color' | 'select-radio'
var CAMPOS = [
  // Proyecto
  { grupo: 'proyecto', key: 'game_name', tipo: 'str', label: 'game_name', ancho: 25, help: 'game_name_help' },
  { grupo: 'proyecto', key: 'cyd_version', tipo: 'select-radio',
    opciones: [
      { valor: '1.7', label: 'CYD 1.7 o posterior (carpeta de proyecto)' },
      { valor: '1.6', label: 'CYD 1.6 o anterior (juego en la carpeta de CYD)' },
    ] },
  { grupo: 'proyecto', key: 'cyd_path', tipo: 'str', label: 'cyd_path', ancho: 28, help: 'cyd_path_help' },
  { grupo: 'proyecto', key: 'target', tipo: 'select-radio',
    opciones: [
      { valor: '48k',    label: '48K (TAP)' },
      { valor: '128k',   label: '128K (TAP)' },
      { valor: 'plus3',  label: '+3 (DSK)' },
      { valor: 'mld',     label: 'Dandanator (MLD) ⚠ exp.' },
      { valor: 'mld128',  label: 'Dandanator 128K (MLD) ⚠ exp.' },
      { valor: 'esxdos',  label: 'ESXDOS/divMMC (SD)' },
    ] },
  // Rutas
  { grupo: 'paths', key: 'output_path',   tipo: 'path-dir',  label: 'output_path' },
  { grupo: 'paths', key: 'images_path',   tipo: 'path-dir',  label: 'images_path' },
  { grupo: 'paths', key: 'tracks_path',   tipo: 'path-dir',  label: 'tracks_path' },
  { grupo: 'paths', key: 'sfx_file',      tipo: 'path-file', label: 'sfx_file' },
  { grupo: 'paths', key: 'load_scr',     tipo: 'path-file', label: 'load_scr' },
  { grupo: 'paths', key: 'tokens_file',   tipo: 'path-file', label: 'tokens_file' },
  { grupo: 'paths', key: 'charset_file',  tipo: 'path-file', label: 'charset_file' },
  { grupo: 'paths', key: 'sjasmplus',     tipo: 'path-file', label: 'sjasmplus' },
  // Compilador
  { grupo: 'compiler', key: 'image_lines',    tipo: 'int',  label: 'image_lines',    min: 1, max: 192, ancho: 6 },
  { grupo: 'compiler', key: 'min_length',     tipo: 'int',  label: 'min_length',    min: 1, max: 100, ancho: 6 },
  { grupo: 'compiler', key: 'max_length',     tipo: 'int',  label: 'max_length',    min: 1, max: 100, ancho: 6 },
  { grupo: 'compiler', key: 'superset_limit',  tipo: 'int',  label: 'superset_limit', min: 1, max: 10000, ancho: 6 },
  { grupo: 'compiler', key: 'max_errors',     tipo: 'int',  label: 'max_errors',    min: 1, max: 1000, ancho: 6 },
  { grupo: 'compiler', key: 'token_format',    tipo: 'select', label: 'token_format',
    opciones: [
      { valor: 'auto',   label: 'auto' },
      { valor: 'flat',   label: 'flat' },
      { valor: 'nested', label: 'nested' },
    ] },
  { grupo: 'compiler', key: 'pause_after_load', tipo: 'str', label: 'pause_after_load', ancho: 8,
    placeholder: '(vacío = sin pausa)' },
  // Booleans agrupados
  { grupo: 'compiler', subgrupo: 'optimizacion', key: 'trim_interpreter',    tipo: 'bool', label: 'trim_interpreter' },
  { grupo: 'compiler', subgrupo: 'optimizacion', key: 'dead_code_elimination', tipo: 'bool', label: 'dead_code_elimination' },
  { grupo: 'compiler', subgrupo: 'optimizacion', key: 'slice_texts',         tipo: 'bool', label: 'slice_texts' },
  { grupo: 'compiler', subgrupo: 'warnings',     key: 'warn_unused',         tipo: 'bool', label: 'warn_unused',     def: true },
  { grupo: 'compiler', subgrupo: 'warnings',     key: 'warn_gosub',          tipo: 'bool', label: 'warn_gosub',      def: true },
  { grupo: 'compiler', subgrupo: 'warnings',     key: 'warn_shared_vars',    tipo: 'bool', label: 'warn_shared_vars', def: true },
  { grupo: 'compiler', subgrupo: 'debug',        key: 'debug_stack',         tipo: 'bool', label: 'debug_stack' },
  { grupo: 'compiler', subgrupo: 'debug',        key: 'debug_errors',        tipo: 'bool', label: 'debug_errors' },
  { grupo: 'compiler', subgrupo: 'debug',        key: 'show_bytecode',       tipo: 'bool', label: 'show_bytecode' },
  { grupo: 'compiler', subgrupo: 'debug',        key: 'verbose',             tipo: 'bool', label: 'verbose' },
  { grupo: 'compiler', subgrupo: 'debug',        key: 'keep_temp',           tipo: 'bool', label: 'keep_temp' },
  { grupo: 'compiler', subgrupo: 'compat',       key: 'no_strict_colons',    tipo: 'bool', label: 'no_strict_colons' },
  { grupo: 'compiler', subgrupo: 'compat',       key: 'use_wyz',             tipo: 'bool', label: 'use_wyz' },
  { grupo: 'compiler', subgrupo: 'compat',       key: 'disk_720',            tipo: 'bool', label: 'disk_720' },
  { grupo: 'compiler', subgrupo: 'compat',       key: 'autoboot',            tipo: 'bool', label: 'autoboot' },
  // Post-build
  { grupo: 'post', key: 'run_emulator', tipo: 'select-radio',
    opciones: [
      { valor: 'none',     label: 'emu_none' },
      { valor: 'internal', label: 'emu_internal' },
      { valor: 'default',  label: 'emu_default' },
    ] },
  { grupo: 'post', key: 'backup_cyd', tipo: 'bool', label: 'backup_cyd' },
  // Apariencia
  { grupo: 'appearance', key: 'app_font_size',   tipo: 'int',   label: 'app_font_size',  min: 7, max: 24, ancho: 6 },
  { grupo: 'appearance', key: 'log_font_family', tipo: 'str',   label: 'log_font_family', ancho: 20 },
  { grupo: 'appearance', key: 'log_font_size',    tipo: 'int',   label: 'log_font_size', min: 6, max: 32, ancho: 6 },
  { grupo: 'appearance', key: 'log_fg_color',    tipo: 'color', label: 'log_fg_color' },
  { grupo: 'appearance', key: 'log_bg_color',    tipo: 'color', label: 'log_bg_color' },
];

// Defaults del Python _set_defaults(), con curr_path simulado a '.'
function defaultsPython() {
  return {
    game_name: 'test',
    cyd_version: '1.7',
    cyd_path: '../ChooseYourDestiny',
    keep_temp: false,
    target: '128k',
    output_path: '.',
    images_path: './IMAGES',
    tracks_path: './TRACKS',
    sfx_file: './SFX.ASM',
    load_scr: './IMAGES/LOAD.scr',
    tokens_file: './tokens.json',
    charset_file: './charset.json',
    sjasmplus: 'sjasmplus', // se resolvería a external/sjasmplus/sjasmplus en Linux, tools/sjasmplus.exe en Windows
    image_lines: 192,
    min_length: 3,
    max_length: 30,
    superset_limit: 100,
    max_errors: 20,
    token_format: 'auto',
    pause_after_load: '',
    trim_interpreter: false,
    dead_code_elimination: false,
    slice_texts: false,
    warn_unused: true,
    warn_gosub: true,
    warn_shared_vars: true,
    debug_stack: false,
    debug_errors: false,
    show_bytecode: false,
    verbose: false,
    no_strict_colons: false,
    use_wyz: false,
    disk_720: false,
    autoboot: false,
    run_emulator: 'none',
    backup_cyd: false,
    app_font_size: 9,
    log_font_family: 'Courier',
    log_font_size: 9,
    log_fg_color: '#000000',
    log_bg_color: '#ffffff',
  };
}

// Estado actual del formulario
var settings = defaultsPython();
var checkMode = false;  // true si se selecciona modo --check
var NOMBRE_MANUAL_KEY = STORAGE_KEY + '-nombre-manual';
var nombreManual = false; // el usuario escribió su propio game_name
try { nombreManual = window.localStorage.getItem(NOMBRE_MANUAL_KEY) === '1'; } catch (e) {}
/** Nombre del .cyd que descarga «Export» (título del proyecto saneado) */
function nombreDelProyecto() {
  return App && App.nombreFichero ? App.nombreFichero() : 'mi_librojuego';
}
function marcarNombreManual(v) {
  nombreManual = v;
  try { window.localStorage.setItem(NOMBRE_MANUAL_KEY, v ? '1' : '0'); } catch (e) {}
}

// Autodetección: si hay un cyd_gui_settings.json cargado en localStorage del editor,
// o si App.estado.project tiene una propiedad _compile_settings, usarlo.
function autodetectSettings() {
  var detectado = null;
  // 1) settings guardados del propio módulo compilar
  try {
    var raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        detectado = parsed;
      }
    }
  } catch (e) {}
  // 2) si el editor CYD Studio tiene el proyecto con settings de compilación
  if (!detectado && App && App.estado && App.estado.project &&
      App.estado.project._compile_settings) {
    detectado = App.estado.project._compile_settings;
  }
  // aplicar lo detectado
  if (detectado) {
    for (var i = 0; i < CAMPOS.length; i++) {
      var k = CAMPOS[i].key;
      if (detectado[k] !== undefined) {
        settings[k] = detectado[k];
      }
    }
  }
  // 3) el nombre del juego sigue al fichero exportado, salvo que se haya cambiado a mano
  if (!nombreManual) settings.game_name = nombreDelProyecto();
}

function guardarSettings() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) { /* ignore */ }
}

// ============================================================
// Utilidades
// ============================================================
function $(sel) { return document.querySelector(sel); }
function el(tag, cls, txt) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt !== undefined) e.textContent = txt;
  return e;
}
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function toast(msg, tipo) {
  if (App && App.toast) { App.toast(msg, tipo); return; }
  var t = el('div', 'toast ' + (tipo || 'info'), msg);
  var cont = document.getElementById('toasts');
  if (cont) cont.appendChild(t);
  setTimeout(function() { if (t.parentNode) t.parentNode.removeChild(t); }, 2400);
}
function copiarAlPortapapeles(texto, btn) {
  function hecho(ok) {
    if (btn) {
      var orig = btn.dataset.orig || btn.textContent;
      btn.textContent = ok ? '✓' : '⧉';
      setTimeout(function() { btn.textContent = orig; }, 1400);
    }
    toast(ok ? _('toast_copiado') : 'Error al copiar', ok ? 'exito' : 'error');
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
function descargar(nombre, contenido, mime) {
  var blob = new Blob([contenido], { type: mime || 'text/plain;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
  toast(_('toast_descargado'), 'exito');
}

// ============================================================
// Generación de salidas
// ============================================================

// 1) JSON de settings (compatible con _collect_settings / _SETTINGS_KEYS)
function generarJSON() {
  var data = { _version: SETTINGS_VERSION };
  for (var i = 0; i < CAMPOS.length; i++) {
    var k = CAMPOS[i].key;
    data[k] = settings[k];
  }
  return JSON.stringify(data, null, 2);
}

// 2) Comando de compilación. Como make_adv.sh / make_adv.cmd, se usa
// make_adventure.py: comprueba qué ficheros opcionales existen (tokens →
// -t o -T, charset, SFX, pantalla de carga) y monta la llamada a cydc. Así el
// comando funciona también en un proyecto nuevo sin tokens.json ni SFX.ASM.
function citarSh(v) {
  v = String(v);
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(v) ? v : "'" + v.replace(/'/g, "'\\''") + "'";
}
function citarCmd(v) {
  v = String(v);
  return /^[A-Za-z0-9_@%+=:,./\\-]+$/.test(v) ? v : '"' + v.replace(/"/g, '') + '"';
}
function parametros() {
  var params = [];
  var gameName = (settings.game_name || nombreDelProyecto()).trim();
  params.push('-n', gameName);
  if (settings.output_path && settings.output_path !== '.') params.push('-o', settings.output_path);
  params.push('-img', settings.images_path || './IMAGES');
  params.push('-trk', settings.tracks_path || './TRACKS');
  if (settings.sfx_file) params.push('-sfx', settings.sfx_file);
  if (settings.load_scr) params.push('-scr', settings.load_scr);
  if (settings.tokens_file) params.push('-tok', settings.tokens_file);
  if (settings.charset_file) params.push('-chr', settings.charset_file);
  params.push('-l', String(settings.min_length));
  params.push('-L', String(settings.max_length));
  params.push('-s', String(settings.superset_limit));
  if (settings.max_errors) params.push('--max-errors', String(settings.max_errors));
  if (settings.verbose)            params.push('-v');
  if (settings.slice_texts)        params.push('-S');
  if (settings.trim_interpreter)   params.push('-trim');
  if (settings.dead_code_elimination) params.push('-dce');
  if (settings.show_bytecode)      params.push('-code');
  if (settings.no_strict_colons)   params.push('--no-strict-colons');
  if (String(settings.pause_after_load || '').trim()) params.push('-pause', String(settings.pause_after_load).trim());
  if (settings.disk_720)           params.push('-720');
  if (settings.autoboot && settings.target === 'esxdos') params.push('-autoboot');
  if (settings.use_wyz)            params.push('-wyz');
  if (settings.image_lines)        params.push('-il', String(settings.image_lines));
  if (settings.token_format === 'flat' || settings.token_format === 'nested') {
    params.push('--token-format', settings.token_format);
  }
  if (!settings.warn_unused)       params.push('--no-warn-unused');
  if (!settings.warn_gosub)        params.push('--no-warn-gosub');
  if (!settings.warn_shared_vars)  params.push('--no-warn-shared-vars');
  if (settings.debug_stack)        params.push('--debug-stack');
  if (settings.debug_errors)       params.push('--debug-errors');
  if (checkMode)                   params.push('--check');
  params.push(settings.target || '128k');
  // sjasmplus: solo si se ha indicado uno propio (si no, make_adventure usa el incluido)
  var sj = String(settings.sjasmplus || '').trim();
  if (!checkMode && sj && sj !== 'sjasmplus') params.push(sj);
  return params;
}
// ---------- CYD 1.7+: carpeta de proyecto con cyd_project.ini ----------
function es17() { return settings.cyd_version !== '1.6'; }
function nombreJuego() { return (settings.game_name || nombreDelProyecto()).trim() || 'mi_librojuego'; }
/** Ruta de un ajuste de la 1.6 ("./IMAGES") como ruta del proyecto ("IMAGES") */
function rutaProyecto(v, porDefecto) {
  v = String(v == null ? '' : v).trim().replace(/\\/g, '/').replace(/^\.\//, '');
  return v && v !== '.' ? v : porDefecto;
}
function sino(b) { return b ? 'yes' : 'no'; }
/** cyd_project.ini (formato de cyd_project.py de CYD 1.7) */
function generarIni() {
  var n = nombreJuego();
  var L = [];
  L.push('; Proyecto de Choose Your Destiny generado por CYD Studio.');
  L.push('; Rutas relativas a esta carpeta. Compila con: make_adv.sh CARPETA [destino]');
  L.push('[project]');
  L.push('name = ' + n);
  L.push('main = ' + n + '.cyd');
  L.push('target = ' + (settings.target || '128k'));
  L.push('');
  L.push('[paths]');
  L.push('images = ' + rutaProyecto(settings.images_path, 'IMAGES'));
  L.push('tracks = ' + rutaProyecto(settings.tracks_path, 'TRACKS'));
  L.push('sfx = ' + rutaProyecto(settings.sfx_file, 'SFX.ASM'));
  L.push('load_scr = ' + rutaProyecto(settings.load_scr, 'IMAGES/LOAD.scr'));
  L.push('tokens = ' + rutaProyecto(settings.tokens_file, 'tokens.json'));
  L.push('charset = ' + rutaProyecto(settings.charset_file, 'charset.json'));
  L.push('output = ' + rutaProyecto(settings.output_path, 'OUTPUT'));
  L.push('');
  L.push('[options]');
  L.push('image_lines = ' + (settings.image_lines || 192));
  L.push('min_length = ' + settings.min_length);
  L.push('max_length = ' + settings.max_length);
  L.push('superset_limit = ' + settings.superset_limit);
  L.push('slice_texts = ' + sino(settings.slice_texts));
  L.push('trim_interpreter = ' + sino(settings.trim_interpreter));
  L.push('dead_code_elimination = ' + sino(settings.dead_code_elimination));
  L.push('show_bytecode = ' + sino(settings.show_bytecode));
  L.push('no_strict_colons = ' + sino(settings.no_strict_colons));
  L.push('use_wyz = ' + sino(settings.use_wyz));
  L.push('disk_720 = ' + sino(settings.disk_720));
  L.push('autoboot = ' + sino(settings.autoboot && settings.target === 'esxdos'));
  L.push('max_errors = ' + (settings.max_errors || 20));
  L.push('token_format = ' + (settings.token_format || 'auto'));
  L.push('warn_unused = ' + sino(settings.warn_unused));
  L.push('warn_gosub = ' + sino(settings.warn_gosub));
  L.push('warn_shared_vars = ' + sino(settings.warn_shared_vars));
  L.push('debug_stack = ' + sino(settings.debug_stack));
  L.push('debug_errors = ' + sino(settings.debug_errors));
  L.push('pause_after_load = ' + String(settings.pause_after_load || '').trim());
  L.push('keep_temp = ' + sino(settings.keep_temp));
  L.push('backup = ' + sino(settings.backup_cyd));
  return L.join('\n') + '\n';
}
function cydPath() { return String(settings.cyd_path || '../ChooseYourDestiny').trim(); }
/** Ficheros extra de la carpeta del proyecto (para el .zip) */
function ficherosProyecto() {
  if (!es17()) return [];
  return [
    { nombre: 'cyd_project.ini', datos: generarIni() },
    { nombre: 'compilar.sh', datos: generarScriptSh() },
    { nombre: 'compilar.cmd', datos: generarScriptCmd() },
  ];
}

function generarComandoCydc(plataforma) {
  if (es17()) {
    // desde la carpeta de ChooseYourDestiny, con el proyecto al lado
    var win = plataforma === 'win';
    var proyecto = '..' + (win ? '\\' : '/') + nombreJuego();
    var extra = checkMode ? ' --check' : '';
    if (win) return 'make_adv.cmd ' + citarCmd(proyecto) + ' ' + (settings.target || '128k') + (checkMode ? '\r\nREM --check: dist\\python\\python.exe make_adventure.py --check ' + citarCmd(proyecto) : '');
    return checkMode ? 'python3 make_adventure.py --check ' + citarSh(proyecto) + ' ' + (settings.target || '128k')
      : './make_adv.sh ' + citarSh(proyecto) + ' ' + (settings.target || '128k') + extra;
  }
  var win = plataforma === 'win';
  var citar = win ? citarCmd : citarSh;
  var python = win ? 'dist\\python\\python.exe' : 'python3';
  return [python, 'make_adventure.py'].concat(parametros()).map(function(v, i) {
    return i === 0 ? v : citar(v);
  }).join(' ');
}

// 3) Script .cmd (Windows) o .sh (Linux/Mac)
function generarScriptCmd() {
  if (es17()) {
    var L = [];
    L.push('@echo off');
    L.push('REM Compila este proyecto con Choose Your Destiny 1.7+ (generado por CYD Studio).');
    L.push('REM Va en la carpeta del proyecto, junto a ' + nombreJuego() + '.cyd y cyd_project.ini.');
    L.push('cd /d "%~dp0"');
    L.push('SET "CYD=' + cydPath().replace(/\//g, '\\') + '"');
    L.push('IF NOT EXIST "%CYD%\\make_adv.cmd" (');
    L.push('  ECHO No encuentro ChooseYourDestiny en %CYD%: cambia CYD en este script.');
    L.push('  PAUSE');
    L.push('  EXIT /B 1');
    L.push(')');
    L.push('CALL "%CYD%\\make_adv.cmd" "%CD%" ' + (settings.target || '128k'));
    return L.join('\r\n') + '\r\n';
  }
  var game = (settings.game_name || nombreDelProyecto()).trim();
  var lines = [];
  lines.push('@echo off');
  lines.push('REM Script generado por CYD Studio (pestaña Compilar). Ponlo en la carpeta de ChooseYourDestiny.');
  lines.push('cd /d "%~dp0"');
  lines.push('if not exist ' + citarCmd(game + '.cyd') + ' (');
  lines.push('  echo No encuentro ' + game + '.cyd en esta carpeta: copia aqui el fichero exportado.');
  lines.push('  pause');
  lines.push('  exit /b 1');
  lines.push(')');
  lines.push(generarComandoCydc('win'));
  lines.push('if errorlevel 1 (');
  lines.push('  echo Compilacion fallida.');
  lines.push('  pause');
  lines.push('  exit /b 1');
  lines.push(')');
  lines.push('echo Compilacion correcta.');
  lines.push('pause');
  return lines.join('\r\n') + '\r\n';
}

function generarScriptSh() {
  if (es17()) {
    var L = [];
    L.push('#!/bin/bash');
    L.push('# Compila este proyecto con Choose Your Destiny 1.7+ (generado por CYD Studio).');
    L.push('# Va en la carpeta del proyecto, junto a ' + nombreJuego() + '.cyd y cyd_project.ini.');
    L.push('set -e');
    L.push('cd "$(dirname "$0")"');
    L.push('CYD=' + citarSh(cydPath()) + '   # carpeta de ChooseYourDestiny, vista desde aqui');
    L.push('if [ ! -f "$CYD/make_adventure.py" ]; then');
    L.push('  echo "No encuentro ChooseYourDestiny en $CYD: cambia CYD en este script." >&2');
    L.push('  exit 1');
    L.push('fi');
    L.push((checkMode ? 'python3 "$CYD/make_adventure.py" --check' : 'bash "$CYD/make_adv.sh"') + ' "$(pwd)" ' + (settings.target || '128k'));
    return L.join('\n') + '\n';
  }
  var game = (settings.game_name || nombreDelProyecto()).trim();
  var lines = [];
  lines.push('#!/bin/bash');
  lines.push('# Script generado por CYD Studio (pestaña Compilar). Ponlo en la carpeta de ChooseYourDestiny.');
  lines.push('set -e');
  lines.push('cd "$(dirname "$0")"');
  lines.push('if [ ! -f ' + citarSh(game + '.cyd') + ' ]; then');
  lines.push('  echo "No encuentro ' + game.replace(/"/g, '') + '.cyd en esta carpeta: copia aqui el fichero exportado." >&2');
  lines.push('  exit 1');
  lines.push('fi');
  lines.push(generarComandoCydc('unix'));
  lines.push('echo "Compilacion correcta."');
  return lines.join('\n') + '\n';
}

// ============================================================
// Render del formulario
// ============================================================

var contenedor = null;
var seccionActiva = 'proyecto';   // tab vertical activo en el formulario
var salidaActiva = 'json';         // tab vertical activo en las salidas

var SECCIONES = [
  { id: 'proyecto',   icon: '◆' },
  { id: 'paths',      icon: '▤' },
  { id: 'compiler',   icon: '⚙' },
  { id: 'post',       icon: '▶' },
  { id: 'appearance', icon: '◐' },
];

function render() {
  if (!contenedor) return;
  var html = '';

  // Cabecera
  html += '<div class="compilar-cab">' +
    '<span class="rotulo">' + _('cabecera') + '</span>' +
    '<span class="meta">' + _('subcab') + '</span>' +
    '<span class="compilar-acciones">' +
      '<button type="button" class="retro-btn retro-btn--primary" id="comp-proyecto" title="Carpeta del proyecto lista para compilar: .cyd, cyd_project.ini, IMAGES/ y scripts">' + _('btn_proyecto') + '</button>' +
      '<button type="button" class="retro-mini" id="comp-importar">' + _('btn_importar') + '</button>' +
      '<button type="button" class="retro-mini" id="comp-reset">' + _('btn_reset') + '</button>' +
      '<label class="comp-check"><input type="checkbox" id="comp-check-mode"' + (checkMode ? ' checked' : '') + '> ' + _('check_label') + '</label>' +
    '</span>' +
    '</div>';

  // Cuerpo: formulario con tabs verticales (izq) + salidas con tabs verticales (der)
  html += '<div class="compilar-cuerpo">';

  // --- bloque izquierdo: tabs verticales + contenido de la sección activa ---
  html += '<div class="compilar-bloque compilar-form-bloque">';
  // Tabs verticales
  html += '<nav class="compilar-vtabs" role="tablist">';
  // Botón Generar al PRINCIPIO de los tabs (siempre visible sin scroll)
  html += '<button type="button" class="retro-btn retro-btn--primary compilar-vtab-generar" id="comp-generar">' + _('btn_generar') + '</button>';
  SECCIONES.forEach(function(s) {
    var activa = s.id === seccionActiva ? ' activa' : '';
    html += '<button type="button" class="compilar-vtab' + activa + '" ' +
      'data-seccion="' + s.id + '" role="tab" ' +
      (s.id === seccionActiva ? 'aria-selected="true"' : '') + '>' +
      '<span class="compilar-vtab-icon">' + s.icon + '</span>' +
      '<span class="compilar-vtab-label">' + _('sec_' + s.id) + '</span>' +
      '</button>';
  });
  html += '</nav>';
  // Contenido de la sección activa
  html += '<div class="compilar-vcontenido">';
  html += renderSeccion(seccionActiva);
  html += '</div>';
  html += '</div>'; // .compilar-form-bloque

  // --- bloque derecho: tabs verticales + contenido de la salida activa ---
  html += '<div class="compilar-bloque compilar-salidas-bloque">';
  html += '<nav class="compilar-vtabs compilar-vtabs-salidas" role="tablist">';
  html += '<button type="button" class="compilar-vtab' + (salidaActiva === 'json' ? ' activa' : '') + '" ' +
    'data-salida="json" role="tab">' + (es17() ? '.ini' : 'JSON') + '</button>';
  html += '<button type="button" class="compilar-vtab' + (salidaActiva === 'cmd' ? ' activa' : '') + '" ' +
    'data-salida="cmd" role="tab">comando</button>';
  html += '<button type="button" class="compilar-vtab' + (salidaActiva === 'script' ? ' activa' : '') + '" ' +
    'data-salida="script" role="tab">.cmd/.sh</button>';
  html += '</nav>';
  html += '<div class="compilar-vcontenido" id="comp-salidas-cont">';
  // Si no hay salidas generadas todavía, mostramos un placeholder
  html += '<p class="compilar-salidas-vacio">' + _('btn_generar') + ' →</p>';
  html += '</div>';
  html += '</div>'; // .compilar-salidas-bloque

  html += '</div>'; // .compilar-cuerpo

  contenedor.innerHTML = html;
  bindEventos();
}

// Render del contenido de una sección concreta del formulario
function renderSeccion(id) {
  var html = '';
  if (id === 'proyecto') {
    html += '<h3 class="compilar-seccion-titulo">' + _('sec_proyecto') + '</h3>';
    html += '<div class="compilar-campos">';
    html += campo('game_name');
    html += campo('cyd_version');
    html += campo('target');
    if (settings.cyd_version !== '1.6') html += campo('cyd_path');
    html += '</div>';
  } else if (id === 'paths') {
    html += '<h3 class="compilar-seccion-titulo">' + _('sec_paths') + '</h3>';
    html += '<div class="compilar-campos">';
    CAMPOS.filter(function(c) { return c.grupo === 'paths'; }).forEach(function(c) {
      html += campo(c.key);
    });
    html += '</div>';
  } else if (id === 'compiler') {
    html += '<h3 class="compilar-seccion-titulo">' + _('sec_compiler') + '</h3>';
    html += '<div class="compilar-campos">';
    CAMPOS.filter(function(c) { return c.grupo === 'compiler' && !c.subgrupo; }).forEach(function(c) {
      html += campo(c.key);
    });
    html += '</div>';
    // subgrupos de booleanos
    html += subgrupo('optimizacion');
    html += subgrupo('warnings');
    html += subgrupo('debug');
    html += subgrupo('compat');
  } else if (id === 'post') {
    html += '<h3 class="compilar-seccion-titulo">' + _('sec_post') + '</h3>';
    html += '<div class="compilar-campos">';
    html += campo('run_emulator');
    html += campo('backup_cyd');
    html += '</div>';
  } else if (id === 'appearance') {
    html += '<h3 class="compilar-seccion-titulo">' + _('sec_appearance') + '</h3>';
    html += '<div class="compilar-campos">';
    CAMPOS.filter(function(c) { return c.grupo === 'appearance'; }).forEach(function(c) {
      html += campo(c.key);
    });
    html += '</div>';
  }
  return html;
}

function seccion(_grupo, _full, _cols) {
  // Ya no se usa (mantenida por compatibilidad). Las secciones se renderizan
  // dentro de su propia pestaña vertical mediante renderSeccion().
  return '';
}
function subgrupo(grupo) {
  var titulos = {
    optimizacion: 'grp_optimizacion',
    warnings: 'grp_warnings',
    debug: 'grp_debug',
    compat: 'grp_compat',
  };
  var html = '<div class="compilar-subgrupo">' +
    '<div class="compilar-subgrupo-titulo">' + _(titulos[grupo] || grupo) + '</div>' +
    '<div class="compilar-subgrupo-lista">';
  CAMPOS.filter(function(c) { return c.grupo === 'compiler' && c.subgrupo === grupo; }).forEach(function(c) {
    html += campoBool(c);
  });
  html += '</div></div>';
  return html;
}

// Render de un campo individual (etiqueta + control)
function campo(key) {
  var c = CAMPOS.find(function(x) { return x.key === key; });
  if (!c) return '';
  var v = settings[key] !== undefined ? settings[key] : (c.def !== undefined ? c.def : '');
  var html = '<div class="compilar-fila" data-key="' + key + '">';
  html += '<label class="retro-label" for="cfg-' + key + '">' + _(key) + '</label>';
  html += '<div class="compilar-control">';
  if (c.tipo === 'str' || c.tipo === 'int') {
    html += '<input id="cfg-' + key + '" type="' + (c.tipo === 'int' ? 'number' : 'text') + '"' +
      ' class="retro-input"' +
      (c.tipo === 'int' && c.min !== undefined ? ' min="' + c.min + '"' : '') +
      (c.tipo === 'int' && c.max !== undefined ? ' max="' + c.max + '"' : '') +
      (c.ancho ? ' style="width:' + (c.ancho * 8 + 24) + 'px"' : '') +
      ' value="' + esc(v) + '"' +
      (c.placeholder ? ' placeholder="' + esc(c.placeholder) + '"' : '') +
      '>';
  } else if (c.tipo === 'path-dir' || c.tipo === 'path-file') {
    html += '<input id="cfg-' + key + '" type="text" class="retro-input compilar-path-input" value="' + esc(v) + '"' +
      (c.placeholder ? ' placeholder="' + esc(c.placeholder) + '"' : '') + '>';
    html += '<button type="button" class="retro-mini compilar-browse" data-key="' + key + '" data-kind="' + (c.tipo === 'path-dir' ? 'dir' : 'file') + '">…</button>';
  } else if (c.tipo === 'select') {
    html += '<select id="cfg-' + key + '" class="retro-input">';
    c.opciones.forEach(function(op) {
      html += '<option value="' + esc(op.valor) + '"' + (op.valor === v ? ' selected' : '') + '>' + _(op.label) + '</option>';
    });
    html += '</select>';
  } else if (c.tipo === 'select-radio') {
    html += '<div class="compilar-radio-group">';
    c.opciones.forEach(function(op) {
      var id = 'cfg-' + key + '-' + op.valor;
      html += '<label class="compilar-radio">' +
        '<input type="radio" name="cfg-' + key + '" id="' + id + '" value="' + esc(op.valor) + '"' + (op.valor === v ? ' checked' : '') + '>' +
        '<span>' + _(op.label) + '</span></label>';
    });
    html += '</div>';
  } else if (c.tipo === 'color') {
    html += '<input id="cfg-' + key + '" type="color" class="compilar-color-input" value="' + esc(v) + '">';
    html += '<input id="cfg-' + key + '-txt" type="text" class="retro-input compilar-color-txt" value="' + esc(v) + '" style="width:90px">';
  } else if (c.tipo === 'bool') {
    html += campoBool(c, true);
  }
  // help
  if (c.help) {
    html += '<span class="compilar-help">' + _(c.help) + '</span>';
  }
  html += '</div>';
  html += '</div>';
  return html;
}

function campoBool(c, conEtiqueta) {
  var v = settings[c.key] !== undefined ? settings[c.key] : !!c.def;
  var html = '<label class="compilar-switch' + (conEtiqueta ? ' compilar-switch-inline' : '') + '">';
  html += '<input type="checkbox" id="cfg-' + c.key + '" data-key="' + c.key + '"' + (v ? ' checked' : '') + '>';
  html += '<span class="compilar-switch-ui"></span>';
  if (conEtiqueta) {
    html += '<span class="compilar-switch-label">' + _(c.label) + '</span>';
  } else {
    html += '<span class="compilar-switch-label">' + _(c.key) + '</span>';
  }
  html += '</label>';
  return html;
}

// ============================================================
// Eventos
// ============================================================
function bindEventos() {
  // Tabs verticales del formulario (izquierda)
  contenedor.querySelectorAll('.compilar-vtab[data-seccion]').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var id = btn.dataset.seccion;
      if (id === seccionActiva) return;
      seccionActiva = id;
      // Re-render del contenido solo (sin tocar el resto)
      var cont = contenedor.querySelector('.compilar-form-bloque .compilar-vcontenido');
      if (cont) {
        cont.innerHTML = renderSeccion(id);
        // Re-bind de los eventos del contenido nuevo
        bindEventosContenido(cont);
      }
      // Actualizar clases activa de los tabs
      contenedor.querySelectorAll('.compilar-vtab[data-seccion]').forEach(function(b) {
        b.classList.toggle('activa', b.dataset.seccion === id);
        b.setAttribute('aria-selected', b.dataset.seccion === id ? 'true' : 'false');
      });
    });
  });
  // Tabs verticales de las salidas (derecha)
  contenedor.querySelectorAll('.compilar-vtab[data-salida]').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var id = btn.dataset.salida;
      if (id === salidaActiva) return;
      salidaActiva = id;
      contenedor.querySelectorAll('.compilar-vtab[data-salida]').forEach(function(b) {
        b.classList.toggle('activa', b.dataset.salida === id);
      });
      // Mostrar solo el bloque de salida correspondiente
      contenedor.querySelectorAll('.compilar-salida-bloque').forEach(function(b) {
        b.classList.toggle('activa', b.dataset.salida === id);
      });
    });
  });

  // Bind de eventos del contenido (inputs, selects, etc.)
  bindEventosContenido(contenedor);

  // Botones principales
  var btnGen = contenedor.querySelector('#comp-generar');
  if (btnGen) btnGen.addEventListener('click', generarSalidas);
  var btnProy = contenedor.querySelector('#comp-proyecto');
  if (btnProy) btnProy.addEventListener('click', function() { if (App && App.exportarProyecto) App.exportarProyecto(); });
  var btnReset = contenedor.querySelector('#comp-reset');
  if (btnReset) btnReset.addEventListener('click', function() {
    if (window.confirm('¿Restaurar los valores por defecto?')) {
      settings = defaultsPython();
      marcarNombreManual(false);
      settings.game_name = nombreDelProyecto();
      guardarSettings();
      render();
      toast(_('toast_reset'), 'exito');
    }
  });
  var btnImport = contenedor.querySelector('#comp-importar');
  if (btnImport) btnImport.addEventListener('click', function() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', function() {
      if (!input.files || !input.files[0]) return;
      var f = input.files[0];
      var reader = new FileReader();
      reader.onload = function() {
        try {
          var data = JSON.parse(String(reader.result));
          if (!data || typeof data !== 'object') throw new Error('invalid');
          for (var i = 0; i < CAMPOS.length; i++) {
            var k = CAMPOS[i].key;
            if (data[k] !== undefined) {
              settings[k] = data[k];
            }
          }
          guardarSettings();
          render();
          toast(_('toast_importado'), 'exito');
        } catch (e) {
          toast(_('toast_error_json'), 'error');
        }
      };
      reader.readAsText(f);
    });
    input.click();
  });
  // Check mode toggle
  var chkMode = contenedor.querySelector('#comp-check-mode');
  if (chkMode) chkMode.addEventListener('change', function() {
    checkMode = chkMode.checked;
  });
}

// Bind de los eventos del contenido del formulario (inputs, selects, etc.)
// Se llama tanto al render completo como al cambiar de pestaña vertical.
function bindEventosContenido(scope) {
  // Campos de texto/número
  scope.querySelectorAll('input[type=text], input[type=number]').forEach(function(inp) {
    inp.addEventListener('change', function() {
      var key = inp.id.replace(/^cfg-/, '');
      var c = CAMPOS.find(function(x) { return x.key === key; });
      if (!c) return;
      var val = inp.value;
      if (c.tipo === 'int') {
        val = parseInt(val, 10);
        if (isNaN(val)) val = c.def || 0;
        if (c.min !== undefined && val < c.min) val = c.min;
        if (c.max !== undefined && val > c.max) val = c.max;
      }
      settings[key] = val;
      if (key === 'game_name') {
        // vacío o igual al del proyecto = volver a seguir al fichero exportado
        var v = String(val).trim();
        marcarNombreManual(!!v && v !== nombreDelProyecto());
        if (!v) { settings.game_name = nombreDelProyecto(); inp.value = settings.game_name; }
      }
      guardarSettings();
    });
  });
  // Selects
  scope.querySelectorAll('select').forEach(function(sel) {
    sel.addEventListener('change', function() {
      var key = sel.id.replace(/^cfg-/, '');
      settings[key] = sel.value;
      guardarSettings();
      // Si cambia target, forzar re-render para sincronizar autoboot
      if (key === 'target') {
        // Autoboot sólo esxdos
        if (settings.target !== 'esxdos') {
          settings.autoboot = false;
        }
        render();
      }
    });
  });
  // Radios
  scope.querySelectorAll('input[type=radio]').forEach(function(r) {
    r.addEventListener('change', function() {
      var name = r.name.replace(/^cfg-/, '');
      settings[name] = r.value;
      // autoboot solo tiene sentido en esxdos
      if (name === 'target' && r.value !== 'esxdos' && settings.autoboot) settings.autoboot = false;
      guardarSettings();
      if (name === 'cyd_version') render();
    });
  });
  // Checkboxes bool
  scope.querySelectorAll('input[type=checkbox][data-key]').forEach(function(chk) {
    chk.addEventListener('change', function() {
      var key = chk.dataset.key;
      settings[key] = chk.checked;
      guardarSettings();
    });
  });
  // Color inputs
  scope.querySelectorAll('input[type=color]').forEach(function(inp) {
    inp.addEventListener('input', function() {
      var key = inp.id.replace(/^cfg-/, '');
      settings[key] = inp.value;
      var txt = scope.querySelector('#cfg-' + key + '-txt');
      if (txt) txt.value = inp.value;
      guardarSettings();
    });
  });
  scope.querySelectorAll('.compilar-color-txt').forEach(function(inp) {
    inp.addEventListener('change', function() {
      var key = inp.id.replace(/-txt$/, '').replace(/^cfg-/, '');
      settings[key] = inp.value;
      var col = scope.querySelector('#cfg-' + key);
      if (col) col.value = inp.value;
      guardarSettings();
    });
  });
  // Botones browse (en navegador no podemos abrir diálogos reales de SO,
  // pero sí <input type=file webkitdirectory> para carpetas o file para archivos)
  scope.querySelectorAll('.compilar-browse').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var key = btn.dataset.key;
      var kind = btn.dataset.kind;
      var input = document.createElement('input');
      input.type = 'file';
      if (kind === 'dir' && input.webkitdirectory !== undefined) {
        input.webkitdirectory = true;
      }
      input.addEventListener('change', function() {
        if (input.files && input.files[0]) {
          // En el navegador solo podemos obtener el nombre, no la ruta completa
          // por seguridad. Mostramos el nombre y dejamos que el usuario complete.
          var f = input.files[0];
          // Si es webkitdirectory, files[0].webkitRelativePath da la ruta relativa
          var ruta = f.webkitRelativePath || f.name;
          // Para carpetas, usamos el dirname de webkitRelativePath
          if (kind === 'dir' && f.webkitRelativePath) {
            ruta = f.webkitRelativePath.split('/')[0];
          }
          settings[key] = ruta;
          var inp = scope.querySelector('#cfg-' + key);
          if (inp) inp.value = ruta;
          guardarSettings();
        }
      });
      input.click();
    });
  });
}

function generarSalidas() {
  var cont = contenedor.querySelector('#comp-salidas-cont');
  if (!cont) return;
  var json = es17() ? generarIni() : generarJSON();
  var cmd = '# Linux / Mac / BSD:\n' + generarComandoCydc('unix') + '\n\n# Windows (cmd):\n' + generarComandoCydc('win');
  var cmdWin = generarScriptCmd();
  var cmdSh = generarScriptSh();

  // Cada salida es un .compilar-salida-bloque con data-salida.
  // Solo el bloque cuya data-salida coincide con salidaActiva se muestra.
  var html = '';
  // JSON
  html += '<div class="compilar-salida-bloque' + (salidaActiva === 'json' ? ' activa' : '') + '" data-salida="json">';
  html += '<div class="compilar-salida-cab">' +
    '<span class="compilar-salida-titulo">' + (es17() ? 'cyd_project.ini' : _('salida_json')) + '</span>' +
    '<div class="compilar-salida-botones">' +
      '<button type="button" class="retro-mini compilar-copiar" data-target="comp-out-json">' + _('btn_copiar') + '</button>' +
      '<button type="button" class="retro-mini compilar-descargar" data-target="comp-out-json" data-name="' + (es17() ? 'cyd_project.ini' : 'cyd_gui_settings.json') + '">' + _('btn_descargar') + '</button>' +
    '</div></div>';
  html += '<div class="compilar-salida-help">' + _(es17() ? 'salida_ini_help' : 'salida_json_help') + '</div>';
  html += '<pre class="cyd-code compilar-salida-pre" id="comp-out-json">' + esc(json) + '</pre>';
  html += '</div>';

  // Comando cydc
  html += '<div class="compilar-salida-bloque' + (salidaActiva === 'cmd' ? ' activa' : '') + '" data-salida="cmd">';
  html += '<div class="compilar-salida-cab">' +
    '<span class="compilar-salida-titulo">' + _('salida_cmd') + '</span>' +
    '<div class="compilar-salida-botones">' +
      '<button type="button" class="retro-mini compilar-copiar" data-target="comp-out-cmd">' + _('btn_copiar') + '</button>' +
    '</div></div>';
  html += '<div class="compilar-salida-help">' + _('salida_cmd_help') + '</div>';
  html += '<pre class="cyd-code compilar-salida-pre" id="comp-out-cmd">' + esc(cmd) + '</pre>';
  html += '</div>';

  // Script .cmd/.sh (con sub-tabs internos CMD/SH)
  html += '<div class="compilar-salida-bloque' + (salidaActiva === 'script' ? ' activa' : '') + '" data-salida="script">';
  html += '<div class="compilar-salida-cab">' +
    '<span class="compilar-salida-titulo">' + _('salida_script') + '</span>' +
    '<div class="compilar-salida-botones">' +
      '<button type="button" class="retro-mini compilar-subtab activa" data-target="comp-out-cmd-win">CMD</button>' +
      '<button type="button" class="retro-mini compilar-subtab" data-target="comp-out-cmd-sh">SH</button>' +
      '<button type="button" class="retro-mini compilar-copiar" data-target="comp-out-cmd-win">' + _('btn_copiar') + '</button>' +
      '<button type="button" class="retro-mini compilar-descargar" data-target="comp-out-cmd-win" data-name="' + (es17() ? 'compilar.cmd' : 'make_adv.cmd') + '">⇩ .cmd</button>' +
      '<button type="button" class="retro-mini compilar-descargar" data-target="comp-out-cmd-sh" data-name="' + (es17() ? 'compilar.sh' : 'make_adv.sh') + '">⇩ .sh</button>' +
    '</div></div>';
  html += '<div class="compilar-salida-help">' + _('salida_script_help') + '</div>';
  html += '<pre class="cyd-code compilar-salida-pre" id="comp-out-cmd-win">' + esc(cmdWin) + '</pre>';
  html += '<pre class="cyd-code compilar-salida-pre" id="comp-out-cmd-sh" hidden>' + esc(cmdSh) + '</pre>';
  html += '</div>';

  cont.innerHTML = html;

  // Eventos de los botones de las salidas
  cont.querySelectorAll('.compilar-copiar').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var target = document.getElementById(btn.dataset.target);
      if (target) copiarAlPortapapeles(target.textContent, btn);
    });
  });
  cont.querySelectorAll('.compilar-descargar').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var target = document.getElementById(btn.dataset.target);
      if (target) descargar(btn.dataset.name, target.textContent);
    });
  });
  // Sub-tabs CMD/SH dentro de la salida script
  cont.querySelectorAll('.compilar-subtab').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var targetId = btn.dataset.target;
      var esWin = targetId.endsWith('-win');
      var preWin = cont.querySelector('#comp-out-cmd-win');
      var preSh = cont.querySelector('#comp-out-cmd-sh');
      if (esWin) { preWin.hidden = false; preSh.hidden = true; }
      else { preWin.hidden = true; preSh.hidden = false; }
      // Actualizar botones copiar/descargar para que apunten al visible
      cont.querySelectorAll('.compilar-copiar').forEach(function(c) { c.dataset.target = targetId; });
      cont.querySelectorAll('.compilar-descargar').forEach(function(d) {
        d.dataset.target = targetId;
        d.dataset.name = es17() ? (esWin ? 'compilar.cmd' : 'compilar.sh') : (esWin ? 'make_adv.cmd' : 'make_adv.sh');
      });
      cont.querySelectorAll('.compilar-subtab').forEach(function(t) {
        t.classList.toggle('activa', t === btn);
      });
    });
  });

  toast(_('toast_generado'), 'exito');
}

// ============================================================
// API pública
// ============================================================
var Compilar = {
  init: function() {
    App = window.CYDUI.App;
    contenedor = document.getElementById('compilar-raiz');
    autodetectSettings();
    // Sincronizar el game_name del proyecto del editor con el formulario
    if (App) {
      // el nombre del juego sigue al título del proyecto mientras no se haya
      // cambiado a mano (sin reconstruir el formulario: solo el valor del campo)
      App.suscribir(function() {
        if (nombreManual) return;
        var n = nombreDelProyecto();
        if (settings.game_name === n) return;
        settings.game_name = n;
        guardarSettings();
        var inp = contenedor && contenedor.querySelector('#cfg-game_name');
        if (inp && document.activeElement !== inp) inp.value = n;
      });
    }
    render();
  },
  render: render,
  // API para que el editor pueda leer/escribir los settings si lo desea
  getSettings: function() { return JSON.parse(JSON.stringify(settings)); },
  setSettings: function(s) {
    if (!s || typeof s !== 'object') return;
    for (var i = 0; i < CAMPOS.length; i++) {
      var k = CAMPOS[i].key;
      if (s[k] !== undefined) settings[k] = s[k];
    }
    guardarSettings();
    render();
  },
  generarJSON: generarJSON,
  generarIni: generarIni,
  ficherosProyecto: ficherosProyecto,
  nombreJuego: nombreJuego,
  es17: es17,
  generarComando: generarComandoCydc,
  generarScriptCmd: generarScriptCmd,
  generarScriptSh: generarScriptSh,
};

window.CYDUI = window.CYDUI || {};
window.CYDUI.Compilar = Compilar;
})();
