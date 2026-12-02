/* ============================================================
   CYD STUDIO — grafo.js
   Lienzo del grafo de escenas: tarjetas arrastrables, líneas de
   colores por opción, flechas, nodos fantasma de enlaces rotos,
   recableado arrastrando, zoom/desplazamiento y leyenda.
   JS puro + SVG: sin React Flow ni ninguna librería.
   ============================================================ */
(function() {
'use strict';

var NODO_W = 240;
var ZOOM_MIN = 0.15, ZOOM_MAX = 1.8;
var RADIO_IMAN = 42; // radio de captura al soltar una conexión (como React Flow)

var App = null;
var viewport, mundo, svg, gAristas, gTemporal;

var vista = { x: 0, y: 0, k: 1 };
var geom = {};        // id → { x, y, w, h } en coordenadas del mundo
var ghostPos = {};    // posición arrastrada de los nodos fantasma (no se persiste)
var dragNodo = null;  // arrastre de tarjeta en curso
var conexion = null;  // conexión/recableado en curso
var pan = null;       // desplazamiento del lienzo en curso
var toques = {};      // dedos sobre el lienzo: pointerId → { x, y } (pellizco en móvil)
var pinch = null;     // pellizco en curso: { d, x, y } (distancia y centro entre dos dedos)
var aristasPendientes = 0; // repintado de aristas agrupado por fotograma (al arrastrar)
function pintarAristasPronto() {
  if (aristasPendientes) return;
  aristasPendientes = requestAnimationFrame(function() { aristasPendientes = 0; pintarAristas(); });
}

// ---------- helpers ----------
function escenaPorId(id) {
  for (var i = 0; i < App.estado.project.scenes.length; i++) {
    if (App.estado.project.scenes[i].id === id) return App.estado.project.scenes[i];
  }
  return null;
}
function etiquetaDe(id) {
  var s = escenaPorId(id);
  return s ? s.label.trim() : '';
}
function textoPlano(body) {
  var toks = CYD.parseCyd(body || '');
  var out = '';
  for (var i = 0; i < toks.length; i++) {
    if (toks[i].kind === 'text') out += toks[i].text;
  }
  return out.replace(/\s+/g, ' ').trim();
}
function pantallaAXY(clientX, clientY) {
  var r = viewport.getBoundingClientRect();
  return {
    x: (clientX - r.left - vista.x) / vista.k,
    y: (clientY - r.top - vista.y) / vista.k,
  };
}
function aplicarVista() {
  mundo.style.transform = 'translate(' + vista.x + 'px,' + vista.y + 'px) scale(' + vista.k + ')';
  viewport.style.backgroundPosition = vista.x + 'px ' + vista.y + 'px';
  viewport.style.backgroundSize = (26 * vista.k) + 'px ' + (26 * vista.k) + 'px';
}

// desplazamiento suave del lienzo (para traer a la vista la escena activa)
var animPanId = 0;
function pararPanAnimado() {
  if (animPanId) { cancelAnimationFrame(animPanId); animPanId = 0; }
}
function animarPan(dx, dy) {
  pararPanAnimado();
  var x0 = vista.x, y0 = vista.y, x1 = x0 + dx, y1 = y0 + dy;
  var t0 = performance.now(), DUR = 340;
  var paso = function(t) {
    var f = Math.min(1, (t - t0) / DUR);
    var e = 1 - Math.pow(1 - f, 3); // easeOutCubic
    vista.x = x0 + (x1 - x0) * e;
    vista.y = y0 + (y1 - y0) * e;
    aplicarVista();
    animPanId = f < 1 ? requestAnimationFrame(paso) : 0;
  };
  animPanId = requestAnimationFrame(paso);
}

// construye un path SVG con esquinas redondeadas a partir de una polilínea
function trazarRuta(pts, r) {
  if (pts.length < 2) return '';
  var d = 'M ' + pts[0].x + ' ' + pts[0].y;
  for (var i = 1; i < pts.length - 1; i++) {
    var p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    var d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    var d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    var rr = Math.min(r, d1 / 2, d2 / 2);
    if (rr < 1) { d += ' L ' + p1.x + ' ' + p1.y; continue; }
    // el arco empieza rr píxeles ANTES de la esquina y termina rr DESPUÉS
    var a = { x: p1.x - (p1.x - p0.x) / d1 * rr, y: p1.y - (p1.y - p0.y) / d1 * rr };
    var b = { x: p1.x + (p2.x - p1.x) / d2 * rr, y: p1.y + (p2.y - p1.y) / d2 * rr };
    d += ' L ' + a.x + ' ' + a.y + ' Q ' + p1.x + ' ' + p1.y + ' ' + b.x + ' ' + b.y;
  }
  var u = pts[pts.length - 1];
  d += ' L ' + u.x + ' ' + u.y;
  return d;
}

/* ---------- trazado de las líneas ----------
   Las aristas salen por la base de la tarjeta origen.
   · Si el destino queda claramente por debajo: bajan, cruzan y entran por
     arriba del destino (trazado en escalera).
   · Si el destino queda a la misma altura o por encima (saltos hacia atrás,
     GOTOS, bucles…): NUNCA suben por detrás de las tarjetas. Bajan por
     debajo de todo, cruzan por un carril libre y entran por la base del
     destino con la flecha hacia arriba.
   En ambos casos el carril horizontal se desplaza hacia abajo hasta que no
   cruza ninguna tarjeta, para que ninguna línea se pierda detrás de nadie. */

var G_CORREDOR = 9; // semigrosor del corredor que se comprueba libre

// borde inferior de la tarjeta que más estorba dentro de un rectángulo
function choqueEnRect(x, y, w, h, excluir) {
  var fondo = null;
  for (var id in geom) {
    if (excluir.indexOf(id) >= 0) continue;
    var g = geom[id];
    if (x < g.x + g.w && x + w > g.x && y < g.y + g.h && y + h > g.y) {
      var b = g.y + g.h;
      if (fondo === null || b > fondo) fondo = b;
    }
  }
  return fondo;
}

// primer y >= y0 en el que el carril horizontal [x1..x2] está libre de
// tarjetas; `extra` baja un poco más para separar aristas paralelas
function carrilLibre(x1, x2, y0, excluir, extra) {
  var xa = Math.min(x1, x2), xb = Math.max(x1, x2);
  var y = y0, guard = 0;
  while (guard++ < 300) {
    var f = choqueEnRect(xa, y - G_CORREDOR, xb - xa, G_CORREDOR * 2, excluir);
    if (f === null) return y;
    y = f + G_CORREDOR + 6 + (extra || 0);
  }
  return y;
}

// ¿el pasillo vertical en x entre ya e yb está libre de tarjetas?
function verticalLibre(x, ya, yb, excluir) {
  var a = Math.min(ya, yb), b = Math.max(ya, yb);
  return choqueEnRect(x - G_CORREDOR, a, G_CORREDOR * 2, b - a, excluir) === null;
}

// entrada por el lateral del destino: sube por un pasillo vertical libre
// situado fuera de la tarjeta y entra por su lado, a mitad de altura.
// `extra` aparta el pasillo para que aristas paralelas no se solapen.
// Devuelve los 3 puntos finales del trazado o null si están bloqueados.
function entradaLateral(tg, yB, excluir, preferirDerecha, extra) {
  var sideY = tg.y + tg.h * 0.5;
  var lados = preferirDerecha ? [1, -1] : [-1, 1];
  for (var i = 0; i < lados.length; i++) {
    var der = lados[i] === 1;
    var xRise = (der ? tg.x + tg.w + 26 : tg.x - 26) + (der ? 1 : -1) * (extra || 0);
    var sideX = der ? tg.x + tg.w : tg.x;
    var sube = verticalLibre(xRise, sideY, yB, excluir);
    var tramo = choqueEnRect(Math.min(sideX, xRise) - G_CORREDOR, sideY - G_CORREDOR,
                             Math.abs(xRise - sideX) + G_CORREDOR * 2, G_CORREDOR * 2,
                             excluir) === null;
    if (sube && tramo) {
      return [{ x: xRise, y: yB }, { x: xRise, y: sideY }, { x: sideX, y: sideY }];
    }
  }
  return null;
}

// elimina puntos repetidos (evita segmentos de longitud 0 en trazarRuta)
function puntosLimpios(pts) {
  var out = [pts[0]];
  for (var i = 1; i < pts.length; i++) {
    var p = out[out.length - 1], q = pts[i];
    if (Math.abs(q.x - p.x) > 0.5 || Math.abs(q.y - p.y) > 0.5) out.push(q);
  }
  if (out.length < 2) out.push({ x: out[0].x + 1, y: out[0].y });
  return out;
}

function rutaArista(sx, sy, tg, offset, excluir) {
  var tx = tg.x + tg.w / 2, ty = tg.y, tb = tg.y + tg.h;
  var extra = Math.max(0, offset - 16);
  var pts;
  if (ty - sy >= 2 * offset) {
    /* destino por debajo: bajada en escalera con carril libre */
    var h = carrilLibre(sx, tx, sy + offset, excluir, extra);
    var exX = tx;
    if (!verticalLibre(tx, h, ty, excluir)) {
      var fracs = [0.22, -0.22, 0.42, -0.42];
      for (var i = 0; i < fracs.length; i++) {
        var cx = tg.x + tg.w * (0.5 + fracs[i]);
        if (verticalLibre(cx, h, ty, excluir)) { exX = cx; break; }
      }
    }
    pts = [{ x: sx, y: sy }, { x: sx, y: h }, { x: exX, y: h }, { x: exX, y: ty }];
  } else {
    /* destino a la misma altura o por encima: rodeo por DEBAJO */
    var yB = carrilLibre(sx, tx, Math.max(sy, tb) + 28 + offset, excluir, extra);
    var exX2 = tx, fracs2 = [0, 0.25, -0.25, 0.45, -0.45], hallado = false;
    for (var j = 0; j < fracs2.length; j++) {
      var cx2 = tg.x + tg.w * (0.5 + fracs2[j]);
      if (!verticalLibre(cx2, tb, yB, excluir)) continue;
      exX2 = cx2; hallado = true;
      if (carrilLibre(sx, cx2, yB, excluir, extra) === yB) break; // perfecto
    }
    if (hallado) {
      // en bucles sobre sí misma, aparta la entrada del punto de salida
      if (Math.abs(exX2 - sx) < 30) {
        var exAlt = sx > tx ? tg.x + 16 : tg.x + tg.w - 16;
        if (verticalLibre(exAlt, tb, yB, excluir)) exX2 = exAlt;
      }
      yB = carrilLibre(sx, exX2, yB, excluir, extra);
      pts = [{ x: sx, y: sy }, { x: sx, y: yB }, { x: exX2, y: yB }, { x: exX2, y: tb }];
    } else {
      // la base del destino está bloqueada (p.ej. origen justo debajo):
      // sube por un pasillo libre a un lado y entra por el lateral
      var cola = entradaLateral(tg, yB, excluir, sx >= tx, extra);
      if (cola) {
        yB = carrilLibre(sx, cola[0].x, yB, excluir, extra);
        cola[0].y = yB;
        pts = [{ x: sx, y: sy }, { x: sx, y: yB }, cola[0], cola[1], cola[2]];
      } else {
        // nada libre: entra por la base en el centro (mejor esfuerzo)
        yB = carrilLibre(sx, tx, yB, excluir, extra);
        pts = [{ x: sx, y: sy }, { x: sx, y: yB }, { x: tx, y: yB }, { x: tx, y: tb }];
      }
    }
  }
  return trazarRuta(puntosLimpios(pts), 4);
}

var FLECHAS = {}; // color → id de marker
function markerDe(color) {
  if (FLECHAS[color]) return FLECHAS[color];
  var id = 'flecha-' + color.replace(/[^a-z0-9]/gi, '');
  var mk = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
  mk.setAttribute('id', id);
  mk.setAttribute('viewBox', '0 0 8 8');
  mk.setAttribute('refX', '7'); mk.setAttribute('refY', '4');
  mk.setAttribute('markerWidth', '8'); mk.setAttribute('markerHeight', '8');
  mk.setAttribute('orient', 'auto'); mk.setAttribute('markerUnits', 'userSpaceOnUse');
  var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M0,0 L8,4 L0,8 z');
  p.setAttribute('fill', color);
  mk.appendChild(p);
  document.getElementById('grafo-flechas').appendChild(mk);
  FLECHAS[color] = id;
  return id;
}
function resetFlechas() {
  document.getElementById('grafo-flechas').innerHTML = '';
  FLECHAS = {};
}

// ---------- construcción de las tarjetas ----------
function crearTarjeta(s, opt) {
  var n = document.createElement('div');
  n.className = 'nodo' + (s.id === App.estado.selectedId ? ' seleccionada' : '') +
    (s.id === App.estado.previewSceneId ? ' previa' : '');
  n.dataset.id = s.id;
  n.style.left = s.x + 'px';
  n.style.top = s.y + 'px';

  var toks = CYD.parseCyd(s.body || '');
  var hasEnd = false, hasImage = false;
  for (var i = 0; i < toks.length; i++) {
    if (toks[i].kind !== 'cmd') continue;
    if (CYD.blockHasEnd(toks[i].statements)) hasEnd = true;
    for (var j = 0; j < toks[i].statements.length; j++) {
      if (/^\s*(PICTURE|DISPLAY|BLIT)\b/.test(toks[i].statements[j])) hasImage = true;
    }
  }
  var rotas = 0, avisos = 0;
  opt.issues.forEach(function(iss) {
    if (iss.sceneId !== s.id) return;
    if (iss.type === 'error') rotas++; else avisos++;
  });

  var badges = '';
  if (s.isStart) badges += '<span class="badge badge-inicio">▶ INICIO</span>';
  if (hasEnd) badges += '<span class="badge badge-fin">■ FIN</span>';
  if (hasImage) badges += '<span class="badge badge-img" title="Esta escena usa imágenes (PICTURE/DISPLAY/BLIT)">▤ IMG</span>';
  if (rotas > 0) badges += '<span class="badge badge-rota">✖' + rotas + '</span>';
  else if (avisos > 0) badges += '<span class="badge">⚠' + avisos + '</span>';

  var cab = document.createElement('div');
  cab.className = 'nodo-cab';
  cab.innerHTML = '<span class="nodo-label">#' + App.esc(s.label || 'sin_etiqueta') + '</span>' +
    '<span class="nodo-badges">' + badges + '</span>';
  n.appendChild(cab);

  var cuerpo = document.createElement('div');
  cuerpo.className = 'nodo-cuerpo';
  var snippet = textoPlano(s.body) || '(escena sin texto)';
  cuerpo.innerHTML = '<div class="nodo-titulo">' + App.esc(s.title || 'Sin título') + '</div>' +
    '<p class="nodo-resumen">' + App.esc(snippet) + '</p>';
  n.appendChild(cuerpo);

  var pies = document.createElement('div');
  pies.className = 'nodo-pies';
  if (s.options.length === 0) {
    pies.innerHTML = '<div class="nodo-sinopciones">sin opciones</div>';
  } else {
    var html = '';
    var visibles = Math.min(3, s.options.length);
    for (var k = 0; k < visibles; k++) {
      var o = s.options[k];
      html += '<div class="nodo-opcion"><span style="color:' + CYD.optionColor(k) + '">' + (k + 1) +
        '.→</span> ' + App.esc(o.caption || '(sin rótulo)') +
        ' <span class="destino">#' + App.esc(o.target || '??') + '</span></div>';
    }
    if (s.options.length > 3) html += '<div class="nodo-mas">+' + (s.options.length - 3) + ' más...</div>';
    pies.innerHTML = html;
  }
  n.appendChild(pies);

  // puerto de entrada (arriba)
  var pt = document.createElement('div');
  pt.className = 'puerto puerto-top';
  pt.style.setProperty('--puerto', CYD.TARGET_HANDLE_COLOR);
  n.appendChild(pt);

  // puertos de salida: uno por opción + el del GOTO escrito
  s.options.forEach(function(o, idx) {
    var p = document.createElement('div');
    p.className = 'puerto puerto-bottom';
    p.dataset.origen = s.id;
    p.dataset.tipo = 'opcion';
    p.dataset.idx = String(idx);
    p.style.left = 'calc(' + (((idx + 1) / (s.options.length + 1)) * 100) + '% - 6px)';
    p.style.setProperty('--puerto', CYD.optionColor(idx));
    p.title = 'Arrastra hasta otra escena para enlazar la opción ' + (idx + 1);
    n.appendChild(p);
  });
  var pg = document.createElement('div');
  pg.className = 'puerto puerto-bottom';
  pg.dataset.origen = s.id;
  pg.dataset.tipo = 'goto';
  pg.style.left = s.options.length === 0 ? 'calc(50% - 6px)' : 'calc(96% - 6px)';
  pg.style.setProperty('--puerto', CYD.BODY_GOTO_COLOR);
  pg.title = 'Salto GOTO escrito en el texto (se cambia editando la escena)';
  n.appendChild(pg);

  return n;
}

function crearFantasma(etiqueta, x, y) {
  var g = document.createElement('div');
  g.className = 'nodo-fantasma';
  g.dataset.ghost = etiqueta;
  g.style.left = x + 'px';
  g.style.top = y + 'px';
  var p = document.createElement('div');
  p.className = 'puerto puerto-top puerto-fantasma';
  g.appendChild(p);
  g.appendChild(document.createTextNode('✖ #' + (etiqueta || '??')));
  return g;
}

// ---------- construcción de las aristas ----------
function pintarAristas() {
  resetFlechas();
  while (gAristas.firstChild) gAristas.removeChild(gAristas.firstChild);
  var v = App.validacion();
  var porEscena = {}; // sceneId → Map optionId → índice
  App.estado.project.scenes.forEach(function(s) {
    var m = {};
    s.options.forEach(function(o, i) { m[o.id] = i; });
    porEscena[s.id] = m;
  });

  // trazadas distintas cuando varias aristas comparten origen y destino
  var cuantas = {}, rutaDe = {};
  v.edges.forEach(function(e) {
    if (e.broken) return;
    var key = e.source + '->' + e.target;
    rutaDe[e.id] = cuantas[key] || 0;
    cuantas[key] = (cuantas[key] || 0) + 1;
  });

  v.edges.forEach(function(e) {
    var sg = geom[e.source], tg = geom[e.target];
    var esOpcionUI = e.kind === 'option' && e.optionCaption !== undefined;
    if (!sg) return;
    if (!tg && !e.broken) return;
    var sx, sy, tx, ty, color, etiqueta, punteada = null, animada = false;

    // origen: puerto de la opción (o centro inferior si es salto del cuerpo)
    if (esOpcionUI) {
      var optId = e.id.slice(e.id.lastIndexOf('-opt-') + 5);
      var idx = (porEscena[e.source] && porEscena[e.source][optId] !== undefined)
        ? porEscena[e.source][optId] : 0;
      var s = escenaPorId(e.source);
      var nOps = Math.max(1, s ? s.options.length : 1);
      sx = sg.x + sg.w * ((idx + 1) / (nOps + 1));
      sy = sg.y + sg.h;
      color = CYD.optionColor(idx);
      etiqueta = (idx + 1) + '· ' + App.trunc(e.optionCaption || '(sin rótulo)', 24);
    } else {
      sx = sg.x + sg.w * 0.96;
      sy = sg.y + sg.h;
      var dest = e.brokenLabel ? '#' + e.brokenLabel : '#' + (etiquetaDe(e.target) || '?');
      if (e.kind === 'goto') {
        color = CYD.BODY_GOTO_COLOR;
        punteada = '7 5';
        animada = true;
        etiqueta = 'GOTO → ' + dest;
      } else {
        color = CYD.BODY_OPTION_COLOR;
        etiqueta = 'OPCIÓN → ' + dest;
      }
    }

    if (e.broken) {
      tg = geom['broken-' + (e.brokenLabel || 'vacio')];
      if (!tg) return;
      color = '#ff4444';
      punteada = '4 4';
      etiqueta = '✖ #' + App.trunc(e.brokenLabel || '??', 16);
      tx = tg.x + tg.w / 2; ty = tg.y;
    } else {
      tx = tg.x + tg.w / 2; ty = tg.y;
    }

    var ruta = rutaArista(sx, sy, tg,
      e.broken ? 20 : 16 + Math.min(rutaDe[e.id] || 0, 5) * 14,
      // solo el destino queda excluido como obstáculo: la tarjeta origen
      // también debe bloquear el paso (que la línea no la atraviese)
      [e.broken ? ('broken-' + (e.brokenLabel || 'vacio')) : e.target]);

    var g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.dataset.edge = e.id;
    g.dataset.source = e.source;

    // franja de captura invisible más ancha que la línea
    var fondo = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    fondo.setAttribute('d', ruta);
    fondo.setAttribute('fill', 'none');
    fondo.setAttribute('stroke', 'rgba(0,0,0,0)');
    fondo.setAttribute('stroke-width', '26');
    fondo.style.pointerEvents = 'stroke';
    fondo.style.cursor = esOpcionUI ? 'grab' : 'pointer';
    g.appendChild(fondo);

    var vis = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    vis.setAttribute('d', ruta);
    vis.setAttribute('class', 'arista' + (animada ? ' arista-goto' : '') + (e.broken ? ' arista-rota' : ''));
    vis.setAttribute('stroke', color);
    if (punteada) vis.setAttribute('stroke-dasharray', punteada);
    vis.setAttribute('marker-end', 'url(#' + markerDe(color) + ')');
    vis.style.pointerEvents = 'none';
    g.appendChild(vis);

    gAristas.appendChild(g); // el path debe estar en el DOM para poder medirlo

    // rótulo sobre la línea
    try {
      var largo = vis.getTotalLength();
      var medio = vis.getPointAtLength(largo / 2);
      var lg = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      lg.setAttribute('class', 'etiqueta-arista');
      var txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      txt.setAttribute('x', medio.x); txt.setAttribute('y', medio.y - 5);
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('fill', color);
      txt.textContent = etiqueta;
      lg.appendChild(txt);
      g.appendChild(lg); // ahora el texto ya está en el DOM y se puede medir
      var bb = txt.getBBox();
      var rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', bb.x - 4); rect.setAttribute('y', bb.y - 2);
      rect.setAttribute('width', bb.width + 8); rect.setAttribute('height', bb.height + 4);
      lg.insertBefore(rect, txt);
    } catch (err) { /* sin rótulo medible: se queda solo la línea */ }

    // clic en la arista → abrir su opción en el editor; arrastre → recablear
    g.addEventListener('pointerdown', function(ev) {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      ev.preventDefault();
      var inicio = { x: ev.clientX, y: ev.clientY };
      var moviendo = false;
      function mm(e2) {
        if (!moviendo && Math.hypot(e2.clientX - inicio.x, e2.clientY - inicio.y) > 6) {
          moviendo = true;
          if (esOpcionUI) empezarRecableado(e, sx, sy);
        }
        if (moviendo) moverRecableado(e2.clientX, e2.clientY);
      }
      function mu(e2) {
        window.removeEventListener('pointermove', mm);
        window.removeEventListener('pointerup', mu);
        window.removeEventListener('pointercancel', mu);
        if (e2.type === 'pointercancel') { conexion = null; limpiarTemporal(); return; }
        if (moviendo && conexion && conexion.tipo === 'recablear') {
          soltarRecableado(e2);
        } else if (!moviendo) {
          if (esOpcionUI) {
            var optId2 = e.id.slice(e.id.lastIndexOf('-opt-') + 5);
            App.revealOption(e.source, optId2);
          } else {
            App.select(e.source);
          }
        }
      }
      window.addEventListener('pointermove', mm);
      window.addEventListener('pointerup', mu);
      window.addEventListener('pointercancel', mu);
    });
  });
}

// ---------- conexión desde un puerto ----------
function empezarConexion(puerto, ev) {
  var origen = puerto.dataset.origen;
  var tipo = puerto.dataset.tipo; // 'opcion' | 'goto'
  var idx = parseInt(puerto.dataset.idx || '0', 10);
  var sg = geom[origen];
  if (!sg) return;
  var s = escenaPorId(origen);
  if (!s) return;
  var nOps = Math.max(1, s.options.length);
  var px = sg.x + sg.w * (tipo === 'opcion' ? (idx + 1) / (nOps + 1) : 0.96);
  var py = sg.y + sg.h;
  conexion = { tipo: 'conectar', origen: origen, tipoPuerto: tipo, idx: idx, px: px, py: py, inicio: { x: ev.clientX, y: ev.clientY } };
  dibujarTemporal(px, py, px, py, tipo === 'goto' ? CYD.BODY_GOTO_COLOR : CYD.optionColor(idx));
}
function empezarRecableado(e, sx, sy) {
  conexion = { tipo: 'recablear', edge: e, px: sx, py: sy };
  var color = '#ffd94a';
  if (e.kind === 'option' && e.optionCaption !== undefined) {
    var optId = e.id.slice(e.id.lastIndexOf('-opt-') + 5);
    var s = escenaPorId(e.source);
    if (s) {
      for (var i = 0; i < s.options.length; i++) {
        if (s.options[i].id === optId) color = CYD.optionColor(i);
      }
    }
  }
  dibujarTemporal(sx, sy, sx, sy, color);
}
function moverPunteroConexion(cx, cy) {
  if (!conexion) return;
  var p = pantallaAXY(cx, cy);
  dibujarTemporal(conexion.px, conexion.py, p.x, p.y,
    conexion.tipo === 'recablear' ? '#ffd94a' : (conexion.tipoPuerto === 'goto' ? CYD.BODY_GOTO_COLOR : CYD.optionColor(conexion.idx)));
}
function dibujarTemporal(x1, y1, x2, y2, color) {
  while (gTemporal.firstChild) gTemporal.removeChild(gTemporal.firstChild);
  var ruta = trazarRuta([{ x: x1, y: y1 }, { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }, { x: x2, y: y2 }], 4);
  var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ruta);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', color);
  p.setAttribute('stroke-width', '2');
  p.setAttribute('stroke-dasharray', '5 4');
  gTemporal.appendChild(p);
  var c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  c.setAttribute('cx', x2); c.setAttribute('cy', y2); c.setAttribute('r', '5');
  c.setAttribute('fill', color);
  gTemporal.appendChild(c);
}
function limpiarTemporal() {
  while (gTemporal.firstChild) gTemporal.removeChild(gTemporal.firstChild);
}

/** nodo bajo el cursor (con radio de imán), o null */
function nodoEn(clientX, clientY) {
  var p = pantallaAXY(clientX, clientY);
  var mejor = null, mejorD = Infinity;
  App.estado.project.scenes.forEach(function(s) {
    var g = geom[s.id];
    if (!g) return;
    var dentro = p.x >= g.x - RADIO_IMAN && p.x <= g.x + g.w + RADIO_IMAN &&
                 p.y >= g.y - RADIO_IMAN && p.y <= g.y + g.h + RADIO_IMAN;
    if (!dentro) return;
    var d = Math.hypot(p.x - (g.x + g.w / 2), p.y - (g.y + g.h / 2));
    if (d < mejorD) { mejorD = d; mejor = s; }
  });
  return mejor;
}

function soltarConexion(ev) {
  if (!conexion) return;
  var c = conexion;
  conexion = null;
  limpiarTemporal();
  var destino = nodoEn(ev.clientX, ev.clientY);
  var p = pantallaAXY(ev.clientX, ev.clientY);

  if (c.tipo === 'recablear') {
    var e = c.edge;
    var optId = e.id.slice(e.id.lastIndexOf('-opt-') + 5);
    if (destino && destino.id !== '??') {
      var label = destino.label.trim();
      App.updateOption(e.source, optId, { target: label }, null);
      if (label) App.toast('Opción recableada → #' + label, 'exito');
      else App.toast('La escena destino no tiene etiqueta: el enlace quedará roto hasta ponérsela', 'aviso');
    } else {
      App.updateOption(e.source, optId, { target: '' }, null);
      App.toast('Enlace descolgado: la opción se queda sin destino (línea roja hasta recablearla)', 'aviso');
    }
    return;
  }

  // conectar desde el círculo de una opción
  if (c.tipoPuerto === 'goto') {
    if (destino) {
      App.toast('El GOTO se cambia en el texto', 'info',
        'El círculo gris representa un salto escrito dentro del cuerpo: edítalo en la escena.');
    }
    return;
  }
  var src = escenaPorId(c.origen);
  if (!src) return;
  var opt = src.options[c.idx];
  if (!opt) return;

  if (destino) {
    var label = destino.label.trim();
    if (label && label === opt.target.trim()) return; // ya apuntaba ahí
    App.updateOption(src.id, opt.id, { target: label }, null);
    if (label) App.toast('Opción ' + (c.idx + 1) + ' enlazada → #' + label, 'exito');
    else App.toast('La escena destino no tiene etiqueta: ponle una (#…) para completar el enlace', 'aviso');
    return;
  }

  // soltado en el vacío: si apenas se movió fue un clic, no un arrastre
  if (Math.hypot(ev.clientX - c.inicio.x, ev.clientY - c.inicio.y) < 14) return;
  var nuevoId = App.addScene(Math.round(p.x - 110), Math.round(p.y - 50));
  var creado = escenaPorId(nuevoId);
  if (!creado) return;
  App.updateOption(src.id, opt.id, { target: creado.label.trim() }, null);
  App.select(src.id); // seguimos en la escena origen para ver la opción recableada
  App.toast('Escena "' + creado.title + '" creada y enlazada desde la opción ' + (c.idx + 1), 'exito');
}

// ============================================================
// API del módulo
// ============================================================
var Grafo = {
  init: function() {
    App = window.CYDUI.App;
    viewport = document.getElementById('grafo-viewport');
    mundo = document.getElementById('grafo-mundo');
    svg = document.getElementById('grafo-svg');
    gAristas = document.getElementById('grafo-aristas');
    gTemporal = document.getElementById('grafo-temporal');

    document.getElementById('grafo-mas').addEventListener('click', function() { Grafo.zoom(1.2, null); });
    document.getElementById('grafo-menos').addEventListener('click', function() { Grafo.zoom(1 / 1.2, null); });
    document.getElementById('grafo-fit').addEventListener('click', function() { Grafo.encajar(); });
    document.getElementById('btn-organizar').addEventListener('click', function() {
      App.autoLayout();
      Grafo.render();          // recoloca las tarjetas
      Grafo.encajar();         // y reencuadra la vista sobre el resultado
    });
    document.getElementById('btn-mas-escena').addEventListener('click', function() {
      var sel = escenaPorId(App.estado.selectedId);
      App.addScene((sel ? sel.x : 0) + 300, sel ? sel.y : 40);
    });

    // leyenda: OCULTA por defecto, se recuerda la elección en localStorage
    var leyendaAbierta = false;
    try { leyendaAbierta = window.localStorage.getItem('cyd-legend-open') === '1'; } catch (e) {}
    var muestra = document.getElementById('leyenda-colores');
    CYD.OPTION_COLORS.slice(0, 4).forEach(function(c) {
      var s = document.createElement('span');
      s.style.background = c;
      muestra.appendChild(s);
    });
    function pintarLeyenda() {
      document.getElementById('grafo-leyenda').hidden = !leyendaAbierta;
      document.getElementById('grafo-leyenda-btn').hidden = leyendaAbierta;
    }
    pintarLeyenda();
    document.getElementById('grafo-leyenda-btn').addEventListener('click', function() {
      leyendaAbierta = true;
      try { window.localStorage.setItem('cyd-legend-open', '1'); } catch (e) {}
      pintarLeyenda();
    });
    document.getElementById('grafo-leyenda-x').addEventListener('click', function() {
      leyendaAbierta = false;
      try { window.localStorage.setItem('cyd-legend-open', '0'); } catch (e) {}
      pintarLeyenda();
    });

    // rueda: con Ctrl (o pellizco en el trackpad) = zoom centrado en el cursor;
    // desplazamiento de trackpad (suave o con componente horizontal) = mover el lienzo;
    // rueda clásica de ratón (saltos grandes) = zoom, como antes
    viewport.addEventListener('wheel', function(e) {
      e.preventDefault();
      var trackpad = e.deltaMode === 0 && (Math.abs(e.deltaX) > 0 || Math.abs(e.deltaY) < 40);
      if (e.ctrlKey || e.metaKey) {
        Grafo.zoom(Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY });
      } else if (trackpad) {
        pararPanAnimado();
        vista.x -= e.deltaX;
        vista.y -= e.deltaY;
        aplicarVista();
      } else {
        Grafo.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, { x: e.clientX, y: e.clientY });
      }
    }, { passive: false });
    // doble clic en el fondo = nueva escena en ese punto
    viewport.addEventListener('dblclick', function(e) {
      if (e.target.closest('.nodo') || e.target.closest('.nodo-fantasma') ||
          e.target.closest('.puerto') || e.target.closest('button') ||
          e.target.closest('#grafo-leyenda')) return;
      var p = pantallaAXY(e.clientX, e.clientY);
      App.addScene(Math.round(p.x - 110), Math.round(p.y - 50));
    });

    // arrastrar el fondo = desplazar; doble clic = nueva escena
    viewport.addEventListener('pointerdown', function(e) {
      if (e.button !== 0 || pan) return;
      if (e.target.closest('.nodo') || e.target.closest('.nodo-fantasma') ||
          e.target.closest('.puerto') || e.target.closest('button')) return;
      pararPanAnimado();
      pan = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y, movio: false };
      viewport.setPointerCapture(e.pointerId);
      function mm(ev) {
        if (ev.pointerId !== e.pointerId) return;
        if (pinch) {
          // durante el pellizco manda el pellizco; al soltar un dedo se sigue sin salto
          pan.vx = vista.x - (ev.clientX - pan.x);
          pan.vy = vista.y - (ev.clientY - pan.y);
          pan.movio = true;
          return;
        }
        var dx = ev.clientX - pan.x, dy = ev.clientY - pan.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) { pan.movio = true; viewport.classList.add('pan'); }
        vista.x = pan.vx + dx;
        vista.y = pan.vy + dy;
        aplicarVista();
      }
      function mu(ev) {
        if (ev.pointerId !== e.pointerId) return;
        viewport.removeEventListener('pointermove', mm);
        viewport.removeEventListener('pointerup', mu);
        viewport.removeEventListener('pointercancel', mu);
        viewport.classList.remove('pan');
        viewport.releasePointerCapture && viewport.releasePointerCapture(e.pointerId);
        // clic simple en el fondo = deseleccionar (el doble clic lo gestiona 'dblclick')
        if (!pan.movio && ev.type === 'pointerup') App.select(null);
        pan = null;
      }
      viewport.addEventListener('pointermove', mm);
      viewport.addEventListener('pointerup', mu);
      viewport.addEventListener('pointercancel', mu);
    });

    // pellizco con dos dedos = zoom centrado entre ellos (y desplazar a la vez).
    // Fase de captura: se registra el dedo aunque caiga sobre una tarjeta.
    function medirPinch() {
      var ids = Object.keys(toques);
      if (ids.length < 2) return null;
      var a = toques[ids[0]], b = toques[ids[1]];
      return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    viewport.addEventListener('pointerdown', function(e) {
      if (e.pointerType !== 'touch') return;
      toques[e.pointerId] = { x: e.clientX, y: e.clientY };
      pinch = medirPinch();
    }, true);
    window.addEventListener('pointermove', function(e) {
      if (!toques[e.pointerId]) return;
      toques[e.pointerId] = { x: e.clientX, y: e.clientY };
      var m = medirPinch();
      if (!m || !pinch) return;
      vista.x += m.x - pinch.x;
      vista.y += m.y - pinch.y;
      Grafo.zoom(m.d / pinch.d, { x: m.x, y: m.y }); // aplica también el desplazamiento
      aplicarVista();
      pinch = m;
    });
    function soltarDedo(e) {
      if (!toques[e.pointerId]) return;
      delete toques[e.pointerId];
      pinch = medirPinch();
    }
    window.addEventListener('pointerup', soltarDedo);
    window.addEventListener('pointercancel', soltarDedo);
  },

  zoom: function(factor, centroPantalla) {
    pararPanAnimado();
    var r = viewport.getBoundingClientRect();
    var cx, cy;
    if (centroPantalla) { cx = centroPantalla.x - r.left; cy = centroPantalla.y - r.top; }
    else { cx = r.width / 2; cy = r.height / 2; }
    var k2 = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, vista.k * factor));
    if (k2 === vista.k) return;
    vista.x = cx - (cx - vista.x) * (k2 / vista.k);
    vista.y = cy - (cy - vista.y) * (k2 / vista.k);
    vista.k = k2;
    aplicarVista();
  },

  /** encaja todo el grafo en el viewport */
  encajar: function() {
    var scenes = App.estado.project.scenes;
    if (!scenes.length) { vista = { x: 0, y: 0, k: 1 }; aplicarVista(); return; }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    scenes.forEach(function(s) {
      var h = (geom[s.id] && geom[s.id].h) || 120;
      minX = Math.min(minX, s.x); minY = Math.min(minY, s.y);
      maxX = Math.max(maxX, s.x + NODO_W); maxY = Math.max(maxY, s.y + h);
    });
    var r = viewport.getBoundingClientRect();
    var k = Math.min(r.width / (maxX - minX + 120), r.height / (maxY - minY + 120), 1.4);
    k = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, k));
    vista.k = k;
    vista.x = (r.width - (maxX - minX) * k) / 2 - minX * k;
    vista.y = (r.height - (maxY - minY) * k) / 2 - minY * k;
    aplicarVista();
  },

  /** ilumina la tarjeta de la escena que está ejecutando el simulador
      y, si no se ve entera, desplaza el lienzo suavemente hasta ella */
  resaltar: function(id) {
    // quita la marca de la tarjeta que la tuviera antes
    mundo.querySelectorAll('.nodo.previa').forEach(function(n) {
      if (n.dataset.id !== id) n.classList.remove('previa');
    });
    if (!id) return;
    var objetivo = null;
    mundo.querySelectorAll('.nodo').forEach(function(n) {
      if (n.dataset.id === id) objetivo = n;
    });
    if (!objetivo) return;
    objetivo.classList.add('previa');

    // traer a la vista si queda fuera (con un margen)
    var g = geom[id];
    if (!g) return;
    var r = viewport.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return; // panel casi plegado: nada que traer
    var MARGEN = 26;
    var px = g.x * vista.k + vista.x, py = g.y * vista.k + vista.y;
    var pw = g.w * vista.k, ph = g.h * vista.k;
    var dx = 0, dy = 0;
    if (pw >= r.width - MARGEN * 2) dx = (r.width - pw) / 2 - px;
    else if (px < MARGEN) dx = MARGEN - px;
    else if (px + pw > r.width - MARGEN) dx = (r.width - MARGEN) - (px + pw);
    if (ph >= r.height - MARGEN * 2) dy = (r.height - ph) / 2 - py;
    else if (py < MARGEN) dy = MARGEN - py;
    else if (py + ph > r.height - MARGEN) dy = (r.height - MARGEN) - (py + ph);
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) animarPan(dx, dy);
  },

  /** reconstruye tarjetas + aristas */
  render: function() {
    // limpiar tarjetas (el svg se queda)
    Array.prototype.slice.call(mundo.querySelectorAll('.nodo, .nodo-fantasma')).forEach(function(n) {
      n.parentNode.removeChild(n);
    });
    var v = App.validacion();

    // nodos fantasma de enlaces rotos: uno por etiqueta inexistente,
    // colocado bajo la primera escena que lo enlaza
    var escenaPor = {};
    App.estado.project.scenes.forEach(function(s) { escenaPor[s.id] = s; });
    var fantasmas = {};
    v.edges.forEach(function(e) {
      if (!e.broken) return;
      var key = e.brokenLabel || '';
      if (fantasmas[key]) return;
      var src = escenaPor[e.source];
      var i = Object.keys(fantasmas).length;
      fantasmas[key] = {
        etiqueta: e.brokenLabel || '',
        x: (src ? src.x : 0) + 70 + (i % 3) * 70,
        y: (src ? src.y : 0) + 215 + Math.floor(i / 3) * 55,
      };
    });
    Object.keys(fantasmas).forEach(function(key) {
      var f = fantasmas[key];
      var idG = 'broken-' + (key || 'vacio');
      var pos = ghostPos[idG] || { x: f.x, y: f.y };
      var g = crearFantasma(f.etiqueta, pos.x, pos.y);
      g.dataset.gid = idG;
      mundo.appendChild(g);
    });

    // tarjetas de escena
    App.estado.project.scenes.forEach(function(s) {
      mundo.appendChild(crearTarjeta(s, { issues: v.issues }));
    });

    // medir alturas reales para las aristas
    geom = {};
    mundo.querySelectorAll('.nodo').forEach(function(n) {
      geom[n.dataset.id] = { x: parseFloat(n.style.left), y: parseFloat(n.style.top), w: n.offsetWidth, h: n.offsetHeight };
    });
    mundo.querySelectorAll('.nodo-fantasma').forEach(function(n) {
      geom[n.dataset.gid] = { x: parseFloat(n.style.left), y: parseFloat(n.style.top), w: n.offsetWidth, h: n.offsetHeight };
    });

    pintarAristas();
    document.getElementById('grafo-vacio').hidden = App.estado.project.scenes.length > 0;
    aplicarVista();
    cablearInteraccion();
  },
};

