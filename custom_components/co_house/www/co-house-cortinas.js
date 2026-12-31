/*
  Co-House — desenha e movimenta o que cobre um vão (cortinas, persianas, portas, janelas e portões) e controla a luz que passa por ele.
  A lista de modelos e o reconhecimento do Sweet Home ficam em co-house-aberturas.js (formato de sh3d.aberturas lá).

  Nenhuma foto de cortina nem de folha de porta: tudo é desenhado aqui, pela MESMA câmera da imagem (sh3d.camera), em qualquer abertura de
  0 a 100%. Parede, vão de janela e móvel entre a câmera e o tecido escondem o pedaço certo (paredes, portas e moveis do
  .sh3d que a importação já guarda). Sem entidade = controle de teste, guardado só no navegador.
*/
import { MODELOS, ehCortina, ehRigida, ehVidro, abertura, comandos, noPoligono, ateOnde, ladosAbrem, informa, embutir, emoldurar, assentar, paredeDe, partesDe, abrirRelevo, ROLO } from "./co-house-aberturas.js?v=23";

const MOLDURA = 2; // folga da imagem em volta do tecido (px da planta)
const TRILHO = 2.5, CASSETE = 6, SOBE = (def) => MODELOS[def.tipo].eixo === "sobe"; // cm, cm e: recolhe para cima?
const CHAVE = "co_house_cortinas_teste";
const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const METALICA = (def) => (MODELOS[def.tipo].desenho || def.tipo) === "metalica";

function geometria(def) {
  const [x0, y0] = def.p0, [x1, y1] = def.p1, L = Math.hypot(x1 - x0, y1 - y0) || 1;
  const u = [(x1 - x0) / L, (y1 - y0) / L];
  const n = [-u[1], u[0]]; // para dentro do cômodo (esquerda → direita de quem olha a janela de dentro)
  return { L, u, n, mundo: (s, o) => [x0 + u[0] * s + n[0] * o, y0 + u[1] * s + n[1] * o] };
}

// Câmera do Sweet Home: ponto → pixel e pixel → direção do raio (a mesma conta do coHouseProjetar do card)
export function camera(cam, W, H) {
  const a = -cam.yaw + Math.PI, cy = Math.cos(-a), sy = Math.sin(-a), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const f = (W / 2) / Math.tan(cam.fov / 2);
  return {
    ponto(x, y, z) {
      const X = x - cam.x, Y = z - cam.z, Z = y - cam.y, x1 = cy * X + sy * Z, z1 = -sy * X + cy * Z;
      const y2 = cp * Y - sp * z1, z2 = sp * Y + cp * z1;
      return [W / 2 + f * x1 / -z2, H / 2 - f * y2 / -z2];
    },
    raio(px, py) { // [dx, dy, dz] nos eixos da casa (z = altura)
      const x1 = (px - W / 2) / f, y2 = -(py - H / 2) / f, z2 = -1;
      const Y = cp * y2 + sp * z2, z1 = -sp * y2 + cp * z2;
      return [cy * x1 - sy * z1, sy * x1 + cy * z1, Y];
    },
  };
}

/* ---------- desenho do tecido: em coordenadas da cortina (s = ao longo, o = para dentro do cômodo, z = altura) ---------- */
function quad(g, pts, cor) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.closePath(); g.fillStyle = cor; g.fill(); g.strokeStyle = cor; g.lineWidth = 0.6; g.stroke(); // fecha a emenda
}
const tinta = (c, k, t) => `rgb(${c.map((v, i) => Math.round(lim(v * k * t[i], 0, 255))).join(",")})`;

/* A luz em cima de cada peça é um tom [r, g, b] ao longo dela: luz.A(s) no lado do cômodo, luz.B(s) no outro lado.
   Vem da própria foto da luz (_luz): clareia o mesmo tanto que a parede ao lado clareou. */
const vezes = (v, k) => v.map((x) => x * k), somaV = (a, b, k) => a.map((x, i) => x + b[i] * k);
const passaram = (V, V0) => V.map((x, i) => Math.max(0, x - V0[i])); // só o que as luzes acrescentaram
function pincel(g, a, b, cor, V, L) { // de a (s = 0) a b (s = L)
  const t = [0, 0.25, 0.5, 0.75, 1].map((q) => [q, tinta(cor, 1, V(L * q))]);
  if (t.every((x) => x[1] === t[0][1]) || Math.hypot(a[0] - b[0], a[1] - b[1]) < 1) return t[2][1];
  const d = g.createLinearGradient(a[0], a[1], b[0], b[1]); t.forEach(([q, x]) => d.addColorStop(q, x));
  return d;
}

function caixa(g, P, s0, s1, o0, o1, z0, z1, cor, luz, frente) {
  const o = frente ? o1 : o0, V = frente ? luz.A : luz.B;
  if (o1 - o0 > 4) for (const s of [s0, s1]) quad(g, [P(s, o0, z0), P(s, o1, z0), P(s, o1, z1), P(s, o0, z1)], tinta(cor, 0.8, V(s))); // as pontas (a de trás fica coberta)
  quad(g, [P(s0, o0, z1), P(s1, o0, z1), P(s1, o1, z1), P(s0, o1, z1)], tinta(cor, 1, luz.T));
  quad(g, [P(s0, o, z0), P(s1, o, z0), P(s1, o, z1), P(s0, o, z1)], pincel(g, P(s0, o, z1), P(s1, o, z1), cor, (s) => V(s0 + s), s1 - s0));
}

// barra de baixo (z) e largura de cada lado (cm) naquela abertura
const barra = (def, aberto) => def.z0 + (def.z1 - def.z0) * aberto * (1 - MODELOS[def.tipo].recolhido);
const largura = (def, L, aberto, lado = -1) => { const v = ladosAbrem(def); return (L / MODELOS[def.tipo].lados.length) * (1 - ((1 - MODELOS[def.tipo].recolhido) * aberto * v[lado > 0 ? 1 : 0]) / Math.max(...v)); };

function pano(g, P, def, L, camada, aberto, luz, frente) {
  if (!SOBE(def) && def.z0 <= 2) def = { ...def, z0: 0 }; // cortina até o chão encosta no chão
  const pa = camada.passa || 0, V = (s) => (frente ? somaV(luz.A(s), passaram(luz.B(s), luz.B0), pa) : somaV(luz.B(s), passaram(luz.A(s), luz.A0), pa * 1.7)); // mais o que atravessa o tecido
  if (SOBE(def)) {
    const o = camada.o, topo = def.embutida ? def.z1 : def.z1 - (def.tipo === "rolo" || METALICA(def) ? (def.tipo === "rolo" ? ROLO / 2 : CASSETE - 1) : TRILHO), baixo = Math.min(def.tipo === "rolo" ? def.z1 - ROLO - 3 : topo - 1, barra(def, aberto)); // embutida: sai da caixa da janela
    const faixa = (za, zb, c, oa = o, ob = o) => quad(g, [P(0.8, ob, zb), P(L - 0.8, ob, zb), P(L - 0.8, oa, za), P(0.8, oa, za)], pincel(g, P(0, camada.o, zb), P(L, camada.o, zb), camada.cor, (s) => vezes(V(s), c), L));
    if (def.tipo === "rolo") faixa(baixo, topo, 1);
    else if (def.tipo === "romana") { // gomos de altura fixa que sobem dobrados
      const n = Math.max(3, Math.round((def.z1 - def.z0) / 26)), h = (topo - baixo) / n, bojo = 1 + 5 * aberto;
      for (let i = n - 1; i >= 0; i--) { const z = baixo + h * i; faixa(z, z + h * 0.45, 0.9, o + (frente ? bojo : -bojo), o + bojo * 0.6); faixa(z + h * 0.45, z + h, 1.03, o + bojo * 0.6, o); faixa(z, z + Math.min(1.2, h * 0.2), 0.72, o + bojo, o + bojo); }
    } else { // lâminas horizontais (metálica ou persiana comum): passo fixo na parte baixada; na comum, o resto junta embaixo
      const passo = METALICA(def) ? 5.5 : 4, pilha = METALICA(def) ? 0 : Math.max(1.5, (def.z1 - def.z0) * 0.1 * Math.min(1, aberto * 1.2));
      for (let z = topo; z > baixo + pilha; z -= passo) { const b = Math.max(baixo + pilha, z - passo); faixa(b, z, 1); faixa(b, Math.min(z, b + passo * 0.28), 0.76); }
      for (let z = baixo; z < baixo + pilha; z += 0.8) faixa(z, Math.min(baixo + pilha, z + 0.8), Math.round((z - baixo) / 0.8) % 2 ? 0.8 : 1);
    }
    if (def.tipo === "rolo") caixa(g, P, 0, L, o - 0.9, o + 0.9, baixo - 0.2, baixo + 3.8, [246, 249, 252], luz, frente); // a barra do peso: larga e branca
    else if (def.tipo !== "romana") caixa(g, P, 0.3, L - 0.3, o - 0.5, o + 0.5, baixo - 0.2, baixo + 1.6, METALICA(def) ? camada.cor : [243, 246, 248], luz, frente);
    return;
  }
  const lados = MODELOS[def.tipo].lados, cheio = L / lados.length;
  if (def.tipo === "vertical") {
    const n = Math.max(4, Math.round(L / 9)), w = largura(def, L, aberto) / n, dir = lados[0] > 0;
    for (let i = 0; i < n; i++) { const a = dir ? L - w * (i + 1) : w * i; for (const [x, y, c] of [[0, 0.86, 1], [0.86, 1, 0.72]]) quad(g, [P(a + w * x, camada.o, def.z1 - TRILHO), P(a + w * y, camada.o, def.z1 - TRILHO), P(a + w * y, camada.o, def.z0), P(a + w * x, camada.o, def.z0)], tinta(camada.cor, c, V(a + w / 2))); }
    return;
  }
  const dobras = Math.max(3, Math.round(cheio / (camada.dobra || 12))), amp0 = camada.amp || 2, N = dobras * 10, tiras = [];
  for (const lado of lados) for (let i = 0, larg = largura(def, L, aberto, lado), amp = amp0 * (def._vol && !camada.raso ? 1 + 0.5 * (1 - larg / cheio) : 1), base = camada.o + amp - amp0; i < N; i++) { // com volume: juntada, a prega afunda
    const em = (t) => {
      const f = 2 * Math.PI * dobras * t + (camada.fase || 0);
      return { s: lado > 0 ? L - larg * t : larg * t, o: base + amp * Math.sin(f), t: def._vol ? camada.o + Math.min(amp, 1.2) * Math.sin(f) : base + amp * Math.sin(f), d: (amp * 2 * Math.PI * dobras * Math.cos(f)) / larg * (lado > 0 ? -1 : 1), h: Math.sin(f) };
    };
    const a = em(i / N), b = em((i + 1) / N), m = em((i + 0.5) / N), v = frente ? 1 : -1;
    // luz da dobra: a face virada para a luz clareia, o fundo da dobra escurece
    tiras.push({ a, b, o: m.o, c: 0.86 + 0.09 * v * m.h + 0.1 * Math.sin(Math.atan(m.d)) });
  }
  tiras.sort((p, q) => (frente ? p.o - q.o : q.o - p.o));
  const zt = def.z1 - TRILHO;
  for (const t of tiras) quad(g, [P(t.a.s, t.a.t, zt), P(t.b.s, t.b.t, zt), P(t.b.s, t.b.o, def.z0), P(t.a.s, t.a.o, def.z0)], tinta(camada.cor, t.c, V((t.a.s + t.b.s) / 2)));
}

// O rolo no alto: tubo com o tecido enrolado, capa branca arredondada por cima e na frente, tampas nas pontas. O tecido sai por trás
function rolo(g, P, def, L, luz, frente, aberto) {
  const V = frente ? luz.A : luz.B, z1 = def.z1, R = ROLO / 2, branco = [246, 249, 252], tec = def.camadas[0].cor, r = 2.6 + 1.6 * aberto;
  const arco = (raio, de, ate, n) => Array.from({ length: n + 1 }, (_, i) => { const t = de + ((ate - de) * i) / n; return [R + raio * Math.cos(t), z1 - R + raio * Math.sin(t), t]; });
  const casca = (pts, cor, som) => { for (let i = 0; i + 1 < pts.length; i++) { const [oa, za, ta] = pts[i], [ob, zb, tb] = pts[i + 1], k = som((ta + tb) / 2); quad(g, [P(0, oa, za), P(L, oa, za), P(L, ob, zb), P(0, ob, zb)], pincel(g, P(0, oa, za), P(L, oa, za), cor, (s) => vezes(V(s), k), L)); } };
  const tampa = (s) => quad(g, arco(R, 0, 2 * Math.PI, 18).map(([o, z]) => P(s, o, z)), tinta(branco, 0.8, V(s)));
  tampa(0); tampa(L);
  casca(arco(r, -Math.PI * 0.75, 0.15, 7), tec, (t) => 0.62 + 0.22 * Math.cos(t)); // embaixo da capa, na sombra dela
  casca(arco(R, Math.PI, -0.1, 12), branco, (t) => 0.72 + 0.28 * Math.max(0, Math.cos(t - 0.9)));
}

function desenharCortina(g, P, def, L, pos, luz, frente, apoio) {
  const partes = partesDe(def, L);
  if (partes) { // persiana mista: dois rolos lado a lado, cada um na sua altura
    partes.forEach(([a, b], i) => desenharCortina(g, (s, o, z) => P(s + a, o, z), { ...def, tipo: "rolo", camadas: [def.camadas[i]] }, b - a, [pos[i]], { ...luz, A: (s) => luz.A(s + a), B: (s) => luz.B(s + a) }, frente, apoio));
    if (frente && !def.camadas[1].entidade) { // a corrente de puxar, na ponta de fora da parte manual
      const [a, b] = partes[1], s = a > 0 ? b - 2.2 : 2.2, z1 = def.z1 - ROLO, z0 = z1 - (def.z1 - def.z0) * 0.4;
      quad(g, [P(s - 0.5, ROLO, z1), P(s + 0.5, ROLO, z1), P(s + 0.5, ROLO, z0), P(s - 0.5, ROLO, z0)], tinta([168, 170, 160], 1, luz.A(s)));
    }
    return;
  }
  const ordem = def.camadas.map((c, i) => ({ c, i })).sort((p, q) => (frente ? p.c.o - q.c.o : q.c.o - p.c.o));
  for (const { c, i } of ordem) {
    // cada tecido numa folha à parte: a transparência vale para o pano inteiro, não por dobra
    const f = apoio.getContext("2d");
    f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, apoio.width, apoio.height); f.setTransform(g.getTransform());
    pano(f, P, def, L, c, lim(pos[i], 0, 100) / 100, luz, frente);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1 - (c.passa || 0); g.drawImage(apoio, 0, 0); g.restore();
  }
  const branco = [246, 249, 252];
  if (def.embutida) return; // a caixa é da janela, rente ao quadro (embutir em co-house-aberturas.js)
  if (def.tipo === "rolo") rolo(g, P, def, L, luz, frente, lim(pos[0], 0, 100) / 100);
  else if (METALICA(def)) caixa(g, P, 0, L, 0, 8, def.z1 - CASSETE, def.z1, branco, luz, frente);
  else for (const { c } of ordem) caixa(g, P, 0, L, c.o - 1.3, c.o + 1.3, def.z1 - TRILHO, def.z1, branco, luz, frente);
}

const luzFixa = (frente, fundo, topo, tom) => { const A = vezes(tom, frente), B = vezes(tom, fundo); return { frente, tom, A: () => A, B: () => B, A0: A, B0: B, T: vezes(tom, topo) }; };

/* ---------- porta, janela e portão: folhas rígidas ----------
  Cada folha é uma placa em (s, o, z): canto O e três direções — U (largura w), N (espessura e) e Z (altura h). */
