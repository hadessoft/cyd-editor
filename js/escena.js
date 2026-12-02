/* ============================================================
   CYD STUDIO — escena.js
   Panel derecho: edición de la escena seleccionada (título,
   etiqueta, cuerpo, opciones, inicio) + editor de texto CYD con
   resaltado de sintaxis, barra de fragmentos y autocompletado.
   JS puro: sin React.
   ============================================================ */
(function() {
'use strict';

var App = null;
var raiz = null;
var dom = null;       // referencias al DOM construido
var escenaActual = null;
var firmaOpciones = '';
var ultimoFocusNonce = -1;
var charW = 7.8;

// ---------- resaltado de sintaxis (misma semántica que el compilador real) ----------
// Solo "[[" abre código y solo "]]" lo cierra; los comentarios son /* */.
function resaltarCodigo(raw, segs) {
  var i = 0;
  while (i < raw.length) {
    var ci = raw.indexOf('/*', i);
    var trozo = ci === -1 ? raw.slice(i) : raw.slice(i, ci);
    trozo.split('\n').forEach(function(linea, li) {
      if (li > 0) segs.push({ t: '\n', c: 't-text' });
      if (!linea) return;
      var t = linea.trim();
      var cls = !t ? 't-dim' : (/^#|^LABEL\b/i.test(t) ? 't-label' : 't-cmd');
      segs.push({ t: linea, c: cls });
    });
    if (ci === -1) break;
    var cf = raw.indexOf('*/', ci + 2);
    var fin = cf === -1 ? raw.length : cf + 2;
    segs.push({ t: raw.slice(ci, fin), c: 't-comment' });
    i = fin;
  }
}
function resaltar(src) {
  var segs = [];
  var i = 0, buf = '';
  function vaciar() { if (buf) { segs.push({ t: buf, c: 't-text' }); buf = ''; } }
  while (i < src.length) {
    if (src[i] === '[' && src[i + 1] === '[') {
      var fin = src.indexOf(']]', i + 2);
      vaciar();
      if (fin === -1) { segs.push({ t: src.slice(i), c: 't-err' }); i = src.length; break; }
      segs.push({ t: '[[', c: 't-bracket' });
      resaltarCodigo(src.slice(i + 2, fin), segs);
      segs.push({ t: ']]', c: 't-bracket' });
      i = fin + 2;
    } else {
      buf += src[i];
      i++;
    }
  }
  vaciar();
  return segs;
}

function pintarResaltado() {
  if (!dom || !escenaActual) return;
  var html = '';
  resaltar(escenaActual.body).forEach(function(s) {
    html += '<span class="' + s.c + '">' + App.esc(s.t) + '</span>';
  });
  dom.pre.innerHTML = html + '\n ';
}

// ---------- autocompletado ----------
var sugerencia = null; // { modo, items, from, sel }
var CMD_ITEMS = CYD.CYD_COMMANDS.map(function(c) { return c.name; });
// Mapa nombre → objeto completo del comando (para mostrar sintaxis y descripción)
var CMD_POR_NOMBRE = {};
CYD.CYD_COMMANDS.forEach(function(c) {
  // Algunos nombres tienen sufijos como "OPTION GOTO" o "CHOOSE IF WAIT":
  // indexamos por el nombre completo y también por la primera palabra.
  CMD_POR_NOMBRE[c.name] = c;
  var primera = c.name.split(/\s+/)[0];
  if (!CMD_POR_NOMBRE[primera]) CMD_POR_NOMBRE[primera] = c;
});

function calcularSugerencia(texto, caret, etiquetas) {
  var antes = texto.slice(0, caret);
  // ¿el cursor está dentro de un bloque de código [[ ... ?
  var openIdx = antes.lastIndexOf('[[');
  if (openIdx === -1 || antes.lastIndexOf(']]') > openIdx) return null;
  var dentro = antes.slice(openIdx + 2);
  if (dentro.lastIndexOf('/*') > dentro.lastIndexOf('*/')) return null; // dentro de un comentario
  var m = /#([A-Za-z][A-Za-z0-9_]*)$/.exec(dentro);
  if (m) {
    var q = m[1].toLowerCase();
    var items = etiquetas.filter(function(l) { return l.toLowerCase().indexOf(q) === 0; }).slice(0, 8);
    if (items.length) return { modo: 'label', items: items, from: caret - m[1].length };
    return null;
  }
  var g = /(?:^|[:\s,])(?:GOTO|GOSUB)\s+([A-Za-z0-9_]*)$/i.exec(dentro);
  if (g) {
    var q2 = g[1].toLowerCase();
    var items2 = etiquetas.filter(function(l) { return l.toLowerCase().indexOf(q2) === 0; }).slice(0, 8);
    if (items2.length) return { modo: 'label', items: items2, from: caret - g[1].length };
    return null;
  }
  var w = /([A-Za-z]*)$/.exec(dentro);
  var q3 = (w && w[1]) ? w[1].toLowerCase() : '';
  if (!q3) return null;
  var items3 = CMD_ITEMS.filter(function(c) { return c.toLowerCase().indexOf(q3) === 0; }).slice(0, 8);
  if (!items3.length) return null;
  return { modo: 'cmd', items: items3, from: caret - q3.length };
}

function refrescarSugerencia() {
  if (!dom || !escenaActual) return;
  var ta = dom.ta;
  var st = calcularSugerencia(ta.value, ta.selectionStart, etiquetasDelProyecto());
  if (!st) { ocultarSugerencia(); return; }
  sugerencia = { modo: st.modo, items: st.items, from: st.from, sel: 0 };
  var antes = ta.value.slice(0, ta.selectionStart);
  var linea = (antes.match(/\n/g) || []).length;
  var ultNl = antes.lastIndexOf('\n');
  var col = ta.selectionStart - (ultNl + 1);
  dom.sug.style.left = Math.max(4, col * charW - ta.scrollLeft) + 'px';
  dom.sug.style.top = ((linea + 1) * 20 - ta.scrollTop + 4) + 'px';
  dom.sug.hidden = false;
  pintarSugerencia();
}
function pintarSugerencia() {
  var html = '';
  sugerencia.items.forEach(function(it, i) {
    var sel = i === sugerencia.sel ? ' sel' : '';
    if (sugerencia.modo === 'cmd') {
      // Buscar el objeto completo del comando para mostrar sintaxis y desc.
      var cmd = CMD_POR_NOMBRE[it];
      var sintaxis = cmd ? cmd.syntax : it;
      var desc = cmd ? cmd.desc : '';
      html += '<li><button type="button" data-i="' + i + '" class="' + sel + '">' +
        '<span class="tipo">cmd</span>' +
        '<span class="sug-cont">' +
          '<span class="sug-nombre">' + App.esc(it) + '</span>' +
          '<span class="sug-sintaxis">' + App.esc(sintaxis) + '</span>' +
          (desc ? '<span class="sug-desc">' + App.esc(desc) + '</span>' : '') +
        '</span>' +
        '</button></li>';
    } else {
      // Etiqueta (#nombre)
      html += '<li><button type="button" data-i="' + i + '" class="' + sel + '">' +
        '<span class="tipo hash">#</span>' +
        '<span class="sug-cont">' +
          '<span class="sug-nombre">' + App.esc(it) + '</span>' +
        '</span>' +
        '</button></li>';
    }
  });
  dom.sug.innerHTML = html;
}
function ocultarSugerencia() { sugerencia = null; if (dom) dom.sug.hidden = true; }

function aceptarSugerencia(item) {
  if (!dom || !sugerencia || !escenaActual) return;
  var ta = dom.ta;
  var from = sugerencia.from;
  var caret = ta.selectionStart;
  // Para comandos: insertar la sintaxis completa con parámetros y posicionar
  // el cursor en el primer placeholder (la parte después del nombre).
  // Por ejemplo, "INK n" → inserta "INK n" y deja el cursor seleccionando "n".
  // Si el comando no tiene parámetros (CLEAR, NEWLINE, END...), inserta solo el nombre.
  var insert, selInicio = null, selFin = null;
  if (sugerencia.modo === 'cmd') {
    var cmd = CMD_POR_NOMBRE[item];
    if (cmd && cmd.syntax) {
      // syntax ej: "INK n"  o  "MARGINS col, fila, ancho, alto"  o  "CLEAR"
      // Si la sintaxis es solo el nombre (sin params), insertar nombre + ' '
      // "IF condición THEN ... ENDIF" → se inserta solo hasta los puntos suspensivos
      var sintaxis = cmd.syntax.split(' ...')[0].split('  (')[0];
      var params = sintaxis.slice(item.length).trim();
      if (params) {
        insert = sintaxis;
        // Seleccionar el primer placeholder (hasta la primera coma o fin)
        var primeraComa = params.indexOf(',');
        var primerParam = primeraComa === -1 ? params : params.slice(0, primeraComa);
        selInicio = from + item.length + 1; // después del espacio
        selFin = selInicio + primerParam.length;
      } else {
        // Sin parámetros: insertar nombre + ' '
        insert = item + ' ';
      }
    } else {
      insert = item + ' ';
    }
  } else {
    insert = item;
  }
  ocultarSugerencia();
  var siguiente = escenaActual.body.slice(0, from) + insert + escenaActual.body.slice(caret);
  App.updateScene(escenaActual.id, { body: siguiente }, 'body');
  escenaActual = buscarEscena(escenaActual.id);
  ta.value = siguiente;
  var pos = from + insert.length;
  // Si hay selección de placeholder, la aplicamos en vez de dejar el cursor al final.
  var posInicio = (selInicio !== null) ? selInicio : pos;
  var posFin = (selFin !== null) ? selFin : pos;
  requestAnimationFrame(function() {
    ta.focus();
    ta.setSelectionRange(posInicio, posFin);
    pintarResaltado();
  });
}

function insertarFragmento(texto, retroceso) {
  if (!dom || !escenaActual) return;
  var ta = dom.ta;
  var ini = ta.selectionStart, fin = ta.selectionEnd;
  var siguiente = escenaActual.body.slice(0, ini) + texto + escenaActual.body.slice(fin);
  App.updateScene(escenaActual.id, { body: siguiente }, 'body');
  escenaActual = buscarEscena(escenaActual.id);
  ta.value = siguiente;
  requestAnimationFrame(function() {
    ta.focus();
    var pos = ini + texto.length - (retroceso || 0);
    ta.setSelectionRange(pos, pos);
    pintarResaltado();
    refrescarSugerencia();
  });
}

// ---------- helpers ----------
function buscarEscena(id) {
  var escenas = App.estado.project.scenes;
  for (var i = 0; i < escenas.length; i++) { if (escenas[i].id === id) return escenas[i]; }
  return null;
}
function etiquetasDelProyecto() {
  return App.estado.project.scenes.map(function(s) { return s.label.trim(); }).filter(Boolean);
}
function ponerValor(input, valor) {
  if (document.activeElement === input) return;
  if (input.value !== valor) input.value = valor;
}

// ============================================================
// construcción del panel
// ============================================================
function construirPanel(scene) {
  raiz.innerHTML = '';
  dom = {};

  var cab = App.el('div', 'escena-cab');
  cab.innerHTML = '<span class="rotulo">ESCENA</span>';
  var acciones = App.el('div', 'acciones');
  var btnInicio = App.el('button', 'retro-btn' + (scene.isStart ? ' retro-btn--accent' : ''));
  btnInicio.type = 'button';
  btnInicio.title = 'Marcar como escena inicial del librojuego';
  btnInicio.addEventListener('click', function() { App.setStart(scene.id); });
  var btnDup = App.el('button', 'retro-btn', '⧉');
  btnDup.type = 'button';
  btnDup.title = 'Duplicar escena';
  btnDup.addEventListener('click', function() { App.duplicateScene(scene.id); });
  var btnBorrar = App.el('button', 'retro-btn retro-btn--danger', '✖');
  btnBorrar.type = 'button';
  btnBorrar.title = 'Eliminar escena';
  btnBorrar.addEventListener('click', function() {
    App.confirmar({
      titulo: '¿ELIMINAR ESCENA?',
      peligro: true,
      texto: 'Se borrará la escena "' + App.esc(scene.title) + '" con todas sus opciones. ' +
        'Los enlaces que apunten a ella quedarán rotos.',
      okLabel: 'Eliminar',
    }).then(function(si) {
      if (si) { App.deleteScene(scene.id); App.select(null); }
    });
  });
  acciones.appendChild(btnInicio);
  acciones.appendChild(btnDup);
  acciones.appendChild(btnBorrar);
  cab.appendChild(acciones);
  raiz.appendChild(cab);
  dom.btnInicio = btnInicio;
  dom.btnBorrar = btnBorrar;

  var cuerpo = App.el('div', 'escena-cuerpo');
  raiz.appendChild(cuerpo);
  dom.cuerpo = cuerpo;

  // ---- identificación ----
  var grid = App.el('div', 'escena-grid-id');
  var lab1 = App.el('label');
  lab1.appendChild(App.el('span', 'retro-label', 'Título (solo editor)'));
  var inTitulo = document.createElement('input');
  inTitulo.className = 'retro-input';
  inTitulo.placeholder = 'Ej.: La posada del dragón';
  inTitulo.spellcheck = false;
  inTitulo.addEventListener('input', function() { App.updateScene(scene.id, { title: inTitulo.value }, 'title'); });
  lab1.appendChild(inTitulo);
  grid.appendChild(lab1);

  var lab2 = App.el('label');
  lab2.appendChild(App.el('span', 'retro-label', 'Etiqueta CYD'));
  var caja2 = App.el('div');
  caja2.style.position = 'relative';
  var hash = App.el('span', 'mono');
  hash.textContent = '#';
  hash.style.cssText = 'position:absolute;left:8px;top:50%;transform:translateY(-50%);color:#4dff88;';
  var inLabel = document.createElement('input');
  inLabel.className = 'retro-input retro-input--hash mono';
  inLabel.placeholder = 'Localidad1';
  inLabel.spellcheck = false;
  var etiquetaAlEntrar = scene.label.trim();
  inLabel.addEventListener('focus', function() { etiquetaAlEntrar = (buscarEscena(scene.id) || scene).label.trim(); });
  inLabel.addEventListener('input', function() {
    App.updateScene(scene.id, { label: inLabel.value.replace(/\s/g, '') }, 'label');
  });
  // al terminar de renombrar: ofrecer actualizar las opciones y los GOTO que apuntaban a la etiqueta vieja
  inLabel.addEventListener('change', function() {
    var viejo = etiquetaAlEntrar;
    var nuevo = inLabel.value.replace(/\s/g, '');
    etiquetaAlEntrar = nuevo;
    if (!viejo || !nuevo || viejo === nuevo || !CYD.LABEL_RE.test(nuevo)) return;
    var refs = 0;
    App.estado.project.scenes.forEach(function(s) {
      s.options.forEach(function(o) { if (o.target.trim() === viejo) refs++; });
      refs += CYD.labelRefCount(s.body, viejo);
    });
    if (!refs) return;
    App.confirmar({
      titulo: '¿ACTUALIZAR ENLACES?',
      texto: 'Hay <span class="destacado">' + refs + '</span> enlace(s) a <span class="destacado">#' + App.esc(viejo) +
        '</span> (opciones y GOTO/GOSUB del texto). ¿Los cambio a <span class="destacado">#' + App.esc(nuevo) + '</span>?',
      okLabel: 'Actualizar',
    }).then(function(si) {
      if (!si) return;
      var n = App.renameLabelRefs(viejo, nuevo);
      App.toast(n + ' enlace(s) actualizados a #' + nuevo, 'exito');
    });
  });
  caja2.appendChild(hash);
  caja2.appendChild(inLabel);
  lab2.appendChild(caja2);
  grid.appendChild(lab2);
  cuerpo.appendChild(grid);
  dom.inTitulo = inTitulo;
  dom.inLabel = inLabel;

  dom.avisoEtiqueta = App.el('p', 'aviso-etiqueta');
  dom.avisoEtiqueta.hidden = true;
  cuerpo.appendChild(dom.avisoEtiqueta);

  dom.avisos = App.el('div', 'avisos-escena');
  dom.avisos.hidden = true;
  cuerpo.appendChild(dom.avisos);

  // ---- cuerpo CYD ----
  var bloqueCuerpo = App.el('div');
  var cabCuerpo = App.el('div', 'cabecera-bloque');
  cabCuerpo.appendChild(App.el('span', 'retro-label', 'Texto y comandos CYD'));
  var btnProbar = App.el('button', 'retro-btn', '▶ Probar desde aquí');
  btnProbar.type = 'button';
  btnProbar.style.fontSize = '11px';
  btnProbar.title = 'Ejecutar la vista previa desde esta escena';
  btnProbar.addEventListener('click', function() { App.requestRun(scene.id); });
  cabCuerpo.appendChild(btnProbar);
  bloqueCuerpo.appendChild(cabCuerpo);

  var editor = App.el('div', 'code-editor');
  var barra = App.el('div', 'barra-snippets');
  var chipEscena = App.el('button', 'retro-chip retro-chip--accent', '▚ Escena');
  chipEscena.type = 'button';
  chipEscena.title = 'Insertar cabecera típica de escena (colores + CLEAR)';
  chipEscena.addEventListener('click', function() { insertarFragmento(CYD.SCENE_HEADER_SNIPPET + '\n', 0); });
  barra.appendChild(chipEscena);
  CYD.CYD_SNIPPETS.forEach(function(sn) {
    var b = App.el('button', 'retro-chip', sn.label);
    b.type = 'button';
    b.title = sn.title;
    b.addEventListener('click', function() {
      insertarFragmento(sn.insert, sn.insert.endsWith(']]') ? 2 : 0);
    });
    barra.appendChild(b);
  });
  editor.appendChild(barra);

  var zona = App.el('div', 'zona');
  zona.addEventListener('click', function(e) { e.stopPropagation(); });
  dom.pre = document.createElement('pre');
  dom.pre.className = 'code-layer';
  dom.pre.setAttribute('aria-hidden', 'true');
  var ta = document.createElement('textarea');
  ta.className = 'code-layer';
  ta.spellcheck = false;
  ta.setAttribute('aria-label', 'Texto y comandos CYD de la escena');
  ta.addEventListener('input', function() {
    App.updateScene(scene.id, { body: ta.value }, 'body');
    escenaActual = buscarEscena(scene.id);
    pintarResaltado();
    refrescarSugerencia();
  });
  ta.addEventListener('scroll', function() {
    dom.pre.scrollTop = ta.scrollTop;
    dom.pre.scrollLeft = ta.scrollLeft;
  });
  ta.addEventListener('click', ocultarSugerencia);
  ta.addEventListener('keydown', function(e) {
    if (sugerencia) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        sugerencia.sel = (sugerencia.sel + 1) % sugerencia.items.length;
        pintarSugerencia();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        sugerencia.sel = (sugerencia.sel - 1 + sugerencia.items.length) % sugerencia.items.length;
        pintarSugerencia();
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        aceptarSugerencia(sugerencia.items[sugerencia.sel]);
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); ocultarSugerencia(); return; }
    }
    if (e.key === ' ' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      refrescarSugerencia();
    }
  });
  var sug = App.el('ul', 'sugerencias');
  sug.hidden = true;
  sug.setAttribute('role', 'listbox');
  sug.setAttribute('aria-label', 'sugerencias CYD');
  sug.addEventListener('mousedown', function(e) { e.preventDefault(); });
  sug.addEventListener('click', function(e) {
    var b = e.target.closest('button');
    if (!b || !sugerencia) return;
    aceptarSugerencia(sugerencia.items[parseInt(b.dataset.i, 10)]);
  });
  zona.appendChild(dom.pre);
  zona.appendChild(ta);
  zona.appendChild(sug);
  editor.appendChild(zona);
  dom.ta = ta;
  dom.sug = sug;

  var pie = App.el('div', 'pie');
  pie.innerHTML = 'Código entre <code>[[</code> y <code>]]</code> (comentarios <code>/* */</code>) · dentro, ' +
    '<code class="verde">#</code> o <code class="verde">GOTO </code> sugieren etiquetas · Ctrl+Espacio = sugerencias';
  editor.appendChild(pie);
  bloqueCuerpo.appendChild(editor);
  cuerpo.appendChild(bloqueCuerpo);


  // ---- opciones ----
  var bloqueOps = App.el('div');
  var cabOps = App.el('div', 'cabecera-bloque');
  dom.rotuloOps = App.el('span', 'retro-label', 'Opciones');
  cabOps.appendChild(dom.rotuloOps);
  var btnMasOp = App.el('button', 'retro-btn retro-btn--accent', '+ Opción');
  btnMasOp.type = 'button';
  btnMasOp.style.fontSize = '11px';
  btnMasOp.addEventListener('click', function() { App.addOption(scene.id); });
  cabOps.appendChild(btnMasOp);
  bloqueOps.appendChild(cabOps);

  dom.notaSinOps = App.el('p', 'sin-opciones-nota');
  dom.notaSinOps.innerHTML = 'Sin opciones la escena debe terminar en <code>[[END]]</code> o un <code>GOTO</code>.';
  bloqueOps.appendChild(dom.notaSinOps);

  dom.listaOps = App.el('div');
  dom.listaOps.style.display = 'flex';
  dom.listaOps.style.flexDirection = 'column';
  dom.listaOps.style.gap = '8px';
  bloqueOps.appendChild(dom.listaOps);
  cuerpo.appendChild(bloqueOps);

  construirOpciones(scene);
}

