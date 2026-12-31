/* Co-House: brilho dos aparelhos (29/12/2026).
   Um aparelho ligado acende uma luz colorida no lugar dele, desenhada pela própria planta (sem render), com a mesma câmera
   do render e as mesmas paredes, portas e móveis do .sh3d: a luz para no primeiro móvel ou parede que encontra e porta
   fechada a barra. Dois jeitos:
     ar    = jato: sai da frente do aparelho, inclinado para baixo, e enfraquece com a distância (a cor segue o modo do ar)
     ponto = brilho em volta (tomada, aparelho pequeno): perto dele, na cor escolhida
   Configuração: sh3d.brilhos = [{ id, nome, entidade, tipo: "ar" | "ponto", ponto: [x, y, z], n: [nx, ny, nz] (a face de
   onde sai), incl (graus para baixo), alcance (cm), forca (0 a 1), cor: [r, g, b] }] */
import { camera, primeiroPonto, ocultadores, naFolha } from "./co-house-cortinas.js?v=63";

export const CORES = { cool: [70, 165, 255], heat: [255, 135, 55], dry: [110, 225, 205], fan_only: [215, 228, 255], heat_cool: [175, 135, 255], auto: [175, 135, 255] };
export const COR_PONTO = [120, 240, 170];
export const PRONTAS = [["Azul", [70, 165, 255]], ["Laranja", [255, 135, 55]], ["Verde", [120, 240, 170]], ["Branco", [235, 240, 255]], ["Roxo", [175, 135, 255]], ["Vermelho", [255, 80, 80]], ["Amarelo", [255, 210, 80]]];
export const LARG = 640; // pontos na largura da imagem (o desfoque esconde a grade)
const APAGADO = /^(off|unavailable|unknown|closed|idle|standby|paused|0)$/;
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((k) => k / l); };
export const alcanceDe = (b) => b.alcance || (b.tipo === "ar" ? 380 : 110);

// Onde o dedo tocou (fx, fy: 0 a 1 da imagem): o ponto da casa que aparece ali e a face dele (parede, chão, teto ou móvel)
export function lugarNaImagem(sh, fx, fy, W, H) {
  const c = camera(sh.camera, W, H), C = [sh.camera.x, sh.camera.y, sh.camera.z], acha = primeiroPonto(sh, []), px = fx * W, py = fy * H;
  const Q = acha(C, c.raio(px, py));
  if (!Q) return null;
  const A = acha(C, c.raio(px + 1.5, py)), B = acha(C, c.raio(px, py + 1.5));
  let n = null;
  if (A && B && Math.hypot(A[0] - Q[0], A[1] - Q[1], A[2] - Q[2]) < 15 && Math.hypot(B[0] - Q[0], B[1] - Q[1], B[2] - Q[2]) < 15) {
    const u = [A[0] - Q[0], A[1] - Q[1], A[2] - Q[2]], v = [B[0] - Q[0], B[1] - Q[1], B[2] - Q[2]];
    n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    if (n[0] * (C[0] - Q[0]) + n[1] * (C[1] - Q[1]) + n[2] * (C[2] - Q[2]) < 0) n = n.map((k) => -k); // virada para quem olha
  }
  if (!n) n = unit([C[0] - Q[0], C[1] - Q[1], 0]);
  n = Math.abs(n[2]) > 0.6 ? [0, 0, Math.sign(n[2])] : unit([n[0], n[1], 0]); // parede (de pé) ou chão/teto (deitada)
  return { ponto: Q.map((k) => Math.round(k * 10) / 10), n: n.map((k) => Math.round(k * 1000) / 1000) };
}
// A parede mais perto de (x, y): a direção de fora dela (n, deitada), a espessura e o ponto no meio dela
export function paredePerto(sh, x, y) {
  let m = null;
  for (const [xa, ya, xb, yb, h, t] of sh.paredes || []) {
    const l = Math.hypot(xb - xa, yb - ya) || 1, u = [(xb - xa) / l, (yb - ya) / l], s = Math.max(0, Math.min(l, (x - xa) * u[0] + (y - ya) * u[1])), px = xa + u[0] * s, py = ya + u[1] * s, d = Math.hypot(x - px, y - py);
    if (d <= (t || 10) / 2 + 12 && (!m || d < m.d)) m = { d, n: [-u[1], u[0], 0], t: t || 10, h, meio: [px, py] };
  }
  return m;
}
// Tocou no topo da parede (vista de cima não mostra a face de trás): fica na face do lado de quem olha, na altura do ar
export function naParede(sh, l, z = 225) {
  const w = paredePerto(sh, l.ponto[0], l.ponto[1]);
  if (!w) return null;
  const C = [sh.camera.x, sh.camera.y], k = (C[0] - w.meio[0]) * w.n[0] + (C[1] - w.meio[1]) * w.n[1] >= 0 ? 1 : -1;
  return { ponto: [w.meio[0] + w.n[0] * k * (w.t / 2), w.meio[1] + w.n[1] * k * (w.t / 2), Math.min(z, w.h - 15)].map((v) => Math.round(v * 10) / 10), n: [w.n[0] * k, w.n[1] * k, 0].map((v) => Math.round(v * 1000) / 1000) };
}
// Para o outro lado da parede (ou só vira, se não estiver numa)
export function virar(sh, b) {
  const n = b.n || [0, 1, 0], w = Math.abs(n[2]) < 0.5 && paredePerto(sh, b.ponto[0] - n[0] * 3, b.ponto[1] - n[1] * 3), t = w ? w.t : 0;
  return { ponto: [b.ponto[0] - n[0] * t, b.ponto[1] - n[1] * t, b.ponto[2]].map((v) => Math.round(v * 10) / 10), n: n.map((v) => -v) };
}
export const naTela = (sh, W, H, p) => camera(sh.camera, W, H).ponto(...p);

