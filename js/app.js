/* ============================================================
   CYD STUDIO — app.js
   Estado del editor (proyecto, selección, undo/redo, autoguardado),
   cabecera, pestañas inferiores, separadores, diálogos y avisos.
   JS puro: sin React, sin zustand, sin build.
   ============================================================ */
(function() {
'use strict';

var STORAGE_KEY = 'cyd-studio-project-v1'; // la misma clave que usaba la app: el autoguardado del navegador sigue valiendo
var HISTORY_MAX = 60;

// ---------- utilidades ----------
function clonar(x) { return JSON.parse(JSON.stringify(x)); }
// copia de un proyecto para el historial: las escenas se copian a fondo; las
// imágenes (cadenas base64 que nunca se modifican en el sitio) se comparten,
// así cada pulsación no duplica cientos de KB
function clonarProyecto(p) {
  var copia = {};
  Object.keys(p).forEach(function(k) { if (k !== 'scenes' && k !== 'images') copia[k] = clonar(p[k]); });
  copia.scenes = clonar(p.scenes || []);
  copia.images = Object.assign({}, p.images || {});
  return copia;
}
var CUERPO_NUEVO = '[[\nPAPER 0\nINK 7\nBORDER 0\nCLEAR\n]]';
function $(sel) { return document.querySelector(sel); }
function el(tag, cls, txt) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt !== undefined) e.textContent = txt;
  return e;
}
function trunc(t, n) {
  var s = String(t == null ? '' : t).trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ---------- estado ----------
var estado = {
  project: CYD.demoProject(), // primer render determinista; el autoguardado se restaura al arrancar
  selectedId: null,
  focusOptionId: null,
  focusNonce: 0,
  history: [],
  future: [],
  tab: 'simulador',
  bottomOpen: true,
  previewSceneId: null,
};

var oyentes = []; // funciones de render a notificar
var programado = false;
function notificar() {
  if (programado) return;
  programado = true;
  requestAnimationFrame(function() {
    programado = false;
    for (var i = 0; i < oyentes.length; i++) {
      try { oyentes[i](); } catch (e) { console.error('render', e); }
    }
  });
}

// ---------- validación (memo por versión del proyecto) ----------
var valCache = { proyecto: null, resultado: null };
function validacion() {
  if (valCache.proyecto !== estado.project) {
    valCache = { proyecto: estado.project, resultado: CYD.validateProject(estado.project) };
  }
  return valCache.resultado;
}

// ---------- autoguardado con retardo ----------
var saveTimer = 0;
var avisoCuota = false;
var miFirma = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); // id de esta pestaña
function guardar() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(estado.project));
    window.localStorage.setItem(STORAGE_KEY + '-tab', miFirma);
    avisoCuota = false;
  } catch (e) {
    // cuota llena (imágenes grandes) o almacenamiento bloqueado: avisar una vez
    if (!avisoCuota && App.toast) {
      avisoCuota = true;
      App.toast('No se ha podido autoguardar en el navegador', 'error',
        'El almacenamiento está lleno o bloqueado. Usa «Guardar .json» para no perder el trabajo.');
    }
  }
}
function guardarPronto() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(guardar, 600);
}
function leerGuardado() {
  try {
    var raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    var p = JSON.parse(raw);
    if (!p || !Array.isArray(p.scenes)) return null;
    return p;
  } catch (e) { return null; }
}

// ---------- confirmación de mutaciones con historial (undo/redo) ----------
var lastUndoTag = null;
var lastUndoTime = 0;
var soloTexto = false; // el último cambio fue solo escribir texto (repintado diferido del grafo)
function commit(mutate, undoTag) {
  undoTag = undoTag === undefined ? 'op' : undoTag;
  soloTexto = undoTag === 'body' || undoTag === 'title' || (typeof undoTag === 'string' && undoTag.indexOf('opt-cap-') === 0);
  var prev = estado.project;
  var next = clonarProyecto(prev);
  mutate(next);
  var now = Date.now();
  var merge = undoTag !== null && undoTag === lastUndoTag && now - lastUndoTime < 900;
  lastUndoTag = undoTag;
  lastUndoTime = now;
  estado.project = next;
  if (!merge) {
    estado.history.push(prev);
    if (estado.history.length > HISTORY_MAX) estado.history.shift();
  }
  estado.future = [];
  guardarPronto();
  notificar();
}
function mutarEscena(p, id, fn) {
  for (var i = 0; i < p.scenes.length; i++) {
    if (p.scenes[i].id === id) { fn(p.scenes[i]); return; }
  }
}