function construirOpciones(scene) {
  dom.listaOps.innerHTML = '';
  var etiquetas = etiquetasDelProyecto();
  var datalist = App.el('datalist');
  datalist.id = 'labels-' + scene.id;
  etiquetas.forEach(function(l) {
    var o = document.createElement('option');
    o.value = l;
    datalist.appendChild(o);
  });
  dom.listaOps.appendChild(datalist);

  dom.inputsOps = scene.options.map(function(opt, i) {
    var caja = App.el('div', 'opcion-caja');
    caja.dataset.optionId = opt.id;

    var fila1 = App.el('div', 'opcion-fila');
    var num = App.el('span', 'num', (i + 1) + '.');
    num.style.color = CYD.optionColor(i);
    fila1.appendChild(num);
    var inCap = document.createElement('input');
    inCap.className = 'retro-input';
    inCap.style.flex = '1';
    inCap.style.fontSize = '14px';
    inCap.placeholder = 'Rótulo de la opción ' + (i + 1);
    inCap.value = opt.caption;
    inCap.addEventListener('input', function() {
      App.updateOption(scene.id, opt.id, { caption: inCap.value }, 'opt-cap-' + opt.id);
    });
    fila1.appendChild(inCap);
    var btnUp = App.el('button', 'retro-mini', '↑');
    btnUp.type = 'button'; btnUp.title = 'Subir';
    btnUp.disabled = i === 0;
    btnUp.addEventListener('click', function() { App.moveOption(scene.id, opt.id, -1); });
    var btnDown = App.el('button', 'retro-mini', '↓');
    btnDown.type = 'button'; btnDown.title = 'Bajar';
    btnDown.disabled = i === scene.options.length - 1;
    btnDown.addEventListener('click', function() { App.moveOption(scene.id, opt.id, 1); });
    var btnDel = App.el('button', 'retro-mini retro-mini--danger', '✖');
    btnDel.type = 'button'; btnDel.title = 'Eliminar opción';
    btnDel.addEventListener('click', function() { App.removeOption(scene.id, opt.id); });
    fila1.appendChild(btnUp);
    fila1.appendChild(btnDown);
    fila1.appendChild(btnDel);
    caja.appendChild(fila1);

    var fila2 = App.el('div', 'opcion-destino');
    fila2.appendChild(App.el('span', 'flecha', 'destino →'));
    fila2.appendChild(App.el('span', 'hash', '#'));
    var inTgt = document.createElement('input');
    inTgt.className = 'retro-input mono';
    inTgt.style.flex = '1';
    inTgt.style.fontSize = '14px';
    inTgt.placeholder = 'Etiqueta de destino';
    inTgt.setAttribute('list', datalist.id);
    inTgt.value = opt.target;
    inTgt.addEventListener('input', function() {
      App.updateOption(scene.id, opt.id, { target: inTgt.value.replace(/\s/g, '') }, 'opt-tgt-' + opt.id);
    });
    fila2.appendChild(inTgt);
    caja.appendChild(fila2);

    var aviso = App.el('p', 'aviso-destino');
    aviso.hidden = true;
    caja.appendChild(aviso);

    dom.listaOps.appendChild(caja);
    return { id: opt.id, inCap: inCap, inTgt: inTgt, aviso: aviso, num: num };
  });
}

