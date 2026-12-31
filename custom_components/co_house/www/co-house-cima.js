/*
  Co-House — gerador da "foto vista de cima" (planta do robô) a partir do projeto do Sweet Home 3D (.sh3d).

  Roda no navegador, no editor, só quando chamado (carrega o three.js de ./vendor). Monta a casa como o Sweet Home: pisos
  (cor/textura do cômodo), topo das paredes, cada móvel com o modelo de dentro do arquivo e as cores/texturas escolhidas,
  e tira a foto reta de cima (ortográfica, sem perspectiva): cada pixel = 1/pxcm cm do chão, na mesma caixa e giro que o
  card usa (paredes + cômodos ± margem, girada como o render).

  gerarVistaCima(arquivos, { k, pxcm, corte, margem }) → { blob (JPEG), largura, altura, caixa: [x0, y0, x1, y1] }
    arquivos: { nome: Uint8Array } (o conteúdo do .sh3d)
    k: giro do card (0..3), o mesmo de _p2d()/_rbCima()
*/
import * as THREE from "./vendor/three.module.min.js";
import { OBJLoader } from "./vendor/OBJLoader.js";
import { MTLLoader } from "./vendor/MTLLoader.js";
import { ColladaLoader } from "./vendor/ColladaLoader.js";

const texto = (u8) => new TextDecoder().decode(u8);

const ceder = () => (globalThis.scheduler?.yield ? globalThis.scheduler.yield()
  : new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); }));