// interacción sobre tarjetas, puertos y fantasmas (tras cada render)
function cablearInteraccion() {
  mundo.querySelectorAll('.nodo').forEach(function(n) {
    var id = n.dataset.id;
    n.addEventListener('pointerdown', function(ev) {
      if (ev.button !== 0 || pinch) return; // segundo dedo de un pellizco: no arrastra
      if (ev.target.closest('.puerto')) {
        ev.preventDefault();
        ev.stopPropagation();
        empezarConexion(ev.target.closest('.puerto'), ev);
        var mm = function(e2) {
          if (e2.pointerId !== ev.pointerId) return;
          moverPunteroConexion(e2.clientX, e2.clientY);
        };
        var mu = function(e2) {
          if (e2.pointerId !== ev.pointerId) return;
          window.removeEventListener('pointermove', mm);
          window.removeEventListener('pointerup', mu);
          window.removeEventListener('pointercancel', mu);
          if (e2.type === 'pointercancel') { conexion = null; limpiarTemporal(); return; }
          soltarConexion(e2);
        };
        window.addEventListener('pointermove', mm);
        window.addEventListener('pointerup', mu);
        window.addEventListener('pointercancel', mu);
        return;
      }
      // arrastrar la tarjeta
      ev.preventDefault();
      var s = escenaPorId(id);
      if (!s) return;
      // la posición se lleva en local mientras se arrastra: el estado del
      // proyecto no se toca hasta soltar (así deshacer devuelve la tarjeta a su sitio)
      var inicio = { x: ev.clientX, y: ev.clientY, ox: s.x, oy: s.y, movio: false, nx: s.x, ny: s.y };
      var mm = function(e2) {
        if (e2.pointerId !== ev.pointerId) return;
        var dx = (e2.clientX - inicio.x) / vista.k;
        var dy = (e2.clientY - inicio.y) / vista.k;
        if (Math.abs(dx) + Math.abs(dy) > 2) inicio.movio = true;
        if (!inicio.movio) return;
        inicio.nx = Math.round(inicio.ox + dx);
        inicio.ny = Math.round(inicio.oy + dy);
        n.style.left = inicio.nx + 'px';
        n.style.top = inicio.ny + 'px';
        if (geom[id]) { geom[id].x = inicio.nx; geom[id].y = inicio.ny; }
        pintarAristasPronto();
      };
      var mu = function(e2) {
        if (e2.pointerId !== ev.pointerId) return;
        window.removeEventListener('pointermove', mm);
        window.removeEventListener('pointerup', mu);
        window.removeEventListener('pointercancel', mu);
        if (inicio.movio) {
          App.setScenePos(id, inicio.nx, inicio.ny); // persistencia (un paso de deshacer)
        } else if (e2.type === 'pointerup') {
          App.select(id); // clic simple: editar
        }
      };
      window.addEventListener('pointermove', mm);
      window.addEventListener('pointerup', mu);
      window.addEventListener('pointercancel', mu);
    });
    n.addEventListener('dblclick', function() { App.select(id); });
  });

  mundo.querySelectorAll('.nodo-fantasma').forEach(function(g) {
    g.addEventListener('pointerdown', function(ev) {
      if (ev.button !== 0) return;
      if (ev.target.closest('.puerto')) return;
      ev.preventDefault();
      ev.stopPropagation();
      var gid = g.dataset.gid;
      var inicio = { x: ev.clientX, y: ev.clientY, ox: parseFloat(g.style.left), oy: parseFloat(g.style.top) };
      var mm = function(e2) {
        var x = Math.round(inicio.ox + (e2.clientX - inicio.x) / vista.k);
        var y = Math.round(inicio.oy + (e2.clientY - inicio.y) / vista.k);
        g.style.left = x + 'px';
        g.style.top = y + 'px';
        if (geom[gid]) { geom[gid].x = x; geom[gid].y = y; }
        pintarAristasPronto();
      };
      var mu = function(e2) {
        window.removeEventListener('pointermove', mm);
        window.removeEventListener('pointerup', mu);
        window.removeEventListener('pointercancel', mu);
        ghostPos[gid] = { x: parseFloat(g.style.left), y: parseFloat(g.style.top) };
        void e2;
      };
      window.addEventListener('pointermove', mm);
      window.addEventListener('pointerup', mu);
      window.addEventListener('pointercancel', mu);
    });
  });
}

window.CYDUI = window.CYDUI || {};
window.CYDUI.Grafo = Grafo;
})();
