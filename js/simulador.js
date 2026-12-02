/* ============================================================
   CYD STUDIO — simulador.js
   Simulador de ZX Spectrum: ejecuta el librojuego con el
   intérprete CYD (js/cyd-nucleo.js) sobre una pantalla emulada
   en un <canvas>: paleta, FLASH, cursor, TYPERATE y escala con
   el panel inferior. JS puro: sin React.
   ============================================================ */
(function() {
'use strict';

var App = null;
var canvas, ctx, area, tv;
var buffer, bctx, imageData = null;
var rafId = 0, t0 = 0;
var runner = null, screen = null;
var inputs = null;
var velocidad = 1;
var escenaActualId = null;
var estado = { kind: 'idle' };
var opciones = null;
var jugando = false;        // hay una partida en marcha (EJECUTAR)
// vista previa de la escena seleccionada cuando no se está jugando
var previa = { runner: null, token: 0, timer: 0, proyecto: null, escena: null };

const NAT_W = 392; // ancho natural de la caja (380 de TV + aire)
const NAT_H = 300; // alto natural aprox (292 de TV + aire)

/** Gestiona la entrada del usuario hacia las promesas del intérprete */
function ControladorEntrada() {
  this.claves = new Set();
  this.resolverOpcion = null;
  this.timer = null;
}
ControladorEntrada.prototype.tecla = function() {
  var self = this;
  return new Promise(function(r) { self.claves.add(r); });
};
ControladorEntrada.prototype.darTecla = function() {
  var self = this;
  this.claves.forEach(function(r) { r(); });
  this.claves.clear();
};
ControladorEntrada.prototype.opcion = function(timeoutFrames) {
  var self = this;
  return new Promise(function(resolve) {
    self.resolverOpcion = resolve;
    if (timeoutFrames !== null && timeoutFrames !== undefined) {
      self.timer = setTimeout(function() {
        if (self.resolverOpcion) {
          var r = self.resolverOpcion;
          self.resolverOpcion = null;
          r(null);
        }
      }, (timeoutFrames * 1000) / 50);
    }
  });
};
ControladorEntrada.prototype.darOpcion = function(i) {
  if (this.timer) clearTimeout(this.timer);
  var r = this.resolverOpcion;
  this.resolverOpcion = null;
  if (r) r(i);
};
ControladorEntrada.prototype.hayOpciones = function() {
  return this.resolverOpcion !== null;
};
ControladorEntrada.prototype.dispose = function() {
  this.darTecla();
  if (this.timer) clearTimeout(this.timer);
  if (this.resolverOpcion) { this.resolverOpcion(null); this.resolverOpcion = null; }
};

// ---------- estado y pintado ----------
function pintarEstado() {
  var caja = document.getElementById('sim-estado');
  var texto;
  if (estado.kind === 'error') {
    texto = '⚠ ' + (estado.message || 'error');
    caja.className = 'sim-estado error';
  } else if (estado.kind === 'end') {
    texto = '■ FIN del librojuego. Pulsa EJECUTAR para volver a jugar.';
    caja.className = 'sim-estado fin';
  } else if (estado.kind === 'running') {
    var titulo = '...';
    if (escenaActualId) {
      var s = null;
      App.estado.project.scenes.forEach(function(x) { if (x.id === escenaActualId) s = x; });
      if (s) titulo = s.title;
    }
    texto = '▶ Ejecutando: ' + titulo;
    caja.className = 'sim-estado';
  } else if (estado.kind === 'waiting-key') {
    texto = '⌨ Esperando pulsación: pulsa una tecla o haz clic en la pantalla';
    caja.className = 'sim-estado';
  } else if (estado.kind === 'choosing') {
    texto = '⚖ Elige una opción (teclas 1-9 o los botones)';
    caja.className = 'sim-estado';
  } else if (estado.kind === 'preview') {
    texto = '👁 Vista previa de «' + estado.titulo + '»: así se ve al llegar a la escena (sin esperas ni teclas' +
      (estado.parada ? '; se detiene en ' + estado.parada : '') + '). Pulsa EJECUTAR para jugar.' +
      (estado.message ? '\n⚠ ' + estado.message : '');
    caja.className = 'sim-estado' + (estado.message ? ' error' : '');
  } else {
    texto = 'Parado. Pulsa EJECUTAR o ▶ Probar desde aquí en una escena.';
    caja.className = 'sim-estado';
  }
  caja.textContent = texto;
  document.getElementById('sim-parar').disabled = !jugando;
}

function pintarOpciones(soloVer) {
  var cont = document.getElementById('sim-opciones');
  cont.innerHTML = '';
  if (!opciones || !opciones.length) return;
  opciones.forEach(function(o, i) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'retro-btn';
    var n = document.createElement('span');
    n.className = 'num-opt';
    n.textContent = (i + 1) + '.';
    b.appendChild(n);
    b.appendChild(document.createTextNode(' ' + (o.caption || '(opcion ' + (i + 1) + ')') + ' '));
    var d = document.createElement('span');
    d.className = 'destino-opt';
    d.textContent = '#' + (o.target || '');
    b.appendChild(d);
    if (soloVer) b.disabled = true; // vista previa: las opciones solo se muestran
    else b.addEventListener('click', function() {
      if (inputs) inputs.darOpcion(i);
    });
    cont.appendChild(b);
  });
}

// ---------- ejecución ----------
function parar() {
  if (runner) runner.stop();
  if (inputs) inputs.dispose();
  runner = null;
  screen = null;
  opciones = null;
  escenaActualId = null;
  jugando = false;
  estado = { kind: 'idle' };
  pintarOpciones();
  pintarEstado();
  App.setPreviewSceneId(null);
  programarVistaPrevia(true);
}

// ---------- vista previa de la escena seleccionada ----------
function pararVistaPrevia() {
  clearTimeout(previa.timer);
  previa.token++;
  if (previa.runner) previa.runner.stop();
  previa.runner = null;
}
/** Programa la vista previa si cambió la escena seleccionada o el proyecto */
function programarVistaPrevia(forzar) {
  if (jugando) return;
  var id = App.estado.selectedId;
  if (!id) return;
  if (!forzar && previa.escena === id && previa.proyecto === App.estado.project) return;
  clearTimeout(previa.timer);
  previa.timer = setTimeout(function() { vistaPrevia(id); }, forzar ? 0 : 200);
}
function vistaPrevia(sceneId) {
  if (jugando) return;
  var proyecto = App.estado.project;
  var escena = null;
  proyecto.scenes.forEach(function(s) { if (s.id === sceneId) escena = s; });
  if (!escena) return;
  pararVistaPrevia();
  previa.escena = sceneId;
  previa.proyecto = proyecto;
  var token = previa.token;
  var visitas = 0, ops = null, error = null, parada = '';
  var r = new CYD.CydRunner(proyecto, {
    onScene: function(id) {
      // se para al salir de la escena (GOTO/GOSUB a otra o caída a la siguiente)
      if (id === null) return;
      if (++visitas > 1) { parada = 'el salto a otra escena'; r.stop(); }
    },
    onStatus: function(st) { if (st.kind === 'error') error = st.message; },
    onOptions: function(o) { if (o && !ops) { ops = o; parada = 'el menú de opciones'; r.stop(); } },
    keyInput: function() { return Promise.resolve(); },
    optionInput: function() { return new Promise(function() {}); },
  });
  r.instant = true;
  r.maxSteps = 20000;
  previa.runner = r;
  screen = r.screen;
  r.run(sceneId, { prelude: true }).then(function() {
    if (token !== previa.token || jugando) return;
    if (ops && ops[0] && ops[0].pos && r.screen.optionBullets) {
      r.screen.cursor = { x: ops[0].pos.x, y: ops[0].pos.y, base: 128 }; // viñeta de la 1ª opción
    }
    if (!parada && !error && !ops) parada = '';
    opciones = ops;
    pintarOpciones(true);
    estado = { kind: 'preview', titulo: escena.title || escena.label || 'escena', message: error, parada: parada };
    pintarEstado();
  });
}

function ejecutar(sceneId) {
  pararVistaPrevia();
  jugando = true;
  if (runner) runner.stop();
  if (inputs) inputs.dispose();
  inputs = new ControladorEntrada();
  var proyecto = App.estado.project;
  runner = new CYD.CydRunner(proyecto, {
    onScene: function(id) {
      escenaActualId = id;
      App.setPreviewSceneId(id);
    },
    onStatus: function(st) {
      estado = st;
      if (st.kind === 'end' || st.kind === 'error') jugando = false; // la pantalla final se queda
      pintarEstado();
    },
    onOptions: function(opts) {
      opciones = opts;
      pintarOpciones();
    },
    keyInput: function() { return inputs.tecla(); },
    optionInput: function(timeoutFrames) { return inputs.opcion(timeoutFrames); },
  });
  runner.speed = velocidad;
  screen = runner.screen;
  opciones = null;
  pintarOpciones();
  void runner.run(sceneId);
}

// ---------- escala de la pantalla con el panel inferior ----------
function remedir() {
  if (!area || !tv) return;
  var aw = area.clientWidth, ah = area.clientHeight;
  if (aw <= 0 || ah <= 0) return;
  var s = Math.min(aw / NAT_W, ah / NAT_H);
  var w = Math.round(Math.max(180, Math.min(380 * s, 380 * 3)));
  tv.style.width = w + 'px';
}

// ============================================================
var Simulador = {
  init: function() {
    App = window.CYDUI.App;
    canvas = document.getElementById('sim-canvas');
    area = document.getElementById('sim-area');
    tv = document.getElementById('sim-tv');
    ctx = canvas.getContext('2d');
    if (ctx) ctx.imageSmoothingEnabled = false;

    buffer = document.createElement('canvas');
    buffer.width = 320;
    buffer.height = 240;
    bctx = buffer.getContext('2d');
    if (bctx) imageData = bctx.createImageData(320, 240);

    document.getElementById('sim-ejecutar').addEventListener('click', function() {
      var escenas = App.estado.project.scenes;
      var inicio = null;
      for (var i = 0; i < escenas.length; i++) { if (escenas[i].isStart) { inicio = escenas[i]; break; } }
      if (!inicio && escenas.length) inicio = escenas[0];
      if (inicio) ejecutar(inicio.id);
    });
    document.getElementById('sim-parar').addEventListener('click', parar);
    document.getElementById('sim-velocidad').addEventListener('change', function(e) {
      velocidad = Number(e.target.value);
      if (runner) runner.speed = velocidad;
    });
    canvas.addEventListener('click', function() { if (inputs) inputs.darTecla(); });

    // teclado: 1-9 eligen opción; cualquier tecla = WAITKEY/clic en pantalla.
    // Espacio y Enter no deben reactivar el último botón pulsado.
    window.addEventListener('keydown', function(e) {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!inputs) return;
      if (/^[1-9]$/.test(e.key) && inputs.hayOpciones()) {
        e.preventDefault();
        inputs.darOpcion(parseInt(e.key, 10) - 1);
        return;
      }
      if (e.key === 'Escape') return; // no cuenta como tecla de juego
      if (e.key === ' ' || e.key === 'Enter') e.preventDefault();
      inputs.darTecla();
    });

    // la pantalla crece/encoge con el panel inferior
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function() { remedir(); });
      ro.observe(area);
    }
    window.addEventListener('resize', remedir);
    remedir();

    // vista previa: al seleccionar o editar una escena, si no se está jugando
    App.suscribir(function() { programarVistaPrevia(false); });
    programarVistaPrevia(true);

    // bucle de render (~60 fps, con fase FLASH y cursor)
    t0 = performance.now();
    var loop = function() {
      var t = performance.now() - t0;
      if (screen && imageData && bctx && ctx) {
        // FLASH cada 16 fotogramas (320 ms); cursores animados de 8 fases
        screen.render(imageData, Math.floor(t / 320) % 2 === 0, Math.floor(t / 100));
        bctx.putImageData(imageData, 0, 0);
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(buffer, 0, 0, 320, 240, 0, 0, canvas.width, canvas.height);
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  },

  ejecutar: function(sceneId) {
    // se llama desde "▶ Probar desde aquí"; con retardo para que el panel
    // de la pestaña esté visible antes de medir el área
    setTimeout(function() {
      remedir();
      ejecutar(sceneId);
    }, 0);
  },

  remedir: remedir,
  // pantalla emulada actual (partida o vista previa); útil para pruebas
  pantalla: function() { return screen; },
};

window.CYDUI = window.CYDUI || {};
window.CYDUI.Simulador = Simulador;
})();
