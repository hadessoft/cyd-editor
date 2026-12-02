/* ============================================================
   CYD STUDIO — nucleo del lenguaje CYD en JavaScript puro.
   Generado a partir de src/lib/cyd/*.ts (intérprete, parser,
   validador, importador, pantalla ZX y demo incluida).
   NO requiere Node, ni React, ni Next, ni ningún build:
   se carga con un <script> normal y expone el objeto global CYD.
   ============================================================ */
(function() {
'use strict';
var __mods = {};
function __mod(name, factory) {
  var module = { exports: {} };
  factory(module, module.exports, function(id) {
    id = String(id).replace(/^\.\//, '').replace(/\.js$/, '');
    if (!__mods[id]) throw new Error('modulo no encontrado: ' + id);
    return __mods[id].exports;
  });
  __mods[name] = module;
}
__mod("types", function(module, exports, require) {
"use strict";
// Tipos del proyecto CYD Studio
Object.defineProperty(exports, "__esModule", { value: true });
exports.LABEL_RE = void 0;
exports.uid = uid;
exports.newScene = newScene;
exports.labelOf = labelOf;
// regex oficial de etiquetas: letras, cifras y subrayado; empieza por letra
exports.LABEL_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
function uid() {
    return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
}
function newScene(partial = {}) {
    return {
        id: uid(),
        label: '',
        title: 'Nueva escena',
        body: '',
        options: [],
        isStart: false,
        x: 0,
        y: 0,
        ...partial,
    };
}
function labelOf(s) {
    return s.label.trim();
}

});

__mod("parse", function(module, exports, require) {
"use strict";
// Parser del formato CYD, con las mismas reglas que el compilador real
// (ChooseYourDestiny/src/cydc/cydc/cydc_lexer.py):
//  - El fuente empieza en modo TEXTO: todo es texto imprimible (incluidos
//    espacios, saltos de línea, ';' y corchetes sueltos '[').
//  - Solo "[[" abre un bloque de código y solo "]]" lo cierra.
//  - Comentarios: únicamente /* ... */ dentro del código (no existe '//').
//  - Sentencias separadas por ':' o saltos de línea.
//  - #Nombre equivale a LABEL Nombre.
// Versiones antiguas de CYD Studio usaban además bloques "[ ... ]" de un solo
// corchete y comentarios '//': legacyToReal() los convierte a la sintaxis real.
Object.defineProperty(exports, "__esModule", { value: true });
exports.SYNTAX_VERSION = 2;
exports.stripComments = stripComments;
exports.splitStatements = splitStatements;
exports.expandStatements = expandStatements;
exports.parseCyd = parseCyd;
exports.parseStatement = parseStatement;
exports.stmtLabelName = stmtLabelName;
exports.stmtGotoTarget = stmtGotoTarget;
exports.stmtGosubTarget = stmtGosubTarget;
exports.stmtIsOption = stmtIsOption;
exports.blockHasEnd = blockHasEnd;
exports.stmtSpans = stmtSpans;
exports.scanCodeBlocks = scanCodeBlocks;
exports.legacyToReal = legacyToReal;
exports.legacyCommentsToReal = legacyCommentsToReal;
function stripComments(code) {
    let out = '';
    let i = 0;
    while (i < code.length) {
        if (code[i] === '/' && code[i + 1] === '*') {
            const end = code.indexOf('*/', i + 2);
            i = end === -1 ? code.length : end + 2;
        }
        else {
            out += code[i];
            i++;
        }
    }
    return out;
}
function splitStatements(code) {
    return expandStatements(stripComments(code)
        .split(/[:\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0));
}
/**
 * Separa las palabras clave de los IF escritos en una sola sentencia
 * ("IF @x = 0 THEN GOTO salto ENDIF", forma habitual del manual) en
 * sentencias independientes: "IF @x = 0 THEN", "GOTO salto", "ENDIF".
 * Así el intérprete trata igual la forma en línea y la multilínea.
 */
// palabras que empiezan una sentencia (para separar bucles escritos en una línea)
const STMT_KW = new Set(('CLEAR INK PAPER BORDER BRIGHT FLASH MARGINS AT TAB NEWLINE REPCHAR CHAR TYPERATE ' +
    'PAGEPAUSE CENTER BACKSPACE PRINT PICTURE DISPLAY BLIT CHARSET WINDOW FILLATTR PUTATTR FADEOUT SFX TRACK ' +
    'PLAY LOOP LABEL GOTO GOSUB RETURN IF DECLARE CONST SET LET WHILE WEND DO UNTIL FOR NEXT END OPTION CHOOSE ' +
    'CLEAROPTIONS MENUCONFIG MENUKEY MENUJOY WAIT PAUSE WAITKEY RANDOMIZE SWAP READ RESTORE DATA SELECT ENDSELECT').split(' '));
/** Posición (tras los paréntesis equilibrados) de la primera palabra clave de sentencia en s, desde 'from' */
function firstKeywordAt(s, from) {
    let depth = 0;
    for (let i = from; i < s.length; i++) {
        const ch = s[i];
        if (ch === '(' || ch === '[')
            depth++;
        else if (ch === ')' || ch === ']')
            depth--;
        else if (depth === 0 && /\s/.test(s[i - 1] || ' ') && /[A-Za-z#]/.test(ch)) {
            const w = /^[A-Za-z]+/.exec(s.slice(i));
            if (w && STMT_KW.has(w[0].toUpperCase()) && !/[A-Za-z0-9_]/.test(s[i + w[0].length] || ''))
                return i;
        }
    }
    return -1;
}
/** Separa cabeceras y cierres de bucles escritos en una sola sentencia */
function splitLoopInline(s) {
    let m = /^DO\s+(\S[\s\S]*)$/i.exec(s);
    if (m)
        return ['DO', m[1]];
    m = /^WHILE\s*\(/i.exec(s);
    if (m) {
        let depth = 0, i = s.indexOf('(');
        for (; i < s.length; i++) {
            if (s[i] === '(')
                depth++;
            else if (s[i] === ')' && --depth === 0)
                break;
        }
        const rest = s.slice(i + 1).trim();
        if (rest)
            return [s.slice(0, i + 1).trim(), rest];
        return null;
    }
    m = /^FOR\s+[A-Za-z0-9_]+\s*=[\s\S]*?\sTO\s/i.exec(s);
    if (m) {
        const k = firstKeywordAt(s, m[0].length);
        if (k > 0)
            return [s.slice(0, k).trim(), s.slice(k).trim()];
        return null;
    }
    // cierre al final: "... NEXT [v]", "... WEND", "... UNTIL (cond)"
    m = /^([\s\S]*\S)\s+(NEXT(?:\s+[A-Za-z0-9_]+)?|WEND|UNTIL\s*\([\s\S]*\))$/i.exec(s);
    if (m && !/^(NEXT|WEND|UNTIL)\b/i.test(s))
        return [m[1], m[2]];
    return null;
}
function expandStatements(stmts) {
    const out = [];
    for (const st of stmts) {
        let s = st.trim();
        let guard = 0;
        while (s && guard++ < 200) {
            const loop = splitLoopInline(s);
            if (loop) {
                // cabecera/cuerpo: se procesan los dos trozos por separado
                const [a, b] = loop;
                if (/^(DO|WHILE|FOR)\b/i.test(a) && !/\b(NEXT|WEND|UNTIL)\b/i.test(a.slice(0, 5))) {
                    out.push(a);
                    s = b;
                }
                else {
                    out.push(...expandStatements([a]));
                    s = b;
                }
                continue;
            }
            const head = /^(IF|ELSEIF)\s+([\s\S]+?)\s+THEN\b\s*([\s\S]*)$/i.exec(s);
            if (head) {
                out.push(`${head[1].toUpperCase()} ${head[2].trim()} THEN`);
                s = head[3].trim();
                continue;
            }
            const kw = /^(ELSE|ENDIF)\b\s*([\s\S]*)$/i.exec(s);
            if (kw && !/^ELSEIF/i.test(s)) {
                out.push(kw[1].toUpperCase());
                s = kw[2].trim();
                continue;
            }
            // ¿palabra clave de IF más adelante en la sentencia? (solo si hay un IF abierto antes)
            const m = /^CASE\b/i.test(s) ? null : /\s(ELSEIF\s[\s\S]+?\sTHEN\b|ELSE\b|ENDIF\b)/i.exec(s);
            if (m && out.some((x) => /^(IF|ELSEIF)\s.*THEN$/i.test(x))) {
                out.push(s.slice(0, m.index).trim());
                s = s.slice(m.index).trim();
                continue;
            }
            out.push(s);
            break;
        }
    }
    return out.filter((s) => s.length > 0);
}
function parseCyd(src) {
    const tokens = [];
    let text = '';
    let i = 0;
    const flush = () => {
        if (text.length > 0)
            tokens.push({ kind: 'text', text });
        text = '';
    };
    while (i < src.length) {
        const ch = src[i];
        if (ch === '[' && src[i + 1] === '[') {
            const end = src.indexOf(']]', i + 2);
            const raw = end === -1 ? src.slice(i + 2) : src.slice(i + 2, end);
            flush();
            tokens.push({ kind: 'cmd', statements: splitStatements(raw), raw, unclosed: end === -1 });
            i = end === -1 ? src.length : end + 2;
        }
        else {
            text += ch;
            i++;
        }
    }
    flush();
    return tokens;
}
/** Sentencias de un bloque con posiciones absolutas (separadas por ':' o salto de línea) */
function stmtSpans(text, from, to) {
    const out = [];
    const push = (a, b) => {
        const raw = text.slice(a, b);
        const t = raw.trim();
        if (!t)
            return;
        const lead = raw.length - raw.trimStart().length;
        out.push({ start: a + lead, end: a + lead + t.length, text: stripComments(t).trim() });
    };
    let segStart = from;
    let i = from;
    while (i < to) {
        const ch = text[i];
        if (ch === '/' && text[i + 1] === '*') {
            const end = text.indexOf('*/', i + 2);
            i = end === -1 ? to : end + 2; // los comentarios no separan sentencias
            continue;
        }
        if (ch === ':' || ch === '\n') {
            push(segStart, i);
            segStart = i + 1;
        }
        i++;
    }
    push(segStart, to);
    return out.filter((s) => s.text.length > 0);
}
/** Bloques [[ ]] del fuente con sus sentencias posicionadas */
function scanCodeBlocks(text) {
    const blocks = [];
    let i = 0;
    while (i < text.length) {
        if (text[i] === '[' && text[i + 1] === '[') {
            const close = text.indexOf(']]', i + 2);
            const contentEnd = close === -1 ? text.length : close;
            const closeEnd = close === -1 ? text.length : close + 2;
            blocks.push({
                openStart: i,
                contentStart: i + 2,
                contentEnd,
                closeEnd,
                opener: '[[',
                closer: ']]',
                stmts: stmtSpans(text, i + 2, contentEnd),
            });
            i = closeEnd;
        }
        else {
            i++;
        }
    }
    return blocks;
}
/** Convierte comentarios '//' (inexistentes en CYD) en comentarios /* *\/ */
function legacyCommentsToReal(code) {
    let out = '';
    let i = 0;
    while (i < code.length) {
        if (code[i] === '/' && code[i + 1] === '*') {
            const end = code.indexOf('*/', i + 2);
            const stop = end === -1 ? code.length : end + 2;
            out += code.slice(i, stop);
            i = stop;
        }
        else if (code[i] === '/' && code[i + 1] === '/') {
            const end = code.indexOf('\n', i);
            const stop = end === -1 ? code.length : end;
            const txt = code.slice(i + 2, stop).replace(/\*\//g, '* /').trim();
            out += txt ? `/* ${txt} */` : '';
            i = stop;
        }
        else {
            out += code[i];
            i++;
        }
    }
    return out;
}
/**
 * Formato antiguo de CYD Studio → sintaxis real de CYD: los bloques "[ ... ]"
 * de un solo corchete pasan a "[[ ... ]]" y los comentarios '//' a /* *\/.
 * El texto fuera de los bloques no se toca.
 */
function legacyToReal(src) {
    let out = '';
    let i = 0;
    while (i < src.length) {
        if (src[i] === '[' && src[i + 1] === '[') {
            const end = src.indexOf(']]', i + 2);
            const raw = end === -1 ? src.slice(i + 2) : src.slice(i + 2, end);
            out += '[[' + legacyCommentsToReal(raw) + ']]';
            i = end === -1 ? src.length : end + 2;
        }
        else if (src[i] === '[') {
            const end = src.indexOf(']', i + 1);
            const raw = end === -1 ? src.slice(i + 1) : src.slice(i + 1, end);
            out += '[[' + legacyCommentsToReal(raw) + ']]';
            i = end === -1 ? src.length : end + 1;
        }
        else {
            out += src[i];
            i++;
        }
    }
    return out;
}
function parseStatement(stmt) {
    const s = stmt.trim();
    const m = /^([A-Za-z#][A-Za-z0-9_]*)\s*,?\s*([\s\S]*)$/.exec(s);
    if (!m)
        return { cmd: s.toUpperCase(), args: '' };
    return { cmd: m[1].toUpperCase(), args: m[2].trim() };
}
/** Devuelve el nombre si la sentencia define una etiqueta local (LABEL Nombre o #Nombre) */
function stmtLabelName(stmt) {
    const m = /^\s*(?:LABEL,?\s+|#)([A-Za-z][A-Za-z0-9_]*)\s*$/i.exec(stmt);
    return m ? m[1] : null;
}
/** Devuelve el destino de un salto si la sentencia es GOTO / OPTION GOTO / CHOOSE IF WAIT x THEN GOTO */
function stmtGotoTarget(stmt) {
    const m = /^\s*(?:OPTION\s+(?:VALUE\s*\([^)]*\)\s*)?GOTO|GOTO|CHOOSE\s+IF\s+WAIT\s+[\s\S]+?\s+THEN\s+GOTO)\s+([A-Za-z][A-Za-z0-9_]*)/i.exec(stmt);
    return m ? m[1] : null;
}
/** Devuelve el destino si la sentencia es una llamada a rutina (GOSUB, OPTION GOSUB, CHOOSE ... THEN GOSUB) */
function stmtGosubTarget(stmt) {
    const m = /^\s*(?:OPTION\s+(?:VALUE\s*\([^)]*\)\s*)?GOSUB|GOSUB|CHOOSE\s+IF\s+(?:WAIT\s+[\s\S]+?|CHANGED)\s+THEN\s+GOSUB)\s+([A-Za-z][A-Za-z0-9_]*)/i.exec(stmt);
    return m ? m[1] : null;
}
function stmtIsOption(stmt) {
    return /^\s*OPTION\s/i.test(stmt);
}
function blockHasEnd(statements) {
    return statements.some((st) => /^END$/i.test(st.trim()));
}

});

__mod("expr", function(module, exports, require) {
"use strict";
// Variables y expresiones del lenguaje CYD, con la semántica del motor real
// (MANUAL_es.md, "Variables y expresiones numéricas"):
//  - 256 variables de un byte (0..255). Se leen con @n o @Nombre.
//  - DECLARE n AS Nombre da un NOMBRE (alias) a la variable n: no es un valor
//    inicial. Varios nombres pueden apuntar a la misma variable.
//  - CONST Nombre = valor declara una constante (se usa sin @).
//  - Los resultados se SATURAN: una suma que pasa de 255 se queda en 255 y una
//    resta por debajo de 0 se queda en 0.
//  - Operadores numéricos: + - & | ! << >> (y * / % como cortesía del simulador).
//  - Condiciones: = <> < > <= >=, AND, OR, NOT y paréntesis.
//  - Funciones: RANDOM(), RANDOM(n), RANDOM(a,b), MIN, MAX, XPOS/POSX,
//    YPOS/POSY, OPTIONSEL(), NUMOPTIONS(), OPTIONVAL(), KEMPSTON().
Object.defineProperty(exports, "__esModule", { value: true });
exports.CydVars = void 0;
exports.evalExpr = evalExpr;
exports.clampByte = clampByte;
function clampByte(v) {
    if (!Number.isFinite(v))
        return 0;
    v = Math.trunc(v);
    return v < 0 ? 0 : v > 255 ? 255 : v;
}
/** Almacén de variables del juego: 256 bytes + alias (DECLARE) + constantes (CONST). */
class CydVars {
    constructor() {
        this.mem = new Uint8Array(256);
        this.alias = new Map(); // NOMBRE → índice
        this.consts = new Map(); // NOMBRE → valor
    }
    /** DECLARE n AS nombre */
    declare(name, index) {
        const i = Math.trunc(index);
        if (!(i >= 0 && i <= 255))
            throw new Error(`DECLARE: la variable debe ser un número de 0 a 255 (no ${index})`);
        this.alias.set(String(name).toUpperCase(), i);
    }
    /** CONST nombre = valor */
    defineConst(name, value) {
        this.consts.set(String(name).toUpperCase(), Math.trunc(value));
    }
    /** Índice (0..255) de una variable dada por número o por nombre */
    index(name) {
        const n = String(name).trim();
        if (/^[0-9]+$/.test(n)) {
            const i = parseInt(n, 10);
            if (i > 255)
                throw new Error(`La variable @${n} no existe: solo hay 256 (0 a 255)`);
            return i;
        }
        const i = this.alias.get(n.toUpperCase());
        if (i === undefined)
            throw new Error(`Variable "${n}" no declarada: usa "DECLARE número AS ${n}" (p. ej. DECLARE 10 AS ${n})`);
        return i;
    }
    has(name) {
        try {
            this.index(name);
            return true;
        }
        catch {
            return false;
        }
    }
    get(name) {
        return this.mem[this.index(name)];
    }
    getAt(i) {
        return this.mem[clampByte(i)];
    }
    set(name, value) {
        this.mem[this.index(name)] = clampByte(value);
    }
    setAt(i, value) {
        this.mem[clampByte(i)] = clampByte(value);
    }
    constValue(name) {
        return this.consts.get(String(name).toUpperCase());
    }
}
exports.CydVars = CydVars;
class ExprParser {
    constructor(src, vars, ctx) {
        this.src = src;
        this.vars = vars;
        this.ctx = ctx || {};
        this.i = 0;
    }
    parse() {
        const v = this.orExpr();
        this.skipSpaces();
        if (this.i < this.src.length) {
            throw new Error(`Expresión inválida cerca de "${this.src.slice(this.i)}"`);
        }
        return v;
    }
    skipSpaces() {
        while (this.i < this.src.length && /\s/.test(this.src[this.i]))
            this.i++;
    }
    /** ¿viene la palabra clave kw (AND/OR/NOT)? */
    word(kw) {
        this.skipSpaces();
        const re = new RegExp('^' + kw + '(?![A-Za-z0-9_])', 'i');
        if (re.test(this.src.slice(this.i))) {
            this.i += kw.length;
            return true;
        }
        return false;
    }
    eat(op) {
        this.skipSpaces();
        if (!this.src.startsWith(op, this.i))
            return false;
        const next = this.src[this.i + op.length];
        // evita confundir '<=' '<>' '<<' con '<', '>=' '>>' con '>'
        if (op === '<' && (next === '=' || next === '>' || next === '<'))
            return false;
        if (op === '>' && (next === '=' || next === '>'))
            return false;
        this.i += op.length;
        return true;
    }
    // condiciones lógicas (no cortocircuitan, como el motor real)
    orExpr() {
        let v = this.andExpr();
        while (this.word('OR')) {
            const r = this.andExpr();
            v = v || r ? 1 : 0;
        }
        return v;
    }
    andExpr() {
        let v = this.notExpr();
        while (this.word('AND')) {
            const r = this.notExpr();
            v = v && r ? 1 : 0;
        }
        return v;
    }
    notExpr() {
        if (this.word('NOT'))
            return this.notExpr() ? 0 : 1;
        return this.comparison();
    }
    comparison() {
        const left = this.bitOr();
        let oper = null;
        for (const op of ['<=', '>=', '<>', '<', '>', '=']) {
            if (this.eat(op)) {
                oper = op;
                break;
            }
        }
        if (!oper)
            return left;
        const right = this.bitOr();
        switch (oper) {
            case '<': return left < right ? 1 : 0;
            case '>': return left > right ? 1 : 0;
            case '<=': return left <= right ? 1 : 0;
            case '>=': return left >= right ? 1 : 0;
            case '=': return left === right ? 1 : 0;
            default: return left !== right ? 1 : 0;
        }
    }
    bitOr() {
        let v = this.bitAnd();
        while (this.eat('|'))
            v = (v | this.bitAnd()) & 255;
        return v;
    }
    bitAnd() {
        let v = this.shift();
        while (this.eat('&'))
            v = v & this.shift();
        return v;
    }
    shift() {
        let v = this.additive();
        for (;;) {
            if (this.eat('<<'))
                v = (v << this.additive()) & 255;
            else if (this.eat('>>'))
                v = v >> this.additive();
            else
                return v;
        }
    }
    additive() {
        let v = this.multiplicative();
        for (;;) {
            if (this.eat('+'))
                v = clampByte(v + this.multiplicative());
            else if (this.eat('-'))
                v = clampByte(v - this.multiplicative());
            else
                return v;
        }
    }
    multiplicative() {
        let v = this.unary();
        for (;;) {
            if (this.eat('*'))
                v = clampByte(v * this.unary());
            else if (this.eat('/')) {
                const d = this.unary();
                if (d === 0)
                    throw new Error('División por cero en una expresión');
                v = Math.trunc(v / d);
            }
            else if (this.eat('%')) {
                const d = this.unary();
                if (d === 0)
                    throw new Error('Módulo por cero en una expresión');
                v = v % d;
            }
            else
                return v;
        }
    }
    unary() {
        if (this.eat('!'))
            return (~this.unary()) & 255; // complemento de bits
        if (this.eat('-'))
            return clampByte(-this.unary());
        if (this.eat('+'))
            return this.unary();
        return this.primary();
    }
    args() {
        // tras el nombre de la función: ( [expr {, expr}] )
        if (!this.eat('('))
            throw new Error(`Falta "(" en la llamada a función: "${this.src}"`);
        const out = [];
        if (this.eat(')'))
            return out;
        for (;;) {
            out.push(this.orExpr());
            if (this.eat(')'))
                return out;
            if (!this.eat(','))
                throw new Error(`Falta ")" en: "${this.src}"`);
        }
    }
    primary() {
        this.skipSpaces();
        const rest = this.src.slice(this.i);
        const ch = rest[0] ?? '';
        if (ch === '(') {
            this.i++;
            const v = this.orExpr();
            if (!this.eat(')'))
                throw new Error(`Falta el paréntesis de cierre en: "${this.src}"`);
            return v;
        }
        if (ch === '[') {
            // indirección [expr]: el contenido de la variable cuyo número da la expresión
            this.i++;
            const idx = this.orExpr();
            if (!this.eat(']'))
                throw new Error(`Falta "]" en: "${this.src}"`);
            return this.vars.getAt(idx);
        }
        if (ch === '@' && this.src[this.i + 1] === '@') {
            // @@var: el número (índice) de la variable, no su contenido
            this.i += 2;
            const m = /^[A-Za-z0-9_]+/.exec(this.src.slice(this.i));
            if (!m)
                throw new Error(`Nombre de variable inválido en: "${this.src}"`);
            this.i += m[0].length;
            return this.vars.index(m[0]);
        }
        if (ch === '@') {
            this.i++;
            this.skipSpaces();
            const m = /^[A-Za-z0-9_]+/.exec(this.src.slice(this.i));
            if (!m)
                throw new Error(`Nombre de variable inválido en: "${this.src}"`);
            this.i += m[0].length;
            return this.vars.get(m[0]);
        }
        let m = /^0x([0-9A-Fa-f]+)/.exec(rest) || /^\$([0-9A-Fa-f]+)/.exec(rest);
        if (m) {
            this.i += m[0].length;
            return parseInt(m[1], 16);
        }
        m = /^0b([01]+)/.exec(rest);
        if (m) {
            this.i += m[0].length;
            return parseInt(m[1], 2);
        }
        m = /^[0-9]+/.exec(rest);
        if (m) {
            this.i += m[0].length;
            return parseInt(m[0], 10);
        }
        m = /^'(.)'/.exec(rest);
        if (m) {
            this.i += m[0].length;
            return m[1].charCodeAt(0) & 255;
        }
        m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
        if (m) {
            const name = m[0];
            this.i += name.length;
            const up = name.toUpperCase();
            this.skipSpaces();
            if (this.src[this.i] === '(')
                return this.call(up, this.args());
            const c = this.vars.constValue(name);
            if (c !== undefined)
                return c;
            if (this.vars.has(name))
                throw new Error(`"${name}" es una variable: léela con @${name}`);
            throw new Error(`"${name}" no es una constante ni un número (¿falta la @ de la variable?)`);
        }
        throw new Error(`No entiendo "${rest || this.src}" como expresión`);
    }
    call(fn, a) {
        const c = this.ctx;
        switch (fn) {
            case 'RANDOM':
                if (a.length === 0)
                    return Math.floor(Math.random() * 256);
                if (a.length === 1)
                    return Math.floor(Math.random() * (a[0] + 1));
                return a[0] + Math.floor(Math.random() * (Math.max(0, a[1] - a[0]) + 1));
            case 'MIN': return a[0] < a[1] ? a[1] : a[0];
            case 'MAX': return a[0] > a[1] ? a[1] : a[0];
            case 'XPOS':
            case 'POSX': return c.xpos ? c.xpos() : 0;
            case 'YPOS':
            case 'POSY': return c.ypos ? c.ypos() : 0;
            case 'OPTIONSEL': return c.optionSel ? c.optionSel() : 0;
            case 'NUMOPTIONS': return c.numOptions ? c.numOptions() : 0;
            case 'OPTIONVAL': return c.optionVal ? c.optionVal() : 0;
            case 'KEMPSTON': return 0;
            case 'ISDISK': return 0;
            case 'SAVERESULT': return 0;
            default:
                throw new Error(`La vista previa no simula la función ${fn}()`);
        }
    }
}
/** Evalúa una expresión CYD con las variables (y el contexto de funciones) indicados. */
function evalExpr(src, vars, ctx) {
    return new ExprParser(String(src).trim(), vars, ctx).parse();
}

});

__mod("zxfont", function(module, exports, require) {
"use strict";
// Fuente ROM del ZX Spectrum 48K (caracteres 32-127, 8 bytes por glifo)
// Extraída de la ROM original (c) Amstrad, redistribución autorizada por Amstrad para emuladores.
// Generado automáticamente. bit=1 -> píxel INK.
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZX_PALETTE = exports.ZX_FONT_NUM_CHARS = exports.ZX_FONT_FIRST_CHAR = exports.ZX_FONT = void 0;
exports.ZX_FONT = new Uint8Array([
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x10, 0x10, 0x00, 0x10, 0x00,
    0x00, 0x24, 0x24, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x24, 0x7e, 0x24, 0x24, 0x7e, 0x24, 0x00,
    0x00, 0x08, 0x3e, 0x28, 0x3e, 0x0a, 0x3e, 0x08, 0x00, 0x62, 0x64, 0x08, 0x10, 0x26, 0x46, 0x00,
    0x00, 0x10, 0x28, 0x10, 0x2a, 0x44, 0x3a, 0x00, 0x00, 0x08, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x04, 0x08, 0x08, 0x08, 0x08, 0x04, 0x00, 0x00, 0x20, 0x10, 0x10, 0x10, 0x10, 0x20, 0x00,
    0x00, 0x00, 0x14, 0x08, 0x3e, 0x08, 0x14, 0x00, 0x00, 0x00, 0x08, 0x08, 0x3e, 0x08, 0x08, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0x08, 0x10, 0x00, 0x00, 0x00, 0x00, 0x3e, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x18, 0x18, 0x00, 0x00, 0x00, 0x02, 0x04, 0x08, 0x10, 0x20, 0x00,
    0x00, 0x3c, 0x46, 0x4a, 0x52, 0x62, 0x3c, 0x00, 0x00, 0x18, 0x28, 0x08, 0x08, 0x08, 0x3e, 0x00,
    0x00, 0x3c, 0x42, 0x02, 0x3c, 0x40, 0x7e, 0x00, 0x00, 0x3c, 0x42, 0x0c, 0x02, 0x42, 0x3c, 0x00,
    0x00, 0x08, 0x18, 0x28, 0x48, 0x7e, 0x08, 0x00, 0x00, 0x7e, 0x40, 0x7c, 0x02, 0x42, 0x3c, 0x00,
    0x00, 0x3c, 0x40, 0x7c, 0x42, 0x42, 0x3c, 0x00, 0x00, 0x7e, 0x02, 0x04, 0x08, 0x10, 0x10, 0x00,
    0x00, 0x3c, 0x42, 0x3c, 0x42, 0x42, 0x3c, 0x00, 0x00, 0x3c, 0x42, 0x42, 0x3e, 0x02, 0x3c, 0x00,
    0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x10, 0x10, 0x20,
    0x00, 0x00, 0x04, 0x08, 0x10, 0x08, 0x04, 0x00, 0x00, 0x00, 0x00, 0x3e, 0x00, 0x3e, 0x00, 0x00,
    0x00, 0x00, 0x10, 0x08, 0x04, 0x08, 0x10, 0x00, 0x00, 0x3c, 0x42, 0x04, 0x08, 0x00, 0x08, 0x00,
    0x00, 0x3c, 0x4a, 0x56, 0x5e, 0x40, 0x3c, 0x00, 0x00, 0x3c, 0x42, 0x42, 0x7e, 0x42, 0x42, 0x00,
    0x00, 0x7c, 0x42, 0x7c, 0x42, 0x42, 0x7c, 0x00, 0x00, 0x3c, 0x42, 0x40, 0x40, 0x42, 0x3c, 0x00,
    0x00, 0x78, 0x44, 0x42, 0x42, 0x44, 0x78, 0x00, 0x00, 0x7e, 0x40, 0x7c, 0x40, 0x40, 0x7e, 0x00,
    0x00, 0x7e, 0x40, 0x7c, 0x40, 0x40, 0x40, 0x00, 0x00, 0x3c, 0x42, 0x40, 0x4e, 0x42, 0x3c, 0x00,
    0x00, 0x42, 0x42, 0x7e, 0x42, 0x42, 0x42, 0x00, 0x00, 0x3e, 0x08, 0x08, 0x08, 0x08, 0x3e, 0x00,
    0x00, 0x02, 0x02, 0x02, 0x42, 0x42, 0x3c, 0x00, 0x00, 0x44, 0x48, 0x70, 0x48, 0x44, 0x42, 0x00,
    0x00, 0x40, 0x40, 0x40, 0x40, 0x40, 0x7e, 0x00, 0x00, 0x42, 0x66, 0x5a, 0x42, 0x42, 0x42, 0x00,
    0x00, 0x42, 0x62, 0x52, 0x4a, 0x46, 0x42, 0x00, 0x00, 0x3c, 0x42, 0x42, 0x42, 0x42, 0x3c, 0x00,
    0x00, 0x7c, 0x42, 0x42, 0x7c, 0x40, 0x40, 0x00, 0x00, 0x3c, 0x42, 0x42, 0x52, 0x4a, 0x3c, 0x00,
    0x00, 0x7c, 0x42, 0x42, 0x7c, 0x44, 0x42, 0x00, 0x00, 0x3c, 0x40, 0x3c, 0x02, 0x42, 0x3c, 0x00,
    0x00, 0xfe, 0x10, 0x10, 0x10, 0x10, 0x10, 0x00, 0x00, 0x42, 0x42, 0x42, 0x42, 0x42, 0x3c, 0x00,
    0x00, 0x42, 0x42, 0x42, 0x42, 0x24, 0x18, 0x00, 0x00, 0x42, 0x42, 0x42, 0x42, 0x5a, 0x24, 0x00,
    0x00, 0x42, 0x24, 0x18, 0x18, 0x24, 0x42, 0x00, 0x00, 0x82, 0x44, 0x28, 0x10, 0x10, 0x10, 0x00,
    0x00, 0x7e, 0x04, 0x08, 0x10, 0x20, 0x7e, 0x00, 0x00, 0x0e, 0x08, 0x08, 0x08, 0x08, 0x0e, 0x00,
    0x00, 0x00, 0x40, 0x20, 0x10, 0x08, 0x04, 0x00, 0x00, 0x70, 0x10, 0x10, 0x10, 0x10, 0x70, 0x00,
    0x00, 0x10, 0x38, 0x54, 0x10, 0x10, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff,
    0x00, 0x1c, 0x22, 0x78, 0x20, 0x20, 0x7e, 0x00, 0x00, 0x00, 0x38, 0x04, 0x3c, 0x44, 0x3c, 0x00,
    0x00, 0x20, 0x20, 0x3c, 0x22, 0x22, 0x3c, 0x00, 0x00, 0x00, 0x1c, 0x20, 0x20, 0x20, 0x1c, 0x00,
    0x00, 0x04, 0x04, 0x3c, 0x44, 0x44, 0x3c, 0x00, 0x00, 0x00, 0x38, 0x44, 0x78, 0x40, 0x3c, 0x00,
    0x00, 0x0c, 0x10, 0x18, 0x10, 0x10, 0x10, 0x00, 0x00, 0x00, 0x3c, 0x44, 0x44, 0x3c, 0x04, 0x38,
    0x00, 0x40, 0x40, 0x78, 0x44, 0x44, 0x44, 0x00, 0x00, 0x10, 0x00, 0x30, 0x10, 0x10, 0x38, 0x00,
    0x00, 0x04, 0x00, 0x04, 0x04, 0x04, 0x24, 0x18, 0x00, 0x20, 0x28, 0x30, 0x30, 0x28, 0x24, 0x00,
    0x00, 0x10, 0x10, 0x10, 0x10, 0x10, 0x0c, 0x00, 0x00, 0x00, 0x68, 0x54, 0x54, 0x54, 0x54, 0x00,
    0x00, 0x00, 0x78, 0x44, 0x44, 0x44, 0x44, 0x00, 0x00, 0x00, 0x38, 0x44, 0x44, 0x44, 0x38, 0x00,
    0x00, 0x00, 0x78, 0x44, 0x44, 0x78, 0x40, 0x40, 0x00, 0x00, 0x3c, 0x44, 0x44, 0x3c, 0x04, 0x06,
    0x00, 0x00, 0x1c, 0x20, 0x20, 0x20, 0x20, 0x00, 0x00, 0x00, 0x38, 0x40, 0x38, 0x04, 0x78, 0x00,
    0x00, 0x10, 0x38, 0x10, 0x10, 0x10, 0x0c, 0x00, 0x00, 0x00, 0x44, 0x44, 0x44, 0x44, 0x38, 0x00,
    0x00, 0x00, 0x44, 0x44, 0x28, 0x28, 0x10, 0x00, 0x00, 0x00, 0x44, 0x54, 0x54, 0x54, 0x28, 0x00,
    0x00, 0x00, 0x44, 0x28, 0x10, 0x28, 0x44, 0x00, 0x00, 0x00, 0x44, 0x44, 0x44, 0x3c, 0x04, 0x38,
    0x00, 0x00, 0x7c, 0x08, 0x10, 0x20, 0x7c, 0x00, 0x00, 0x0e, 0x08, 0x30, 0x08, 0x08, 0x0e, 0x00,
    0x00, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x00, 0x00, 0x70, 0x10, 0x0c, 0x10, 0x10, 0x70, 0x00,
    0x00, 0x14, 0x28, 0x00, 0x00, 0x00, 0x00, 0x00, 0x3c, 0x42, 0x99, 0xa1, 0xa1, 0x99, 0x42, 0x3c,
]);
// Código base del primer carácter (espacio)
exports.ZX_FONT_FIRST_CHAR = 32;
exports.ZX_FONT_NUM_CHARS = 96; // 32..127 (127 es (c) en el Spectrum, 96 es £)
// Paleta normal y BRIGHT del ZX Spectrum (índices 0-7)
exports.ZX_PALETTE = [
    ['#000000', '#000000'],
    ['#0000D7', '#0000FF'],
    ['#D70000', '#FF0000'],
    ['#D700D7', '#FF00FF'],
    ['#00D700', '#00FF00'],
    ['#00D7D7', '#00FFFF'],
    ['#D7D700', '#FFFF00'],
    ['#D7D7D7', '#FFFFFF'],
];

});

__mod("cydfont", function(module, exports, require) {
"use strict";
// Fuente del MOTOR de ChooseYourDestiny (no la de la ROM del Spectrum): la que
// incrusta cydc en el juego (src/cydc/cydc/cydc_font.py, CydcFont.default_font).
// 256 glifos de 8 bytes alineados a la izquierda + ancho en píxeles de cada uno
// (6 casi todos: ~42 caracteres por línea). Códigos especiales:
//   16..31  ª ¡ ¿ « » á é í ó ú ñ Ñ ç Ç ü Ü   (lexer: special_chars + 16)
//   127     viñeta de opción sin seleccionar
//   128-135 viñeta de opción seleccionada (animación)
//   136-143 cursor de espera de tecla (animación)
Object.defineProperty(exports, "__esModule", { value: true });
function b64(s) {
    if (typeof atob === 'function') {
        const bin = atob(s);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++)
            out[i] = bin.charCodeAt(i);
        return out;
    }
    return new Uint8Array(globalThis.Buffer.from(s, 'base64'));
}
exports.CYD_FONT = b64('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIFAwAHAAACAAICAgICAAIAAgQIiIcAAAAChQoFAoAAAAoFAoUKAAIEAAaJiYaAAQIHCI+IB4ABAgAGAgIHAAECAAcIiIcAAQIACIiIhwAChQALDIiIgAKFCIyKiYiAAAcIiAiHAgQHCIgICIcCBAAFAAiIiIcABQAIiIiIhwAAAAAAAAAAAAICAgICAAIABQUAAAAAAAAFD4UFBQ+FAAIPig+Cj4IADIyBAgQJiYACBQIGCYkGgAIEAAAAAAAAAIEBAQEBAIAEAgICAgIEAAqKhw+HCoqAAAICD4ICAAAAAAAAAAEBAgAAAAeAAAAAAAAAAAADAwAAgIECBAgIAAcJiYqMjIcAAgYCAgICBwAHCICHCAgPgAcIgIMAiIcAAQMFCQ+BAQAPiAgPAIiHAAcIiA8IiIcAD4CAgQECAgAHCIiHCIiHAAcIiIeAiIcAAAACAAACAAAAAAIAAAICBAAAgQICAQCAAAAAB4AHgAAABAIBAQIEAAcIiIECAAIAAAcIiouIBwAHCIiPiIiIgA8IiI8IiI8ABwiICAgIhwAPCIiIiIiPAA+ICA8ICA+AD4gIDwgICAAHCIgICYiHAAiIiI+IiIiABwICAgICBwAAgICAgIiHAAiJCgwKCQiACAgICAgID4AIjYqIiIiIgAiIjIqJiIiABwiIiIiIhwAPCIiPCAgIAAcIiIiKiYeADwiIjwkIiIAHCIgHAIiHAA+CAgICAgIACIiIiIiIhwAIiIiIiIUCAAiIiIiKioUACIiFAgUIiIAIiIUCAgICAA+AgQIECA+AA4ICAgICA4AICAQCAQCAgAcBAQEBAQcAAgcKggICAgAAAAAAAAAPwAMEhA8EBA+AAAAGiYiJhoAICAsMiIyLAAAABwiICIcAAICGiYiJhoAAAAcIjwgHgAMEhAYEBAQAAAAHCIiHgIcICAsMiIiIgAIABgICAgcAAQABAQEJBgAICAgKDAoJAAQEBAQEBAMAAAANCoqKioAAAAsMiIiIgAAABwiIiIcAAAALDIiPCAgAAAaJiIeAgMAACwQEBAQAAAAHCAcAjwAABA4EBAQDAAAACIiIiIcAAAAIiIUFAgAAAAiKioqFAAAACIUCBQiAAAAIiImGgIcAAA+BAgQPgAGCAgQCAgGAAQEBAQEBAQAGAQEAgQEGAAAChQAAAAAAAAAAAAAAAAABAYHP7+HBgQABAY/v4YEAAAEBj+/hgQAAAAAP7+AAAAAAAY/v4YAAAAEBj+/hgQAAAQGP7+GBAAEBgc/v4cGBAYGBgYGH48GAAYGBh+PBgAAAAYGH4YAAAAAAB+AAAAAAAAGBh+PBgAABgYGH48GAAYGBgYGH48GBgYGBgYfjwYAMCg4ADgAAAAIAAgICAgAAAgACBAUCAAAABQoFAAAAAAAKBQoAAAAAAQYBAwUDAAABAgUGBAMAAQIABgICBwAAAQIFBQUCAAECAAUFBQIAAAYABgUFBQAHAAUHBwUFAAAAAgUEBQIEAAIFBAQFAgQABQAFBQUCAAUABQUFBQIAAAAAAAAAAAAAAgICAgACAAAFBQAAAAAAAAACBwIHAgAAAgcEBwEHAgAFAQICBAUAAAIFAgYFBgAAAgQAAAAAAAACBAQEBAIAAAQCAgICBAAAAAUCBwIFAAAAAgIHAgIAAAAAAAACAgQAAAAABwAAAAAAAAAABgYAAAEBAgIEBAAAAgUFBQUCAAACBgICAgcAAAIFAQIEBwAAAgUCAQUCAAAFBQcBAQEAAAcEBgEFAgAAAwQGBQUCAAAHAQECBAQAAAIFAgUFAgAAAgUFAwUCAAAAAAIAAgAAAAACAAACAgQAAAECBAIBAAAAAAcABwAAAAAEAgECBAAAAgUBAgACAAAGCQsLCAYAAAIFBwUFBQAABgUGBQUGAAACBQQEBQIAAAYFBQUFBgAABwQGBAQHAAAHBAcEBAQAAAIFBAcFAgAABQUHBQUFAAAHAgICAgcAAAMBAQEFAgAABQUGBQUFAAAEBAQEBAcAAAUHBwUFBQAABQUHBwUFAAACBQUFBQIAAAYFBQYEBAAAAgUFBwcDAAAGBQUGBQUAAAIFAgEFAgAABwICAgICAAAFBQUFBQIAAAUFBQUCAgAABQUFBwcFAAAFBQIFBQUAAAUFBQICAgAABwECAgQHAAAHBAQEBAcAAAQEAgIBAQAABwEBAQEHAAACBwICAgIAAAAAAAAADwAAAgUEBgQHAAAABgEDBQMAAAQEBgUFBgAAAAIFBAUCAAABAQMFBQIAAAACBQYEAwAAAgUEBgQEAAAAAgUFAwUCAAQEBgUFBQAAAgAGAgIHAAABAAMBAQUCAAQEBQYFBQAABAQEBAUCAAAABQcHBQUAAAAGBQUFBQAAAAIFBQUCAAAABgUFBgQEAAADBQUDAQEAAAYFBAQEAAAAAwQCAQYAAAQHBAQFAgAAAAUFBQUCAAAABQUFAgIAAAAFBQcHBQAAAAUFAgUFAAAABQUDAQUCAAAHAQIEBwAAAAECBgIBAAACAgICAgIAAAAEAgMCBAAAAAoFAAAAAAAAAAAAAAAAA=');
exports.CYD_FONT_WIDTHS = b64('BgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBggICAgICAgICAgICAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECA==');
exports.NO_SELECTED_BULLET = 127;
exports.SELECTED_BULLET = 128;
exports.WAIT_TO_KEY_BULLET = 136;
// Conversión de caracteres del texto igual que CydcLexer._replace_chars
const SPECIAL = 'ª¡¿«»áéíóúñÑçÇüÜ';
const SUBST = { 'Á': 'A', 'É': 'E', 'Í': 'I', 'Ó': 'O', 'Ú': 'U', '«': '"', '»': '"',
    '—': '-', '‘': "'", '’': "'", '˵': '"', '˶': '"', '̋': '"', '̏': '"',
    'ý': 'y', 'Ý': 'Y' };
/** Código de carácter del motor para un carácter del texto (null si cydc no lo admite) */
function toCydCode(ch) {
    if (ch === '\n' || ch === '\r')
        return 13;
    const c = ch.codePointAt(0);
    if (c <= 127)
        return c;
    const k = SPECIAL.indexOf(ch);
    if (k !== -1)
        return 16 + k;
    if (SUBST[ch] !== undefined)
        return SUBST[ch].charCodeAt(0);
    return null;
}
exports.toCydCode = toCydCode;

});

__mod("zxscreen", function(module, exports, require) {
"use strict";
// Emulación de la pantalla del ZX Spectrum: 256x192 píxeles + borde, 32x24
// celdas de 8x8 con atributos INK/PAPER/BRIGHT/FLASH y desplazamiento (scroll).
// Renderiza a un ImageData de 320x240 (borde de 32 px alrededor del área).
//
// Dos capas, como en la máquina real:
//  · Capa de PÍXELES: bitmap de 6144 bytes con el layout estándar del Spectrum
//    (tercio*2048 + filaDeCaracter*32 + línea*256 + columnaDeByte) más los 768
//    atributos (bit 7 = FLASH, bit 6 = BRIGHT, bits 5-3 = PAPER, bits 2-0 = INK).
//    PICTURE/DISPLAY copian aquí la imagen y BLIT copia rectángulos, igual que
//    hace el motor real con la memoria de pantalla.
//  · Capa de TEXTO: carácter + atributos por celda. CLEAR borra SOLO la ventana
//    de texto definida por MARGINS, de modo que una imagen ya pintada sobrevive
//    fuera de la ventana (patrón del juego real: DISPLAY 1 → MARGINS 11,0,21,24
//    → CLEAR → el texto se imprime al lado de la imagen).
// El render combina ambas capas celda a celda según qué capa ocupó cada celda.
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZxScreen = exports.ZX_BORDER = exports.ZX_ROWS = exports.ZX_COLS = void 0;
exports.scrFromBase64 = scrFromBase64;
const zxfont_1 = require("./zxfont");
const cydfont_1 = require("./cydfont");
exports.ZX_COLS = 32;
exports.ZX_ROWS = 24;
exports.ZX_BORDER = 32; // px de borde en el buffer 320x240
function rgb32(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (255 << 24) | (b << 16) | (g << 8) | r; // little-endian ABGR
}
// paleta preconvertida: [normal, bright]
const PAL32 = zxfont_1.ZX_PALETTE.map(([n, b]) => [rgb32(n), rgb32(b)]);
/** Empaqueta atributos del Spectrum: FLASH|BRIGHT|PAPER|INK */
function attrBits(ink, paper, bright, flash) {
    return ((flash ? 0x80 : 0) | (bright ? 0x40 : 0) | ((paper & 7) << 3) | (ink & 7)) & 0xff;
}
/** Decodifica un .scr en base64 (navegador: atob; Node en tests: Buffer) */
function scrFromBase64(b64) {
    if (typeof atob === 'function') {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++)
            out[i] = bin.charCodeAt(i);
        return out;
    }
    const g = globalThis;
    if (g.Buffer)
        return new Uint8Array(g.Buffer.from(b64, 'base64'));
    return new Uint8Array(0);
}
class ZxScreen {
    /** Registra los datos reales de una imagen (.scr completo) */
    setImage(n, data) {
        if (data.length >= 6912)
            this.images.set(n, data);
    }
    constructor() {
        // memoria de pantalla del Spectrum: el texto se dibuja aquí, como en el motor
        this.bitmap = new Uint8Array(6144);
        this.battr = new Uint8Array(768);
        this.border = 0;
        // atributos permanentes (ATTR_P del motor)
        this.perm = { ink: 7, paper: 0, bright: 0, flash: 0 };
        // ventana de impresión (MIN_X/MAX_X en PÍXELES, MIN_Y/MAX_Y en filas)
        this.minX = 0;
        this.maxX = 255;
        this.minY = 0;
        this.maxY = 23;
        // cursor: X en píxeles, Y en filas de 8
        this.posX = 0;
        this.posY = 0;
        this.printedLines = 0; // líneas desde la última pausa de página (PAGEPAUSE)
        this.skipSpaces = false; // tras un salto de línea automático no se imprimen espacios
        this.typerate = 0;
        this.pagepause = 0;
        // cursor animado (WAITKEY / pausa de página / menú): { x, y, base } o null
        this.cursor = null;
        this.optionBullets = true; // MENUCONFIG 4º parámetro
        this.imageBuffer = null;
        this.images = new Map();
        this.font = cydfont_1.CYD_FONT;
        this.widths = cydfont_1.CYD_FONT_WIDTHS;
        this.battr.fill(attrBits(7, 0, 0, 0));
    }
    // compatibilidad: columna/fila 8x8 del cursor (XPOS()/YPOS())
    get cx() { return this.posX >> 3; }
    get cy() { return this.posY; }
    /** Índice del byte de bitmap que gobierna el píxel (x, y) — layout estándar */
    static byteIndex(x, y) {
        return (y >> 6) * 2048 + ((y >> 3) & 7) * 32 + (y & 7) * 256 + (x >> 3);
    }
    setPx(x, y, on) {
        if (x < 0 || x > 255 || y < 0 || y > 191)
            return;
        const i = ZxScreen.byteIndex(x, y);
        const bit = 0x80 >> (x & 7);
        if (on)
            this.bitmap[i] |= bit;
        else
            this.bitmap[i] &= ~bit;
    }
    attrP() {
        return attrBits(this.perm.ink, this.perm.paper, this.perm.bright, this.perm.flash);
    }
    charWidth(code) {
        return this.widths[code & 0xff];
    }
    /** SET_MARGINS del motor: col, fila, ancho y alto en celdas 8x8 */
    setMargins(col, row, width, height) {
        let c = Math.trunc(col) >= 32 ? 31 : Math.max(0, Math.trunc(col));
        let r = Math.trunc(row) >= 24 ? 23 : Math.max(0, Math.trunc(row));
        let w = Math.trunc(width) > 32 ? 32 : Math.trunc(width) || 1;
        let h = Math.trunc(height) > 24 ? 24 : Math.trunc(height) || 1;
        if (w < 1)
            w = 1;
        if (h < 1)
            h = 1;
        this.minX = c * 8;
        this.minY = r;
        this.maxY = Math.min(24, r + h) - 1;
        const ancho = w * 8;
        this.maxX = ancho >= 256 || this.minX + ancho > 255 ? 255 : this.minX + ancho - 1;
        this.posX = this.minX;
        this.posY = this.minY;
        this.printedLines = 0;
    }
    /** SET_CURSOR (AT col, fila): relativo a la ventana, en celdas */
    at(col, row) {
        const c = Math.min(31, Math.max(0, Math.trunc(col)));
        const r = Math.min(23, Math.max(0, Math.trunc(row)));
        let x = c * 8 + this.minX;
        if (x > this.maxX)
            x = this.minX;
        let y = r + this.minY;
        if (y > this.maxY)
            y = this.minY;
        this.posX = x;
        this.posY = y;
        this.printedLines = 0;
    }
    /** CENTER: el cursor a mitad de la línea de la ventana */
    center() {
        this.posX = this.minX + ((this.maxX - this.minX) >> 1);
    }
    /** Rectángulo de celdas de la ventana */
    winCells() {
        return { c0: this.minX >> 3, c1: this.maxX >> 3, r0: this.minY, r1: this.maxY };
    }
    clearCellRow(row, c0, c1, a) {
        for (let c = c0; c <= c1; c++) {
            this.battr[row * 32 + c] = a;
            for (let gy = 0; gy < 8; gy++)
                this.bitmap[ZxScreen.byteIndex(c * 8, row * 8 + gy)] = 0;
        }
    }
    /** CLEAR: borra la ventana (píxeles a 0 y atributos permanentes) */
    clearScreen() {
        const w = this.winCells(), a = this.attrP();
        for (let r = w.r0; r <= w.r1; r++)
            this.clearCellRow(r, w.c0, w.c1, a);
        this.posX = this.minX;
        this.posY = this.minY;
        this.printedLines = 0;
    }
    /** CLEAR_LINE: borra la línea actual de la ventana */
    clearLine() {
        const w = this.winCells();
        this.clearCellRow(this.posY, w.c0, w.c1, this.attrP());
    }
    /** SCROLL_WIN: sube una fila de caracteres el contenido de la ventana */
    scroll() {
        const w = this.winCells();
        for (let r = w.r0; r < w.r1; r++) {
            for (let c = w.c0; c <= w.c1; c++) {
                this.battr[r * 32 + c] = this.battr[(r + 1) * 32 + c];
                for (let gy = 0; gy < 8; gy++)
                    this.bitmap[ZxScreen.byteIndex(c * 8, r * 8 + gy)] = this.bitmap[ZxScreen.byteIndex(c * 8, (r + 1) * 8 + gy)];
            }
        }
        this.clearCellRow(w.r1, w.c0, w.c1, this.attrP());
    }
    /**
     * PUT_VAR_CHAR (parte gráfica): dibuja el glifo en el píxel x de la fila y.
     * Como el motor: conserva lo que hay a la izquierda de x en su byte, escribe
     * el resto del byte y, si el glifo no empieza alineado, el byte siguiente;
     * pone el atributo permanente en la celda (y en la siguiente si la toca).
     */
    drawGlyph(code, x, y) {
        const d = x & 7, col = x >> 3;
        if (y < 0 || y > 23)
            return;
        const a = this.attrP();
        this.battr[y * 32 + col] = a;
        if (d && col < 31)
            this.battr[y * 32 + col + 1] = a;
        const keep = (0xff << (8 - d)) & 0xff; // píxeles a la izquierda de x
        for (let gy = 0; gy < 8; gy++) {
            const g = this.font[(code & 0xff) * 8 + gy];
            const i = ZxScreen.byteIndex(col * 8, y * 8 + gy);
            this.bitmap[i] = (this.bitmap[i] & keep) | (g >> d);
            if (d && col < 31)
                this.bitmap[i + 1] = (g << (8 - d)) & 0xff;
        }
    }
    /** PUT_8X8_CHAR: glifo de 8x8 en la celda de x (viñetas, cursor) */
    put8x8(code, x, y) {
        const col = x >> 3;
        if (y < 0 || y > 23)
            return;
        this.battr[y * 32 + col] = this.attrP();
        for (let gy = 0; gy < 8; gy++)
            this.bitmap[ZxScreen.byteIndex(col * 8, y * 8 + gy)] = this.font[(code & 0xff) * 8 + gy];
    }
    /** DISPLAY n≠0: pinta la imagen n en toda la pantalla */
    showImage(n) {
        const data = this.images.get(n);
        if (data) {
            this.bitmap.set(data.subarray(0, 6144));
            this.battr.set(data.subarray(6144, 6912));
        }
        else {
            this.rasterPlaceholderFull(n);
        }
    }
    /** BLIT xo, yo, an, al AT xd, yd: copia un rectángulo de celdas del búfer */
    blitImage(n, xo, yo, w, h, xd, yd) {
        const data = this.images.get(n);
        const cl = (v, max) => Math.max(0, Math.min(max, v));
        const sx0 = cl(Math.trunc(xo), exports.ZX_COLS - 1);
        const sy0 = cl(Math.trunc(yo), exports.ZX_ROWS - 1);
        const dx = cl(Math.trunc(xd), exports.ZX_COLS - 1);
        const dy = cl(Math.trunc(yd), exports.ZX_ROWS - 1);
        const maxW = Math.max(1, Math.min(Math.trunc(w) || 1, exports.ZX_COLS - dx));
        const maxH = Math.max(1, Math.min(Math.trunc(h) || 1, exports.ZX_ROWS - dy));
        if (data) {
            for (let r = 0; r < maxH && sy0 + r < exports.ZX_ROWS; r++) {
                for (let c = 0; c < maxW && sx0 + c < exports.ZX_COLS; c++) {
                    const di = (dy + r) * exports.ZX_COLS + dx + c;
                    this.battr[di] = data[6144 + (sy0 + r) * 32 + sx0 + c];
                    for (let gy = 0; gy < 8; gy++) {
                        this.bitmap[ZxScreen.byteIndex((dx + c) * 8, (dy + r) * 8 + gy)] =
                            data[ZxScreen.byteIndex((sx0 + c) * 8, (sy0 + r) * 8 + gy)];
                    }
                }
            }
        }
        else
            this.rasterBlitPlaceholder(n, dx, dy, maxW, maxH);
    }
    /** Renderiza al ImageData (320x240 RGBA): memoria de pantalla + borde + cursor animado */
    render(imageData, flashOn, frame) {
        const buf = new Uint32Array(imageData.data.buffer);
        buf.fill(PAL32[this.border][0]);
        const cur = this.cursor;
        const curCell = cur ? cur.y * 32 + (cur.x >> 3) : -1;
        for (let row = 0; row < exports.ZX_ROWS; row++) {
            for (let col = 0; col < exports.ZX_COLS; col++) {
                const i = row * exports.ZX_COLS + col;
                const a = this.battr[i];
                let ink = PAL32[a & 7][(a >> 6) & 1];
                let paper = PAL32[(a >> 3) & 7][(a >> 6) & 1];
                if ((a & 0x80) !== 0 && flashOn) {
                    const t = ink;
                    ink = paper;
                    paper = t;
                }
                // cursor animado: un glifo 8x8 de la fuente (8 fotogramas)
                const glyph = i === curCell ? cur.base + ((frame | 0) & 7) : -1;
                const px0 = exports.ZX_BORDER + col * 8;
                const py0 = exports.ZX_BORDER + row * 8;
                for (let gy = 0; gy < 8; gy++) {
                    const bits = glyph >= 0 ? this.font[glyph * 8 + gy] : this.bitmap[ZxScreen.byteIndex(col * 8, row * 8 + gy)];
                    const rowBuf = (py0 + gy) * 320;
                    let b = 128;
                    for (let gx = 0; gx < 8; gx++) {
                        buf[rowBuf + px0 + gx] = b & bits ? ink : paper;
                        b >>= 1;
                    }
                }
            }
        }
    }
    // ---------- marcadores de posición para imágenes sin .scr ----------
    /** Pantalla completa: tramado 2x2 azul/negro + etiqueta central */
    rasterPlaceholderFull(n) {
        this.battr.fill(attrBits(1, 0, 0, 0)); // tinta azul sobre papel negro
        for (let y = 0; y < 192; y++) {
            for (let x = 0; x < 256; x++) {
                this.setPx(x, y, ((x >> 1) + (y >> 1)) % 2 === 0);
            }
        }
        this.rasterChip(`IMAGEN ${String(n).padStart(3, '0')}`, 128, 96);
    }
    /** Rectángulo BLIT sin datos: tramado + marco + número de imagen */
    rasterBlitPlaceholder(n, x, y, w, h) {
        for (let r = y; r < y + h; r++) {
            for (let c = x; c < x + w; c++) {
                this.battr[r * 32 + c] = attrBits(3, 0, 0, 0); // magenta sobre negro
            }
        }
        for (let py = y * 8; py < (y + h) * 8; py++) {
            for (let px = x * 8; px < (x + w) * 8; px++) {
                this.setPx(px, py, (px + py) % 4 < 2);
            }
        }
        for (let px = x * 8; px < (x + w) * 8; px++) {
            this.setPx(px, y * 8, true);
            this.setPx(px, (y + h) * 8 - 1, true);
        }
        for (let py = y * 8; py < (y + h) * 8; py++) {
            this.setPx(x * 8, py, true);
            this.setPx((x + w) * 8 - 1, py, true);
        }
        const tag = String(n).padStart(3, '0');
        if (w >= 2 && h >= 2)
            this.rasterChip(tag, (x + w / 2) * 8, (y + h / 2) * 8);
    }
    /** Rasteriza una etiqueta con marco (fondo negro, texto blanco) en píxeles */
    rasterChip(text, cxPx, cyPx) {
        const w = Math.min(256, text.length * 8 + 8);
        const h = 14;
        const x0 = Math.max(0, Math.min(256 - w, Math.round(cxPx - w / 2)));
        const y0 = Math.max(0, Math.min(192 - h, Math.round(cyPx - h / 2)));
        // atributo de las celdas del chip: tinta blanca sobre papel negro
        for (let row = y0 >> 3; row <= (y0 + h - 1) >> 3; row++) {
            for (let col = x0 >> 3; col <= (x0 + w - 1) >> 3; col++) {
                this.battr[row * 32 + col] = attrBits(7, 0, 0, 0);
            }
        }
        for (let y = y0; y < y0 + h; y++) {
            for (let x = x0; x < x0 + w; x++)
                this.setPx(x, y, false);
        }
        for (let x = x0; x < x0 + w; x++) {
            this.setPx(x, y0, true);
            this.setPx(x, y0 + h - 1, true);
        }
        for (let y = y0; y < y0 + h; y++) {
            this.setPx(x0, y, true);
            this.setPx(x0 + w - 1, y, true);
        }
        let gx = x0 + 4;
        const gy = y0 + 3;
        for (const ch of text) {
            const code = ch.charCodeAt(0);
            const off = (code - 32) * 8;
            for (let r = 0; r < 8; r++) {
                const bits = zxfont_1.ZX_FONT[off + r] ?? 0;
                for (let b = 0; b < 8; b++) {
                    if (bits & (0x80 >> b))
                        this.setPx(gx + b, gy + r, true);
                }
            }
            gx += 8;
        }
    }
}
exports.ZxScreen = ZxScreen;

});

__mod("edgeColors", function(module, exports, require) {
"use strict";
// Colores de las aristas del grafo, inspirados en la paleta ZX Spectrum.
// Cada número de opción tiene su propio color para que, cuando varias
// opciones convergen en la misma escena, se distingan entre sí.
Object.defineProperty(exports, "__esModule", { value: true });
exports.TARGET_HANDLE_COLOR = exports.BODY_OPTION_COLOR = exports.BODY_GOTO_COLOR = exports.OPTION_COLORS = void 0;
exports.optionColor = optionColor;
exports.OPTION_COLORS = [
    '#4dd8ff', // opción 1 · cian
    '#ffd94a', // opción 2 · amarillo
    '#ff6bef', // opción 3 · magenta
    '#4dff88', // opción 4 · verde
    '#ff6b6b', // opción 5 · rojo
    '#ffa94d', // opción 6 · naranja
    '#b08cff', // opción 7 · lila
];
/** Color de la arista de la opción número i (0-based); cicla si hay más de 7. */
function optionColor(i) {
    return exports.OPTION_COLORS[i % exports.OPTION_COLORS.length];
}
/** Salto automático GOTO escrito dentro del cuerpo del texto (gris, punteado). */
exports.BODY_GOTO_COLOR = '#9a917d';
/** Sentencia OPTION escrita a mano dentro del cuerpo (blanca, continua). */
exports.BODY_OPTION_COLOR = '#e8e3d5';
/** Puerto de entrada (parte superior de cada escena). */
exports.TARGET_HANDLE_COLOR = '#b5ac97';

});

__mod("commands", function(module, exports, require) {
"use strict";
// Referencia de comandos CYD (ChooseYourDestiny) usada por la barra de inserción,
// el autocompletado y la chuleta integrada.
// Fuente: wiki oficial del proyecto (TUTORIAL_es).
Object.defineProperty(exports, "__esModule", { value: true });
exports.SCENE_HEADER_SNIPPET = exports.CYD_SNIPPETS = exports.CYD_COMMANDS = void 0;
exports.CYD_COMMANDS = [
    // pantalla
    { name: 'CLEAR', syntax: 'CLEAR', desc: 'Borra el área de impresión (ventana de MARGINS) y las opciones de menú pendientes.', category: 'pantalla' },
    { name: 'INK', syntax: 'INK n', desc: 'Color del texto, de 0 a 7 (0 negro, 7 blanco). Admite expresiones: INK @Color.', category: 'pantalla' },
    { name: 'PAPER', syntax: 'PAPER n', desc: 'Color de fondo del texto, de 0 a 7.', category: 'pantalla' },
    { name: 'BORDER', syntax: 'BORDER n', desc: 'Color del borde de la pantalla, de 0 a 7.', category: 'pantalla' },
    { name: 'BRIGHT', syntax: 'BRIGHT n', desc: 'Activa (1) o desactiva (0) el brillo de los colores.', category: 'pantalla' },
    { name: 'FLASH', syntax: 'FLASH n', desc: 'Activa (1) o desactiva (0) el parpadeo del texto.', category: 'pantalla' },
    { name: 'MARGINS', syntax: 'MARGINS col, fila, ancho, alto', desc: 'Define el área de impresión (en caracteres 8×8).', category: 'pantalla' },
    // texto
    { name: 'AT', syntax: 'AT columna, fila', desc: 'Sitúa el cursor en coordenadas relativas al área de impresión.', category: 'texto' },
    { name: 'TAB', syntax: 'TAB n', desc: 'Imprime n espacios.', category: 'texto' },
    { name: 'NEWLINE', syntax: 'NEWLINE n', desc: 'Salto de línea (n saltos si se indica n).', category: 'texto' },
    { name: 'REPCHAR', syntax: 'REPCHAR n, x', desc: 'Imprime el carácter n repetido x veces.', category: 'texto' },
    { name: 'CHAR', syntax: 'CHAR n', desc: 'Imprime una vez el carácter cuyo código es n.', category: 'texto' },
    { name: 'TYPERATE', syntax: 'TYPERATE n', desc: 'Pausa tras cada carácter (0-65535). Cada unidad son 31 ciclos (~9 µs): se nota a partir de unos miles; TYPERATE 10000 ≈ 11 caracteres por segundo. Antes de CYD 1.7 los valores iban ×256.', category: 'texto' },
    { name: 'PAGEPAUSE', syntax: 'PAGEPAUSE 1', desc: 'Al llenarse la pantalla, espera tecla antes de seguir (en vez de desplazar).', category: 'texto' },
    { name: 'CENTER', syntax: 'CENTER', desc: 'Coloca el cursor de impresión en el centro de la línea.', category: 'texto' },
    { name: 'BACKSPACE', syntax: 'BACKSPACE x', desc: 'Retrocede el cursor x posiciones borrando con un espacio.', category: 'texto' },
    { name: 'PRINT', syntax: 'PRINT expresión', desc: 'Imprime el valor numérico de la expresión. Ej: PRINT @Contador.', category: 'texto' },
    // gráficos (imágenes: archivos NNN.scr comprimidos a NNN.CSC por el compilador)
    { name: 'PICTURE', syntax: 'PICTURE n', desc: 'Carga en el búfer la imagen n (archivo NNN.scr de la carpeta -img). NO la muestra todavía.', category: 'graficos' },
    { name: 'DISPLAY', syntax: 'DISPLAY n', desc: 'Con n≠0 muestra el búfer en pantalla: dibuja la imagen desde la esquina superior izquierda.', category: 'graficos' },
    { name: 'BLIT', syntax: 'BLIT xo, yo, an, al AT xd, yd', desc: 'Copia un rectángulo del búfer a la pantalla. Coordenadas en caracteres 8×8: origen (xo,yo), tamaño (an,al), destino (xd,yd).', category: 'graficos' },
    { name: 'CHARSET', syntax: 'CHARSET n', desc: 'Cambia el juego de caracteres: 0 = bajo (0-127), ≠0 = alto (128-255). No afecta a CHAR/REPCHAR.', category: 'graficos' },
    { name: 'WINDOW', syntax: 'WINDOW n', desc: 'Cambia a la “ventana” n (0-7): áreas de texto independientes con posición y atributos propios.', category: 'graficos' },
    { name: 'FILLATTR', syntax: 'FILLATTR a, col, fila, an, al', desc: 'Rellena un rectángulo de la pantalla con el atributo a (formato FBPPPIII). No altera los píxeles.', category: 'graficos' },
    { name: 'PUTATTR', syntax: 'PUTATTR a, máscara AT col, fila', desc: 'Escribe los atributos de un carácter 8×8 con máscara (bit 1 = nuevo valor, bit 0 = conserva).', category: 'graficos' },
    { name: 'FADEOUT', syntax: 'FADEOUT col, fila, an, al', desc: 'Apagado gradual (fundido) del área de pantalla indicada, en caracteres 8×8.', category: 'graficos' },
    // sonido
    { name: 'SFX', syntax: 'SFX n', desc: 'Reproduce el efecto de sonido n (banco BeepFX). Se ignora si no hay banco cargado.', category: 'sonido' },
    { name: 'TRACK', syntax: 'TRACK n', desc: 'Carga el módulo de música n (archivo NNN.PT3 de Vortex Tracker o NNN.mus de WyzTracker).', category: 'sonido' },
    { name: 'PLAY', syntax: 'PLAY n', desc: 'Con n≠0 reproduce la pista cargada; con 0 la detiene.', category: 'sonido' },
    { name: 'LOOP', syntax: 'LOOP n', desc: 'Con n≠0 la música se repite al llegar al final (en Vortex Tracker).', category: 'sonido' },
    // flujo
    { name: 'LABEL', syntax: 'LABEL nombre  (o  #nombre)', desc: 'Define una etiqueta de salto. Letras, cifras y subrayado; empieza por letra; sin acentos ni ñ; distingue mayúsculas.', category: 'flujo' },
    { name: 'GOTO', syntax: 'GOTO nombre', desc: 'Salta a la etiqueta indicada.', category: 'flujo' },
    { name: 'GOSUB', syntax: 'GOSUB nombre', desc: 'Llama a la rutina de la etiqueta; RETURN vuelve a la sentencia siguiente.', category: 'flujo' },
    { name: 'RETURN', syntax: 'RETURN', desc: 'Vuelve de una rutina llamada con GOSUB.', category: 'flujo' },
    { name: 'IF', syntax: 'IF condición THEN ... ELSE ... ENDIF', desc: 'Ejecuta (e imprime) lo que hay entre THEN y ELSE/ENDIF si la condición es cierta. Admite ELSEIF y AND / OR / NOT. Ej: IF @Llave = 1 THEN GOTO Puerta ENDIF.', category: 'flujo' },
    { name: 'DECLARE', syntax: 'DECLARE n AS nombre', desc: 'Da un nombre a la variable número n (0-255). NO es un valor inicial: DECLARE 7 AS Vidas hace que @Vidas sea la variable 7.', category: 'variables' },
    { name: 'CONST', syntax: 'CONST nombre = valor', desc: 'Declara una constante numérica (se usa sin @).', category: 'variables' },
    { name: 'SET', syntax: 'SET nombre TO expresión', desc: 'Asigna a la variable el resultado de una expresión con @variables, + - & | ! << >> y paréntesis (0-255, satura). Ej: SET Vidas TO @Vidas - 1.', category: 'variables' },
    { name: 'LET', syntax: 'LET nombre = expresión', desc: 'Sinónimo de SET. Admite LET nombre += n y LET nombre -= n.', category: 'variables' },
    { name: 'WHILE', syntax: 'WHILE (condición) ... WEND', desc: 'Repite lo que hay hasta WEND mientras la condición sea cierta.', category: 'flujo' },
    { name: 'WEND', syntax: 'WEND', desc: 'Cierra el bucle WHILE.', category: 'flujo' },
    { name: 'DO', syntax: 'DO ... UNTIL (condición)', desc: 'Repite lo que hay hasta UNTIL hasta que la condición sea cierta (al menos una vez).', category: 'flujo' },
    { name: 'FOR', syntax: 'FOR v = inicio TO fin STEP n ... NEXT', desc: 'Bucle contado sobre la variable v (STEP opcional, por defecto 1).', category: 'flujo' },
    { name: 'END', syntax: 'END', desc: 'Finaliza la ejecución del librojuego.', category: 'flujo' },
    // opciones
    { name: 'OPTION GOTO', syntax: 'OPTION GOTO nombre', desc: 'Define una opción del menú; el texto que sigue al bloque es su rótulo.', category: 'opciones' },
    { name: 'OPTION GOSUB', syntax: 'OPTION GOSUB nombre', desc: 'Opción que llama a una rutina; su RETURN vuelve tras el CHOOSE.', category: 'opciones' },
    { name: 'CHOOSE', syntax: 'CHOOSE', desc: 'Activa el menú con las opciones definidas hasta el momento (CLEAR las borra).', category: 'opciones' },
    { name: 'CHOOSE IF WAIT', syntax: 'CHOOSE IF WAIT x THEN GOTO nombre', desc: 'Menú con temporizador: si no se elige antes de x fotogramas, salta a la etiqueta.', category: 'opciones' },
    { name: 'CLEAROPTIONS', syntax: 'CLEAROPTIONS', desc: 'Elimina las opciones pendientes del menú.', category: 'opciones' },
    { name: 'MENUCONFIG', syntax: 'MENUCONFIG h, v, inicial, icono', desc: 'Configura el movimiento del menú (por defecto MENUCONFIG 0,1,0,1).', category: 'opciones' },
    { name: 'MENUKEY', syntax: 'MENUKEY acción, tecla', desc: 'Cambia la tecla de una acción de los menús (0 arriba, 1 abajo, 2 izquierda, 3 derecha, 4 elegir). CYD 1.7+.', category: 'opciones' },
    { name: 'MENUJOY', syntax: 'MENUJOY tipo', desc: 'Joystick para los menús: 0 ninguno, 1 Sinclair 1, 2 Sinclair 2… (funciona a la vez que las teclas). CYD 1.7+.', category: 'opciones' },
    // esperas
    { name: 'WAIT', syntax: 'WAIT x', desc: 'Espera incondicional de x fotogramas (50 fotogramas = 1 segundo).', category: 'esperas' },
    { name: 'PAUSE', syntax: 'PAUSE x', desc: 'Espera hasta agotar x fotogramas o hasta que se pulse una tecla.', category: 'esperas' },
    { name: 'WAITKEY', syntax: 'WAITKEY', desc: 'Muestra el cursor animado y espera una pulsación de tecla.', category: 'esperas' },
];
// fragmentos listos para insertar desde la barra de herramientas del editor
exports.CYD_SNIPPETS = [
    { label: '[[CLEAR]]', insert: '[[CLEAR]]', title: 'Borrar pantalla' },
    { label: 'INK', insert: '[[INK 7]]', title: 'Color de texto' },
    { label: 'PAPER', insert: '[[PAPER 0]]', title: 'Color de fondo' },
    { label: 'BORDER', insert: '[[BORDER 0]]', title: 'Color de borde' },
    { label: 'BRIGHT', insert: '[[BRIGHT 1]]', title: 'Brillo' },
    { label: 'AT', insert: '[[AT 0, 0]]', title: 'Posicionar cursor' },
    { label: 'NEWLINE', insert: '[[NEWLINE]]', title: 'Salto de línea' },
    { label: 'WAIT', insert: '[[WAIT 50]]', title: 'Esperar 1 segundo (50 fotogramas)' },
    { label: 'PAUSE', insert: '[[PAUSE 100]]', title: 'Esperar tecla o tiempo' },
    { label: 'WAITKEY', insert: '[[WAITKEY]]', title: 'Esperar pulsación de tecla' },
    { label: 'TYPERATE', insert: '[[TYPERATE 10000]]', title: 'Impresión carácter a carácter (~11 caracteres por segundo)' },
    { label: 'IF', insert: '[[IF @0 = 1 THEN]]Texto si se cumple[[ENDIF]]', title: 'Texto o comandos condicionales' },
    { label: 'END', insert: '[[END]]', title: 'Finalizar el juego' },
    { label: 'IMAGEN', insert: '[[PICTURE 0: DISPLAY 1]]', title: 'Cargar la imagen 000.scr y mostrarla' },
    { label: 'ICONO BLIT', insert: '[[BLIT 0, 0, 2, 2 AT 1, 1]]', title: 'Copiar un bloque 2×2 del búfer (icono) al inicio de la pantalla' },
];
// bloque de código multi-línea con cabecera típica de escena
exports.SCENE_HEADER_SNIPPET = `[[
PAPER 0
INK 7
BORDER 0
BRIGHT 1
CLEAR
]]`;

});

__mod("compile", function(module, exports, require) {
"use strict";
// Compilador: escenas del editor -> código fuente .cyd listo para cydc/make_adv.
// Usa EXACTAMENTE la sintaxis del compilador real: solo bloques [[ ]] y
// comentarios /* */. El simulador ejecuta este mismo texto (sceneCode), así
// que lo que se prueba en el editor es lo que se compila.
Object.defineProperty(exports, "__esModule", { value: true });
exports.sceneContent = sceneContent;
exports.sceneCode = sceneCode;
exports.compileSceneBody = sceneCode;
exports.compileScene = compileScene;
exports.orderScenes = orderScenes;
exports.compileProject = compileProject;
exports.sanitizeFilename = sanitizeFilename;
exports.commentText = commentText;
const types_1 = require("./types");
const parse_1 = require("./parse");
/** Texto seguro dentro de un comentario /* *\/ (sin cierres ni saltos de línea) */
function commentText(s) {
    return String(s ?? '').replace(/\*\//g, '* /').replace(/\/\*/g, '/ *').replace(/[\r\n]+/g, ' ').trim();
}
/** Rótulo de opción en una sola línea y sin delimitadores de bloque */
function cleanCaption(c) {
    // los espacios se conservan: también se imprimen en el juego
    return String(c ?? '').replace(/[\r\n]+/g, ' ').replace(/\[\[|\]\]/g, '');
}
/** Bloques [[OPTION GOTO ...]]Rótulo de las opciones de la UI, una por línea */
function optionsText(scene) {
    return scene.options
        .map((o) => `[[OPTION GOTO ${o.target.trim() || 'ETIQUETA_FALTA'}]]${cleanCaption(o.caption)}${o.noNewline ? '' : '\n'}`)
        .join('');
}
/**
 * Cuerpo de la escena con las opciones de la UI ya colocadas:
 *  - si el cuerpo tiene su propio CHOOSE (p. ej. CHOOSE IF WAIT), las opciones
 *    se insertan justo antes, para que entren en ese menú;
 *  - si no, se añaden al final seguidas de [[CHOOSE]].
 */
function sceneContent(scene) {
    const body = scene.body;
    if (!scene.options.length)
        return body;
    const opts = optionsText(scene);
    for (const b of (0, parse_1.scanCodeBlocks)(body)) {
        for (let k = 0; k < b.stmts.length; k++) {
            const st = b.stmts[k];
            if (!/^CHOOSE\b/i.test(st.text))
                continue;
            if (k === 0) {
                // CHOOSE es la primera sentencia del bloque: opciones antes del bloque
                return body.slice(0, b.openStart) + opts + body.slice(b.openStart);
            }
            // CHOOSE a mitad de bloque: se cierra el bloque, opciones, y se reabre
            // (sin dejar un ':' colgando antes del cierre, que cydc rechaza)
            return body.slice(0, st.start).replace(/[\s:]+$/, '') + ']]' + opts + '[[' + body.slice(st.start);
        }
    }
    const base = body.replace(/\s+$/, '');
    return (base ? base + '\n\n' : '') + opts + '[[CHOOSE]]';
}
/** Código ejecutable de una escena: etiqueta + cuerpo con opciones (lo usa el simulador) */
function sceneCode(scene) {
    const lbl = (0, types_1.labelOf)(scene);
    return (lbl ? `[[#${lbl}]]` : '') + sceneContent(scene);
}
/** Escena para el fichero: bloque de cabecera (comentario + etiqueta) + contenido */
function compileScene(scene, header) {
    const lbl = (0, types_1.labelOf)(scene);
    const sep = '/* ---------------------------------------- */';
    let out = '[[\n' + (header || '');
    out += `${sep}\n/* ${commentText(scene.title || lbl || 'escena sin titulo')} */\n${sep}\n`;
    if (lbl)
        out += `#${lbl}\n`;
    // el cuerpo va tal cual: los espacios/saltos finales también se imprimen si la
    // escena cae a la siguiente, igual que en el simulador
    out += ']]' + sceneContent(scene);
    return out;
}
/** Escenas ordenadas: la inicial primero, luego el resto en su orden */
function orderScenes(scenes) {
    const start = scenes.find((s) => s.isStart);
    const rest = scenes.filter((s) => s !== start);
    return start ? [start, ...rest] : [...scenes];
}
function compileProject(project) {
    const header = `/* Juego: ${commentText(project.title)} */\n` +
        '/* Librojuego CYD generado con CYD Studio (sintaxis CYD 2) */\n' +
        '/* Compila con make_adv.sh / make_adv.cmd o con cydc_cli.py */\n\n';
    const scenes = orderScenes(project.scenes);
    if (!scenes.length)
        return '[[\n' + header + 'END\n]]\n';
    // cada escena empieza su bloque justo donde acaba la anterior: así no se
    // cuela ningún salto de línea extra como texto imprimible entre escenas
    // (y sin salto de línea final: también sería texto imprimible)
    return scenes.map((s, i) => compileScene(s, i === 0 ? header : '')).join('');
}
function sanitizeFilename(title) {
    const base = String(title || '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '') // quita acentos
        .replace(/[^A-Za-z0-9_\- ]/g, '')
        .trim()
        .replace(/\s+/g, '_');
    return base || 'mi_librojuego';
}

});

__mod("demoImage", function(module, exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEMO_PORTADA_SCR_B64 = void 0;
// Imagen 0 del proyecto de ejemplo: el logo de CYD convertido a una
// pantalla .scr del ZX Spectrum (6912 bytes: 6144 de bitmap + 768 de
// atributos) y embebida en base64 para que el simulador la pinte sin
// necesitar archivos externos. Generado con scripts/jpg2scr.py.
exports.DEMO_PORTADA_SCR_B64 = '////////////////////////////////////////////////////////////////////////////////////////////////AP///wD///8A/wAA/////wD//////////////////wH/////gP8B/wH/Awf//////4D/////////////////B/8A//+A/wH/Af8DB/8A/wD/4P//////////////AAAH/w//////Af/+/wMH/w//B//g//////////////8B/gf/D////wD//////Af/D/8H/+CA/////////////wHgB/8P////Af//AP7/B/8P/wf/4A///////////////////////////////////////////////////////////////////////////////////////////////////////wD///8A////AP8AAP////8A//////////////////8D/////4D/Af8B/wMH///////A/////////////////wf/AP//gP8B/wH/Awf/AP8A/+D//////////////wAAB/8P/////wD//P8DB/8P/wf/4P//////////////Af4H/w////8A//////wH/w//B//ggP////////////8B4Af/D////wD//wD8/wf/D/8H/+AP//////////////////////////////////////////////////////////////////////////////////////////////////////8A////AP///wD/AAD/////AP//////////////////B/////+A/wH/Af8DB///////4P////////////////8H/wcAAAD/Af8B/wMH/wcA+P/g//////////////8AAAf/D/////8AAAD/Awf/D/8H/+D//////////////wHgB/8P////gP/////4B/8P/wf/4ID/////////////AeAH/w////8AA/8AAP8H/w//B//gD///////////////////////////////////////////////////////////////////////////////////////////////////////DwAAAIAAAf8BAPwHAAAAAPD//////////////////wf/////gP8B/wH/Awf//////+D/////////////////B/8PAAAA/wH/Af8DB/8PAPj/4P//////////////AAAH/w//////AAAA/wMH/w//B//g//////////////8B4Af/D////8D/////8Af/D/8H/+CA/////////////wHgB/8P////AAP/AQD/B/8P/wf/4A///////////////////////////////////////////////////////////////////////////////////////////////////////x8AAACAAAH/AQD8BwAAAAD4//////////////////8H/////4D/Af8B/wMH///////g/////////////////wf/DwAAAP8B/wH/Awf/DwD4/+D//////////////wAAB/8P/////wAAAP8DB/8P/wf/4P//////////////AeAH/w/////g/////+AH/w//B//ggP////////////8B4Af/D////wAD/wAA/wf/D/8H/+AP//////////////////////////////////////////////////////////////////////////////////////////////////////8/AAAAgAAB/wEA/AcAAAAA/P//////////////////B/////+A/wH/Af8DB///////4P////////////////8H/w8AAAD/Af8B/wMH/w8A+P/g//////////////8B/gf/D/////8AAAD/Awf/D/8H/+D//////////////wHgB/8P////8P/////AB/8P/wf/4PD/////////////AeAH/w////8AA/8BAP8H/w//B//gD///////////////////////////////////////////////////////////////////////////////////////////////////////fwAAAIAAAf8BAPwHAAAAAP7//////////////////wf/////gP8B/wH/Awf//////+D/////////////////B/8PAAAA/wH/Af8DB/8PAPj/4P//////////////Af4H/w//////AAAA/wMH/w//B//g//////////////8B4Af/D/////j/////gAf/D/8H/+Dw/////////////wHgB/8P////AAP/AQD/B/8P/wf/4A////////////////////////////////////////////////////////////////////////////////////////////////////////8AAACAAAH/AQD8BwAAAAD///////////////////8H/////4D/Af8B/wMH///////g/////////////////wf/DwAAAP8B/wH/Awf/DwD4/+D//////////////wH+B/8P/////wAAAP8DB/8P/wf/4P//////////////AeAH/w/////8/////wAH/w//B//g8P////////////8B4Af/D////wAD/wEA/wf/D/8H/+AP/////////////wHgB/8P/////wP/Af//B/8P/wf/4A//////////////AeAH/w///wD/A/8B//8H/w//+P/gD/////////////8D4AcA////gP8D/wH//wf/////AOAf/////////////wPg/x////+A/wP//v//B//////4/x//////////////A+AAAAAAAAAAAAAAAAAAAAAAAAAAH/////////////8D4OAAwOCBAwMAAIDAAAcHAPAPAMAf/////////////wPg4ID/4H8DAw/wgMABBwcP/w8fwB//////////////A8DggADggQMDD/CAwAEHAAMPDz8AH/////////////8B4Af/D/////8D/wH//wf/D/8H/+AP/////////////wHgB/8P//8A/wP/Af//B/8P//j/4A//////////////A+AHAP///4D/A/8B//8H/////wDgH/////////////8D4P8P////gP8D/////wf/////8P8f/////////////wPgAAAAAAAAAAAAAAAAAAAAAAAAAB//////////////A+DgAMDggQMDAACAwAAHBwDwDwDAH/////////////8D4OCA/+AAAwMP8IDAAQcHAA8PAMAf/////////////wPA4IAA4IEDAw/wgMABBwADDw8/AB7/////////////AeAH/w//////A/8B//8H/w//B//gD/////////////8B4Af/B///AP8D/wH//wf/B//4/+AP/////////////wPgBwD///+A/wP/Af//B/////8A4B//////////////A+D/AAAAAAD/AAAA//8AAAAAAAD/H/////////////8D4AAAAAAAAAAAAAAAAAAAAAAAAAAf/////////////wPg4ADA4IEDAwAAgMAABwcA8A8AwB//////////////A+DggP/gAAMDD/CAwAEHBwAPDwDAH/////////////8DwOCAAOCBAwMP8IDAAQcAAw8PPwAe/////////////wHgB/8P/////wP/Af//B/8P/wf/4A//////////////AeAH/wAAAID/A/8B//8H/wAAAP/gD/////////////8D4AMA////gP8D/wH//wf/////AMAf/////////////wPg/wAAAAAA/wAAAP//AAAAAAAA/x//////////////A+AAAAAAAAAAAAAAAAAAAAAAAAAAH/////////////8D4OB/AOCBAwMP4IDA/gcHHwAPP4Af/////////////wPg4ID/4AADAw/wgMABBwcADw8AwB//////////////A8DggADggQMDD/CAwAEHAAMPDz8AHv////////////8B4Af/D/////8D/wH//wf/D/8H/+AP/////////////wHgB/8AAACA/wP/Af//B/8AAAD/4A//////////////A+ABAP///4D/A/8B//8H/////wCAH/////////////8D4P8AAAAAAP8AAAD//wAAAAAAAP8f/////////////wPgAf/AH4H8AH/8AAf/wAB/8Af/gB//////////////A+DgfwDggQMDD/CAwP4HBx8ADz8AH/////////////8D4OCA/+AAAwMP8IDAAQcHAA8PAMAf/////////////wPA4IAA4IEDAw/wgMABBwADDw8/AB7/////////////AeAH/w//////A/8B//8H/w//B//gD/////////////8D4Af/AAAAgP8D/wH//wf/AAAA/+AP/////////////wPgAAD///+A/wP/Af//B/////8AAB//////////////A+D/AAAAAAD/AAAA//8AAAAAAAD/H/////////////8D4AP/wD+B/AD//gAP/+AB//AP/4Af/////////////wPg4H8A4IEDAw/wgMD+BwcfAA8/AB//////////////A+DggP/gAAMDD/CAwAEHBwAPDwDAH/////////////8DwODA4OCBAwMP4IDAAQcAAw8PH8Ae/////////////wHgB/8P/////wP/Af//B/8P/wf/4A//////////////A+AH/wAAAID/A/8B//8H/wAAAP/gD/////////////8D4ACA////gP8D/wH//wf/////AQAf/////////////wPg/wAAAAAA/wAAAP//AAAAAAAA/x//////////////A+AH/8AfgfwB//+AH//wA//wD/+AH/////////////8D4OB/AOCBAwMP8IDA/gcHHwAPPwAf/////////////wPA4ID/4AADAw/wgMABBwMIDw8AwB//////////////A8Dg/+DggQMDAACAwP8HB/8PDwDAHv////////////8B4Af/D/////8D/wH//wf/D/8H/+AP/////////////wPgB/8AAACA/wP/Af//B/8AAAD/4A//////////////A+AAwP///4D/A/8B//8H/////wMAH/////////////8D4P8AAAAAAP8AAAD//wAAAAAAAP8f/////////////wPgD//AH4H8A///wD//+Af/8A//gB//////////////A+DgfwDggQMDD/CAwP4HBx8ADz8AH/////////////8DwOCA/+D/AwMP8IDAAQcA/A8PPwAf/////////////wPA4P/g4IEDAwAAgMD/Bwf/Dw8AwB7/////////////A8AfAMAfgfwHAADAPwD4BwDwDwDAHv////////////8DwAAA/wAAAP//AAD/AAD/AAAAAAAe/////////////wPAH/iPHjx4A/8YMAEfwHAcwOEAwB7/////////////B8ADwH/h/4Ye/x/w/h/AcBw4MBj/Hv////////////8HPwAAAAAAAAAAAAA+D8D8AAfgfADB/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////wPADwDAH4H8AwAAwD8A+AcA8A8AwB7/////////////A8AAAP8AAAD//wAA/wAA/wAAAACAHv////////////8DwA/wjx48eAf/GDABH8BwHMDgAIAe/////////////wfAA8A/wP+GHv8f4P4fgHAcOBA4/x7/////////////Bz8AAAAAAAAAAAAAQwxhjBwGMMYAwf////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8DwAcAwB+B/AEAAIAfAPAHAOAPAMAe/////////////wPAHDjAwcOHB/8f4AEPwwAcQeHDwB7/////////////A8ADwI8ePHgD/xgwAR/AcBzA4MMAHv////////////8HwAAAAAAAAAD/AAAAAAAAAAAAAP8+/////////////wcA////////////8H4IYQwMBDD8HwH/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////A8ADAMA/gfwAgAEADwDgBwDADwDAHv////////////8DwBwYgOGDhwP/H/ABH8MAHGDhw8Ae/////////////wPAAcCPHjx54/8YMB8BwHAcxODHAB7/////////////B8AAAAAAAAAA/wAAAAAAAAAAAAD/Pv////////////8HAP////////////B8CGGMBAQw+B8B/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////wPAAP8AAIEAAP//AAD/AAD/AAD/wB7/////////////A8AcGIDhw4cD/x/wAR/DABxw4cPAHv////////////8DwAHAjx48efP/GDAfAMBwHMbgxwAe/////////////wfAAAAAAAAAAP8AAAAAAAAAAAAA/z7/////////////BwD////////////wQAhg/AQEMMAfAf////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8DwAD/AAAAAAD//wAA/wAA/wAA/wAe/////////////wPAHBiP4cOG8/8YOB8cAI8ceOHDwB7/////////////A8ABwI8ePHnz/xgwHwDAcBzH4McAHv////////////8HwAAAAAAAAAD/AAAAAAAAAAAAAP8+/////////////wcA////////////8D8IYAweBDB+HwH/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////A8AA/wAAAAAA//8AAP8AAP8AAP8AHv////////////8DwBw4j+HDhvP/GDgfGACPHHzhw8Ae/////////////wPAAcCPHjx58/8YMB8BwHAcx2DHAB7/////////////B8AAAAAAAAAA/wAAAAAAAAQAAAD/Pv////////////8DAP////////////A/CGBMHgQQfh8B/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////wPAAP8AAAAAAP//AAD/AAD/AAD/AB7/////////////A8Af+I/hw4bj/xg4HxwAjxx/4f/AHv////////////8HwAHAgB4AefP/H/ABH8BwHMcgxwAe/////////////wfAAAAAAAAAAP8AAAAAAAAEAAAA/z7/////////////AP8AAAAAAAAAAAAAAAAA+AAAAAAA////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAhAQEAIQEAACEAICEBAQEAIAAAAAAAAAAAAAAAAAAAISEhISAhIQAAISEAISEhISEgIAAAAAAAAAAAAAAAAAAhIQAgICEhAAAhIQAhIQAhASAgAAAAAAAAAAAAAAR0cCEhAAAAASEBAQEhACEhAAAhICAAAAAAAAAAAAAABHRwISEAAAABASEhISAgISEAACEgJ4AAAAAAAAAAAAAEdHAhIQAAAAAgISEAIAAhIQAAISAkcAAAAAAAAAAAAAR0cCEhAAAAAAAhIQAAACEhAAAhICRwAAAAAAAAAAAABHRwISEBAQAgACEhAAAAISEBAQEgJHAAAAAAAAAAAAAAdHAhASEhICAAISEAAAAhISEhIQAkcAAAAAAAAAAAAAB0cAAgICAgIAAgICAAACAgICAgIARwAAAAAAAAAAAAAHRwUFBQUBBQUFBQEFBQUBBQUFBQVHAAAAAAAAAAAAAAdHKCgFKAEpBSgoBSgoKAUoBQUoAUcAAAAAAAAAAAAAB0coBQAoKSkFKCgFKAUoBSkoBSkBRwAAAAAAAAAAAAAHRygFASgBKQUoKAUoBSgFBSgFKAFHAAAAAAAAAAAAAAdHBSgFBQEFASgoAQUoBQUoBQUoAUcAAAAAAAAAAAAAR0cFBSgFBQUoAAUFKAUFKAUBBQUBRwAAAAAAAAAAAABHRwUFKCkoKCgABQUpBQUFBSgFKAFHAAAAAAAAAAAAAEdHAQUFBQUFAQAFBQUFBQUFBQEFAEcAAAAAAAAAAAAAR3hHR0dHR0dHR0cHBwcHBwcHBwdHeAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

});

__mod("demo", function(module, exports, require) {
"use strict";
// Proyecto de ejemplo incluido: una micro-aventura que demuestra la sintaxis
// básica de CYD (basada en el ejemplo del tutorial oficial).
Object.defineProperty(exports, "__esModule", { value: true });
exports.demoProject = demoProject;
const demoImage_1 = require("./demoImage");
function demoProject() {
    return {
        title: 'La Cripta del Spectrum',
        syntax: 2,
        // imagen 0: el logo de CYD convertido a pantalla .scr del Spectrum
        images: { '0': demoImage_1.DEMO_PORTADA_SCR_B64 },
        scenes: [
            {
                id: 'demo-portada',
                label: 'Portada',
                title: 'Portada (imagen .scr del logo)',
                isStart: true,
                x: -320,
                y: 20,
                body: `[[
BORDER 0
PICTURE 0
DISPLAY 1
]]`,
                options: [
                    { id: 'demo-o0', caption: 'Entrar...', target: 'Inicio' },
                ],
            },
            {
                id: 'demo-start',
                label: 'Inicio',
                title: 'Puerta de la cripta',
                isStart: false,
                x: 0,
                y: 0,
                body: `[[
PAPER 0
INK 6
BRIGHT 1
BORDER 0
CLEAR
]]
LA CRIPTA DEL SPECTRUM
[[REPCHAR 42, 21]]
Anochece en el cementerio.
Una losa medio abierta deja
ver una escalera helada...

¿Que quieres hacer?

[[BRIGHT 0]]`,
                options: [
                    { id: 'demo-o1', caption: 'Bajar a la cripta', target: 'Cripta' },
                    { id: 'demo-o2', caption: 'Examinar la losa', target: 'Losa' },
                    { id: 'demo-o3', caption: 'Huir a casa', target: 'Final_Cobarde' },
                ],
            },
            {
                id: 'demo-losa',
                label: 'Losa',
                title: 'La inscripción',
                isStart: false,
                x: 260,
                y: 130,
                body: `[[
INK 5
]]
Hay una inscripción grabada:

"AQVI YACE EL ULTIMO 8-BIT"[[WAIT 50]][[INK 7]]
De pronto, la losa se mueve.
Una mano esqueletica te
agarra el tobillo.[[WAITKEY]]
[[FLASH 1]]
¡¡QUIETOOO!!
[[FLASH 0]][[WAIT 50]]
Oyes una voz de ultratumba
que te da una eleccion...`,
                options: [
                    { id: 'demo-o4', caption: 'Luchas por liberarte', target: 'Final_Muerto' },
                    { id: 'demo-o5', caption: 'Le ofreces tu cassette', target: 'Cripta' },
                ],
            },
            {
                id: 'demo-cripta',
                label: 'Cripta',
                title: 'La cripta (eleccion con temporizador)',
                isStart: false,
                x: 520,
                y: 0,
                body: `[[
PAPER 0
INK 4
BRIGHT 1
CLEAR
]]
Estas en la cripta. Huele a
polvo y a cintas magneticas.

Sobre un altar hay DOS llaves:
una de laton y una de hueso.

Tienes 4 segundos para elegir
(si no, el esqueleto decide):
[[BRIGHT 0]]
[[
CHOOSE IF WAIT 200 THEN GOTO Final_Muerto
]]
`,
                options: [
                    { id: 'demo-o7', caption: 'La llave de laton', target: 'Cripta_Llave' },
                    { id: 'demo-o8', caption: 'La llave de hueso', target: 'Final_Tesoro' },
                ],
            },
            {
                id: 'demo-final-cobarde',
                label: 'Final_Cobarde',
                title: 'Final: cobarde',
                isStart: false,
                x: 260,
                y: -120,
                body: `[[
INK 7
BORDER 2
CLEAR
]]
Vuelves a casa con la cola
entre las piernas.[[WAIT 100]]

Quizas fue lo mas sensato...
[[WAITKEY]]
[[INK 6]]
FIN

Juega otra vez para explorar
el resto de la cripta.[[END]]`,
                options: [],
            },
            {
                id: 'demo-final-muerto',
                label: 'Final_Muerto',
                title: 'Final: te has muerto',
                isStart: false,
                x: 780,
                y: 130,
                body: `[[
INK 2
BRIGHT 1
BORDER 0
CLEAR
]]
La cripta reclama otro
cuerpo para su coleccion.[[WAIT 100]][[WAITKEY]]

[[FLASH 1]]H A S   M U E R T O[[FLASH 0]]
[[INK 7]]
Los esqueletos guardan tu
esqueleto junto al resto
de la coleccion 8-BIT.[[END]]`,
                options: [],
            },
            {
                id: 'demo-final-tesoro',
                label: 'Final_Tesoro',
                title: 'Final: el tesoro',
                isStart: false,
                x: 1040,
                y: 0,
                body: `[[
INK 6
BRIGHT 1
BORDER 6
CLEAR
]]
¡¡LA LLAVE DE HUESO GIRA!!

El altar se parte en dos y
aparece un tesoro legendario:
un ZX Spectrum 48K con sus
teclas de goma intactas.[[WAITKEY]]
[[INK 7]]
ERES TODO UN HEROE 8-BIT.[[END]]`,
                options: [],
            },
            {
                id: 'demo-llave',
                label: 'Cripta_Llave',
                title: 'La llave elegida',
                isStart: false,
                x: 780,
                y: -120,
                body: `[[
INK 7
BORDER 4
CLEAR
]]
Giras la llave elegida en el
cerrojo del sarcofago central...[[WAIT 150]]
[[INK 6]]
¡El mecanismo despierta!`,
                options: [
                    { id: 'demo-o6', caption: 'Continuar...', target: 'Final_Tesoro' },
                ],
            },
        ],
    };
}

});

__mod("validate", function(module, exports, require) {
"use strict";
// Validador del librojuego: enlaces rotos, etiquetas inválidas, escenas
// huérfanas / inalcanzables / atascadas, etc.
Object.defineProperty(exports, "__esModule", { value: true });
exports.graphEdges = graphEdges;
exports.validateProject = validateProject;
const types_1 = require("./types");
const parse_1 = require("./parse");
/** Nombres de etiquetas definidas dentro del propio cuerpo de una escena (LABEL / #) */
function bodyLocalLabels(s) {
    const out = [];
    for (const tk of (0, parse_1.parseCyd)(s.body)) {
        if (tk.kind !== 'cmd')
            continue;
        for (const st of tk.statements) {
            const name = (0, parse_1.stmtLabelName)(st);
            if (name)
                out.push(name);
        }
    }
    return out;
}
/** Extrae las aristas del grafo (opciones de la UI + saltos dentro del cuerpo) */
function graphEdges(project) {
    const byLabel = new Map();
    for (const s of project.scenes) {
        const l = (0, types_1.labelOf)(s);
        if (l)
            byLabel.set(l, s);
    }
    const edges = [];
    for (const s of project.scenes) {
        let oi = 0;
        for (const opt of s.options) {
            const t = opt.target.trim();
            const dest = byLabel.get(t);
            edges.push({
                id: `${s.id}-opt-${opt.id}`,
                source: s.id,
                target: dest ? dest.id : '',
                label: opt.caption || `opcion ${oi + 1}`,
                kind: 'option',
                broken: !dest || !t,
                brokenLabel: t,
                optionCaption: opt.caption,
            });
            oi++;
        }
        const localLabels = new Set(bodyLocalLabels(s));
        for (const tk of (0, parse_1.parseCyd)(s.body)) {
            if (tk.kind !== 'cmd')
                continue;
            for (const st of tk.statements) {
                const target = (0, parse_1.stmtGotoTarget)(st) ?? (0, parse_1.stmtGosubTarget)(st);
                if (!target)
                    continue;
                const isGosub = !(0, parse_1.stmtGotoTarget)(st);
                // salto a una etiqueta definida en el propio cuerpo → bucle sobre esta escena
                if (localLabels.has(target)) {
                    edges.push({
                        id: `${s.id}-body-${edges.length}`,
                        source: s.id,
                        target: s.id,
                        label: (0, parse_1.stmtIsOption)(st) ? 'OPTION' : isGosub ? `GOSUB ${target}` : `GOTO ${target}`,
                        kind: 'goto',
                        broken: false,
                    });
                    continue;
                }
                const dest = byLabel.get(target);
                edges.push({
                    id: `${s.id}-body-${edges.length}`,
                    source: s.id,
                    target: dest ? dest.id : '',
                    label: (0, parse_1.stmtIsOption)(st) ? 'OPTION' : isGosub ? `GOSUB ${target}` : 'GOTO',
                    kind: (0, parse_1.stmtIsOption)(st) ? 'option' : 'goto',
                    broken: !dest,
                    brokenLabel: target,
                });
            }
        }
    }
    return edges;
}
function validateProject(project) {
    const issues = [];
    const scenes = project.scenes;
    const labels = new Map();
    // --- etiquetas ---
    for (const s of scenes) {
        const l = (0, types_1.labelOf)(s);
        if (!l && !s.isStart) {
            // solo es un problema real si algo enlaza a esta escena por nombre; como
            // sin etiqueta nada puede enlazarla, queda como aviso informativo. A la
            // escena inicial no se le exige etiqueta (ningún enlace puede apuntarla
            // por nombre y en los juegos make_adv la portada no suele llevarla).
            issues.push({ sceneId: s.id, type: 'warning', message: 'La escena no tiene etiqueta CYD (#Nombre). Solo es necesaria si otras escenas u opciones van a enlazarla.' });
        }
        else if (l && !types_1.LABEL_RE.test(l)) {
            issues.push({
                sceneId: s.id,
                type: 'error',
                message: `La etiqueta "#${l}" no es válida: solo letras, cifras y subrayado, empezando por letra, sin acentos ni ñ.`,
            });
        }
        else if (l && labels.has(l)) {
            issues.push({
                sceneId: s.id,
                type: 'error',
                message: `Etiqueta duplicada "#${l}": también la usa la escena "${labels.get(l).title || l}".`,
            });
        }
        else {
            labels.set(l, s);
        }
    }
    // --- escena inicial ---
    const starts = scenes.filter((s) => s.isStart);
    if (scenes.length > 0 && starts.length === 0) {
        issues.push({ sceneId: null, type: 'error', message: 'No hay ninguna escena inicial marcada. Marca una con la opción "Inicio".' });
    }
    else if (starts.length > 1) {
        issues.push({ sceneId: null, type: 'error', message: `Hay ${starts.length} escenas marcadas como inicio; solo puede haber una.` });
    }
    // --- saltos y salidas ---
    const edges = graphEdges(project);
    // con INCLUDE, la etiqueta puede estar definida en otro fichero (librerías)
    const hasInclude = scenes.some((s) => /\bINCLUDE\s+"/i.test(s.body));
    for (const e of edges) {
        if (e.broken) {
            issues.push({
                sceneId: e.source,
                type: hasInclude && e.brokenLabel ? 'warning' : 'error',
                message: hasInclude && e.brokenLabel
                    ? `Se salta a "#${e.brokenLabel}", que no está en ninguna escena (quizá esté en un fichero de INCLUDE).`
                    : `Enlace roto: se salta a "#${e.brokenLabel}" pero esa etiqueta no existe en ninguna escena.`,
                missingLabel: e.brokenLabel,
            });
        }
    }
    // --- escenas atascadas (sin opciones y sin END) ---
    for (const s of scenes) {
        if (!s.body.trim()) {
            issues.push({ sceneId: s.id, type: 'warning', message: 'La escena está vacía: no tiene texto.' });
            continue;
        }
        const tokens = (0, parse_1.parseCyd)(s.body);
        let hasEnd = false;
        let hasGoto = false;
        let hasOption = false;
        let hasReturn = false;
        for (const tk of tokens) {
            if (tk.kind !== 'cmd')
                continue;
            for (const st of tk.statements) {
                if (/^END$/i.test(st.trim()))
                    hasEnd = true;
                if (/^RETURN$/i.test(st.trim()))
                    hasReturn = true;
                if ((0, parse_1.stmtGotoTarget)(st))
                    hasGoto = true;
                if ((0, parse_1.stmtIsOption)(st))
                    hasOption = true;
            }
        }
        const typerateViejo = tokens.some((tk) => tk.kind === 'cmd' && tk.statements.some((st) => {
            const m = /^TYPERATE\s+(\d+)\s*$/i.exec(st.trim());
            return m && +m[1] > 0 && +m[1] < 256;
        }));
        if (typerateViejo) {
            issues.push({
                sceneId: s.id,
                type: 'warning',
                message: 'TYPERATE con un valor menor de 256: desde CYD 1.7 es casi instantáneo (la unidad son ~9 µs). Si venía de una versión anterior, multiplícalo por 256 (p. ej. TYPERATE 3 → 768; TYPERATE 10000 ≈ 11 caracteres/s).',
            });
        }
        const hasChoose = tokens.some((tk) => tk.kind === 'cmd' && tk.statements.some((st) => /^CHOOSE\b/i.test(st)));
        if (hasOption && !hasChoose && s.options.length === 0) {
            issues.push({
                sceneId: s.id,
                type: 'warning',
                message: 'Hay OPTION en el texto pero ningún CHOOSE: el menú no llegará a mostrarse.',
            });
        }
        if (s.options.length === 0 && !hasOption && !hasEnd && !hasGoto && !hasReturn) {
            issues.push({
                sceneId: s.id,
                type: 'warning',
                message: 'La escena no tiene opciones ni termina en END o GOTO: el jugador se quedará atascado aquí.',
            });
        }
    }
    // --- caracteres que el compilador real no sabe imprimir ---
    for (const s of scenes) {
        const malos = new Set();
        const revisar = (t) => {
            for (const ch of t) {
                if (ch.charCodeAt(0) > 127 && !CYD_TEXT_CHARS.has(ch))
                    malos.add(ch);
            }
        };
        for (const tk of (0, parse_1.parseCyd)(s.body)) {
            if (tk.kind === 'text')
                revisar(tk.text);
        }
        for (const o of s.options)
            revisar(o.caption || '');
        if (malos.size) {
            issues.push({
                sceneId: s.id,
                type: 'error',
                message: `El compilador CYD no puede imprimir estos caracteres: ${[...malos].map((c) => `"${c}"`).join(' ')}. Sustitúyelos (p. ej. … → ..., “ ” → ").`,
            });
        }
    }
    // --- ':' donde cydc no los admite (THEN :, : ENDIF, FOR ... :, : NEXT ...) ---
    const COLON_RES = [
        /\bTHEN\s*:/i,
        /:\s*(ENDIF|ELSEIF|ELSE|NEXT|WEND|UNTIL)\b/i,
        /\b(ELSE|DO)\s*:/i,
        /(^|[:\n])\s*FOR\b[^:\n]*\bTO\b[^:\n]*:/i,
        /(^|[:\n])\s*WHILE\b[^:\n]*\)\s*:/i,
    ];
    for (const s of scenes) {
        const malo = (0, parse_1.parseCyd)(s.body).find((tk) => tk.kind === 'cmd' &&
            !/^\s*CASE\b/im.test(tk.raw) && COLON_RES.some((re) => re.test((0, parse_1.stripComments)(tk.raw))));
        if (malo) {
            issues.push({
                sceneId: s.id,
                type: 'error',
                message: `El compilador rechaza ':' justo después de THEN / ELSE / DO / la cabecera de FOR o WHILE, o justo antes de ENDIF / ELSE / NEXT / WEND / UNTIL. Usa un salto de línea o quita esos dos puntos (en "[[${(0, parse_1.stripComments)(malo.raw).trim().slice(0, 50)}…]]").`,
            });
        }
    }
    // --- bloques [[ sin cerrar ---
    for (const s of scenes) {
        if ((0, parse_1.parseCyd)(s.body).some((tk) => tk.kind === 'cmd' && tk.unclosed)) {
            issues.push({ sceneId: s.id, type: 'error', message: 'Hay un bloque "[[" sin su "]]" de cierre.' });
        }
    }
    // --- bucles WHILE/WEND cerrados y etiquetas locales saneadas ---
    const sceneLabelNames = new Set(labels.keys());
    for (const s of scenes) {
        let depth = 0;
        const seen = new Map();
        for (const tk of (0, parse_1.parseCyd)(s.body)) {
            if (tk.kind !== 'cmd')
                continue;
            for (const st of tk.statements) {
                const cmd = (0, parse_1.parseStatement)(st).cmd;
                if (cmd === 'WHILE') {
                    depth++;
                }
                else if (cmd === 'WEND') {
                    depth--;
                    if (depth < 0) {
                        issues.push({ sceneId: s.id, type: 'error', message: 'WEND sin WHILE: revisa el cierre de los bucles de esta escena.' });
                        depth = 0;
                    }
                }
                else {
                    const name = (0, parse_1.stmtLabelName)(st);
                    if (name) {
                        const key = name;
                        if (name === (0, types_1.labelOf)(s)) {
                            // la propia etiqueta de la escena escrita también en su cuerpo
                            issues.push({ sceneId: s.id, type: 'error', message: `La etiqueta "#${name}" ya es la etiqueta de esta escena: quítala del texto (el editor la escribe al exportar).` });
                        }
                        else if (seen.has(key)) {
                            issues.push({ sceneId: s.id, type: 'error', message: `Etiqueta local "${name}" duplicada en esta escena.` });
                        }
                        else {
                            seen.set(key, 1);
                            if (sceneLabelNames.has(key)) {
                                issues.push({
                                    sceneId: s.id,
                                    type: 'warning',
                                    message: `La etiqueta local "${name}" coincide con una etiqueta de escena: dentro de esta escena, los GOTO saltan a la local.`,
                                });
                            }
                        }
                    }
                }
            }
        }
        if (depth > 0) {
            issues.push({ sceneId: s.id, type: 'error', message: 'WHILE sin WEND: falta cerrar un bucle de esta escena.' });
        }
    }
    // --- alcanzabilidad desde el inicio ---
    const start = scenes.find((s) => s.isStart);
    const incoming = new Map();
    if (start) {
        const adj = new Map();
        for (const e of edges) {
            if (e.broken)
                continue;
            adj.set(e.source, [...(adj.get(e.source) ?? []), e.target]);
            incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
        }
        const reach = new Set([start.id]);
        const queue = [start.id];
        while (queue.length) {
            const cur = queue.shift();
            for (const nx of adj.get(cur) ?? []) {
                if (!reach.has(nx)) {
                    reach.add(nx);
                    queue.push(nx);
                }
            }
        }
        for (const s of scenes) {
            if (!reach.has(s.id)) {
                issues.push({
                    sceneId: s.id,
                    type: 'warning',
                    message: 'Escena inalcanzable: no se llega a ella desde la escena inicial siguiendo los enlaces.',
                });
            }
            else if (!s.isStart && (incoming.get(s.id) ?? 0) === 0) {
                issues.push({
                    sceneId: s.id,
                    type: 'warning',
                    message: 'Escena huérfana: alcanza en un bucle pero ninguna escena enlaza directamente con ella.',
                });
            }
        }
    }
    const errors = issues.filter((i) => i.type === 'error').length;
    const warnings = issues.length - errors;
    return {
        issues: issues.sort((a, b) => (a.type === b.type ? 0 : a.type === 'error' ? -1 : 1)),
        edges,
        stats: {
            scenes: scenes.length,
            links: edges.filter((e) => !e.broken).length,
            endings: countEndings(scenes),
            errors,
            warnings,
        },
    };
}
// caracteres no ASCII que acepta el lexer de cydc (special_chars + sustituciones)
const CYD_TEXT_CHARS = new Set('ª¡¿«»áéíóúñÑçÇüÜÁÉÍÓÚ\u2014\u2018\u2019\u02F5\u02F6\u030B\u030F\u00FD\u00DD'.split(''));
exports.CYD_TEXT_CHARS = CYD_TEXT_CHARS;
function countEndings(scenes) {
    let n = 0;
    for (const s of scenes) {
        const tokens = (0, parse_1.parseCyd)(s.body);
        if (tokens.some((tk) => tk.kind === 'cmd' && tk.statements.some((st) => /^END$/i.test(st.trim()))))
            n++;
    }
    return n;
}

});

__mod("importCyd", function(module, exports, require) {
"use strict";
// Importador: código fuente .cyd -> proyecto del editor (inverso de compile).
// Permite "Cargar" un librojuego exportado (o escrito a mano para cydc) y
// continuar editándolo otro día en cualquier navegador.
//
// Reglas de lectura (sintaxis real de CYD: solo bloques [[ ]] y /* */):
//  - Marca de escena: cualquier sentencia "LABEL Nombre" o "#Nombre" dentro de
//    un bloque [[ ]], en CUALQUIER posición del bloque. El fuente se corta en
//    cada etiqueta: lo anterior queda en la escena previa y lo siguiente pasa a
//    la nueva. Al cortar dentro de un bloque se recompone el delimitador que
//    falta para que el cuerpo de cada escena siga siendo CYD válido.
//  - Opción de la UI: bloque con una única sentencia "OPTION GOTO Destino"
//    situado ANTES del primer CHOOSE de la escena; el texto que le sigue hasta
//    el fin de línea (o el siguiente [[) es el rótulo.
//  - Título del juego: comentario "/* Juego: ... */" de la cabecera (exportado
//    por CYD Studio) o el nombre del fichero.
//  - Título de cada escena: el comentario entre los separadores "/* ---- */".
//  - Caída: si una escena termina sin GOTO/END/CHOOSE y detrás hay otra
//    escena, en el fuente la ejecución seguiría hacia delante; se hace
//    explícito con un GOTO para que el grafo muestre el enlace.
//  - Ficheros de versiones antiguas de CYD Studio (bloques "[ ]", comentarios
//    ";" y "//") se convierten primero a la sintaxis real.
Object.defineProperty(exports, "__esModule", { value: true });
exports.importProjectFromCyd = importProjectFromCyd;
exports.isLegacyStudioExport = isLegacyStudioExport;
const types_1 = require("./types");
const parse_1 = require("./parse");
const LABEL_STMT_RE = /^#([A-Za-z][A-Za-z0-9_]*)$|^LABEL,?\s+([A-Za-z][A-Za-z0-9_]*)$/i;
const OPTION_STMT_RE = /^OPTION\s+GOTO\s*([A-Za-z][A-Za-z0-9_]*)?$/i;
// separador de escena del formato nuevo: /* ---- */ /* título */ /* ---- */
const COMMENT_SEP_RE = /\/\*\s*-{3,}\s*\*\/\s*\/\*\s*([\s\S]*?)\s*\*\/\s*\/\*\s*-{3,}\s*\*\//;
// separador del formato antiguo (comentarios ';' como texto)
const SEP_RE = /;\s*-{3,}[ \t]*\n;\s*([^\n]+?)\s*\n;\s*-{3,}[ \t]*\s*$/;
/** ¿Es un .cyd exportado por una versión antigua de CYD Studio (sintaxis propia)? */
function isLegacyStudioExport(text) {
    return /^\s*;[^\n]*\n\s*;\s*Librojuego CYD generado con CYD Studio/m.test(text) ||
        /^;\s*Librojuego CYD generado con CYD Studio/m.test(text);
}
/** Localiza todas las etiquetas de escena (LABEL / #) en cualquier posición de un bloque */
function findMarks(text, blocks) {
    const marks = [];
    for (const b of blocks) {
        b.stmts.forEach((st, idx) => {
            const m = LABEL_STMT_RE.exec(st.text);
            if (!m)
                return;
            // la etiqueta cierra el bloque si no queda ninguna sentencia detrás
            const isLast = idx === b.stmts.length - 1 &&
                (0, parse_1.stripComments)(text.slice(st.end, b.contentEnd)).trim() === '';
            // título del formato nuevo: comentario separador antes de la etiqueta
            const before = text.slice(idx === 0 ? b.contentStart : b.stmts[idx - 1].end, st.start);
            const tm = COMMENT_SEP_RE.exec(before);
            marks.push({
                label: m[1] ?? m[2],
                title: tm ? tm[1] : '',
                cutPrev: idx === 0 ? b.openStart : st.start,
                closerForPrev: idx === 0 ? null : b.closer,
                bodyStart: isLast ? b.closeEnd : st.end,
                openerForBody: isLast ? null : b.opener,
            });
        });
    }
    marks.sort((a, b) => a.cutPrev - b.cutPrev || a.bodyStart - b.bodyStart);
    return marks;
}
/** Recorta espacios y saltos sobrantes en los extremos */
function trimBlank(s) {
    return s.replace(/^[\s\n]+/, '').replace(/[\s\n]+$/, '');
}
/** Quita los bloques [[ ]] iniciales que solo contienen comentarios (cabeceras) */
function stripLeadingCommentBlocks(body, onComment) {
    let b = body;
    for (;;) {
        const m = /^\s*\[\[([\s\S]*?)\]\]/.exec(b);
        if (!m || (0, parse_1.stripComments)(m[1]).trim() !== '')
            return b;
        onComment(m[1]);
        b = b.slice(m[0].length);
    }
}
/**
 * ¿Termina el cuerpo con una sentencia que ya dirige el flujo?
 * Si no (texto, WAIT, WAITKEY...), en el fuente compilado la ejecución cae
 * a la escena siguiente y el importador lo hace explícito con un GOTO.
 */
function bodyHasFlowControl(body) {
    let last = null;
    for (const tk of (0, parse_1.parseCyd)(body)) {
        if (tk.kind === 'cmd' && tk.statements.length > 0)
            last = tk.statements[tk.statements.length - 1];
    }
    if (!last)
        return false;
    const cmd = (0, parse_1.parseStatement)(last).cmd;
    return cmd === 'GOTO' || cmd === 'END' || cmd === 'CHOOSE' || cmd === 'RETURN';
}
/** Coloca las escenas en el grafo por niveles (BFS desde la primera), como el auto-layout */
function layout(scenes) {
    const byLabel = new Map();
    scenes.forEach((s, i) => {
        if (s.label)
            byLabel.set(s.label, i);
    });
    const level = new Map([[0, 0]]);
    const queue = [0];
    while (queue.length) {
        const cur = queue.shift();
        const lvl = level.get(cur) ?? 0;
        const sc = scenes[cur];
        if (!sc)
            continue;
        const targets = sc.options.map((o) => o.target.trim());
        for (const m of sc.body.matchAll(/(?:GOTO|GOSUB)\s+([A-Za-z][A-Za-z0-9_]*)/g))
            targets.push(m[1]);
        for (const t of targets) {
            const j = byLabel.get(t);
            if (j !== undefined && !level.has(j)) {
                level.set(j, lvl + 1);
                queue.push(j);
            }
        }
    }
    // las escenas inalcanzables van a una columna aparte, a la derecha
    const maxLvl = Math.max(0, ...level.values());
    const perLevel = new Map();
    scenes.forEach((s, i) => {
        const lvl = level.has(i) ? level.get(i) : maxLvl + 1;
        const k = perLevel.get(lvl) ?? 0;
        perLevel.set(lvl, k + 1);
        s.x = 60 + lvl * 300;
        s.y = 60 + k * 210;
    });
}
function importProjectFromCyd(src, fallbackTitle = '') {
    const warnings = [];
    if (!src.trim())
        throw new Error('archivo vacío');
    let text = src.replace(/\r\n?/g, '\n');
    const legacy = isLegacyStudioExport(text);
    if (legacy)
        text = (0, parse_1.legacyToReal)(text);
    const blocks = (0, parse_1.scanCodeBlocks)(text);
    const marks = findMarks(text, blocks);
    // título del juego
    const headEnd = marks.length ? marks[0].cutPrev : text.length;
    let title = '';
    const jm = /\/\*\s*Juego:\s*([\s\S]*?)\s*\*\//.exec(text.slice(0, marks.length ? marks[0].bodyStart : text.length));
    if (jm)
        title = jm[1];
    if (!title && legacy) {
        for (const line of text.slice(0, headEnd).split('\n')) {
            const m = /^\s*;\s*(.*?)\s*$/.exec(line);
            if (!m || !m[1] || /^-{3,}$/.test(m[1]))
                continue;
            if (/Librojuego CYD generado|Compila con|SET GAME/i.test(m[1]))
                continue;
            title = m[1];
            break;
        }
    }
    // formato antiguo: el separador "; ---" se escribe ANTES de cada escena
    let pendingTitle = '';
    if (legacy) {
        const headSep = SEP_RE.exec(text.slice(0, headEnd));
        if (headSep)
            pendingTitle = headSep[1];
    }
    const segs = [];
    if (marks.length === 0) {
        segs.push({ from: 0, to: text.length, pre: '', post: '', label: '', title: '' });
    }
    else {
        // escena inicial (sin etiqueta): todo lo anterior a la primera marca
        segs.push({ from: 0, to: marks[0].cutPrev, pre: '', post: marks[0].closerForPrev ?? '', label: '', title: '' });
        marks.forEach((mk, k) => {
            const to = k + 1 < marks.length ? marks[k + 1].cutPrev : text.length;
            const post = k + 1 < marks.length ? marks[k + 1].closerForPrev ?? '' : '';
            segs.push({ from: mk.bodyStart, to, pre: mk.openerForBody ?? '', post, label: mk.label, title: mk.title });
        });
    }
    const scenes = [];
    for (let si = 0; si < segs.length; si++) {
        const seg = segs[si];
        let chunk = text.slice(seg.from, seg.to);
        // al partir un bloque, sin ':' colgando junto al delimitador recompuesto
        if (seg.pre)
            chunk = chunk.replace(/^[ \t]*:[\s:]*/, ' ');
        if (seg.post)
            chunk = chunk.replace(/[\s:]*:[ \t]*$/, ' ');
        let body = seg.pre + chunk + seg.post;
        let sceneTitle = seg.title;
        if (legacy) {
            // el separador al final de este fragmento es el título de la SIGUIENTE escena
            const sep = SEP_RE.exec(body);
            if (!sceneTitle)
                sceneTitle = pendingTitle;
            pendingTitle = sep ? sep[1] : '';
            if (sep)
                body = body.slice(0, sep.index);
        }
        // cabeceras de solo comentarios (formato nuevo): título de la escena sin etiqueta
        body = stripLeadingCommentBlocks(body, (c) => {
            const tm = COMMENT_SEP_RE.exec(c);
            if (tm && !sceneTitle)
                sceneTitle = tm[1];
        });
        // opciones de la UI: SOLO si forman una tira contigua de bloques
        // "[[OPTION GOTO X]]Rótulo" seguida directamente del primer CHOOSE (el
        // formato que exporta el editor). Si hay código intercalado, opciones
        // escritas de otra forma o ningún CHOOSE, se dejan en el cuerpo tal cual
        // para no alterar el orden ni los colores del menú.
        const options = [];
        let cuts = [];
        {
            const blocks = (0, parse_1.scanCodeBlocks)(body);
            const cands = [];
            let chooseAt = -1; // posición del primer CHOOSE en el texto
            let chooseFirst = false; // ¿CHOOSE es lo primero de su bloque?
            let otherOption = false;
            for (const b of blocks) {
                const ci = b.stmts.findIndex((st) => /^CHOOSE\b/i.test(st.text));
                const lim = ci === -1 ? b.stmts.length : ci;
                for (let k = 0; k < lim; k++) {
                    if (!(0, parse_1.stmtIsOption)(b.stmts[k].text))
                        continue;
                    const om = b.stmts.length === 1 ? OPTION_STMT_RE.exec(b.stmts[0].text) : null;
                    if (om)
                        cands.push({ b, target: om[1] ?? '' });
                    else
                        otherOption = true;
                }
                if (ci !== -1) {
                    chooseAt = ci === 0 ? b.openStart : b.stmts[ci].start;
                    chooseFirst = ci === 0;
                    break;
                }
            }
            if (cands.length && chooseAt !== -1 && chooseFirst && !otherOption) {
                const tmp = [];
                let prevEnd = -1;
                let ok = true;
                for (const c of cands) {
                    const b = c.b;
                    if (prevEnd !== -1 && body.slice(prevEnd, b.openStart).trim() !== '')
                        ok = false;
                    const eol = body.indexOf('\n', b.closeEnd);
                    const nextBlk = body.indexOf('[[', b.closeEnd);
                    let capEnd = eol === -1 ? body.length : eol;
                    let cutEnd = eol === -1 ? body.length : eol + 1; // se corta también el salto
                    if (nextBlk !== -1 && nextBlk < capEnd) {
                        capEnd = nextBlk;
                        cutEnd = nextBlk;
                    }
                    // el rótulo tal cual (con sus espacios: también se imprimen)
                    tmp.push({ caption: body.slice(b.closeEnd, capEnd).replace(/\r$/, ''), target: c.target, cut: [b.openStart, cutEnd],
                        noNewline: cutEnd === capEnd });
                    prevEnd = cutEnd;
                }
                if (ok && body.slice(prevEnd, chooseAt).trim() !== '')
                    ok = false;
                if (ok) {
                    for (const t of tmp) {
                        const o = { id: (0, types_1.uid)(), caption: t.caption, target: t.target };
                        if (t.noNewline)
                            o.noNewline = true; // en el original el rótulo no acababa en salto de línea
                        options.push(o);
                        if (!t.target)
                            warnings.push(`Opción sin destino${seg.label ? ` en #${seg.label}` : ''}`);
                        cuts.push(t.cut);
                    }
                }
            }
        }
        let out = '';
        let cur = 0;
        for (const [a, b] of cuts) {
            out += body.slice(cur, a);
            cur = b;
        }
        out += body.slice(cur);
        body = out;
        // si el cuerpo acaba en el [[CHOOSE]] que el propio editor añade, se quita
        // (al exportar se vuelve a poner): así la ida y vuelta es exacta
        // (solo con el formato exacto del editor: línea en blanco + opciones + [[CHOOSE]])
        if (options.length && /\n\n\[\[CHOOSE\]\]\s*$/.test(body))
            body = body.replace(/\[\[CHOOSE\]\]\s*$/, '');
        // fragmentos sin etiqueta vacíos o con solo comentarios: no son escena
        const vacio = legacy ? body.replace(/^[ \t]*;[^\n]*\n?/gm, '').trim() === '' : body.trim() === '';
        if (!seg.label && vacio && options.length === 0)
            continue;
        // el inicio del cuerpo es texto imprimible: solo se recorta en el formato antiguo
        // y el final también, si la escena cae a la siguiente: se conserva tal cual
        if (legacy)
            body = trimBlank(body);
        const nextLabel = si + 1 < segs.length ? segs[si + 1].label : '';
        if (nextLabel && options.length === 0 && !bodyHasFlowControl(body)) {
            // sin salto de línea delante: sería texto imprimible
            body += `[[\n/* caida del fuente original a #${nextLabel} */\nGOTO ${nextLabel}\n]]`;
        }
        if (seg.label && scenes.some((s) => s.label === seg.label)) {
            warnings.push(`Etiqueta duplicada: #${seg.label}`);
        }
        scenes.push((0, types_1.newScene)({
            id: (0, types_1.uid)(),
            label: seg.label,
            title: sceneTitle || seg.label || 'Inicio',
            body,
            options,
            isStart: false,
            x: 0,
            y: 0,
        }));
    }
    if (scenes[0])
        scenes[0].isStart = true;
    if (marks.length > 0)
        layout(scenes);
    const project = {
        title: title || fallbackTitle || 'Juego importado',
        syntax: parse_1.SYNTAX_VERSION,
        scenes,
    };
    return { project, warnings, sceneCount: scenes.length, legacy };
}

});

__mod("interpreter", function(module, exports, require) {
"use strict";
// Intérprete CYD para la vista previa. Ejecuta, sobre una ZxScreen, EXACTAMENTE
// el código que se exporta al .cyd (compile.sceneCode): etiqueta de la escena +
// cuerpo + opciones de la UI + CHOOSE. Esperas reales (WAIT/PAUSE/TYPERATE),
// teclado, menús, variables de un byte con alias (DECLARE), CONST, SET/LET,
// IF/ELSEIF/ELSE/ENDIF, WHILE/WEND, DO/UNTIL, FOR/NEXT, GOSUB/RETURN entre
// escenas y caída del fuente a la escena siguiente (en el orden del .cyd).
Object.defineProperty(exports, "__esModule", { value: true });
exports.CydRunner = exports.FRAMES_MS = void 0;
const compile_1 = require("./compile");
const parse_1 = require("./parse");
const types_1 = require("./types");
const zxscreen_1 = require("./zxscreen");
const cydfont_1 = require("./cydfont");
const expr_1 = require("./expr");
exports.FRAMES_MS = 1000 / 50; // 50 fotogramas por segundo
// Comandos reales que la vista previa conoce pero NO simula: se ignoran sin
// error (el .cyd exportado los conserva intactos).
const NO_SIMULADO = new Set([
    'FILLATTR', 'PUTATTR', 'FADEOUT', 'CHARSET', 'WINDOW', 'SFX', 'TRACK', 'PLAY', 'LOOP',
    'RANDOMIZE', 'INCLUDE', 'MENUKEY', 'MENUJOY', 'RAMSAVE', 'RAMLOAD', 'SAVE', 'LOAD',
    'DATA', 'RESTORE', 'DIM', 'ENUM', 'IMPORT', 'CALL', 'WORD', 'DWORD',
]);
// Comandos reales que cambian el flujo o los datos y que la vista previa aún no
// sabe ejecutar: se avisa en vez de seguir con un resultado engañoso.
const SIN_SOPORTE = new Set(['SELECT', 'CASE', 'ENDSELECT', 'READ', 'SWAP']);
class Cancelled extends Error {
}
/** Divide argumentos por comas respetando paréntesis (RANDOM(1,6), ...) */
function splitArgs(s, extraSep) {
    const out = [];
    let depth = 0, cur = '';
    const src = extraSep ? s.replace(extraSep, ',') : s;
    for (const ch of src) {
        if (ch === '(' || ch === '[')
            depth++;
        else if (ch === ')' || ch === ']')
            depth--;
        if (ch === ',' && depth === 0) {
            out.push(cur);
            cur = '';
        }
        else
            cur += ch;
    }
    if (cur.trim() || out.length)
        out.push(cur);
    return out.map((x) => x.trim());
}
class CydRunner {
    constructor(project, cb) {
        this.project = project;
        this.cb = cb;
        this.screen = new zxscreen_1.ZxScreen();
        this.cancelled = false;
        this.speed = 1; // multiplicador (2 = doble de velocidad)
        this.vars = new expr_1.CydVars();
        this.callStack = [];
        this.pendingOptions = [];
        this.expectCaption = false;
        this.lastOptionVal = 0;
        // vista previa: sin esperas, teclas automáticas y límite de pasos
        this.instant = false;
        this.maxSteps = Infinity;
        this.steps = 0;
        this.order = (0, compile_1.orderScenes)(project.scenes);
        this.cancelPromise = new Promise((r) => { this._cancel = r; });
        for (const [k, v] of Object.entries(project.images ?? {})) {
            const n = Number(k);
            if (Number.isInteger(n) && n >= 0)
                this.screen.setImage(n, (0, zxscreen_1.scrFromBase64)(v));
        }
        this.exprCtx = {
            xpos: () => this.screen.cx,
            ypos: () => this.screen.cy,
            numOptions: () => this.pendingOptions.length,
            optionSel: () => 0,
            optionVal: () => this.lastOptionVal,
        };
    }
    stop() {
        this.cancelled = true;
        if (this._cancel)
            this._cancel();
    }
    checkCancel() {
        if (this.cancelled)
            throw new Cancelled('__cancelled__');
    }
    /** Espera x fotogramas; se interrumpe al instante si se pulsa PARAR */
    sleepFrames(frames) {
        if (this.instant)
            return Promise.resolve();
        return Promise.race([
            new Promise((r) => setTimeout(r, (Math.max(0, frames) * exports.FRAMES_MS) / this.speed)),
            this.cancelPromise,
        ]);
    }
    /** Espera en milisegundos (TYPERATE); se acumula y se duerme por tramos */
    async sleepMs(ms) {
        if (this.instant)
            return;
        this.debtMs = (this.debtMs || 0) + ms / this.speed;
        if (this.debtMs < 12)
            return; // los temporizadores del navegador no bajan de ~4 ms
        const d = this.debtMs;
        this.debtMs = 0;
        await Promise.race([new Promise((r) => setTimeout(r, d)), this.cancelPromise]);
    }
    waitKey() {
        if (this.instant)
            return Promise.resolve();
        return Promise.race([this.cb.keyInput(), this.cancelPromise]);
    }
    ev(src) {
        return (0, expr_1.evalExpr)(src, this.vars, this.exprCtx);
    }
    num(src, def) {
        const t = String(src ?? '').trim();
        return t ? this.ev(t) : def;
    }
    runningStatus(sceneTitle) {
        return { kind: 'running', sceneTitle };
    }
    /**
     * Vista previa: ejecuta antes los DECLARE y CONST de TODO el proyecto (sin
     * importar en qué escena estén), para que una escena suelta no falle por
     * variables o constantes definidas en otra.
     */
    preludeDeclarations() {
        for (const sc of this.project.scenes) {
            for (const tk of (0, parse_1.parseCyd)(sc.body)) {
                if (tk.kind !== 'cmd')
                    continue;
                for (const st of tk.statements) {
                    const { cmd, args } = (0, parse_1.parseStatement)(st);
                    try {
                        if (cmd === 'DECLARE') {
                            const m = /^([\s\S]*?)\s+AS\s+([A-Za-z_][A-Za-z0-9_]*)$/i.exec(args.trim());
                            if (m)
                                this.vars.declare(m[2], this.ev(m[1]));
                        }
                        else if (cmd === 'CONST') {
                            const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]+)$/.exec(args.trim());
                            if (m)
                                this.vars.defineConst(m[1], this.ev(m[2]));
                        }
                    }
                    catch (e) { /* se ignora: la ejecución normal ya avisará */ }
                }
            }
        }
    }
    /** Ejecuta desde la escena indicada hasta END o error */
    async run(startSceneId, opts) {
        this.vars = new expr_1.CydVars();
        if (opts && opts.prelude)
            this.preludeDeclarations();
        this.callStack = [];
        let sceneId = startSceneId;
        let startPc = 0; // posición de reanudación tras un RETURN entre escenas
        try {
            while (sceneId && !this.cancelled) {
                const scene = this.project.scenes.find((s) => s.id === sceneId);
                if (!scene)
                    throw new Error('Escena no encontrada');
                this.cb.onScene(scene.id);
                this.cb.onStatus(this.runningStatus(scene.title));
                const exit = await this.runScene(scene, startPc);
                startPc = 0;
                if (exit.type === 'end')
                    sceneId = null;
                else {
                    sceneId = exit.id;
                    if (exit.type === 'resume')
                        startPc = exit.pc;
                }
            }
            if (!this.cancelled) {
                this.cb.onScene(null);
                this.cb.onStatus({ kind: 'end' });
            }
        }
        catch (err) {
            if (!this.cancelled && !(err instanceof Cancelled)) {
                this.cb.onScene(null);
                this.cb.onStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
            }
        }
    }
    resolveLabel(label) {
        const scene = this.project.scenes.find((s) => (0, types_1.labelOf)(s) === label);
        if (!scene)
            throw new Error(`Etiqueta "#${label}" no encontrada en ninguna escena`);
        return scene.id;
    }
    /** Espera una tecla con el cursor animado (glifos base..base+7) en la celda (x, y) */
    async keyWithCursor(x, y, base) {
        this.cb.onStatus({ kind: 'waiting-key' });
        this.screen.cursor = { x, y, base };
        await this.waitKey();
        this.screen.cursor = null;
        this.checkCancel();
    }
    /** WAIT_NEXT_PAGE: cursor centrado, tecla, se borra la línea y vuelta al margen */
    async waitNextPage() {
        const sc = this.screen;
        sc.center();
        await this.keyWithCursor(sc.posX, sc.posY, cydfont_1.WAIT_TO_KEY_BULLET);
        sc.clearLine();
        sc.posX = sc.minX;
    }
    /** CRLF del motor: salto de línea con PAGEPAUSE y desplazamiento de la ventana */
    async crlf() {
        const sc = this.screen;
        sc.posX = sc.minX;
        sc.posY++;
        if (sc.pagepause && sc.maxY - sc.minY !== 0) {
            sc.printedLines++;
            if (sc.printedLines >= sc.maxY - sc.minY) {
                if (sc.posY > sc.maxY) {
                    sc.posX = sc.minX;
                    sc.posY--;
                    sc.scroll();
                }
                await this.waitNextPage();
                sc.printedLines = 0;
                sc.posX = sc.minX;
            }
        }
        if (sc.posY > sc.maxY) {
            sc.posY--;
            sc.scroll();
        }
    }
    /** UPDATE_POS: reserva w píxeles; si no caben, salto de línea. Devuelve dónde dibujar */
    async updatePos(w) {
        const sc = this.screen;
        let x = sc.posX, y = sc.posY;
        const nx = x + w;
        if (nx > 255 || nx > sc.maxX) {
            sc.skipSpaces = true;
            await this.crlf();
            x = sc.posX;
            y = sc.posY;
        }
        sc.posX = (x + w) & 0xff;
        return { x, y };
    }
    /** ADJUST_CHAR_POS: avanza hasta la siguiente celda y reserva 8 píxeles */
    async adjustCharPos() {
        const sc = this.screen;
        if (sc.posX & 7)
            await this.updatePos(8 - (sc.posX & 7));
        return this.updatePos(sc.posX === 0xf8 ? 0 : 8);
    }
    /** PUT_VAR_CHAR: imprime un carácter de la fuente del motor */
    async putChar(code) {
        this.checkCancel();
        const sc = this.screen;
        const w = sc.charWidth(code);
        if (w > 8)
            throw new Error(`El carácter ${code} es más ancho de 8 píxeles`);
        if (w === 8) {
            const p = await this.adjustCharPos();
            sc.put8x8(code, p.x, p.y);
        }
        else {
            const p = await this.updatePos(w);
            sc.drawGlyph(code, p.x, p.y);
        }
        // TYPERATE n (CYD 1.7+): n vueltas de un bucle de 31 ciclos a 3,5 MHz
        if (sc.typerate > 0)
            await this.sleepMs(sc.typerate * 31 / 3500);
    }
    /** Convierte el texto del fuente a códigos del motor (como el lexer de cydc) */
    static textCodes(text) {
        const out = [];
        for (const ch of text) {
            const c = cydfont_1.toCydCode(ch);
            out.push(c === null ? 63 : c); // cydc no lo compilaría: '?' en la vista previa
        }
        return out;
    }
    /** PRINT_STR: ajuste por palabras medidas en píxeles, como el motor */
    async printText(text, sceneTitle) {
        const sc = this.screen;
        const codes = CydRunner.textCodes(text);
        let i = 0;
        const typing = sc.typerate > 0;
        while (i < codes.length) {
            this.checkCancel();
            const c = codes[i];
            if (c === 13 || c === 10) {
                await this.crlf();
                sc.skipSpaces = false;
                i++;
                continue;
            }
            if (c === 32) {
                if (!sc.skipSpaces) {
                    await this.putChar(32);
                    if (sc.skipSpaces)
                        sc.posX = sc.minX; // el espacio provocó el salto: no ocupa sitio
                }
                i++;
                continue;
            }
            // palabra: si no cabe en lo que queda de línea, salto antes de imprimirla
            let j = i, ancho = 0;
            while (j < codes.length && codes[j] !== 13 && codes[j] !== 10 && codes[j] !== 32) {
                ancho = Math.min(255, ancho + sc.charWidth(codes[j]));
                j++;
            }
            if (sc.maxX - sc.posX < ancho)
                await this.crlf();
            for (; i < j; i++) {
                await this.putChar(codes[i]);
                sc.skipSpaces = false;
            }
            if (typing)
                this.cb.onStatus(this.runningStatus(sceneTitle));
        }
    }
    /** El código exportado de la escena, aplanado en items ejecutables */
    buildItems(scene) {
        const items = [];
        let inAsm = false;
        for (const tk of (0, parse_1.parseCyd)((0, compile_1.sceneCode)(scene))) {
            if (tk.kind === 'text') {
                if (!inAsm)
                    items.push({ kind: 'text', text: tk.text });
                continue;
            }
            for (const st of tk.statements) {
                const cmd = (0, parse_1.parseStatement)(st).cmd;
                // el cuerpo de un ASM ... ENDASM es ensamblador Z80, no CYD
                if (cmd === 'ASM') {
                    inAsm = true;
                    continue;
                }
                if (cmd === 'ENDASM') {
                    inAsm = false;
                    continue;
                }
                if (!inAsm)
                    items.push({ kind: 'stmt', stmt: st, cmd });
            }
        }
        return items;
    }
    /** Etiquetas locales y emparejamiento de bloques (IF, WHILE, DO, FOR) */
    static buildControl(items, sceneTitle) {
        const localLabels = new Map();
        const pairs = new Map(); // apertura → cierre y cierre → apertura
        const ifBranches = new Map(); // IF → [índices de ELSEIF/ELSE/ENDIF]
        const branchIf = new Map(); // ELSEIF/ELSE/ENDIF → { ifIdx, pos }
        const stacks = { WHILE: [], DO: [], FOR: [], IF: [] };
        const closer = { WEND: 'WHILE', UNTIL: 'DO', NEXT: 'FOR' };
        items.forEach((it, i) => {
            if (it.kind !== 'stmt')
                return;
            const name = (0, parse_1.stmtLabelName)(it.stmt);
            if (name) {
                if (localLabels.has(name))
                    throw new Error(`Etiqueta "${name}" duplicada en la escena "${sceneTitle}"`);
                localLabels.set(name, i);
                return;
            }
            const cmd = it.cmd;
            if (cmd === 'WHILE' || cmd === 'DO' || cmd === 'FOR')
                stacks[cmd].push(i);
            else if (closer[cmd]) {
                const o = stacks[closer[cmd]].pop();
                if (o === undefined)
                    throw new Error(`${cmd} sin ${closer[cmd]} en la escena "${sceneTitle}"`);
                pairs.set(o, i);
                pairs.set(i, o);
            }
            else if (cmd === 'IF') {
                stacks.IF.push(i);
                ifBranches.set(i, []);
            }
            else if (cmd === 'ELSEIF' || cmd === 'ELSE' || cmd === 'ENDIF') {
                const ifIdx = stacks.IF[stacks.IF.length - 1];
                if (ifIdx === undefined)
                    throw new Error(`${cmd} sin IF en la escena "${sceneTitle}"`);
                const br = ifBranches.get(ifIdx);
                branchIf.set(i, { ifIdx, pos: br.length });
                br.push(i);
                if (cmd === 'ENDIF')
                    stacks.IF.pop();
            }
        });
        for (const k of ['WHILE', 'DO', 'FOR', 'IF']) {
            if (stacks[k].length) {
                const fin = { WHILE: 'WEND', DO: 'UNTIL', FOR: 'NEXT', IF: 'ENDIF' }[k];
                throw new Error(`${k} sin ${fin} en la escena "${sceneTitle}"`);
            }
        }
        return { localLabels, pairs, ifBranches, branchIf };
    }
    /** Ejecuta una escena y devuelve cómo continúa la ejecución */
    async runScene(scene, startPc = 0) {
        const items = this.buildItems(scene);
        const ctl = CydRunner.buildControl(items, scene.title);
        const { localLabels, pairs, ifBranches, branchIf } = ctl;
        this.expectCaption = false;
        this.screen.cursor = null;
        const statusRunning = () => this.cb.onStatus(this.runningStatus(scene.title));
        const condOf = (stmt) => {
            const m = /^(?:ELSE)?IF\s+([\s\S]+?)\s+THEN$/i.exec(stmt.trim());
            if (!m)
                throw new Error(`Sintaxis IF inválida: "${stmt}". Usa "IF condición THEN ... ENDIF"`);
            return this.ev(m[1]);
        };
        // condición falsa: buscar la siguiente rama (ELSEIF cierto, ELSE o ENDIF)
        const nextBranch = (ifIdx, pos) => {
            const br = ifBranches.get(ifIdx);
            for (let k = pos + 1; k < br.length; k++) {
                const it = items[br[k]];
                if (it.cmd === 'ELSEIF') {
                    if (condOf(it.stmt))
                        return br[k] + 1;
                    continue;
                }
                return br[k] + 1; // ELSE o ENDIF
            }
            return items.length;
        };
        // salto a un destino: etiqueta local (pc) o escena
        const jump = (target) => {
            if (localLabels.has(target))
                return { pc: localLabels.get(target) };
            return { exit: { type: 'scene', id: this.resolveLabel(target) } };
        };
        const fallThrough = () => {
            const idx = this.order.indexOf(scene);
            const next = this.order[idx + 1];
            return next ? { type: 'scene', id: next.id } : { type: 'end' };
        };
        let pc = startPc;
        for (;;) {
            if (this.cancelled)
                return { type: 'end' };
            if (pc >= items.length)
                return fallThrough();
            const it = items[pc];
            const here = pc;
            pc++;
            if (++this.steps > this.maxSteps)
                throw new Error('La vista previa se ha detenido: demasiados pasos (¿un bucle sin fin?)');
            if (it.kind === 'text') {
                // si acabamos de leer un OPTION, el primer texto es su rótulo
                if (this.expectCaption) {
                    const caption = it.text.trim();
                    if (this.pendingOptions.length > 0 && caption)
                        this.pendingOptions[this.pendingOptions.length - 1].caption = caption.split('\n')[0];
                    this.expectCaption = false;
                }
                await this.printText(it.text, scene.title);
                continue;
            }
            const { cmd, args } = (0, parse_1.parseStatement)(it.stmt);
            if (cmd.startsWith('#'))
                continue; // #Etiqueta = LABEL Etiqueta
            switch (cmd) {
                case 'LABEL':
                case 'ENDIF':
                case 'DO':
                    break;
                case 'IF':
                    if (!condOf(it.stmt))
                        pc = nextBranch(here, -1);
                    break;
                case 'ELSEIF':
                case 'ELSE': {
                    // se llega aquí tras ejecutar una rama cierta: saltar tras el ENDIF
                    const b = branchIf.get(here);
                    const br = ifBranches.get(b.ifIdx);
                    pc = br[br.length - 1] + 1;
                    break;
                }
                case 'WHILE':
                    if (!this.ev(args))
                        pc = pairs.get(here) + 1;
                    break;
                case 'WEND':
                    pc = pairs.get(here);
                    break;
                case 'UNTIL':
                    if (!this.ev(args))
                        pc = pairs.get(here) + 1;
                    break;
                case 'FOR': {
                    const f = this.parseFor(it.stmt);
                    const start = this.ev(f.from);
                    this.vars.set(f.v, start);
                    const end = this.ev(f.to);
                    if (f.step > 0 ? start > end : start < end)
                        pc = pairs.get(here) + 1;
                    break;
                }
                case 'NEXT': {
                    const forIdx = pairs.get(here);
                    const f = this.parseFor(items[forIdx].stmt);
                    const nv = this.vars.get(f.v) + f.step;
                    const end = this.ev(f.to);
                    if (nv < 0 || nv > 255)
                        break; // protección contra el desbordamiento del byte
                    this.vars.set(f.v, nv);
                    if (f.step > 0 ? nv <= end : nv >= end)
                        pc = forIdx + 1;
                    break;
                }
                case 'GOSUB': {
                    const target = firstWord(args);
                    if (!target)
                        throw new Error('GOSUB necesita el nombre de una etiqueta');
                    this.callStack.push({ sceneId: scene.id, pc });
                    const j = jump(target);
                    if (j.exit)
                        return j.exit;
                    pc = j.pc;
                    break;
                }
                case 'RETURN': {
                    const ret = this.callStack.pop();
                    if (!ret)
                        throw new Error('RETURN sin GOSUB previo');
                    if (ret.sceneId === scene.id)
                        pc = ret.pc;
                    else
                        return { type: 'resume', id: ret.sceneId, pc: ret.pc };
                    break;
                }
                case 'GOTO': {
                    const j = jump(firstWord(args));
                    if (j.exit)
                        return j.exit;
                    pc = j.pc;
                    break;
                }
                case 'END':
                    return { type: 'end' };
                case 'CLEAR':
                    this.screen.clearScreen();
                    this.pendingOptions = []; // borrar la pantalla elimina las opciones
                    break;
                case 'CLEAROPTIONS':
                    this.pendingOptions = [];
                    break;
                case 'INK':
                    this.screen.perm.ink = this.num(args, 7) & 7;
                    break;
                case 'PAPER':
                    this.screen.perm.paper = this.num(args, 0) & 7;
                    break;
                case 'BRIGHT':
                    this.screen.perm.bright = this.num(args, 0) ? 1 : 0;
                    break;
                case 'FLASH':
                    this.screen.perm.flash = this.num(args, 0) ? 1 : 0;
                    break;
                case 'BORDER':
                    this.screen.border = this.num(args, 0) & 7;
                    break;
                case 'AT': {
                    const [c, r] = splitArgs(args).map((v) => this.num(v, 0));
                    this.screen.at(c, r);
                    break;
                }
                case 'TAB': {
                    // TAB n imprime n espacios (OP_TAB del motor)
                    const n = this.num(args, 0);
                    for (let k = 0; k < n; k++)
                        await this.putChar(32);
                    break;
                }
                case 'NEWLINE': {
                    const n = this.num(args, 1);
                    for (let k = 0; k < n; k++)
                        await this.crlf();
                    break;
                }
                case 'CENTER':
                    this.screen.center();
                    break;
                case 'BACKSPACE': {
                    // retrocede el ancho de un espacio (sube de línea si hace falta) y lo borra
                    const sc = this.screen;
                    const n = this.num(args, 1);
                    const wsp = sc.charWidth(32);
                    for (let k = 0; k < n; k++) {
                        let x = sc.posX - wsp, y = sc.posY;
                        if (x < sc.minX) {
                            if (y - 1 < sc.minY)
                                x = sc.posX;
                            else {
                                y--;
                                let mx = sc.minX;
                                while (mx + wsp <= sc.maxX)
                                    mx += wsp;
                                x = mx - wsp;
                            }
                        }
                        sc.posX = x;
                        sc.posY = y;
                        sc.drawGlyph(32, x, y);
                    }
                    break;
                }
                case 'MARGINS': {
                    const [c, r, w, h] = splitArgs(args).map((v) => this.num(v, 0));
                    this.screen.setMargins(c, r, w || 32, h || 24);
                    break;
                }
                case 'REPCHAR': {
                    const [ch, n] = splitArgs(args).map((v) => this.num(v, 0));
                    for (let k = 0; k < n; k++)
                        await this.putChar(ch);
                    statusRunning();
                    break;
                }
                case 'CHAR':
                    await this.putChar(this.num(args, 32));
                    break;
                case 'TYPERATE':
                    this.screen.typerate = Math.max(0, Math.min(65535, this.num(args, 0)));
                    break;
                case 'PAGEPAUSE':
                    this.screen.pagepause = this.num(args, 0);
                    break;
                case 'WAIT':
                    await this.sleepFrames(this.num(args, 0));
                    this.checkCancel();
                    break;
                case 'PICTURE':
                    this.screen.imageBuffer = this.num(args, 0);
                    break;
                case 'DISPLAY':
                    if (this.num(args, 0) !== 0) {
                        if (this.screen.imageBuffer === null)
                            throw new Error('DISPLAY sin PICTURE previo: carga una imagen en el búfer antes de mostrarla');
                        this.screen.showImage(this.screen.imageBuffer);
                    }
                    break;
                case 'BLIT': {
                    const p = splitArgs(args, /\bAT\b/i).map((v) => this.num(v, 0));
                    if (p.length < 6)
                        throw new Error('Sintaxis BLIT inválida: usa "BLIT xo, yo, an, al AT xd, yd"');
                    if (this.screen.imageBuffer === null)
                        throw new Error('BLIT sin PICTURE previo: carga una imagen en el búfer antes de copiar de ella');
                    this.screen.blitImage(this.screen.imageBuffer, p[0], p[1], p[2], p[3], p[4], p[5]);
                    break;
                }
                case 'PAUSE':
                    await Promise.race([this.waitKey(), this.sleepFrames(this.num(args, 0))]);
                    this.checkCancel();
                    break;
                case 'WAITKEY': {
                    // OP_WAITKEY: alinea a la celda, cursor animado, tecla y borra el cursor
                    const sc = this.screen;
                    if (sc.posX & 7)
                        await this.updatePos(8 - (sc.posX & 7));
                    const x = sc.posX, y = sc.posY;
                    await this.keyWithCursor(x, y, cydfont_1.WAIT_TO_KEY_BULLET);
                    sc.put8x8(32, x, y);
                    sc.posX = x;
                    sc.posY = y;
                    sc.printedLines = 0;
                    statusRunning();
                    break;
                }
                case 'MENUCONFIG': {
                    const p = splitArgs(args).map((v) => this.num(v, 0));
                    this.screen.optionBullets = p.length < 4 ? true : p[3] !== 0;
                    break;
                }
                case 'DECLARE': {
                    // DECLARE n AS nombre: "nombre" pasa a ser la variable número n
                    const m = /^([\s\S]*?)\s+AS\s+([A-Za-z_][A-Za-z0-9_]*)$/i.exec(args.trim());
                    if (!m)
                        throw new Error('Sintaxis DECLARE inválida: usa "DECLARE número AS nombre"');
                    this.vars.declare(m[2], this.ev(m[1]));
                    break;
                }
                case 'CONST': {
                    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]+)$/.exec(args.trim());
                    if (!m)
                        throw new Error('Sintaxis CONST inválida: usa "CONST nombre = valor"');
                    this.vars.defineConst(m[1], this.ev(m[2]));
                    break;
                }
                case 'SET': {
                    const m = /^([\s\S]+?)\s+TO\s+([\s\S]+)$/i.exec(args.trim());
                    if (!m)
                        throw new Error('Sintaxis SET inválida: usa "SET variable TO expresión"');
                    this.assign(m[1], '=', m[2]);
                    break;
                }
                case 'LET': {
                    const m = /^([\s\S]+?)\s*(\+=|-=|=)\s*([\s\S]+)$/.exec(args.trim());
                    if (!m)
                        throw new Error('Sintaxis LET inválida: usa "LET variable = expresión" (o += / -=)');
                    this.assign(m[1], m[2], m[3]);
                    break;
                }
                case 'PRINT': {
                    const v = this.ev(args);
                    await this.printText(String(v), scene.title);
                    statusRunning();
                    break;
                }
                case 'OPTION': {
                    const m = /^(?:VALUE\s*\(([\s\S]*?)\)\s*)?(GOTO|GOSUB)\s+([A-Za-z][A-Za-z0-9_]*)\s*$/i.exec(args.trim());
                    if (!m)
                        throw new Error('Sintaxis OPTION inválida: usa "OPTION GOTO etiqueta" u "OPTION GOSUB etiqueta"');
                    if (this.pendingOptions.length >= 32)
                        throw new Error('Demasiadas opciones en pantalla: el motor admite 32 como máximo');
                    // OP_OPTION: viñeta 8x8 alineada a la celda y posición de la opción
                    let pos = null;
                    if (this.screen.optionBullets) {
                        pos = await this.adjustCharPos();
                        this.screen.put8x8(cydfont_1.NO_SELECTED_BULLET, pos.x, pos.y);
                    }
                    this.pendingOptions.push({
                        pos,
                        target: m[3],
                        gosub: /^GOSUB$/i.test(m[2]),
                        value: m[1] !== undefined ? this.ev(m[1]) : null,
                        caption: '',
                    });
                    this.expectCaption = true;
                    break;
                }
                case 'CHOOSE': {
                    let timeout = null, tTarget = null, tGosub = false;
                    if (args.trim()) {
                        const m = /^IF\s+WAIT\s+([\s\S]+?)\s+THEN\s+(GOTO|GOSUB)\s+([A-Za-z][A-Za-z0-9_]*)$/i.exec(args.trim());
                        const mc = /^IF\s+CHANGED\s+THEN\s+GOSUB\s+([A-Za-z][A-Za-z0-9_]*)$/i.exec(args.trim());
                        if (m) {
                            timeout = this.ev(m[1]);
                            tGosub = /^GOSUB$/i.test(m[2]);
                            tTarget = m[3];
                        }
                        else if (!mc) {
                            throw new Error('Sintaxis CHOOSE inválida: usa "CHOOSE" o "CHOOSE IF WAIT x THEN GOTO etiqueta"');
                        }
                    }
                    if (this.pendingOptions.length === 0)
                        throw new Error('CHOOSE sin opciones: define antes las opciones con OPTION GOTO (CLEAR las borra)');
                    // viñeta seleccionada animada sobre la primera opción mientras se elige
                    const sel = this.pendingOptions[0];
                    if (this.screen.optionBullets && sel && sel.pos)
                        this.screen.cursor = { x: sel.pos.x, y: sel.pos.y, base: cydfont_1.SELECTED_BULLET };
                    const r = await this.doChoose(timeout, scene.title);
                    this.screen.cursor = null;
                    if (!r)
                        return { type: 'end' };
                    const target = r.timeout ? tTarget : r.opt.target;
                    const gosub = r.timeout ? tGosub : r.opt.gosub;
                    if (gosub)
                        this.callStack.push({ sceneId: scene.id, pc });
                    const j = jump(target);
                    if (j.exit)
                        return j.exit;
                    pc = j.pc;
                    break;
                }
                default:
                    if (NO_SIMULADO.has(cmd))
                        break;
                    if (SIN_SOPORTE.has(cmd))
                        throw new Error(`La vista previa todavía no simula ${cmd} (el .cyd exportado lo conserva y el compilador real sí lo ejecuta)`);
                    throw new Error(`Comando no reconocido: "${cmd}"`);
            }
        }
    }
    parseFor(stmt) {
        const m = /^FOR\s+([A-Za-z0-9_]+)\s*=\s*([\s\S]+?)\s+TO\s+([\s\S]+?)(?:\s+STEP\s+(-?\s*[0-9]+))?$/i.exec(stmt.trim());
        if (!m)
            throw new Error('Sintaxis FOR inválida: usa "FOR variable = inicio TO fin [STEP paso]"');
        const step = m[4] ? parseInt(m[4].replace(/\s+/g, ''), 10) : 1;
        if (!step)
            throw new Error('FOR: el STEP no puede ser 0');
        return { v: m[1], from: m[2], to: m[3], step };
    }
    /** Asignación de SET/LET: destino por número, nombre o indirección [expr] */
    assign(lhs, op, rhs) {
        const t = lhs.trim();
        if (/^\{/.test(rhs.trim()) || /^"/.test(rhs.trim()))
            throw new Error('La vista previa todavía no simula asignaciones de listas o cadenas ({...} / "...")');
        let idx;
        // [var]: la variable cuyo número está guardado en var (sin expresiones, como en cydc)
        const ind = /^\[\s*([A-Za-z0-9_]+)\s*\]$/.exec(t);
        if (ind)
            idx = this.vars.get(ind[1]);
        else if (/^[A-Za-z0-9_]+$/.test(t))
            idx = this.vars.index(t);
        else
            throw new Error(`La vista previa no sabe asignar a "${t}" (los arrays no se simulan)`);
        const v = this.ev(rhs);
        const cur = this.vars.getAt(idx);
        this.vars.setAt(idx, op === '+=' ? cur + v : op === '-=' ? cur - v : v);
    }
    async doChoose(timeoutFrames, sceneTitle) {
        const opts = this.pendingOptions;
        this.cb.onStatus({ kind: 'choosing' });
        this.cb.onOptions(opts);
        const timeoutMs = timeoutFrames === null ? null : timeoutFrames / this.speed;
        const idx = await Promise.race([this.cb.optionInput(timeoutMs), this.cancelPromise.then(() => undefined)]);
        this.cb.onOptions(null);
        if (this.cancelled || idx === undefined)
            return null;
        this.pendingOptions = [];
        this.cb.onStatus(this.runningStatus(sceneTitle));
        if (idx === null)
            return { timeout: true };
        const opt = opts[idx];
        if (!opt)
            throw new Error('La opción elegida no existe');
        this.lastOptionVal = opt.value !== null && opt.value !== undefined ? opt.value : idx;
        return { timeout: false, opt };
    }
}
exports.CydRunner = CydRunner;
function firstWord(s) {
    return s.trim().split(/\s+/)[0] ?? '';
}

});
var CYD = {};
[
  'types','parse','expr','zxfont','zxscreen','edgeColors','commands',
  'compile','demoImage','demo','validate','importCyd','interpreter'
].forEach(function(name) {
  var ex = __mods[name].exports;
  Object.keys(ex).forEach(function(k) {
    if (k !== '__esModule' && CYD[k] === undefined) CYD[k] = ex[k];
  });
});
/* alias cómodos */
CYD.optionColor = CYD.optionColor || __mods.edgeColors.exports.optionColor;
CYD.OPTION_COLORS = CYD.OPTION_COLORS || __mods.edgeColors.exports.OPTION_COLORS;
CYD.BODY_GOTO_COLOR = __mods.edgeColors.exports.BODY_GOTO_COLOR;
CYD.BODY_OPTION_COLOR = __mods.edgeColors.exports.BODY_OPTION_COLOR;
CYD.TARGET_HANDLE_COLOR = __mods.edgeColors.exports.TARGET_HANDLE_COLOR;
CYD.parseCyd = __mods.parse.exports.parseCyd;
CYD.blockHasEnd = __mods.parse.exports.blockHasEnd;
CYD.CydRunner = __mods.interpreter.exports.CydRunner;
CYD.importProjectFromCyd = __mods.importCyd.exports.importProjectFromCyd;
CYD.validateProject = __mods.validate.exports.validateProject;
CYD.graphEdges = __mods.validate.exports.graphEdges;
CYD.compileProject = __mods.compile.exports.compileProject;
CYD.sanitizeFilename = __mods.compile.exports.sanitizeFilename;
CYD.demoProject = __mods.demo.exports.demoProject;
CYD.demoCyd = __mods.demo.exports.demoCyd || null;
CYD.sceneCode = __mods.compile.exports.sceneCode;
CYD.scrFromBase64 = __mods.zxscreen.exports.scrFromBase64;
CYD.ZxScreen = __mods.zxscreen.exports.ZxScreen;
CYD.ZX_PALETTE = __mods.zxfont.exports.ZX_PALETTE;
CYD.CYD_FONT = __mods.cydfont.exports.CYD_FONT;
CYD.CYD_FONT_WIDTHS = __mods.cydfont.exports.CYD_FONT_WIDTHS;
CYD.toCydCode = __mods.cydfont.exports.toCydCode;
/** Pinta un .scr (6912 bytes) en un ImageData de 256x192 (miniaturas del gestor de imágenes) */
CYD.renderScr = function(data, imageData) {
  var ZS = __mods.zxscreen.exports.ZxScreen;
  var pal = CYD.ZX_PALETTE.map(function(par) {
    return par.map(function(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; });
  });
  var px = imageData.data;
  for (var y = 0; y < 192; y++) {
    for (var x = 0; x < 256; x++) {
      var a = data[6144 + (y >> 3) * 32 + (x >> 3)];
      var bit = (data[ZS.byteIndex(x, y)] >> (7 - (x & 7))) & 1;
      var br = (a >> 6) & 1;
      var c = pal[bit ? a & 7 : (a >> 3) & 7][br];
      var o = (y * 256 + x) * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
    }
  }
  return imageData;
};

/**
 * .zip sin compresión (método STORE) a partir de [{ nombre, datos: Uint8Array }].
 * Suficiente para empaquetar el .cyd con sus IMAGES/NNN.scr sin librerías.
 */
var CRC_TABLA = null;
function crc32(d) {
  if (!CRC_TABLA) {
    CRC_TABLA = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLA[n] = c >>> 0;
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < d.length; i++) crc = CRC_TABLA[(crc ^ d[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
CYD.crc32 = crc32;
CYD.crearZip = function(ficheros) {
  var partes = [], central = [], offset = 0;
  var ahora = new Date();
  var dosTime = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
  var dosDate = ((ahora.getFullYear() - 1980) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();
  function cab(tam) { var b = new Uint8Array(tam); return { b: b, v: new DataView(b.buffer) }; }
  ficheros.forEach(function(f) {
    var nombre = new TextEncoder().encode(f.nombre);
    var datos = f.datos instanceof Uint8Array ? f.datos : new TextEncoder().encode(String(f.datos));
    var crc = crc32(datos);
    var l = cab(30);
    l.v.setUint32(0, 0x04034b50, true); l.v.setUint16(4, 20, true); l.v.setUint16(6, 0x0800, true);
    l.v.setUint16(8, 0, true); l.v.setUint16(10, dosTime, true); l.v.setUint16(12, dosDate, true);
    l.v.setUint32(14, crc, true); l.v.setUint32(18, datos.length, true); l.v.setUint32(22, datos.length, true);
    l.v.setUint16(26, nombre.length, true); l.v.setUint16(28, 0, true);
    partes.push(l.b, nombre, datos);
    var c = cab(46);
    c.v.setUint32(0, 0x02014b50, true); c.v.setUint16(4, 20, true); c.v.setUint16(6, 20, true);
    c.v.setUint16(8, 0x0800, true); c.v.setUint16(10, 0, true); c.v.setUint16(12, dosTime, true);
    c.v.setUint16(14, dosDate, true); c.v.setUint32(16, crc, true); c.v.setUint32(20, datos.length, true);
    c.v.setUint32(24, datos.length, true); c.v.setUint16(28, nombre.length, true);
    c.v.setUint32(42, offset, true);
    central.push(c.b, nombre);
    offset += 30 + nombre.length + datos.length;
  });
  var tamCentral = central.reduce(function(t, b) { return t + b.length; }, 0);
  var e = cab(22);
  e.v.setUint32(0, 0x06054b50, true); e.v.setUint16(8, ficheros.length, true); e.v.setUint16(10, ficheros.length, true);
  e.v.setUint32(12, tamCentral, true); e.v.setUint32(16, offset, true);
  var todo = partes.concat(central, [e.b]);
  if (typeof Blob === 'undefined') { // Node (pruebas): Uint8Array
    var total = todo.reduce(function(t, b) { return t + b.length; }, 0), out = new Uint8Array(total), p = 0;
    todo.forEach(function(b) { out.set(b, p); p += b.length; });
    return out;
  }
  return new Blob(todo, { type: 'application/zip' });
};

/** Recorre el código de los bloques [[ ]] de un cuerpo, dejando el texto intacto */
function mapCodeBlocks(body, fn) {
  var out = '', i = 0;
  while (i < body.length) {
    if (body[i] === '[' && body[i + 1] === '[') {
      var end = body.indexOf(']]', i + 2);
      var stop = end === -1 ? body.length : end;
      out += '[[' + fn(body.slice(i + 2, stop)) + (end === -1 ? '' : ']]');
      i = end === -1 ? body.length : end + 2;
    } else { out += body[i]; i++; }
  }
  return out;
}
function refRegex(label) {
  // GOTO X, GOSUB X (también OPTION ... GOTO X y CHOOSE ... THEN GOTO X)
  return new RegExp('(\\b(?:GOTO|GOSUB)\\s+)' + label.replace(/[^A-Za-z0-9_]/g, '') + '(?![A-Za-z0-9_])', 'gi');
}
/** Cambia las referencias a una etiqueta en el código de un cuerpo */
CYD.renameLabelInBody = function(body, viejo, nuevo) {
  var count = 0;
  var res = mapCodeBlocks(body, function(code) {
    return code.replace(refRegex(viejo), function(m, pre) { count++; return pre + nuevo; });
  });
  return { body: res, count: count };
};
/** Número de saltos a una etiqueta escritos en el código de un cuerpo */
CYD.labelRefCount = function(body, label) {
  var n = 0;
  mapCodeBlocks(body, function(code) { var m = code.match(refRegex(label)); n += m ? m.length : 0; return code; });
  return n;
};
CYD.SYNTAX_VERSION = __mods.parse.exports.SYNTAX_VERSION;

/**
 * Normaliza un proyecto (autoguardado, JSON o importado) y lo pasa a la
 * sintaxis real de CYD si viene de una versión antigua del editor (bloques
 * "[ ]" de un corchete y comentarios "//"). Devuelve el número de escenas
 * convertidas. Modifica el proyecto recibido.
 */
CYD.migrateProject = function(p) {
  if (!p || typeof p !== 'object') throw new Error('proyecto inválido');
  if (!Array.isArray(p.scenes)) p.scenes = [];
  if (typeof p.title !== 'string') p.title = 'Mi librojuego';
  if (!p.images || typeof p.images !== 'object') p.images = {};
  var convertidas = 0;
  var legado = (p.syntax || 1) < CYD.SYNTAX_VERSION;
  p.scenes.forEach(function(s, i) {
    if (!s.id) s.id = CYD.uid();
    if (typeof s.label !== 'string') s.label = '';
    if (typeof s.title !== 'string') s.title = 'Escena ' + (i + 1);
    if (typeof s.body !== 'string') s.body = '';
    if (!Array.isArray(s.options)) s.options = [];
    s.options.forEach(function(o) {
      if (!o.id) o.id = CYD.uid();
      if (typeof o.caption !== 'string') o.caption = '';
      if (typeof o.target !== 'string') o.target = '';
    });
    if (typeof s.x !== 'number' || !isFinite(s.x)) s.x = 60 + (i % 5) * 300;
    if (typeof s.y !== 'number' || !isFinite(s.y)) s.y = 60 + Math.floor(i / 5) * 210;
    s.isStart = !!s.isStart;
    if (legado) {
      var nuevo = __mods.parse.exports.legacyToReal(s.body);
      if (nuevo !== s.body) { s.body = nuevo; convertidas++; }
    }
  });
  if (p.scenes.length && !p.scenes.some(function(s) { return s.isStart; })) p.scenes[0].isStart = true;
  p.syntax = CYD.SYNTAX_VERSION;
  return convertidas;
};

var raiz = (typeof window !== 'undefined') ? window : globalThis;
raiz.CYD = CYD;
if (typeof module !== 'undefined' && module.exports) module.exports = CYD;
})();