export async function gerarVistaCima(arquivos, op = {}) {
  const k = ((Number(op.k) || 0) % 4 + 4) % 4, pxcm = Number(op.pxcm) || 2, corte = Number(op.corte) || 205, margem = op.margem ?? 40;
  if (!arquivos["Home.xml"]) throw new Error("O projeto não tem o Home.xml.");
  const doc = new DOMParser().parseFromString(texto(arquivos["Home.xml"]), "application/xml");
  const num = (el, a, d = 0) => { const v = parseFloat(el.getAttribute(a)); return Number.isFinite(v) ? v : d; };
  const cor = (argb) => (argb ? new THREE.Color("#" + (argb.length === 8 ? argb.slice(2) : argb)) : null);

  // arquivos de dentro do .sh3d viram URLs (para os loaders acharem .mtl e texturas)
  const urls = new Map();
  const urlDe = (nome) => {
    if (!arquivos[nome]) return null;
    if (!urls.has(nome)) {
      const ext = nome.split(".").pop().toLowerCase();
      urls.set(nome, URL.createObjectURL(new Blob([arquivos[nome]], { type: ext === "png" ? "image/png" : /jpe?g/.test(ext) ? "image/jpeg" : "application/octet-stream" })));
    }
    return urls.get(nome);
  };
  let pendentes = 0, avisar = null;
  const gerenciador = (pasta) => { // cada modelo procura as texturas na pasta DELE (chegam depois)
    const g = new THREE.LoadingManager();
    g.onStart = () => { pendentes++; };
    g.onLoad = () => { pendentes = Math.max(0, pendentes - 1); if (!pendentes && avisar) avisar(); };
    g.setURLModifier((u) => {
      if (u.startsWith("blob:") || u.startsWith("data:")) return u;
      const caminho = decodeURIComponent(u).replace(/^\.\//, ""), nome = caminho.split("/").pop();
      return urlDe(pasta + caminho) || urlDe(pasta + nome) || urlDe(caminho) || urlDe(nome) || u;
    });
    return g;
  };
  const texLoader = new THREE.TextureLoader(gerenciador(""));
  const texturas = new Map();
  const textura = (img) => {
    if (!texturas.has(img)) {
      const u = urlDe(img), t = u ? texLoader.load(u) : null;
      if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; }
      texturas.set(img, t);
    }
    return texturas.get(img);
  };
  const uvDeCima = (geo, w, h, mundo) => { // na foto reta de cima, a textura projetada de cima é o que aparece
    const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); if (mundo) v.applyMatrix4(mundo); uv[2 * i] = v.x / w; uv[2 * i + 1] = v.z / h; }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  };

  const cena = new THREE.Scene();
  cena.add(new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 2.0));
  const sol = new THREE.DirectionalLight(0xffffff, 1.0); sol.position.set(200, 1000, 300); cena.add(sol);

  const salas = [...doc.getElementsByTagName("room")], paredes = [...doc.getElementsByTagName("wall")];
  const xs = [], ys = [];
  for (const w of paredes) { xs.push(num(w, "xStart"), num(w, "xEnd")); ys.push(num(w, "yStart"), num(w, "yEnd")); }
  for (const r of salas) for (const p of r.getElementsByTagName("point")) { xs.push(num(p, "x")); ys.push(num(p, "y")); }
  if (!xs.length) throw new Error("O projeto não tem paredes nem cômodos.");
  const x0 = Math.min(...xs) - margem, x1 = Math.max(...xs) + margem, y0 = Math.min(...ys) - margem, y1 = Math.max(...ys) + margem;

  // pisos
  for (const r of salas) {
    if (r.getAttribute("floorVisible") === "false") continue;
    const pts = [...r.getElementsByTagName("point")].map((p) => new THREE.Vector2(num(p, "x"), num(p, "y")));
    if (pts.length < 3) continue;
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    geo.rotateX(Math.PI / 2);
    const tx = [...r.children].find((c) => c.tagName === "texture" && c.getAttribute("attribute") === "floorTexture");
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    if (tx) { mat.map = textura(tx.getAttribute("image")); uvDeCima(geo, num(tx, "width", 100), num(tx, "height", 100)); }
    else mat.color = cor(r.getAttribute("floorColor")) || new THREE.Color(0xd8d2c4);
    cena.add(new THREE.Mesh(geo, mat));
  }
  // topo das paredes
  const altPadrao = num(doc.documentElement, "wallHeight", 250);
  for (const w of paredes) {
    const xa = num(w, "xStart"), ya = num(w, "yStart"), xb = num(w, "xEnd"), yb = num(w, "yEnd"), t = num(w, "thickness", 10), h = num(w, "height", altPadrao);
    const dx = xb - xa, dy = yb - ya, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * t / 2, ny = (dx / l) * t / 2;
    const geo = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(xa + nx, ya + ny), new THREE.Vector2(xb + nx, yb + ny), new THREE.Vector2(xb - nx, yb - ny), new THREE.Vector2(xa - nx, ya - ny)]));
    geo.rotateX(Math.PI / 2); geo.translate(0, Math.min(h, corte - 1), 0);
    cena.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cor(w.getAttribute("topColor")) || new THREE.Color(0xeae3d5), side: THREE.DoubleSide })));
  }

  // modelos (OBJ/MTL ou DAE de dentro do .sh3d), um carregamento por modelo
  const cache = new Map();
  const modelo = async (nome) => {
    if (cache.has(nome)) return cache.get(nome)?.clone(true) || null;
    const dados = arquivos[nome];
    if (!dados) { cache.set(nome, null); return null; }
    const pasta = nome.includes("/") ? nome.slice(0, nome.lastIndexOf("/") + 1) : "";
    const mgr = gerenciador(pasta), txt = texto(dados);
    let obj;
    try {
      if (/\.dae$/i.test(nome) || txt.trimStart().startsWith("<?xml") || txt.includes("<COLLADA")) obj = new ColladaLoader(mgr).parse(txt, "").scene;
      else {
        const mtl = (txt.match(/^mtllib\s+(.+)$/m) || [])[1]?.trim(), loader = new OBJLoader(mgr);
        const m = mtl && (arquivos[pasta + mtl] || arquivos[mtl]);
        if (m) { const mats = new MTLLoader(mgr).parse(texto(m), ""); mats.preload(); loader.setMaterials(mats); }
        obj = loader.parse(txt);
      }
    } catch (e) { obj = null; }
    cache.set(nome, obj);
    return obj ? obj.clone(true) : null;
  };

  // Portas e janelas (28/12/2026): só o vão, claro, em cima da parede. A folha aberta do projeto virava um bloco no chão
  // (o giro dela não está no modelo, só no Sweet Home) e quem mostra porta aberta ou fechada é a planta.
  const segs = paredes.map((q) => [num(q, "xStart"), num(q, "yStart"), num(q, "xEnd"), num(q, "yEnd"), num(q, "thickness", 10)]);
  const noVao = (p, elev, larg) => {
    const ang = num(p, "angle"), u = [Math.cos(ang), Math.sin(ang)], px = num(p, "x"), py = num(p, "y"), alcance = num(p, "depth") / 2 + 30;
    let melhor = null;
    for (const [xa, ya, xb, yb, t] of segs) {
      const l = Math.hypot(xb - xa, yb - ya); if (!l) continue;
      const d = [(xb - xa) / l, (yb - ya) / l], s = (px - xa) * d[0] + (py - ya) * d[1], fora = Math.abs((px - xa) * -d[1] + (py - ya) * d[0]);
      if (Math.abs(d[0] * u[0] + d[1] * u[1]) < 0.96 || s < -5 || s > l + 5 || fora > alcance || (melhor && fora >= melhor.fora)) continue;
      melhor = { fora, d, t, c: [xa + d[0] * s, ya + d[1] * s] };
    }
    if (!melhor) return [...p.children].some((q) => q.tagName === "transformation"); // sem parede por perto: folha aberta não entra; o resto segue como móvel
    const { d, t, c } = melhor, a = larg / 2, b = t / 2 + 0.5, q = (s, o) => new THREE.Vector2(c[0] + d[0] * s - d[1] * o, c[1] + d[1] * s + d[0] * o);
    const geo = new THREE.ShapeGeometry(new THREE.Shape([q(-a, -b), q(a, -b), q(a, b), q(-a, b)]));
    geo.rotateX(Math.PI / 2); geo.translate(0, corte + 1, 0);
    cena.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: elev < 30 ? 0xb9b2a6 : 0xeef1f2, side: THREE.DoubleSide })));
    return true;
  };

  // Natal (1.0.6): op.semNatal = sem as peças com "natal" no nome (a peça ou o grupo): a vista de fora de época
  // op.decoracao = ids das peças/grupos escolhidos no editor; sem a lista, vale "natal" no nome (projetos antigos)
  const decIds = Array.isArray(op.decoracao) ? new Set(op.decoracao) : null;
  const natalEm = (el) => { for (let e = el; e && e.getAttribute; e = e.parentNode) if (decIds ? decIds.has(e.getAttribute("id")) : /natal/i.test(e.getAttribute("name") || "")) return true; return false; };
  const pecas = [...doc.querySelectorAll("pieceOfFurniture, doorOrWindow, light")].filter((p) => p.getAttribute("visible") !== "false" && !(op.semNatal && natalEm(p)));
  let feitos = 0, folga = performance.now();
  for (const p of pecas) {
    // devolve a vez à tela a cada ~40 ms (0.17): ler os modelos grandes (DAE de 10–20 MB) travava o editor por segundos
    // (~20 s num celular). O resultado é o mesmo; scheduler.yield/MessageChannel não ficam lentos com a aba escondida.
    if (performance.now() - folga > 40) { await ceder(); folga = performance.now(); }
    const elev = num(p, "elevation"), w = num(p, "width"), d = num(p, "depth"), h = num(p, "height");
    if (elev >= corte) continue; // no teto (spots, ar)
    if (p.tagName === "doorOrWindow" && noVao(p, elev, w)) continue;
    const obj = await modelo(p.getAttribute("model"));
    if (!obj) continue;
    const g = new THREE.Group(); g.add(obj);
    const mr = p.getAttribute("modelRotation");
    if (mr) { const v = mr.trim().split(/\s+/).map(Number); obj.applyMatrix4(new THREE.Matrix4().set(v[0], v[1], v[2], 0, v[3], v[4], v[5], 0, v[6], v[7], v[8], 0, 0, 0, 0, 1)); }
    g.updateMatrixWorld(true);
    const caixa = new THREE.Box3().setFromObject(g), tam = caixa.getSize(new THREE.Vector3()), centro = caixa.getCenter(new THREE.Vector3());
    g.position.sub(centro);
    const cont = new THREE.Group(); cont.add(g);
    cont.scale.set((w / (tam.x || 1)) * (p.getAttribute("modelMirrored") === "true" ? -1 : 1), h / (tam.y || 1), d / (tam.z || 1));
    const final = new THREE.Group(); final.add(cont);
    final.position.set(num(p, "x"), elev + h / 2, num(p, "y"));
    final.rotation.y = -num(p, "angle");
    const corPeca = cor(p.getAttribute("color")), texPeca = [...p.children].find((c) => c.tagName === "texture");
    const mats = Object.fromEntries([...p.children].filter((c) => c.tagName === "material").map((m) => [m.getAttribute("name"), m]));
    const dae = /\.dae$/i.test(p.getAttribute("model") || ""), nomePeca = (p.getAttribute("name") || "").toLowerCase();
    final.updateMatrixWorld(true);
    final.traverse((o) => {
      if (!o.isMesh) return;
      o.material = [].concat(o.material).map((m0) => {
        const m = m0.clone(); m.side = THREE.DoubleSide;
        const sob = mats[m0.name] || mats[(m0.name || "").replace(/_\d+$/, "")];
        const corX = sob ? cor(sob.getAttribute("color")) : corPeca, texX = sob ? [...sob.children].find((c) => c.tagName === "texture") : texPeca;
        if (texX) { // o Sweet Home usa o mapeamento do próprio modelo; sem ele, projeta de cima
          m.map = textura(texX.getAttribute("image")); m.color = new THREE.Color(0xffffff);
          if (!o.geometry.attributes.uv) { o.geometry = o.geometry.clone(); uvDeCima(o.geometry, num(texX, "width", 50), num(texX, "height", 50), o.matrixWorld); }
        } else if (corX) { m.map = null; m.color = corX; }
        const nm = `${m0.name || ""} ${nomePeca}`.toLowerCase();
        if (/mirror|espelho/.test(nm) && !m.map) { m.color = new THREE.Color(0xd5dde2); m.transparent = false; m.opacity = 1; }
        else if (m.transparent || m.opacity < 0.95 || /glass|vidro|pane/.test(nm)) { m.transparent = true; m.opacity = Math.min(m.opacity ?? 1, 0.25); m.color = new THREE.Color(0xe8f1f5); m.depthWrite = false; }
        else if (!m.map && m.color && m.color.r + m.color.g + m.color.b < 0.06)
          m.color = new THREE.Color(dae && /^(material|color_)/i.test(m0.name || "material") ? 0xd9d9d9 : 0x2b2b2b); // DAE sem cor = claro (como o Sweet Home)
        return m;
      });
      if (o.material.length === 1) o.material = o.material[0];
    });
    cena.add(final);
    feitos++;
  }

  // foto reta de cima, girada como o card (k): "para cima" da foto = sentido de -v da planta girada
  const larguraCm = k % 2 ? y1 - y0 : x1 - x0, alturaCm = k % 2 ? x1 - x0 : y1 - y0;
  const W = Math.round(larguraCm * pxcm), H = Math.round(alturaCm * pxcm);
  const canvas = document.createElement("canvas");
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  ren.setPixelRatio(1); ren.setSize(W, H, false); ren.setClearColor(0x12151a, 1); ren.outputColorSpace = THREE.SRGBColorSpace;
  const cam = new THREE.OrthographicCamera(-larguraCm / 2, larguraCm / 2, alturaCm / 2, -alturaCm / 2, 1, 5000);
  cam.position.set((x0 + x1) / 2, corte + 1000, (y0 + y1) / 2);
  cam.up.set(...[[0, 0, -1], [-1, 0, 0], [0, 0, 1], [1, 0, 0]][k]);
  cam.lookAt((x0 + x1) / 2, 0, (y0 + y1) / 2);
  await new Promise((r) => { if (!pendentes) setTimeout(r, 300); avisar = r; setTimeout(r, 15000); }); // espera as texturas
  ren.render(cena, cam);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  ren.dispose();
  for (const u of urls.values()) URL.revokeObjectURL(u);
  return { blob, largura: W, altura: H, caixa: [x0, y0, x1, y1], pecas: feitos };
}

