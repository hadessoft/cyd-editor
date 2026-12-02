/* ============================================================
   CYD STUDIO — imagenes.js
   Gestor de las imágenes del proyecto (PICTURE n): pantallas .scr
   del Spectrum (6912 bytes) guardadas en project.images[n] en base64.
   · Añadir .scr (o PNG/JPG/GIF/WEBP convertidos a .scr aquí mismo).
   · Miniatura, número (0-255), tamaño y escenas que la usan.
   · Renumerar, descargar el .scr y borrar.
   «Export .cyd» las incluye en un .zip con la carpeta IMAGES/NNN.scr.
   JS puro: sin librerías.
   ============================================================ */
(function() {
'use strict';

var App = null;
var dlg = null;          // raíz del diálogo
var tramado = true;      // tramado (dithering) al convertir PNG/JPG

var SCR_BYTES = 6912;

// ---------- utilidades ----------
function bytesABase64(bytes) {
  var bin = '';
  for (var i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
function tres(n) { return ('00' + n).slice(-3); }
function imagenes() { return App.estado.project.images || {}; }
function numeros() {
  return Object.keys(imagenes()).filter(function(k) { return /^\d+$/.test(k) && +k <= 255; })
    .map(Number).sort(function(a, b) { return a - b; });
}
function primerLibre(desde) {
  var usados = imagenes();
  for (var n = desde || 0; n <= 255; n++) if (!usados[n]) return n;
  for (var m = 0; m < (desde || 0); m++) if (!usados[m]) return m;
  return -1;
}
/** Escenas que usan la imagen n (PICTURE n con un número literal) */
function escenasQueUsan(n) {
  var re = /\bPICTURE\s+(\d+)\b/gi;
  return App.estado.project.scenes.filter(function(s) {
    var usa = false;
    CYD.parseCyd(s.body).forEach(function(tk) {
      if (tk.kind !== 'cmd') return;
      var m; re.lastIndex = 0;
      while ((m = re.exec(tk.raw))) if (+m[1] === n) usa = true;
    });
    return usa;
  });
}
function mutar(fn) { App.mutar(function(p) { p.images = Object.assign({}, p.images || {}); fn(p); }, null); }

// ---------- conversión de una imagen cualquiera a .scr ----------
var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; // 4x4, /16
function paleta() {
  return CYD.ZX_PALETTE.map(function(par) {
    return par.map(function(h) {
      return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    });
  });
}
function d2(a, r, g, b) { var x = a[0] - r, y = a[1] - g, z = a[2] - b; return x * x + y * y + z * z; }

/**
 * RGBA 256x192 → .scr. Por cada celda 8×8 se prueban los dos brillos y todas
 * las parejas de colores, y se queda la de menor error (2 colores por celda,
 * como el hardware). Con tramado, cada píxel se reparte entre los dos colores
 * según su posición en el segmento que los une y una matriz de Bayer 4×4.
 */
function rgbaAScr(px, conTramado) {
  var pal = paleta();
  var scr = new Uint8Array(SCR_BYTES);
  var ZS = CYD.ZxScreen;
  for (var cy = 0; cy < 24; cy++) {
    for (var cx = 0; cx < 32; cx++) {
      var celda = [];
      for (var y = 0; y < 8; y++) {
        for (var x = 0; x < 8; x++) {
          var o = ((cy * 8 + y) * 256 + cx * 8 + x) * 4;
          celda.push([px[o], px[o + 1], px[o + 2]]);
        }
      }
      var mejor = null;
      for (var br = 0; br < 2; br++) {
        for (var a = 0; a < 8; a++) {
          for (var b = a; b < 8; b++) {
            var ca = pal[a][br], cb = pal[b][br], err = 0;
            for (var k = 0; k < 64; k++) {
              var p = celda[k];
              err += Math.min(d2(ca, p[0], p[1], p[2]), d2(cb, p[0], p[1], p[2]));
            }
            if (!mejor || err < mejor.err) mejor = { err: err, a: a, b: b, br: br };
          }
        }
      }
      // asignación de cada píxel: bit 1 = tinta (color b), bit 0 = papel (color a)
      var A = pal[mejor.a][mejor.br], B = pal[mejor.b][mejor.br];
      var seg = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      var len2 = seg[0] * seg[0] + seg[1] * seg[1] + seg[2] * seg[2];
      var bits = [], unos = 0;
      for (var k2 = 0; k2 < 64; k2++) {
        var q = celda[k2], on;
        if (!len2) on = false;
        else if (conTramado) {
          var t = ((q[0] - A[0]) * seg[0] + (q[1] - A[1]) * seg[1] + (q[2] - A[2]) * seg[2]) / len2;
          var umbral = (BAYER[((k2 >> 3) & 3) * 4 + (k2 & 3)] + 0.5) / 16;
          on = t > umbral;
        } else {
          on = d2(B, q[0], q[1], q[2]) < d2(A, q[0], q[1], q[2]);
        }
        bits.push(on);
        if (on) unos++;
      }
      // el color mayoritario hace de papel (como suelen dibujarse las pantallas)
      var invertir = unos > 32;
      var ink = invertir ? mejor.a : mejor.b, paper = invertir ? mejor.b : mejor.a;
      for (var yy = 0; yy < 8; yy++) {
        var byte = 0;
        for (var xx = 0; xx < 8; xx++) if (bits[yy * 8 + xx] !== invertir) byte |= 0x80 >> xx;
        scr[ZS.byteIndex(cx * 8, cy * 8 + yy)] = byte;
      }
      scr[6144 + cy * 32 + cx] = (mejor.br ? 0x40 : 0) | (paper << 3) | ink;
    }
  }
  return scr;
}

function cargarImagenComoScr(file) {
  return new Promise(function(res, rej) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function() {
      var c = document.createElement('canvas');
      c.width = 256; c.height = 192;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 256, 192);
      // encaja la imagen entera (sin recortar) centrada en 256x192
      var k = Math.min(256 / img.width, 192 / img.height);
      var w = Math.round(img.width * k), h = Math.round(img.height * k);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, Math.round((256 - w) / 2), Math.round((192 - h) / 2), w, h);
      URL.revokeObjectURL(url);
      res(rgbaAScr(ctx.getImageData(0, 0, 256, 192).data, tramado));
    };
    img.onerror = function() { URL.revokeObjectURL(url); rej(new Error('imagen ilegible')); };
    img.src = url;
  });
}

function leerFichero(file) {
  if (/\.scr$/i.test(file.name)) {
    return file.arrayBuffer().then(function(buf) {
      var b = new Uint8Array(buf);
      if (b.length !== SCR_BYTES) {
        throw new Error('un .scr debe tener 6912 bytes y este tiene ' + b.length);
      }
      return b;
    });
  }
  return cargarImagenComoScr(file);
}

function anadirFicheros(files) {
  var lista = Array.prototype.slice.call(files || []);
  if (!lista.length) return;
  var hechas = 0, fallos = [];
  var cadena = Promise.resolve();
  lista.forEach(function(f) {
    cadena = cadena.then(function() {
      return leerFichero(f).then(function(bytes) {
        // "005.scr" o "img5.png" proponen el número 5 si está libre
        var m = /(\d{1,3})\.[^.]+$/.exec(f.name);
        var n = m && +m[1] <= 255 && !imagenes()[+m[1]] ? +m[1] : primerLibre(0);
        if (n < 0) throw new Error('ya hay 256 imágenes');
        var b64 = bytesABase64(bytes);
        mutar(function(p) {
          p.images[n] = b64;
          p.imageNames = Object.assign({}, p.imageNames || {});
          p.imageNames[n] = f.name;
        });
        hechas++;
      }).catch(function(e) { fallos.push(f.name + ': ' + e.message); });
    });
  });
  cadena.then(function() {
    if (hechas) App.toast(hechas + ' imagen(es) añadida(s)', 'exito', 'Úsalas con [[PICTURE n : DISPLAY 1]].');
    if (fallos.length) App.toast('No se han podido añadir ' + fallos.length + ' fichero(s)', 'error', fallos.join(' · '));
    pintar();
  });
}

// ---------- diálogo ----------
function construir() {
  dlg = document.createElement('div');
  dlg.id = 'dlg-imagenes';
  dlg.hidden = true;
  dlg.innerHTML =
    '<div class="modal-fondo"></div>' +
    '<div class="modal-caja retro-panel imagenes-caja" role="dialog" aria-modal="true" aria-labelledby="img-titulo">' +
      '<p id="img-titulo" class="modal-titulo">IMÁGENES DEL PROYECTO</p>' +
      '<div class="imagenes-barra">' +
        '<button type="button" class="retro-btn retro-btn--accent" id="img-anadir">+ Añadir imagen</button>' +
        '<label class="imagenes-tramado" title="Al convertir PNG/JPG, simula tonos intermedios con una trama de puntos">' +
          '<input type="checkbox" id="img-tramado" checked> tramado al convertir PNG/JPG</label>' +
        '<span class="imagenes-total" id="img-total"></span>' +
        '<input type="file" id="img-fichero" accept=".scr,image/png,image/jpeg,image/gif,image/webp" multiple hidden>' +
      '</div>' +
      '<p class="imagenes-ayuda">Cada imagen es una pantalla .scr de Spectrum con un número (0-255): ' +
        '<code>[[PICTURE 3 : DISPLAY 1]]</code> muestra la 3. Al exportar se guardan como <code>IMAGES/003.scr</code>. ' +
        'Los PNG/JPG se convierten a 256×192 con 2 colores por celda de 8×8. Puedes arrastrar ficheros aquí.</p>' +
      '<div class="imagenes-lista" id="img-lista"></div>' +
      '<div class="modal-botones"><button type="button" class="retro-btn" id="img-cerrar">✓ Cerrar</button></div>' +
    '</div>';
  document.getElementById('app').appendChild(dlg);

  dlg.querySelector('.modal-fondo').addEventListener('click', cerrar);
  dlg.querySelector('#img-cerrar').addEventListener('click', cerrar);
  dlg.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && document.getElementById('modal').hidden) { e.preventDefault(); cerrar(); }
  });
  var fich = dlg.querySelector('#img-fichero');
  dlg.querySelector('#img-anadir').addEventListener('click', function() { fich.click(); });
  fich.addEventListener('change', function() { anadirFicheros(fich.files); fich.value = ''; });
  dlg.querySelector('#img-tramado').addEventListener('change', function(e) { tramado = e.target.checked; });
  var caja = dlg.querySelector('.imagenes-caja');
  caja.addEventListener('dragover', function(e) { e.preventDefault(); caja.classList.add('soltar'); });
  caja.addEventListener('dragleave', function() { caja.classList.remove('soltar'); });
  caja.addEventListener('drop', function(e) {
    e.preventDefault();
    caja.classList.remove('soltar');
    anadirFicheros(e.dataTransfer && e.dataTransfer.files);
  });
}