// ---------- API pública ----------
var App = {
  estado: estado,
  suscribir: function(fn) { oyentes.push(fn); },
  notificar: notificar,
  validacion: validacion,
  trunc: trunc,
  esc: esc,
  el: el,
  $: $,

  select: function(id) {
    if (id) verMovil('escena'); // en móvil, tocar una escena abre su editor
    if (estado.selectedId === id) return;
    estado.selectedId = id;
    notificar();
  },

  revealOption: function(sceneId, optionId) {
    verMovil('escena');
    estado.selectedId = sceneId;
    estado.focusOptionId = optionId;
    estado.focusNonce++;
    notificar();
  },

  // cambio genérico del proyecto con deshacer (lo usan p. ej. las imágenes)
  mutar: function(fn, undoTag) { commit(fn, undoTag === undefined ? null : undoTag); },

  setTitle: function(t) {
    commit(function(p) { p.title = t; }, 'title');
  },

  updateScene: function(id, patch, undoTag) {
    commit(function(p) { mutarEscena(p, id, function(s) { Object.assign(s, patch); }); },
      undoTag === undefined ? 'scene' : undoTag);
  },

  addScene: function(nearX, nearY) {
    if (nearX === undefined) nearX = 120;
    if (nearY === undefined) nearY = 120;
    var existentes = {};
    estado.project.scenes.forEach(function(s) { existentes[s.label] = true; });
    var n = estado.project.scenes.length + 1;
    while (existentes['Pagina' + n]) n++;
    var s = CYD.newScene({
      label: 'Pagina' + n,
      title: 'Escena ' + n,
      x: nearX, y: nearY,
      body: CUERPO_NUEVO + 'Escribe aqui el texto de la escena...',
    });
    commit(function(p) { p.scenes.push(s); }, null);
    estado.selectedId = s.id;
    notificar();
    return s.id;
  },

  duplicateScene: function(id) {
    var src = null;
    estado.project.scenes.forEach(function(s) { if (s.id === id) src = s; });
    if (!src) return;
    var existentes = {};
    estado.project.scenes.forEach(function(s) { existentes[s.label] = true; });
    var label = (src.label || 'Escena') + '_copia';
    var k = 2;
    while (existentes[label]) label = (src.label || 'Escena') + '_copia' + (k++);
    var copia = clonar(src);
    copia.id = CYD.uid();
    copia.label = label;
    copia.title = src.title + ' (copia)';
    copia.isStart = false;
    copia.x = src.x + 60;
    copia.y = src.y + 60;
    copia.options = copia.options.map(function(o) { return Object.assign({}, o, { id: CYD.uid() }); });
    commit(function(p) { p.scenes.push(copia); }, null);
    estado.selectedId = copia.id;
    notificar();
  },

  deleteScene: function(id) {
    var borrada = null;
    estado.project.scenes.forEach(function(s) { if (s.id === id) borrada = s; });
    commit(function(p) {
      p.scenes = p.scenes.filter(function(s) { return s.id !== id; });
      // si era la inicial, la primera que queda pasa a serlo
      if (borrada && borrada.isStart && p.scenes.length && !p.scenes.some(function(s) { return s.isStart; })) {
        p.scenes[0].isStart = true;
      }
    }, null);
    if (estado.selectedId === id) estado.selectedId = null;
    var lbl = borrada ? borrada.label.trim() : '';
    if (lbl) {
      var rotos = 0;
      estado.project.scenes.forEach(function(s) {
        s.options.forEach(function(o) { if (o.target.trim() === lbl) rotos++; });
        rotos += CYD.labelRefCount ? CYD.labelRefCount(s.body, lbl) : 0;
      });
      if (rotos) toast('Escena borrada: ' + rotos + ' enlace(s) a #' + lbl + ' quedan rotos', 'aviso', 'Puedes deshacer con Ctrl+Z.');
    }
    if (borrada && borrada.isStart && estado.project.scenes.length) {
      toast('La escena inicial ahora es «' + estado.project.scenes[0].title + '»', 'info');
    }
    notificar();
  },

  // renombra las referencias a una etiqueta (opciones de la UI y GOTO / GOSUB /
  // OPTION / CHOOSE ... THEN escritos en los textos) tras cambiarla en una escena
  renameLabelRefs: function(viejo, nuevo) {
    if (!viejo || !nuevo || viejo === nuevo) return 0;
    var n = 0;
    commit(function(p) {
      p.scenes.forEach(function(s) {
        s.options.forEach(function(o) { if (o.target.trim() === viejo) { o.target = nuevo; n++; } });
        var r = CYD.renameLabelInBody(s.body, viejo, nuevo);
        if (r.count) { s.body = r.body; n += r.count; }
      });
    }, null);
    return n;
  },

  setStart: function(id) {
    commit(function(p) { p.scenes.forEach(function(s) { s.isStart = s.id === id; }); }, null);
  },

  setScenePos: function(id, x, y) {
    commit(function(p) { mutarEscena(p, id, function(s) { s.x = x; s.y = y; }); }, null);
  },

  autoLayout: function() {
    commit(function(p) {
      var start = null;
      for (var i = 0; i < p.scenes.length; i++) { if (p.scenes[i].isStart) { start = p.scenes[i]; break; } }
      if (!start && p.scenes.length) start = p.scenes[0];
      if (!start) return;
      var porEtiqueta = {};
      p.scenes.forEach(function(s) { if (s.label) porEtiqueta[s.label] = s; });
      var niveles = {}; niveles[start.id] = 0;
      var cola = [start.id];
      while (cola.length) {
        var cur = cola.shift();
        var escena = null;
        for (var i = 0; i < p.scenes.length; i++) { if (p.scenes[i].id === cur) { escena = p.scenes[i]; break; } }
        if (!escena) continue;
        var lvl = niveles[cur] || 0;
        var destinos = escena.options.map(function(o) { return o.target.trim(); });
        var re = /(?:GOTO|GOSUB)\s+([A-Za-z][A-Za-z0-9_]*)/g, m;
        while ((m = re.exec(escena.body))) destinos.push(m[1]);
        destinos.forEach(function(t) {
          var dest = porEtiqueta[t];
          if (dest && niveles[dest.id] === undefined) {
            niveles[dest.id] = lvl + 1;
            cola.push(dest.id);
          }
        });
      }
      var porNivel = {};
      var maxNivel = 0;
      Object.keys(niveles).forEach(function(k) { maxNivel = Math.max(maxNivel, niveles[k]); });
      p.scenes.forEach(function(s) {
        // las escenas a las que no se llega desde el inicio, en una columna aparte
        var lvl = niveles[s.id] !== undefined ? niveles[s.id] : maxNivel + 1;
        var idx = porNivel[lvl] || 0;
        porNivel[lvl] = idx + 1;
        s.x = 40 + lvl * 300;
        s.y = 40 + idx * 200;
      });
    }, null);
  },

  addOption: function(sceneId) {
    commit(function(p) {
      mutarEscena(p, sceneId, function(s) { s.options.push({ id: CYD.uid(), caption: '', target: '' }); });
    });
  },

  updateOption: function(sceneId, optId, patch, undoTag) {
    commit(function(p) {
      mutarEscena(p, sceneId, function(s) {
        for (var i = 0; i < s.options.length; i++) {
          if (s.options[i].id === optId) { Object.assign(s.options[i], patch); return; }
        }
      });
    }, undoTag === undefined ? 'option' : undoTag);
  },

  removeOption: function(sceneId, optId) {
    commit(function(p) {
      mutarEscena(p, sceneId, function(s) { s.options = s.options.filter(function(o) { return o.id !== optId; }); });
    }, null);
  },

  moveOption: function(sceneId, optId, dir) {
    commit(function(p) {
      mutarEscena(p, sceneId, function(s) {
        var i = -1, j;
        for (var k = 0; k < s.options.length; k++) { if (s.options[k].id === optId) { i = k; break; } }
        j = i + dir;
        if (i === -1 || j < 0 || j >= s.options.length) return;
        var o = s.options.splice(i, 1)[0];
        s.options.splice(j, 0, o);
      });
    }, null);
  },

  undo: function() {
    if (!estado.history.length) return;
    clearTimeout(saveTimer);
    var prev = estado.history.pop();
    estado.future.unshift(estado.project);
    if (estado.future.length > HISTORY_MAX) estado.future.pop();
    estado.project = prev;
    lastUndoTag = null;
    guardarPronto();
    notificar();
  },

  redo: function() {
    if (!estado.future.length) return;
    var next = estado.future.shift();
    estado.history.push(estado.project);
    estado.project = next;
    lastUndoTag = null;
    guardarPronto();
    notificar();
  },

  loadDemo: function() {
    var demo = CYD.demoProject();
    CYD.migrateProject(demo);
    estado.project = demo;
    estado.selectedId = demo.scenes.length ? demo.scenes[0].id : null;
    estado.history = []; estado.future = [];
    lastUndoTag = null;
    guardarPronto();
    notificar();
  },

  newProject: function() {
    var s = CYD.newScene({
      label: 'Inicio',
      title: 'Primera escena',
      isStart: true,
      x: 80, y: 80,
      body: CUERPO_NUEVO + 'Escribe aqui el texto de tu primer parrafo...',
    });
    estado.project = { title: 'Mi librojuego', syntax: CYD.SYNTAX_VERSION, images: {}, scenes: [s] };
    estado.selectedId = s.id;
    estado.history = []; estado.future = [];
    lastUndoTag = null;
    guardarPronto();
    notificar();
  },

  loadProject: function(p) {
    CYD.migrateProject(p);
    estado.project = p;
    estado.selectedId = p.scenes.length ? p.scenes[0].id : null;
    estado.history = []; estado.future = [];
    lastUndoTag = null;
    notificar();
  },

  // escena que está ejecutando el simulador (se ilumina en el grafo).
  // Ligero: solo cambia la clase de la tarjeta y, si está fuera de la
  // vista, desplaza el grafo hasta ella (sin reconstruir nada).
  setPreviewSceneId: function(id) {
    if (estado.previewSceneId === id) return;
    estado.previewSceneId = id;
    if (CYDUI.Grafo) CYDUI.Grafo.resaltar(id);
  },

  // "▶ Probar desde aquí": abre el simulador y lanza la escena
  requestRun: function(sceneId) {
    App.openTab('simulador');
    if (CYDUI.Simulador) CYDUI.Simulador.ejecutar(sceneId);
  },

  // ---------- pestañas inferiores ----------
  openTab: function(id) {
    estado.tab = id;
    estado.bottomOpen = true;
    verMovil('herramientas');
    pintarPestanas();
  },
  setBottomOpen: function(v) {
    estado.bottomOpen = v;
    // al plegar/desplegar se limpian los tamaños fijados arrastrando el
    // separador: si no, los flexGrow inline impiden colapsar el panel
    $('#zona-trabajo').style.flexGrow = '';
    $('#panel-herramientas').style.flexGrow = '';
    $('#panel-herramientas').style.flexBasis = '';
    pintarPestanas();
  },
};