function placas(def, L, aberto) {
  const H = def.z1 - def.z0, n = def.folhas.length;
  return def.folhas.map((f, i) => {
    const m0 = f.m0 ?? 0, m1 = f.m1 ?? 1, z0 = def.z0 + H * m0 + (f.d0 || 0), z1 = def.z0 + H * m1 - (f.d1 || 0), h = Math.max(1, z1 - z0), s0 = f.f0 * L, s1 = f.f1 * L, w = s1 - s0, e = f.e || 4, o = f.o || 0;
    const b = { f, w, e, h, gira: 0, U: [1, 0, 0], N: [0, 1, 0], Z: [0, 0, 1], O: [s0, o - e / 2, z0], s0, s1, zb: z0, ya: 0, yb: e };
    for (const p of f.presos || []) if (p.lado > 0) b.ya = Math.min(b.ya, -p.prof); else b.yb = Math.max(b.yb, e + p.prof); // o que vai preso na folha
    const vira = (ponta, sa, oa, g) => { // gira em torno do canto da ponta, abrindo para dentro (+o)
      const d = ponta ? -1 : 1, c = Math.cos(g), q = Math.sin(g);
      b.U = [d * c, q, 0]; b.N = [d * q, -c, 0]; b.O = [sa, oa, z0]; b.gira = Math.abs(q); b.ponta = 1;
    };
    if (f.eixo !== undefined) vira(f.eixo, f.eixo ? s1 : s0, o + e / 2, ((def.giro || 90) * Math.PI / 180) * aberto);
    else if (f.topo) { const g = ((def.giro || 90) * Math.PI / 180) * aberto, sg = f.topo < 0 ? -1 : 1; b.O = [s0, o - e / 2 + sg * h * Math.sin(g), z1 - h * Math.cos(g)]; b.Z = [0, -sg * Math.sin(g), Math.cos(g)]; b.N = [0, Math.cos(g), sg * Math.sin(g)]; b.gira = Math.sin(g); } // topo -1 (máximo-ar): a borda de baixo sai para fora
    else if (f.pilha !== undefined) { // uma lâmina por vez: corre até a ponta e vira
      const q = f.pilha ? n - 1 - i : i, k = lim(aberto * n - q, 0, 1), anda = Math.min(1, k / 0.65), fim = f.pilha ? L - q * (e + 1.4) : q * (e + 1.4), ini = f.pilha ? s1 : s0;
      vira(f.pilha, ini + (fim - ini) * anda, o + e / 2, (Math.PI / 2) * lim((k - 0.65) / 0.35, 0, 1));
    } else if (f.dobra !== undefined) { // sanfona: os gomos se fecham na ponta presa
      const larg = L * (1 - 0.82 * aberto) / n, ang = Math.acos(lim(larg / (L / n), 0, 1)), q = f.dobra ? n - 1 - i : i, par = q % 2, d = f.dobra ? -1 : 1, sa = (f.dobra ? L : 0) + d * larg * q, amp = (L / n) * Math.sin(ang);
      b.w = L / n; b.U = [d * Math.cos(ang), (par ? -1 : 1) * Math.sin(ang), 0]; b.N = [-b.U[1], b.U[0], 0]; b.O = [sa, o + (par ? amp : 0), z0]; b.gira = 0;
    } else b.O = [s0 + (f.corre || 0) * L * aberto, o - e / 2, z0 + (f.sobe || 0) * h * aberto];
    return b;
  });
}
// Brilho preso numa folha (29/12/2026): a folha i da abertura def, aberta "aberto" (0 a 1). casa/dir: da folha para a casa;
// folha/folhaDir: da casa para a folha (para prender). caixa: o tamanho da folha (w, e, h), para saber se um ponto está nela
export function naFolha(def, i, aberto) {
  const geo = geometria(def), b = placas(def, geo.L, Math.max(0, Math.min(1, aberto)))[i];
  if (!b) return null;
  const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2], lado = (d) => [b.U[0] * d[0] + b.N[0] * d[1] + b.Z[0] * d[2], b.U[1] * d[0] + b.N[1] * d[1] + b.Z[1] * d[2], b.U[2] * d[0] + b.N[2] * d[1] + b.Z[2] * d[2]];
  const paraCasa = (s, o) => [geo.u[0] * s + geo.n[0] * o, geo.u[1] * s + geo.n[1] * o], daCasa = (x, y) => [x * geo.u[0] + y * geo.u[1], x * geo.n[0] + y * geo.n[1]];
  return {
    caixa: { w: b.w, e: b.e, h: b.h },
    casa: (l) => { const v = lado(l), [x, y] = geo.mundo(b.O[0] + v[0], b.O[1] + v[1]); return [x, y, b.O[2] + v[2]]; },
    dir: (d) => { const v = lado(d), [x, y] = paraCasa(v[0], v[1]); return [x, y, v[2]]; },
    folha: (p) => { const [s, o] = daCasa(p[0] - def.p0[0], p[1] - def.p0[1]), r = [s - b.O[0], o - b.O[1], p[2] - b.O[2]]; return [dot(r, b.U), dot(r, b.N), dot(r, b.Z)]; },
    folhaDir: (d) => { const [s, o] = daCasa(d[0], d[1]), r = [s, o, d[2]]; return [dot(r, b.U), dot(r, b.N), dot(r, b.Z)]; },
  };
}
const noLugar = (b, x, y, z) => [0, 1, 2].map((i) => b.O[i] + b.U[i] * x + b.N[i] * y + b.Z[i] * z);
const escala = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Um bloco dentro da placa, só as faces que a câmera (C, no mesmo sistema) enxerga
function bloco(g, P, b, C, x0, x1, y0, y1, z0, z1, cor, claro) {
  const v = (x, y, z) => { const p = noLugar(b, x, y, z); return P(p[0], p[1], p[2]); }, r = [C[0] - b.O[0], C[1] - b.O[1], C[2] - b.O[2]], c = [escala(r, b.U), escala(r, b.N), escala(r, b.Z)];
  const face = (pts, k) => quad(g, pts, tinta(cor, k, claro.tom));
  if (c[0] < x0) face([v(x0, y0, z0), v(x0, y1, z0), v(x0, y1, z1), v(x0, y0, z1)], claro.k * 0.8);
  if (c[0] > x1) face([v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1)], claro.k * 0.8);
  if (c[2] > z1) face([v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)], claro.k * 1.1);
  if (c[2] < z0) face([v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0)], claro.k * 0.6);
  if (c[1] < y0) face([v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)], claro.k);
  if (c[1] > y1) face([v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1)], claro.k);
}

// A madeira (ou outra imagem) da folha, já repetida no tamanho dela; até a imagem abrir, fica a cor média
const IMAGENS = new Map(), DENS = 1.6;
function madeira(t, w, h, espera) {
  let e = IMAGENS.get(t.img);
  if (!e) {
    e = { im: new Image(), telas: new Map(), fila: new Set() }; IMAGENS.set(t.img, e);
    e.im.onload = () => { e.ok = true; const f = [...e.fila]; e.fila.clear(); f.forEach((it) => it.repintar?.()); };
    e.im.src = t.img;
  }
  if (!e.ok) { if (espera) e.fila.add(espera); return null; }
  const k = [w, h, t.l, t.a].map((v) => v.toFixed(1)).join();
  if (!e.telas.has(k)) {
    const c = novaTela(Math.max(1, Math.round(w * DENS)), Math.max(1, Math.round(h * DENS))), g = c.getContext("2d"), l = t.l * DENS, a = t.a * DENS;
    g.imageSmoothingQuality = "high"; for (let y = c.height; y > 0; y -= a) for (let x = 0; x < c.width; x += l) g.drawImage(e.im, x, y - a, l + 0.5, a + 0.5);
    e.telas.set(k, c);
  }
  return e.telas.get(k);
}
let TINGIDA = null;
function vestir(g, P, b, C, tx, claro, espera) { // na face que a câmera vê, em pedaços pequenos (a perspectiva sai certa)
  const lado = escala([C[0] - b.O[0], C[1] - b.O[1], C[2] - b.O[2]], b.N), y = lado < 0 ? 0 : lado > b.e ? b.e : null, m = y === null ? null : madeira(tx, b.w, b.h, espera);
  if (!m) return;
  const t = (TINGIDA = TINGIDA || novaTela(1, 1)); t.width = m.width; t.height = m.height;
  const q = t.getContext("2d"); q.fillStyle = tinta([255, 255, 255], claro.k, claro.tom); q.fillRect(0, 0, t.width, t.height); q.globalCompositeOperation = "multiply"; q.drawImage(m, 0, 0);
  const nx = 3, nz = 6, v = (i, j) => { const p = noLugar(b, (b.w * i) / nx, y, b.h * (1 - j / nz)); return P(p[0], p[1], p[2]); }, lw = t.width / nx, lh = t.height / nz;
  g.save(); g.globalCompositeOperation = "source-atop";
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const A = v(i, j), B = v(i + 1, j), D = v(i, j + 1), sx = i * lw, sy = j * lh, sw = Math.min(lw + 2, t.width - sx), sh = Math.min(lh + 2, t.height - sy);
    g.save(); g.transform((B[0] - A[0]) / lw, (B[1] - A[1]) / lw, (D[0] - A[0]) / lh, (D[1] - A[1]) / lh, A[0], A[1]); g.drawImage(t, sx, sy, sw, sh, 0, 0, sw, sh); g.restore();
  }
  g.restore();
}

const METAL = [150, 155, 160];
function desenharPlaca(g, P, def, b, C, luz, frente, espera) {
  const { f, w, e, h } = b, cor = def.camadas[0].cor || [220, 220, 220], meio = noLugar(b, w / 2, e / 2, h / 2);
  const onde = luz.L ? luz.L / 2 + (meio[0] - luz.L / 2) * b.gira : 0; // folhas fechadas do mesmo vão: a mesma luz
  const da = luz.A(onde), base = frente ? da : luz.B(onde), claro = { k: 0.92, tom: base.map((v, i) => v + (da[i] - v) * b.gira) }; // aberta, a folha está dentro do cômodo: recebe a luz dele
  const atras = escala([C[0] - meio[0], C[1] - meio[1], C[2] - meio[2]], b.N) > 0;
  const presos = (f.presos || []).map((p) => ({ p, depois: (p.lado > 0) !== atras }));
  presos.filter((q) => !q.depois).forEach(({ p }) => preso(g, P, b, C, p, claro)); // do outro lado: a folha passa por cima
  if (f.vidro) {
    const [px, pz] = f.perfil || [4, 4], v = (x, z) => { const p = noLugar(b, x, e / 2, z); return P(p[0], p[1], p[2]); }, k = 0.25 + 0.25 * claro.k * (claro.tom[0] + claro.tom[1] + claro.tom[2]);
    g.save(); g.beginPath(); [v(px, pz), v(w - px, pz), v(w - px, h - pz), v(px, h - pz)].forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath();
    g.fillStyle = `rgba(${[176, 200, 208].map((c) => Math.round(c * k)).join(",")},.15)`; g.fill();
    if (px < 1.2) { g.strokeStyle = `rgba(${[205, 224, 228].map((c) => Math.round(c * k)).join(",")},.55)`; g.lineWidth = 1; g.stroke(); } // vidro sem quadro: a borda polida
    g.restore();
    const q = [];
    if (px > 0.3) q.push([0, px, 0, h], [w - px, w, 0, h]);
    if (pz > 0.3) q.push([px, w - px, 0, pz], [px, w - px, h - pz, h]);
    const longe = ([x0, x1, z0, z1]) => { const p = noLugar(b, (x0 + x1) / 2, e / 2, (z0 + z1) / 2); return (C[0] - p[0]) ** 2 + (C[1] - p[1]) ** 2 + (C[2] - p[2]) ** 2; };
    q.sort((x, y) => longe(y) - longe(x)).forEach(([x0, x1, z0, z1]) => bloco(g, P, b, C, x0, x1, 0, e, z0, z1, cor, claro));
  } else {
    bloco(g, P, b, C, 0, w, 0, e, 0, h, cor, claro);
    if (def.camadas[0].textura?.img) vestir(g, P, b, C, def.camadas[0].textura, claro, espera);
  }
  if (f.eixo !== undefined && MODELOS[def.tipo].classe === "porta" && w > 35) { // maçaneta: na ponta que não gira
    const y = atras ? [e, e + 4] : [-4, 0];
    bloco(g, P, b, C, w - 8, w - 4.5, atras ? e : -0.6, atras ? e + 0.6 : 0, 96, 107, METAL, claro);
    bloco(g, P, b, C, w - 17, w - 5, y[0] + (atras ? 2.4 : 0), y[1] - (atras ? 0 : 2.4), 103.5, 105.5, METAL, claro);
  }
  presos.filter((q) => q.depois).forEach(({ p }) => preso(g, P, b, C, p, claro));
}

/* Toalheiro preso na folha (folha.presos, ver prenderNaFolha em co-house-aberturas.js): gira junto com ela.
   Na placa: x a partir da dobradiça, y = 0 na face do lado para onde abre (lado 1 fica em y < 0), z a partir do pé da folha. */
const ESCURO = [44, 44, 47];
function preso(g, P, b, C, p, claro) {
  if (b.f.eixo === undefined) return;
  const L = b.s1 / Math.max(1e-6, b.f.f1), w = Math.min(p.w, b.w - 10); // onde: 0 perto da dobradiça, 1 no meio, 2 perto da maçaneta (escolhido no editor); s: o lugar do projeto
  const xm = p.onde === 0 ? w / 2 + 6 : p.onde === 2 ? b.w - w / 2 - 12 : p.onde === 1 || p.s === undefined ? b.w / 2 : b.f.eixo ? b.s1 - p.s * L : p.s * L - b.s0;
  const x0 = xm - w / 2, x1 = xm + w / 2, z0 = p.z0 - b.zb, z1 = p.z1 - b.zb, k = p.lado > 0 ? -1 : 1, y0 = p.lado > 0 ? 0 : b.e, ya = y0 + k * 1.5, yb = y0 + k * p.prof;
  const Y = (u, v) => [Math.min(u, v), Math.max(u, v)], cor = p.cor || ESCURO, perto = (x, z) => { const q = noLugar(b, x, (ya + yb) / 2, z); return (C[0] - q[0]) ** 2 + (C[1] - q[1]) ** 2 + (C[2] - q[2]) ** 2; };
  const pecas = [];
  for (const x of [x0, x1 - 2.4]) {
    for (const z of [z0 + 6, z1 - 8]) pecas.push([x + 0.4, x + 2, ...Y(y0, ya + k * 0.01), z, z + 1.6]); // suportes na folha
    pecas.push([x, x + 2.4, ...Y(yb - k * 2.4, yb), z0, z1]); // as laterais
  }
  const n = Math.max(2, Math.round((z1 - z0) / 10));
  for (let i = 0; i < n; i++) { const z = z0 + 4 + ((z1 - z0 - 8) * i) / (n - 1); pecas.push([x0 + 2.4, x1 - 2.4, ...Y(yb - k * 2.2, yb - k * 0.6), z - 0.8, z + 0.8]); } // as barras
  pecas.sort((u, v) => perto((v[0] + v[1]) / 2, (v[4] + v[5]) / 2) - perto((u[0] + u[1]) / 2, (u[4] + u[5]) / 2)).forEach((q) => bloco(g, P, b, C, ...q, cor, claro));
}
const longeDe = (b, C) => { const p = noLugar(b, b.w / 2, b.e / 2, b.h / 2); return (C[0] - p[0]) ** 2 + (C[1] - p[1]) ** 2 + (C[2] - p[2]) ** 2; };