// ============================================================
// render (reconstruir vs sincronizar, para no perder el foco)
// ============================================================
function render() {
  var sel = App.estado.selectedId;
  var scene = sel ? buscarEscena(sel) : null;

  if (!scene) {
    escenaActual = null;
    if (!dom || dom.vacia !== true) {
      raiz.innerHTML = '';
      var vacia = App.el('div', 'escena-vacia');
      vacia.innerHTML =
        '<div class="logo-grande">CYD<br>STUDIO</div>' +
        '<p>Selecciona una escena en el grafo (o haz clic sobre ella) para editar su texto, sus opciones y sus enlaces.</p>' +
        '<ul>' +
        '<li>▸ Clic en nodo = editar</li>' +
        '<li>▸ Arrastrar = mover</li>' +
        '<li>▸ Opciones UI = líneas de color (una por nº de opción, ver leyenda del grafo)</li>' +
        '<li>▸ GOTO en texto = línea gris punteada</li>' +
        '</ul>';
      raiz.appendChild(vacia);
      dom = { vacia: true };
    }
    return;
  }

  var firma = scene.options.map(function(o) { return o.id; }).join(',');
  var necesitaReconstruir = !dom || dom.vacia === true || !escenaActual ||
    escenaActual.id !== scene.id || firma !== firmaOpciones;

  if (necesitaReconstruir) {
    escenaActual = scene;
    firmaOpciones = firma;
    construirPanel(scene);
    sincronizar(scene, true);
    return;
  }

  // la escena se ha recargado (undo, carga…): mantenemos la referencia fresca
  escenaActual = scene;
  sincronizar(scene, false);
}