function pintar() {
  if (!dlg || dlg.hidden) return;
  var lista = dlg.querySelector('#img-lista');
  var nums = numeros();
  var total = 0;
  nums.forEach(function(n) { total += imagenes()[n].length; });
  dlg.querySelector('#img-total').textContent = nums.length + ' imagen(es) · ' +
    Math.round(total / 1024) + ' KB en el proyecto';
  lista.innerHTML = '';
  if (!nums.length) {
    lista.innerHTML = '<p class="imagenes-vacio">Todavía no hay imágenes. Pulsa «+ Añadir imagen» o arrastra aquí ficheros .scr / .png / .jpg.</p>';
    return;
  }
  var nombres = App.estado.project.imageNames || {};
  nums.forEach(function(n) {
    var datos = CYD.scrFromBase64(imagenes()[n]);
    var tarjeta = App.el('div', 'imagen-tarjeta');
    var cv = document.createElement('canvas');
    cv.width = 256; cv.height = 192;
    cv.className = 'imagen-mini';
    if (datos.length >= SCR_BYTES) {
      var ctx = cv.getContext('2d');
      ctx.putImageData(CYD.renderScr(datos, ctx.createImageData(256, 192)), 0, 0);
    }
    tarjeta.appendChild(cv);

    var fila = App.el('div', 'imagen-fila');
    var lab = App.el('label', 'imagen-num');
    lab.appendChild(document.createTextNode('Nº '));
    var inp = document.createElement('input');
    inp.type = 'number'; inp.min = '0'; inp.max = '255'; inp.value = String(n);
    inp.className = 'retro-input';
    inp.title = 'Número de la imagen (PICTURE n). Cámbialo para renumerarla.';
    inp.addEventListener('change', function() { renumerar(n, parseInt(inp.value, 10), inp); });
    lab.appendChild(inp);
    fila.appendChild(lab);
    fila.appendChild(App.el('span', 'imagen-fichero', tres(n) + '.scr'));
    tarjeta.appendChild(fila);

    var usos = escenasQueUsan(n);
    var info = App.el('div', 'imagen-info',
      (nombres[n] ? App.trunc(nombres[n], 26) + ' · ' : '') + (datos.length / 1024).toFixed(1) + ' KB');
    tarjeta.appendChild(info);
    var uso = App.el('div', 'imagen-uso' + (usos.length ? '' : ' sin-uso'),
      usos.length ? 'En: ' + usos.map(function(s) { return '#' + (s.label || s.title); }).join(', ') : 'Sin usar en ningún PICTURE');
    tarjeta.appendChild(uso);

    var botones = App.el('div', 'imagen-botones');
    var bDesc = App.el('button', 'retro-mini', '⇩ .scr');
    bDesc.type = 'button';
    bDesc.title = 'Descargar ' + tres(n) + '.scr';
    bDesc.addEventListener('click', function() {
      App.descargarBlob(new Blob([datos], { type: 'application/octet-stream' }), tres(n) + '.scr');
    });
    var bBorrar = App.el('button', 'retro-mini retro-mini--danger', '✕ Borrar');
    bBorrar.type = 'button';
    bBorrar.addEventListener('click', function() { borrar(n, usos.length); });
    botones.appendChild(bDesc);
    botones.appendChild(bBorrar);
    tarjeta.appendChild(botones);
    lista.appendChild(tarjeta);
  });
}