window.CYDUI = window.CYDUI || {};
window.CYDUI.App = App;

// ============================================================
// CABECERA
// ============================================================
function pintarCabecera() {
  var v = validacion();
  var total = v.stats.errors + v.stats.warnings;
  var chip = $('#chip-estado');
  chip.classList.remove('retro-btn--danger', 'retro-btn--accent');
  if (v.stats.errors > 0) {
    chip.classList.add('retro-btn--danger');
    chip.textContent = '✖ ' + v.stats.errors;
  } else if (total > 0) {
    chip.classList.add('retro-btn--accent');
    chip.textContent = '⚠ ' + total;
  } else {
    chip.textContent = '✓ OK';
  }

  $('#btn-undo').disabled = estado.history.length === 0;
  $('#btn-redo').disabled = estado.future.length === 0;

  var titulo = $('#titulo-juego');
  if (document.activeElement !== titulo && titulo.value !== estado.project.title) {
    titulo.value = estado.project.title;
  }

  // badge de la pestaña Validación
  var badge = $('#pestana-validacion-n');
  if (total > 0) {
    badge.hidden = false;
    badge.textContent = String(total);
    badge.classList.toggle('errores', v.stats.errors > 0);
  } else {
    badge.hidden = true;
  }

  pintarStatusBar();
}