function sincronizar(scene, recien) {
  ponerValor(dom.inTitulo, scene.title);
  ponerValor(dom.inLabel, scene.label);
  if (dom.ta && document.activeElement !== dom.ta && dom.ta.value !== scene.body) {
    dom.ta.value = scene.body;
  }
  pintarResaltado();

  // etiqueta: válida / repetida
  var l = scene.label.trim();
  var repetida = false;
  if (l) {
    repetida = App.estado.project.scenes.some(function(s) {
      return s.id !== scene.id && s.label.trim() === l;
    });
  }
  var invalida = !!l && !CYD.LABEL_RE.test(l);
  dom.inLabel.style.borderColor = (repetida || invalida) ? '#ff4444' : '';
  var avisosLbl = [];
  if (repetida) avisosLbl.push('✖ Esa etiqueta ya la usa otra escena.');
  if (l && !repetida && !CYD.LABEL_RE.test(l)) {
    avisosLbl.push('✖ Etiqueta inválida: empieza por letra, solo letras/cifras/_, sin acentos ni ñ.');
  }
  if (avisosLbl.length) {
    dom.avisoEtiqueta.hidden = false;
    dom.avisoEtiqueta.innerHTML = avisosLbl.map(App.esc).join('<br>');
  } else {
    dom.avisoEtiqueta.hidden = true;
  }

  // botones de cabecera
  dom.btnInicio.textContent = scene.isStart ? '★ Inicio' : '☆ Inicio';
  dom.btnInicio.classList.toggle('retro-btn--accent', scene.isStart);
  dom.btnBorrar.style.display = App.estado.project.scenes.length > 1 ? '' : 'none';

  // avisos de esta escena
  var v = App.validacion();
  var mias = v.issues.filter(function(i) { return i.sceneId === scene.id; });
  if (mias.length) {
    dom.avisos.hidden = false;
    dom.avisos.innerHTML = mias.map(function(iss) {
      return '<p class="' + (iss.type === 'error' ? 'error' : '') + '">' +
        (iss.type === 'error' ? '✖' : '⚠') + ' ' + App.esc(iss.message) + '</p>';
    }).join('');
  } else {
    dom.avisos.hidden = true;
  }

  // opciones: rótulo, valores y avisos
  dom.rotuloOps.textContent = 'Opciones (' + scene.options.length + ') — se emiten como OPTION GOTO';
  dom.notaSinOps.style.display = scene.options.length === 0 ? '' : 'none';
  (dom.inputsOps || []).forEach(function(ent, i) {
    var opt = scene.options[i];
    if (!opt) return;
    ent.num.style.color = CYD.optionColor(i);
    ent.num.textContent = (i + 1) + '.';
    ponerValor(ent.inCap, opt.caption);
    ponerValor(ent.inTgt, opt.target);
    var etiquetas = etiquetasDelProyecto();
    var roto = !!opt.target && etiquetas.indexOf(opt.target) === -1;
    ent.aviso.hidden = !roto;
    if (roto) {
      ent.aviso.textContent = '✖ La etiqueta "#' + opt.target + '" no existe todavía.';
    }
  });

  // salto desde una arista del grafo: resaltar y desplazar hasta su opción
  if (App.estado.focusOptionId && App.estado.focusNonce !== ultimoFocusNonce) {
    ultimoFocusNonce = App.estado.focusNonce;
    var objetivo = dom.listaOps.querySelector('[data-option-id="' + App.estado.focusOptionId + '"]');
    if (objetivo) {
      objetivo.scrollIntoView({ block: 'center', behavior: 'smooth' });
      objetivo.classList.add('option-flash');
      setTimeout(function() { objetivo.classList.remove('option-flash'); }, 1400);
    }
  }
  void recien;
}

// ============================================================
var Escena = {
  init: function() {
    App = window.CYDUI.App;
    raiz = document.getElementById('escena-raiz');
    // medir el ancho real del carácter monoespaciado del editor
    var span = document.createElement('span');
    span.style.cssText = 'position:absolute;visibility:hidden;font:13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;';
    span.textContent = 'MMMMMMMMMM';
    document.body.appendChild(span);
    charW = span.getBoundingClientRect().width / 10 || 7.8;
    span.remove();
    // cierre del popup de sugerencias al hacer clic fuera (una sola vez)
    window.addEventListener('click', function() { ocultarSugerencia(); });
  },
  render: render,
};

window.CYDUI = window.CYDUI || {};
window.CYDUI.Escena = Escena;
window.CYDUI.resaltarCyd = resaltar; // reutilizable (chuleta)
})();