// Quanto cada ponto da imagem recebe (0 a 1), já com a sombra. abertas: as portas (de sh.portas) abertas agora.
// aosPoucos devolve um passo por linha da imagem (quem chama decide quanto fazer de cada vez, para não travar a tela)
export function mapa(sh, b, W, H, abertas) { const g = aosPoucos(sh, b, W, H, abertas); let r; while (!(r = g.next()).done); return r.value; }
export function* aosPoucos(sh, b, W, H, abertas = new Set()) {
  const c = camera(sh.camera, W, H), C = [sh.camera.x, sh.camera.y, sh.camera.z], acha = primeiroPonto(sh, [...abertas]);
  const livre = ocultadores({ ...sh, portas: (sh.portas || []).filter((p) => !/porta|door/i.test(p.nome || "") || abertas.has(p)) }); // porta fechada é parede
  const n = b.n || [0, 1, 0], S = [b.ponto[0] + n[0] * 4, b.ponto[1] + n[1] * 4, b.ponto[2] + n[2] * 4], R = alcanceDe(b), ar = b.tipo === "ar";
  const hz = Math.hypot(n[0], n[1]), q = ((b.incl ?? 25) * Math.PI) / 180, jato = hz > 0.3 ? [(n[0] / hz) * Math.cos(q), (n[1] / hz) * Math.cos(q), -Math.sin(q)] : [0, 0, -1];
  const cantos = []; for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) cantos.push(c.ponto(S[0] + dx * R, S[1] + dy * R, Math.max(0, S[2] + dz * R)));
  const x0 = Math.max(0, Math.floor(Math.min(...cantos.map((p) => p[0])))), x1 = Math.min(W, Math.ceil(Math.max(...cantos.map((p) => p[0]))));
  const y0 = Math.max(0, Math.floor(Math.min(...cantos.map((p) => p[1])))), y1 = Math.min(H, Math.ceil(Math.max(...cantos.map((p) => p[1]))));
  const a = new Float32Array(W * H);
  for (let j = y0; j < y1; j++, yield) for (let k = x0; k < x1; k++) {
    const Q = acha(C, c.raio(k + 0.5, j + 0.5));
    if (!Q) continue;
    const v = [Q[0] - S[0], Q[1] - S[1], Q[2] - S[2]], r = Math.hypot(...v);
    if (r > R || r < 0.5) continue;
    let w;
    if (ar) { const cos = (v[0] * jato[0] + v[1] * jato[1] + v[2] * jato[2]) / r, cone = Math.max(0, (cos - 0.25) / 0.75) ** 1.6; w = Math.max(cone * Math.exp(-3 * (r / R) ** 2), 0.85 * Math.exp(-((r / 38) ** 2))); }
    else { const f = (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) / r; w = f < -0.15 ? 0 : (0.45 + 0.55 * Math.max(0, f)) * Math.exp(-3 * (r / R) ** 2); }
    if (w < 0.015) continue;
    a[j * W + k] = w * livre([Q[0] - (v[0] / r) * 2, Q[1] - (v[1] / r) * 2, Q[2] - (v[2] / r) * 2], S);
  }
  return a;
}

