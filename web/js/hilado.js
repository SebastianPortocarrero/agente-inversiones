// Dibuja las cuerdas del quipu con WebGL. El material no se inventa aquí: son fotos de algodón de
// dos cabos hechas fibra por fibra (herramientas/cuerdas_blender.py). Este módulo las curva sobre
// cada cuerda y pone lo que cambia en vivo: el tinte, la luz de la escena y la sombra entre cuerdas.
const ATLAS = { ancho: 1152, alto: 312, celda: 144 };
// columna en el atlas, alto en unidades y centro (la unidad es el radio de la cuerda)
export const PIEZAS = { simple: [0, 6, 0], ocho: [1, 9, 0], largo2: [2, 7, 0], largo3: [3, 9, 0], largo4: [4, 11, 0], largo5: [5, 13, 0], punta: [6, 9, 0.8], lazada: [7, 9, 0.5] };
const HILO = 30, CAMPOS = 13;                                    // largo de la muestra que se repite

const VERT = `#version 300 es
layout(location=0) in vec2 p; layout(location=1) in vec2 uv; layout(location=2) in float tex;
layout(location=3) in vec3 ta; layout(location=4) in vec3 tb; layout(location=5) in vec2 la;
uniform vec2 lado; out vec2 vUv; out vec2 vP; flat out int vTex; out vec3 vA; out vec3 vB; out vec2 vL;
void main(){ vUv=uv; vP=p; vTex=int(tex+.5); vA=ta; vB=tb; vL=la; gl_Position=vec4(p/lado*vec2(2.,-2.)+vec2(-1.,1.),0.,1.); }`;
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; in vec2 vP; flat in int vTex; in vec3 vA; in vec3 vB; in vec2 vL; out vec4 sale;
uniform sampler2D hilo, cordon, nudos; uniform vec2 lado; uniform vec3 mano;
void main(){
  if (vTex==3) { sale=vec4(0.,0.,.01,1.)*exp(-vUv.x*vUv.x*4.5)*vL.y; return; }
  if (vTex==4) { sale=vec4(0.,0.,.01,1.)*smoothstep(1.,.1,length(vUv))*vL.y; return; }
  vec4 t = vTex==0 ? texture(hilo,vUv,-.6) : vTex==1 ? texture(cordon,vUv,-.6) : texture(nudos,vUv,-.6);
  if (t.a<.004) discard;
  float luz=pow(t.r/t.a,2.2), cabo=clamp(t.g/t.a,0.,1.);
  vec3 tinte=mix(vA,vB,cabo);
  // foco cálido arriba al centro, penumbra a los lados y abajo; la mano lleva su propia luz
  vec2 q=(vP-vec2(lado.x*.46,0.))/vec2(lado.x*.62,lado.y*.85);
  float foco=mix(.34,1.25,exp(-dot(q,q)*1.25));
  vec2 m=(vP-mano.xy)/190.; foco+=.4*mano.z*exp(-dot(m,m));
  vec3 c=tinte*luz*foco*vL.x*vec3(1.12,1.,.86)*1.35 + tinte*(.25+luz)*vec3(.03,.045,.12);
  c=c/(1.+.3*c);
  sale=vec4(pow(c,vec3(1./2.2))*t.a,t.a)*vL.y;
}`;

const imagen = (n) => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = new URL(`../img/${n}.webp`, import.meta.url); });

/** Devuelve null si el navegador no tiene WebGL 2; el hero funciona igual, sin cuerdas dibujadas. */
export function hilado(lienzo, alEstarListo) {
  const gl = lienzo.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  let datos = new Float32Array(16000 * CAMPOS), indices = new Uint16Array(48000), nv = 0, ni = 0;
  let u = {}, listo = false, W = 1, H = 1, fotos = null;

  const preparar = () => {
    const prog = gl.createProgram();
    for (const [tipo, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.error('hilado:', gl.getProgramInfoLog(prog)); return; }
    gl.useProgram(prog);
    for (const n of ['lado', 'mano', 'hilo', 'cordon', 'nudos']) u[n] = gl.getUniformLocation(prog, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, datos.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices.byteLength, gl.DYNAMIC_DRAW);
    let o = 0; [2, 2, 1, 3, 3, 2].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, CAMPOS * 4, o * 4); o += n; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const fino = gl.getExtension('EXT_texture_filter_anisotropic');
    ['hilo', 'cordon', 'nudos'].forEach((n, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, fotos[i]); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, n === 'cordon' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, n === 'hilo' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      if (fino) gl.texParameteri(gl.TEXTURE_2D, fino.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      gl.uniform1i(u[n], i);
    });
    listo = true; alEstarListo();
  };
  Promise.all(['cuerda', 'cordon', 'nudos'].map(imagen)).then((f) => { fotos = f; preparar(); }).catch(() => {});
  lienzo.addEventListener('webglcontextlost', (e) => { e.preventDefault(); listo = false; });
  lienzo.addEventListener('webglcontextrestored', () => { if (fotos) preparar(); });

  const vertice = (x, y, s, t, tex, a, b, luz, alfa) => {
    let i = nv * CAMPOS; const d = datos;
    d[i++] = x; d[i++] = y; d[i++] = s; d[i++] = t; d[i++] = tex; d[i++] = a[0]; d[i++] = a[1]; d[i++] = a[2]; d[i++] = b[0]; d[i++] = b[1]; d[i++] = b[2]; d[i++] = luz; d[i] = alfa;
    return nv++;
  };
  const cara = (a, b, c, d) => { indices[ni++] = a; indices[ni++] = b; indices[ni++] = c; indices[ni++] = b; indices[ni++] = d; indices[ni++] = c; };
  const NADA = [0, 0, 0];

  return {
    get listo() { return listo; },
    medir(w, h, dpr) { W = w; H = h; lienzo.width = w * dpr; lienzo.height = h * dpr; },
    empezar() { nv = ni = 0; },
    /** Tira de cuerda por los puntos `pts` ([x, y, nx, ny, distancia a la punta] seguidos). */
    tira(pts, n, r, a, b, luz) {
      for (const sombra of [true, false]) {
        const m = r * (sombra ? 2.5 : 2), dx = sombra ? r * 0.9 : 0, dy = sombra ? r * 1.3 : 0; let p0 = 0, p1 = 0;
        for (let i = 0; i < n; i++) {
          const k = i * 5, x = pts[k] + dx, y = pts[k + 1] + dy, nx = pts[k + 2] * m, ny = pts[k + 3] * m, v = -pts[k + 4] / (HILO * r);
          const q0 = vertice(x - nx, y - ny, sombra ? -1 : 0, v, sombra ? 3 : 0, a, b, luz, sombra ? 0.5 : 1), q1 = vertice(x + nx, y + ny, 1, v, sombra ? 3 : 0, a, b, luz, sombra ? 0.5 : 1);
          if (i) cara(p0, p1, q0, q1); p0 = q0; p1 = q1;
        }
      }
    },
    /** Cordón principal: de lado a lado, siguiendo la altura `y(x)`. */
    cordon(y, r, a, b) {
      const n = 40;
      for (const sombra of [true, false]) { let p0 = 0, p1 = 0;
        for (let i = 0; i <= n; i++) {
          const x = W * (i / n * 1.04 - 0.02), c = y(x) + (sombra ? r * 2 : 0), m = 3.5 * r, s = sombra ? 3 : 1;
          const q0 = vertice(x, c - m, sombra ? -1 : x / (HILO * r), 0, s, a, b, 1, sombra ? 0.6 : 1), q1 = vertice(x, c + m, sombra ? 1 : x / (HILO * r), 1, s, a, b, 1, sombra ? 0.6 : 1);
          if (i) cara(p0, p1, q0, q1); p0 = q0; p1 = q1;
        } }
    },
    /** Un nudo del atlas centrado en (x, y), girado según la normal de la cuerda. */
    nudo(tipo, x, y, nx, ny, r, a, b, luz) {
      const [col, alto, centro] = PIEZAS[tipo], tx = -ny, ty = nx;      // tangente hacia abajo
      const y0 = (centro - alto / 2) * r, y1 = (centro + alto / 2) * r, m = 3 * r;
      if (tipo !== 'lazada' && tipo !== 'punta') { const s = (e, f) => vertice(x + r + nx * e * r * 3.6 + tx * f * y1 * 1.1, y + r * 1.6 + ny * e * r * 3.6 + ty * f * y1 * 1.1, e, f, 4, NADA, NADA, 0, 0.55); cara(s(-1, -1), s(1, -1), s(-1, 1), s(1, 1)); }
      const s0 = col * ATLAS.celda / ATLAS.ancho, s1 = (col + 1) * ATLAS.celda / ATLAS.ancho, t1 = alto * 24 / ATLAS.alto;
      const p = (e, f, s, t) => vertice(x + nx * e + tx * f, y + ny * e + ty * f, s, t, 2, a, b, luz, 1);
      cara(p(-m, y0, s0, 0), p(m, y0, s1, 0), p(-m, y1, s0, t1), p(m, y1, s1, t1));
    },
    pintar(mx, my, fuerza) {
      gl.viewport(0, 0, lienzo.width, lienzo.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.lado, W, H); gl.uniform3f(u.mano, mx, my, fuerza);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, datos, 0, nv * CAMPOS); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, indices, 0, ni);
      gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, 0);
    },
    soltar() { listo = false; gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