/*
  Máscara do piso (0.13.0): vista pela MESMA câmera da imagem 3D (robo.cam / sh3d.camera), diz onde o chão aparece.
  PNG com transparência: opaco = chão visível; transparente = escondido (parede, móvel, embaixo de mesa) ou fora da casa.
  O card usa como mask-image nas camadas do 3D (rota, área, cômodos, robô): nada é desenhado por cima das paredes.

  gerarMascaraPiso(arquivos, { cam, W, H, escala, folga }) → { blob (PNG), largura, altura, pecas }
    cam: { x, y, z, yaw, pitch, fov } (fov horizontal, como o Sweet Home); W, H: tamanho da imagem 3D; escala: 0.5 = metade
*/
// altura padrão de um robô aspirador (cm): móvel com a base acima disso não esconde o piso (GEO-001)
export const FOLGA_ROBO = 10;

export function cameraDoRender(cam, W, H) {
  // mesma conta do coHouseProjetar do card: câmera olha para -Z, X para a direita, Y para cima (eixos do three)
  const a = -cam.yaw + Math.PI, cy = Math.cos(-a), sy = Math.sin(-a), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const f = (W / 2) / Math.tan(cam.fov / 2);
  const cx = [cy, 0, sy], z1 = [-sy, 0, cy];
  const cyv = [-sp * z1[0], cp, -sp * z1[2]];                  // cp*[0,1,0] - sp*z1
  const czv = [cp * z1[0], sp, cp * z1[2]];                    // sp*[0,1,0] + cp*z1
  const c = new THREE.PerspectiveCamera((2 * Math.atan(H / (2 * f)) * 180) / Math.PI, W / H, 5, 100000);
  c.matrixAutoUpdate = false;
  c.matrix.set(cx[0], cyv[0], czv[0], cam.x,
               cx[1], cyv[1], czv[1], cam.z,
               cx[2], cyv[2], czv[2], cam.y,
               0, 0, 0, 1);
  c.updateMatrixWorld(true);
  return c;
}