// ============================================================
// STATUS BAR (versión del editor, proyecto activo, escenas)
// ============================================================
var EDITOR_VERSION = '2.0.0';
function pintarStatusBar() {
  var sVersion = $('#status-version');
  var sProyecto = $('#status-proyecto');
  var sEscenas = $('#status-escenas');
  if (sVersion) sVersion.textContent = 'CYD Studio v' + EDITOR_VERSION;
  if (sProyecto) {
    var titulo = estado.project && estado.project.title && estado.project.title.trim()
      ? estado.project.title.trim()
      : 'Sin proyecto';
    sProyecto.textContent = titulo;
  }
  if (sEscenas) {
    var n = estado.project && Array.isArray(estado.project.scenes) ? estado.project.scenes.length : 0;
    sEscenas.textContent = n + (n === 1 ? ' escena' : ' escenas');
  }
}

// ============================================================
// PESTAÑAS INFERIORES
// ============================================================
function pintarPestanas() {
  document.querySelectorAll('.pestana').forEach(function(b) {
    b.classList.toggle('activa', b.dataset.tab === estado.tab);
  });
  document.querySelectorAll('.panel-tab').forEach(function(p) {
    p.classList.toggle('activa', p.dataset.panel === estado.tab && estado.bottomOpen);
  });
  $('#btn-plegar').textContent = estado.bottomOpen ? '▾ plegar' : '▴ desplegar';
  $('#cuerpo').classList.toggle('plegado', !estado.bottomOpen);
  // al mostrar el simulador hay que re-medir el área (el canvas escala con el panel)
  if (estado.tab === 'simulador' && estado.bottomOpen && CYDUI.Simulador) {
    requestAnimationFrame(function() { CYDUI.Simulador.remedir(); });
  }
}