/* ---------- brilho guardado como imagem (29/12/2026) ----------
   Calcular um brilho leva de 1 a 3 s. O editor calcula ao salvar e guarda em sh3d.brilhos_mapas = { chave: { x, y, w, h, img } }
   (só o pedaço aceso, em tons de cinza, 1 ponto por ponto do mapa). A chave é o resumo de tudo o que muda o desenho: lugar,
   jeito, câmera, paredes, móveis, vãos e as portas abertas ali perto. Chave que não bate = imagem velha: o card calcula, aos
   pedaços, sem travar a tela. */
const resumo = (t) => { let a = 5381, b = 52711; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const casas = new WeakMap();
const daCasa = (sh) => { let r = casas.get(sh); if (!r) casas.set(sh, r = resumo(JSON.stringify([sh.camera, sh.paredes, (sh.portas || []).map((p) => [p.nome, p.x, p.y, p.largura, p.angulo, p.elevacao, p.altura]), (sh.moveis || []).map((m) => [m.x, m.y, m.w, m.d, m.h, m.elev, m.ang, m.relevo?.z])]))); return r; };
// só porta ao alcance do brilho muda o desenho dele
const aoAlcance = (sh, b, abertas) => new Set((sh.portas || []).filter((p) => abertas.has(p) && Math.hypot(p.x - b.ponto[0], p.y - b.ponto[1]) < alcanceDe(b) + p.largura / 2));
export const chaveDe = (sh, b, W, H, abertas = new Set()) => { const v = aoAlcance(sh, b, abertas); return resumo(JSON.stringify([daCasa(sh), geo(b), W, H, sh.portas?.map((p, i) => (v.has(p) ? i : "")).join()])); };
const folego = () => new Promise((r) => setTimeout(r));
// Calcula sem travar: 10 ms de cada vez. vale() falso = ninguém quer mais, para no meio (devolve null)
export async function semTravar(sh, b, W, H, abertas, vale = () => true) {
  const g = aosPoucos(sh, b, W, H, aoAlcance(sh, b, abertas));
  for (;;) {
    const ate = performance.now() + 10; let r;
    do r = g.next(); while (!r.done && performance.now() < ate);
    if (r.done) return r.value;
    await folego();
    if (!vale()) return null;
  }
}
export function emImagem(a, W, H) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < a.length; i++) if (a[i] > 0.002) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { x: 0, y: 0, w: 0, h: 0 };
  const w = x1 - x0 + 1, h = y1 - y0 + 1, t = document.createElement("canvas"); t.width = w; t.height = h;
  const g = t.getContext("2d"), im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = 4 * (y * w + x); im.data[o] = im.data[o + 1] = im.data[o + 2] = Math.min(255, Math.round(a[(y + y0) * W + x + x0] * 255)); im.data[o + 3] = 255; }
  g.putImageData(im, 0, 0);
  return { x: x0, y: y0, w, h, img: t.toDataURL("image/png") };
}
export async function daImagem(m, W, H) {
  const a = new Float32Array(W * H);
  if (!m.img) return a;
  if (m.x + m.w > W || m.y + m.h > H) throw new Error("tamanho diferente");
  const f = new Image(); f.src = m.img; await f.decode();
  const t = document.createElement("canvas"); t.width = m.w; t.height = m.h;
  const g = t.getContext("2d", { willReadFrequently: true }); g.drawImage(f, 0, 0);
  const d = g.getImageData(0, 0, m.w, m.h).data;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) a[(y + m.y) * W + x + m.x] = d[4 * (y * m.w + x)] / 255;
  return a;
}
// Ao salvar: as imagens de todos os brilhos com aparelho. ab(def): { parada, tem, ate } da abertura; vaoDe(def): a porta dela.
// Casa como fica parada (porta com aparelho conta fechada); brilho preso numa folha com aparelho ganha também a de aberta
export async function guardar(sh, W, H, defs, ab, vaoDe) {
  const out = {}, velhas = sh.brilhos_mapas || {};
  const cena = async (b0, abre) => {
    const aberto = (def) => { const q = ab(def); return !q ? 0 : ((q.tem ? (def.id === abre ? 100 : 0) : q.parada) * q.ate) / 10000; };
    const abertas = new Set(defs.filter((d) => /^porta|^portao/.test(d.tipo) && aberto(d) > 0.03).map(vaoDe).filter(Boolean)), b = onde(b0, defs, aberto), k = chaveDe(sh, b, W, H, abertas);
    out[k] = out[k] || velhas[k] || emImagem(await semTravar(sh, b, W, H, abertas), W, H);
  };
  for (const b of sh.brilhos || []) {
    if (!b.ponto || !b.entidade) continue;
    await cena(b);
    const d = b.preso && defs.find((q) => q.id === b.preso.ab);
    if (d && ab(d)?.tem) await cena(b, d.id);
  }
  return out;
}