function renumerar(viejo, nuevo, inp) {
  if (!(nuevo >= 0 && nuevo <= 255) || nuevo === viejo) { inp.value = String(viejo); return; }
  if (imagenes()[nuevo]) {
    App.toast('Ya hay una imagen con el número ' + nuevo, 'error', 'Bórrala o renumérala antes.');
    inp.value = String(viejo);
    return;
  }
  mutar(function(p) {
    p.images[nuevo] = p.images[viejo];
    delete p.images[viejo];
    if (p.imageNames && p.imageNames[viejo] !== undefined) {
      p.imageNames = Object.assign({}, p.imageNames);
      p.imageNames[nuevo] = p.imageNames[viejo];
      delete p.imageNames[viejo];
    }
  });
  App.toast('Imagen ' + viejo + ' → ' + nuevo, 'exito',
    'Recuerda cambiar los PICTURE ' + viejo + ' de tus escenas por PICTURE ' + nuevo + '.');
  pintar();
}

function borrar(n, usos) {
  App.confirmar({
    titulo: '¿BORRAR IMAGEN ' + n + '?',
    peligro: true,
    okLabel: 'Borrar',
    texto: usos ? 'La usan <span class="destacado">' + usos + '</span> escena(s): el simulador mostrará un marcador y ' +
      'el compilador no encontrará <span class="destacado">' + tres(n) + '.scr</span>.' : 'No la usa ninguna escena.',
  }).then(function(si) {
    if (!si) return;
    mutar(function(p) {
      delete p.images[n];
      if (p.imageNames) { p.imageNames = Object.assign({}, p.imageNames); delete p.imageNames[n]; }
    });
    pintar();
  });
}

function abrir() {
  if (!dlg) construir();
  dlg.hidden = false;
  pintar();
  dlg.querySelector('#img-anadir').focus();
}
function cerrar() { if (dlg) dlg.hidden = true; }

var Imagenes = {
  init: function() {
    App = window.CYDUI.App;
    var b = document.getElementById('btn-imagenes');
    if (b) b.addEventListener('click', abrir);
    App.suscribir(function() { pintar(); });
  },
  abrir: abrir,
  rgbaAScr: rgbaAScr, // expuesto para pruebas
};

window.CYDUI = window.CYDUI || {};
window.CYDUI.Imagenes = Imagenes;
})();