// ============================================================
// MÓVIL: un solo panel visible (grafo | escena | herramientas).
// En escritorio el atributo no tiene efecto: el CSS solo lo usa bajo 768 px.
// ============================================================
function verMovil(p) {
  var cuerpo = $('#cuerpo');
  if (cuerpo.dataset.movil === p) return;
  cuerpo.dataset.movil = p;
  document.querySelectorAll('#nav-movil button').forEach(function(b) {
    b.classList.toggle('activa', b.dataset.movil === p);
  });
  // el grafo y el simulador se miden al pintarse: si estaban ocultos, hay que rehacerlo
  if (p === 'grafo' && CYDUI.Grafo) requestAnimationFrame(function() { CYDUI.Grafo.render(); });
  if (p === 'herramientas' && CYDUI.Simulador) requestAnimationFrame(function() { CYDUI.Simulador.remedir(); });
}

// ============================================================
// DIÁLOGO DE CONFIRMACIÓN (promesa)
// ============================================================
var resolverModal = null;
function confirmar(opts) {
  return new Promise(function(res) {
    resolverModal = res;
    $('#modal-titulo').textContent = opts.titulo;
    $('#modal-titulo').classList.toggle('peligro', !!opts.peligro);
    $('#modal-texto').innerHTML = opts.texto || '';
    var ok = $('#modal-aceptar');
    ok.textContent = opts.okLabel || 'Aceptar';
    ok.classList.toggle('retro-btn--accent', !opts.peligro);
    ok.classList.toggle('retro-btn--danger', !!opts.peligro);
    $('#modal').hidden = false;
    ok.focus();
  });
}
function cerrarModal(valor) {
  $('#modal').hidden = true;
  if (resolverModal) { resolverModal(valor); resolverModal = null; }
}

// ============================================================
// AVISOS (toasts)
// ============================================================
var ICONO = { exito: '✓', aviso: '⚠', error: '✖', info: 'ℹ' };
function toast(mensaje, tipo, descripcion) {
  tipo = tipo || 'exito';
  var t = el('div', 'toast ' + tipo);
  t.appendChild(el('span', '', ICONO[tipo] || '·'));
  var caja = el('div');
  caja.appendChild(el('span', '', mensaje));
  if (descripcion) {
    caja.appendChild(document.createElement('br'));
    caja.appendChild(el('span', 't-desc', descripcion));
  }
  t.appendChild(caja);
  $('#toasts').appendChild(t);
  setTimeout(function() {
    if (t.parentNode) t.parentNode.removeChild(t);
  }, tipo === 'error' ? 7000 : 4000);
}
App.toast = toast;
App.confirmar = confirmar;
App.pintarStatusBar = pintarStatusBar;
App.EDITOR_VERSION = EDITOR_VERSION;
App.setMensajeStatus = function(msg) {
  var el = $('#status-mensaje');
  if (el) el.textContent = msg || '';
};

// ============================================================
// CARGAR / EXPORTAR .CYD
// ============================================================
function descargarBlob(blob, nombre) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
}
App.descargarBlob = descargarBlob;
App.nombreFichero = function() { return CYD.sanitizeFilename(estado.project.title); };

/**
 * Carpeta del proyecto en un .zip. Con CYD 1.7+ (pestaña Compilar) es una
 * carpeta «Nombre/» lista para make_adv: Nombre.cyd, cyd_project.ini, IMAGES/
 * y los scripts compilar.sh / compilar.cmd. Con CYD 1.6, el .cyd e IMAGES/
 * para descomprimir en la carpeta de CYD.
 */
function exportarProyecto() {
  var Cp = CYDUI.Compilar;
  var es17 = !Cp || !Cp.es17 || Cp.es17();
  var nombre = Cp && Cp.nombreJuego ? Cp.nombreJuego() : App.nombreFichero();
  var pre = es17 ? nombre + '/' : '';
  var texto = CYD.compileProject(estado.project);
  var imgs = estado.project.images || {};
  var nums = Object.keys(imgs).filter(function(k) { return /^\d+$/.test(k) && +k <= 255; })
    .sort(function(x, y) { return x - y; });
  var ficheros = [{ nombre: pre + nombre + '.cyd', datos: new TextEncoder().encode(texto) }];
  nums.forEach(function(k) {
    ficheros.push({ nombre: pre + 'IMAGES/' + ('00' + k).slice(-3) + '.scr', datos: CYD.scrFromBase64(imgs[k]) });
  });
  if (Cp && Cp.ficherosProyecto) {
    Cp.ficherosProyecto().forEach(function(f) { ficheros.push({ nombre: pre + f.nombre, datos: f.datos }); });
  }
  descargarBlob(CYD.crearZip(ficheros), nombre + '.zip');
  var v = validacion();
  toast('"' + nombre + '.zip" descargado', v.stats.errors ? 'aviso' : 'exito',
    (es17
      ? 'Carpeta de proyecto para CYD 1.7+: descomprímela junto a ChooseYourDestiny y ejecuta ' + nombre + '/compilar.sh (o compilar.cmd).'
      : 'Descomprímelo dentro de la carpeta de ChooseYourDestiny (CYD 1.6).') +
    (v.stats.errors ? ' Ojo: hay ' + v.stats.errors + ' error(es) en Validación.' : ''));
}
App.exportarProyecto = exportarProyecto;