/* ---------- o que esconde a cortina ---------- */
// Onde o raio (a + b·t, nos eixos do móvel, a partir do meio dele) entra no formato real do móvel, entre t0 e t1. null: passa livre
function noRelevo(m, a, b, t0, t1) {
  const r = m.r, px = r.nx / m.w, py = r.ny / m.d, passos = Math.max(1, Math.ceil(Math.max(Math.abs(b[0]) * px, Math.abs(b[1]) * py, (Math.abs(b[2]) / m.h) * 40) * (t1 - t0) * 1.5));
  for (let i = 0; i <= passos; i++) {
    const t = t0 + ((t1 - t0) * i) / passos, x = Math.floor((a[0] + b[0] * t + m.w / 2) * px), y = Math.floor((a[1] + b[1] * t + m.d / 2) * py);
    if (x < 0 || y < 0 || x >= r.nx || y >= r.ny) continue;
    const c = y * r.nx + x, z = (a[2] + b[2] * t) / m.h + 0.5;
    if (z >= r.de[c] - 0.01 && z <= r.ate[c] + 0.005) return t;
  }
  return null;
}
const comRelevo = (m) => ({ ...m, c: Math.cos(m.ang || 0), s: Math.sin(m.ang || 0), ...(m.relevo ? { r: abrirRelevo(m.relevo) } : {}) });
export function ocultadores(sh) {
  const vaos = (sh.portas || []).map((p) => ({ x: p.x, y: p.y, w: p.largura, z0: p.elevacao || 0, z1: (p.elevacao || 0) + p.altura }));
  const paredes = (sh.paredes || []).map(([xa, ya, xb, yb, h, t]) => {
    const l = Math.hypot(xb - xa, yb - ya) || 1, u = [(xb - xa) / l, (yb - ya) / l], n = [-u[1], u[0]];
    const meus = vaos.map((v) => ({ ...v, s: (v.x - xa) * u[0] + (v.y - ya) * u[1], d: Math.abs((v.x - xa) * n[0] + (v.y - ya) * n[1]) })).filter((v) => v.d <= t / 2 + 8 && v.s > -v.w / 2 && v.s < l + v.w / 2);
    return { xa, ya, l, u, n, h, m: t / 2, vaos: meus };
  });
  const moveis = (sh.moveis || []).filter((m) => m.h > 3).map(comRelevo);
  // quanto do ponto Q a câmera C enxerga: 0 = escondido; 1 = livre (vidro não esconde)
  return (Q, C) => {
    const D = [C[0] - Q[0], C[1] - Q[1], C[2] - Q[2]];
    for (const w of paredes) {
      const nq = (Q[0] - w.xa) * w.n[0] + (Q[1] - w.ya) * w.n[1], nd = D[0] * w.n[0] + D[1] * w.n[1];
      if (Math.abs(nd) < 1e-6) continue;
      let t0 = (-w.m - nq) / nd, t1 = (w.m - nq) / nd;
      if (t0 > t1) [t0, t1] = [t1, t0];
      if (t1 <= 0 || t0 >= 1) continue;
      t0 = Math.max(0, t0);
      const sq = (Q[0] - w.xa) * w.u[0] + (Q[1] - w.ya) * w.u[1], sd = D[0] * w.u[0] + D[1] * w.u[1];
      for (let i = 0; i <= 4; i++) {
        const t = t0 + ((t1 - t0) * i) / 4, z = Q[2] + D[2] * t, s = sq + sd * t;
        if (z >= w.h || s < 0 || s > w.l) continue;
        const v = w.vaos.find((q) => Math.abs(s - q.s) <= q.w / 2 && z >= q.z0 && z <= q.z1);
        if (!v) return 0;
      }
    }
    for (const m of moveis) {
      const rel = (p) => [p[0] * m.c + p[1] * m.s, -p[0] * m.s + p[1] * m.c];
      const q = rel([Q[0] - m.x, Q[1] - m.y]), d = rel(D), a = [q[0], q[1], Q[2] - m.elev - m.h / 2], b = [d[0], d[1], D[2]], e = [m.w / 2, m.d / 2, m.h / 2];
      if (!m.r && a.every((v, i) => Math.abs(v) <= e[i])) continue; // o tecido encosta no móvel: não some inteiro por isso
      let t0 = 0, t1 = 1, bate = true;
      for (let i = 0; i < 3 && bate; i++) {
        if (Math.abs(b[i]) < 1e-9) { bate = Math.abs(a[i]) <= e[i]; continue; }
        const p = (-e[i] - a[i]) / b[i], r = (e[i] - a[i]) / b[i];
        t0 = Math.max(t0, Math.min(p, r)); t1 = Math.min(t1, Math.max(p, r));
        bate = t0 <= t1;
      }
      if (bate && (!m.r || noRelevo(m, a, b, t0, t1) !== null)) return 0;
    }
    return 1; // através do vidro o tecido aparece inteiro: blackout não pode ficar transparente
  };
}

/* ---------- a luz que atravessa a abertura, dos dois lados ----------
  Uma regra só, para qualquer planta e câmera: para cada lâmpada acesa e cada ponto da casa que a imagem mostra, a luz
  passou pelo vão de uma cortina? Se passou, só chega o que o tecido deixa. As fotos são feitas sem cortina: aqui só se tira luz. */
const LARGURA = 2560, PASSO = 4, LAMPADA = 9; // imagem nesta largura; px por ponto calculado; raio da lâmpada (cm): borda macia

// primeiro ponto da casa que o raio da câmera acerta: chão, parede (com vãos) ou bloco de móvel
export function primeiroPonto(sh, abertos, distancia) { // porta lateral (folha de vidro ou madeira) conta como parede; só o vão da cortina e janelas são abertos
  const vaos = (sh.portas || []).filter((p) => abertos.includes(p) || !/porta|door/i.test(p.nome || ""));
  const paredes = (sh.paredes || []).map(([xa, ya, xb, yb, h, e]) => {
    const l = Math.hypot(xb - xa, yb - ya) || 1, u = [(xb - xa) / l, (yb - ya) / l], n = [-u[1], u[0]];
    const v = vaos.map((p) => ({ s: (p.x - xa) * u[0] + (p.y - ya) * u[1], d: Math.abs((p.x - xa) * n[0] + (p.y - ya) * n[1]), w: p.largura, z0: p.elevacao || 0, z1: (p.elevacao || 0) + p.altura })).filter((q) => q.d <= e / 2 + 8);
    return { xa, ya, l, u, n, h, m: e / 2, v };
  });
  const moveis = (sh.moveis || []).filter((m) => m.h > 3).map(comRelevo);
  const corta = (a, d, lo, hi) => { // entrada e saída do raio numa caixa
    let t0 = 0, t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (a[i] < lo[i] || a[i] > hi[i]) return null; continue; }
      const p = (lo[i] - a[i]) / d[i], q = (hi[i] - a[i]) / d[i];
      t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
      if (t0 > t1) return null;
    }
    return [t0, t1];
  };
  return (C, d) => {
    let t = d[2] < 0 ? -C[2] / d[2] : Infinity;
    for (const w of paredes) {
      const rx = C[0] - w.xa, ry = C[1] - w.ya, a = [rx * w.u[0] + ry * w.u[1], rx * w.n[0] + ry * w.n[1], C[2]], b = [d[0] * w.u[0] + d[1] * w.u[1], d[0] * w.n[0] + d[1] * w.n[1], d[2]];
      const r = corta(a, b, [0, -w.m, 0], [w.l, w.m, w.h]);
      if (!r || r[0] >= t) continue;
      for (let i = 0; i <= 6; i++) {
        const q = r[0] + ((r[1] - r[0]) * i) / 6, s = a[0] + b[0] * q, z = a[2] + b[2] * q;
        if (!w.v.some((v) => Math.abs(s - v.s) <= v.w / 2 && z >= v.z0 && z <= v.z1)) { t = Math.min(t, q); break; }
      }
    }
    for (const m of moveis) {
      const rx = C[0] - m.x, ry = C[1] - m.y;
      const r = corta([rx * m.c + ry * m.s, -rx * m.s + ry * m.c, C[2]], [d[0] * m.c + d[1] * m.s, -d[0] * m.s + d[1] * m.c, d[2]], [-m.w / 2, -m.d / 2, m.elev], [m.w / 2, m.d / 2, m.elev + m.h]);
      if (r && r[0] < t) { const q = m.r ? noRelevo(m, [rx * m.c + ry * m.s, -rx * m.s + ry * m.c, C[2] - m.elev - m.h / 2], [d[0] * m.c + d[1] * m.s, -d[0] * m.s + d[1] * m.c, d[2]], r[0], r[1]) : r[0]; if (q !== null && q < t) t = q; }
    }
    if (distancia) return t;
    return Number.isFinite(t) ? [C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t] : null;
  };
}

// quanto do trecho [a, b] está coberto pelo tecido naquela abertura (0 a 1)
const sobra = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c)) / (b - a);
function coberto(def, L, aberto, s, z, r) {
  if (ehRigida(def.tipo)) { // a sombra das folhas na linha do vão
    let c = 0;
    const veda = 12 * (1 - Math.min(1, aberto * 5)); // fechada, o batente tapa a folga em volta da folha
    for (const b of placas(def, L, aberto)) {
      const x = [b.O[0], b.O[0] + b.U[0] * b.w], zs = [b.O[2], b.O[2] + b.Z[2] * b.h];
      c += Math.min(sobra(s - r, s + r, Math.min(...x) - veda, Math.max(...x) + veda), 1) * Math.min(1, sobra(z - 1, z + 1, Math.min(...zs) - 2 - veda, Math.max(...zs) + 2 + veda));
    }
    return Math.min(1, c * 1.03);
  }
  if (SOBE(def)) return sobra(z - r, z + r, barra(def, aberto), def.z1 + 999);
  const lados = MODELOS[def.tipo].lados;
  return Math.min(1, (lados.includes(-1) ? sobra(s - r, s + r, -999, largura(def, L, aberto, -1)) : 0) + (lados.includes(1) ? sobra(s - r, s + r, L - largura(def, L, aberto, 1), L + 999) : 0));
}
// persiana mista: quanto da mancha de luz (s ± rs, z ± rz) a parte i tampa. As duas somam: na emenda não sobra fresta
const cobreParte = (def, L, i, aberto, s, z, rs, rz) => { const [a, b] = partesDe(def, L)[i]; return sobra(s - rs, s + rs, a > 0 ? a : -999, b < L - 0.01 ? b : 999) * sobra(z - rz, z + rz, barra(def, aberto), def.z1 + 999); };
// vista de frente: de que altura a que altura (cm) aparece. O quadro tem o formato da janela: larga e baixa não deixa parede sobrando em cima
const faixaFrente = (def) => (SOBE(def) || (ehRigida(def.tipo) && def.z0 > 20) ? [def.z0 - 18, def.z1 + 14] : [-6, def.z1 + 6]);
const alturaFrente = (def) => { const [a, b] = faixaFrente(def); return b - a; };
const luzPassa = (c) => Math.min(1, (c.passa || 0) * 1.75); // blackout: nada; linho: um pouco

// nome sem acento e sem palavra genérica, para casar "RGB Led Varanda", "Render_Luz Varanda.png" e a lâmpada "Luz da Varanda"
const GENERICAS = /^(luz|luzes|led|rgb|render|natal|fita|mapa|png|jpg|webp|de|da|do|the|light|lamp)$/;
const palavras = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !GENERICAS.test(w));
const contido = (a, b) => a.length > 0 && a.every((w) => b.includes(w));

/* ---------- uma cortina pronta para desenhar: lugar na imagem, telas e o que a esconde ---------- */
const SUAVE = [2, 15]; // cm (mínimo e máximo): o limite entre a frente e o verso do tecido tem o tamanho do ponto calculado, sem degrau
const FAIXAS = 5; // a luz é medida em tantos pedaços ao longo da peça
const BLOCO = 2; // px da planta por ponto da máscara
function montarRigida(def, sh, c, C, W, H) {
  const geo = geometria(def), P = (s, o, z) => { const [x, y] = geo.mundo(s, o); return c.ponto(x, y, z); };
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let a = 0; a <= 1.0001; a += 0.1) for (const b of placas(def, geo.L, a)) for (const x of [0, b.w]) for (const y of [b.ya - 5, b.yb + 5]) for (const z of [0, b.h]) { // por onde a folha passa (com o que vai preso nela)
    const q = noLugar(b, x, y, z), p = P(q[0], q[1], q[2]); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
  }
  x0 = Math.max(-W, Math.floor(x0) - MOLDURA); y0 = Math.max(-H, Math.floor(y0) - MOLDURA); const w = Math.min(3 * W, Math.ceil(x1) + MOLDURA - x0), h = Math.min(3 * H, Math.ceil(y1) + MOLDURA - y0);
  const tela = document.createElement("canvas"); tela.width = w; tela.height = h; tela.className = "co-cortina";
  tela.style.cssText = `position:absolute;left:${(x0 / W) * 100}%;top:${(y0 / H) * 100}%;width:${(w / W) * 100}%;height:${(h / H) * 100}%;pointer-events:none`;
  const apoio = document.createElement("canvas"); apoio.width = w; apoio.height = h;
  const mw = Math.ceil(w / BLOCO), mh = Math.ceil(h / BLOCO), masc = document.createElement("canvas"); masc.width = mw; masc.height = mh;
  // a que distância está a casa em cada ponto (uma vez): só com as paredes e os móveis que aparecem neste pedaço
  const caixaToca = (pts) => { let a = 1e9, b = 1e9, d = -1e9, e = -1e9; for (const [x, y, z] of pts) { const p = c.ponto(x, y, z); if (!Number.isFinite(p[0])) return true; a = Math.min(a, p[0]); d = Math.max(d, p[0]); b = Math.min(b, p[1]); e = Math.max(e, p[1]); } return a < x0 + w + 9 && d > x0 - 9 && b < y0 + h + 9 && e > y0 - 9; };
  const paredes = (sh.paredes || []).filter(([xa, ya, xb, yb, al, es]) => { const l = Math.hypot(xb - xa, yb - ya) || 1, nx = (-(yb - ya) / l) * es / 2, ny = ((xb - xa) / l) * es / 2; return caixaToca([[xa, ya], [xb, yb]].flatMap(([x, y]) => [-1, 1].flatMap((k) => [0, al].map((z) => [x + nx * k, y + ny * k, z])))); });
  const moveis = (sh.moveis || []).filter((m) => { const a = Math.cos(m.ang || 0), b = Math.sin(m.ang || 0); return caixaToca([-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [0, m.h].map((z) => [m.x + (a * i * m.w - b * j * m.d) / 2, m.y + (b * i * m.w + a * j * m.d) / 2, m.elev + z])))); });
  const acha = primeiroPonto({ ...sh, paredes, moveis }, sh.portas || [], true), longe = new Float32Array(mw * mh);
  const raios = new Float32Array(mw * mh * 3);
  for (let j = 0, i = 0; j < mh; j++) for (let k = 0; k < mw; k++, i++) {
    const d = c.raio(x0 + (k + 0.5) * BLOCO, y0 + (j + 0.5) * BLOCO); longe[i] = acha(C, d);
    raios[3 * i] = d[0] * geo.u[0] + d[1] * geo.u[1]; raios[3 * i + 1] = d[0] * geo.n[0] + d[1] * geo.n[1]; raios[3 * i + 2] = d[2];
  }
  const dx = C[0] - def.p0[0], dy = C[1] - def.p0[1], Cl = [dx * geo.u[0] + dy * geo.u[1], dx * geo.n[0] + dy * geo.n[1], C[2]], frente = Cl[1] > 0;
  const jan = (sh.portas || []).map((p) => ({ p, s: (p.x - def.p0[0]) * geo.u[0] + (p.y - def.p0[1]) * geo.u[1], d: Math.abs((p.x - def.p0[0]) * geo.n[0] + (p.y - def.p0[1]) * geo.n[1]) })).filter((q) => q.d < 25 && q.s > 0 && q.s < geo.L).sort((a, b) => a.d - b.d)[0];
  const m = P(geo.L * (def.toque ?? 0.5), 0, (def.z0 + def.z1) / 2); // toque: janela que abre dos dois lados, um ponto por folha
  return { def, geo, P, x0, y0, tela, apoio, masc, mw, mh, longe, raios, Cl, frente, visivel: 1, jan, meio: [(m[0] / W) * 100, (m[1] / H) * 100] };
}

// Borda da máscara em degrau de 1 ponto vira borda lisa (média com os vizinhos)
function alisar(im, w, h) {
  const d = im.data, a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[4 * i + 3];
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
    const l = a[i - 1] + a[i + 1] + a[i - w] + a[i + w], q = a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1];
    if (l + q !== 8 * a[i]) d[4 * i + 3] = (4 * a[i] + 2 * l + q) >> 4;
  }
}

// Esconde da folha o que está atrás de parede ou móvel: compara a distância da folha com a da casa, ponto a ponto
function mascararPlaca(it, b) {
  const g = it.masc.getContext("2d"), im = g.createImageData(it.mw, it.mh), r = [it.Cl[0] - b.O[0], it.Cl[1] - b.O[1], it.Cl[2] - b.O[2]], E = 5;
  const a = [escala(r, b.U), escala(r, b.N) - b.ya, escala(r, b.Z)], ax = [b.U, b.N, b.Z], G = [b.w, b.yb - b.ya, b.h];
  // justo na folha (0,4 cm); só a maçaneta passa disso
  const entra = (x, y, z, f) => {
    let t0 = 0, t1 = 1e9;
    for (let k = 0; k < 3; k++) {
      const d = x * ax[k][0] + y * ax[k][1] + z * ax[k][2];
      if (Math.abs(d) < 1e-9) { if (a[k] < -f || a[k] > G[k] + f) return -1; continue; }
      let p = (-f - a[k]) / d, q = (G[k] + f - a[k]) / d; if (p > q) { const s = p; p = q; q = s; }
      if (p > t0) t0 = p; if (q < t1) t1 = q;
      if (t0 > t1) return -1;
    }
    return t0;
  };
  for (let i = 0, n = it.mw * it.mh; i < n; i++) {
    const x = it.raios[3 * i], y = it.raios[3 * i + 1], z = it.raios[3 * i + 2];
    let q = entra(x, y, z, 0.4);
    if (q < 0) { q = entra(x, y, z, E); if (q < 0) continue; q += E; }
    if (q < it.longe[i] + 0.5) im.data[4 * i + 3] = 255; // encostar na parede não esconde
  }
  alisar(im, it.mw, it.mh); g.putImageData(im, 0, 0);
}