// Cor agora (null = apagado). st: o estado da entidade; ver: o que o editor pede para mostrar ("cool", "heat", "off", "on")
export function corDe(b, st, ver) {
  const s = String(ver ?? st?.state ?? "on");
  if (APAGADO.test(s)) return null;
  if (b.cor) return b.cor; // cor escolhida vale por cima do modo
  if (b.tipo === "ar" || String(b.entidade || "").startsWith("climate.")) return CORES[s] || (b.tipo === "ar" ? CORES.cool : COR_PONTO);
  return b.cor || COR_PONTO;
}
export function pintar(tela, a, cor, forca = 0.9) {
  const g = tela.getContext("2d"), img = g.createImageData(tela.width, tela.height), k = 250 * forca;
  for (let i = 0; i < a.length; i++) { const v = a[i]; if (!v) continue; img.data[4 * i] = cor[0]; img.data[4 * i + 1] = cor[1]; img.data[4 * i + 2] = cor[2]; img.data[4 * i + 3] = Math.min(255, v * k); }
  g.putImageData(img, 0, 0);
}
export function novaTela(W, H) {
  const tela = document.createElement("canvas"); tela.width = W; tela.height = H; tela.className = "co-brilho";
  tela.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:screen;filter:blur(3px);transition:opacity .8s";
  tela.animate([{ filter: "blur(3px) brightness(.8)" }, { filter: "blur(3px) brightness(1.15)" }, { filter: "blur(3px) brightness(.8)" }], { duration: 3600, iterations: Infinity }); // respira devagar
  return tela;
}
const geo = (b) => [b.ponto, b.n, b.tipo, b.incl, b.alcance];
// Preso numa folha (porta, janela, portão): onde está agora. defs: as aberturas prontas (listaDe); aberto(def): 0 a 1
export function onde(b, defs, aberto) {
  if (!b.preso) return b;
  const def = defs.find((d) => d.id === b.preso.ab), f = def && naFolha(def, b.preso.f, aberto(def));
  if (!f) return b;
  const r1 = (v) => Math.round(v * 10) / 10, n = f.dir(b.preso.d), l = Math.hypot(...n) || 1;
  return { ...b, ponto: f.casa(b.preso.p).map(r1), n: n.map((k) => Math.round((k / l) * 1000) / 1000) };
}
// Prender (ou não) na folha que está embaixo do ponto: devolve { ab, f, p, d } ou null
export function prenderEm(b, defs, aberto, folgaCm = 6) {
  for (const def of defs) for (let i = 0; i < (def.folhas || []).length; i++) {
    const fo = def.folhas[i];
    if (!(fo.eixo !== undefined || fo.corre || fo.topo || fo.pilha !== undefined || fo.dobra !== undefined || fo.sobe)) continue; // só folha que se move
    const f = naFolha(def, i, aberto(def)), p = f && f.folha(b.ponto), c = f?.caixa;
    if (p && p[0] >= -folgaCm && p[0] <= c.w + folgaCm && p[1] >= -folgaCm - 12 && p[1] <= c.e + folgaCm + 12 && p[2] >= -folgaCm && p[2] <= c.h + folgaCm) return { ab: def.id, f: i, p: p.map((v) => Math.round(v * 10) / 10), d: f.folhaDir(b.n || [0, 1, 0]).map((v) => Math.round(v * 1000) / 1000) };
  }
  return null;
}

// O cômodo que o brilho ilumina: o que está logo à frente da face dele
export const comodoDe = (sh, b) => { const n = b.n || [0, 1, 0], x = b.ponto[0] + n[0] * 20, y = b.ponto[1] + n[1] * 20; return (sh.comodos || []).find(({ pontos: q }) => { let d = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) d = !d; return d; })?.nome || ""; };