function exportarCyd() {
  var imgs = estado.project.images || {};
  // con imágenes, el .cyd solo no basta: se descarga la carpeta del proyecto
  if (Object.keys(imgs).some(function(k) { return /^\d+$/.test(k) && +k <= 255; })) {
    exportarProyecto();
    return;
  }
  var texto = CYD.compileProject(estado.project);
  var nombre = App.nombreFichero();
  var v = validacion();
  descargarBlob(new Blob([texto], { type: 'text/plain;charset=utf-8' }), nombre + '.cyd');
  if (v.stats.errors > 0) {
    toast('.cyd exportado con ' + v.stats.errors + ' error(es): revísalos en Validación', 'aviso',
      'El compilador CYD puede rechazar el archivo hasta corregirlos.');
  } else {
    toast('Archivo "' + nombre + '.cyd" descargado', 'exito',
      'Para compilarlo con CYD 1.7+ necesita una carpeta de proyecto: usa «⇩ Proyecto .zip» en la pestaña Compilar.');
  }
}

// proyecto completo (escenas, posiciones, imágenes) para seguir editando otro día
function guardarJson() {
  var nombre = App.nombreFichero();
  var datos = Object.assign({ formato: 'cyd-studio-proyecto', version: 1 }, estado.project);
  descargarBlob(new Blob([JSON.stringify(datos, null, 1)], { type: 'application/json' }), nombre + '.cydproj.json');
  toast('Proyecto guardado como "' + nombre + '.cydproj.json"', 'exito',
    'Incluye posiciones del grafo e imágenes. Ábrelo con «Cargar».');
}