function pintarRigida(it, pos, luz) {
  const g = it.tela.getContext("2d"), f = it.apoio.getContext("2d"), W = it.tela.width, H = it.tela.height;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, W, H);
  const l = placas(it.def, it.geo.L, lim(pos[0], 0, 100) / 100).sort((a, b) => longeDe(b, it.Cl) - longeDe(a, it.Cl));
  for (const b of l) {
    f.setTransform(1, 0, 0, 1, 0, 0); f.globalCompositeOperation = "source-over"; f.clearRect(0, 0, W, H); f.setTransform(1, 0, 0, 1, -it.x0, -it.y0);
    desenharPlaca(f, it.P, it.def, b, it.Cl, luz, it.frente, it);
    mascararPlaca(it, b);
    f.setTransform(1, 0, 0, 1, 0, 0); f.globalCompositeOperation = "destination-in"; f.drawImage(it.masc, 0, 0, it.mw, it.mh, 0, 0, it.mw * BLOCO, it.mh * BLOCO);
    g.drawImage(it.apoio, 0, 0);
  }
  f.globalCompositeOperation = "source-over";
}

function montarItem(def, sh, c, C, W, H) {
  if (ehRigida(def.tipo)) return montarRigida(def, sh, c, C, W, H);
  const geo = geometria(def), P = (s, o, z) => { const [x, y] = geo.mundo(s, o); return c.ponto(x, y, z); };
  const cantos = [];
  for (const s of [0, geo.L]) for (const o of [0, 14]) for (const z of [def.z0, def.z1]) cantos.push(P(s, o, z));
  // móvel do outro lado do tecido (visto da câmera) nunca o esconde, mesmo que o bloco dele encoste no pano
  const lado = (x, y) => (x - def.p0[0]) * geo.n[0] + (y - def.p0[1]) * geo.n[1] > 0, meu = lado(C[0], C[1]);
  const ve = ocultadores({ ...sh, moveis: (sh.moveis || []).filter((m) => lado(m.x, m.y) === meu) });
  const xs = cantos.map((p) => p[0]), ys = cantos.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs)) - MOLDURA, y0 = Math.floor(Math.min(...ys)) - MOLDURA;
  const w = Math.ceil(Math.max(...xs)) + MOLDURA - x0, h = Math.ceil(Math.max(...ys)) + MOLDURA - y0;
  const tela = document.createElement("canvas"); tela.width = w; tela.height = h; tela.className = "co-cortina";
  tela.style.cssText = `position:absolute;left:${(x0 / W) * 100}%;top:${(y0 / H) * 100}%;width:${(w / W) * 100}%;height:${(h / H) * 100}%;pointer-events:none`;
  const apoio = document.createElement("canvas"); apoio.width = w; apoio.height = h;
  // máscara do que a câmera enxerga: não depende da abertura, então é calculada uma vez (metade da resolução)
  const mw = Math.ceil(w / 2), mh = Math.ceil(h / 2), masc = document.createElement("canvas"); masc.width = mw; masc.height = mh;
  const mg = masc.getContext("2d"), im = mg.createImageData(mw, mh), o = Math.max(...def.camadas.map((k) => k.o));
  const [bx, by] = geo.mundo(0, o);
  let livres = 0;
  for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
    const d = c.raio(x0 + i * 2 + 1, y0 + j * 2 + 1), den = d[0] * geo.n[0] + d[1] * geo.n[1];
    const t = Math.abs(den) < 1e-9 ? -1 : ((bx - C[0]) * geo.n[0] + (by - C[1]) * geo.n[1]) / den;
    const a = t > 0 ? ve([C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t], C) : 0;
    if (a > 0) livres++;
    im.data[4 * (j * mw + i) + 3] = Math.round(255 * a);
  }
  alisar(im, mw, mh); mg.putImageData(im, 0, 0);
  // de que lado a câmera vê o tecido (do cômodo ou da janela)
  const frente = (C[0] - def.p0[0]) * geo.n[0] + (C[1] - def.p0[1]) * geo.n[1] > 0;
  const jan = (sh.portas || []).map((p) => ({ p, s: (p.x - def.p0[0]) * geo.u[0] + (p.y - def.p0[1]) * geo.u[1], d: Math.abs((p.x - def.p0[0]) * geo.n[0] + (p.y - def.p0[1]) * geo.n[1]) }))
    .filter((q) => q.d < 25 && q.s > 0 && q.s < geo.L).sort((a, b) => a.d - b.d)[0];
  const meio = P(geo.L / 2, 0, jan ? jan.p.elevacao + jan.p.altura / 2 : (def.z0 + def.z1) / 2);
  const par = def.embutida && paredeDe(sh, def), boca = par ? par.o + (frente ? par.m : -par.m) : 0;
  return { def, geo, P, x0, y0, tela, apoio, masc, frente, boca, visivel: livres / (mw * mh), jan, meio: [(meio[0] / W) * 100, (meio[1] / H) * 100] };
}

function pintarItem(it, pos, luz) {
  if (ehRigida(it.def.tipo)) { pintarRigida(it, pos, luz); return; }
  const g = it.tela.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, it.tela.width, it.tela.height);
  g.setTransform(1, 0, 0, 1, -it.x0, -it.y0); g.save();
  if (it.def.embutida && it.boca) { // dentro da parede: só se vê pela boca do vão
    const { def, geo, P, boca } = it; const contorno = (e, d) => { g.beginPath(); [[e, def.z0], [d, def.z0], [d, def.z1], [e, def.z1]].forEach(([q, z], i) => { const p = P(q[0], q[1], z); if (i) g.lineTo(...p); else g.moveTo(...p); }); g.closePath(); g.clip(); };
    contorno([0, boca], [geo.L, boca]); if (def.quadro) contorno(...def.quadro.map(([f, o], i) => [f * geo.L + (i ? -1.5 : 1.5), o])); // e só entre as laterais das folhas
  }
  desenharCortina(g, it.P, it.def, it.geo.L, pos, luz, it.frente, it.apoio); g.restore();
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "destination-in";
  g.drawImage(it.masc, 0, 0, it.tela.width, it.tela.height);
  g.globalCompositeOperation = "source-over";
}

// janela com persiana integrada: as duas peças já no lugar do desenho (embutidas na parede)
export const listaDe = (sh) => embutir((sh?.aberturas || sh?.cortinas || []).filter((a) => MODELOS[a?.tipo]?.pronto && a.p0 && a.p1 && a.camadas?.length && (!ehRigida(a.tipo) || a.folhas?.length)).map((a) => volumar(assentar(a, sh))), sh).map(emoldurar).flatMap(dosDoisLados);

/* Janela de correr que abre dos dois lados (29/12/2026): cada folha corre sozinha, com o seu toque e o seu motor ou sensor.
   Vira dois itens: o primeiro leva a folha da esquerda (corre para a direita), o quadro, a caixa e a janelinha de baixo;
   o segundo ("<id>~d") só a folha da direita (corre para a esquerda), comandada pela 2ª camada. */
function dosDoisLados(a) {
  if (!a.ambos || a.tipo !== "janela-correr" || !a.folhas || a.folhas.length < 2) return [a];
  const [A, B] = a.folhas.slice(0, 2).sort((p, q) => p.f0 - q.f0), d = Math.abs(a.folhas.find((f) => f.corre)?.corre || Math.max(0.1, (B.f1 - B.f0) - (A.f1 - B.f0))), resto = a.folhas.slice(2);
  const sem = ({ corre, ...f }) => f, d2 = a.direita || {}, jeito2 = Object.fromEntries(["forma", "aparencia", "w", "h", "icone", "desvio"].map((k) => [k, d2[k]])), c2 = { ...a.camadas[0], ...(a.camadas[1] || {}), entidade: a.camadas[1]?.entidade };
  if (!c2.entidade) delete c2.entidade;
  return [{ ...a, folhas: [{ ...sem(A), corre: +d.toFixed(4) }, ...resto], toque: (A.f0 + A.f1) / 2 },
    { ...a, ...jeito2, id: `${a.id}~d`, nome: `${a.nome} (direita)`, folhas: [{ ...sem(B), corre: -d.toFixed(4) }], camadas: [c2], toque: (B.f0 + B.f1) / 2, metade: true }];
}

/* Volume da cortina (29/12/2026): fino, médio (padrão) ou cheio. É do tecido do lado do cômodo; o blackout atrás dele fica quase
   liso, colado na parede, e os dois se encostam. Aberta, o pano juntado no canto engorda (até 1,5×), sempre para o cômodo. */
export const VOLUMES = { fino: 1, medio: 1.7, cheio: 2.4 };
function volumar(a) {
  const k = MODELOS[a.tipo]?.classe === "cortina" ? VOLUMES[a.volume] || VOLUMES.medio : 0;
  if (!k) return a;
  const ordem = a.camadas.map((c, i) => ({ c, i })).sort((p, q) => p.c.o - q.c.o), novas = [...a.camadas];
  // o volume é só do tecido do lado do cômodo; o de trás (blackout) fica quase liso, colado na parede, e o da frente se apoia nele
  let costas = 0.7; // cm da parede até onde a prega de trás encosta
  ordem.forEach(({ c, i }, n) => { const raso = n < ordem.length - 1, amp = raso ? 0.7 : (c.amp || 2) * k; novas[i] = { ...c, amp, o: Math.round((costas + amp) * 10) / 10, ...(raso ? { raso } : {}) }; costas += 2 * amp + 0.4; });
  return { ...a, camadas: novas, _vol: k };
}
const semCortina = (sh, natal) => ({ ...sh, moveis: (sh.moveis || []).filter((m) => !ehCortina(m.nome) && (natal || !m.natal)).flatMap((m) => abrirBancada(m, sh.paredes || [])) });
// Bancada com pia e armário alto numa peça só não é um bloco maciço: embaixo a bancada; em cima, só o armário raso junto da parede
function abrirBancada(m, paredes) {
  if (m.relevo || !/bancada|\bpia\b|gabinete|lavat[oó]rio|sink|vanity|washbasin/i.test(m.nome || "") || m.elev + m.h < 150 || m.elev > 60) return [m];
  const raso = m.w <= m.d ? "w" : "d", c = Math.cos(m.ang || 0), s = Math.sin(m.ang || 0), e = raso === "w" ? [c, s] : [-s, c], meia = m[raso] / 2; // e: direção da profundidade
  const ate = (k) => { const x = m.x + e[0] * k * meia, y = m.y + e[1] * k * meia; return Math.min(...paredes.map(([xa, ya, xb, yb, , t]) => { const l = Math.hypot(xb - xa, yb - ya) || 1, q = lim(((x - xa) * (xb - xa) + (y - ya) * (yb - ya)) / (l * l), 0, 1); return Math.hypot(xa + (xb - xa) * q - x, ya + (yb - ya) * q - y) - (t || 0) / 2; })); };
  const lado = ate(1) < ate(-1) ? 1 : -1, fundo = Math.max(12, m[raso] * 0.4), d = lado * (meia - fundo / 2), topo = m.elev + m.h;
  return [{ ...m, h: 92 - m.elev }, { ...m, x: m.x + e[0] * d, y: m.y + e[1] * d, [raso]: fundo, elev: 92, h: topo - 92 }];
}

// Onde fica o ícone de cada um: no meio da peça, ou onde a pessoa arrastou (desvio, em % da imagem, contado do meio).
// Dois no mesmo ponto (janela e persiana): o segundo vai para o lado. junto = tem outro no mesmo ponto
// ocupados: [x%, y%] dos botões das luzes, que não saem do lugar
export function lugares(lista, ocupados = []) {
  const at = lista.map(({ meio, desvio }) => (desvio ? [lim(meio[0] + desvio[0], 1, 99), lim(meio[1] + desvio[1], 1, 99)] : meio)), bate = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) / 2) < 1.8;
  return at.map((p, i) => ({ x: p[0], y: p[1], px: lista[i].desvio || lista[i].fora ? 0 : at.slice(0, i).filter((o, k) => !lista[k].fora && bate(o, p)).length + ocupados.filter((o) => bate(o, p)).length, junto: at.some((o, k) => k !== i && !lista[k].fora && bate(o, p)) }));
}

// Editor: as cortinas desenhadas sobre a planta, na abertura pedida. Devolve [{ id, tela, meio:[x%, y%], visivel }]
// quem está mais longe da câmera é desenhado antes (a cortina na frente da janela, vista de dentro)
const porDistancia = (C) => (a, b) => { const d = (it) => { const o = ehRigida(it.def.tipo) ? it.def.folhas[0].o || 0 : it.def.camadas[0].o, [x, y] = it.geo.mundo(it.geo.L / 2, o); return (x - C[0]) ** 2 + (y - C[1]) ** 2 + (it.def.z1 - C[2]) ** 2; }; return d(b) - d(a); };
const PREVIA = { cena: "", itens: new Map() };
export function previa(sh, prop, natal, pos) {
  if (!sh?.camera) return [];
  const W = LARGURA, H = Math.round(LARGURA * prop), c = camera(sh.camera, W, H), C = [sh.camera.x, sh.camera.y, sh.camera.z], s = semCortina(sh, natal);
  // montar (o que a câmera vê de cada peça) é a parte cara e não depende de quanto ela abre: guarda e só refaz a que mudou
  const cena = JSON.stringify([sh.camera, prop, natal, sh.importado_em]), antes = PREVIA.cena === cena ? PREVIA.itens : new Map(), agora = new Map();
  const lista = listaDe(sh).map((def) => {
    const { abre, abre_dir, ...resto } = def, chave = JSON.stringify(resto), velho = antes.get(def.id), it = velho?.chave === chave ? velho : montarItem(def, s, c, C, W, H);
    it.chave = chave; it.def = def; agora.set(def.id, it); return it;
  });
  PREVIA.cena = cena; PREVIA.itens = agora;
  return lista.sort(porDistancia(C)).map((it) => {
    const { def } = it, p = pos(def), como = JSON.stringify([p, def.abre, def.abre_dir]);
    it.repintar = () => pintarItem(it, def.camadas.map(() => p), luzFixa(0.55, 0.45, 0.6, [1, 0.98, 0.94]));
    if (it.como !== como) { it.repintar(); it.como = como; }
    return { id: def.id, tela: it.tela, meio: it.meio, desvio: def.desvio, visivel: it.visivel };
  });
}

// Jeito do ícone na planta (forma, aparencia, w, h e icone na abertura). Sem escolha: ícone à vista; porta ou janela sem aparelho, invisível
export function jeito(def) {
  const forma = ["circulo", "retangulo"].includes(def.forma) ? def.forma : "ponto", n = (v, p) => (Number(v) > 0 ? Number(v) : p);
  let ap = ["icone", "hover", "invisivel"].includes(def.aparencia) ? def.aparencia : ehRigida(def.tipo) && !def.camadas[0]?.entidade && !def.desvio ? "invisivel" : "icone";
  if (forma !== "ponto" && ap === "icone") ap = "invisivel";
  return { forma, ap, w: n(def.w, forma === "retangulo" ? 8 : 6), h: n(def.h, 12) };
}

const icone = (def, aberta) => def.icone || ({ janela: aberta ? "mdi:window-open-variant" : "mdi:window-closed-variant", porta: aberta ? "mdi:door-open" : "mdi:door-closed", portao: aberta ? "mdi:gate-open" : "mdi:gate" }[MODELOS[def.tipo].classe]);

const ICONE_RIGIDA = (def) => `<ha-icon icon="${icone(def, false)}" style="--mdc-icon-size:20px;filter:drop-shadow(0 1px 3px rgba(0,0,0,.8));pointer-events:none"></ha-icon><span style="position:absolute;top:31px;font:500 12px/1 var(--ha-font-family-body,Roboto,sans-serif);text-shadow:0 1px 3px rgba(0,0,0,.9);pointer-events:none"></span>`;

// Pedaços da imagem (em pontos do mapa) que cobrem os pontos dados, sem se sobrepor: cada um vira uma tela pequena.
// Uma tela só, do tamanho da planta, pesa e o navegador pode deixar partes dela sem desenhar.
function pedacos(px, mw, mh) {
  const B = 12, cw = Math.ceil(mw / B), ch = Math.ceil(mh / B), m = new Uint8Array(cw * ch), out = [];
  for (const i of px) m[Math.floor(Math.floor(i / mw) / B) * cw + Math.floor((i % mw) / B)] = 1;
  for (let s = 0; s < m.length; s++) {
    if (m[s] !== 1) continue;
    const fila = [s], b = [cw, ch, 0, 0]; m[s] = 2;
    while (fila.length) {
      const c = fila.pop(), x = c % cw, y = (c - x) / cw;
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + dx, v = y + dy; if (u >= 0 && v >= 0 && u < cw && v < ch && m[v * cw + u] === 1) { m[v * cw + u] = 2; fila.push(v * cw + u); } }
    }
    out.push(b);
  }
  for (let junto = true; junto;) { // caixas que se cruzam viram uma
    junto = false;
    for (let i = 0; i < out.length && !junto; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      if (a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3]) continue;
      out[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; out.splice(j, 1); junto = true; break;
    }
  }
  return out.map((b) => [b[0] * B, b[1] * B, Math.min(mw, (b[2] + 1) * B), Math.min(mh, (b[3] + 1) * B)]);
}