export class CoBrilho {
  constructor(card) { this.card = card; this.telas = new Map(); this.prontos = new Map(); this.fila = []; this.desde = Date.now(); }
  fechar() { this.fila = []; for (const t of this.telas.values()) t.tela.remove(); this.telas.clear(); }
  // portas abertas agora: as do Co-House (com a posição do desenho); sem item, a porta conta fechada
  _abertas() { return new Set((this.card._cortinas?.itens || []).filter((it) => /^porta|^portao/.test(it.def.tipo) && it.jan?.p && (it.pos?.[0] || 0) > 3).map((it) => it.jan.p)); }
  ligar() {
    const sh = this.card._config?.sh3d, cena = this.card.shadowRoot?.querySelector(".floorplan-scene"), foto = this.card.shadowRoot?.querySelector(".base-image");
    if (!sh?.camera || !cena || !foto?.naturalWidth) { if (foto && !foto.naturalWidth) foto.addEventListener("load", () => this.ligar(), { once: true }); return; }
    const W = LARG, H = Math.round((LARG * foto.naturalHeight) / foto.naturalWidth), ab = this._abertas(), vistos = new Set();
    const itens = this.card._cortinas?.itens || [];
    if (!itens.length && sh.aberturas?.length && Date.now() - this.desde < 4000) { clearTimeout(this.espera); this.espera = setTimeout(() => this.ligar(), 500); return; } // as portas ainda não chegaram: não calcular à toa
    this.fila = [];
    let acesas = null;
    const defs = itens.map((it) => it.def), aberto = (def) => (itens.find((it) => it.def === def)?.pos?.[0] || 0) / 100;
    for (const b0 of sh.brilhos || []) {
      if (!b0?.ponto) continue;
      const b = onde(b0, defs, aberto), cor = corDe(b, this.card._hass?.states?.[b.entidade], b.entidade ? undefined : "off"), chave = chaveDe(sh, b, W, H, ab); // preso numa folha: anda com ela
      vistos.add(b.id);
      let t = this.telas.get(b.id);
      if (!t || t.chave !== chave) {
        const a = this.prontos.get(chave);
        if (!a && cor) this.fila.push({ sh, b, W, H, ab, chave }); // apagado não precisa de desenho
        if (a) { t?.tela.remove(); t = { tela: novaTela(W, H), a, chave, pinta: "" }; this.telas.set(b.id, t); }
        else if (!t) continue; // enquanto o novo não fica pronto, o de antes continua
      }
      const claro = b.suave && (acesas = acesas || new Set((this.card._cortinas?._acesas?.() || []).flatMap((a) => a.comodos || []))).has(comodoDe(sh, b)), forca = (b.forca ?? 0.9) * (claro ? 0.5 : 1), pinta = JSON.stringify([cor, forca]); // suave: mais fraco com a luz do cômodo acesa
      if (cor && t.pinta !== pinta) { pintar(t.tela, t.a, cor, forca); t.pinta = pinta; }
      const luz = [...cena.querySelectorAll(".base-image, .light-layer, .rgb-layer, .light-dif, .co-cortina-luz, .co-cortina, .co-brilho")].filter((e) => e.parentNode === cena && e !== t.tela), ult = luz.pop();
      if (t.tela.parentNode !== cena) ult ? ult.after(t.tela) : cena.prepend(t.tela);
      t.tela.style.opacity = cor ? "1" : "0";
    }
    for (const [k, t] of this.telas) if (!vistos.has(k)) { t.tela.remove(); this.telas.delete(k); }
    if (this.fila.length) this._fazer();
  }
  // Um de cada vez: a imagem guardada, se servir; senão calcula aos pedaços
  async _fazer() {
    if (this.fazendo) return;
    this.fazendo = true;
    try {
      for (let q; (q = this.fila[0]);) {
        const m = q.sh.brilhos_mapas?.[q.chave];
        let a = m && await daImagem(m, q.W, q.H).catch(() => null);
        if (!a) a = await semTravar(q.sh, q.b, q.W, q.H, q.ab, () => this.fila.some((x) => x.chave === q.chave));
        this.fila = this.fila.filter((x) => x.chave !== q.chave);
        if (!a) continue;
        this.prontos.set(q.chave, a);
        if (this.prontos.size > 12) this.prontos.delete(this.prontos.keys().next().value);
        this.ligar();
      }
    } catch (e) { console.warn("Co-House: brilho", e); this.fila = []; }
    this.fazendo = false;
  }
}
