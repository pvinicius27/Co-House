// Calibração automática robô ↔ planta (Co-House 0.15): encaixa o piso do mapa do robô no piso do Sweet Home.
// Entra: o mapa que o Co-Vacuum entrega (co_vacuum/mapa: largura, altura, origem em células, resolucao_cm, células) e os
// cômodos do Sweet Home (cm). Sai: a conta planta(cm) → robô (unidades do app), o número de cada cômodo no robô e o que
// não bate (cômodos do robô que juntam dois da planta, ou um da planta repartido no robô).
// Sem dependências; roda no navegador (e no Node, para os testes).

const PAREDE = 0xf0; // células >= isso: parede/fora/desconhecido (0xF9, 0xF3, 0xFC)

export async function celulasDoMapa(mapa) {
  const b = Uint8Array.from(atob(mapa.celulas_zlib_b64), (c) => c.charCodeAt(0));
  const s = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

const salaDe = (v) => (v < PAREDE ? v >> 2 : 0);

function dentro(x, y, pts) {
  let d = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

// piso da planta em grade (passo = resolução do robô): lista de células [u, v, índice do cômodo]
function gradePlanta(comodos, passo) {
  const todos = comodos.flatMap((c) => c.pontos);
  const x0 = Math.min(...todos.map((p) => p[0])), y0 = Math.min(...todos.map((p) => p[1]));
  const x1 = Math.max(...todos.map((p) => p[0])), y1 = Math.max(...todos.map((p) => p[1]));
  const cel = [];
  for (let v = 0; y0 + (v + 0.5) * passo < y1; v++) for (let u = 0; x0 + (u + 0.5) * passo < x1; u++) {
    const x = x0 + (u + 0.5) * passo, y = y0 + (v + 0.5) * passo;
    const k = comodos.findIndex((c) => dentro(x, y, c.pontos));
    if (k >= 0) cel.push([u, v, k]);
  }
  return { cel, x0, y0 };
}

// transforma (u, v) da planta em célula do robô: giro de 90°·q, espelho, escala, ajuste fino de ângulo, deslocamento
function prepara(p) {
  const a = (p.q * Math.PI) / 2 + (p.ang * Math.PI) / 180, c = Math.cos(a) * p.esc, s = Math.sin(a) * p.esc, m = p.esp ? -1 : 1;
  return (u, v) => [c * m * u - s * v + p.tx, s * m * u + c * v + p.ty];
}

function pontua(pts, B, W, H, p, nB) {
  const f = prepara(p);
  let sob = 0;
  for (const [u, v] of pts) {
    const [x, y] = f(u, v), col = Math.round(x), lin = Math.round(y);
    if (col >= 0 && lin >= 0 && col < W && lin < H && B[lin * W + col]) sob++;
  }
  return sob / (pts.length + nB - sob); // IoU (sobreposição ÷ união)
}

export function calibrar(mapa, celulas, comodos) {
  const W = mapa.largura, H = mapa.altura, passo = Number(mapa.resolucao_cm) || 4;
  const [ox, oy] = mapa.origem.map(Number);
  const piso = comodos.filter((c) => Array.isArray(c.pontos) && c.pontos.length >= 3);
  if (!piso.length) throw new Error("A planta não tem cômodos.");
  const B = new Uint8Array(W * H);
  let nB = 0;
  for (let i = 0; i < W * H; i++) if (salaDe(celulas[i])) { B[i] = 1; nB++; }
  if (nB < 200) throw new Error("O mapa do robô ainda não tem piso suficiente (faça uma limpeza completa primeiro).");
  const { cel, x0, y0 } = gradePlanta(piso, passo);

  // 1) grosso: grade 8× menor, 8 orientações × todos os deslocamentos (a escala é conhecida: a resolução do mapa)
  const K = 8, Wk = Math.ceil(W / K), Hk = Math.ceil(H / K), Bk = new Uint8Array(Wk * Hk);
  let nBk = 0;
  for (let l = 0; l < H; l++) for (let c = 0; c < W; c++) if (B[l * W + c] && !Bk[((l / K) | 0) * Wk + ((c / K) | 0)]) { Bk[((l / K) | 0) * Wk + ((c / K) | 0)] = 1; nBk++; }
  const vistos = new Set(), ptsK = [];
  for (const [u, v] of cel) { const k = `${(u / K) | 0},${(v / K) | 0}`; if (!vistos.has(k)) { vistos.add(k); ptsK.push([(u / K) | 0, (v / K) | 0]); } }
  let melhor = { iou: -1 };
  const porOri = []; // melhor de cada orientação (para saber se ficou em dúvida)
  for (let q = 0; q < 4; q++) for (const esp of [false, true]) {
    let daqui = -1;
    const base = prepara({ q, esp, esc: 1, ang: 0, tx: 0, ty: 0 });
    const tr = ptsK.map(([u, v]) => base(u, v).map(Math.round));
    const mx = Math.min(...tr.map((t) => t[0])), Mx = Math.max(...tr.map((t) => t[0]));
    const my = Math.min(...tr.map((t) => t[1])), My = Math.max(...tr.map((t) => t[1]));
    for (let ty = -My; ty < Hk - my; ty++) for (let tx = -Mx; tx < Wk - mx; tx++) {
      let sob = 0;
      for (const [x, y] of tr) { const c = x + tx, l = y + ty; if (c >= 0 && l >= 0 && c < Wk && l < Hk && Bk[l * Wk + c]) sob++; }
      const iou = sob / (tr.length + nBk - sob);
      if (iou > daqui) daqui = iou;
      if (iou > melhor.iou) melhor = { iou, q, esp, tx: tx * K, ty: ty * K };
    }
    porOri.push(daqui);
  }
  // casa quase simétrica: outra orientação quase tão boa quanto a escolhida = avisar (pode estar girada/espelhada)
  const segunda = porOri.sort((a, b) => b - a)[1] ?? 0;
  // 2) fino: grade cheia, deslocamento e ângulo (±5°). A escala NÃO muda: o robô só marca o piso que viu (embaixo de
  // cama/armário fica vazio), então deixar a escala solta encolhe a planta para caber nesse piso menor (testado: −4 %).
  const amostra = cel.filter((_, i) => i % 3 === 0);
  let p = { q: melhor.q, esp: melhor.esp, esc: 1, ang: 0, tx: melhor.tx, ty: melhor.ty }, iou = pontua(amostra, B, W, H, p, nB);
  for (const passoFino of [2, 1, 0.5]) {
    let mudou = true;
    while (mudou) {
      mudou = false;
      for (const [k, d] of [["tx", passoFino], ["tx", -passoFino], ["ty", passoFino], ["ty", -passoFino], ["ang", 0.5 * passoFino], ["ang", -0.5 * passoFino]]) {
        const c = { ...p, [k]: p[k] + d };
        if (Math.abs(c.esc - 1) > 0.05 || Math.abs(c.ang) > 5) continue;
        const s = pontua(amostra, B, W, H, c, nB);
        if (s > iou + 1e-6) { p = c; iou = s; mudou = true; }
      }
    }
  }
  const f = prepara(p);
  // planta (cm) → robô (unidades do app: 10 por célula a partir da origem)
  const paraRobo = (x, y) => { const [c, l] = f((x - x0) / passo - 0.5, (y - y0) / passo - 0.5); return [(c - ox) * 10, (l - oy) * 10]; };
  const [a0, b0] = paraRobo(0, 0), [a1, b1] = paraRobo(100, 0), [a2, b2] = paraRobo(0, 100);
  const M = [[(a1 - a0) / 100, (a2 - a0) / 100, a0], [(b1 - b0) / 100, (b2 - b0) / 100, b0]];

  // 3) número de cada cômodo + o que não bate
  const conta = piso.map(() => new Map()), porSala = new Map();
  for (const [u, v, k] of cel) {
    const [x, y] = f(u, v), col = Math.round(x), lin = Math.round(y);
    if (col < 0 || lin < 0 || col >= W || lin >= H) continue;
    const s = salaDe(celulas[lin * W + col]);
    if (!s) continue;
    conta[k].set(s, (conta[k].get(s) || 0) + 1);
    if (!porSala.has(s)) porSala.set(s, new Map());
    porSala.get(s).set(k, (porSala.get(s).get(k) || 0) + 1);
  }
  const salas = {}, repartidos = [];
  piso.forEach((c, k) => {
    const tot = [...conta[k].values()].reduce((a, b) => a + b, 0);
    const ord = [...conta[k].entries()].sort((a, b) => b[1] - a[1]);
    if (ord.length && ord[0][1] / tot >= 0.5) salas[c.nome] = ord[0][0];
    const fortes = ord.filter(([, n]) => n / tot >= 0.2).map(([s]) => s);
    if (fortes.length > 1) repartidos.push({ comodo: c.nome, salas: fortes });
  });
  const juntos = [];
  for (const [s, m] of porSala) {
    const tot = [...m.values()].reduce((a, b) => a + b, 0);
    const fortes = [...m.entries()].filter(([, n]) => n / tot >= 0.15).map(([k]) => piso[k].nome);
    if (fortes.length > 1) juntos.push({ sala: s, comodos: fortes });
  }
  // pontos de calibração no formato do editor (robo.calib_chao): os 4 cantos da planta
  const xs = piso.flatMap((c) => c.pontos.map((q) => q[0])), ys = piso.flatMap((c) => c.pontos.map((q) => q[1]));
  const cantos = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.max(...ys)]];
  const calib_chao = cantos.map(([x, y]) => { const [rx, ry] = paraRobo(x, y); return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, rx: Math.round(rx), ry: Math.round(ry) }; });
  return { iou, duvida: segunda >= melhor.iou * 0.95, giro: p.q * 90 + p.ang, espelho: p.esp, escala: p.esc, M, paraRobo, salas, repartidos, juntos, calib_chao };
}