export async function gerarMascaraPiso(arquivos, op = {}) {
  const cam = op.cam, Wi = Number(op.W) || 2560, Hi = Number(op.H) || 1280, esc = Number(op.escala) || 0.5;
  const folga = Number.isFinite(Number(op.folga)) && Number(op.folga) > 0 ? Number(op.folga) : FOLGA_ROBO;
  if (!cam) throw new Error("Falta a câmera do render.");
  if (!arquivos["Home.xml"]) throw new Error("O projeto não tem o Home.xml.");
  const doc = new DOMParser().parseFromString(texto(arquivos["Home.xml"]), "application/xml");
  const num = (el, a, d = 0) => { const v = parseFloat(el.getAttribute(a)); return Number.isFinite(v) ? v : d; };
  const cena = new THREE.Scene();
  // ocultadores: só profundidade (não pintam nada); o piso desenha depois e some onde eles estão na frente
  const oculta = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const piso = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const comOcultador = (obj) => { obj.renderOrder = -1; obj.traverse((o) => { if (o.isMesh) { o.material = oculta; o.renderOrder = -1; } }); return obj; };

  // casa com andares (níveis do Sweet Home): só o andar do robô — o pedido em op.nivel, ou o mais baixo que tem cômodos
  const niveis = [...doc.getElementsByTagName("level")].map((l) => ({ id: l.getAttribute("id"), nome: l.getAttribute("name"), z: num(l, "elevation") }));
  const nivelDe = (el) => { for (let e = el; e && e.getAttribute; e = e.parentNode) { const n = e.getAttribute("level"); if (n) return n; } return null; };
  let nivel = null;
  if (niveis.length) {
    const comSala = new Set([...doc.getElementsByTagName("room")].map(nivelDe));
    const cand = niveis.filter((n) => comSala.has(n.id)).sort((a, b) => a.z - b.z);
    nivel = niveis.find((n) => n.id === op.nivel || n.nome === op.nivel) || cand[0] || niveis.slice().sort((a, b) => a.z - b.z)[0];
  }
  const doAndar = (el) => !nivel || (nivelDe(el) || nivel.id) === nivel.id;
  const zChao = nivel ? nivel.z : 0; // altura do chão do andar

  const salas = []; // 1.0.6: cada piso com o nome do cômodo (máscara por cômodo)
  for (const r of doc.getElementsByTagName("room")) {
    if (r.getAttribute("floorVisible") === "false" || !doAndar(r)) continue;
    const pts = [...r.getElementsByTagName("point")].map((p) => new THREE.Vector2(num(p, "x"), num(p, "y")));
    if (pts.length < 3) continue;
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    geo.rotateX(Math.PI / 2); geo.translate(0, zChao, 0);
    const m = new THREE.Mesh(geo, piso); m.renderOrder = 1;
    cena.add(m);
    salas.push({ m, nome: r.getAttribute("name") || "" });
  }
  const altPadrao = num(doc.documentElement, "wallHeight", 250);
  // portas e janelas recortam a parede, como no Sweet Home: pelo vão da porta dá para ver o chão do outro lado
  const vaos = [...doc.getElementsByTagName("doorOrWindow")].filter((d) => d.getAttribute("visible") !== "false" && doAndar(d))
    .map((d) => ({ x: num(d, "x"), y: num(d, "y"), w: num(d, "width"), p: num(d, "depth"), z0: num(d, "elevation"), z1: num(d, "elevation") + num(d, "height") }));
  const bloco = (xa, ya, xb, yb, t, z0, z1) => { // pedaço de parede de xa,ya a xb,yb, da altura z0 a z1
    if (z1 - z0 < 0.5 || Math.hypot(xb - xa, yb - ya) < 0.5) return;
    const dx = xb - xa, dy = yb - ya, l = Math.hypot(dx, dy), nx = (-dy / l) * t / 2, ny = (dx / l) * t / 2;
    const forma = new THREE.Shape([new THREE.Vector2(xa + nx, ya + ny), new THREE.Vector2(xb + nx, yb + ny), new THREE.Vector2(xb - nx, yb - ny), new THREE.Vector2(xa - nx, ya - ny)]);
    const geo = new THREE.ExtrudeGeometry(forma, { depth: z1 - z0, bevelEnabled: false });
    geo.rotateX(Math.PI / 2); geo.translate(0, zChao + z1, 0); // da altura z0 a z1 (acima do chão do andar)
    cena.add(comOcultador(new THREE.Mesh(geo, oculta)));
  };
  const trecho = (xa, ya, xb, yb, t, h) => { // parede reta com os vãos das portas/janelas que caem nela
    const l = Math.hypot(xb - xa, yb - ya) || 1, ux = (xb - xa) / l, uy = (yb - ya) / l;
    const ponto = (s) => [xa + ux * s, ya + uy * s];
    const meus = vaos.map((v) => ({ ...v, s: (v.x - xa) * ux + (v.y - ya) * uy, d: Math.abs(-(v.x - xa) * uy + (v.y - ya) * ux) }))
      .filter((v) => v.d <= t / 2 + v.p / 2 + 2 && v.s > -v.w / 2 && v.s < l + v.w / 2)
      .map((v) => ({ a: Math.max(0, v.s - v.w / 2), b: Math.min(l, v.s + v.w / 2), z0: v.z0, z1: Math.min(h, v.z1) })).sort((p, q) => p.a - q.a);
    let s0 = 0;
    for (const v of meus) {
      if (v.a > s0) bloco(...ponto(s0), ...ponto(v.a), t, 0, h);          // parede cheia até o vão
      bloco(...ponto(v.a), ...ponto(v.b), t, 0, Math.max(0, v.z0));        // embaixo do vão (janela)
      bloco(...ponto(v.a), ...ponto(v.b), t, v.z1, h);                     // em cima do vão
      s0 = Math.max(s0, v.b);
    }
    if (s0 < l) bloco(...ponto(s0), ...ponto(l), t, 0, h);
  };
  for (const w of doc.getElementsByTagName("wall")) {
    if (!doAndar(w)) continue;
    const xa = num(w, "xStart"), ya = num(w, "yStart"), xb = num(w, "xEnd"), yb = num(w, "yEnd"), t = Math.max(1, num(w, "thickness", 10));
    const h = Math.max(num(w, "height", altPadrao), num(w, "heightAtEnd", 0)); // meia-parede inclinada: a ponta mais alta
    const arco = num(w, "arcExtent", 0);
    if (Math.abs(arco) < 1e-3) { trecho(xa, ya, xb, yb, t, h); continue; }
    // parede curva: centro do arco pela corda e pelo ângulo; vira trechos retos de ~10°
    const mx = (xa + xb) / 2, my = (ya + yb) / 2, corda = Math.hypot(xb - xa, yb - ya) || 1, r = corda / 2 / Math.sin(Math.abs(arco) / 2);
    const dist = Math.sqrt(Math.max(0, r * r - (corda / 2) ** 2)) * (arco > 0 ? 1 : -1);
    const cx = mx + (-(yb - ya) / corda) * dist, cy = my + ((xb - xa) / corda) * dist;
    const a0 = Math.atan2(ya - cy, xa - cx), n = Math.max(2, Math.ceil(Math.abs(arco) / (Math.PI / 18)));
    // sentido do giro: o que chega no fim da parede
    const giro = [arco, -arco].sort((p, q) => Math.hypot(cx + r * Math.cos(a0 + p) - xb, cy + r * Math.sin(a0 + p) - yb)
      - Math.hypot(cx + r * Math.cos(a0 + q) - xb, cy + r * Math.sin(a0 + q) - yb))[0];
    let ant = [xa, ya];
    for (let i = 1; i <= n; i++) {
      const a = a0 + (giro * i) / n, pt = i === n ? [xb, yb] : [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      trecho(ant[0], ant[1], pt[0], pt[1], t, h);
      ant = pt;
    }
  }
  // móveis: um bloco sólido do tamanho de cada um (largura × profundidade × altura, na posição e no giro do projeto).
  // Não usa o modelo 3D: modelos baixados da internet têm buracos e partes soltas (porta da geladeira, tampo oco, pés),
  // e por eles o chão "vazaria". GEO-001 (15/12/2026: verde só onde o chão aparece na imagem): TODO móvel esconde o
  // chão que ele cobre na imagem. Apoiado no chão (base abaixo da altura do robô, op.folga): bloco do chão até o topo
  // (o robô não entra embaixo). Suspenso (rack, bancada, painel, armário): bloco na altura real dele; o chão que se vê
  // pela fresta embaixo continua verde, o que fica atrás ou embaixo dele na imagem, não.
  let feitos = 0;
  // portas (até o chão) não entram: o vão já foi recortado na parede e dá para ver por ele, como na foto;
  // janelas (acima do chão) continuam escondendo (vidro e caixilho)
  // escondido = a peça ou um grupo em volta dela (o Sweet Home pode esconder só o grupo)
  const escondido = (el) => { for (let e = el; e && e.getAttribute; e = e.parentNode) if (e.getAttribute("visible") === "false") return true; return false; };
  // Natal (1.0.6): op.semNatal = sem os móveis com "natal" no nome (a peça ou o grupo dela): a máscara de fora de época
  const decIds = Array.isArray(op.decoracao) ? new Set(op.decoracao) : null; // ids escolhidos no editor; sem a lista, o nome
  const ehNatal = (el) => { for (let e = el; e && e.getAttribute; e = e.parentNode) if (decIds ? decIds.has(e.getAttribute("id")) : /natal/i.test(e.getAttribute("name") || "")) return true; return false; };
  let natais = 0;
  for (const p of doc.querySelectorAll("pieceOfFurniture, doorOrWindow")) {
    if (escondido(p)) continue;
    if (ehNatal(p)) { natais++; if (op.semNatal) continue; }
    if (p.tagName === "doorOrWindow" && num(p, "elevation") < 5) continue;
    if (!doAndar(p)) continue;
    const elev = num(p, "elevation"), w = num(p, "width"), d = num(p, "depth"), h = num(p, "height");
    if (h <= 0 || w <= 0 || d <= 0) continue;
    if (elev >= 200) continue; // janela alta, no teto
    if (elev + h < 8) continue; // tapete e afins: o robô passa por cima, não esconde o chão
    const base = p.tagName === "pieceOfFurniture" && elev < folga ? 0 : elev, alt = elev + h - base; // apoiado: desde o chão
    const geo = new THREE.BoxGeometry(w, alt, d);
    const m = new THREE.Mesh(geo, oculta);
    m.position.set(num(p, "x"), zChao + base + alt / 2, num(p, "y"));
    m.rotation.y = -num(p, "angle");
    cena.add(comOcultador(m));
    feitos++;
  }
  const W = Math.round(Wi * esc), H = Math.round(Hi * esc);
  const canvas = document.createElement("canvas");
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  ren.setPixelRatio(1); ren.setSize(W, H, false); ren.setClearColor(0x000000, 0);
  ren.sortObjects = true;
  ren.render(cena, cameraDoRender(cam, Wi, Hi));
  // fecha as frestas finas entre móveis e paredes e apaga manchinhas soltas (senão o verde "vaza" desenhando os contornos):
  // encolhe 2 px e volta 1 px (o chão visível fica 1 px menor; o que tinha menos de ~4 px de largura some)
  const c2 = document.createElement("canvas"); c2.width = W; c2.height = H;
  const g2 = c2.getContext("2d"); g2.drawImage(canvas, 0, 0);
  const img = g2.getImageData(0, 0, W, H);
  let a0 = new Uint8ClampedArray(W * H);
  for (let i = 0; i < W * H; i++) a0[i] = img.data[4 * i + 3];
  const passo = (src, pegaMenor) => {
    const out = new Uint8ClampedArray(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let m = pegaMenor ? 255 : 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        const v = xx < 0 || yy < 0 || xx >= W || yy >= H ? 0 : src[yy * W + xx];
        if (pegaMenor ? v < m : v > m) m = v;
      }
      out[y * W + x] = m;
    }
    return out;
  };
  a0 = passo(passo(passo(a0, true), true), false);
  for (let i = 0; i < W * H; i++) { img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = 255; img.data[4 * i + 3] = a0[i]; }
  g2.putImageData(img, 0, 0);
  const blob = await new Promise((r) => c2.toBlob(r, "image/png"));
  ren.dispose();
  // 1.0.6: máscara POR CÔMODO, pela mesma câmera e os mesmos ocultadores. Cada piso pinta o número dele (1, 2, 3…) no
  // vermelho, ×10 (Mascara_Comodos.png; nomes na ordem em comodosNomes). Na perspectiva, o chão de um cômodo atrás de
  // uma parede some e aparece o do cômodo da frente: com o número, o verde da limpeza acende só o chão DAQUELE cômodo.
  let comodosBlob = null;
  const comNome = salas.filter((s) => s.nome);
  if (comNome.length && comNome.length <= 25) {
    const cv = document.createElement("canvas");
    const r2 = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: true, preserveDrawingBuffer: true });
    r2.setPixelRatio(1); r2.setSize(W, H, false); r2.setClearColor(0x000000, 0); r2.outputColorSpace = THREE.LinearSRGBColorSpace;
    r2.sortObjects = true;
    salas.forEach((s) => { const i = comNome.indexOf(s); s.m.material = i < 0 ? oculta : new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: new THREE.Color().setRGB(((i + 1) * 10) / 255, 0, 0, THREE.LinearSRGBColorSpace) }); });
    r2.render(cena, cameraDoRender(cam, Wi, Hi));
    const c3 = document.createElement("canvas"); c3.width = W; c3.height = H;
    const g3 = c3.getContext("2d"); g3.drawImage(cv, 0, 0);
    const im3 = g3.getImageData(0, 0, W, H);
    for (let i = 0; i < W * H; i++) { // só onde a máscara limpa tem chão (as mesmas frestas fechadas)
      const n = a0[i] > 0 && im3.data[4 * i + 3] > 0 ? Math.round(im3.data[4 * i] / 10) : 0;
      im3.data[4 * i] = n * 10; im3.data[4 * i + 1] = im3.data[4 * i + 2] = 0; im3.data[4 * i + 3] = n ? 255 : 0;
    }
    g3.putImageData(im3, 0, 0);
    comodosBlob = await new Promise((r) => c3.toBlob(r, "image/png"));
    r2.dispose();
  }
  return { blob, largura: W, altura: H, pecas: feitos, nivel: nivel?.nome || null, comodosBlob, comodosNomes: comNome.map((s) => s.nome), natais };
}