// Que pontos do pedaço cada porta ou cortina muda, e a caixa deles: ao mover uma, só isso é refeito
function indexar(a) {
  a.por = new Map(); a.todos = [];
  for (let n = 0; n < a.px.length;) {
    let e = n; const its = new Set();
    while (e < a.px.length && a.px[e] === a.px[n]) its.add(a.par[e++].it);
    const x = a.px[n] % a.w, y = (a.px[n] - x) / a.w;
    for (const it of its) { const q = a.por.get(it) || a.por.set(it, { g: [], b: [a.w, a.h, -1, -1] }).get(it), b = q.b; q.g.push(n); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
    a.todos.push(n); n = e;
  }
  return a;
}
const novaTela = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

/* ---------- ligação com o card ---------- */
export class CoCortinas {
  constructor(card) {
    this.card = card; this.itens = []; this.de = null; this.raf = 0;
    try { this.teste = JSON.parse(localStorage.getItem(CHAVE) || "{}") || {}; } catch (e) { this.teste = {}; }
  }

  // Refaz a geometria só quando a configuração muda; o resto do tempo reaproveita as telas prontas
  _montar() {
    let sh = this.card._config?.sh3d;
    const foto = this.card.shadowRoot?.querySelector(".base-image");
    const prop = foto?.naturalWidth ? foto.naturalHeight / foto.naturalWidth : 0; // a proporção vem da própria imagem
    if (!prop) { foto?.addEventListener("load", () => this.ligar(), { once: true }); if (!this.itens.length) return; }
    if (this.de === sh && (!prop || this.prop === prop) && this.natal === !!this.card._natalAtivo()) return;
    this.de = sh; this.natal = !!this.card._natalAtivo(); this.prop = prop || this.prop;
    // o card relê a casa a toda hora (objeto novo, conteúdo igual): só refaz se a câmera, as cortinas ou a casa mudaram
    const natal = !!this.card._natalAtivo(); // peça de Natal só existe na foto quando o Natal está ativo
    const marca = JSON.stringify([natal, sh?.camera, sh?.aberturas || sh?.cortinas, sh?.paredes, sh?.portas, sh?.moveis, sh?.comodos, sh?.luzes, this.card._config.ligacoes?.luzes, this.prop]);
    if (this.marca === marca) return;
    this.marca = marca;
    this.fechar();
    for (const k of this.cortes || []) if (k.propria) k.tela.remove();
    this.cortes = []; this.fotos = this.fotos || {}; this.preparo = new Map(); this.mapa = null;
    this.folhas?.remove(); this.luzes?.remove(); this.folhas = this.luzes = null;
    for (const it of this.itens) it.botao.remove();
    this.itens = [];
    const cam = sh?.camera;
    if (!cam || !listaDe(sh).length) return;
    const lista = listaDe(sh), porVao = new Map();
    sh = semCortina(sh, natal);
    const W = LARGURA, H = Math.round(LARGURA * this.prop);
    const c = camera(cam, W, H), C = [cam.x, cam.y, cam.z];
    for (const def of lista) {
      const it = montarItem(def, sh, c, C, W, H), { geo, jan } = it;
      const lidas = def.camadas.map((k, i) => this._ler(def, i));
      it.pos = lidas.slice(); it.alvo = lidas.slice();
      it.botao = this._botao(it);
      it.repintar = () => { if (this.itens.includes(it)) this._pintar(it); };
      if (jan) { // o vão, medido a partir da cortina, e o cômodo do outro lado (rua: nenhum)
        const par = ehRigida(def.tipo) ? null : paredeDe(sh, def), ov = par ? par.o : (jan.p.x - def.p0[0]) * geo.n[0] + (jan.p.y - def.p0[1]) * geo.n[1], [fx, fy] = geo.mundo(jan.s, ov - 25);
        const rep = porVao.get(jan.p) || 0; porVao.set(jan.p, rep + 1); it.botao.style.marginLeft = `${rep * 40}px`; // duas no mesmo vão: ícones lado a lado
        if (!ehVidro(def)) it.vao = { p: jan.p, s: jan.s, o: ov, m: jan.p.largura / 2, z0: jan.p.elevacao || 0, z1: (jan.p.elevacao || 0) + jan.p.altura, meio: geo.mundo(jan.s, ov) };
        it.rep = rep; it.dentro = [].concat(def.comodo);
        it.fora = (sh.comodos || []).filter((k) => !it.dentro.includes(k.nome) && noPoligono(k.pontos, fx, fy)).map((k) => k.nome);
      }
      this.itens.push(it);
    }
    this.itens.sort(porDistancia(C));
    this.cena3d = { sh, c, C, W, H, livre: ocultadores({ ...sh, moveis: [] }) };
  }

  // O ponto da casa (x, y, z) e o cômodo de cada pedaço da imagem: depende só da câmera e da planta, calculado uma vez
  _mapaPontos() {
    if (this.mapa) return this.mapa;
    const { sh, c, C, W, H } = this.cena3d, acha = primeiroPonto(sh, this.itens.filter((i) => i.vao).map((i) => i.vao.p));
    const mw = Math.ceil(W / PASSO), mh = Math.ceil(H / PASSO), v = new Float32Array(mw * mh * 3).fill(NaN), q = new Int16Array(mw * mh).fill(-1);
    const qs = (sh.comodos || []).map((k) => { const x = k.pontos.map((p) => p[0]), y = k.pontos.map((p) => p[1]); return { p: k.pontos, x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }; });
    const F = 14, viz4 = [[F, 0], [-F, 0], [0, F], [0, -F]]; // face da parede: fica no cômodo encostado nela, do lado de quem olha (a parede pode ser mais fina que F)
    const sala = (Q) => {
      const vx = C[0] - Q[0], vy = C[1] - Q[1], viz = [[0, 0], ...viz4.slice().sort((a, b) => b[0] * vx + b[1] * vy - a[0] * vx - a[1] * vy)];
      for (const [dx, dy] of viz) for (let r = 0; r < qs.length; r++) {
        const a = qs[r], x = Q[0] + dx, y = Q[1] + dy;
        if (x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1 && noPoligono(a.p, x, y)) return r;
      }
      return -1;
    };
    // a superfície em que o ponto está: cômodo + topo de parede (1), chão (2) ou o resto (3); 0 = fora da imagem
    const alto = Math.max(...(sh.paredes || []).map((p) => p[4]), 0) - 1, sup = (Z, r) => (Z === Z ? (r + 1) * 4 + (Z >= alto ? 1 : Z < 1 ? 2 : 3) : 0);
    for (let j = 0, i = 0; j < mh; j++) for (let k = 0; k < mw; k++, i++) {
      const Q = acha(C, c.raio((k + 0.5) * PASSO, (j + 0.5) * PASSO));
      if (!Q) continue;
      v[3 * i] = Q[0]; v[3 * i + 1] = Q[1]; v[3 * i + 2] = Q[2]; q[i] = sala(Q);
    }
    const finos = new Map(), fino = (i) => { // 16 amostras de um ponto na divisa de duas superfícies: 4 em cada quarto
      let r = finos.get(i);
      if (!r) { const k = i % mw, j = (i - k) / mw; r = Array.from({ length: 16 }, (_, t) => { const n = t >> 2, Q = acha(C, c.raio((k + 0.125 + 0.5 * (n & 1) + 0.25 * (t & 1)) * PASSO, (j + 0.125 + 0.5 * (n >> 1) + 0.25 * ((t >> 1) & 1)) * PASSO)); return Q ? sup(Q[2], sala(Q)) : 0; }); finos.set(i, r); }
      return r;
    };
    return (this.mapa = { mw, mh, v, q, nomes: (sh.comodos || []).map((k) => k.nome), sup, fino });
  }

  // Lâmpadas de uma camada: pelo nome ligado à entidade; se não casar, pelas palavras do nome ou da imagem
  _lampadas(l) {
    const cfg = this.card._config, luzes = cfg.sh3d.luzes || [], nomes = Object.entries(cfg.ligacoes?.luzes || {}).filter(([, v]) => v?.entity === l.controlEntity).map(([k]) => k);
    let a = luzes.filter((z) => nomes.some((n) => z.nome === n || z.nome.startsWith(`${n} `)));
    if (!a.length) {
      const arq = [l.on, l.map, ...Object.values(l.images || {})].filter(Boolean).map((u) => { try { return decodeURIComponent(u.split("/").pop().split("?")[0]); } catch (e) { return ""; } });
      const chaves = [...nomes, ...arq].map(palavras);
      a = luzes.filter((z) => { const w = palavras(z.nome); return chaves.some((c) => contido(c, w) || contido(w, c)); });
    }
    return a.flatMap((z) => (z.pontos || []).slice(0, 3));
  }

  // Que pedaços da imagem a camada ilumina ATRAVÉS de um vão com cortina (não depende da abertura: guardado)
  _preparar(l) {
    const lamps = this._lampadas(l), pares = [], chave = JSON.stringify(lamps); // mesma lâmpada em duas camadas: uma conta só
    if (this.preparo.has(chave)) return this.preparo.get(chave);
    const r = [];
    lamps.forEach((lp, j) => this.itens.forEach((it, n) => {
      if (!it.vao) return;
      const g = it.geo, d = it.def, dx = lp[0] - d.p0[0], dy = lp[1] - d.p0[1], lo = dx * g.n[0] + dy * g.n[1], ls = dx * g.u[0] + dy * g.u[1], v = it.vao;
      if (Math.abs(lo - v.o) < 12) return;
      const lado = lo > v.o ? 1 : -1; // a lâmpada enxerga o vão?
      const ve = [-0.8, 0, 0.8].some((a) => [0.2, 0.8].some((b) => { const [x, y] = g.mundo(v.s + v.m * a, v.o + lado * 6); return this.cena3d.livre([x, y, v.z0 + (v.z1 - v.z0) * b], lp) > 0; }));
      if (ve) pares.push({ j, n, it, L: [ls, lo, lp[2]], lado, rebate: lado > 0 ? it.fora : it.dentro, ate: Math.max(...d.camadas.map((c) => c.o + (c.amp || 0) + 0.8)) });
    }));
    if (pares.length) {
      const { mw, mh, v, q, nomes } = this._mapaPontos(), px = [], par = [], so = [];
      for (let i = 0; i < mw * mh; i++) {
        const X = v[3 * i];
        if (X !== X) continue;
        const Y = v[3 * i + 1], Z = v[3 * i + 2], nome = nomes[q[i]];
        for (const p of pares) {
          const d = p.it.def, g = p.it.geo, w = p.it.vao, dx = X - d.p0[0], dy = Y - d.p0[1], s = dx * g.u[0] + dy * g.u[1], o = dx * g.n[0] + dy * g.n[1];
          let tipo = 0, pe = SUAVE[0];
          if (p.lado > 0 && o < p.ate + SUAVE[1] && o > -SUAVE[1]) { // quanto o ponto anda para longe da parede até o vizinho
            for (const e of [-1, 1, -mw, mw]) { const r = i + e; if (r >= 0 && r < mw * mh && q[r] === q[i]) { const m = Math.abs((v[3 * r] - X) * g.n[0] + (v[3 * r + 1] - Y) * g.n[1]); if (m < SUAVE[1]) pe = Math.max(pe, m); } }
          }
          // câmera do lado de fora da porta: o batente e o que se vê pela fresta em volta da folha também são tapados por ela
          if (ehRigida(d.tipo) && p.it.Cl[1] * p.lado < 0 && (o - w.o) * p.lado > -12) {
            const h = lim((w.o - o) / (p.it.Cl[1] - o), 0, 1), sv = s + (p.it.Cl[0] - s) * h, zv = Z + (p.it.Cl[2] - Z) * h;
            if (Math.abs(sv - w.s) <= w.m + 4 && zv >= w.z0 - 4 && zv <= w.z1 + 6) { px.push(i); par.push(p.visto || (p.visto = { ...p, L: p.it.Cl, olho: true })); so.push(s, o, Z, pe); }
          }
          const junto = (p.lado > 0 ? p.it.dentro : p.it.fora).includes(nome) && !p.rebate.includes(nome); // no mesmo cômodo da lâmpada: a luz não precisou do vão
          if ((o - w.o) * p.lado < 0 && !junto) { // do outro lado do vão
            const h = (w.o - o) / (p.L[1] - o), sv = s + (p.L[0] - s) * h, zv = Z + (p.L[2] - Z) * h;
            if (Math.abs(sv - w.s) <= w.m + 2 && zv >= w.z0 - 2 && zv <= w.z1 + 2) tipo = 1;
            else { const b = 6 + 30 * h; if (p.rebate.includes(nome) || (Math.abs(sv - w.s) <= w.m + b && zv >= w.z0 - b && zv <= w.z1 + b)) tipo = 2; } // a lâmpada tem tamanho: a borda do facho também passou pelo vão
          } else if (p.lado > 0 && o < p.ate + pe && s > -5 && s < g.L + 5 && Z >= d.z0 && Z <= d.z1 - (SOBE(d) ? 16 : 8)) tipo = 1; // entre o tecido e o vidro
          if (!tipo) continue;
          px.push(i); par.push(tipo === 1 ? p : p.reb || (p.reb = { ...p, rebatida: true })); so.push(s, o, Z, pe);
        }
      }
      const caixas = px.length ? pedacos(px, mw, mh) : [], partes = caixas.map(() => ({ px: [], par: [], so: [] }));
      for (let n = 0, q = -1, z = -1; n < px.length; n++) {
        const i = px[n];
        if (i !== q) { const k = i % mw, j = (i - k) / mw; z = caixas.findIndex((c) => k >= c[0] && k < c[2] && j >= c[1] && j < c[3]); q = i; }
        const [x0, y0, x1] = caixas[z], k = i % mw;
        partes[z].px.push(((i - k) / mw - y0) * (x1 - x0) + k - x0); partes[z].par.push(par[n]); partes[z].so.push(so[4 * n], so[4 * n + 1], so[4 * n + 2], so[4 * n + 3]);
      }
      caixas.forEach(([x0, y0, x1, y1], z) => { const q = partes[z]; r.push(indexar({ x0, y0, w: x1 - x0, h: y1 - y0, n: lamps.length, itens: new Set(q.par.map((p) => p.it)), px: Int32Array.from(q.px), par: q.par, so: Float32Array.from(q.so) })); });
    }
    this.preparo.set(chave, r);
    return r;
  }

  // Põe a sombra das cortinas em cada luz acesa. Foto da luz: o pedaço sai da imagem e volta numa tela já sombreada.
  // Led RGB e pisca-pisca (grupo próprio, somado à planta): um véu preto dentro do grupo apaga a parte barrada
  _cortarLuz(cena) {
    const card = this.card, { W, H } = this.cena3d || {}, pc = (v, t) => `${(v / t) * 100}%`, antes = new Map((this.cortes || []).map((k) => [k.chave, k]));
    this.cortes = []; this.inteiras = new Map(); this.niveis = new Map(); // niveis: brilho de cada foto (0 a 1)
    const corte = (chave, a, foto, extra, propria) => { // o que já estava pronto (mesma luz, mesmo pedaço) é aproveitado
      let k = antes.get(chave); antes.delete(chave);
      if (!k) { k = { chave, a, foto, propria, tela: novaTela(1, 1), pos: new Map() }; k.tela.className = "co-cortina-luz"; }
      if (propria) k.tela.style.cssText = `position:absolute;left:${pc(a.x0 * PASSO, W)};top:${pc(a.y0 * PASSO, H)};width:${pc(a.w * PASSO, W)};height:${pc(a.h * PASSO, H)};pointer-events:none;${extra}`;
      this.cortes.push(k); this._sombrear(k);
      return k.tela;
    };
    const imgs = W ? [...cena.querySelectorAll("img.light-layer")] : [], grupos = W ? [...cena.querySelectorAll(".rgb-layer, .light-dif")] : [];
    for (const l of W ? card._layerDefinitions() : []) {
      const src = card._versioned(l.type === "rgb" ? l.map : l.type === "color" ? l.images[card._state(l.colorEntity)] : l.on);
      if (!src) continue;
      const alvos = imgs.filter((e) => e.getAttribute("src") === src), gr = grupos.filter((e) => [...e.querySelectorAll("img")].some((i) => i.getAttribute("src") === src));
      if (!alvos.length && !gr.length) continue; // apagada
      const lista = this._preparar(l);
      if (!lista.length) continue;
      gr.forEach((e, n) => lista.forEach((a, i) => e.append(corte(`v|${src}|${n}|${i}`, a, null, "", true))));
      if (!alvos.length) continue;
      let foto = this.fotos[src];
      if (!foto) { foto = this.fotos[src] = new Image(); foto.addEventListener("load", () => this.ligar(), { once: true }); foto.src = src; }
      if (!foto.complete || !foto.naturalWidth) continue; // até carregar, fica a imagem inteira
      const furo = !alvos.some((e) => e.classList.contains("pisca")) ? "" : lista.map((a) => { const x0 = pc(a.x0 * PASSO + 1, W), x1 = pc((a.x0 + a.w) * PASSO - 1, W), y0 = pc(a.y0 * PASSO + 1, H), y1 = pc((a.y0 + a.h) * PASSO - 1, H); return `${x0} ${y0}, ${x1} ${y0}, ${x1} ${y1}, ${x0} ${y1}, ${x0} ${y0}, 0 0`; }).join(", ");
      alvos.forEach((img, n) => {
        const estilo = (img.dataset.estilo = img.dataset.estilo ?? (img.getAttribute("style") || "")), pisca = img.classList.contains("pisca");
        if (pisca) lista.forEach((a, i) => { const tela = corte(`p|${src}|${n}|${i}`, a, foto, `mix-blend-mode:lighten;${estilo}`, true); tela.className = `co-cortina-luz ${img.className.replace("light-layer", "")}`; if (tela.parentNode !== img.parentNode) img.after(tela); const m = tela.getAnimations?.()[0], o = img.getAnimations?.()[0]; if (m && o) m.currentTime = o.currentTime; }); // pisca junto com a foto dela
        else { // a foto inteira passa para a tela da luz: o navegador não precisa recortar nada
          if (!n) { this.niveis.set(foto, +img.style.opacity || 1); this.inteiras.set(foto, lista); lista.forEach((a, i) => corte(`f|${src}|${i}`, a, foto, "", false)); }
          img.style.visibility = "hidden"; return;
        }
        img.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${furo})`;
      });
    }
    for (const k of antes.values()) if (k.propria) k.tela.remove();
    // todas as luzes em foto numa tela só: muitas camadas sobrepostas pesam e o navegador deixa de desenhar partes
    if (this.cortes.some((k) => !k.propria)) {
      if (!this.luzes) { this.luzes = novaTela(W, H); this.luzes.className = "co-cortina-luz"; this.luzes.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:lighten"; }
      this._comporLuz([0, 0, W, H]);
      const ult = imgs[imgs.length - 1]; if (ult && this.luzes.previousElementSibling !== ult) ult.after(this.luzes);
    } else { this.luzes?.remove(); this.luzes = null; }
  }

  _comporLuz([x, y, w, h]) {
    const g = this.luzes?.getContext("2d");
    if (!g) return;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.clearRect(x, y, w, h); g.globalCompositeOperation = "lighten";
    const { W, H } = this.cena3d;
    for (const [foto, lista] of this.inteiras) { // fora dos pedaços sombreados, a foto como ela é
      const ex = foto.naturalWidth / W, ey = foto.naturalHeight / H;
      if (lista.some((a) => x >= a.x0 * PASSO && y >= a.y0 * PASSO && x + w <= (a.x0 + a.w) * PASSO && y + h <= (a.y0 + a.h) * PASSO)) continue;
      g.save(); g.beginPath(); g.rect(x, y, w, h); for (const a of lista) g.rect(a.x0 * PASSO, a.y0 * PASSO, a.w * PASSO, a.h * PASSO); g.clip("evenodd"); g.globalAlpha = this.niveis.get(foto) ?? 1;
      g.beginPath(); g.rect(x, y, w, h); g.clip(); g.drawImage(foto, x * ex, y * ey, w * ex, h * ey, x, y, w, h); g.restore();
    }
    for (const k of this.cortes) { const X = k.a.x0 * PASSO, Y = k.a.y0 * PASSO; if (!k.propria && X < x + w && X + k.tela.width > x && Y < y + h && Y + k.tela.height > y) { g.globalAlpha = this.niveis.get(k.foto) ?? 1; g.drawImage(k.tela, X, Y); } }
    g.restore();
  }

  // Portas e cortinas numa tela só; ao mover uma, refaz só o pedaço dela
  _comporFolhas(it) {
    const { W, H } = this.cena3d, g = (this.folhas = this.folhas || Object.assign(novaTela(W, H), { className: "co-cortina" })).getContext("2d");
    const [x, y, w, h] = it ? [it.x0, it.y0, it.tela.width, it.tela.height] : [0, 0, W, H];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.clearRect(x, y, w, h);
    for (const q of this.itens) if (q.x0 < x + w && q.x0 + q.tela.width > x && q.y0 < y + h && q.y0 + q.tela.height > y) g.drawImage(q.tela, q.x0, q.y0);
    g.restore();
  }

  _quantoChega(a) { // 1 = a luz chega inteira; 0 = barrada. Refeito só onde uma porta ou cortina se moveu
    const novas = [...a.itens].filter((it) => a.pos?.get(it) !== it.pos.join());
    if (a.f && !novas.length) return a.f;
    const tudo = !a.f || novas.length === a.itens.size, f = a.f || new Float32Array(a.w * a.h).fill(1), est = new Map(), N = a.px.length;
    const pts = tudo ? a.todos : novas.length === 1 ? a.por.get(novas[0]).g : [...new Set(novas.flatMap((it) => a.por.get(it).g))];
    a.pos = new Map([...a.itens].map((it) => [it, it.pos.join()]));
    for (const it of a.itens) {
      const { def, geo, vao: w } = it, cam = def.camadas.map((c, i) => ({ o: c.o, amp: (c.amp || 0) + 0.8, passa: luzPassa(c), ab: lim(it.pos[i], 0, 100) / 100 }));
      const [s, z, r] = SOBE(def) ? [w.s, (w.z0 + w.z1) / 2, (w.z1 - w.z0) / 2] : [w.s, 100, w.m];
      est.set(it, { def, vao: w.p, L: geo.L, cam, mista: !!partesDe(def, geo.L), geral: partesDe(def, geo.L) ? 1 - Math.min(1, cam.reduce((t, c, i) => t + (1 - c.passa) * cobreParte(def, geo.L, i, c.ab, w.s, z, w.m, r), 0)) : cam.reduce((t, c) => t * (1 - (1 - c.passa) * coberto(def, geo.L, c.ab, s, z, r)), 1) }); // luz rebatida: a média do vão
    }
    // no mesmo vão (cortina + persiana metálica) as duas barram juntas; em vãos diferentes, a luz rebatida é a média
    let direta = 1, temDireta = false, reb = new Map();
    for (const ini of pts) { f[a.px[ini]] = 1; for (let i = ini; i < N && a.px[i] === a.px[ini]; i++) {
      const p = a.par[i], e = est.get(p.it);
      if (p.rebatida) reb.set(e.vao, (reb.get(e.vao) ?? 1) * e.geral);
      else {
        const s = a.so[4 * i], o = a.so[4 * i + 1], z = a.so[4 * i + 2], pe = a.so[4 * i + 3], [ls, lo, lz] = p.L;
        temDireta = true;
        let juntas = 0;
        for (const c of e.cam) { // só o tecido que fica entre o ponto e a lâmpada (com a folga das dobras)
          const verso = p.olho ? 1 : lim(((p.lado > 0 ? c.o + c.amp - o : o - c.o + c.amp) + pe) / (2 * pe), 0, 1); // 1 = todo atrás do tecido
          if (!verso) continue;
          const h = lim((c.o - o) / (lo - o), 0, 1);
          if (e.mista) { const rm = Math.max(1, LAMPADA * h); juntas += verso * (1 - c.passa) * cobreParte(e.def, e.L, e.cam.indexOf(c), c.ab, s + (ls - s) * h, z + (lz - z) * h, rm, rm); continue; }
          direta *= 1 - verso * (1 - c.passa) * coberto(e.def, e.L, c.ab, s + (ls - s) * h, z + (lz - z) * h, Math.max(1, LAMPADA * h));
        }
        if (e.mista) direta *= 1 - Math.min(1, juntas);
      }
      if (i + 1 < N && a.px[i + 1] === a.px[i] && a.par[i + 1].j === p.j) continue; // ainda a mesma lâmpada neste ponto
      let q = direta;
      if (!temDireta) { q = 0; for (const v of reb.values()) q += v / reb.size; }
      f[a.px[i]] -= (1 - q) / a.n;
      direta = 1; temDireta = false; if (reb.size) reb = new Map();
    } }
    return (a.f = f);
  }

  // Superfície de cada ponto do pedaço (L), quais ficam na divisa de duas (borda) e, nesses, a dos 4 quartos (F)
  _superficies(a) {
    if (a.sup) return a.sup;
    const { v, q, mw, sup, fino } = this._mapaPontos(), N = a.w * a.h, L = new Int16Array(N), borda = new Uint8Array(N), F = new Int16Array(16 * N);
    for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i++) { const p = (y + a.y0) * mw + x + a.x0; L[i] = sup(v[3 * p + 2], q[p]); }
    for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i++) {
      if (!x || !y || x === a.w - 1 || y === a.h - 1) borda[i] = 1;
      else for (let d = -a.w; d <= a.w && !borda[i]; d += a.w) for (let e = -1; e < 2; e++) if (L[i + d + e] !== L[i]) { borda[i] = 1; break; }
      if (borda[i]) { const r = fino((y + a.y0) * mw + x + a.x0); for (let n = 0; n < 16; n++) F[16 * i + n] = r[n]; }
    }
    // na divisa: de que vizinhos (da mesma superfície) cada ponto e cada quarto tira a média, já com o peso
    const lista = (n) => ({ ini: new Int32Array(n + 1), q: [], k: [] }), P = lista(N), Q = lista(4 * N), poe = (l, n, itens) => { const t = itens.reduce((s, x) => s + x[1], 0); for (const [q, k] of itens) { l.q.push(q); l.k.push(k / t); } l.ini[n + 1] = l.q.length; };
    for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i++) {
      const viz = []; if (borda[i]) for (let d = -1; d < 2; d++) for (let e = -1; e < 2; e++) if (x + e >= 0 && y + d >= 0 && x + e < a.w && y + d < a.h) viz.push([i + d * a.w + e, d, e]);
      poe(P, i, viz.filter(([q]) => L[q] === L[i]).map(([q, d, e]) => [q, (2 - Math.abs(d)) * (2 - Math.abs(e))]));
      for (let n = 0; n < 4; n++) { // o quarto é a média das 4 amostras: a divisa sai em meio-tom, sem dentes
        const dx = n & 1 ? 0.25 : -0.25, dy = n >> 1 ? 0.25 : -0.25, soma = new Map(), mais = (q, k) => soma.set(q, (soma.get(q) || 0) + k);
        if (borda[i]) for (let t = 0; t < 4; t++) {
          const l = F[16 * i + 4 * n + t];
          if (l % 4 === 1) { // topo de parede: segue o cômodo mais perto (a troca de lado cai no meio da parede, longe do chão dos dois)
            const px = x + dx + (t & 1 ? 0.125 : -0.125), py = y + dy + (t >> 1 ? 0.125 : -0.125), m = []; let tot = 0;
            for (let d = -3; d < 4; d++) for (let e = -3; e < 4; e++) { const X = x + e, Y = y + d, r = Y * a.w + X; if (X < 0 || Y < 0 || X >= a.w || Y >= a.h || L[r] % 4 === 1) continue; const k = 1 / (0.05 + (X - px) ** 2 + (Y - py) ** 2) ** 4; m.push([r, k]); tot += k; }
            if (m.length) for (const [r, k] of m) { if (k > tot * 0.02) mais(r, k / tot); } else mais(i, 1);
            continue;
          }
          const m = viz.filter(([q]) => L[q] === l).map(([q, d, e]) => [q, 1 / (0.05 + (e - dx) ** 2 + (d - dy) ** 2) ** 2]), tot = m.reduce((s, z) => s + z[1], 0);
          if (m.length) for (const [q, k] of m) mais(q, k / tot); else mais(i, 1);
        }
        poe(Q, 4 * i + n, [...soma]);
      }
    }
    for (const l of [P, Q]) { l.q = Int32Array.from(l.q); l.k = Float32Array.from(l.k); }
    return (a.sup = { borda, P, Q });
  }

  _sombrear(k) { // devolve o pedaço da planta que mudou (px), ou null
    const { a, tela, foto } = k, veu = !foto, e = veu ? 2 : PASSO, mud = [...a.itens].filter((it) => k.pos.get(it) !== it.pos.join());
    if (!mud.length) return null;
    const f = this._quantoChega(a), novo = !k.pos.size;
    mud.forEach((it) => k.pos.set(it, it.pos.join()));
    if (novo) { tela.width = a.w * e; tela.height = a.h * e; }
    let b = [0, 0, a.w - 1, a.h - 1];
    if (!novo) { b = [a.w, a.h, -1, -1]; for (const it of mud) { const q = a.por.get(it).b; b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])]; } }
    const cerca = (n) => [Math.max(0, b[0] - n), Math.max(0, b[1] - n), Math.min(a.w, b[2] + 1 + n), Math.min(a.h, b[3] + 1 + n)], [x0, y0, x1, y1] = cerca(6), [c0, d0, c1, d1] = cerca(5), w = x1 - x0, h = y1 - y0; // a máscara com folga: sem emenda na borda
    const m = (this.apoioM = this.apoioM || novaTela(1, 1)); m.width = 2 * w; m.height = 2 * h;
    const mg = m.getContext("2d"), im = mg.createImageData(2 * w, 2 * h), W1 = a.w, { borda, P, Q } = this._superficies(a);
    // A sombra sai lisa, mas um ponto só se mistura com os da MESMA superfície: a do chão não borra a parede, nem a luz de
    // um cômodo passa para o outro por cima dela. Na divisa, cada quarto de ponto segue a superfície em que está
    const B = (this.passaB = this.passaB?.length >= f.length ? this.passaB : new Float32Array(f.length)), [u0, t0, u1, t1] = cerca(9);
    for (let y = t0; y < t1; y++) for (let x = u0, i = y * W1 + u0; x < u1; x++, i++) {
      if (!borda[i]) { B[i] = (4 * f[i] + 2 * (f[i - 1] + f[i + 1] + f[i - W1] + f[i + W1]) + f[i - W1 - 1] + f[i - W1 + 1] + f[i + W1 - 1] + f[i + W1 + 1]) / 16; continue; }
      let s = 0; for (let n = P.ini[i], z = P.ini[i + 1]; n < z; n++) s += P.k[n] * f[P.q[n]];
      B[i] = s;
    }
    const D = im.data, grava = (o, V) => { D[o] = 255 * (veu ? 1 - V : V) + 0.5; };
    for (let y = y0; y < y1; y++) for (let x = x0, i = y * W1 + x0, o = 4 * 2 * w * 2 * (y - y0) + 3; x < x1; x++, i++, o += 8) {
      const baixo = o + 8 * w;
      if (borda[i]) { for (let n = 0; n < 4; n++) { let V = 0; for (let r = Q.ini[4 * i + n], z = Q.ini[4 * i + n + 1]; r < z; r++) V += Q.k[r] * B[Q.q[r]]; grava((n >> 1 ? baixo : o) + 4 * (n & 1), V); } continue; }
      const c = 0.5625 * B[i], e = 0.1875 * B[i - 1], r = 0.1875 * B[i + 1], t = 0.1875 * B[i - W1], u = 0.1875 * B[i + W1];
      grava(o, c + e + t + 0.0625 * B[i - W1 - 1]); grava(o + 4, c + r + t + 0.0625 * B[i - W1 + 1]); grava(baixo, c + e + u + 0.0625 * B[i + W1 - 1]); grava(baixo + 4, c + r + u + 0.0625 * B[i + W1 + 1]);
    }
    mg.putImageData(im, 0, 0);
    const g = tela.getContext("2d"), R = [c0 * e, d0 * e, (c1 - c0) * e, (d1 - d0) * e];
    g.save(); g.imageSmoothingQuality = "high"; g.beginPath(); g.rect(...R); g.clip(); g.clearRect(...R);
    if (veu) g.drawImage(m, x0 * e, y0 * e, w * e, h * e);
    else {
      const ex = foto.naturalWidth / this.cena3d.W, ey = foto.naturalHeight / this.cena3d.H;
      g.drawImage(foto, (a.x0 + c0) * PASSO * ex, (a.y0 + d0) * PASSO * ey, R[2] * ex, R[3] * ey, ...R);
      g.globalCompositeOperation = "destination-in"; g.drawImage(m, x0 * e, y0 * e, w * e, h * e);
    }
    g.restore();
    return [(a.x0 + c0) * PASSO, (a.y0 + d0) * PASSO, (c1 - c0) * PASSO, (d1 - d0) * PASSO];
  }

  _ler(def, i, atual) { // abertura em %: da entidade; sem entidade, a do teste. Entidade sem resposta: fica onde estava
    const c = def.camadas[i], ate = ateOnde(def);
    if (c.entidade) return abertura(this.card._hass?.states?.[c.entidade], c.inverter, def.giro, ate) ?? atual ?? ((def.parada ?? 100) * ate) / 100;
    const v = this.teste[def.id]?.[i];
    return Number.isFinite(v) ? Math.min(v, ate) : ((c.parada ?? def.parada ?? 0) * ate) / 100;
  }

  // A foto em ponto pequeno (um ponto por pedaço do mapa), para medir quanto cada lugar clareou. null: ainda abrindo
  _pontos(src) {
    this.pix = this.pix || new Map();
    let e = this.pix.get(src);
    if (!e) {
      e = { im: new Image() }; this.pix.set(src, e);
      e.im.onload = () => { e.ok = true; this.ligar(); }; e.im.onerror = () => { e.falha = true; }; e.im.src = src;
    }
    if (e.falha || !e.ok) return null;
    const { mw, mh } = this._mapaPontos();
    if (e.w !== mw || e.h !== mh) {
      const t = novaTela(mw, mh), g = t.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(e.im, 0, 0, mw, mh);
      try { e.d = g.getImageData(0, 0, mw, mh).data; } catch (x) { e.falha = true; return null; }
      e.w = mw; e.h = mh;
    }
    return e.d;
  }

  // Luzes que a planta mostra acesas agora, do jeito que o card as pinta
  _acesas() {
    const card = this.card, r = [];
    for (const l of card._layerDefinitions()) {
      if (l.type === "rgb") {
        const v = card._rgbView(card._resolveCfg(l));
        if (v && l.map) r.push({ l, src: card._versioned(l.map), base: l.mapBase ? card._versioned(l.mapBase) : null, cor: (String(v.color).match(/\d+(\.\d+)?/g) || [255, 255, 255]).slice(0, 3).map((x) => x / 255), nivel: card._nivelBrilho(v.brightness) });
        continue;
      }
      const luz = l.type === "color" ? l.controlEntity : l.entity, src = card._isOn(luz) && card._versioned(l.type === "color" ? l.images[card._state(l.colorEntity)] : l.on);
      if (src) r.push({ l, src, nivel: (String(luz).startsWith("light.") ? card._nivelBrilho(card._attr(luz, "brightness")) : 1) * (l.piscar ? 0.5 : 1) });
    }
    const cs = card._config.sh3d.luzes || [];
    for (const a of r) { const pts = this._lampadas(a.l); a.comodos = cs.filter((z) => (z.pontos || []).some((p) => pts.includes(p))).map((z) => z.comodo); }
    return r;
  }

  // Onde medir a luz de cada lado: a parede do vão; sem parede à vista, o chão perto. Em FAIXAS ao longo da peça
  _medidas(it, lado) {
    const c = (it.medidas = it.medidas || {});
    if (c[lado]) return c[lado];
    const { v, q, nomes } = this._mapaPontos(), quais = lado > 0 ? it.dentro || [].concat(it.def.comodo) : it.fora || [], ids = new Set(nomes.map((n, i) => (quais.includes(n) ? i : -1)).filter((i) => i >= 0));
    const { geo, def } = it, L = geo.L, parede = [], chao = [], longe = Math.max(60, L * 0.4);
    if (ids.size) for (let i = 0; i < q.length; i++) {
      if (!ids.has(q[i])) continue;
      const dx = v[3 * i] - def.p0[0], dy = v[3 * i + 1] - def.p0[1], s = dx * geo.u[0] + dy * geo.u[1], o = (dx * geo.n[0] + dy * geo.n[1]) * lado, z = v[3 * i + 2];
      if (s < -longe || s > L + longe) continue;
      if (z > 5 && z < def.z1 + 15 && o > -22 && o < 12) parede.push([i, s]); else if (z < 1 && o > 15 && o < 160) chao.push([i, s]);
    }
    const usa = parede.length >= 40 ? parede : chao;
    const faixas = Array.from({ length: FAIXAS }, () => []);
    for (const [i, s] of usa) faixas[lim(Math.floor((s / L) * FAIXAS), 0, FAIXAS - 1)].push(i);
    const menos = (f, t) => { const k = Math.max(1, Math.floor(f.length / t)); return f.filter((_, n) => n % k === 0); };
    return (c[lado] = { faixas: faixas.map((f) => menos(f, 60)), chao: menos(chao.map((x) => x[0]), 80) });
  }

  // Quantas vezes cada faixa ficou mais clara que na planta apagada: [r, g, b] por faixa (1 = nada mudou)
  _clareou(it, lado, acesas) {
    const base = this._pontos(this.card._versioned(this.card._baseImage()));
    if (!base || !acesas.length) return null;
    const quais = lado > 0 ? it.dentro || [].concat(it.def.comodo) : it.fora || [], { mw } = this._mapaPontos();
    const fotos = acesas.map((a) => ({ ...a, d: this._pontos(a.src), b: a.base && this._pontos(a.base), aqui: a.comodos.some((k) => quais.includes(k)), cortes: (this.cortes || []).filter((k) => k.chave.startsWith(`f|${a.src}|`) || k.chave.startsWith(`v|${a.src}|0|`)) })).filter((a) => a.d && (!a.base || a.b));
    if (!fotos.length) return null;
    const passa = (a, i) => { // luz de outro cômodo: o que as portas e cortinas deixam chegar
      const x = i % mw, y = (i - x) / mw;
      for (const { a: c } of a.cortes) if (c.f && x >= c.x0 && x < c.x0 + c.w && y >= c.y0 && y < c.y0 + c.h) return c.f[(y - c.y0) * c.w + x - c.x0];
      return 1;
    };
    // medido no chão em frente: na parede atrás do tecido, a sombra é dele mesmo
    const { faixas: onde, chao } = this._medidas(it, lado), lugar = chao.length > 9 ? chao : onde.flat(), passou = fotos.map((a) => (a.aqui || !lugar.length ? 1 : lugar.reduce((t, i) => t + passa(a, i), 0) / lugar.length));
    const faixas = onde.map((f) => {
      if (f.length < 4) return null;
      const r = f.map((i) => { return [0, 1, 2].map((c) => {
        const B = base[4 * i + c]; let D = B;
        fotos.forEach((a, n) => {
          const F = a.d[4 * i + c];
          if (a.cor) { const m = a.b ? Math.max(0, (F - a.b[4 * i + c]) * 1.0417 - 10.6) : F; D = 255 - (255 - D) * (1 - (m / 255) * a.cor[c] * a.nivel * passou[n]); }
          else D = Math.max(D, B + Math.max(0, F * passou[n] - B) * a.nivel);
        });
        return [(D + 6) / (B + 6), D + 6];
      }); }).map((x) => { // quanto clareou e a cor da luz (a planta apagada já tem um tom próprio: vale meio a meio)
        const m = (k) => (x[0][k] + x[1][k] + x[2][k]) / 3, a = m(0), b = m(1);
        return a < 1.02 ? [a, a, a] : x.map((y) => a * Math.sqrt((y[0] / a) * (y[1] / b)));
      });
      return [0, 1, 2].map((c) => { const l = r.map((x) => x[c]).sort((x, y) => x - y); return l[l.length >> 1]; }); // o do meio: a lâmpada em si não conta
    });
    if (!faixas.some(Boolean)) return null;
    const acha = (i) => { for (let d = 0; d < FAIXAS; d++) { if (faixas[i - d]) return faixas[i - d]; if (faixas[i + d]) return faixas[i + d]; } return null; };
    const todas = faixas.map((f, i) => f || acha(i)), md = (f) => (f[0] + f[1] + f[2]) / 3, cor = [0, 1, 2].map((c) => todas.reduce((t, f) => t + f[c] / md(f), 0) / FAIXAS);
    return todas.map((f) => cor.map((x) => x * md(f))); // o brilho muda ao longo da peça; a cor da luz é uma só
  }

  // A luz em cima da peça, dos dois lados (ver pincel). Guardada até mudar alguma luz, porta ou cortina
  _luz(def) {
    const it = this.itens.find((i) => i.def === def), acesas = (this.acesas = this.acesas || this._acesas()), chave = `${this.vezLuz}|${this.itens.map((i) => (i === it ? "" : i.pos.join())).join(";")}`;
    if (it?.luzDe === chave) return it.luz;
    const m = this._claridade(0), L = it.geo.L, lados = acesas.length ? [1, -1].map((s) => this._clareou(it, s, acesas)) : [null, null];
    const faz = (V0, r) => { if (!r) return () => V0; const v = r.map((x) => x.map((k, c) => Math.min(1.02, V0[c] * k))); return (s) => { const q = lim((s / L) * FAIXAS - 0.5, 0, FAIXAS - 1), i = Math.min(FAIXAS - 2, Math.floor(q)), t = q - i; return v[i].map((x, c) => x + (v[i + 1][c] - x) * t); }; };
    const meio = lados[0]?.[FAIXAS >> 1] || [1, 1, 1];
    it.luz = { ...m, L, A: faz(m.A0, lados[0]), B: faz(m.B0, lados[1]), T: m.T.map((x, c) => Math.min(1.02, x * (1 + (meio[c] - 1) * 0.35))) }; it.luzDe = chave;
    return it.luz;
  }
  // Foto de fundo clara (de dia): o que é desenhado clareia junto. Na foto escura de sempre, nada muda
  _dia() {
    const foto = this.card.shadowRoot?.querySelector(".base-image"), src = foto?.currentSrc || foto?.src;
    if (!foto?.naturalWidth || this.diaDe === src) return this.dia || 0;
    this.diaDe = src;
    try {
      const c = document.createElement("canvas"); c.width = 64; c.height = 32;
      const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(foto, 0, 0, 64, 32);
      const d = g.getImageData(0, 0, 64, 32).data, l = []; for (let i = 0; i < d.length; i += 4) l.push(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]);
      this.dia = lim((l.sort((a, b) => a - b)[l.length >> 1] - 45) / 125, 0, 0.75);
    } catch (e) { this.dia = 0; }
    return this.dia;
  }
  _claridade(acesa) { // na vista de frente do controle, 1 = cômodo aceso
    const dia = this._dia(), m = (v) => (dia ? 1 - (1 - v) * (1 - dia) : v);
    return luzFixa(m(0.17 + 0.6 * acesa), m(0.15 + 0.05 * acesa), m(0.2 + 0.08 * acesa), acesa ? [1, 0.965, 0.9] : [1, 0.98, 0.93]);
  }

  _pintar(it) {
    pintarItem(it, it.pos, this._luz(it.def));
    if (!this.montando) this._comporFolhas(it);
    for (const k of this.cortes || []) if (k.a.itens.has(it)) { const q = this._sombrear(k); if (q && !k.propria) this._comporLuz(q); }
    if (this.aberta === it) this._pintarFrente();
    this._rotulo(it);
  }

  // Porta, janela e portão com aparelho: o ícone mostra aberta ou fechada; no meio do caminho, quanto está aberta
  _rotulo(it) {
    if (!ehRigida(it.def.tipo) || !it.botao) return;
    const a = Math.round(it.pos[0]), c = it.def.camadas[0], st = c.entidade && this.card._hass?.states?.[c.entidade], sem = c.entidade && (!st || ["unavailable", "unknown"].includes(st.state));
    const toda = ateOnde(it.def) - 2, chave = `${a > 2}|${a}|${sem}|${toda}`;
    if (it.rot === chave) return;
    it.rot = chave;
    const txt = sem ? "sem resposta" : a <= 2 ? "fechada" : a >= toda ? "aberta" : `${a}% aberta`, masc = MODELOS[it.def.tipo].classe === "portao" ? txt.replace("fechada", "fechado").replace("aberta", "aberto") : txt;
    it.botao.title = `${it.def.nome}: ${masc}`; it.botao.setAttribute("aria-label", `${it.def.nome}: ${masc}`);
    if (!c.entidade && !it.comIcone) return;
    it.botao.querySelector("ha-icon")?.setAttribute("icon", icone(it.def, a > 2)); it.botao.style.opacity = sem ? 0.5 : "";
    const rot = it.botao.querySelector("span"); if (rot) rot.textContent = !sem && a > 2 && a < toda ? `${a}%` : "";
  }

  // Depois de cada desenho do card: põe as telas de volta na cena (acima das luzes, abaixo dos botões)
  ligar() {
    this._montar();
    const cena = this.card.shadowRoot?.querySelector(".floorplan-scene");
    if (!cena) return;
    if (!this.itens.length) return;
    this._cortarLuz(cena);
    this.acesas = this._acesas(); this.vezLuz = JSON.stringify([this.card._baseImage(), this._dia(), this.acesas.map((a) => [a.src, a.nivel, a.cor, !!this.pix?.get(a.src)?.ok]), !!this.pix?.get(this.card._versioned(this.card._baseImage()))?.ok]);
    const camadas = cena.querySelectorAll(".base-image, .light-layer, .rgb-layer, .light-dif, .co-cortina-luz"), depois = [...camadas].filter((e) => e.parentNode === cena).pop();
    this.montando = true; // uma composição só no fim
    // botão da mesma entidade no mesmo ponto: fica o da cortina, que abre o controle; de outra entidade: o da cortina vai para o lado
    const botoes = [...cena.querySelectorAll(".light-button:not(.area):not(.ap-invisivel)")].map((e) => ({ e, p: [parseFloat(e.style.left), parseFloat(e.style.top)] })).filter(({ e, p }) => {
      const mesmo = this.itens.some((it) => { const d = it.def.desvio || [0, 0]; return it.def.camadas.some((c) => c.entidade && c.entidade === e.dataset.entity) && jeito(it.def).ap === "icone" && Math.hypot(it.meio[0] + d[0] - p[0], (it.meio[1] + d[1] - p[1]) / 2) < 1.8; });
      if (mesmo) e.style.display = "none";
      return !mesmo;
    });
    const lug = lugares(this.itens.map((it) => ({ meio: it.meio, desvio: it.def.desvio, fora: !!MODELOS[it.def.tipo]?.fixa || (!!it.def.aparencia && jeito(it.def).ap === "invisivel") })), botoes.map((b) => b.p));
    for (const [n, it] of this.itens.entries()) {
      const { x, y, px, junto } = lug[n], b = it.botao;
      b.style.left = `${x}%`; b.style.top = `${y}%`; b.style.marginLeft = px ? `${px * 36}px` : "";
      // sem aparelho não tem ícone (toca-se na folha), a não ser que outro botão esteja em cima ou a pessoa tenha escolhido o lugar
      if (ehRigida(it.def.tipo) && !it.def.camadas[0].entidade && !it.def.aparencia && (junto || it.def.desvio) && !it.comIcone) { it.comIcone = true; it.rot = ""; b.innerHTML = ICONE_RIGIDA(it.def); }
      if (!MODELOS[it.def.tipo]?.fixa) cena.append(b); // só vidro: nada para tocar
      it.def.camadas.forEach((c, i) => { if (c.entidade) it.alvo[i] = this._ler(it.def, i, it.alvo[i]); });
      this._pintar(it);
    }
    this.montando = false; this._comporFolhas();
    this.folhas.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none";
    if (depois?.parentNode === cena) { if (depois.nextElementSibling !== this.folhas) depois.after(this.folhas); } else cena.append(this.folhas);
    this._andar();
  }

  _andar() { // leva cada tecido até a posição pedida, sem pular (e para sozinho quando chega)
    if (this.raf) return;
    let antes = performance.now();
    const passo = (agora) => {
      this.raf = 0;
      const dt = Math.min(0.1, (agora - antes) / 1000); antes = agora;
      let falta = false;
      for (const it of this.itens) {
        let mexeu = false;
        it.alvo.forEach((a, i) => {
          const d = a - it.pos[i];
          if (!d) return;
          it.pos[i] = Math.abs(d) < 0.3 ? a : it.pos[i] + Math.sign(d) * Math.min(Math.abs(d), (ehRigida(it.def.tipo) ? 65 : 34) * dt); // tecido ~3 s de ponta a ponta; janela e porta ~1,5 s
          mexeu = true; if (it.pos[i] !== a) falta = true;
        });
        if (mexeu) this._pintar(it);
      }
      if (!falta) this.card._brilho?.ligar(); // porta que abriu ou fechou: o brilho dos aparelhos passa ou para nela
      if (falta) this.raf = requestAnimationFrame(passo);
      else if (this.acesas?.length) { this.montando = true; for (const it of this.itens) if (it.luzDe) this._pintar(it); this.montando = false; this._comporFolhas(); } // a porta que abriu muda a luz das vizinhas
    };
    this.raf = requestAnimationFrame(passo);
  }

  mover(it, i, valor, direto) {
    const v = lim(Math.round(valor), 0, 100), c = it.def.camadas[i], eid = c.entidade;
    if (eid) { // o desenho vai até "toda aberta"; o aparelho, até 100: a mesma proporção
      const pode = comandos(eid, this.card._hass?.states?.[eid]), ap = lim(Math.round((v * 100) / ateOnde(it.def)), 0, 100), real = c.inverter ? 100 - ap : ap;
      if (direto || !pode.manda) return;
      if (pode.posicao) this.card._callService("cover", "set_cover_position", { entity_id: eid, position: real });
      else this.card._callService("cover", real >= 50 ? "open_cover" : "close_cover", { entity_id: eid });
      return;
    }
    it.alvo[i] = v;
    if (direto) { it.pos[i] = v; this._pintar(it); }
    (this.teste[it.def.id] = this.teste[it.def.id] || {})[i] = v;
    try { localStorage.setItem(CHAVE, JSON.stringify(this.teste)); } catch (e) { /* sem armazenamento: vale só agora */ }
    this._andar();
  }

  _botao(it) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "co-cortina-bt"; b.setAttribute("aria-label", `Abrir o controle: ${it.def.nome}`); b.title = it.def.nome;
    b.style.cssText = `position:absolute;left:${it.meio[0]}%;top:${it.meio[1]}%;transform:translate(-50%,-50%);width:40px;height:40px;display:flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:50%;background:none;color:#fff;cursor:pointer;z-index:21;line-height:0;pointer-events:auto;touch-action:manipulation;-webkit-tap-highlight-color:transparent`;
    const j = jeito(it.def), area = j.forma !== "ponto", solta = ehRigida(it.def.tipo) && !it.def.camadas[0].entidade;
    if (area) { // área de toque no lugar do ícone
      b.style.width = `${j.w}%`; b.style.height = j.forma === "circulo" ? "auto" : `${j.h}%`; b.style.zIndex = 19;
      if (j.forma === "circulo") b.style.aspectRatio = "1"; else b.style.borderRadius = "6px";
      b.classList.add("area");
    }
    if (area || it.def.aparencia) b.classList.add(`ap-${j.ap}`);
    if (solta && !area && it.def.aparencia) { it.comIcone = true; b.innerHTML = ICONE_RIGIDA(it.def); }
    if (solta) { // sem aparelho: sem ícone na planta; tocar na folha abre e fecha só neste navegador
      b.style.zIndex = 19;
      b.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); this.mover(it, 0, it.alvo[0] > 2 ? 0 : ateOnde(it.def), false); });
      return b;
    }
    if (!area) b.innerHTML = ehRigida(it.def.tipo) ? ICONE_RIGIDA(it.def) : `<ha-icon icon="${it.def.icone || ({ cortina: "mdi:curtains", portao: "mdi:gate" }[MODELOS[it.def.tipo].classe] || "mdi:roller-shade")}" style="--mdc-icon-size:20px;filter:drop-shadow(0 1px 3px rgba(0,0,0,.8));pointer-events:none"></ha-icon>`;
    b.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); this.abrir(it); });
    return b;
  }

  /* ---------- vista de frente, com o controle ---------- */
  abrir(it) {
    this.fechar();
    this.aberta = it;
    const host = document.createElement("div"), r = host.attachShadow({ mode: "open" });
    host.className = "co-cortina-folha";
    const real = it.def.camadas.some((c) => c.entidade), esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const cmd = (c) => { // o que o motor ou o sensor deixa fazer
      if (!c.entidade) return {};
      const st = this.card._hass?.states?.[c.entidade], p = comandos(c.entidade, st);
      if (!st) return { trava: true, aviso: "A entidade não existe no Home Assistant." };
      if (["unavailable", "unknown"].includes(st.state)) return { trava: true, aviso: "Sem resposta agora." };
      return p.manda ? { parar: p.parar, aviso: p.posicao ? "" : "Este motor só abre e fecha: não aceita posição." } : { trava: true, aviso: p.mede ? "Medidor: mostra quanto está aberta." : "Sensor: só mostra aberta ou fechada." };
    };
    // persiana mista com motor: os botões são do motor; a parte manual só se marca no controle dela
    const manual = (c) => !!partesDe(it.def, it.geo.L) && real && !c.entidade, temManual = it.def.camadas.some(manual);
    const parar = it.def.camadas.some((c) => cmd(c).parar), manda = it.def.camadas.some((c) => !manual(c) && !cmd(c).trava);
    r.innerHTML = `<style>
      small { grid-column: 1 / -1; font-size: 12px; color: var(--secondary-text-color, #aaa); }
      :host { position: fixed; right: 16px; bottom: 16px; width: min(320px, calc(100vw - 32px)); z-index: 9; font-family: var(--ha-font-family-body, Roboto, sans-serif); }
      .f { width: 100%; max-height: calc(100dvh - 32px); overflow: auto; box-sizing: border-box; padding: 12px 14px 14px; border-radius: 16px; border: 1px solid var(--divider-color, #444); box-shadow: 0 8px 28px rgba(0,0,0,.45); background: var(--card-background-color, #1c1c1e); color: var(--primary-text-color, #fff); }
      .f { animation: entra .18s cubic-bezier(.16,1,.3,1); } @keyframes entra { from { opacity: 0; transform: translateY(8px); } } @keyframes some { from { opacity: 0; } } @media (prefers-reduced-motion: reduce) { .f { animation-name: some; } }
      header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      h2 { margin: 0; font-size: 16px; font-weight: 500; }
      canvas { display: block; width: 100%; max-height: min(150px, 22dvh); object-fit: contain; margin: 10px 0; border-radius: 10px; background: #26262a; }
      label { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; font-size: 14px; margin-top: 12px; }
      input[type=range] { grid-column: 1 / -1; width: 100%; height: 28px; margin: 0; accent-color: var(--primary-color, #03a9f4); }
      @media (pointer: coarse) { input[type=range] { height: 40px; } }
      .b { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
      button { min-height: 44px; padding: 0 12px; border: 1px solid var(--divider-color, #444); border-radius: 22px; background: none; color: inherit; font: inherit; font-size: 14px; cursor: pointer; }
      button[aria-pressed=true] { border-color: var(--primary-color, #03a9f4); color: var(--primary-color, #03a9f4); }
      p { margin: 12px 0 0; font-size: 13px; color: var(--secondary-text-color, #aaa); }
    </style><div class="f" role="dialog" aria-label="${esc(it.def.nome)}"><header><h2>${esc(it.def.nome)}</h2><button data-x>Fechar</button></header>
      <canvas width="1000" height="${Math.round((SOBE(it.def) || ehRigida(it.def.tipo) ? lim(1000 * alturaFrente(it.def) / (it.geo.L + 30), 280, 800) : lim(262000 / (it.geo.L + 40), 520, 1200)))}"></canvas>
      ${it.def.camadas.map((c, i) => `<label><span>${esc(c.nome)}</span><output data-o="${i}"></output><input type="range" min="0" max="100" data-i="${i}" aria-label="${esc(c.nome)}: abertura"${cmd(c).trava ? " disabled" : ""}>${cmd(c).aviso || manual(c) ? `<small>${esc(cmd(c).aviso || "Sem motor: marque aqui como você deixou.")}</small>` : ""}</label>`).join("")}
      <div class="b">${manda ? `<button data-p="100">Abrir</button><button data-p="50">Metade</button><button data-p="0">Fechar ${MODELOS[it.def.tipo].classe === "portao" ? "portão" : MODELOS[it.def.tipo].classe}</button>` : ""}${parar ? "<button data-parar>Parar</button>" : ""}<button data-luz aria-pressed="false">Luz do cômodo</button></div>
      ${real ? "" : "<p>Teste: não aciona nenhum motor.</p>"}</div>`;
    this.host = host; const cl = this._luz(it.def); this.luzTeste = cl.A(it.geo.L / 2)[1] > cl.A0[1] * 1.25 ? 1 : 0; // o cômodo está claro na planta?
    this._tecla = (ev) => { if (ev.key === "Escape") this.fechar(); };
    document.addEventListener("keydown", this._tecla);
    r.querySelector("[data-x]").addEventListener("click", () => this.fechar());
    r.querySelectorAll("input").forEach((el) => {
      el.addEventListener("input", () => this.mover(it, Number(el.dataset.i), el.value, true));
      el.addEventListener("change", () => this.mover(it, Number(el.dataset.i), el.value, false));
    });
    r.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => it.def.camadas.forEach((c, i) => !manual(c) && this.mover(it, i, Number(b.dataset.p), false))));
    r.querySelector("[data-parar]")?.addEventListener("click", () => it.def.camadas.forEach((c) => { if (cmd(c).parar) this.card._callService("cover", "stop_cover", { entity_id: c.entidade }); }));
    r.querySelector("[data-luz]").addEventListener("click", () => { this.luzTeste = this.luzTeste ? 0 : 1; this._pintarFrente(); }); // só nesta vista; não acende a lâmpada
    document.body.append(host);
    this._noCanto = () => this._porNoCanto(it); this._noCanto(); window.addEventListener("resize", this._noCanto);
    this._pintarFrente();
    r.querySelector("[data-x]").focus();
  }

  // O controle fica no canto da planta com menos casa embaixo (na dúvida, embaixo à direita), para ver o efeito
  _porNoCanto(it) {
    const cena = this.card.shadowRoot?.querySelector(".floorplan-scene")?.getBoundingClientRect(), sh = this.card._config?.sh3d, h = this.host;
    if (!h || !cena?.width || !sh?.camera) return;
    const { width: w, height: a } = h.getBoundingClientRect(), k = this.card.getBoundingClientRect(), m = 16, larg = window.innerWidth, alt = window.innerHeight;
    const [e, d, t, b] = [Math.max(0, k.left) + m, Math.min(larg, k.right) - m, Math.max(0, k.top) + m, Math.min(alt, k.bottom) - m];
    const c = camera(sh.camera, cena.width, cena.height), casa = [0, sh.alturaParede || 250].flatMap((z) => (sh.comodos || []).map((q) => q.pontos.map(([x, y]) => { const [u, v] = c.ponto(x, y, z); return [cena.left + u, cena.top + v]; })));
    const alvo = [cena.left + (it.meio[0] / 100) * cena.width, cena.top + (it.meio[1] / 100) * cena.height];
    const nota = ([x, y]) => { let n = 0; for (let i = 0; i < 100; i++) { const p = [x + (((i % 10) + 0.5) / 10) * w, y + ((Math.floor(i / 10) + 0.5) / 10) * a]; if (casa.some((q) => noPoligono(q, ...p))) n++; } return n + (alvo[0] > x - 40 && alvo[0] < x + w + 40 && alvo[1] > y - 40 && alvo[1] < y + a + 40 ? 200 : 0); };
    const cantos = [[d - w, b - a], [e, b - a], [d - w, t], [e, t]].map(([x, y]) => [Math.min(Math.max(x, 8), Math.max(8, larg - w - 8)), Math.min(Math.max(y, 8), Math.max(8, alt - a - 8))]);
    const [x, y] = cantos.map((p, i) => [nota(p) + (i ? 6 : 0), p]).sort((p, q) => p[0] - q[0])[0][1];
    h.style.cssText = `left:${Math.round(x)}px;top:${Math.round(y)}px;right:auto;bottom:auto`;
  }

  fechar() {
    if (this._noCanto) window.removeEventListener("resize", this._noCanto);
    this._noCanto = null;
    if (this._tecla) document.removeEventListener("keydown", this._tecla);
    this.host?.remove(); this.host = this.aberta = this._tecla = null;
  }

  _pintarFrente() {
    const it = this.aberta, r = this.host?.shadowRoot;
    if (!r) return;
    const cv = r.querySelector("canvas"), g = cv.getContext("2d"), W = cv.width, H = cv.height, { def, geo, jan } = it;
    if (!this.apoioF || this.apoioF.width !== W || this.apoioF.height !== H) { this.apoioF = document.createElement("canvas"); this.apoioF.width = W; this.apoioF.height = H; }
    const luz = this._claridade(this.luzTeste), rigida = ehRigida(def.tipo), rolo = SOBE(def) || (rigida && def.z0 > 20);
    const [zb, zt] = faixaFrente(def), k = Math.min(H / (zt - zb), W / (geo.L + 30)), mx = (W - geo.L * k) / 2;
    const P = (s, o, z) => [mx + s * k, H - (z - zb) * k + o * k * 0.1]; // de frente, olhando um pouco de cima
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = tinta([232, 228, 220], luz.frente, luz.tom); g.fillRect(0, 0, W, H);
    if (!rolo) { g.fillStyle = tinta([190, 184, 174], luz.frente, luz.tom); g.fillRect(0, P(0, 0, 0)[1], W, H); }
    if (rigida) { // o vão, com o que se vê do outro lado
      const a = P(0, 0, def.z1), b = P(geo.L, 0, def.z0), q = 4 * k;
      g.fillStyle = tinta([246, 248, 250], luz.frente, luz.tom); g.fillRect(a[0] - q, a[1] - q, b[0] - a[0] + 2 * q, b[1] - a[1] + (def.z0 > 20 ? 2 * q : q));
      const c = g.createLinearGradient(0, a[1], 0, b[1]); c.addColorStop(0, "#141c2c"); c.addColorStop(1, "#2b3346"); g.fillStyle = c; g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      const C = [geo.L / 2, 1200, 260];
      placas(def, geo.L, it.pos[0] / 100).sort((x, y) => longeDe(y, C) - longeDe(x, C)).forEach((x) => desenharPlaca(g, P, def, x, C, luz, true));
    } else if (jan) { // janela ou porta de vidro que fica atrás
      const a = P(jan.s - jan.p.largura / 2, 0, jan.p.elevacao + jan.p.altura), b = P(jan.s + jan.p.largura / 2, 0, jan.p.elevacao), w = b[0] - a[0], h = b[1] - a[1], q = 4 * k;
      g.fillStyle = tinta([246, 248, 250], luz.frente, luz.tom); g.fillRect(a[0], a[1], w, h);
      const ceu = g.createLinearGradient(0, a[1], 0, b[1]); ceu.addColorStop(0, "#141c2c"); ceu.addColorStop(1, "#2b3346");
      g.fillStyle = ceu; g.fillRect(a[0] + q, a[1] + q, w / 2 - q * 1.5, h - 2 * q); g.fillRect(a[0] + w / 2 + q / 2, a[1] + q, w / 2 - q * 1.5, h - 2 * q);
      const topo = jan.p.elevacao + jan.p.altura;
      if (def.embutida && topo - def.z1 > 2) { // persiana integrada: em cima fica a caixa do motor (parte da janela), não o vão
        const c0 = P(jan.s - jan.p.largura / 2, 0, topo), c1 = P(jan.s + jan.p.largura / 2, 0, def.z1), cor = def.camadas[0].cor || [196, 200, 204];
        g.fillStyle = tinta(cor, luz.frente * 0.95, luz.tom); g.fillRect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]);
        g.fillStyle = tinta(cor, luz.frente * 0.7, luz.tom); g.fillRect(c0[0], c1[1] - 1.5 * k, c1[0] - c0[0], 1.5 * k); // a aba de baixo da caixa
        g.fillRect(c0[0], c0[1], c1[0] - c0[0], 0.8 * k);
      }
    }
    if (!rigida) desenharCortina(g, P, def, geo.L, it.pos, luz, true, this.apoioF);
    r.querySelectorAll("[data-o]").forEach((o) => { const c = def.camadas[o.dataset.o], st = c.entidade && this.card._hass?.states?.[c.entidade]; o.textContent = c.entidade && (!st || ["unavailable", "unknown"].includes(st.state)) ? "—" : `${Math.round(it.pos[o.dataset.o])}% ${MODELOS[def.tipo].classe === "portao" ? "aberto" : "aberta"}`; });
    r.querySelectorAll("input").forEach((el) => { if (r.activeElement !== el || it.alvo[el.dataset.i] !== it.pos[el.dataset.i]) el.value = it.pos[el.dataset.i]; });
    r.querySelector("[data-luz]").setAttribute("aria-pressed", this.luzTeste ? "true" : "false");
  }
}