function alElegirFichero(ev) {
  var f = ev.target.files && ev.target.files[0];
  ev.target.value = ''; // permite volver a elegir el mismo archivo
  if (!f) return;
  f.text().then(function(texto) {
    var res;
    if (/\.json$/i.test(f.name) || /^\s*\{/.test(texto)) {
      var p = JSON.parse(texto);
      if (!p || !Array.isArray(p.scenes)) throw new Error('json sin escenas');
      delete p.formato; delete p.version;
      CYD.migrateProject(p);
      res = { project: p, warnings: [] };
    } else {
      res = CYD.importProjectFromCyd(texto, f.name.replace(/\.[^.]*$/, ''));
    }
    if (!res || !res.project || res.project.scenes.length === 0) throw new Error('sin escenas');
    return confirmar({
      titulo: '¿CARGAR ARCHIVO?',
      texto: 'Se sustituirá el proyecto actual por <span class="destacado">' + esc(f.name) +
        '</span> (' + res.project.scenes.length + ' escenas). Si no has exportado el proyecto actual, se perderá.',
      okLabel: 'Cargar',
    }).then(function(si) {
      if (!si) return;
      App.loadProject(res.project);
      guardar(); // el proyecto cargado pasa a ser el autoguardado de este navegador
      if (CYDUI.Grafo) requestAnimationFrame(function() { CYDUI.Grafo.encajar(); });
      toast('"' + f.name + '" cargado', 'exito',
        res.project.scenes.length + ' escenas importadas' +
        (res.legacy ? ' (formato antiguo de CYD Studio convertido a sintaxis CYD real)' : '') +
        (res.warnings && res.warnings.length ? '. Avisos: ' + res.warnings.join('; ') : '') + '.');
    });
  }).catch(function() {
    toast('No he podido leer ese archivo .cyd', 'error',
      'Comprueba que es un librojuego CYD en texto plano o un proyecto .json de CYD Studio.');
  });
}

// ============================================================
// SEPARADORES REDIMENSIONABLES
// ============================================================
function activarSplitter(splitter, horizontal, aplicar) {
  splitter.addEventListener('pointerdown', function(ev) {
    ev.preventDefault();
    splitter.setPointerCapture(ev.pointerId);
    document.body.style.userSelect = 'none';
    function mover(e) { aplicar(e); }
    function soltar(e) {
      splitter.removeEventListener('pointermove', mover);
      splitter.removeEventListener('pointerup', soltar);
      splitter.removeEventListener('pointercancel', soltar);
      document.body.style.userSelect = '';
      if (CYDUI.Simulador) CYDUI.Simulador.remedir();
    }
    splitter.addEventListener('pointermove', mover);
    splitter.addEventListener('pointerup', soltar);
    splitter.addEventListener('pointercancel', soltar);
    aplicar(ev);
  });
}

function limitar(x, a, b) { return Math.max(a, Math.min(b, x)); }

function aplicarSplitY(ev) {
  var cuerpo = $('#cuerpo').getBoundingClientRect();
  var pct = limitar(((ev.clientY - cuerpo.top) / cuerpo.height) * 100, 20, 88);
  $('#zona-trabajo').style.flexGrow = String(pct);
  $('#panel-herramientas').style.flexGrow = String(100 - pct);
  $('#panel-herramientas').style.flexBasis = '0%';
}
function aplicarSplitX(ev) {
  // el ancho se reparte entre la columna izquierda (grafo + herramientas)
  // y el panel de escenas, que ahora llega hasta abajo
  var cuerpo = $('#cuerpo').getBoundingClientRect();
  var pct = limitar(((ev.clientX - cuerpo.left) / cuerpo.width) * 100, 40, 86);
  var escenaPct = 100 - pct;
  if (escenaPct > 60) { escenaPct = 60; pct = 40; }
  if (escenaPct < 14) { escenaPct = 14; pct = 86; }
  $('#cuerpo-izquierda').style.flexGrow = String(pct);
  $('#panel-escena').style.flex = '0 0 ' + escenaPct + '%';
}

// ============================================================
// ARRANQUE
// ============================================================
function arrancar() {
  // restaurar el proyecto autoguardado
  var guardado = leerGuardado();
  var convertidas = 0;
  if (guardado) {
    try { convertidas = CYD.migrateProject(guardado); estado.project = guardado; }
    catch (e) { console.error('autoguardado ilegible', e); }
  } else {
    CYD.migrateProject(estado.project);
  }
  if (convertidas) {
    setTimeout(function() {
      toast('Proyecto actualizado a la sintaxis real de CYD', 'info',
        convertidas + ' escena(s) usaban bloques "[ ]" de un corchete o comentarios "//", que el compilador no entiende; ' +
        'ahora son "[[ ]]" y "/* */".');
    }, 300);
    guardarPronto();
  }
  // no perder la última edición al cerrar o cambiar de pestaña
  window.addEventListener('beforeunload', function() { if (saveTimer) guardar(); });
  document.addEventListener('visibilitychange', function() { if (document.hidden && saveTimer) guardar(); });
  // otra pestaña con el editor ha guardado encima: avisar (no se recarga solo)
  window.addEventListener('storage', function(e) {
    if (e.key === STORAGE_KEY + '-tab' && e.newValue && e.newValue !== miFirma) {
      toast('Otra pestaña de CYD Studio ha guardado su proyecto', 'aviso',
        'El autoguardado es uno por navegador: lo que guarde la última pestaña sustituye a lo anterior. Trabaja en una sola pestaña o usa «Guardar .json».');
    }
  });

  // cabecera
  $('#titulo-juego').value = estado.project.title;
  $('#titulo-juego').addEventListener('input', function(e) { App.setTitle(e.target.value); });
  $('#chip-estado').addEventListener('click', function() { App.openTab('validacion'); });
  $('#btn-undo').addEventListener('click', App.undo);
  $('#btn-redo').addEventListener('click', App.redo);

  $('#btn-nuevo').addEventListener('click', function() {
    confirmar({
      titulo: '¿PROYECTO NUEVO?',
      texto: 'Se creará un proyecto vacío con una primera escena inicial.',
      okLabel: 'Crear',
    }).then(function(si) {
      if (si) { App.newProject(); toast('Proyecto nuevo creado', 'exito'); }
    });
  });
  $('#btn-ejemplo').addEventListener('click', function() {
    confirmar({
      titulo: '¿CARGAR EJEMPLO?',
      texto: 'Se sustituirá el proyecto actual por "La Cripta del Spectrum", la micro-aventura ' +
        'de demostración. Tu proyecto actual se perderá (está solo guardado en este navegador).',
      okLabel: 'Cargar',
    }).then(function(si) {
      if (si) { App.loadDemo(); toast('Ejemplo cargado: La Cripta del Spectrum', 'exito'); }
    });
  });
  $('#btn-cargar').addEventListener('click', function() { $('#fichero-cyd').click(); });
  $('#fichero-cyd').addEventListener('change', alElegirFichero);
  $('#btn-export').addEventListener('click', exportarCyd);
  if ($('#btn-json')) $('#btn-json').addEventListener('click', guardarJson);

  // pestañas
  document.querySelectorAll('.pestana').forEach(function(b) {
    b.addEventListener('click', function() { App.openTab(b.dataset.tab); });
  });
  $('#btn-plegar').addEventListener('click', function() { App.setBottomOpen(!estado.bottomOpen); });

  // móvil: barra de paneles y menú ☰ de la cabecera
  document.querySelectorAll('#nav-movil button').forEach(function(b) {
    b.addEventListener('click', function() {
      if (b.dataset.movil === 'herramientas' && !estado.bottomOpen) App.setBottomOpen(true);
      verMovil(b.dataset.movil);
    });
  });
  function menuMovil(abierto) {
    $('#cabecera').classList.toggle('menu-abierto', abierto);
    $('#btn-menu').setAttribute('aria-expanded', String(abierto));
  }
  $('#btn-menu').addEventListener('click', function() {
    menuMovil(!$('#cabecera').classList.contains('menu-abierto'));
  });
  $('#cabecera-derecha').addEventListener('click', function(e) {
    if (e.target.closest('button')) menuMovil(false);
  });

  // modal
  $('#modal-cancelar').addEventListener('click', function() { cerrarModal(false); });
  $('#modal-aceptar').addEventListener('click', function() { cerrarModal(true); });
  $('#modal').addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { e.preventDefault(); cerrarModal(false); }
    if (e.key === 'Enter') {
      // Enter activa el botón que tiene el foco (Cancelar cancela)
      e.preventDefault();
      cerrarModal(document.activeElement !== $('#modal-cancelar'));
    }
  });
  $('#modal').querySelector('.modal-fondo').addEventListener('click', function() { cerrarModal(false); });

  // separadores
  activarSplitter($('#splitter-y'), false, aplicarSplitY);
  activarSplitter($('#splitter-x'), true, aplicarSplitX);

  // atajos de teclado (fuera de campos de texto)
  window.addEventListener('keydown', function(e) {
    var t = document.activeElement;
    var escribiendo = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (escribiendo) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) App.redo(); else App.undo();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      App.redo();
    }
    if (!$('#modal').hidden) return;
    var sel = estado.selectedId;
    var hay = sel && estado.project.scenes.some(function(s) { return s.id === sel; });
    if (hay && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      App.duplicateScene(sel);
    }
    if (hay && (e.key === 'Delete' || e.key === 'Supr') && estado.project.scenes.length > 1) {
      e.preventDefault();
      var escena = estado.project.scenes.filter(function(s) { return s.id === sel; })[0];
      confirmar({
        titulo: '¿ELIMINAR ESCENA?', peligro: true, okLabel: 'Eliminar',
        texto: 'Se borrará la escena "' + esc(escena.title) + '" con todas sus opciones. Puedes deshacerlo con Ctrl+Z.',
      }).then(function(si) { if (si) App.deleteScene(sel); });
    }
  });

  // módulos de la interfaz
  if (CYDUI.Grafo) CYDUI.Grafo.init();
  if (CYDUI.Escena) CYDUI.Escena.init();
  if (CYDUI.Simulador) CYDUI.Simulador.init();
  if (CYDUI.Paneles) CYDUI.Paneles.init();
  if (CYDUI.Compilar) CYDUI.Compilar.init();
  if (CYDUI.Imagenes) CYDUI.Imagenes.init();

  // renders en cada cambio
  var grafoTimer = 0;
  App.suscribir(function() {
    pintarCabecera();
    if (CYDUI.Grafo) {
      // al escribir texto el grafo (caro de reconstruir) se repinta al parar de teclear
      clearTimeout(grafoTimer);
      var diferir = soloTexto;
      soloTexto = false;
      if (diferir) {
        grafoTimer = setTimeout(function() { CYDUI.Grafo.render(); }, 250);
      } else {
        CYDUI.Grafo.render();
      }
    }
    if (CYDUI.Escena) CYDUI.Escena.render();
    if (CYDUI.Paneles) CYDUI.Paneles.renderValidacion();
  });

  pintarCabecera();
  pintarPestanas();
  if (CYDUI.Paneles) CYDUI.Paneles.construirChuleta();
  if (CYDUI.Grafo) CYDUI.Grafo.render();
  if (CYDUI.Grafo) CYDUI.Grafo.encajar();
  if (CYDUI.Escena) CYDUI.Escena.render();
  if (CYDUI.Paneles) CYDUI.Paneles.renderValidacion();
}

App.arrancar = arrancar;
})();
