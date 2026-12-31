/*
  Co-House Card
  Arquivo: co-house-card.js

  Planta da casa com as luzes acesas por imagem (uma imagem por luz, renderizada no Sweet Home 3D ou outro programa),
  ícones clicáveis por cima e Led RGB pintado em tempo real. Nada da casa fica no código.

  Com a integração Co-House, a configuração fica salva nela e o card só diz qual casa mostrar:

    type: custom:co-house-card
    casa: apartamento

  Ou tudo direto no card (sem a integração):

    type: custom:co-house-card
    image: /local/floorplan/planta.png
    layers:
      - entity: switch.luz_sala
        image: /local/floorplan/luz_sala.png
    icons:
      - entity: switch.luz_sala
        x: 50
        y: 40

  Recursos:
  - Otimizado para celular horizontal, tablet e desktop.
  - No celular em pé, mostra aviso para virar o aparelho.
  - Ícones redimensionam automaticamente por tela.
  - Não exibe chip quando todas as luzes estão apagadas.
  - Permite mover/zoomar a planta inteira sem desalinhar os toques.
  - Permite reduzir e reposicionar o cartão de saudação.
  - Led RGB pintado em tempo real (cor, brilho e efeitos animados).
  - Ícones dos ar-condicionados com modo e temperatura.
*/

// Muda a cada novo lote de renders para o navegador não usar imagens antigas do cache.
const CO_FLOORPLAN_IMG_VERSION = "2026-09-29-2x1";

// Cor da luz para pintar o mapa RGB, só pelo que a entidade informa (luz, Led, luminária ou grupo; o grupo do HA já
// informa a cor dele). Ordem: rgb_color (o HA calcula para todos os modos, inclusive temperatura de cor e rgbw);
// sem ele, hs_color, xy_color ou temperatura (color_temp_kelvin / color_temp) convertidos. Sem cor informada (relé,
// luz só de brilho, atributo ausente ou inválido): branco neutro, ou seja, a imagem como foi renderizada.
function coRgbDaLuz(a) {
  const ok = (v, n) => Array.isArray(v) && v.length >= n && v.slice(0, n).every((x) => x !== null && x !== "" && Number.isFinite(Number(x)));
  const lim = (v) => Math.max(0, Math.min(255, Math.round(Number(v))));
  if (ok(a?.rgb_color, 3)) return a.rgb_color.slice(0, 3).map(lim);
  if (ok(a?.hs_color, 2)) {
    const h = (((Number(a.hs_color[0]) % 360) + 360) % 360) / 60, sat = Math.max(0, Math.min(100, Number(a.hs_color[1]))) / 100;
    const f = (n) => { const k = (n + h) % 6; return 255 * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1))); };
    return [f(5), f(3), f(1)].map(lim);
  }
  if (ok(a?.xy_color, 2) && Number(a.xy_color[1]) > 0) {
    const x = Number(a.xy_color[0]), y = Number(a.xy_color[1]), X = x / y, Z = (1 - x - y) / y;
    const lin = [X * 3.2406 - 1.5372 - Z * 0.4986, -X * 0.9689 + 1.8758 + Z * 0.0415, X * 0.0557 - 0.204 + Z * 1.057].map((v) => Math.max(0, v));
    const m = Math.max(...lin) || 1;
    return lin.map((v) => v / m).map((v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)).map(lim);
  }
  const k = Number(a?.color_temp_kelvin) > 0 ? Number(a.color_temp_kelvin) : Number(a?.color_temp) > 0 ? 1e6 / Number(a.color_temp) : 0;
  if (k > 0) {
    const t = Math.max(10, Math.min(400, k / 100));
    return [t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592),
      t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492),
      t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307].map(lim);
  }
  return [255, 255, 255];
}

const CO_CLIMATE_COLORS = {
  cool: "#03a9f4",
  heat: "#ff9800",
  heat_cool: "#4caf50",
  auto: "#4caf50",
  dry: "#ffc107",
  fan_only: "#b0bec5",
};

// Calibração planta → robô (0.9.0). pts = [{ px, py, rx, ry }]: ponto na planta (% da imagem) e o mesmo ponto em
// coordenadas do robô. ratio = largura/altura da imagem (a planta em % não tem a mesma escala nos dois eixos).
// 2 pontos: escala + giro + deslocamento (sem espelhar). 3 ou mais: ajuste completo (mínimos quadrados).
// Devolve { paraRobo(px, py) -> [rx, ry], erro (média, em unidades do robô; 0 com 2 pontos), escala (unid. por % da altura) } ou null.
// Erro do Home Assistant em português e sem jargão (usado pelo card e pelo editor). padrao = o que deu errado, em
// palavras do usuário; de = "co_vacuum" nos pedidos ao robô; mensagens da própria integração (já em português) passam.
function coHouseErroTexto(e, padrao = "Algo deu errado.", de = "") {
  const codigo = e?.code, msg = String(e?.message ?? (typeof e === "string" ? e : "")).trim();
  if (de === "co_vacuum" && (codigo === "unknown_command" || /not found|não encontrad/i.test(msg)) && !/entity/i.test(msg))
    return "O Co-Vacuum não está instalado ou está desligado: instale ou ative a integração Co-Vacuum.";
  if (codigo === 1 || codigo === 3 || /connection lost|failed to fetch|networkerror|load failed|network request failed|socket/i.test(msg))
    return "Sem conexão com o Home Assistant. Confira a rede e tente de novo.";
  if (codigo === "unknown_command") return "A integração não respondeu: ela pode estar desligada ou em outra versão. Reinicie o Home Assistant e tente de novo.";
  if (codigo === "unauthorized") return "Só um administrador pode fazer isso.";
  if (/co_vacuum/i.test(msg) && /not found|não encontrad/i.test(msg)) return "O Co-Vacuum não está instalado ou está desligado: instale ou ative a integração Co-Vacuum.";
  if (/entity.*not found|entity_id|unknown entity/i.test(msg)) return "A entidade não existe mais no Home Assistant: escolha outra no editor.";
  if (codigo === "timeout" || /time(d)? ?out/i.test(msg)) return `${padrao} O Home Assistant demorou demais para responder.`;
  if (/quota|out of memory|allocation failed|array buffer/i.test(msg)) return "Falta memória neste aparelho para essa tarefa. Feche outras abas ou use um computador.";
  if (msg && /[áàâãéêíóôõúçÁÉÍÓÚÇ]/.test(msg)) return msg; // mensagem da integração, já em português
  if (msg || e) console.warn("Co-House:", padrao, e);
  return padrao;
}
window.coHouseErroTexto = coHouseErroTexto;

function coHouseCalibrar(pts, ratio) {
  const ok = (Array.isArray(pts) ? pts : []).filter((p) => p && [p.px, p.py, p.rx, p.ry].every((v) => Number.isFinite(Number(v))))
    .map((p) => ({ u: Number(p.px) * (Number(ratio) || 1), v: Number(p.py), rx: Number(p.rx), ry: Number(p.ry) }));
  if (ok.length < 2) return null;
  const r = Number(ratio) || 1;
  if (ok.length === 2) {
    const [a, b] = ok, du = b.u - a.u, dv = b.v - a.v, d2 = du * du + dv * dv;
    if (d2 < 1e-9) return null;
    const ex = b.rx - a.rx, ey = b.ry - a.ry;
    const re = (ex * du + ey * dv) / d2, im = (ey * du - ex * dv) / d2; // A = (r2-r1)/(p2-p1) em números complexos
    const f = (u, v) => [re * (u - a.u) - im * (v - a.v) + a.rx, im * (u - a.u) + re * (v - a.v) + a.ry];
    return { paraRobo: (px, py) => f(px * r, py), erro: 0, escala: Math.hypot(re, im) };
  }
  // mínimos quadrados: rx = a·u + b·v + c ; ry = d·u + e·v + f
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Tx = [0, 0, 0], Ty = [0, 0, 0];
  for (const p of ok) {
    const q = [p.u, p.v, 1];
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) S[i][j] += q[i] * q[j]; Tx[i] += q[i] * p.rx; Ty[i] += q[i] * p.ry; }
  }
  const resolver = (M, y) => { // Cramer 3x3
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(M);
    if (Math.abs(D) < 1e-9) return null;
    return [0, 1, 2].map((k) => det(M.map((lin, i) => lin.map((v, j) => (j === k ? y[i] : v)))) / D);
  };
  const cx = resolver(S, Tx), cy = resolver(S, Ty);
  if (!cx || !cy) return null; // pontos em linha reta: não dá para saber o outro eixo
  const f = (u, v) => [cx[0] * u + cx[1] * v + cx[2], cy[0] * u + cy[1] * v + cy[2]];
  const erro = ok.reduce((s, p) => { const [x, y] = f(p.u, p.v); return s + Math.hypot(x - p.rx, y - p.ry); }, 0) / ok.length;
  return { paraRobo: (px, py) => f(px * r, py), erro, escala: Math.sqrt(Math.abs(cx[0] * cy[1] - cx[1] * cy[0])) };
}

// Ponto do chão (cm do Sweet Home, z = 0) que um pixel da imagem renderizada mostra (mesma conta do editor)
function coHouseChao(cam, W, H, px, py) {
  const a = -cam.yaw + Math.PI, f = (W / 2) / Math.tan(cam.fov / 2);
  const dx = (px - W / 2) / f, dy = -(py - H / 2) / f, dz = -1;
  const cp = Math.cos(-cam.pitch), sp = Math.sin(-cam.pitch);
  const y1 = cp * dy - sp * dz, z1 = sp * dy + cp * dz, x1 = dx;
  const ca = Math.cos(a), sa = Math.sin(a);
  const X = ca * x1 + sa * z1, Z = -sa * x1 + ca * z1;
  const t = -cam.z / y1;
  return [cam.x + t * X, cam.y + t * Z];
}

// Ponto da casa (cm; z = altura) → pixel da imagem renderizada (mesma conta do editor)
function coHouseProjetar(cam, W, H) {
  const a = -cam.yaw + Math.PI, cy = Math.cos(-a), sy = Math.sin(-a), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const f = (W / 2) / Math.tan(cam.fov / 2);
  return (x, y, z = 0) => {
    const X = x - cam.x, Y = z - cam.z, Z = y - cam.y;
    const x1 = cy * X + sy * Z, z1 = -sy * X + cy * Z;
    const y2 = cp * Y - sp * z1, z2 = sp * Y + cp * z1;
    return [W / 2 + f * x1 / -z2, H / 2 - f * y2 / -z2];
  };
}

// Forma desenhada (polígono em cm) → até `max` retângulos alinhados (o robô só aceita retângulos; um L vira 2).
// Faixas horizontais entre os vértices; em cada faixa, os trechos dentro da forma; faixas iguais coladas se juntam.
function coHouseAreaCm2(pts) {
  let dupla = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    dupla += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  }
  return Math.abs(dupla) / 2;
}

function coHousePoligonoValido(pts) {
  if (!Array.isArray(pts) || pts.length < 3 || !pts.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return false;
  if (new Set(pts.map(p => p.join(","))).size !== pts.length || !coHouseAreaCm2(pts)) return false;
  const giro = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], prox = pts[(i + 2) % pts.length];
    if (giro(a, b, prox) === 0 && (a[0] - b[0]) * (prox[0] - b[0]) + (a[1] - b[1]) * (prox[1] - b[1]) > 0) return false;
    for (let j = i + 2; j < pts.length; j++) {
      if (i === 0 && j === pts.length - 1) continue;
      const c = pts[j], d = pts[(j + 1) % pts.length];
      if ([0, 1].some(k => Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k]))) continue;
      if (giro(a, b, c) * giro(a, b, d) <= 0 && giro(c, d, a) * giro(c, d, b) <= 0) return false;
    }
  }
  return true;
}

function coHouseRetangulos(pts, max = 5) {
  const P = (pts || []).map((p) => [Number(p[0]), Number(p[1])]).filter((p) => p.every(Number.isFinite));
  if (P.length < 3) return [];
  const ys = [...new Set(P.map((p) => Math.round(p[1] * 10) / 10))].sort((a, b) => a - b);
  let abertos = [], fim = [];
  for (let k = 0; k + 1 < ys.length; k++) {
    const y0 = ys[k], y1 = ys[k + 1], ym = (y0 + y1) / 2, xs = [];
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, yi] = P[i], [xj, yj] = P[j];
      if ((yi > ym) !== (yj > ym)) xs.push(xi + ((ym - yi) * (xj - xi)) / (yj - yi));
    }
    xs.sort((a, b) => a - b);
    const faixa = [];
    for (let i = 0; i + 1 < xs.length; i += 2) faixa.push({ x1: xs[i], x2: xs[i + 1], y1: y0, y2: y1 });
    const novos = [];
    for (const r of faixa) {
      const k2 = abertos.findIndex((a) => Math.abs(a.x1 - r.x1) < 1 && Math.abs(a.x2 - r.x2) < 1 && Math.abs(a.y2 - r.y1) < 0.2);
      if (k2 >= 0) { abertos[k2].y2 = r.y2; novos.push(abertos.splice(k2, 1)[0]); } else novos.push(r);
    }
    fim = fim.concat(abertos);
    abertos = novos;
  }
  let rs = fim.concat(abertos).filter((r) => r.x2 - r.x1 > 1 && r.y2 - r.y1 > 1);
  while (rs.length > max) { // junta o par que menos aumenta a área
    let melhor = null;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j], u = { x1: Math.min(a.x1, b.x1), x2: Math.max(a.x2, b.x2), y1: Math.min(a.y1, b.y1), y2: Math.max(a.y2, b.y2) };
      const extra = (u.x2 - u.x1) * (u.y2 - u.y1) - (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1);
      if (!melhor || extra < melhor.extra) melhor = { i, j, u, extra };
    }
    rs = rs.filter((_, k) => k !== melhor.i && k !== melhor.j).concat([melhor.u]);
  }
  return rs;
}

/* PV-CSS:INICIO — gerado de layout/projeto/card.css (protótipo aprovado) por gera_pv.py; não editar à mão */
// Co Design System (12/12/2026): as cores do Co-House num lugar só. IDÊNTICO no card e no editor (testar_cores.js confere).
// Cores das funções (luz, clima, robô) e superfícies de vidro sobre o render: fixas, porque o render é sempre escuro.
// Semânticas do editor (ok, aviso, erro): seguem o tema do HA (success/warning/error-color) e, para texto, misturam com a
// cor do texto do tema, para ler bem no claro e no escuro.
const CO_TOKENS = "--co-luz: #ffb300; --co-luz-claro: #ffd54f; --co-clima: #039be5; --co-robo: #66bb6a; --co-robo-claro: #81c784; --co-calib: #7c4dff; --co-acao: #039be5; --co-info: #4fc3f7; --co-ok-forte: #43a047; --co-ok-fundo: #2e7d32; --co-aviso: #ffb74d; --co-erro-claro: #ef9a9a; --co-critico: #c62828; --co-vidro: rgba(22,24,27,.82); --co-texto-2: #b0bec5; --co-texto-3: #a0b1b9;";
const CO_TOKENS_TEMA = "--co-ok: var(--success-color, #43a047); --co-alerta: var(--warning-color, #ffa600); --co-erro: var(--error-color, #db4437); --co-ok-texto: color-mix(in srgb, var(--co-ok) 72%, var(--primary-text-color, #212121)); --co-aviso-texto: color-mix(in srgb, var(--co-alerta) 55%, var(--primary-text-color, #212121)); --co-erro-texto: color-mix(in srgb, var(--co-erro) 80%, var(--primary-text-color, #212121));";
// Tipografia do Co-House (12/12/2026, docs/TIPOGRAFIA.md): a fonte do tema do HA e algarismos de largura fixa nos números
// que mudam sozinhos. IDÊNTICO no card e no editor (testar_tipografia.js confere).
const CO_TIPO = "--co-fonte: var(--ha-font-family-body, Roboto, 'Segoe UI', system-ui, sans-serif); --co-f-rotulo: 12px; --co-f-aux: 12.5px; --co-f-controle: 13px; --co-f-corpo: 14px; --co-f-titulo: 16px;";

// Medida para mostrar (pt-BR): W vira kW a partir de 1000 W; casas conforme o tamanho (W sem casas; kW, kWh, V, A: 2 casas
// abaixo de 10, 1 casa acima). Só a apresentação: o valor usado nas regras continua o original. IDÊNTICO no card e no editor.
function coFmtMedida(v, un) {
  let u = un || "W", x = v;
  if (u === "W" && Math.abs(x) >= 1000) { x /= 1000; u = "kW"; }
  const casas = u === "W" ? 0 : (Math.abs(x) < 10 ? 2 : 1);
  return `${x.toLocaleString("pt-BR", { maximumFractionDigits: casas })} ${u}`;
}

const CO_PV_CSS = `.pv { position: absolute; inset: 0; z-index: 60; pointer-events: none; color: #fff; --painel: 0px; ${CO_TOKENS} ${CO_TIPO} --az: var(--co-clima); --amb: var(--co-luz); --vd: var(--co-robo); font-family: var(--co-fonte); font-size: 14px; line-height: normal; } .pv .pn, .pv .barra-area, .pv .avisos-a { pointer-events: auto; } .pv button { font-family: inherit; }
.pv.com-painel { --painel: 372px; }
@keyframes pulso { to { box-shadow: 0 0 0 5px rgba(255,179,0,.15); } }
@keyframes pulso2 { to { box-shadow: 0 0 0 7px rgba(102,187,106,.25), 0 2px 8px rgba(0,0,0,.6); } }
.pv .ind-lugar { position: absolute; z-index: 7; transform: translate(-50%, -50%); font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: var(--co-vidro); border: 1px solid rgba(255,255,255,.14); white-space: nowrap; }
.pv .vidro { background: var(--co-vidro); backdrop-filter: blur(16px) saturate(1.2); -webkit-backdrop-filter: blur(16px); border: 1px solid rgba(255,255,255,.13); box-shadow: 0 6px 24px rgba(0,0,0,.35); color: #fff; }
.pv .hud { position: absolute; inset: 0 var(--painel) 0 0; pointer-events: none; z-index: 20; transition: right .25s ease; }
.pv .hud > * { pointer-events: auto; position: absolute; }
.pv .sau { top: 14px; left: calc(14px + var(--co-esq-topo, 0px)); padding: 9px 16px; border-radius: 14px; display: flex; align-items: baseline; gap: 10px; }
.pv .sau b { font-size: 24px; font-weight: 600; letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
.pv .sau span { font-size: 13px; color: #cfd8dc; }
.pv .sau.livre { position: absolute; top: auto; left: auto; transform: translate(-50%, -50%); flex-direction: column; align-items: center; gap: 0; padding: 8px 14px; }
.pv .sau.livre b { font-size: 20px; }
.pv .resumo { top: 14px; right: 14px; display: flex; align-items: center; border-radius: 999px; padding: 4px; }
.pv .resumo > * { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; font-size: 13px; font-weight: 500; border: 0; background: none; color: #fff; cursor: pointer; border-left: 1px solid rgba(255,255,255,.12); }
.pv .resumo > *:first-child { border-left: 0; }
.pv .resumo > .sem-dado { color: var(--co-texto-2); font-weight: 400; } /* sensor sem leitura: aparece, mais apagado, dizendo o porquê */
.pv .resumo ha-icon { --mdc-icon-size: 17px; }
.pv .resumo .eng { width: 34px; padding: 0; justify-content: center; color: var(--co-texto-2); }
.pv .dock { bottom: 14px; left: 50%; transform: translateX(-50%); display: flex; gap: 4px; border-radius: 999px; padding: 4px; }
.pv .dock button { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px; border-radius: 999px; font-size: 14px; font-weight: 600; border: 0; background: none; color: #fff; cursor: pointer; white-space: nowrap; }
.pv .dock .off { background: var(--co-critico); }
.pv .dock .off.so-ic, .pv .ilha .off.so-ic { padding: 0; aspect-ratio: 1; justify-content: center; }
.pv .dock .off[disabled], .pv .ilha .off[disabled] { background: rgba(255,255,255,.08); color: rgba(255,255,255,.55); cursor: default; }
.pv .dock ha-icon { --mdc-icon-size: 20px; }
.pv .dock .am { color: var(--amb); }
.pv .ilha { left: 14px; bottom: 14px; border-radius: 18px; padding: 5px; display: flex; align-items: center; gap: 2px; }
.pv .ilha > * { display: inline-flex; align-items: center; gap: 7px; height: 38px; padding: 0 12px; border-radius: 12px; font-size: 13.5px; font-weight: 500; border: 0; background: none; color: #fff; cursor: pointer; white-space: nowrap; }
.pv .ilha .hora { font-size: 18px; font-weight: 600; border-right: 1px solid rgba(255,255,255,.14); border-radius: 0; padding-right: 14px; }
.pv .ilha .hora small { font-size: 12px; font-weight: 400; color: var(--co-texto-2); }
.pv .ilha .off { background: var(--co-critico); }
.pv .ilha ha-icon { --mdc-icon-size: 18px; }
.pv .am { color: var(--amb); }
.pv .vd { color: var(--co-robo-claro); }
.pv .faixa-mais-fundo { position: absolute; inset: 0; z-index: 70; background: rgba(0,0,0,.45); pointer-events: auto; }
.pv .faixa-mais { position: absolute; z-index: 71; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(340px, calc(100% - 32px)); max-height: calc(100% - 32px); overflow-y: auto; box-sizing: border-box; padding: 8px; border-radius: 20px; display: grid; gap: 2px; pointer-events: auto; }
.pv .faixa-mais .fm-cab { display: flex; align-items: center; justify-content: space-between; padding: 4px 4px 6px 12px; font-size: var(--co-f-titulo); }
.pv .faixa-mais .fm-x { width: 40px; height: 40px; border: 0; border-radius: 50%; background: none; color: inherit; display: grid; place-items: center; cursor: pointer; }
.pv .faixa-mais > button:not(.fm-x) { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border: 0; border-radius: 12px; background: none; color: inherit; font-size: var(--co-f-corpo); text-align: left; cursor: pointer; }
.pv .faixa-mais > button:not(.fm-x):hover, .pv .faixa-mais > button:focus-visible { background: rgba(255,255,255,.08); }
.pv .faixa-mais .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--co-texto-2); }
.pv .faixa-mais b { font-weight: 500; white-space: nowrap; }
.pv .faixa-mais .em { font-size: 18px; line-height: 1; }
.pv .ilha-mais { left: 14px; bottom: 66px; border-radius: 16px; padding: 8px; display: grid; gap: 2px; min-width: 220px; }
.pv .ilha-mais div { display: flex; justify-content: space-between; gap: 16px; padding: 8px 10px; font-size: 13.5px; }
.pv .ilha-mais small { color: var(--co-texto-2); }
.pv .fila { left: 14px; right: 14px; bottom: 12px; display: flex; gap: 8px; overflow-x: auto; justify-content: center; scrollbar-width: none; }
.pv .fila button { flex: none; display: inline-flex; flex-direction: column; justify-content: center; gap: 1px; height: 46px; padding: 0 14px; border-radius: 14px; font-size: 13.5px; font-weight: 600; white-space: nowrap; cursor: pointer; text-align: left; }
.pv .fila button small { font-size: var(--co-f-rotulo); font-weight: 400; color: var(--co-texto-2); }
.pv .fila button.on { background: rgba(255,255,255,.92); color: #111; }
.pv .fila button.on small { color: #555; }
.pv .dica-pe { top: 62px; left: 50%; transform: translateX(-50%); font-size: 12.5px; padding: 7px 14px; border-radius: 999px; white-space: nowrap; display: none; }
.pv .toast { left: 50%; bottom: 70px; transform: translateX(-50%); font-size: 13px; padding: 9px 16px; border-radius: 12px; }
.pv .pn { position: absolute; z-index: 30; font-size: 14px; border-radius: 20px; display: flex; flex-direction: column; overflow: hidden; }
.pv .pn.lado { top: 12px; right: 12px; bottom: 12px; width: 348px; }
.pv .pn.canto { right: 14px; bottom: 14px; width: 360px; }
.co-dlg { ${CO_TOKENS} ${CO_TIPO} position: fixed; inset: 0; z-index: 8; display: grid; place-items: center; padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); font-family: var(--co-fonte); }
.co-dlg .fundo { position: absolute; inset: 0; background: var(--mdc-dialog-scrim-color, rgba(0,0,0,.32)); }
.co-dlg .dlg { position: relative; box-sizing: border-box; width: min(400px, 100%); max-height: 100%; overflow-y: auto; padding: 24px; border-radius: var(--ha-dialog-border-radius, 24px); background: var(--ha-dialog-surface-background, var(--mdc-theme-surface, var(--card-background-color, #1c1c1c))); color: var(--primary-text-color, #e1e1e1); box-shadow: 0 11px 15px -7px rgba(0,0,0,.2), 0 24px 38px 3px rgba(0,0,0,.14), 0 9px 46px 8px rgba(0,0,0,.12); text-align: center; }
.co-dlg .ic { width: 48px; height: 48px; margin: 0 auto 12px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--warning-color, #ffa600) 16%, transparent); color: var(--warning-color, #ffa600); --mdc-icon-size: 26px; }
.co-dlg .ic.gira ha-icon { animation: coGira 1s linear infinite; }
@keyframes coGira { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .co-dlg .ic.gira ha-icon { animation: none; } }
.co-dlg h2 { margin: 0; font-size: var(--ha-font-size-xl, 20px); font-weight: 400; line-height: 1.3; overflow-wrap: anywhere; }
.co-dlg .sub { margin: 4px 0 0; font-size: var(--co-f-corpo); font-weight: 500; color: var(--warning-color, #ffa600); }
.co-dlg p#co-dlg-d { margin: 12px 0 0; font-size: var(--co-f-corpo); line-height: 1.5; color: var(--secondary-text-color, #9e9e9e); text-align: left; }
.co-dlg .bts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 24px; }
.co-dlg .esp { flex: 1; }
.co-dlg .bt { min-height: 40px; padding: 0 12px; border: 0; border-radius: 999px; background: none; color: var(--primary-color, #03a9f4); font: 500 var(--co-f-corpo)/1 var(--co-fonte); letter-spacing: .01em; cursor: pointer; }
.co-dlg .bt:hover { background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent); }
.co-dlg .bt:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
.co-dlg .bt.pri { padding: 0 20px; background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); }
.co-dlg .bt.pri:hover { background: color-mix(in srgb, var(--primary-color, #03a9f4) 88%, #fff); }
@media (pointer: coarse) { .co-dlg .bt { min-height: 44px; } }
.pv .pn .cab2 { display: flex; align-items: center; gap: 12px; padding: 14px 10px 10px 16px; }
.pv .av2 { --p: 100; width: 44px; height: 44px; border-radius: 50%; flex: none; display: grid; place-items: center; background: conic-gradient(var(--co-robo) calc(var(--p) * 1%), rgba(255,255,255,.14) 0); }
.pv .av2 > span { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; background: #1d2024; color: var(--co-robo-claro); }
.pv .av2.luz { background: conic-gradient(var(--amb) calc(var(--p) * 1%), rgba(255,255,255,.14) 0); }
.pv .av2.luz > span { color: var(--co-luz-claro); }
.pv .pn .nm2 { flex: 1; min-width: 0; }
.pv .pn .nm2 b { display: block; font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pv .pn .nm2 small { font-size: 12.5px; color: var(--co-texto-2); }
.pv .pn .nm2 small b { display: inline; font-size: inherit; color: #fff; font-weight: 500; }
.pv .pn .ib2 { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; border: 0; background: none; color: #cfd8dc; cursor: pointer; flex: none; }
.pv .pn .ib2:hover { background: rgba(255,255,255,.08); }
.pv .pn .rol { flex: 1; overflow: auto; min-height: 0; scrollbar-width: thin; }
.pv .pn .blo { padding: 8px 16px 12px; }
.pv .pn .tit { display: flex; justify-content: space-between; align-items: baseline; font-size: var(--co-f-rotulo); letter-spacing: .06em; text-transform: uppercase; color: var(--co-texto-3); margin: 4px 0 8px; }
.pv .pn .tit a { text-transform: none; letter-spacing: 0; color: var(--co-info); font-size: 12.5px; cursor: pointer; }
.pv .sg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; padding: 3px; border-radius: 12px; background: rgba(255,255,255,.07); }
.pv .sg button { height: 32px; border-radius: 9px; border: 0; background: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; color: #cfd8dc; cursor: pointer; padding: 0 4px; line-height: 1.1; }
.pv .sg button.on { background: rgba(255,255,255,.16); color: #fff; font-weight: 500; }
.pv .ln:has(> .sg-longo) { grid-template-columns: 1fr; gap: 4px; } /* nomes longos (modos do robô): o rótulo sobe e os botões ganham a largura toda */
.pv .sg.sg-longo button { height: auto; min-height: 36px; padding: 5px 6px; line-height: 1.2; }
.pv .sg ha-icon { --mdc-icon-size: 16px; }
.pv .ln { display: grid; grid-template-columns: 74px 1fr; align-items: center; gap: 8px; margin-top: 6px; }
.pv .ln small { font-size: 12.5px; color: var(--co-texto-2); }
.pv .chs { display: flex; flex-wrap: wrap; gap: 6px; }
.pv .ch { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 999px; font-size: 13px; border: 1px solid rgba(255,255,255,.16); background: none; color: #fff; cursor: pointer; }
.pv .ch.on { background: var(--az); border-color: transparent; font-weight: 500; }
.pv .ch ha-icon { --mdc-icon-size: 16px; }
.pv .ch.add { border-style: dashed; color: var(--co-info); }
.pv .mais { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-top: 1px solid rgba(255,255,255,.08); font-size: 13.5px; color: #cfd8dc; cursor: pointer; }
.pv .mais-c { padding: 0 16px 12px; display: grid; gap: 2px; }
.pv .sw-l { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; font-size: 13.5px; }
.pv .sw { width: 36px; height: 20px; border-radius: 999px; background: rgba(255,255,255,.22); position: relative; border: 0; cursor: pointer; flex: none; }
.pv .sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: left .15s; }
.pv .sw.on { background: var(--amb); }
.pv .sw.on::after { left: 18px; }
.pv .pe2 { display: flex; gap: 8px; padding: 12px 14px 14px; border-top: 1px solid rgba(255,255,255,.08); }
.pv .bp { height: 46px; border-radius: 14px; border: 0; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 15px; font-weight: 600; cursor: pointer; padding: 0 16px; color: #fff; }
.pv .bp.pri { flex: 1; background: var(--az); }
.pv .bp.sec { width: 46px; padding: 0; background: rgba(255,255,255,.1); }
.pv .bp[disabled] { opacity: .4; }
.pv .menu2 { margin: 0 12px 8px; padding: 4px; border-radius: 12px; background: rgba(255,255,255,.06); display: grid; }
.pv .menu2 button { display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 10px; border: 0; background: none; color: #fff; border-radius: 8px; font-size: 13.5px; cursor: pointer; text-align: left; }
.pv .menu2 button:hover { background: rgba(255,255,255,.07); }
.pv .msg { margin: 0 12px 8px; padding: 8px 12px; border-radius: 10px; background: rgba(102,187,106,.14); color: #c8e6c9; font-size: 13px; }
.pv .dv { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid rgba(255,255,255,.08); font-size: 13.5px; }
.pv .dv:first-child { border-top: 0; }
.pv .dv .ic { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: rgba(255,255,255,.08); flex: none; }
.pv .dv .ic.on { background: rgba(255,179,0,.22); color: var(--co-luz-claro); }
.pv .dv .ic.ar { background: rgba(79,195,247,.18); color: var(--co-info); }
.pv .dv > span { flex: 1; min-width: 0; }
.pv .dv small { display: block; color: var(--co-texto-2); font-size: 12px; }
.pv .barra-area { position: absolute; z-index: 30; left: calc((100% - var(--painel)) / 2); transform: translateX(-50%); display: flex; align-items: center; gap: 4px; padding: 5px; border-radius: 16px; }
.pv .barra-area.t { top: 12px; }
.pv .barra-area.b { bottom: 12px; }
.pv .barra-area button { height: 38px; padding: 0 14px; border-radius: 11px; display: inline-flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 500; border: 0; background: none; color: #fff; cursor: pointer; white-space: nowrap; }
.pv .barra-area button.on { background: rgba(255,255,255,.16); }
.pv .barra-area button.pri { background: var(--az); font-weight: 600; }
.pv .barra-area .sp { width: 1px; height: 22px; background: rgba(255,255,255,.16); margin: 0 4px; }
.pv .barra-area small { color: var(--co-texto-2); font-size: 12.5px; padding: 0 6px; }
.pv .toque { position: absolute; z-index: 40; left: 50%; top: 50%; transform: translate(-50%,-50%); }
@media (max-height: 500px) and (orientation: landscape) { .pv.com-painel { --painel: 300px; } .pv .pn.lado { width: 290px; top: 8px; bottom: 8px; right: 8px; } .pv .sau { top: 10px; left: calc(10px + var(--co-esq-topo, 0px)); padding: 6px 12px; } .pv .sau b { font-size: 19px; } .pv .sau span { display: none; } .pv .resumo { top: 10px; right: 10px; } .pv .dock { bottom: 10px; } .pv .dock button { height: 36px; font-size: 13px; } .pv .pn .blo { padding: 6px 14px 8px; } .pv .bp { height: 40px; } }
@media (min-width: 601px) and (max-width: 1100px) { .pv.com-painel .sau span { display: none; } }
.pv { container: copv / inline-size; } /* o que sobra ao lado do painel depende do tamanho do CARD (barra lateral do HA aberta), não da tela */
@container copv (max-width: 1000px) { .pv.com-painel .sau span { display: none; } } /* painel do robô ao lado em tela média: só a hora, sem encostar no resumo */
@media (max-width: 600px) { .pv.com-painel { --painel: 0px; } .pv .dica-pe { display: block; } .pv .sau { top: 10px; left: calc(10px + var(--co-esq-topo, 0px)); padding: 7px 12px; } .pv .sau b { font-size: 19px; } .pv .sau span { display: none; } .pv .resumo { top: 10px; right: 10px; } .pv .resumo > * { padding: 0 9px; font-size: 12px; } .pv .resumo .ex-pe { display: none; } .pv .dock { bottom: 12px; } .pv .dock button { height: 40px; font-size: 13.5px; } .pv .ilha { left: 10px; right: 10px; bottom: 12px; justify-content: space-between; } .pv .ilha .ex-pe { display: none; } .pv .ilha .hora small { display: none; } .pv .fila { justify-content: flex-start; left: 0; right: 0; padding: 0 10px; } .pv .pn.lado, .pv .pn.canto { left: 8px; right: 8px; bottom: 8px; top: auto; width: auto; max-height: 72%; border-radius: 22px; } .pv .pn .alca { width: 40px; height: 4px; border-radius: 4px; background: rgba(255,255,255,.3); margin: 8px auto 0; flex: none; } .pv .barra-area { left: 50%; } .pv .barra-area.t small { display: none; } }
.pv .pn .alca { display: none; }
@media (max-width: 600px) { .pv .pn .alca { display: block; } }
@media (min-width: 601px) and (max-width: 1024px) and (orientation: portrait) { .pv.com-painel { --painel: 0px; } .pv .pn.lado, .pv .pn.canto { left: 12px; right: 12px; bottom: 12px; top: auto; width: auto; max-height: 52%; border-radius: 22px; } .pv .pn .alca { display: block; } } /* tablet em pé: folha embaixo, a planta ocupa a largura toda em cima */
.pv.modo-area .dock, .pv.modo-area .fila, .pv.modo-area .ilha { display: none; }
.pv .barra-area .sg.vis { display: flex; gap: 2px; background: rgba(255,255,255,.06); border-radius: 11px; padding: 2px; }
.pv .barra-area .sg.vis button { height: 34px; }
.pv .barra-area .div { width: 1px; height: 22px; background: rgba(255,255,255,.16); margin: 0 4px; }
.pv .barra-area button[disabled] { opacity: .4; cursor: default; }
.pv .barra-area .leit { display: flex; flex-direction: column; padding: 0 8px 0 10px; font-size: 13.5px; color: #e8eaed; line-height: 1.25; white-space: nowrap; }
.pv .barra-area .leit b { font-weight: 600; }
.pv .barra-area .leit small { padding: 0; }
.pv .avisos-a { position: absolute; z-index: 30; top: 66px; left: calc((100% - var(--painel)) / 2); transform: translateX(-50%); display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; max-width: 92%; }
.pv .aviso-a { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; font-size: 12.5px; background: rgba(22,24,27,.9); border: 1px solid rgba(255,255,255,.12); color: #e8eaed; }
.pv .aviso-a.o { border-color: rgba(255,167,38,.55); }
.pv .aviso-a.o ha-icon { color: var(--co-aviso); }
.pv .aviso-a.m ha-icon { color: #cfd8dc; }
.pv .aviso-a.f ha-icon { color: var(--co-erro-claro); }
.pv .aviso-a.fraco { opacity: .8; }
.pv .aviso-a a { color: var(--co-info); cursor: pointer; font-weight: 500; }
@media (max-width: 600px) { .pv .barra-area.b .leit small { display: none; } .pv .barra-area.b { flex-wrap: wrap; justify-content: center; max-width: 94%; } .pv .avisos-a { top: 60px; } .pv .barra-area .sg.vis button { padding: 0 10px; } }
@media (max-width: 600px) { .pv .barra-area.t { max-width: 96%; } .pv .barra-area.t [data-ferr] .tx { display: none; } .pv .barra-area.t button { padding: 0 10px; } .pv .barra-area.b .leit { flex-basis: 100%; align-items: center; padding: 4px 0 6px; } .pv .barra-area.b .sp { display: none; } .pv .barra-area.b button { padding: 0 12px; } .pv .avisos-a .aviso-a { font-size: 12px; } }
@media (max-width: 600px) { .pv .barra-area, .pv .avisos-a { left: 8px; right: 8px; transform: none; justify-content: center; max-width: none; } .pv .barra-area.t { flex-wrap: nowrap; } .pv.modo-area .hud .sau, .pv.modo-area .hud .resumo, .pv.modo-area .hud .dica-pe { display: none; } }
@keyframes pisoPulsa { 50% { fill: rgba(102,187,106,.62); } }
.pv .info-r { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 0 14px 10px; }
.pv .info-r div { display: grid; }
.pv .info-r small { color: var(--co-texto-3); font-size: 12px; }
.pv .info-r b { font-size: 14px; font-weight: 600; }
.pv .pn .chs .ch.on[data-rc] { background: var(--co-ok-fundo); border-color: var(--co-ok-forte); color: #fff; }
.pv .resumo, .pv .dock, .pv .ilha, .pv .info-r, .pv .pn .nm2 small { font-variant-numeric: tabular-nums; } /* valores que mudam sozinhos (W, %, hora, acesas) não pulam de largura */
.pv .pn .nm2 > b { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.2; overflow-wrap: anywhere; } /* nome longo: até 2 linhas, sem cortar no meio */
.pv .rb-curto { display: none; }
@media (max-width: 600px) { .pv .resumo .rb-curto { display: inline; } } /* celular: a pílula do robô diz o estado curto, não só a bateria */`;
/* PV-CSS:FIM */

// Centro de um polígono pela ÁREA (pts em % da planta). Cômodo em L: a média dos cantos cai na borda; este não.
// A mesma conta está no editor (co-house-panel.js), para o nome ficar no mesmo lugar nas duas telas.
// Área que a casa ocupa no render (% da imagem: x0, y0, x1, y1), achada nos próprios pixels: o fundo é a cor dos
// cantos; a casa é o que difere dele. Vale para qualquer casa e proporção (nada fixo). null = não deu para medir.
function coCaixaDaCasa(img) {
  try {
    const W = 240, H = Math.max(1, Math.round(W * img.naturalHeight / img.naturalWidth));
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, px = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const cantos = [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]].map(([x, y]) => px(x, y));
    const fundo = [0, 1, 2].map((c) => cantos.map((k) => k[c]).sort((a, b) => a - b)[1]); // mediana: um canto pode ter casa
    const lin = new Array(H).fill(0), col = new Array(W).fill(0);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = px(x, y); if (Math.abs(k[0] - fundo[0]) + Math.abs(k[1] - fundo[1]) + Math.abs(k[2] - fundo[2]) > 30) { lin[y]++; col[x]++; } }
    const borda = (v, min) => { const a = v.findIndex((n) => n > min); let b = v.length - 1; while (b > a && !(v[b] > min)) b--; return a < 0 ? null : [a, b]; };
    const ly = borda(lin, W * 0.01), lx = borda(col, H * 0.01);
    if (!ly || !lx) return null;
    const m = 1.5, c = [lx[0] / W * 100 - m, ly[0] / H * 100 - m, (lx[1] + 1) / W * 100 + m, (ly[1] + 1) / H * 100 + m].map((v) => Math.max(0, Math.min(100, v)));
    return (c[2] - c[0]) * (c[3] - c[1]) > 1500 ? c.map((v) => Math.round(v * 10) / 10) : null; // menos de 15% da imagem: medida duvidosa
  } catch (e) { return null; } // imagem de outro endereço (canvas bloqueado) ou sem canvas
}

function coCentroPoligono(pts) {
  const p = (pts || []).map((q) => [Number(q[0]), Number(q[1])]).filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]));
  if (!p.length) return [0, 0];
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], c = x0 * y1 - x1 * y0; a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; }
  if (Math.abs(a) < 1e-9) return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  return [cx / (3 * a), cy / (3 * a)];
}

// Nome amigável de uma entidade (12/12/2026, docs/LINGUAGEM.md) — IDÊNTICO no card e no editor. Usa o nome que a
// pessoa deu no HA; desfaz a repetição que o HA cria quando aparelho e entidade têm o mesmo nome ("Robô Robô");
// sem entidade no HA, mostra o código legível ("Ar condicionado ml"), nunca "climate.x" como título.
function coNome(st, eid, reserva) {
  let n = String(st?.attributes?.friendly_name || "").trim().replace(/\s+/g, " ");
  const p = n.split(" ");
  if (p.length >= 2 && p.length % 2 === 0) {
    const h = p.length / 2;
    if (p.slice(0, h).join(" ").toLowerCase() === p.slice(h).join(" ").toLowerCase()) n = p.slice(0, h).join(" ");
  }
  if (n) return n;
  if (reserva) return String(reserva);
  const id = String(eid || "").split(".")[1] || "";
  return id ? id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "";
}

// Estado do robô em palavras — a MESMA regra no card e no editor. Separa: entidade que não existe (ausente),
// sem resposta do aparelho (indisponível) e repouso. A conexão local de alguns robôs cai e volta a cada poucos
// minutos: se ele estava disponível há pouco, mostra o último estado com "reconectando" em vez de piscar.
function coSituacaoRobo(eid, st, agora = Date.now()) {
  // memória comum do último estado com resposta: o card e o editor leem a mesma (mesma janela do navegador)
  const mem = (globalThis.__coRoboUltimo = globalThis.__coRoboUltimo || {});
  if (st && !["unavailable", "unknown"].includes(st.state)) mem[eid] = { state: st.state, t: agora };
  const ultimo = mem[eid];
  const NOMES = { cleaning: "Limpando", docked: "Na base", idle: "Parado", paused: "Pausado", returning: "Voltando à base", error: "Com erro" };
  if (!st) return { tipo: "ausente", texto: "Robô não existe no HA" };
  if (st.state === "unavailable" || st.state === "unknown") {
    if (ultimo && NOMES[ultimo.state] && agora - ultimo.t < 180000) return { tipo: "reconectando", texto: `${NOMES[ultimo.state]} · reconectando` };
    return { tipo: "indisponivel", texto: "Sem conexão" };
  }
  return { tipo: st.state === "error" ? "erro" : "ok", texto: NOMES[st.state] || st.state };
}

// Texto da situação do robô, igual no card e no editor: o sensor de situação do Co-Vacuum para esse robô, quando existe
// (ele sabe mais: "Sem conexão local", "Limpando a Sala"…); senão, a leitura do próprio estado (coSituacaoRobo).
function coTextoRobo(states, eid, agora = Date.now()) {
  if (!eid || !states) return coSituacaoRobo(eid, undefined, agora).texto;
  const sen = Object.keys(states).find((e) => e.startsWith("sensor.") && states[e].attributes?.robo === eid && "estado_ha" in (states[e].attributes || {}));
  const v = sen && states[sen].state;
  if (v && !["unknown", "unavailable", ""].includes(v)) return v;
  return coSituacaoRobo(eid, states[eid], agora).texto;
}


// Robô da casa na lista do Co-Vacuum. Ele lista a entidade que ele mesmo cria; a casa pode apontar a entidade de
// origem (ex.: LocalTuya) que ele controla. "entidade_origem" só existe se o Co-Vacuum mandar (versões futuras).
// por que um sensor não tem número: inexistente, indisponível (integração/aparelho fora) ou sem leitura (desconhecido)
function coSemDado(st) {
  if (!st) return { motivo: "ausente", txt: "Não existe no HA" };
  if (st.state === "unavailable") return { motivo: "indisponivel", txt: "Indisponível" };
  return { motivo: "desconhecido", txt: "Sem leitura" };
}

// folha embaixo (e não painel ao lado): celular, ou tablet em pé (a planta larga ficaria minúscula ao lado do painel)
function coFolhaEmbaixo() {
  const w = window.innerWidth, h = window.innerHeight;
  return w <= 600 || (w <= 1024 && h > w);
}

function coRoboDoCoVacuum(robos, entidade) {
  return (Array.isArray(robos) ? robos : []).find((x) => x && entidade && (x.entidade === entidade || x.entidade_origem === entidade)) || null;
}

// Aparelhos que não são luz (14/12/2026): ficam fora de "Luzes acesas" e do "Desligar todas"
const CO_NAO_LUZ = /^(climate|water_heater|vacuum|cover|media_player|humidifier|scene|script)\./; // não são luzes: fora da contagem e do "Desligar todas"

class CoHouseCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = undefined;
    this._imageRatio = null;
    this._resizeHandler = () => this._render();
  }

  setConfig(config) {
    this._ultimaAssinatura = null;
    this._cardConfig = config || {};
    this._config = { ...(this._casaConfig || {}), ...this._cardConfig };
    this._imageRatio = this._numCfg("aspect_ratio", 0) || this._imageRatio;
    if (this._cardConfig.casa !== this._casaPedida) this._casaPedida = undefined; // trocou de casa: busca de novo
    this._render();
  }

  // O painel Casa acabou de ler a casa: entrega a configuração e o card não pede de novo (optimize, 12/12: a segunda
  // leitura atrasava a planta em ~80 ms no PC e ~0,3 s no celular). Os avisos (salvou, reconectou) continuam ligados.
  _usarCasa(casa, config) {
    if (!casa || casa !== this._cardConfig?.casa || !config || typeof config !== "object") return;
    this._casaPedida = casa;
    this._casaVez = (this._casaVez || 0) + 1;
    this._casaConfig = config;
    this._casaErro = "";
    this._casaTentativas = 0;
    this._config = { ...config, ...this._cardConfig };
    this._imageRatio = this._numCfg("aspect_ratio", 0) || null;
    this._ultimaAssinatura = null;
  }

  // Configuração salva na integração (websocket co_house/config). O que estiver no card tem prioridade.
  async _carregarCasa() {
    const casa = this._cardConfig?.casa;
    if (!casa || !this._hass?.connection) return;
    this._ligarAvisosCasa(); // também depois de o card sair da tela e voltar
    if (this._casaPedida === casa) return;
    this._casaPedida = casa;
    clearTimeout(this._casaTentaT);
    const vez = (this._casaVez = (this._casaVez || 0) + 1); // duas leituras juntas: só a última vale (a outra pode trazer a planta de antes)
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/config", casa });
      if (vez !== this._casaVez) return;
      this._casaConfig = r?.config || {};
      this._casaErro = "";
      this._casaTentativas = 0;
    } catch (e) {
      if (vez !== this._casaVez) return;
      // falhou (HA reiniciando, sem rede, arquivo danificado): a planta que já estava na tela fica; tenta de novo sozinho
      this._casaConfig = this._casaConfig || {};
      this._casaErro = e?.code === "danificado" ? "O arquivo da planta está danificado. Um administrador pode voltar uma versão salva no item Casa da barra lateral."
        : coHouseErroTexto(e, "Não deu para carregar a planta.");
      // só o temporizador libera a nova tentativa (o HA chama o card várias vezes por segundo)
      const n = (this._casaTentativas = (this._casaTentativas || 0) + 1);
      if (e?.code !== "danificado") this._casaTentaT = setTimeout(() => { this._casaPedida = undefined; this._carregarCasa(); }, Math.min(60000, 5000 * n));
    }
    this._config = { ...this._casaConfig, ...this._cardConfig };
    this._imageRatio = this._numCfg("aspect_ratio", 0) || null;
    this._ultimaAssinatura = null;
    this._render();
  }

  // Avisos da integração: salvou no editor (recarrega sozinho) e a conexão voltou (pode ter sido salvo algo nesse meio-tempo)
  _ligarAvisosCasa() {
    if (!this._casaReconecta && this._hass.connection.addEventListener) {
      // a conexão caiu e voltou: pode ter sido salvo algo nesse meio-tempo
      this._casaReconecta = () => { this._casaPedida = undefined; this._carregarCasa(); };
      this._hass.connection.addEventListener("ready", this._casaReconecta);
    }
    if (!this._casaEvento) {
      this._casaEvento = this._hass.connection.subscribeMessage((ev) => {
        if (ev?.casa === this._cardConfig?.casa) { this._casaPedida = undefined; this._carregarCasa(); }
      }, { type: "co_house/assinar" }).catch(() => null);
    }
  }

  connectedCallback() {
    window.addEventListener("resize", this._resizeHandler);
    window.addEventListener("orientationchange", this._resizeHandler);
    if (this._roboInfo) this._roboVivoAssinar(); // voltou para a tela: volta a acompanhar a robô
    this._render();
  }

  disconnectedCallback() {
    this._cancelarEsperaDetalhes();
    this._observadorPlanta?.disconnect();
    window.visualViewport?.removeEventListener("resize", this._agendarEncaixe);
    if (this._rafEncaixe) cancelAnimationFrame(this._rafEncaixe);
    this._rafEncaixe = 0;
    if (this._casaEvento) {
      this._casaEvento.then((desfazer) => desfazer && desfazer());
      this._casaEvento = null;
    }
    if (this._casaReconecta) { this._hass?.connection?.removeEventListener?.("ready", this._casaReconecta); this._casaReconecta = null; }
    clearTimeout(this._casaTentaT);
    if (this._casaErro) this._casaPedida = undefined; // estava esperando para tentar de novo: tenta quando voltar à tela
    this._roboVivoParar();
    if (this._rvRaf) { cancelAnimationFrame(this._rvRaf); this._rvRaf = null; }
    window.removeEventListener("resize", this._resizeHandler);
    window.removeEventListener("orientationchange", this._resizeHandler);
    this._restoreTick(false);
    this._cortinas?.fechar();
  }

  set hass(hass) {
    this._hass = hass;
    this._carregarCasa();
    if (this._desenho) return; // desenhando a área do robô: não redesenha (perderia o retângulo e o nome digitado)
    // O HA chama isto a cada mudança de QUALQUER entidade da casa (várias vezes por segundo). Redesenhar a planta inteira
    // toda vez fazia o toque "travar". Agora só redesenha quando muda algo que a planta usa, ou o minuto do relógio.
    const assinatura = this._assinatura();
    if (assinatura === this._ultimaAssinatura) return;
    // fora da tela (outra aba do painel): não desenha; ao voltar, o connectedCallback desenha com o estado de agora
    if (this.isConnected === false) return;
    this._ultimaAssinatura = assinatura;
    this._render();
  }

  // Entidades que a planta usa (camadas, botões, sensor de luzes acesas) e quando cada uma mudou pela última vez
  _entidadesUsadas() {
    if (this._usadasDe === this._config) return this._usadas;
    const ids = new Set();
    const add = (v) => [].concat(v || []).forEach((e) => { if (typeof e === "string" && e.includes(".")) ids.add(e); });
    for (const l of this._layerDefinitions(true)) add([l.entity, l.controlEntity, l.colorEntity, l.power, l.fallback, l.restore, l.saved]);
    add(this._config.imagens?.natal?.entidade); // Natal (1.0.6): a entidade que liga o pacote de Natal
    for (const i of this._iconDefinitions()) add([i.entity, i.power, i.hold, i.holdFallback, i.fallback, i.restore, i.saved]);
    add(this._config.lights_on_sensor);
    for (const m of this._medidores()) add([m.sensor, m.texto_entidade]);
    for (const d of this._config.sh3d?.aberturas || this._config.sh3d?.cortinas || []) for (const c of d.camadas || []) add(c.entidade);
    this._usadasDe = this._config;
    this._usadas = [...ids];
    this._preCarregar();
    return this._usadas;
  }

  _assinatura() {
    const st = this._hass?.states || {};
    const partes = this._entidadesUsadas().map((e) => `${e}=${st[e]?.state ?? "-"}@${st[e]?.last_updated ?? ""}`);
    const r = this._robo();
    if (r) for (const e of [r.entidade, this._roboSensor(r), this._roboBateriaId(), this._roboAberto && this._roboAguaId, ...(this._roboAberto && this._roboOpIds || [])].filter(Boolean)) partes.push(`${e}=${st[e]?.state ?? "-"}@${st[e]?.last_updated ?? ""}`);
    return `${Math.floor(Date.now() / 60000)}|${partes.join(";")}`;
  }

  // Deixa as imagens das luzes já carregadas: acender fica instantâneo (sem baixar 2 MB na hora).
  // 0.17: só DEPOIS que a planta e as luzes acesas na tela chegaram, e duas por vez, com prioridade baixa. Antes as ~28
  // imagens (~63 MB) disputavam a rede com as que estão à vista: no celular em Wi-Fi a planta levava 6 s e as luzes 14 s.
  _preCarregar() {
    if (typeof Image === "undefined") return; // fora do navegador (testes)
    const urls = new Set();
    for (const l of this._layerDefinitions()) [l.on, l.map, l.mapBase, ...Object.values(l.images || {})].filter(Boolean).forEach((u) => urls.add(this._versioned(u)));
    const fila = [...urls], vez = (this._preVez = (this._preVez || 0) + 1);
    this._imgsPre = [];
    const proxima = () => {
      if (vez !== this._preVez || !fila.length) return; // configuração mudou: a fila velha para
      const i = new Image();
      i.decoding = "async";
      i.fetchPriority = "low";
      i.onload = i.onerror = proxima;
      i.src = fila.shift();
      this._imgsPre.push(i);
    };
    let tentativas = 0;
    const comecar = () => {
      if (vez !== this._preVez) return;
      const vistas = [...(this.shadowRoot?.querySelectorAll("img") || [])];
      // ainda não desenhou (até ~5 s): espera; desenhado: espera as imagens à vista terminarem (carregar ou falhar)
      if (!vistas.length && tentativas++ < 20) { setTimeout(comecar, 250); return; }
      Promise.all(vistas.filter((im) => !im.complete).map((im) => new Promise((ok) => { im.addEventListener("load", ok, { once: true }); im.addEventListener("error", ok, { once: true }); })))
        .then(() => { proxima(); proxima(); });
    };
    setTimeout(comecar, 0);
  }

  // Card novo no painel: já vem com a casa desta instalação
  static async getStubConfig(hass) {
    try { const r = await hass.connection.sendMessagePromise({ type: "co_house/casas" }); if (r?.padrao) return { casa: r.padrao }; } catch (e) { /* integração fora do ar: fica o exemplo */ }
    return { casa: "casa" };
  }

  // Editor do card pela tela: só a casa (a planta se monta no item da barra lateral)
  static getConfigForm() {
    return { schema: [{ name: "casa", required: true, selector: { text: {} } }], computeLabel: () => "Casa",
      computeHelper: () => "O nome da casa em minúsculas, sem acento. A planta se monta no item da barra lateral." };
  }

  getCardSize() {
    return 8;
  }

  _numCfg(name, fallback) {
    const value = this._config?.[name];
    const num = Number(value);
    return Number.isFinite(num) ? num : fallback;
  }

  _state(entityId) {
    return this._hass?.states?.[entityId]?.state ?? "unknown";
  }

  // Ligado (14/12/2026, aparelhos além de luz): cortina/portão = aberta; TV/som = ligada (qualquer estado menos desligada);
  // o resto, "on" (luz, interruptor, ventilador, umidificador, script rodando).
  _isOn(entityId) {
    const st = this._state(entityId), dom = String(entityId || "").split(".")[0];
    if (dom === "cover") return st === "open" || st === "opening";
    if (dom === "media_player") return !!st && !["off", "standby", "unavailable", "unknown"].includes(st);
    // 29/12/2026: aparelhos que, ligados, dizem o que estão fazendo (e não "on"): ar e aquecedor = o modo (frio, quente…);
    // robô = limpando ou voltando. Desligado, parado, indisponível ou desconhecido: desligado. O "on" continua valendo
    if (dom === "climate" || dom === "water_heater") return !!st && !["off", "unavailable", "unknown"].includes(st);
    if (dom === "vacuum") return ["on", "cleaning", "returning"].includes(st);
    return st === "on";
  }

  _callService(domain, service, data) {
    if (!this._hass) return;
    this._hass.callService(domain, service, data);
  }

  _toggle(entityId) {
    if (!entityId) return;
    const domain = entityId.split(".")[0];
    if (domain === "scene") { this._callService("scene", "turn_on", { entity_id: entityId }); return; } // cena: tocar executa
    this._callService(domain, "toggle", { entity_id: entityId });
  }

  // Led com relé de energia: sem energia liga o relé; com energia e Led apagado acende o Led; aceso corta a energia.
  // lightOnly: a tecla alimenta outras luzes também (chuveiros dos banheiros: tecla 1 = Frente + Fundo);
  // então apagar desliga só as lâmpadas, sem cortar a tecla.
  _powerTap(entityId, powerId, lightOnly = false) {
    if (!this._isOn(powerId)) {
      this._callService("switch", "turn_on", { entity_id: powerId });
    } else if (this._state(entityId) === "off") {
      this._callService("light", "turn_on", { entity_id: entityId });
    } else if (lightOnly) {
      this._callService("light", "turn_off", { entity_id: entityId });
    } else {
      this._callService("switch", "turn_off", { entity_id: powerId });
    }
  }

  // "Ligar para ajustar" (aviso Sem energia): liga a energia, só por pedido, e espera o controlador voltar (até 60 s).
  // aoPronto: chamado quando a entidade responde (o aviso abre os detalhes nativos). Cancelar: _pararEnergizar.
  _energizar(entityId, powerId, key = entityId, aoPronto = null) {
    const ready = () => !["unavailable", "unknown"].includes(this._state(entityId));
    if (!this._isOn(powerId)) this._callService(powerId.split(".")[0] === "input_boolean" ? "input_boolean" : "switch", "turn_on", { entity_id: powerId });
    if (this._isOn(powerId) && ready()) { aoPronto?.(); return; }
    this._connecting = this._connecting || {};
    clearInterval(this._connecting[key]?.timer);
    const aviso = { failed: false };
    this._connecting[key] = aviso;
    this._render();
    const t0 = Date.now();
    aviso.timer = setInterval(() => {
      if (this._isOn(powerId) && ready()) { clearInterval(aviso.timer); delete this._connecting[key]; this._ultimaAssinatura = null; if (aoPronto) aoPronto(); else this._render(); } // aoPronto antes do redesenho (que fecharia o aviso)
      else if (Date.now() - t0 > 60000) { clearInterval(aviso.timer); aviso.failed = true; this._render(); }
    }, 500);
  }
  _pararEnergizar(key) { const c = this._connecting?.[key]; if (!c) return; clearInterval(c.timer); delete this._connecting[key]; } // a energia fica como está

  // O Led já está na cor salva (input_text JSON {hs, b, e})? Tolerância pequena porque o controlador arredonda.
  _ledMatchesSaved(item) {
    let saved;
    try {
      saved = JSON.parse(this._state(item.saved));
    } catch (e) {
      return false;
    }
    if (!saved || this._state(item.entity) !== "on") return false;
    // Só vale cor informada depois de a energia voltar (num desliga-liga rápido o HA ainda guarda o estado antigo).
    const light = this._hass?.states?.[item.entity];
    const power = this._hass?.states?.[item.power];
    if (light && power && new Date(light.last_updated) <= new Date(power.last_changed)) return false;
    if (typeof saved.e === "string" && !["Default", "Mode Color", "Mode White"].includes(saved.e)) {
      return this._attr(item.entity, "effect") === saved.e;
    }
    const hs = this._attr(item.entity, "hs_color");
    if (!Array.isArray(hs) || !Array.isArray(saved.hs)) return false;
    const dHue = Math.abs((((Number(hs[0]) - saved.hs[0]) % 360) + 540) % 360 - 180);
    const dSat = Math.abs(Number(hs[1]) - saved.hs[1]);
    const dBri = saved.b ? Math.abs(Number(this._attr(item.entity, "brightness")) - saved.b) : 0;
    return dHue <= 3 && dSat <= 3 && dBri <= 8;
  }

  // Luz que o "segurar" de uma tecla abre: o grupo, ou a primeira lâmpada que existir enquanto ele não carregar.
  _holdEntity(item) {
    if (!item.hold) return "";
    return [item.hold, ...(item.holdFallback || [])].find((e) => this._hass?.states?.[e]) || item.hold;
  }

  // Entidade com reserva: se a principal (ex.: grupo de luz ainda não carregado) não existir no HA,
  // usa a primeira entidade de "fallback" que existir.
  _resolveCfg(cfg) {
    if (!cfg.fallback || this._hass?.states?.[cfg.entity]) return cfg;
    const alt = cfg.fallback.find((e) => this._hass?.states?.[e]);
    return alt ? { ...cfg, entity: alt } : cfg;
  }

  // Cor salva é o vermelho padrão do controlador (0°, 100%, brilho máximo): ao religar não há o que ajustar.
  _savedIsFactory(cfg) {
    let saved;
    try {
      saved = JSON.parse(this._state(cfg.saved));
    } catch (e) {
      return false;
    }
    if (!saved || !Array.isArray(saved.hs)) return false;
    if (typeof saved.e === "string" && !["Default", "Mode Color", "Mode White"].includes(saved.e)) return false;
    const hue = Number(saved.hs[0]);
    return (hue < 1 || hue > 359) && Number(saved.hs[1]) >= 99 && Number(saved.b) >= 254;
  }

  // Led ajustando: energia ligada e ainda não está na cor salva (controlador reconectando ou restauração rodando).
  _ledBusy(cfg) {
    if (!cfg.power || !cfg.restore || !cfg.saved || !this._isOn(cfg.power)) return false;
    if (this._savedIsFactory(cfg)) return false;
    const offline = ["unavailable", "unknown"].includes(this._state(cfg.entity));
    const running = Number(this._attr(cfg.restore, "current")) > 0;
    return offline || (running && !this._ledMatchesSaved(cfg));
  }

  // Cor que vai voltar (para o quadradinho da etiqueta); cena/efeito vira um arco-íris.
  _savedSwatch(cfg) {
    let saved;
    try {
      saved = JSON.parse(this._state(cfg.saved));
    } catch (e) {
      return "";
    }
    if (!saved) return "";
    if (typeof saved.e === "string" && !["Default", "Mode Color", "Mode White"].includes(saved.e)) {
      return "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)";
    }
    if (Array.isArray(saved.hs)) return `hsl(${Number(saved.hs[0]) || 0}, ${Number(saved.hs[1]) || 0}%, 50%)`;
    return "";
  }

  // Etiqueta "Ajustando ■ Ns" do Led com relé (■ = cor que vai voltar): do relé ligar até o Led estar na cor salva.
  // A contagem parte da média das últimas vezes (guardada no navegador; começa em 10 s); passou do tempo vira "…".
  // Devolve {seconds, swatch} ou null.
  _restoreLabel(item) {
    this._restoreRuns = this._restoreRuns || {};
    const busy = this._ledBusy(item);
    const run = this._restoreRuns[item.entity];
    if (busy && !run) this._restoreRuns[item.entity] = Date.now();
    if (!busy && run) {
      const ms = Date.now() - run;
      if (ms > 2000 && ms < 60000) this._restoreLearn(item.entity, ms);
      delete this._restoreRuns[item.entity];
    }
    this._restoreTick(Object.keys(this._restoreRuns).length > 0);
    if (!busy) return null;
    return { seconds: this._restoreSegundos(item.entity), swatch: this._savedSwatch(item) };
  }

  _restoreSegundos(entityId) {
    const left = Math.ceil((this._restoreEstimate(entityId) - (Date.now() - this._restoreRuns[entityId])) / 1000);
    return left > 0 ? `${left}s` : "…";
  }

  _restoreEstimate(entityId) {
    try {
      const v = JSON.parse(localStorage.getItem("co-floorplan-led-restore-ms") || "{}")[entityId];
      if (Array.isArray(v) && v.length) return v.reduce((a, b) => a + b, 0) / v.length;
    } catch (e) {
      // sem armazenamento: usa o padrão
    }
    return 10000;
  }

  _restoreLearn(entityId, ms) {
    try {
      const all = JSON.parse(localStorage.getItem("co-floorplan-led-restore-ms") || "{}");
      all[entityId] = (all[entityId] || []).concat(ms).slice(-5);
      localStorage.setItem("co-floorplan-led-restore-ms", JSON.stringify(all));
    } catch (e) {
      // sem armazenamento: não aprende
    }
  }

  // Conta a cada 1 s enquanto alguma contagem está ativa (o HA não manda atualização a cada segundo). Só o número muda:
  // troca o texto no lugar (0.17; antes redesenhava a planta inteira a cada segundo). Sem a etiqueta na tela, redesenha.
  _restoreTick(active) {
    if (active && !this._restoreTimer) this._restoreTimer = setInterval(() => this._restoreContar(), 1000);
    if (!active && this._restoreTimer) {
      clearInterval(this._restoreTimer);
      this._restoreTimer = null;
    }
  }

  _restoreContar() {
    const els = this.shadowRoot?.querySelectorAll("[data-restante]") || [];
    if (!els.length) { this._render(); return; }
    for (const el of els) if (this._restoreRuns?.[el.dataset.restante]) el.textContent = this._restoreSegundos(el.dataset.restante);
  }

  _ligarPainel() {
    const raiz = this.shadowRoot;
    // pílulas (protótipo: hud)
    raiz.querySelectorAll(".pv [data-pva]").forEach((el) => el.addEventListener("click", (ev) => {
      const a = el.dataset.pva;
      if (a === "desligar") { setTimeout(() => this._pvAvisar("Todas as luzes desligadas"), 0); return; } // desligar: o data-action faz o resto
      ev.preventDefault(); ev.stopPropagation();
      if (a === "editar") this.dispatchEvent(new CustomEvent("co-house-editar", { bubbles: true, composed: true }));
      else if (a === "robo") raiz.querySelector(".robo-bt")?.click();
      else if (a === "acesas") this._pvAvisar(this._luzesAcesas().map((x) => x.nome).join(" · ") || "Nenhuma luz acesa");
      else if (a === "ilha-mais") { this._pvIlhaMais = !this._pvIlhaMais; this._render(); }
      else if (a === "faixa-mais") { this._pvFaixaMais = !this._pvFaixaMais; this._render(); if (this._pvFaixaMais) raiz.querySelector(".faixa-mais button")?.focus(); }
    }));
    raiz.querySelectorAll(".pv [data-sensor]").forEach((el) => el.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); if (this._pvFaixaMais) { this._pvFaixaMais = false; this._render(); } this._moreInfo(el.dataset.sensor); }));
    raiz.querySelector(".faixa-mais")?.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { this._pvFaixaMais = false; this._render(); } });
    // aviso "Sem energia" (luz atrás de um relé desligado): o único painel de aparelho do card (13/12/2026)
    const pn = this._painel;
    if (!pn?.eid) return;
    const fechar = () => { this._pararEnergizar(pn.botao); this._painel = null; this._render(); };
    raiz.querySelectorAll(".co-dlg [data-pd]").forEach((el) => el.addEventListener("click", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const a = el.dataset.pd;
      if (a === "fechar") return fechar();
      if (a === "mais") { fechar(); this._moreInfo(pn.eid); return; }
      if (a === "energizar" && pn.power) { // pedido explícito: liga a energia; quando a luz responder, abre os detalhes do HA
        this._energizar(pn.eid, pn.power, pn.botao, () => { if (this._painel !== pn) return; this._painel = null; this._render(); this._moreInfo(pn.eid); });
      }
    }));
    const dlg = raiz.querySelector(".co-dlg .dlg");
    dlg?.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fechar(); } });
    if (dlg && !dlg.contains(raiz.activeElement)) (dlg.querySelector(".pri") || dlg.querySelector("button"))?.focus({ preventScroll: true });
  }

  // ===================== Visual aprovado (protótipo): pílulas, painéis e ações — dados reais do HA =====================
  _pvIc(n, cls = "") { return `<ha-icon icon="mdi:${n}"${cls ? ` class="${cls}"` : ""}></ha-icon>`; }
  _pvHora() { try { return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); } catch (e) { return this._timeText(); } }
  _pvData() { try { return new Date().toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" }).replace(".", ""); } catch (e) { return this._dateText(); } }
  _pvSaudacao() { const so = this._config.saudacao_opcoes || {}; return String(so.texto || "").trim() ? this._tituloSaudacao() : this._greeting().replace(/^[^\p{L}]+/u, ""); }
  // Botão aceso: a MESMA regra do desenho do botão (Led com relé segue o relé e a última cor; sem energia = apagado).
  _botaoAceso(item) {
    const powerOff = item.power ? !this._isOn(item.power) : false;
    const rgbView = item.kind === "rgb" && item.power ? this._rgbView(item) : undefined; // Led com relé: segue o relé na hora
    return { powerOff, rgbView, on: rgbView !== undefined ? Boolean(rgbView) : (!powerOff && this._isOn(item.entity)) };
  }
  // Luzes acesas: UMA regra para o contador, a lista, o "Desligar todas" e o anel dos botões (visual aprovado).
  // Conta aparelhos (botões de luz da planta), não imagens: a mesma luz com várias imagens, relé ou tecla conta uma vez.
  // Luz só com imagem (sem botão) também entra. Cada item diz como apagá-la (a mesma ação do toque quando acesa).
  _luzesAcesas() {
    const vistos = new Set(), lista = [];
    const nome = (e) => coNome(this._hass?.states?.[e], e);
    for (const cfg of this._iconDefinitions()) {
      const item = this._resolveCfg(cfg);
      if (!item?.entity || item.kind === "climate" || CO_NAO_LUZ.test(item.entity)) continue; // ar, cortina, TV…: não são luzes
      [item.entity, item.power, this._holdEntity(item)].filter(Boolean).forEach((e) => vistos.add(e));
      if (vistos.has("#" + item.entity) || !this._botaoAceso(item).on) continue;
      vistos.add("#" + item.entity);
      const apagar = item.power && !item.lightOnly ? item.power : item.entity; // = _powerTap com a luz acesa
      lista.push({ entity: item.entity, nome: nome(item.entity), apagar });
    }
    for (const l of this._layerDefinitions()) {
      const e = l.power || l.controlEntity || l.entity;
      if (!e || vistos.has(e) || vistos.has(l.entity) || CO_NAO_LUZ.test(l.entity || e) || !this._isOn(e)) continue;
      vistos.add(e);
      lista.push({ entity: e, nome: nome(l.entity || e), apagar: e });
    }
    return lista;
  }
  _pvAcesas() { return this._luzesAcesas().length; }
  // Textos das luzes acesas (14/12/2026): contador e botão, cada um "padrao", "proprio" (texto escrito) ou "simbolo"
  // (só o ícone; o número do contador fica). Sem a escolha: o botão com texto_botao já escrito conta como "proprio".
  _luzTextos() {
    const lo = this._config.luzes_opcoes || {}, ok = (m) => ["padrao", "proprio", "simbolo"].includes(m);
    const tc = String(lo.texto_contador || "").trim(), tb = String(lo.texto_botao || "").trim();
    let mc = ok(lo.modo_contador) ? lo.modo_contador : "padrao", mb = ok(lo.modo_botao) ? lo.modo_botao : (tb ? "proprio" : "padrao");
    if (mc === "proprio" && !tc) mc = "padrao";
    if (mb === "proprio" && !tb) mb = "padrao";
    return { mc, tc, mb, tb };
  }

  _pvTextoAcesas(n, compacto) {
    return compacto ? `${n} ${n === 1 ? "acesa" : "acesas"}` : `${n} ${n === 1 ? "luz acesa" : "luzes acesas"}`;
  }
  // indicadores no resumo (protótipo: "No resumo"); "lugar" = num lugar da casa (na planta)
  _pvMedsResumo() { return this._medidores().filter((m) => m.onde !== "lugar"); }
  _pvRoboTexto() {
    const r = this._robo(); if (!r) return null;
    const st = this._hass?.states?.[r.entidade]?.state, bat = this._roboBateria();
    return { st, bat, sit: this._roboSituacao(), pct: bat != null ? `${bat}%` : "" };
  }
  _pvRoboLado() { // painel do robô ocupando a lateral (e não o compacto do canto)
    if (!this._roboAberto || !this._robo() || this._desenho) return false;
    const st = this._hass?.states?.[this._robo().entidade]?.state;
    return !((st === "cleaning" || st === "paused" || st === "returning") && !this._roboExpandido);
  }

  _renderPv(resumo, lado) {
    const hud = resumo && !this._desenho && !(this._modoCom && !this._modoCom.noPainel) ? this._pvHud(resumo) : "";
    const toast = this._pvAviso ? `<div class="toast vidro" role="status">${this._escapeHtml(this._pvAviso)}</div>` : "";
    const robo = this._roboAberto && this._robo() && !this._desenho && !(this._modoCom && !this._modoCom.noPainel) ? this._pvRobo() : "";
    const disp = this._painel ? this._pvDisp() : "";
    const area = this._desenho && resumo ? this._pvBarraArea() : "";
    if (!hud && !toast && !robo && !disp && !area) return ""; // nada a mostrar (visual antigo sem painel aberto): o card fica como sempre foi
    const mais = hud && this._pvFaixaMais && resumo !== "ilha" ? this._pvFaixaMaisHtml() : "";
    return `<div class="pv${lado ? " com-painel" : ""}"><div class="hud">${hud}${toast}</div>${robo}${area}${mais}</div>${disp}<style>${CO_PV_CSS}</style>`; // o aviso fica fora do .pv: ele é contêiner e prenderia a posição fixa
  }

  // estado do robô em uma ou duas palavras, para a pílula do celular (o texto inteiro fica no title e no painel)
  _pvRoboCurto(sit) {
    const t = String(sit || "");
    const regras = [[/reconect/i, "Reconectando"], [/sem conex/i, "Sem conexão"], [/não existe/i, "Não existe"], [/erro/i, "Com erro"], [/voltando/i, "Voltando"],
      [/pausad/i, "Pausado"], [/limpando|iniciando/i, "Limpando"], [/na base|carregando/i, "Na base"], [/parado/i, "Parado"]];
    const achou = regras.find(([re]) => re.test(t));
    return achou ? achou[1] : t.split(/[·,]/)[0].trim().slice(0, 14);
  }

  // protótipo: hud()
  _pvHud(modo) {
    const E = (t) => this._escapeHtml(t), ic = (n, c) => this._pvIc(n, c), so = this._config.saudacao_opcoes || {}, lo = this._config.luzes_opcoes || {};
    const hora = so.hora === false ? "" : this._pvHora(), sauT = so.titulo === false ? "" : this._pvSaudacao(), data = so.data === false ? "" : this._pvData();
    const mostraSau = this._config.mostrar_saudacao !== false && (hora || sauT || data);
    const n = this._pvAcesas(), luzes = this._config.mostrar_luzes !== false;
    const rt = this._pvRoboTexto();
    const ind = this._pvMedsResumo().map((m) => { const v = this._vistaIndicador(m, true); if (!v) return "";
      return `<button class="ex-pe${v.semDado ? " sem-dado" : ""}" data-sensor="${E(m.sensor)}" title="${E([m.nome, v.txt].filter(Boolean).join(": "))}">${v.emoji ? `<span aria-hidden="true">${E(String(v.emoji).slice(0, 16))}</span>` : ic(String(v.icone || "mdi:flash").replace("mdi:", ""), v.estado ? "" : "am")}${E(v.txt || "")}</button>`; }).join("");
    const eng = this._engrenagem && this._hass?.user?.is_admin ? `<button class="eng" data-pva="editar" title="Configurar a planta (administrador)">${ic("cog-outline")}</button>` : "";
    const curto = rt ? this._pvRoboCurto(rt.sit) : "";
    const roboBt = rt ? `<button data-pva="robo" title="${E(rt.sit)}${rt.pct ? " · " + E(rt.pct) : ""}">${ic("robot-vacuum", "vd")}<span class="ex-pe">${E(rt.sit)}${rt.pct ? " · " : ""}</span>${curto ? `<span class="rb-curto">${E(curto)}${rt.pct ? " · " : ""}</span>` : ""}${E(rt.pct)}</button>` : "";
    const lt = this._luzTextos();
    const acesasBt = luzes && lo.contador !== false ? `<button data-pva="acesas"${lt.mc === "simbolo" ? ' class="so-num"' : ""} aria-label="${this._pvTextoAcesas(n, false)}">${ic("lightbulb-group", "am")}${lt.mc === "simbolo" ? `<span>${n}</span>` : lt.mc === "proprio" ? `<span>${n} ${E(lt.tc)}</span>` : modo === "ilha" ? this._pvTextoAcesas(n, true)
      : `<span class="ac-longo">${this._pvTextoAcesas(n, false)}</span><span class="ac-curto">${this._pvTextoAcesas(n, true)}</span>`}</button>` : "";
    const offTxt = lt.mb === "proprio" ? lt.tb : modo === "ilha" ? "Desligar" : "Desligar todas";
    const offBt = luzes && lo.botao !== false ? `<button class="off${lt.mb === "simbolo" ? " so-ic" : ""}" data-action="turn-off-all" data-pva="desligar"${lt.mb === "simbolo" ? ` aria-label="${E(offTxt)}"` : ""}${n ? (lt.mb === "simbolo" ? ` title="${E(offTxt)}"` : "") : ' disabled title="Nenhuma luz acesa"'}>${ic("power")}${lt.mb === "simbolo" ? "" : E(offTxt)}</button>` : "";
    if (modo === "ilha") {
      const climas = (this._iconDefinitions?.() || []).filter((i) => String(i.entity).startsWith("climate.") && this._isOn(i.entity));
      const mais = this._pvIlhaMais ? `<div class="ilha-mais vidro">${this._pvMedsResumo().map((m) => { const v = this._vistaIndicador(m, true); return v ? `<div><span>${ic("flash", "am")} ${E(m.nome || "Consumo")}</span><small>${E(v.txt)}</small></div>` : ""; }).join("")}
        ${rt ? `<div><span>${ic("robot-vacuum", "vd")} Robô</span><small>${E(rt.sit)}${rt.pct ? " · " + E(rt.pct) : ""}</small></div>` : ""}
        ${climas.map((i) => { const a = this._hass.states[i.entity]?.attributes || {}; return `<div><span>${ic("air-conditioner")} ${E(coNome(this._hass.states[i.entity], i.entity))}</span><small>${E(a.temperature != null ? a.temperature + "° · " : "")}${E({ cool: "resfriando", heat: "aquecendo", dry: "secando", fan_only: "ventilando", auto: "auto", heat_cool: "auto" }[this._state(i.entity)] || this._state(i.entity))}</small></div>`; }).join("")}</div>` : "";
      return `<div class="ilha vidro">${mostraSau ? `<span class="hora">${E(hora)}<small>${E(sauT)}</small></span>` : ""}${acesasBt}${offBt}${ind.replace(/<button class="ex-pe"/g, '<span class="ex-pe"').replace(/<\/button>/g, "</span>")}
        ${rt ? `<button class="ex-pe" data-pva="robo">${ic("robot-vacuum", "vd")}${E(rt.pct)}</button>` : ""}<button data-pva="ilha-mais" title="Mais">${ic(this._pvIlhaMais ? "chevron-down" : "chevron-up")}</button>${eng}</div>${mais}`;
    }
    const sau = mostraSau ? `<div class="sau vidro">${hora ? `<b>${E(hora)}</b>` : ""}<span>${sauT ? `<span class="s-t">${E(sauT)}</span>` : ""}${sauT && data ? `<span class="s-x"> · </span>` : ""}${data ? `<span class="s-d">${E(data)}</span>` : ""}</span></div>` : "";
    const nInd = this._pvMedsResumo().filter((m) => this._vistaIndicador(m, true)).length;
    const maisN = nInd ? `<button class="faixa-n" data-pva="faixa-mais" aria-haspopup="dialog" aria-label="Ver ${nInd === 1 ? "o indicador" : `os ${nInd} indicadores`} que não couberam" title="Ver tudo">+${nInd}</button>` : "";
    const resumo = ind || roboBt || eng ? `<div class="resumo vidro">${ind}${maisN}${roboBt}${eng}</div>` : "";
    const dock = acesasBt || offBt ? `<div class="dock vidro">${acesasBt}${offBt}</div>` : "";
    return `${sau}${dock}${resumo}`;
  }

  // Janela do "+N" (13/12/2026): tudo o que a faixa mostra, inclusive o que não coube no celular. Tocar num item faz o
  // mesmo que na faixa (indicador abre a entidade; robô abre o painel dele; luzes mostra quais estão acesas).
  _pvFaixaMaisHtml() {
    const E = (t) => this._escapeHtml(t), ic = (n, c) => this._pvIc(n, c), rt = this._pvRoboTexto(), n = this._pvAcesas();
    const linhas = this._pvMedsResumo().map((m) => { const v = this._vistaIndicador(m, true); if (!v) return "";
      return `<button data-sensor="${E(m.sensor)}">${v.emoji ? `<span class="em" aria-hidden="true">${E(String(v.emoji).slice(0, 16))}</span>` : ic(String(v.icone || "mdi:flash").replace("mdi:", ""), v.estado ? "" : "am")}<span class="nm">${E(m.nome || coNome(this._hass?.states?.[m.sensor], m.sensor))}</span><b>${E(v.txt || "")}</b></button>`; }).join("");
    const roboL = rt ? `<button data-pva="robo">${ic("robot-vacuum", "vd")}<span class="nm">Robô</span><b>${E(rt.sit)}${rt.pct ? " · " + E(rt.pct) : ""}</b></button>` : "";
    const luzL = this._config.mostrar_luzes !== false ? `<button data-pva="acesas">${ic("lightbulb-group", "am")}<span class="nm">Luzes</span><b>${E(this._pvTextoAcesas(n, false))}</b></button>` : "";
    return `<div class="faixa-mais-fundo" data-pva="faixa-mais"></div><div class="faixa-mais vidro" role="dialog" aria-modal="true" aria-label="Resumo da casa"><div class="fm-cab"><b>Resumo da casa</b><button class="fm-x" data-pva="faixa-mais" aria-label="Fechar">${ic("close")}</button></div>${linhas}${roboL}${luzL}</div>`;
  }

  _pvAvisar(t) { this._pvAviso = t; clearTimeout(this._pvAvisoT); this._pvAvisoT = setTimeout(() => { this._pvAviso = ""; this._render(); }, 2500); this._render(); }

  // Seletor de cor fixa (input_select) ligado à luz no editor, direto ou pela tecla que "segura" a luz
  _corSelDe(eid) {
    const ls = this._config.layers || [], cfgIcon = (this._config.icons || []).find((i) => i && i.entity === eid);
    const sel = ls.find((l) => l && (l.entity === eid || l.control_entity === eid) && l.color_entity)?.color_entity
      || (cfgIcon?.hold && ls.find((l) => l && l.entity === cfgIcon.hold && l.color_entity)?.color_entity) || "";
    return sel && this._hass?.states?.[sel] ? sel : "";
  }
  // Led com relé (ou lâmpadas atrás de uma tecla) sem energia: o controlador some do HA até ligar
  // Energia de uma lâmpada aberta pelo "segurar" (13/12/2026): a que a configuração dá a ela (camada com power), não
  // a tecla do botão por suposição. Sem energia configurada: abre os detalhes direto.
  _energiaDaLuz(eid) {
    const l = (this._config.layers || []).find((x) => x && x.power && (x.entity === eid || (Array.isArray(x.fallback) && x.fallback.includes(eid))));
    return l?.power || "";
  }
  _pvSemEnergia(p) { return !!p?.power && (!this._isOn(p.power) || ["unavailable", "unknown"].includes(this._state(p.eid))); }
  _abrirPainel(eid, extra = {}) {
    const p = { eid, power: extra.power || "", lightOnly: !!extra.lightOnly, botao: extra.botao || eid };
    // Luz e ar: os detalhes nativos do HA (cor, brilho, efeitos; modo, temperatura, ventilação). Luz de cor fixa por
    // seletor (relé + input_select): os detalhes do seletor. Só a luz atrás de um relé sem energia ganha o aviso do card.
    if (!this._pvSemEnergia(p)) { this._moreInfo((!eid.startsWith("light.") && this._corSelDe(eid)) || eid); return; }
    this._painel = p; this._ultimaAssinatura = null; this._render();
  }
  // Aviso "Sem energia" (13/12/2026): centrado na tela, no jeito dos diálogos do HA, por cima da planta (que não muda
  // de tamanho, zoom nem posição). Nome inteiro da luz. Ligar só pelo botão; espera responder (60 s), com cancelar.
  _pvDisp() {
    const p = this._painel; if (!p?.eid) return "";
    if (!this._pvSemEnergia(p) && !this._connecting?.[p.botao]) { this._painel = null; return ""; } // a energia voltou por fora
    const E = (t) => this._escapeHtml(t), ic = (n) => this._pvIc(n), S = this._hass?.states || {};
    const cfgIc = (this._config.icons || []).find((i) => i && (i.entity === p.botao || i.entity === p.eid));
    const nome = S[p.eid]?.attributes?.friendly_name || cfgIc?.name || coNome(S[p.eid], p.eid);
    const rele = S[p.power]?.attributes?.friendly_name || coNome(S[p.power], p.power), releLigado = this._isOn(p.power);
    const c = this._connecting?.[p.botao];
    const texto = c ? (c.failed ? `${nome} não respondeu em 60 segundos. A energia ficou ligada; confira a luz e tente de novo.`
      : "Ligando a energia. Quando a luz responder, os controles do Home Assistant abrem sozinhos.")
      : releLigado ? `A energia (${rele}) está ligada, mas a luz ainda não respondeu ao Home Assistant.`
      : `A energia desta luz vem de ${rele}, que está desligado. Ligue para ajustar a cor e o brilho.`;
    const bts = c && !c.failed ? `<span class="esp"></span><button class="bt" data-pd="fechar">Cancelar</button>`
      : `<button class="bt" data-pd="mais">Detalhes</button><span class="esp"></span><button class="bt" data-pd="fechar">${c ? "Fechar" : "Cancelar"}</button>
        <button class="bt pri" data-pd="energizar">${c ? "Tentar de novo" : releLigado ? "Esperar responder" : "Ligar para ajustar"}</button>`;
    return `<div class="co-dlg"><div class="fundo" data-pd="fechar"></div><div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="co-dlg-t" aria-describedby="co-dlg-d">
      <div class="ic${c && !c.failed ? " gira" : ""}">${ic(c && !c.failed ? "loading" : c ? "alert-circle-outline" : "power-plug-off-outline")}</div>
      <h2 id="co-dlg-t">${E(nome)}</h2><p class="sub" role="status">${E(c ? (c.failed ? "Não respondeu" : "Conectando…") : "Sem energia")}</p>
      <p id="co-dlg-d">${E(texto)}</p><div class="bts">${bts}</div></div></div>`;
  }

  // protótipo: painelRobo() (fora do desenho de área) — ações reais pelo data-rb
  _pvRobo() {
    const r = this._robo(), E = (t) => this._escapeHtml(t), ic = (n, c) => this._pvIc(n, c);
    const stE = this._hass?.states?.[r.entidade], st = stE?.state, bat = this._roboBateria(), lim = st === "cleaning" || st === "returning";
    const nome = this._roboInfo?.nome || coNome(stE, "", "Robô");
    const alvo = this._roboAlvoTexto(), pct = bat != null ? `${bat}%` : "";
    const sit = lim ? `${E(this._roboSituacao())}${alvo ? ` <b>${E(alvo)}</b>` : ""}${pct ? " · " + pct : ""}${this._roboInfoAberto ? "" : " · toque no robô"}`
      : `${E(this._roboSituacao())}${pct ? " · " + pct : ""}`;
    const cab = `<div class="alca"></div><div class="cab2"><span class="av2" style="--p:${bat ?? 100}"><span>${ic("robot-vacuum")}</span></span><div class="nm2"><b>${E(nome)}</b><small>${sit}</small></div>
      <button class="ib2" data-rb="menu" title="Mais ações" aria-expanded="${!!this._roboMenu}">${ic("dots-vertical")}</button><button class="ib2" data-rb="fechar" title="Fechar">${ic("close")}</button></div>
      ${this._roboMenu ? `<div class="menu2"><button data-rb="localizar">${ic("map-marker-radius")}Localizar (apitar)</button><button data-rb="ajustes-robo">${ic("cog-outline")}Ajustes do robô</button></div>` : ""}
      ${this._roboMsg ? `<div class="msg" role="status"${this._roboMsg.erro ? ' style="background:rgba(239,83,80,.16);color:#ffcdd2"' : ""}>${E(this._roboMsg.texto)}</div>` : ""}`;
    if ((lim || st === "paused") && !this._roboExpandido) {
      const a = stE?.attributes || {}, area = Number(a.cleaned_area), tempo = Number(a.cleaning_time);
      const info = this._roboInfoAberto ? `<div class="info-r"><div><small>Agora</small><b>${E(alvo || "a casa")}</b></div><div><small>Limpo</small><b>${Number.isFinite(area) ? `${Math.round(area)} m²` : "—"}</b></div><div><small>Tempo</small><b>${Number.isFinite(tempo) ? `${Math.round(tempo)} min` : "—"}</b></div><div><small>Bateria</small><b>${pct || "—"}</b></div></div>
        <div class="chs" style="padding:0 14px 10px">${this._roboVivo?.caminho?.length ? `<button class="ch${this._roboRota ? " on" : ""}" data-rb="rota">${ic("map-marker-path")}${this._roboRota ? "Esconder a rota" : "Ver a rota"}</button>` : ""}${this._p2d() ? `<button class="ch${this._roboVer2d ? " on" : ""}" data-rb="ver2d">${ic(this._roboVer2d ? "cube-outline" : "floor-plan")}${this._roboVer2d ? "Ver na planta" : "Ver de cima"}</button>` : ""}</div>` : "";
      return `<div class="pn canto vidro" role="dialog" aria-label="${E(nome)}">${cab}${info}<div class="pe2"><button class="bp pri" data-rb="${lim ? "pausar" : "iniciar"}">${ic(lim ? "pause" : "play")}${lim ? "Pausar" : "Continuar"}</button><button class="bp sec" data-rb="voltar" title="Voltar à base">${ic("home-import-outline")}</button><button class="bp sec" data-rb="expandir" title="Abrir tudo">${ic("chevron-up")}</button></div></div>`;
    }
    const podeCom = this._roboPodeComodo(), podeArea = this._roboPodeArea();
    const aba = this._modoCom ? "comodos" : this._roboAba === "area" && podeArea ? "area" : "casa";
    const selN = this._modoCom?.sel || [], nomes = selN.length > 2 ? `${selN.length} cômodos` : selN.join(" e ");
    const abas = `<div class="blo"><div class="sg">${[["casa", "home-outline", "Casa toda", true], ["comodos", "floor-plan", "Cômodos", podeCom], ["area", "vector-square", "Área", podeArea]].filter((x) => x[3])
      .map(([kk, i, t]) => `<button class="${aba === kk ? "on" : ""}" data-rb="aba" data-v="${kk}">${ic(i)}${t}</button>`).join("")}</div></div>`;
    const areas = podeArea ? (Array.isArray(r.areas) ? r.areas : []).filter((x) => x && x.id) : [];
    const oque = aba === "casa" ? `<div class="blo" style="padding-top:0"><div class="tit">A casa toda</div><small style="color:var(--co-texto-2)">O robô limpa todos os cômodos, na ordem dele.</small></div>`
      : aba === "comodos" ? `<div class="blo" style="padding-top:0"><div class="tit">Toque na planta ou aqui ${selN.length ? `<a data-rb="com-limpar">Limpar seleção</a>` : ""}</div><div class="chs">${this._roboComodos().map((x) => x.nome).map((n) => `<button class="ch${selN.includes(n) ? " on" : ""}" data-rb="com-tog" data-rc="${E(n)}" data-c="${E(n)}" aria-pressed="${selN.includes(n)}">${E(n)}</button>`).join("")}</div></div>`
      : `<div class="blo" style="padding-top:0"><div class="tit">Áreas guardadas</div><div class="chs">${areas.map((x) => `<button class="ch" data-rb="area" data-id="${E(x.id)}">${ic("vector-square")}${E(x.nome || "Área")}</button>${this._hass?.user?.is_admin ? `<button class="ch" data-rb="area-apagar" data-id="${E(x.id)}" aria-label="Apagar ${E(x.nome || "área")}" style="padding:0 8px">${ic("close")}</button>` : ""}`).join("")}<button class="ch add" data-rb="desenhar">${ic("plus")}Desenhar área</button></div></div>`;
    const como = this._roboSecaoComo(aba);
    // sem resposta do robô (indisponível, reconectando, não existe): nenhum comando é oferecido; o texto diz por quê
    const semConexao = !stE || st === "unavailable" || st === "unknown";
    const pri = semConexao ? ["", "lan-disconnect", "Sem conexão com o robô"] : lim ? ["pausar", "pause", "Pausar"] : st === "paused" ? ["iniciar", "play", "Continuar"] : aba === "casa" ? ["iniciar", "broom", "Limpar a casa toda"]
      : aba === "comodos" ? (selN.length ? ["com-enviar", "broom", `Limpar ${nomes}`] : ["", "broom", "Escolha os cômodos"]) : ["desenhar", "vector-square", "Desenhar uma área"];
    // 1.0.6: na base, a rota da última limpeza (o Co-Vacuum guarda até a próxima começar): mostra na planta e de cima
    const ultima = this._roboVivo?.caminho?.length ? `<div class="blo" style="padding-top:0"><div class="chs"><button class="ch${this._roboRota ? " on" : ""}" data-rb="rota" aria-pressed="${!!this._roboRota}">${ic("map-marker-path")}${this._roboRota ? "Esconder a última limpeza" : "Ver a última limpeza"}</button>${this._roboRota && this._p2d() ? `<button class="ch${this._roboVer2d ? " on" : ""}" data-rb="ver2d">${ic(this._roboVer2d ? "cube-outline" : "floor-plan")}${this._roboVer2d ? "Ver na planta" : "Ver de cima"}</button>` : ""}</div></div>` : "";
    const pe = `<div class="pe2"><button class="bp pri" ${pri[0] ? `data-rb="${pri[0]}"` : "disabled"}>${ic(pri[1])}${E(pri[2])}</button><button class="bp sec" data-rb="voltar" title="Voltar à base" ${st === "docked" || semConexao ? "disabled" : ""}>${ic("home-import-outline")}</button></div>`;
    if (coFolhaEmbaixo() && !this._roboAjustarAberto) {
      const resumoTxt = `${aba === "comodos" ? (selN.length ? nomes : "Nenhum cômodo escolhido") : aba === "casa" ? "A casa toda" : "Área"}${this._pvComoTxt ? " · " + this._pvComoTxt : ""}`;
      return `<div class="pn lado vidro" role="dialog" aria-label="${E(nome)}">${cab}${abas}<div class="blo" style="padding-top:0;font-size:13px;color:var(--co-texto-2)">${E(resumoTxt)} <a style="color:var(--co-info);cursor:pointer" data-rb="ajustar">Ajustar</a></div>${aba !== "casa" ? oque : ""}${ultima}${pe}</div>`;
    }
    return `<div class="pn lado vidro" role="dialog" aria-label="${E(nome)}">${cab}<div class="rol">${abas}${oque}${como}${ultima}</div>${pe}</div>`;
  }

  // Troca o conteúdo da tela mantendo o MESMO <ha-card> entre redesenhos. Motivo medido (optimize, 12/12): o card-mod
  // (plugin comum no HA) registra, para cada ha-card novo, um ouvinte no document que nunca sai; recriar o ha-card a cada
  // redesenho (mudança de luz, relógio a cada minuto) prendia o card antigo inteiro na memória (~650 elementos e ~150
  // ouvintes por redesenho, sem nunca soltar). O ha-card e um contêiner fixo dentro dele (display: contents, não muda o
  // desenho) ficam; só o conteúdo do contêiner é trocado, então os toques continuam ligados nos elementos novos (sem
  // duplicar). O que o card-mod põe dentro do ha-card fica onde está.
  // Fora do navegador (testes, comparar_html) ou quando o tipo de ha-card muda (aviso × planta), vai pelo innerHTML.
  _aplicarHtml(html) {
    // A espera do "segurar" NÃO é cancelada aqui: o HA redesenha a qualquer momento e o toque continua o mesmo.
    // Ela cai ao mover 8 px, com dois dedos, ao soltar (no card) e ao sair da tela.
    const raiz = this.shadowRoot;
    const haCard = (r) => [...(r?.children || [])].find((e) => e.tagName === "HA-CARD") || null; // ":scope >" não vale numa sombra
    const velho = typeof document !== "undefined" ? haCard(raiz) : null;
    const tpl = velho ? document.createElement("template") : null;
    if (tpl) tpl.innerHTML = html;
    const frag = tpl?.content, novo = haCard(frag);
    const caixa = [...(velho?.children || [])].find((e) => e.classList.contains("co-conteudo"));
    if (!novo || !caixa || (novo.getAttribute("class") || "") !== (velho.__coClasse || "")) {
      raiz.innerHTML = html;
      const h = typeof document !== "undefined" ? haCard(raiz) : null;
      if (!h) return;
      h.__coClasse = h.getAttribute("class") || "";
      const c = document.createElement("div"); // contêiner fixo: o card-mod vê sempre os mesmos filhos do ha-card
      c.className = "co-conteudo";
      c.style.display = "contents";
      c.append(...h.childNodes);
      h.append(c);
      return;
    }
    caixa.replaceChildren(...novo.childNodes);
    const antes = [], depois = [];
    let passou = false;
    for (const n of [...frag.childNodes]) { if (n === novo) { passou = true; continue; } (passou ? depois : antes).push(n); }
    for (const n of [...raiz.childNodes]) if (n !== velho) n.remove();
    velho.before(...antes);
    velho.after(...depois);
  }

  // "Ajustes do robô" (1.0.6): página do aparelho no HA (admin), com tudo do Co-Vacuum; senão, os detalhes do robô
  _roboAjustesAbrir(eid) {
    const dev = this._hass?.entities?.[eid]?.device_id;
    if (!dev || !this._hass?.user?.is_admin) { this._moreInfo(eid); return; }
    history.pushState(null, "", `/config/devices/device/${dev}`);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  _moreInfo(entityId) {
    if (!entityId) return;
    const ev = new Event("hass-more-info", {
      bubbles: true,
      composed: true,
    });
    ev.detail = { entityId };
    this.dispatchEvent(ev);
  }

  _escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  _dateText() {
    const meses = [
      "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
    ];
    const now = new Date();
    return `Hoje é ${now.getDate()} de ${meses[now.getMonth()]}.`;
  }

  // Marcas do texto da saudação: {emoji} ☀️ · {saudacao} Bom dia · {hora} 13:40 · {data} 2 de Dezembro · {semana} terça-feira
  _marcasSaudacao(l) {
    const h = new Date().getHours();
    const g = h >= 5 && h < 12 ? "☀️ Bom dia!" : h >= 12 && h < 18 ? "🌤️ Boa tarde!" : "🌙 Boa noite!";
    const agora = new Date();
    const meses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    return String(l).replace(/\{emoji\}/gi, g.split(" ")[0]).replace(/\{saudacao\}/gi, g.replace(/^\S+\s+/, "").replace(/!$/, ""))
      .replace(/\{hora\}/gi, agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }))
      .replace(/\{data\}/gi, `${agora.getDate()} de ${meses[agora.getMonth()]}`)
      .replace(/\{semana\}/gi, agora.toLocaleDateString("pt-BR", { weekday: "long" }));
  }

  // Estilo de cada linha: com a hora = grande; com a data/dia da semana = pequena; as outras = título
  _estiloLinha(l) { return /\{hora\}/i.test(l) ? "hora" : /\{data\}|\{semana\}/i.test(l) ? "data" : "titulo"; }

  _greeting() {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return "☀️ Bom dia!";
    if (h >= 12 && h < 18) return "🌤️ Boa tarde!";
    return "🌙 Boa noite!";
  }

  _timeText() {
    return new Date().toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  _versioned(src) {
    if (!src || src.includes("?")) return src;
    // foto da casa trocada com o mesmo nome (salvar ou voltar versão): a impressão dela no endereço, senão o navegador mostra a antiga
    const nome = /\/co_house\/arquivos\//.test(src) && decodeURIComponent(src.split("/").pop().replace(/%(?![0-9a-f]{2})/gi, "%25")), h = nome && this._config?.arquivos?.[nome];
    return `${src}?v=${CO_FLOORPLAN_IMG_VERSION}${h ? `-${String(h).slice(0, 8)}` : ""}`;
  }

  _attr(entityId, name) {
    return this._hass?.states?.[entityId]?.attributes?.[name];
  }

  _baseImage() {
    return this._versioned(this._natalUrl(this._config.image || ""));
  }

  // ---------------------------------------------------------------- Natal (1.0.6)
  // imagens.natal = { entidade, quando: "ligada" | "conectada", trocas: { imagem normal: imagem de Natal } }. Com o Natal
  // ativo (a tomada da árvore ligada, ou só conectada), cada imagem que tem par de Natal é trocada por ele (planta escura,
  // luzes perto da árvore, máscaras do piso) e as camadas marcadas "natal" (a árvore acesa) passam a valer.
  _natalAtivo() {
    const n = this._config.imagens?.natal;
    if (typeof n?.ativo === "boolean") return n.ativo; // caixinha "Tem árvore de Natal" do editor (vale o ano todo até desmarcar)
    if (!n?.entidade) return false;
    const st = this._hass?.states?.[n.entidade]?.state;
    return n.quando === "conectada" ? !!st && st !== "unavailable" && st !== "unknown" : st === "on";
  }

  _natalNome(nome) {
    const t = this._config.imagens?.natal?.trocas;
    return nome && t && t[nome] && this._natalAtivo() ? t[nome] : nome;
  }

  _natalUrl(u) {
    const t = this._config.imagens?.natal?.trocas;
    if (!u || !t || !this._natalAtivo()) return u;
    return String(u).replace(/(\/imagens\/)([^/?#]+)/, (m, a, f) => {
      let nome; try { nome = decodeURIComponent(f); } catch (e) { return m; }
      return t[nome] ? a + (f.includes("%") ? encodeURIComponent(t[nome]) : t[nome]) : m;
    });
  }

  _transparentImage() {
    // Camada apagada: imagem transparente da configuração ou um GIF vazio embutido (não precisa de arquivo).
    return this._config.transparent_image || "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  }

  // Configuração em snake_case (YAML) → nomes usados aqui dentro (control_entity → controlEntity…).
  _camel(obj) {
    if (Array.isArray(obj)) return obj.map((v) => this._camel(v));
    if (!obj || typeof obj !== "object") return obj;
    const out = {};
    Object.entries(obj).forEach(([k, v]) => {
      // "images" é um mapa de estado → imagem: as chaves são valores do HA, ficam como estão.
      out[k.replace(/_([a-z])/g, (_m, c) => c.toUpperCase())] = k === "images" ? v : this._camel(v);
    });
    return out;
  }

  // Camadas de luz. Tipo pelo que a camada tem: "images" = cor escolhida num seletor (color), "map" = Led RGB pintado
  // (rgb), "image"/"on" = acende com a entidade (switch).
  // todas = true: inclusive as do Natal fora de época (lista de entidades usadas)
  _layerDefinitions(todas = false) {
    const natal = this._natalAtivo(), N = (u) => this._natalUrl(u);
    return this._camel(Array.isArray(this._config.layers) ? this._config.layers : []).filter((l) => todas || !l.natal || natal).map((l) => {
      const type = l.type || (l.images ? "color" : l.map ? "rgb" : "switch");
      const images = l.images && natal ? Object.fromEntries(Object.entries(l.images).map(([k, v]) => [k, N(v)])) : l.images;
      return {
        ...l,
        type,
        on: N(l.on || l.image),
        map: N(l.map),
        mapBase: N(l.mapBase),
        images,
        controlEntity: l.controlEntity || l.entity,
      };
    });
  }

  // Ícones clicáveis (x, y em % da imagem).
  _iconDefinitions() {
    const natal = this._natalAtivo(); // botão de luz da decoração de época: só com a decoração ligada
    return this._camel(Array.isArray(this._config.icons) ? this._config.icons : []).filter((c) => c && c.entity && !c.oculto && (!c.natal || natal));
  }

  _rgbColor(entityId) { return `rgb(${coRgbDaLuz(this._hass?.states?.[entityId]?.attributes).join(",")})`; }

  // Última cor/brilho/efeito vistos do Led (por entidade, guardado no navegador) para desenhar enquanto o controlador reconecta.
  _rgbLastGet(entityId) {
    if (!this._rgbLast) {
      try {
        this._rgbLast = JSON.parse(localStorage.getItem("co-floorplan-rgb-last") || "{}") || {};
      } catch (e) {
        this._rgbLast = {};
      }
    }
    return this._rgbLast[entityId];
  }

  _rgbLastSet(entityId, view) {
    const prev = this._rgbLastGet(entityId);
    if (JSON.stringify(prev || null) === JSON.stringify(view)) return;
    this._rgbLast[entityId] = view;
    try {
      localStorage.setItem("co-floorplan-rgb-last", JSON.stringify(this._rgbLast));
    } catch (e) {
      // sem armazenamento no navegador: vale só nesta sessão
    }
  }

  // O que desenhar do Led: {color, brightness, effect} ou null (apagado). cfg = {entity, power, restore, saved}.
  // Com relé de energia: relé desligado apaga na hora; enquanto ajusta mostra o vermelho real de fábrica;
  // sem automação de restauração, usa a última cor enquanto o controlador reconecta.
  _rgbView(cfg) {
    const entityId = cfg.entity;
    const powerId = cfg.power;
    if (powerId && !this._isOn(powerId)) return null;
    if (this._ledBusy(cfg)) return { color: "rgb(255,0,0)", brightness: 255, effect: null };
    const state = this._state(entityId);
    // Vermelho padrão salvo: enquanto o controlador reconecta ele já está vermelho (sem "Ajustando").
    if (cfg.saved && (state === "unavailable" || state === "unknown") && this._savedIsFactory(cfg)) {
      return { color: "rgb(255,0,0)", brightness: 255, effect: null };
    }
    if (state === "on") {
      const brightness = Number(this._attr(entityId, "brightness"));
      const view = {
        color: this._rgbColor(entityId),
        brightness: Number.isFinite(brightness) ? brightness : null,
        effect: this._attr(entityId, "effect") || null,
      };
      this._rgbLastSet(entityId, view);
      return view;
    }
    if (powerId && (state === "unavailable" || state === "unknown")) {
      return this._rgbLastGet(entityId) || { color: "rgb(255,255,255)", brightness: null, effect: null };
    }
    return null;
  }

  // Quanto a imagem aparece pelo brilho da luz: 1 = inteira; sem brilho informado (interruptor, liga e desliga), inteira
  _nivelBrilho(brilho) {
    const b = Number(brilho);
    return brilho !== null && brilho !== undefined && Number.isFinite(b) ? Math.min(1, Math.max(0.1, Math.pow(b / 255, 0.6))) : 1;
  }

  _renderRgbLayer(layer) {
    const view = this._rgbView(layer);
    if (!view) return "";
    const level = this._nivelBrilho(view.brightness);
    // Efeito (Soft, Colorful…): a planta mostra a cor que a entidade informa, sem simular cores (13/12/2026). O efeito
    // se escolhe no controle nativo do HA. A chave antiga "rgb_effects" da configuração é aceita e ignorada.
    return `
      <div class="rgb-layer" style="opacity:${level.toFixed(3)};">
        ${this._rgbMapaHtml(layer)}
        <div class="rgb-tint" style="background:${view.color};"></div>
      </div>
    `;
  }

  // Mapa do Led RGB. Sem map_base: a imagem já é só a luz (fundo preto). Com map_base (15/12/2026): a imagem é a foto
  // da casa com o Led aceso (lido como mapBase); o card tira dela a planta apagada (diferença = o que a luz acrescentou, inclusive o que
  // vaza para outro cômodo) e corta o chiado bem fraco do render (filtro: abaixo de 4% vira preto).
  _rgbMapaHtml(layer) {
    const src = this._escapeHtml(this._versioned(layer.map));
    if (!layer.mapBase) return `<img src="${src}" alt="">`;
    return `<svg class="rgb-defs" aria-hidden="true" focusable="false"><filter id="co-rgb-limpa" color-interpolation-filters="sRGB"><feComponentTransfer>${["R", "G", "B"].map((c) => `<feFunc${c} type="linear" slope="1.0417" intercept="-0.0417"/>`).join("")}</feComponentTransfer></filter></svg>
        <div class="rgb-dif"><img src="${this._escapeHtml(this._versioned(layer.mapBase))}" alt=""><img class="rgb-acesa" src="${src}" alt=""></div>`;
  }

  // Pisca-pisca (1.0.6). layer.piscar = true ou { modo: colorido | suave | pisca, tempo (s), brilho (0,1–1) }.
  // colorido: duas cópias (as cores do render e as mesmas giradas) acendendo uma de cada vez; suave: acende devagar até o
  // máximo e apaga; pisca: liga e desliga seco. Imagem "a casa com a luz acesa" (imagens.natal.rgb[arquivo] = "foto"):
  // o card tira a planta apagada e só o brilho pisca (senão a casa inteira mudava de cor).
  _piscaHtml(layer, src) {
    const pc = layer.piscar && typeof layer.piscar === "object" ? layer.piscar : {};
    const modo = ["colorido", "suave", "pisca", "aleatorio"].includes(pc.modo) ? pc.modo : "colorido";
    const lim = (v, a, b, d) => (Number.isFinite(+v) && +v > 0 ? Math.min(b, Math.max(a, +v)) : d);
    const t = lim(pc.tempo, 0.5, 20, 3.6), br = lim(pc.brilho, 0.1, 1, 1);
    const st = `style="--pt:${t}s;--pb:${br}"`, nome = decodeURIComponent((String(layer.on || "").match(/\/imagens\/([^/?#]+)/) || [])[1] || "");
    const foto = this._config.imagens?.natal?.rgb?.[nome] === "foto";
    const um = (extra) => foto
      ? `<div class="light-dif pisca m-${modo}${extra}" ${st}><div class="rgb-dif"><img src="${this._escapeHtml(this._baseImage())}" alt=""><img class="rgb-acesa" src="${this._escapeHtml(src)}" alt=""></div></div>`
      : `<img class="light-layer pisca m-${modo}${extra}" ${st} src="${this._escapeHtml(src)}" alt="">`;
    const defs = foto ? `<svg class="rgb-defs" aria-hidden="true" focusable="false"><filter id="co-rgb-limpa" color-interpolation-filters="sRGB"><feComponentTransfer>${["R", "G", "B"].map((c) => `<feFunc${c} type="linear" slope="1.0417" intercept="-0.0417"/>`).join("")}</feComponentTransfer></filter></svg>` : "";
    return defs + um("") + (modo === "colorido" || modo === "aleatorio" ? um(" pb") : "");
  }

  _renderLayers() {
    return this._layerDefinitions().map((layer) => {
      if (layer.type === "rgb") return this._renderRgbLayer(this._resolveCfg(layer));

      let src = this._transparentImage();

      if (layer.type === "switch") {
        src = this._isOn(layer.entity) ? this._versioned(layer.on) : this._transparentImage();
        // pisca-pisca (1.0.6): a camada acende e apaga devagar enquanto a entidade está ligada
        if (layer.piscar && this._isOn(layer.entity)) return this._piscaHtml(layer, src);
      }

      if (layer.type === "color") {
        if (this._isOn(layer.controlEntity)) {
          const colorState = this._state(layer.colorEntity);
          src = this._versioned(layer.images[colorState]) || this._transparentImage();
        }
      }

      // foto comum de uma luz com brilho (28/12/2026): mais fraca ou mais forte, sem precisar de imagem RGB
      const luz = layer.type === "color" ? layer.controlEntity : layer.entity;
      const nivel = String(luz || "").startsWith("light.") && this._isOn(luz) ? this._nivelBrilho(this._attr(luz, "brightness")) : 1;
      return `<img class="light-layer" src="${this._escapeHtml(src)}" alt=""${nivel < 1 ? ` style="opacity:${nivel.toFixed(3)}"` : ""}>`;
    }).join("");
  }

  _renderIcons() {
    const iconSize = Number(this._config.icon_size || 0);
    const cssSize = iconSize > 0 ? `${iconSize}px` : "var(--co-floorplan-icon-size)";

    // Ícones no mesmo ponto (29/12/2026): da mesma entidade, fica um só; de entidades diferentes, vão para o lado
    const avista = (c) => !["circulo", "retangulo"].includes(c.forma) && c.aparencia !== "invisivel", postos = [], ao = new Map();
    const lista = this._iconDefinitions().filter((c) => {
      if (!avista(c)) return true;
      const perto = postos.filter((o) => Math.hypot(o.x - c.x, (o.y - c.y) / 2) < 1.8);
      if (perto.some((o) => o.entity === c.entity)) return false;
      if (perto.length) ao.set(c, perto.length);
      postos.push(c); return true;
    });
    return lista.map((cfg) => {
      const item = this._resolveCfg(cfg);
      const state = this._state(item.entity);
      const { powerOff, rgbView, on: aceso } = this._botaoAceso(item);
      // Sem energia o Led aparece apagado (não indisponível).
      const unavailable = !powerOff && !rgbView && (state === "unavailable" || state === "unknown");
      let on = aceso;
      let color = on ? "var(--co-floorplan-icon-on-color)" : (item.color || "white");
      let glow = "rgba(3,169,244,0.65)";
      let label = "";

      if (item.kind === "climate") {
        on = !unavailable && state !== "off";
        const modeColor = CO_CLIMATE_COLORS[state] || "var(--co-floorplan-icon-on-color)";
        color = on ? modeColor : (item.color || "white");
        glow = on ? modeColor : glow;
        const target = Number(this._attr(item.entity, "temperature"));
        if ((on || this._modoResumo()) && Number.isFinite(target)) label = `${Math.round(target)}°`;
      }

      if (item.kind === "rgb" && on) {
        color = rgbView ? rgbView.color : this._rgbColor(item.entity);
        glow = color;
      }

      let labelHtml = label ? `<span class="icon-label">${this._escapeHtml(label)}</span>` : "";
      const conectando = this._connecting?.[item.entity];
      if (conectando) {
        labelHtml = `<span class="icon-label is-busy">${conectando.failed ? "As lâmpadas não responderam" : "Aguarde… conectando as lâmpadas"}</span>`;
      }
      if (item.kind === "rgb" && item.restore) {
        const busy = this._restoreLabel(item);
        if (busy) {
          const swatch = busy.swatch ? `<i class="swatch" style="background:${busy.swatch};"></i>` : "";
          labelHtml = `<span class="icon-label is-busy">Ajustando ${swatch}<span data-restante="${this._escapeHtml(item.entity)}">${this._escapeHtml(busy.seconds)}</span></span>`;
        }
      }

      const opacity = unavailable ? 0.35 : (item.opacity ?? 0.8);
      const action = item.kind === "climate" ? "more-info" : "toggle";
      // Área de toque livre (editor do Co-House): formato círculo/retângulo com tamanho em % da planta; aparência
      // invisível ou só ao passar o mouse. Sem esses campos o botão fica exatamente como antes.
      const forma = ["circulo", "retangulo"].includes(item.forma) ? item.forma : "";
      const aparencia = ["invisivel", "hover"].includes(item.aparencia) ? item.aparencia : "";
      const w = Math.max(0.5, Math.min(100, Number(item.w) || 6)), h = Math.max(0.5, Math.min(100, Number(item.h) || 8));
      const extraClass = `${forma ? ` area area-${forma}` : ""}${aparencia ? ` ap-${aparencia}` : ""}${item.kind === "climate" && this._modoResumo() ? " clima" : ""}`;
      const extraStyle = forma === "circulo" ? `width:${w}%;height:auto;aspect-ratio:1;`
        : forma === "retangulo" ? `width:${w}%;height:${h}%;border-radius:6px;` : ao.has(cfg) ? `margin-left:${ao.get(cfg) * 36}px;` : "";
      if (aparencia) labelHtml = labelHtml.replace("icon-label", "icon-label ap-label");

      return `
        <button
          class="light-button ${on ? "is-on" : "is-off"}${extraClass}"
          style="
            left:${item.x}%;
            top:${item.y}%;
            opacity:${aparencia ? 1 : opacity};
            --icon-color:${color};
            --icon-glow:${glow};
            --icon-size:${cssSize};
          ${extraStyle}"
          title="${this._escapeHtml(item.entity)}"
          data-entity="${this._escapeHtml(item.entity)}"
          data-power="${this._escapeHtml(item.power || "")}"
          data-light-only="${item.lightOnly ? "1" : "0"}"
          data-tap="${action}"
          data-hold="${item.kind === "rgb" || item.hold ? "1" : "0"}"
          data-hold-entity="${this._escapeHtml(this._holdEntity(item))}"
          aria-label="${this._escapeHtml(this._rotuloBotao(item, on, unavailable))}"${item.kind === "rgb" || item.hold ? ` aria-keyshortcuts="Shift+Enter"` : ""}
        >
          ${!aparencia || (aparencia === "hover" && !forma) ? `<ha-icon icon="${this._escapeHtml(item.icon || "mdi:lightbulb")}"></ha-icon>` : ""}
          ${labelHtml}
        </button>
      `;
    }).join("");
  }

  // Celular em pé: volta para onde estava (o card redesenha a cada mudança) ou abre no meio da casa
  _ligarPan() {
    const pan = this.shadowRoot?.querySelector(".pan");
    if (!pan) return;
    const meio = () => Math.max(0, (pan.scrollWidth - pan.clientWidth) * (this._modoResumo() ? 0.62 : 0.5)); // protótipo: 62%
    pan.scrollLeft = this._panX ?? meio();
    pan.addEventListener("scroll", () => {
      this._panX = pan.scrollLeft;
      if (!this._dicaEmPeVista && Math.abs(pan.scrollLeft - meio()) > 24) { this._dicaEmPeVista = true; this.shadowRoot.querySelector(".dica-pe")?.remove(); }
    }, { passive: true });
  }

  // Nome do botão para leitor de tela: "Luz Cozinha, ligado" (+ como abrir a cor pelo teclado)
  _rotuloBotao(item, on, indisponivel) {
    const st = this._hass?.states?.[item.entity];
    const nome = coNome(st, item.entity, item.name);
    const estado = !st ? "não existe no HA" : indisponivel ? "indisponível" : item.kind === "climate" ? (st?.state === "off" ? "desligado" : `ligado${Number.isFinite(Number(st?.attributes?.temperature)) ? `, ${st.attributes.temperature} graus` : ""}`)
      : on ? "ligado" : "desligado";
    return `${nome}, ${estado}${item.kind === "rgb" || item.hold ? ". Shift+Enter abre a cor" : ""}`;
  }

  // Posição livre escolhida no editor (centro em % da planta); sem ela, o lugar de sempre
  _posLivre(chave) {
    const p = this._config[chave];
    if (!p || !Number.isFinite(Number(p.x)) || !Number.isFinite(Number(p.y))) return "";
    return `left:${Number(p.x)}%;top:${Number(p.y)}%;bottom:auto;transform:translate(-50%,-50%);`;
  }

  _escalaDe(chave) {
    const e = Number(this._config[chave]?.escala);
    return Number.isFinite(e) && e > 0 ? Math.min(4, Math.max(0.3, e)) : 1;
  }

  // Saudação / quadro de luzes maiores ou menores: fontes e medidas recalculadas (o texto continua nítido)
  _cssEscala() {
    const e1 = this._escalaDe("saudacao_pos"), e2 = this._escalaDe("luzes_pos");
    const f = (v, e) => Math.round(v * e * 10) / 10;
    let css = "";
    if (e1 !== 1) {
      const n = (k, d) => this._numCfg(k, d);
      css += `
        .greeting-card { width: ${f(n("greeting_width", 230), e1)}px; padding: ${f(n("greeting_padding_y", 8), e1)}px ${f(n("greeting_padding_x", 12), e1)}px; border-radius: ${f(n("greeting_radius", 11), e1)}px; }
        .greeting-title { font-size: ${f(18, e1)}px; margin-bottom: ${f(3, e1)}px; }
        .greeting-time { font-size: ${f(23, e1)}px; margin-bottom: ${f(3, e1)}px; }
        .greeting-date { font-size: ${f(13, e1)}px; }
        @media (max-width: 900px) and (orientation: landscape), (max-height: 500px) and (orientation: landscape) {
          .greeting-card { width: ${f(n("greeting_width_mobile", 180), e1)}px; padding: ${f(n("greeting_padding_y_mobile", 6), e1)}px ${f(n("greeting_padding_x_mobile", 10), e1)}px; border-radius: ${f(n("greeting_radius_mobile", 9), e1)}px; }
          .greeting-title { font-size: ${f(15, e1)}px; margin-bottom: ${f(2, e1)}px; }
          .greeting-time { font-size: ${f(19, e1)}px; margin-bottom: ${f(2, e1)}px; }
          .greeting-date { font-size: ${f(12, e1)}px; }
        }`;
    }
    if (e2 !== 1) {
      css += `
        .chips { gap: ${f(12, e2)}px; }
        .chip { min-height: ${f(42, e2)}px; padding: 0 ${f(18, e2)}px; font-size: ${f(15, e2)}px; gap: ${f(10, e2)}px; }
        .chip ha-icon { --mdc-icon-size: ${f(23, e2)}px; }
        @media (max-width: 900px) and (orientation: landscape), (max-height: 500px) and (orientation: landscape) {
          .chips { gap: ${f(8, e2)}px; }
          .chip { min-height: ${f(34, e2)}px; padding: 0 ${f(12, e2)}px; font-size: ${f(12, e2)}px; gap: ${f(7, e2)}px; }
          .chip ha-icon { --mdc-icon-size: ${f(19, e2)}px; }
        }
        @media (max-width: 380px) and (orientation: landscape) { .chip { font-size: ${f(12, e2)}px; padding: 0 ${f(10, e2)}px; } }`;
    }
    if (this._config.saudacao_opcoes?.fundo === false) {
      css += `
        .greeting-card.sem-fundo { background: none; border-color: transparent; backdrop-filter: none; -webkit-backdrop-filter: none;
          text-shadow: 0 1px 3px rgba(0,0,0,.95), 0 0 8px rgba(0,0,0,.6); }`;
    }
    return css;
  }

  // Título da saudação: automático (☀️ Bom dia!) ou o texto escolhido; {saudacao} vira Bom dia / Boa tarde / Boa noite
  _tituloSaudacao() {
    const auto = this._greeting(), texto = String(this._config.saudacao_opcoes?.texto || "").trim();
    if (!texto) return auto;
    return texto.replace(/\{saudacao\}/gi, auto.replace(/^\S+\s+/, "").replace(/!$/, ""));
  }

  // Medidores de consumo: ⚡ + potência, livres na planta (centro em %), só a partir do mínimo configurado
  _medidores() {
    const natal = this._natalAtivo(); // indicador da decoração de época: só com ela ligada
    return (Array.isArray(this._config.medidores) ? this._config.medidores : []).filter((m) => m && typeof m.sensor === "string" && m.sensor.includes(".") && (!m.natal || natal));
  }

  _textoPotencia(sensor) {
    const st = this._hass?.states?.[sensor];
    const v = parseFloat(st?.state);
    if (!Number.isFinite(v)) return null;
    return { v, txt: coFmtMedida(v, st.attributes?.unit_of_measurement || "W") };
  }

  // O que um indicador mostra agora: { icone, txt, estado } ou null (escondido).
  // tipo "consumo" (padrão): potência acima do mínimo. tipo "estado": presença, movimento, porta… quando ligado/sempre/igual a.
  _vistaIndicador(m, noResumo = false) {
    if (m.tipo !== "estado") {
      const p = this._textoPotencia(m.sensor), minimo = Number(m.minimo), lim = Number.isFinite(minimo) ? minimo : 0;
      if (noResumo) { // no resumo, 0 W é informação: só esconde com a regra marcada pelo usuário; sem leitura, diz o porquê
        if (!p) { const sd = coSemDado(this._hass?.states?.[m.sensor]); return { icone: m.icone || "mdi:flash", emoji: m.emoji, txt: sd.txt, semDado: sd.motivo }; }
        if (m.ocultar_abaixo && p.v < lim) return null;
        return { icone: m.icone || "mdi:flash", emoji: m.emoji, txt: p.txt };
      }
      if (!p || p.v < lim) return null; // num lugar da casa: "aparece a partir de" (aparelho desligado some)
      return { icone: m.icone || "mdi:flash", emoji: m.emoji, txt: p.txt };
    }
    const st = this._hass?.states?.[m.sensor];
    if (!st) return null;
    const s = String(st.state).toLowerCase(), quando = m.quando || "ligado";
    const ativo = quando === "sempre" || (quando === "igual" ? s === String(m.valor || "").trim().toLowerCase() : ["on", "home", "open", "detected", "occupied", "active", "true", "unlocked", "playing"].includes(s));
    if (!ativo) return null;
    const fmt = (x) => { if (!x) return ""; try { return this._hass.formatEntityState ? this._hass.formatEntityState(x) : x.state; } catch (e) { return x.state; } };
    const txt = m.texto === "estado" ? fmt(st) : m.texto === "outra" ? fmt(this._hass.states[m.texto_entidade]) : m.texto === "fixo" ? String(m.texto_fixo || "") : "";
    return { icone: m.icone || "mdi:motion-sensor", emoji: m.emoji, txt, estado: true };
  }

  _renderMedidores(soLugar = false) { // visual aprovado: na planta só os indicadores "num lugar da casa"
    return this._medidores().filter((m) => !soLugar || m.onde === "lugar").map((m) => {
      const v = this._vistaIndicador(m);
      if (!v) return "";
      const x = Number.isFinite(Number(m.x)) ? Number(m.x) : 90, y = Number.isFinite(Number(m.y)) ? Number(m.y) : 10;
      const e = Number(m.escala), escala = Number.isFinite(e) && e > 0 ? Math.min(4, Math.max(0.3, e)) : 1;
      const ang = Number(m.angulo) || 0;
      const nome = [m.nome, v.txt].filter(Boolean).join(": ") || m.sensor;
      return `<button class="medidor${m.fundo ? " com-fundo" : ""}${v.estado ? " estado" : ""}${m.pulsar ? " pulsa" : ""}" data-sensor="${this._escapeHtml(m.sensor)}" title="${this._escapeHtml(nome)}" aria-label="${this._escapeHtml(nome)}"
        style="left:${x}%;top:${y}%;transform:translate(-50%,-50%)${ang ? ` rotate(${ang}deg)` : ""};--e:${escala};">${v.emoji ? `<span class="emo" aria-hidden="true">${this._escapeHtml(String(v.emoji).slice(0, 16))}</span>` : `<ha-icon icon="${this._escapeHtml(v.icone)}"></ha-icon>`}${v.txt ? `<span>${this._escapeHtml(v.txt)}</span>` : ""}</button>`;
    }).join("");
  }

  _cssMedidores() {
    if (!this._medidores().length) return "";
    return `
        /* Medidores de consumo (0.8.0) */
        .medidor { position: absolute; z-index: 36; display: inline-flex; align-items: center; gap: calc(3px * var(--e, 1)); padding: calc(2px * var(--e, 1)) calc(4px * var(--e, 1));
          border: 0; background: none; color: #fff; font-weight: 800; font-size: calc(15px * var(--e, 1)); line-height: 1; font-family: inherit; white-space: nowrap; cursor: pointer;
          text-shadow: 0 1px 2px rgba(0,0,0,.95), 0 0 6px rgba(0,0,0,.75); transform-origin: center; -webkit-tap-highlight-color: transparent; }
        .medidor ha-icon { --mdc-icon-size: calc(18px * var(--e, 1)); color: #ffb300; filter: drop-shadow(0 1px 2px rgba(0,0,0,.9)); }
        .medidor.com-fundo { padding: calc(5px * var(--e, 1)) calc(10px * var(--e, 1)); border-radius: 999px; background: rgba(255,152,0,.92); color: #1b1206; text-shadow: none; }
        .medidor.com-fundo ha-icon { color: #1b1206; filter: none; }
        .medidor.estado ha-icon { color: #4fc3f7; }
        .medidor.com-fundo.estado { background: rgba(3,169,244,.9); color: #fff; }
        .medidor.com-fundo.estado ha-icon { color: #fff; }
        .medidor .emo { font-size: calc(19px * var(--e, 1)); line-height: 1; text-shadow: none; filter: drop-shadow(0 1px 2px rgba(0,0,0,.85)); }
        .medidor.pulsa ha-icon, .medidor.pulsa .emo { animation: co-pulsa 1.6s ease-in-out infinite; }
        @keyframes co-pulsa { 50% { opacity: .35; } }
        @media (prefers-reduced-motion: reduce) { .medidor.pulsa ha-icon, .medidor.pulsa .emo { animation: none; } }
        @media (max-width: 900px) and (orientation: landscape), (max-height: 500px) and (orientation: landscape) {
          .medidor { font-size: calc(12px * var(--e, 1)); } .medidor ha-icon { --mdc-icon-size: calc(15px * var(--e, 1)); }
        }`;
  }

  _renderGreeting() {
    if (this._config.mostrar_saudacao === false) return "";
    const o = this._config.saudacao_opcoes || {};
    if (typeof o.modelo === "string") { // texto livre: cada linha escrita é uma linha na planta
      const linhas = o.modelo.split(/\r?\n/).filter((l) => l.trim());
      if (!linhas.length) return "";
      const cls = { hora: "greeting-time", data: "greeting-date", titulo: "greeting-title" };
      return `
      <div class="greeting-card${o.fundo === false ? " sem-fundo" : ""}"${this._posLivre("saudacao_pos") ? ` style="${this._posLivre("saudacao_pos")}"` : ""}>
        ${linhas.map((l) => `<div class="${cls[this._estiloLinha(l)]}">${this._escapeHtml(this._marcasSaudacao(l))}</div>`).join("")}
      </div>
    `;
    }
    if (o.titulo === false && o.hora === false && o.data === false) return "";
    return `
      <div class="greeting-card${o.fundo === false ? " sem-fundo" : ""}"${this._posLivre("saudacao_pos") ? ` style="${this._posLivre("saudacao_pos")}"` : ""}>
        ${o.titulo === false ? "" : `<div class="greeting-title">${this._escapeHtml(this._tituloSaudacao())}</div>`}
        ${o.hora === false ? "" : `<div class="greeting-time">${this._escapeHtml(this._timeText())}</div>`}
        ${o.data === false ? "" : `<div class="greeting-date">${this._escapeHtml(this._dateText())}</div>`}
      </div>
    `;
  }

  // Entidades que acendem alguma camada (para contar e apagar quando não há sensor/entidade configurados).
  _layerEntities() {
    return [...new Set(this._layerDefinitions().filter((l) => !CO_NAO_LUZ.test(l.entity || "")).map((l) => l.power || l.controlEntity || l.entity).filter(Boolean))];
  }

  _renderLightChips() {
    if (this._config.mostrar_luzes === false) return "";
    const sensor = this._config.lights_on_sensor;
    const temSensor = sensor && this._hass?.states?.[sensor]; // sensor apagado/renomeado no HA: não deixa o quadro sumir
    const count = temSensor ? parseInt(this._state(sensor), 10) : this._layerEntities().filter((e) => this._isOn(e)).length;
    const safeCount = Number.isFinite(count) ? count : 0;
    const allOff = safeCount === 0;

    if (allOff) {
      return "";
    }

    const label = safeCount === 1 ? "Luz Acesa" : "Luzes Acesas";
    const o = this._config.luzes_opcoes || {};
    if (o.contador === false && o.botao === false) return "";

    return `
      <div class="chips"${this._posLivre("luzes_pos") ? ` style="${this._posLivre("luzes_pos")}"` : ""}>
        ${o.contador === false ? "" : `<button class="chip chip-neutral" data-action="none">
          <ha-icon icon="mdi:lightbulb"></ha-icon>
          <span>${(() => { const lt = this._luzTextos(); return lt.mc === "simbolo" ? safeCount : lt.mc === "proprio" ? `${safeCount} ${this._escapeHtml(lt.tc)}` : `${safeCount} ${label}`; })()}</span>
        </button>`}
        ${o.botao === false ? "" : `<button class="chip chip-danger" data-action="turn-off-all">
          <ha-icon icon="mdi:power"></ha-icon>
          ${(() => { const lt = this._luzTextos(); return lt.mb === "simbolo" ? "" : `<span>${this._escapeHtml(lt.mb === "proprio" ? lt.tb : "Desligar Todas as Luzes")}</span>`; })()}
        </button>`}
      </div>
    `;
  }

  // Resumo da casa (0.18): "cantos" = hora no alto à esquerda, robô no alto à direita, acesas e Desligar embaixo;
  // "ilha" = tudo numa barra só, embaixo. Usa as mesmas opções da saudação e das luzes acesas.
  // Visual do card (0.18): "cantos" (padrão, como o protótipo), "ilha", ou "livre" (posição livre de antes).
  _modoResumo() { const v = this._config.resumo; return v === "livre" ? "" : v === "ilha" ? "ilha" : "cantos"; }

  // Medidas copiadas do protótipo aprovado (card.css do protótipo).
  // botões na planta no visual aprovado (protótipo: .lb): ícone num círculo; aceso = anel âmbar (ar = azul); robô com anel verde
  _cssResumo() {
    return `<style>
      .wrap.com-resumo { position: relative; ${CO_TOKENS} }
      .wrap.com-resumo .dica-pe { display: none; } /* o protótipo não mostra o aviso de arrastar */
      .pv .ac-curto { display: none; } /* "N luzes acesas"; em tela estreita "N acesas" */
      @media (max-width: 600px) { .pv .ac-longo { display: none; } .pv .ac-curto { display: inline; } }
      .wrap.com-resumo .light-button:not(.area):not(.ap-invisivel):not(.ap-hover) ha-icon { --mdc-icon-size: clamp(15px, 1.5cqw, 18px); color: #fff;
        filter: drop-shadow(0 0 1.5px rgba(0,0,0,.9)) drop-shadow(0 1px 3px rgba(0,0,0,.6)); }
      .wrap.com-resumo .light-button:not(.area):not(.ap-invisivel):not(.ap-hover)::before { content: ""; position: absolute; z-index: -1; width: clamp(22px, 2.5cqw, 30px); height: clamp(22px, 2.5cqw, 30px); border-radius: 50%; transition: background .2s, box-shadow .2s; }
      .wrap.com-resumo .light-button.is-on:not(.area):not(.ap-invisivel):not(.ap-hover)::before { box-shadow: 0 0 0 2px rgba(255,179,0,.85), 0 0 14px rgba(255,179,0,.45); background: rgba(20,16,4,.55); }
      .wrap.com-resumo .light-button.is-on:not(.area):not(.ap-invisivel):not(.ap-hover) ha-icon { color: var(--co-luz-claro); filter: none; }
      .wrap.com-resumo .light-button.clima ha-icon { color: var(--co-info) !important; }
      .wrap.com-resumo .light-button.clima:not(.is-on):not(.area)::before { background: rgba(3,30,45,.5); box-shadow: 0 0 0 1.5px rgba(79,195,247,.6); } /* ar desligado: disco fino, para achar sobre o render escuro (ligado: anel cheio e temperatura) */
      .wrap.com-resumo .light-button.is-on.clima:not(.area)::before { box-shadow: 0 0 0 2px rgba(79,195,247,.8); background: rgba(3,30,45,.55); }
      .wrap.com-resumo .light-button.clima .icon-label { position: absolute; top: calc(50% + 14px); left: 50%; transform: translateX(-50%); font-size: 12px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; color: #fff; text-shadow: 0 0 3px #000, 0 1px 2px #000; background: none; padding: 0; white-space: nowrap; }
      .wrap.com-resumo .robo-bt:not(.falha):not(.limpa) { background: #1d2024; color: #81c784; border-color: rgba(102,187,106,.85); }
      @media (min-width: 601px) and (orientation: landscape), (min-width: 1025px) { .wrap.com-painel { padding-right: 372px; box-sizing: border-box; } }
      @media (max-height: 500px) and (orientation: landscape) { .wrap.com-painel { padding-right: 300px; } }
    </style>`;
  }

  _renderSetupHint() {
    return `
      <ha-card class="portrait-card">
        <div class="portrait-title">Co-House</div>
        <div class="portrait-text">${this._cardConfig?.casa
          ? (this._casaPedida && !this._casaConfig ? "Carregando a planta…"
            : this._escapeHtml(this._casaErro || `A casa "${this._cardConfig.casa}" ainda não tem planta salva.`))
          : "Falta a imagem da planta: informe <b>casa</b> (com a integração) ou <b>image</b>, <b>layers</b> e <b>icons</b>."}</div>
      </ha-card>
    `;
  }

  _renderPortraitWarning() {
    return `
      <ha-card class="portrait-card">
        <div class="phone-icon" aria-hidden="true">📱</div>
        <div class="portrait-title">Vire o celular</div>
        <div class="portrait-text">
          Esta planta foi otimizada para uso na horizontal.
        </div>
      </ha-card>
    `;
  }

  _syncImageRatio() {
    const img = this.shadowRoot?.querySelector(".base-image");
    if (!img) return;

    const update = () => {
      if (this.shadowRoot.querySelector(".base-image") !== img || !img.naturalWidth || !img.naturalHeight) return;
      const ratio = img.naturalWidth / img.naturalHeight;
      if (Number.isFinite(ratio) && ratio > 0 && Math.abs((this._imageRatio || 0) - ratio) > 0.001) {
        this._imageRatio = ratio;
        this._render();
      }
    };

    const caixa = () => {
      if (this.shadowRoot.querySelector(".base-image") !== img || !this._modoResumo() || !img.naturalWidth) return;
      const url = img.getAttribute("src");
      const tam = img.naturalWidth + "x" + img.naturalHeight; // mesma URL com outro conteúdo: mede de novo
      if (this._caixaDe === url && this._caixaTam === tam) return;
      const c = coCaixaDaCasa(img);
      this._caixaDe = url; this._caixaTam = tam; this._caixa = c;
      if (c) this._render();
    };
    if (img.complete) { update(); caixa(); }
    img.addEventListener("load", () => { update(); caixa(); }, { once: true });
  }

  // Enquadramento do visual aprovado: a ÁREA DA CASA (não a imagem toda) inteira e centralizada no espaço livre entre
  // as pílulas de cima, o resumo de baixo e a folha aberta (celular). Sem deformar: a cena mantém a proporção do render.
  _cssEnquadrar(fitHeight) {
    const c = this._cropCasa(), ratio = this._imageRatio || this._numCfg("aspect_ratio", 2);
    const cw = Math.max(0.05, (c[2] - c[0]) / 100), ch = Math.max(0.05, (c[3] - c[1]) / 100), cx = (c[0] + c[2]) / 2, cy = (c[1] + c[3]) / 2;
    return `
        .wrap.com-resumo { --co-res-t: 66px; --co-res-b: 74px; --co-res-x: 18px; }
        @media (max-width: 600px), (max-height: 500px) { .wrap.com-resumo { --co-res-t: 56px; --co-res-b: 62px; --co-res-x: 8px; } }
        .wrap.com-resumo .floorplan-viewport { --co-h: ${fitHeight}; touch-action: none; }
        .wrap.com-resumo .zoomer { position: absolute; inset: 0; transform-origin: 0 0; will-change: transform; }
        .wrap.com-resumo .floorplan-scene {
          --co-area-h: max(80px, calc(var(--co-h) - var(--co-res-t) - var(--co-res-b) - var(--co-folha, 0px)));
          position: absolute; left: 50%; margin: 0; aspect-ratio: ${ratio};
          top: calc(var(--co-res-t) + var(--co-area-h) / 2);
          width: min(calc((100% - 2 * var(--co-res-x)) / ${cw.toFixed(4)}), calc(var(--co-area-h) * ${ratio} / ${ch.toFixed(4)}));
          transform: translate(-${cx.toFixed(2)}%, -${cy.toFixed(2)}%);
          transition: top .25s ease, width .25s ease;
        }
        /* ampliado: os botões e marcadores ficam do mesmo tamanho na tela (só a casa cresce) */
        .wrap.com-resumo .zoomer .light-button, .wrap.com-resumo .zoomer .com-rot, .wrap.com-resumo .zoomer .robo-vivo,
        .wrap.com-resumo .zoomer .medidor, .wrap.com-resumo .zoomer .robo-base, .wrap.com-resumo .zoomer .robo-bt { scale: calc(1 / var(--co-zoom, 1)); transform-origin: 0 0; } /* encolhe em volta do ponto da planta onde está preso (left/top) */
        .wrap.com-resumo .zoom-fit { position: absolute; z-index: 46; right: 14px; bottom: calc(var(--co-res-b) + var(--co-folha, 0px) + 8px); width: 44px; height: 44px;
          border-radius: 50%; border: 1px solid rgba(255,255,255,.18); background: rgba(20,22,26,.78); color: #fff; display: grid; place-items: center; cursor: pointer;
          backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); --mdc-icon-size: 22px; }
        .wrap.com-resumo .zoom-fit[hidden] { display: none; }
        @media (prefers-reduced-motion: reduce) { .wrap.com-resumo .floorplan-scene { transition: none; } }
        .wrap.com-resumo.com-faixa { position:relative; padding:0; height:var(--co-altura-real,${fitHeight}); min-height:0; }
        .wrap.com-faixa::after { content:none; padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px); }
        .com-faixa .pv .hud { inset:0 0 auto; background:#000; display:grid; align-items:center;
          grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); gap:6px 10px; box-sizing:border-box;
          padding:max(8px,var(--seg-topo,0px)) max(14px,var(--seg-dir,0px),var(--faixa-dir,0px)) 8px max(14px,var(--seg-esq,0px),var(--faixa-esq,0px)); transition:none; }
        .com-faixa .pv .hud:not(:has(.sau,.dock,.resumo)) { padding:0; }
        .com-faixa .pv .hud > :is(.sau,.dock,.resumo) { position:static; inset:auto; transform:none; width:max-content; }
        .com-faixa .hud .sau { grid-area:1/1; justify-self:start; margin-left:var(--sau-m,var(--co-esq-topo,0px)); }
        .com-faixa .pv .hud .sau span { display:inline; }
        .com-faixa .hud .dock { grid-area:1/2; justify-self:center; }
        .com-faixa .hud .resumo { grid-area:1/3; justify-self:end; }
        /* o ha-icon nasce com largura 0 até carregar: reservar o tamanho deixa a medida da faixa certa já no redesenho */
        .com-faixa .hud ha-icon { display:inline-flex; flex:none; width:var(--mdc-icon-size,24px); height:var(--mdc-icon-size,24px); }
        .com-faixa .pv .hud[data-linhas="medir"] { grid-template-columns:max-content max-content max-content; }
        .com-faixa .hud[data-linhas="justa"] { grid-template-columns:max-content minmax(0,1fr) max-content; }
        .com-faixa .pv .hud:is([data-linhas="2"],[data-linhas="3"]) { grid-template-columns:minmax(0,1fr) max-content;
          column-gap:4px; padding-inline:max(10px,var(--seg-esq,0px),var(--faixa-esq,0px)) max(10px,var(--seg-dir,0px),var(--faixa-dir,0px)); }
        .com-faixa .hud[data-linhas="2"] .resumo { grid-area:1/2; }
        .com-faixa .hud[data-linhas="2"] .dock,.com-faixa .hud[data-linhas="3"] .dock { grid-area:2/1/3/3; }
        .com-faixa .hud[data-linhas="3"] .sau { grid-area:1/1/2/3; }
        .com-faixa .hud[data-linhas="3"] .resumo { grid-area:3/1/4/3; }
        .com-faixa .pv .hud[data-compacta] .sau { flex-direction:column; align-items:flex-start; gap:0;
          width:fit-content; max-width:calc(100% - var(--sau-m,var(--co-esq-topo,0px))); box-sizing:border-box; }
        .com-faixa .hud[data-compacta] .sau span { white-space:normal; line-height:1.25; }
        @media(pointer:coarse) { .com-faixa .pv .hud button { min-height:44px; min-width:44px; } }
        /* Pílulas da faixa (13/12/2026, aprovado): os três grupos com a mesma forma, altura, borda, fundo e espaçamento;
           50 px no mouse e 54 px no toque; hora 20/600, textos 14 (saudação e data 400, botões 500), ícones 18; fonte do HA.
           O que sai quando falta espaço é decidido pela medida (_organizarFaixa, data-sem), nunca pelo aparelho. */
        .com-faixa .pv .hud { --pil-in:40px; --pil-ic:18px; font-family:var(--co-fonte); }
        @media(pointer:coarse) { .com-faixa .pv .hud { --pil-in:44px; } }
        .com-faixa .pv .hud > :is(.sau,.dock,.resumo) { box-sizing:border-box; height:calc(var(--pil-in) + 10px); border-radius:999px; padding:4px; display:flex; align-items:center; gap:2px; }
        .com-faixa .pv .hud > .sau, .com-faixa .pv .hud[data-compacta] > .sau { padding:4px 18px; gap:8px; flex-direction:row; align-items:center; min-width:0; }
        .com-faixa .pv .hud > .sau b { font-size:20px; font-weight:600; line-height:1; letter-spacing:-.01em; flex:none; }
        .com-faixa .pv .hud > .sau > span, .com-faixa .pv .hud[data-compacta] > .sau > span { font-size:var(--co-f-corpo); font-weight:400; color:#cfd8dc; line-height:1.2;
          white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
        .com-faixa .pv .hud > .sau > span span { font:inherit; color:inherit; }
        .com-faixa .pv .hud > .dock button, .com-faixa .pv .hud > .resumo > * { height:var(--pil-in); min-height:0; font-size:var(--co-f-corpo); font-weight:500; padding:0 14px; gap:6px; border-radius:999px; }
        .com-faixa .pv .hud ha-icon { --mdc-icon-size:var(--pil-ic); }
        .com-faixa .pv .hud > .resumo .eng { width:var(--pil-in); padding:0; }
        /* textos longos e curtos: a medida escolhe (as regras de largura de tela do visual flutuante não valem aqui) */
        .com-faixa .pv .hud .resumo .ex-pe { display:inline-flex; } .com-faixa .pv .hud .resumo span.ex-pe { display:inline; }
        .com-faixa .pv .hud .rb-curto, .com-faixa .pv .hud .ac-curto { display:none; } .com-faixa .pv .hud .ac-longo { display:inline; }
        .com-faixa .pv .hud[data-sem~="robo"] .resumo span.ex-pe { display:none; } .com-faixa .pv .hud[data-sem~="robo"] .rb-curto { display:inline; }
        .com-faixa .pv .hud[data-sem~="saudacao"] .sau .s-t, .com-faixa .pv .hud[data-sem~="saudacao"] .sau .s-x,
        .com-faixa .pv .hud[data-sem~="data"] .sau .s-d, .com-faixa .pv .hud[data-sem~="data"] .sau .s-x { display:none; }
        .com-faixa .pv .hud[data-sem~="data"][data-sem~="saudacao"] .sau { padding-inline:16px; }
        .com-faixa .pv .hud[data-sem~="acesas"] .ac-longo { display:none; } .com-faixa .pv .hud[data-sem~="acesas"] .ac-curto { display:inline; }
        .com-faixa .pv .hud[data-sem~="indicadores"] .resumo button.ex-pe { display:none; }
        .com-faixa .pv .hud > .dock button.so-ic { padding:0; width:var(--pil-in); justify-content:center; } /* Desligar só com o símbolo */
        .com-faixa .pv .hud .resumo .faixa-n { display:none; font-weight:600; } .com-faixa .pv .hud[data-sem~="indicadores"] .resumo .faixa-n { display:inline-flex; } /* o que não coube: +N abre a janela */
        .wrap.com-faixa .floorplan-viewport { position:absolute; left:var(--planta-x,0px); top:var(--planta-y,0px);
          width:var(--planta-w,100%); height:var(--planta-h,100%); max-width:none; margin:0; }
        /* âncora (ponto da imagem no centro da tela): a imagem centralizada, só deslocada o necessário para a casa caber */
        .wrap.com-faixa .floorplan-scene { width:var(--planta-render,100%); top:50%; transition:none;
          transform:translate(calc(var(--planta-ax,${(cx / 100).toFixed(4)}) * -100%), calc(var(--planta-ay,${(cy / 100).toFixed(4)}) * -100%)); }
        .wrap.com-faixa .zoom-fit { bottom:8px; }
        .com-faixa:not(.folha) .pv .pn.lado { top:calc(var(--faixa-h,0px) + 8px); }
        .com-faixa.folha .pv .pn { max-height:calc((100% - var(--faixa-h,0px)) * .62); }
        .com-faixa .pv .toast { top:100%; bottom:auto; }
        `;
  }

  // Recorte usado para enquadrar a casa (visual aprovado): o da configuração (mobile_crop), senão o medido no render
  _cropCasa() {
    const c = this._config.mobile_crop;
    if (Array.isArray(c) && c.length === 4 && c.every(v => v != null && v !== "" && Number.isFinite(+v) && +v >= 0 && +v <= 100) && +c[2] > +c[0] && +c[3] > +c[1]) return c.map(Number);
    return this._caixa || [0, 0, 100, 100];
  }

  _observarEncaixe(vp) {
    if (!vp || typeof ResizeObserver === "undefined") return;
    if (!this._agendarEncaixe) this._agendarEncaixe = () => {
      if (!this._rafEncaixe) this._rafEncaixe = requestAnimationFrame(() => {
        this._rafEncaixe = 0;
        this._medirEncaixe();
      });
    };
    this._observadorPlanta ||= new ResizeObserver(this._agendarEncaixe);
    this._observadorPlanta.disconnect();
    const wrap = vp.parentElement;
    for (const el of [this.parentElement, wrap, ...wrap.querySelectorAll(".hud,.hud > *, .pn")]) {
      if (el) this._observadorPlanta.observe(el);
    }
    window.visualViewport?.addEventListener("resize", this._agendarEncaixe);
    // Mede já: o conteúdo novo nasce sem as linhas da faixa e sem a região da planta; esperar o quadro seguinte
    // deixava um quadro com as pílulas sobrepostas a cada atualização do HA.
    if (this._rafEncaixe) cancelAnimationFrame(this._rafEncaixe);
    this._rafEncaixe = 0;
    this._medirEncaixe();
  }

  _organizarFaixa(hud) {
    if (!hud) return 0;
    delete hud.dataset.compacta;
    const largura = el => el?.getBoundingClientRect().width || 0;
    const margem = parseFloat(hud.parentElement?.closest(".wrap")?.style.getPropertyValue("--sau-m")) || 0;
    // Mede as larguras naturais num arranjo neutro: no de 3 colunas a saudação fica espremida, sai menor que a real e a
    // escolha oscilava entre "justa" (não cabia) e 2 linhas a cada medida.
    const cache = {};
    const medir = (sem) => {
      if (cache[sem]) return cache[sem];
      if (sem) hud.dataset.sem = sem; else delete hud.dataset.sem;
      hud.dataset.linhas = "medir";
      const m = { sem, esq: largura(hud.querySelector(".sau")) + margem, luz: largura(hud.querySelector(".dock")), robo: largura(hud.querySelector(".resumo")) };
      delete hud.dataset.linhas;
      return (cache[sem] = m);
    };
    const estilo = getComputedStyle(hud), livre = hud.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
    // Pílulas da faixa (opção A, aprovada 13/12/2026): a faixa mais baixa que der (uma linha; senão duas, com a hora e
    // o robô em cima e as luzes embaixo; senão três) e, nesse arranjo, o máximo de texto que couber. Quando falta espaço
    // sai, nesta ordem: o estado longo do robô (fica o curto, o estado não some), a saudação, o texto do contador, os
    // indicadores e por último a data. Tudo pela medida desta faixa; nada de regra por aparelho ou resolução.
    const passos = ["", "robo", "robo saudacao", "robo saudacao acesas", "robo saudacao acesas indicadores", "robo saudacao acesas indicadores data"];
    const arranjos = [
      ["1", (m) => m.esq + m.robo + m.luz + 20 <= livre],
      ["2", (m) => m.esq + m.robo + 4 <= livre && m.luz <= livre],
      ["3", (m) => Math.max(m.esq, m.robo, m.luz) <= livre],
    ];
    let linhas = "3", m = null;
    for (const [nome, cabe] of arranjos) {
      let achou = null;
      for (const sem of passos) { const x = medir(sem); if (cabe(x)) { achou = x; break; } } // mede só o necessário
      if (achou) { linhas = nome; m = achou; break; }
    }
    if (!m) m = medir(passos[passos.length - 1]); // tela menor que uma pílula: tudo o que dá para tirar, em 3 linhas
    // devolve o que ainda cabe nesse arranjo (ex.: com as luzes na linha de baixo, o texto do contador volta), do mais
    // importante para o menos: data, indicadores, contador, saudação e o estado longo do robô
    const cabeAqui = arranjos.find((a) => a[0] === linhas)[1];
    for (const volta of ["data", "indicadores", "acesas", "saudacao", "robo"]) {
      const resto = m.sem.split(" ").filter((t) => t && t !== volta);
      if (resto.length === m.sem.split(" ").filter(Boolean).length) continue;
      const x = medir(passos.find((ps) => ps === resto.join(" ")) ?? resto.join(" "));
      if (cabeAqui(x)) m = x;
    }
    if (m.sem) hud.dataset.sem = m.sem; else delete hud.dataset.sem;
    // uma linha: centralizada se as pontas deixam as luzes no meio; senão "justa" (luzes entre as duas)
    if (linhas === "1") { if (2 * Math.max(m.esq, m.robo) + m.luz + 20 > livre) hud.dataset.linhas = "justa"; }
    else hud.dataset.linhas = linhas;
    return hud.getBoundingClientRect().height;
  }

  _medirEncaixe() {
    const wrap = this.shadowRoot.querySelector(".com-faixa");
    if (!wrap || !this.isConnected) return;
    const px = (nome, valor) => wrap.style.setProperty(nome, valor + "px");
    let b = wrap.getBoundingClientRect();
    const alturaVisivel = Math.max(1, window.innerHeight - Math.max(0, b.top));
    const painelHA = this.parentElement?.closest("main.ver.cheia");
    px("--co-altura-real", Math.min(alturaVisivel, painelHA?.clientHeight || alturaVisivel));
    b = wrap.getBoundingClientRect();
    const area = getComputedStyle(wrap, "::after");
    const esq = Math.max(0, parseFloat(area.paddingLeft) - b.left);
    const dir = Math.max(0, parseFloat(area.paddingRight) - (innerWidth - b.right));
    const base = Math.max(0, parseFloat(area.paddingBottom) - (innerHeight - b.bottom));
    px("--seg-esq", esq); px("--seg-dir", dir);
    px("--seg-topo", Math.max(0, parseFloat(area.paddingTop) - b.top));
    wrap.classList.toggle("folha", coFolhaEmbaixo());
    const c = this._cropCasa(), cw = (c[2]-c[0])/100, ch = (c[3]-c[1])/100;
    const ratio = this._imageRatio || this._numCfg("aspect_ratio",2);
    // Enquadramento contínuo (13/12/2026, alternativa 3): a casa sempre no MAIOR tamanho em que cabe inteira; a imagem
    // fica o mais centralizada que der sem cortar a casa (eixo a eixo). Sem limiar nem troca de modo: a mesma conta em
    // qualquer tela, e ela nunca encolhe a casa para ficar simétrica. Recorte = imagem inteira: o mesmo de antes.
    // Preencher a tela (padrão desde 14/12/2026): no celular deitado, a planta ocupa a largura toda, até a borda e por
    // baixo da margem da câmera; o que passar em cima e embaixo fica ao alcance do arraste. Os botões da faixa
    // continuam fora da margem da câmera (--seg-esq/--seg-dir).
    const encher = typeof matchMedia === "function" && matchMedia("(orientation: landscape) and (max-height: 500px)").matches;
    const tamanho = r => encher ? Math.max(r.w/cw, r.h*ratio/ch) : Math.min(r.w/cw, r.h*ratio/ch);
    const esqP = encher ? 0 : esq, dirP = encher ? 0 : dir;
    // posição da imagem num eixo (comprimento da região, da imagem e os limites da casa em fração): a centralizada,
    // presa ao intervalo em que a casa fica toda dentro; devolve o ponto da imagem no centro da região
    const eixo = (len, img, a0, a1) => { const lo = -a0*img, hi = len - a1*img;
      const x = lo > hi ? len/2 - (a0+a1)/2*img : Math.min(hi, Math.max(lo, (len-img)/2)); return (len/2 - x)/img; };
    const ancora = (r) => { const t = tamanho(r); return { ax: eixo(r.w, t, c[0]/100, c[2]/100), ay: eixo(r.h, t/ratio, c[1]/100, c[3]/100) }; };
    // Faixa alinhada ao trecho VISÍVEL do render no enquadramento de referência (sem painel aberto, sem zoom): a hora
    // começa onde a imagem começa e o robô termina onde ela termina. A região depende da altura da faixa e a faixa da
    // largura da imagem: no máximo 3 passadas, sempre a partir do zero (a mesma entrada dá a mesma saída, sem ciclo).
    const hud = wrap.querySelector(".hud"), segTopo = parseFloat(wrap.style.getPropertyValue("--seg-topo")) || 0;
    const esqTopo = parseFloat(getComputedStyle(this).getPropertyValue("--co-esq-topo")) || 0, base0 = Math.max(14, esq);
    let pads = [0, 0], faixa = 0, y = 0, total = null;
    for (let i = 0; i < 3; i++) {
      px("--faixa-esq", pads[0]); px("--faixa-dir", pads[1]);
      px("--sau-m", Math.max(0, base0 + esqTopo - Math.max(base0, pads[0])));
      faixa = this._organizarFaixa(hud);
      y = Math.max(faixa, segTopo);
      total = { x: esqP, y, w: Math.max(1,b.width-esqP-dirP), h: Math.max(1,b.height-y-base) };
      const r0 = tamanho(total), a0 = ancora(total), imgL = total.x + total.w/2 - a0.ax*r0;
      const novo = [Math.max(0, imgL), Math.max(0, b.width - (imgL + r0))]; // o CSS garante o mínimo e as áreas seguras
      if (Math.abs(novo[0]-pads[0]) < 1 && Math.abs(novo[1]-pads[1]) < 1) break;
      pads = novo;
    }
    px("--faixa-h", faixa);
    let regiao = total;
    const pn = wrap.querySelector(".pn");
    if (pn) {
      const p = pn.getBoundingClientRect(), direita = total.x+total.w, baixo = total.y+total.h;
      const x1 = p.left-b.left-8, x2 = p.right-b.left+8, y1 = p.top-b.top-8, y2 = p.bottom-b.top+8;
      if (x1 < direita && x2 > total.x && y1 < baixo && y2 > total.y) {
        const livres = [{...total,w:x1-total.x},{...total,x:x2,w:direita-x2},
          {...total,h:y1-total.y},{...total,y:y2,h:baixo-y2}].filter(r => r.w>0 && r.h>0);
        if (livres.length) regiao = livres.reduce((a,r) => tamanho(r)>tamanho(a) ? r : a);
      }
    }
    const {x,y:top,w,h} = regiao, render = tamanho(regiao), an = ancora(regiao);
    px("--planta-x",x); px("--planta-y",top); px("--planta-w",w); px("--planta-h",h); px("--planta-render",render);
    wrap.style.setProperty("--planta-ax", an.ax.toFixed(5)); wrap.style.setProperty("--planta-ay", an.ay.toFixed(5));
    const novo = {w,h,render,ratio,cx:an.ax,cy:an.ay};
    this._sobra = encher ? { x: Math.max(0, (render*cw - w)/2), y: Math.max(0, (render/ratio*ch - h)/2) } : null; // a casa passa da tela: arraste
    const antes = this._encaixe, z = this._zoomEstado();
    if (antes && z.s > 1 && antes.render > 0) {
      // Coordenada da imagem sob o centro do viewport antes da mudança.
      const u = antes.cx + ((antes.w/2-z.tx)/z.s-antes.w/2)/antes.render;
      const v = antes.cy + ((antes.h/2-z.ty)/z.s-antes.h/2)*antes.ratio/antes.render;
      z.tx = w/2-z.s*(w/2+(u-novo.cx)*render);
      z.ty = h/2-z.s*(h/2+(v-novo.cy)*render/ratio);
      this._zoomLimitar(w, h); // a âncora não pode levar a planta para fora da tela
      wrap.querySelector(".zoomer").setAttribute("style",this._zoomCss());
    }
    this._encaixe = novo;
    this._rotulosSemColisao();
  }

  // ---------------------------------------------------------------- Zoom e deslocamento da planta (visual aprovado)
  // Uma transformação só, no contêiner de TODAS as camadas (render, luzes, máscara do piso, cômodos, botões, robô,
  // rota, área): nada se alinha à parte. s = escala (1 = casa inteira), tx/ty em px.
  _zoomEstado() { return (this._zoomV = this._zoomV || { s: 1, tx: 0, ty: 0 }); }

  _zoomCss() { const z = this._zoomEstado(); return `transform:translate(${z.tx}px,${z.ty}px) scale(${z.s});--co-zoom:${z.s}`; }

  _zoomAplicar() {
    const el = this.shadowRoot?.querySelector(".zoomer");
    if (el) el.setAttribute("style", this._zoomCss());
    const bt = this.shadowRoot?.querySelector(".zoom-fit");
    if (bt) bt.hidden = this._zoomEstado().s <= 1.01;
    clearTimeout(this._rotT); this._rotT = setTimeout(() => this._rotulosSemColisao(), 260); // depois da transição do zoom
  }

  _zoomPara(s, px, py) { // px/py: ponto da tela (dentro da planta) que fica parado
    const vp = this.shadowRoot?.querySelector(".floorplan-viewport");
    if (!vp) return;
    const r = vp.getBoundingClientRect(), z = this._zoomEstado();
    const ns = Math.max(1, Math.min(6, s));
    const cx = px - r.left, cy = py - r.top, ux = (cx - z.tx) / z.s, uy = (cy - z.ty) / z.s;
    z.s = ns; z.tx = cx - ux * ns; z.ty = cy - uy * ns;
    this._zoomLimitar(r.width, r.height);
    this._zoomAplicar();
  }

  _zoomLimitar(w, h) { const z = this._zoomEstado(), o = this._sobra || { x: 0, y: 0 };
    if (z.s <= 1.001) z.s = 1; // casa inteira; preenchendo a tela, ainda dá para arrastar o que passou da borda
    z.tx = Math.min(o.x * z.s, Math.max(w - (w + o.x) * z.s, z.tx)); z.ty = Math.min(o.y * z.s, Math.max(h - (h + o.y) * z.s, z.ty)); }

  _zoomReset() { this._zoomV = { s: 1, tx: 0, ty: 0 }; this._zoomAplicar(); }

  _cancelarEsperaDetalhes() {
    if (this._esperaDetalhes) clearTimeout(this._esperaDetalhes.timer);
    this._esperaDetalhes = null;
  }

  // Gestos ficam no próprio card (o conteúdo é redesenhado a cada mudança do HA; o card não)
  _ligarZoom() {
    if (this._zoomLigado || typeof this.addEventListener !== "function") return; // fora do navegador (testes)
    this._zoomLigado = true;
    const pts = new Map();
    let ini = null;
    const naPlanta = (ev) => this._modoResumo() && !this._desenho && ev.composedPath().some((e) => e.classList?.contains?.("floorplan-viewport"));
    this.addEventListener("pointerdown", (ev) => {
      if (!naPlanta(ev)) return;
      // primeiro dedo de um gesto novo: esquece toques que nunca terminaram aqui (soltos sobre a janela de detalhes do
      // HA, que abriu durante o "segurar"); senão o próximo toque parecia pinça e o "segurar" virava liga/desliga
      if (ev.isPrimary && pts.size) { pts.clear(); ini = null; this._zoomGesto = false; }
      pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pts.size > 1) this._cancelarEsperaDetalhes();
      const z = this._zoomEstado(), l = [...pts.values()];
      ini = l.length >= 2 ? { pinca: true, d: Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) || 1, s: z.s, mx: (l[0].x + l[1].x) / 2, my: (l[0].y + l[1].y) / 2, tx: z.tx, ty: z.ty }
        : { x: ev.clientX, y: ev.clientY, tx: z.tx, ty: z.ty, arrastando: false };
    });
    this.addEventListener("pointermove", (ev) => {
      const espera = this._esperaDetalhes;
      if (espera && Math.hypot(ev.clientX-espera.x,ev.clientY-espera.y) >= 8) this._cancelarEsperaDetalhes();
      if (!pts.has(ev.pointerId) || !ini) return;
      pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const z = this._zoomEstado(), vp = this.shadowRoot?.querySelector(".floorplan-viewport");
      if (!vp) return;
      const r = vp.getBoundingClientRect(), l = [...pts.values()];
      if (ini.pinca && l.length >= 2) {
        const d = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y), mx = (l[0].x + l[1].x) / 2, my = (l[0].y + l[1].y) / 2;
        const ns = Math.max(1, Math.min(6, ini.s * d / ini.d)), ux = (ini.mx - r.left - ini.tx) / ini.s, uy = (ini.my - r.top - ini.ty) / ini.s;
        z.s = ns; z.tx = mx - r.left - ux * ns; z.ty = my - r.top - uy * ns;
        this._zoomGesto = true;
      } else if (!ini.pinca && (z.s > 1 || this._sobra?.x > 0.5 || this._sobra?.y > 0.5)) {
        const dx = ev.clientX - ini.x, dy = ev.clientY - ini.y;
        if (!ini.arrastando && Math.hypot(dx, dy) < 8) return;
        ini.arrastando = true; this._zoomGesto = true;
        z.tx = ini.tx + dx; z.ty = ini.ty + dy;
      } else return;
      this._zoomLimitar(r.width, r.height);
      this._zoomAplicar();
    });
    const fim = (ev) => {
      this._cancelarEsperaDetalhes();
      if (!pts.delete(ev.pointerId)) return;
      if (this._zoomGesto) this._arrastouAte = Date.now() + 350; // o "click" do soltar não vira toque num botão
      if (!pts.size) { ini = null; setTimeout(() => { this._zoomGesto = false; }, 0); }
      else { const z = this._zoomEstado(), [p] = [...pts.values()]; ini = { x: p.x, y: p.y, tx: z.tx, ty: z.ty, arrastando: true }; }
    };
    ["pointerup", "pointercancel"].forEach((n) => this.addEventListener(n, fim));
    this.addEventListener("click", (ev) => {
      if (this._arrastouAte && Date.now() < this._arrastouAte) { ev.stopPropagation(); ev.preventDefault(); }
    }, true);
    // computador: Ctrl + roda (ou pinça do touchpad) amplia no ponto do mouse; já ampliado, a roda também
    this.addEventListener("wheel", (ev) => {
      if (!naPlanta(ev) || (!ev.ctrlKey && this._zoomEstado().s <= 1)) return;
      ev.preventDefault();
      this._zoomPara(this._zoomEstado().s * Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0025)), ev.clientX, ev.clientY);
    }, { passive: false });
    // duplo toque / duplo clique fora dos botões: amplia 2,5× ali; ampliado, volta à casa inteira
    this.addEventListener("dblclick", (ev) => {
      if (!naPlanta(ev) || ev.composedPath().some((e) => e.classList?.contains?.("light-button") || e.classList?.contains?.("zoom-fit"))) return;
      const z = this._zoomEstado();
      if (z.s > 1.01) this._zoomReset(); else this._zoomPara(2.5, ev.clientX, ev.clientY);
    });
  }

  // Folha de baixo (celular): a planta se reenquadra na área acima dela; ao fechar, volta ao zoom de antes
  // nomes dos cômodos: quando a planta fica pequena e dois se encostam, o de trás some (fica o escolhido; a lista da
  // folha do robô tem todos). Refeito a cada desenho e a cada zoom.
  _rotulosSemColisao() {
    const rots = [...(this.shadowRoot?.querySelectorAll(".com-rot") || [])];
    if (!rots.length) return;
    rots.forEach((r) => r.classList.remove("esc"));
    const ordem = [...rots.filter((r) => r.classList.contains("sel")), ...rots.filter((r) => !r.classList.contains("sel"))];
    const postos = [];
    for (const el of ordem) {
      const b = el.getBoundingClientRect(); if (!b.width) continue;
      const bate = postos.some((o) => b.left < o.right + 2 && o.left < b.right + 2 && b.top < o.bottom + 2 && o.top < b.bottom + 2);
      if (bate && !el.classList.contains("sel")) el.classList.add("esc"); else postos.push(b);
    }
  }

  _medirFolha(vp) {
    if (!vp) return;
    const r = vp.getBoundingClientRect();
    const folha = [...this.shadowRoot.querySelectorAll(".pv .pn")].map((e) => e.getBoundingClientRect())
      .filter((b) => b.width >= r.width * 0.8 && b.height > 40 && b.bottom >= r.bottom - 24)[0];
    const h = folha ? Math.max(0, Math.round(r.bottom - folha.top)) : 0;
    if (Math.abs(h - (this._folhaH || 0)) < 2) return;
    if (h && !this._folhaH) { this._zoomAntes = { ...this._zoomEstado() }; this._zoomV = { s: 1, tx: 0, ty: 0 }; }
    if (!h && this._folhaH && this._zoomAntes) { this._zoomV = this._zoomAntes; this._zoomAntes = null; }
    this._folhaH = h;
    vp.style.setProperty("--co-folha", h + "px");
    this._zoomAplicar();
  }

  // ---------------------------------------------------------------- Robô (0.9.0): ícone, painel e "Limpar área"
  // config.robo = { entidade, x, y, voltar?, calib: [{px,py,rx,ry}], areas: [{id,nome,x1,y1,x2,y2}] } (planta em %)
  _robo() {
    const r = this._config.robo;
    // mostrar: false = escondido pelo olhinho do editor (robô, base e rota somem; a configuração fica guardada)
    return r && r.mostrar !== false && typeof r.entidade === "string" && r.entidade.startsWith("vacuum.") ? r : null;
  }

  // Sensor "Situação" do Co-Vacuum para este robô (em português, sem o falso "erro")
  _roboSensor(r = this._robo()) {
    if (!r || !this._hass) return null;
    if (this._roboSensorDe === r.entidade && this._hass.states[this._roboSensorId]) return this._roboSensorId;
    const id = Object.keys(this._hass.states).find((e) => e.startsWith("sensor.") && this._hass.states[e].attributes?.robo === r.entidade && "estado_ha" in (this._hass.states[e].attributes || {}));
    this._roboSensorDe = r.entidade;
    this._roboSensorId = id || null;
    return this._roboSensorId;
  }

  // O que o Co-Vacuum sabe do robô (bateria, recursos); pergunta uma vez
  async _roboCarregarInfo() {
    const r = this._robo();
    if (!r || !this._hass?.connection || this._roboInfoDe === r.entidade) return;
    this._roboInfoDe = r.entidade;
    try {
      const res = await this._hass.connection.sendMessagePromise({ type: "co_vacuum/robos" });
      this._roboInfo = coRoboDoCoVacuum(res?.robos, r.entidade);
    } catch (e) {
      this._roboInfo = null; // sem Co-Vacuum: só o básico (estado do vacuum e botões)
    }
    this._roboVivoAssinar();
    this._ultimaAssinatura = null;
    this._render();
  }

  // ---------------------------------------------------------------- Robô ao vivo (0.10.0)
  // Co-Vacuum com o mapa conectado (recurso "posicao"): co_vacuum/mapa/assinar manda posição e caminho a cada ~2 s
  // enquanto ela limpa. A cada aviso só o marcador se move (sem redesenhar a planta).
  _roboVivoAssinar() {
    const r = this._robo();
    if (!r || !this._hass?.connection || this._roboVivoDe === r.entidade || !(this._roboInfo?.recursos || []).includes("posicao")) return;
    this._roboVivoDe = r.entidade;
    this._roboVivoSub = this._hass.connection.subscribeMessage((ev) => {
      const v = this._roboVivo || {};
      this._roboVivo = { ...v, ...ev, mapa: ev?.mapa || v.mapa };
      if (ev && "alvo" in ev && this._rvSyncAlvo(ev.alvo) && !ev.mapa) { this._ultimaAssinatura = null; this._render(); return; }
      // o mapa chega de novo a cada 2–4 s enquanto ela limpa (ela vai atualizando): só redesenha a planta se a BASE
      // mudou (é só isso que o card usa do mapa); senão, redesenhar recriava a robô e dava um tranco
      if (ev?.mapa) {
        this._roboAjPend = null; // o mapa novo já traz os ajustes que o robô gravou
        const chave = JSON.stringify([ev.mapa.base, ev.mapa.origem]);
        if (chave !== this._rvChaveMapa) { this._rvChaveMapa = chave; this._ultimaAssinatura = null; this._render(); return; }
      }
      this._roboVivoAtualizar();
    }, { type: "co_vacuum/mapa/assinar", entity_id: r.entidade }).catch(() => { this._roboVivoDe = null; return null; });
  }

  // ---------------------------------------------------------------- Movimento contínuo (0.13.5)
  // Medido no X9: o caminho chega a cada ~2,0 s (1,8–2,3 s) com 2–3 pontos novos, um a cada ~0,7 s. Cada ponto ganha o
  // seu horário real (espalhados pelo intervalo, na ordem) e a tela mostra onde ela estava em "agora − atraso", com
  // atraso fixo (~2,4 s = intervalo + folga). Entre os pontos, curva de Hermite: passa exatamente pelos pontos reais e a
  // velocidade é contínua (sem acelera/desacelera a cada ponto). Se um aviso atrasar além da folga, o atraso cresce
  // devagar (o relógio corre até 4% mais lento/rápido, imperceptível) e volta aos poucos.
  _rvAlimentar(L, vis) {
    const A = this._rvA || (this._rvA = { trilha: [], n: 0, ultimo: 0, intervalo: 2000, atraso: 900, alvoAtraso: 900, pos: null, ref: null, rumo3: null, rumo2: null, alvo3: null, alvo2: null });
    const c = this._roboVivo?.caminho || [], agora = performance.now();
    if (!vis || !L?.chao) { A.trilha = []; A.pos = null; A.ref = null; A.mola = null; A.n = c.length; A.ultimo = 0; return; }
    const dt = A.ultimo ? agora - A.ultimo : 0;
    if (dt > 100 && dt < 6000) A.intervalo = A.intervalo * 0.8 + dt * 0.2; // ~2 s normal; ~0,5 s com o Co-Vacuum 0.4.1+
    const reinicio = c.length < A.n; // limpeza nova / caminho reescrito
    const novos = A.n > 0 && !reinicio ? c.slice(A.n) : [];
    A.n = c.length;
    const pts = novos.map((p) => this._roboParaChao(Number(p[0]), Number(p[1]))).filter((q) => q && q.every(Number.isFinite));
    const calmo = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ultT = A.trilha.length ? A.trilha[A.trilha.length - 1] : null;
    if (calmo || reinicio || !A.pos || !A.ultimo || (pts.length && ultT && Math.hypot(pts[0][0] - ultT.p[0], pts[0][1] - ultT.p[1]) > 150)) {
      A.trilha = [{ p: L.chao, t: agora }]; A.pos = L.chao; A.ref = null; A.mola = null; A.ultimo = agora;
      this._rvDesenhar(1e4); return;
    }
    // horário de cada ponto novo (0.16.10): pela CHEGADA. O último ponto do aviso = agora; os anteriores do mesmo aviso,
    // um período (P) antes cada. P = tempo ÷ pontos contando TODOS os avisos (com o Co-Vacuum 0.4.1 vêm avisos a cada
    // 0,5 s, muitos sem ponto novo: contar só os com ponto dava P pela metade e o atraso ia crescendo até ~3 s).
    if (dt > 100 && dt < 6000) { A.somaT = (A.somaT || 0) * 0.9 + dt; A.somaN = (A.somaN || 0) * 0.9 + pts.length; }
    const P = A.somaN > 1 ? Math.min(3000, Math.max(200, A.somaT / A.somaN)) : 700;
    if (pts.length && ultT) A.precisou = [...(A.precisou || []), agora - ultT.t].slice(-20); // folga que teria sido preciso
    if (pts.length) {
      const k = pts.length, base = ultT ? ultT.t : -Infinity;
      pts.forEach((q, i) => {
        const tq = Math.max(agora - (k - 1 - i) * P, (A.trilha.length ? A.trilha[A.trilha.length - 1].t : base) + 50);
        A.trilha.push({ p: q, t: Math.min(tq, agora) });
      });
    }
    A.ultimo = agora;
    A.alvoAtraso = this._RV_ATRASO; // automático: maior folga dos últimos ~20 avisos com ponto + 0,3 s
    if (!this._rvRaf) { A.tq = agora; this._rvRaf = requestAnimationFrame(() => this._rvQuadro()); }
  }

  // ms atrás dos pontos (0.16.5). Editor › Robô › Avançado: robo.vivo_atraso (s; vazio/0 = automático) e robo.vivo_prever.
  // Automático sem previsão: o maior intervalo visto entre avisos + 0,3 s (nunca falta ponto, nunca adianta).
  // Com previsão: curto (0,9 s) e o resto do intervalo é previsto (mais perto do real, pode adiantar nas curvas).
  get _RV_ATRASO() {
    const r = this._robo(), v = Number(r?.vivo_atraso);
    if (v > 0) return v * 1000;
    if (r?.vivo_prever) return 900;
    if (this._rvSuave === 0) return 450; // tempo real (como o app): vai logo para o ponto mais novo; pode pausar entre pontos
    const p = this._rvA?.precisou, extra = [0, 0, 0, 300, 600, 1000][this._rvSuave] || 0;
    return (p?.length >= 3 ? Math.min(4500, Math.max(...p) + 300) : 2600) + extra;
  }

  // Suavidade do movimento (Editor › Robô › Avançado): 1 segue de perto … 5 bem macio. Padrão 2 (fiel e fluido).
  get _rvSuave() { const v = this._robo()?.vivo_suave, n = Math.round(Number(v)); return v !== undefined && v !== "" && n >= 0 && n <= 5 ? n : 2; }
  get _RV_PREVE() { return 2200; }   // até quanto tempo além do último ponto ela é prevista

  // Previsão além do último ponto: segue na velocidade e na curva que vinha fazendo (taxa de giro dos últimos pontos);
  // depois de ~1,6 s sem notícia vai freando até parar (aviso muito atrasado ou ela parou de verdade).
  _rvPrever(tr, tau) {
    const n = tr.length, c = tr[n - 1];
    if (n < 2) return c.p;
    const b = tr[n - 2], dtb = Math.max(1, c.t - b.t);
    const vel = Math.hypot(c.p[0] - b.p[0], c.p[1] - b.p[1]) / dtb; // cm/ms
    if (vel < 0.002) return c.p; // parada
    let th = Math.atan2(c.p[1] - b.p[1], c.p[0] - b.p[0]), w = 0;
    if (n >= 3) {
      const a = tr[n - 3], th0 = Math.atan2(b.p[1] - a.p[1], b.p[0] - a.p[0]);
      let dth = th - th0; dth = Math.atan2(Math.sin(dth), Math.cos(dth));
      w = dth / Math.max(1, (c.t - a.t) / 2); // rad/ms
      w = Math.max(-0.004, Math.min(0.004, w)); // no máximo ~230°/s
    }
    // tempo "andado": cheio até 1,6 s, depois freia (exponencial)
    const t1 = 1600, tf = 500;
    const ta = tau <= t1 ? tau : t1 + tf * (1 - Math.exp(-(tau - t1) / tf));
    // integra com passos (curva de giro constante)
    let x = c.p[0], y = c.p[1]; const passos = Math.max(1, Math.ceil(ta / 50)), h = ta / passos;
    for (let k = 0; k < passos; k++) { th += w * h; x += Math.cos(th) * vel * h; y += Math.sin(th) * vel * h; }
    return [x, y];
  }

  _rvQuadro() {
    this._rvRaf = null;
    const A = this._rvA;
    if (!A?.pos || !this.isConnected) return;
    const agora = performance.now(), dt = Math.min(200, agora - (A.tq || agora)); A.tq = agora;
    // relógio de reprodução: o atraso anda para o alvo no máximo 4% do tempo (velocidade 0,96–1,04×)
    let T = agora - A.atraso;
    const tr = A.trilha, fimT = tr.length ? tr[tr.length - 1].t : T;
    const d = A.alvoAtraso - A.atraso; A.atraso += Math.max(-0.02 * dt, Math.min(0.02 * dt, d));
    if (!this._robo()?.vivo_prever && this._rvSuave > 0) { // sem previsão: faltando menos de 0,4 s de pontos, vai freando (não para seco)
      const sobra = fimT - (agora - A.atraso);
      if (sobra < 400) A.atraso += dt * Math.min(1, 1 - Math.max(0, sobra) / 400);
    }
    T = agora - A.atraso; A.T = T;
    while (tr.length > 3 && tr[2].t <= T) tr.shift(); // guarda 1 ponto antes do trecho atual (para a curva)
    let i = tr.findIndex((e, k) => k + 1 < tr.length && e.t <= T && tr[k + 1].t >= T);
    if (i < 0 && tr.length && T > tr[tr.length - 1].t && this._robo()?.vivo_prever) A.pos = this._rvPrever(tr, T - tr[tr.length - 1].t);
    else if (i < 0) A.pos = tr.length ? tr[tr.length - 1].p : A.pos;
    else {
      const P0 = tr[Math.max(0, i - 1)], P1 = tr[i], P2 = tr[i + 1], P3 = tr[Math.min(tr.length - 1, i + 2)];
      const h = Math.max(1, P2.t - P1.t), u = (T - P1.t) / h;
      // tangentes (cm/ms) por diferença central, limitadas para não passar do ponto nas viradas
      const vel = (a, b) => [(b.p[0] - a.p[0]) / Math.max(1, b.t - a.t), (b.p[1] - a.p[1]) / Math.max(1, b.t - a.t)];
      const lim = (m, a, b) => { const n = Math.hypot(...m), mx = Math.min(Math.hypot(...a), Math.hypot(...b)); return n > mx && n > 0 ? [m[0] * mx / n, m[1] * mx / n] : m; };
      const v01 = vel(P0, P1), v12 = vel(P1, P2), v23 = vel(P2, P3);
      const m1 = P0 === P1 ? v12 : lim(vel(P0, P2), v01, v12), m2 = P3 === P2 ? v12 : lim(vel(P1, P3), v12, v23);
      const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      A.pos = [0, 1].map((k) => h00 * P1.p[k] + h10 * h * m1[k] + h01 * P2.p[k] + h11 * h * m2[k]);
    }
    // amortecedor: o desenho segue a posição calculada como preso por uma mola macia (criticamente amortecida, ~0,45 s);
    // apaga qualquer repique que sobrar sem sair do caminho
    const alvo = A.pos;
    if (!A.mola) A.mola = { p: alvo.slice(), v: [0, 0] };
    const w = 2 / [0.15, 0.2, 0.3, 0.45, 0.7, 1.0][this._rvSuave], s = dt / 1000, M = A.mola;
    for (let k = 0; k < 2; k++) {
      const x = M.p[k] - alvo[k], tmp = (M.v[k] + w * x) * s, e = Math.exp(-w * s);
      M.v[k] = (M.v[k] - w * tmp) * e; M.p[k] = alvo[k] + (x + tmp) * e;
    }
    A.pos = M.p.slice();
    const girando = this._rvDesenhar(dt); // A.pos fica = o que está na tela (redesenho da planta usa ele)
    const andando = Math.hypot(M.p[0] - alvo[0], M.p[1] - alvo[1]) > 0.3;
    const prevendo = !!this._robo()?.vivo_prever && tr.length >= 2 && T > tr[tr.length - 1].t && T - tr[tr.length - 1].t < this._RV_PREVE;
    const temMais = (tr.length && T < tr[tr.length - 1].t) || andando || prevendo;
    if (temMais || girando || A.atraso !== A.alvoAtraso) this._rvRaf = requestAnimationFrame(() => this._rvQuadro());
  }

  // Tamanho real (0.16.8): diâmetro do robô em cm (robo.diametro_cm; padrão 33, o ABIR X9 tem ~32,5). O desenho tem
  // corpo de 100 de 120 unidades (o resto é o anel do Led): a largura do desenho = 1,2 × diâmetro, na escala da planta.
  get _rvDiam() { const d = Number(this._robo()?.diametro_cm); return d >= 15 && d <= 60 ? d : 33; }
  _rvLarg3d(q) { // % da largura da imagem 3D que o robô ocupa nesse ponto (com a perspectiva)
    const v = this._p3d(q[0], q[1], 10), D = this._rvDiam;
    if (!v) return null;
    const a = this._p3d(q[0] + D, q[1], 10), b = this._p3d(q[0], q[1] + D, 10);
    const w = Math.max(a ? Math.abs(a[0] - v[0]) : 0, b ? Math.abs(b[0] - v[0]) : 0);
    return w > 0 ? w * 1.2 : null;
  }

  // põe a robô em A.pos no 3D e no 2D; a frente gira suave para onde ela está indo. Devolve true se ainda está girando.
  _rvDesenhar(dt) {
    const A = this._rvA, raiz = this.shadowRoot, r = this._robo();
    if (!A?.pos || !raiz || !r) return false;
    const P = this._p2d(), p = A.pos;
    const em3 = (q) => { const v = this._p3d(q[0], q[1], 10); return v && Array.isArray(r.wh) ? [v[0] * r.wh[0], v[1] * r.wh[1]] : null; };
    const em2 = (q) => (P ? P.T(q[0], q[1]) : null);
    const ang = (a, b) => (a && b ? (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI : null);
    if (!A.ref) A.ref = p;
    else if (Math.hypot(p[0] - A.ref[0], p[1] - A.ref[1]) > 4) { // andou: nova direção
      A.alvo3 = ang(em3(A.ref), em3(p)) ?? A.alvo3; A.alvo2 = ang(em2(A.ref), em2(p)) ?? A.alvo2; A.ref = p;
    }
    const k = 1 - Math.exp(-dt / [80, 100, 120, 160, 220, 300][this._rvSuave]);
    const gira = (atual, alvo) => (alvo == null ? atual : atual == null ? alvo : atual + ((((alvo - atual) % 360) + 540) % 360 - 180) * k);
    A.rumo3 = gira(A.rumo3, A.alvo3); A.rumo2 = gira(A.rumo2, A.alvo2);
    const falta = (a, b) => (a == null || b == null ? 0 : Math.abs((((b - a) % 360) + 540) % 360 - 180));
    const v = this._p3d(p[0], p[1], 10);
    if (v) for (const el of raiz.querySelectorAll(".robo-vivo")) {
      el.style.left = `${v[0].toFixed(3)}%`; el.style.top = `${v[1].toFixed(3)}%`;
      const w = this._rvLarg3d(p); if (w) el.style.width = `${w.toFixed(3)}%`;
      if (A.rumo3 != null) el.querySelector(".rv-g")?.setAttribute("transform", `rotate(${A.rumo3.toFixed(1)})`);
    }
    if (this._roboRota && performance.now() - (A.tRota || 0) > 100) {
      A.tRota = performance.now();
      const l3 = raiz.querySelector(".rota3d polyline"); if (l3) l3.setAttribute("points", this._roboRota3dPts());
      const l2 = raiz.querySelector(".p2d-rota");
      if (l2 && P) l2.setAttribute("points", this._roboRotaChao().map((q) => P.T(q[0], q[1]).map((n) => n.toFixed(1)).join(",")).join(" "));
    }
    const g = raiz.querySelector(".p2d-vivo");
    if (g && P) { const [u, w] = P.T(p[0], p[1]); g.setAttribute("transform", `translate(${u.toFixed(1)} ${w.toFixed(1)}) rotate(${(A.rumo2 ?? 0).toFixed(1)}) scale(${(this._rvDiam / 100).toFixed(3)})`); }
    return falta(A.rumo3, A.alvo3) > 0.5 || falta(A.rumo2, A.alvo2) > 0.5;
  }

  _roboVivoParar() {
    if (this._roboVivoSub) { this._roboVivoSub.then((desfazer) => desfazer && desfazer()); this._roboVivoSub = null; }
    this._roboVivoDe = null;
  }

  // Coordenada do robô -> chão (cm do Sweet Home): inverso da calibração (que é chão -> robô, afim)
  _roboParaChao(rx, ry) {
    const c = this._roboCalib();
    if (!c?.chaoParaRobo) return null;
    if (this._roboInvDe !== c) {
      const o = c.chaoParaRobo(0, 0), ex = c.chaoParaRobo(100, 0), ey = c.chaoParaRobo(0, 100);
      const a = (ex[0] - o[0]) / 100, b = (ey[0] - o[0]) / 100, cc = (ex[1] - o[1]) / 100, d = (ey[1] - o[1]) / 100, det = a * d - b * cc;
      this._roboInv = Math.abs(det) < 1e-12 ? null : { a, b, c: cc, d, det, o };
      this._roboInvDe = c;
    }
    const m = this._roboInv;
    if (!m) return null;
    const x = rx - m.o[0], y = ry - m.o[1];
    return [(m.d * x - m.b * y) / m.det, (-m.c * x + m.a * y) / m.det];
  }

  // Onde a robô está agora: chão (cm) e % da imagem 3D; naBase = parada a menos de 45 cm da base (aí vale o ícone da base)
  _roboVivoLugar() {
    const r = this._robo(), p = this._roboVivo?.posicao;
    if (!r || !Array.isArray(p)) return null;
    const chao = this._roboParaChao(Number(p[0]), Number(p[1]));
    if (!chao || !chao.every(Number.isFinite)) return null;
    // na base (estado "docked") a posição que o robô manda é a do fim do último caminho, não a de agora: não mostra
    const st = this._hass?.states?.[r.entidade]?.state;
    const base = this._roboBaseChao();
    const naBase = st === "docked" || st === "unavailable" || (!!base && Math.hypot(chao[0] - base[0], chao[1] - base[1]) < 45 && !this._roboLimpando());
    const pct = this._p3d(chao[0], chao[1], 10); // topo da robô (~10 cm)
    return { chao, pct, naBase };
  }

  // ---------------------------------------------------------------- Ajuste do 3D (0.11.0)
  // A câmera guardada (robo.cam) não bate 100% com a imagem 3D: robo.ajuste3d corrige em % da imagem (deslocar e esticar a
  // partir do centro). Vale para tudo o que é desenhado no 3D (cômodos, área, robô, rota). Ajusta-se no editor do robô.
  _aj3d() { const a = this._robo()?.ajuste3d || {}; return { sx: Number(a.sx) || 1, sy: Number(a.sy) || 1, dx: Number(a.dx) || 0, dy: Number(a.dy) || 0 }; }
  _aj3dAplicar(x, y) { const a = this._aj3d(); return [(x - 50) * a.sx + 50 + a.dx, (y - 50) * a.sy + 50 + a.dy]; }
  _aj3dDesfazer(x, y) { const a = this._aj3d(); return [(x - 50 - a.dx) / a.sx + 50, (y - 50 - a.dy) / a.sy + 50]; }
  // chão (cm, z = altura) -> % da imagem 3D, já com o ajuste
  _p3d(x, y, z = 0) {
    const r = this._robo();
    if (!r?.cam || !Array.isArray(r.wh)) return null;
    const [px, py] = coHouseProjetar(r.cam, r.wh[0], r.wh[1])(x, y, z);
    return Number.isFinite(px) && Number.isFinite(py) ? this._aj3dAplicar((px / r.wh[0]) * 100, (py / r.wh[1]) * 100) : null;
  }

  // Cor do anel de LED: verde = tudo certo; amarelo = pausada/voltando; vermelho = travou/defeito
  _roboCorEstado() {
    const sit = this._roboSituacao() || "";
    if (/defeito|erro|trav|preso|sem conex|não encontrado|não existe/i.test(sit)) return "falha";
    if (/pausad|voltando/i.test(sit)) return "atencao";
    return "ok";
  }

  // Desenho da robô vista de cima (estilo ABIR X9: preta, arcos laranja, quadrado metálico; frente para cima). Raio 50.
  _roboDesenho(id) {
    const arco = (r, a1, a2) => { const p = (a) => [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)];
      const [x1, y1] = p(a1), [x2, y2] = p(a2); return `M${x1.toFixed(1)} ${y1.toFixed(1)}A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`; };
    // arcos laranja abertos na FRENTE (0° = para cima = para onde ela anda): a faixa livre marca a frente, junto com o sensor
    const arcos = [[41, 26, "#ff9800"], [37, 30, "#ffa726"], [33, 34, "#ff8f00"], [29, 39, "#ffb74d"], [25, 45, "#fb8c00"], [21, 52, "#ffa000"]]
      .map(([r, g, c]) => [r, g, 360 - g, c])
      .map(([r, a1, a2, c]) => `<path d="${arco(r, a1, a2)}" stroke="${c}"/>`).join("");
    return `<defs><linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6e6e6"/><stop offset=".5" stop-color="#8a8a8a"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient></defs>
      <circle class="rv-led" r="56"/><circle r="50" fill="#121212" stroke="#2c2c2c" stroke-width="3"/>
      <g fill="none" stroke-width="2.2" stroke-linecap="round" opacity=".95">${arcos}</g>
      <rect x="-12" y="-33" width="24" height="9" rx="4.5" fill="#1d1d1d" stroke="#555" stroke-width="1"/>
      <rect x="-11" y="-11" width="22" height="22" rx="5" fill="url(#${id}m)" stroke="#222" stroke-width="1.2"/>`;
  }

  // Direção em que a robô anda (graus, 0 = para cima na tela), pelos dois últimos pontos diferentes do caminho
  _roboRumo(para) {
    const c = this._roboVivo?.caminho || [];
    for (let i = c.length - 1; i > 0; i--) {
      const a = c[i - 1], b = c[i];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 15) continue;
      const pa = para(a), pb = para(b);
      if (!pa || !pb) return null;
      return (Math.atan2(pb[0] - pa[0], -(pb[1] - pa[1])) * 180) / Math.PI;
    }
    return null;
  }

  // Caminho (coordenadas do robô) no chão, sem pontos demais
  _roboRotaChao() {
    const c = this._roboVivo?.caminho || [];
    const passo = Math.max(1, Math.ceil(c.length / 2500));
    const out = [];
    for (let i = 0; i < c.length; i += passo) { const q = this._roboParaChao(Number(c[i][0]), Number(c[i][1])); if (q) out.push(q); }
    // a linha termina onde a robô está desenhada: tira os pontos que ela ainda não "andou" na tela
    const A = this._rvA;
    if (A?.pos && A.T != null && A.trilha?.length) {
      const frente = A.trilha.filter((e) => e.t > A.T).length;
      if (frente && passo === 1) out.splice(Math.max(0, out.length - frente));
      out.push(A.pos);
    }
    return out;
  }

  _roboRota3dPts() {
    const r = this._robo();
    return this._roboRotaChao().map((q) => this._p3d(q[0], q[1], 0)).filter(Boolean).map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
  }

  _roboRota3dHtml() {
    if (!this._roboRota || !this._roboVivo?.caminho?.length) return "";
    // limpando cômodos (1.0.6): a linha só no chão deles (atrás da parede, o chão que aparece é o do cômodo da frente)
    const ativ = this._roboComodosAtivos?.nomes || [], mc = ativ.length ? this._mascaraDosComodos(ativ) : "";
    return `<svg class="comodos rota3d" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"${mc ? ` style="-webkit-mask-image:url('${mc}');mask-image:url('${mc}')"` : ""}><polyline points="${this._roboRota3dPts()}"/></svg>`;
  }

  // Máscara do piso (0.13.0), gerada do .sh3d com a câmera do render: opaca onde o chão aparece
  _mascaraPisoUrl() {
    const m = this._natalNome(this._config.imagens?.mascara_piso), casa = this._cardConfig?.casa;
    // ?v= muda quando a máscara é gerada de novo (o nome do arquivo é sempre o mesmo e o navegador guardava a antiga)
    const v = this._config.imagens?.salvo_em || this._config.imagens?.mascara_versao || "";
    return m && casa ? `/co_house/arquivos/${encodeURIComponent(casa)}/imagens/${encodeURIComponent(m)}${v ? `?v=${encodeURIComponent(v)}` : ""}` : "";
  }

  // Máscara por cômodo (1.0.6): Mascara_Comodos.png tem o número de cada cômodo no vermelho (×10), pela câmera do render.
  // Devolve a máscara só do chão visível dos cômodos pedidos (data: URL), ou "" enquanto carrega / se não houver.
  _mascaraDosComodos(nomes) {
    const im = this._config.imagens || {}, lista = im.mascara_comodos_nomes, casa = this._cardConfig?.casa;
    if (!im.mascara_comodos || !Array.isArray(lista) || !casa || !nomes.length) return "";
    const v = im.salvo_em || im.mascara_versao || "", url = `/co_house/arquivos/${encodeURIComponent(casa)}/imagens/${encodeURIComponent(this._natalNome(im.mascara_comodos))}${v ? `?v=${encodeURIComponent(v)}` : ""}`;
    if (this._mcUrl !== url) { // carrega uma vez (e de novo quando a máscara é gerada de novo)
      this._mcUrl = url; this._mcDados = null; this._mcCache = {};
      const img = new Image();
      img.onload = () => { if (this._mcUrl !== url) return; const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext("2d"); g.drawImage(img, 0, 0); this._mcDados = { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
        this._ultimaAssinatura = null; this._render(); };
      img.src = url;
    }
    if (!this._mcDados) return "";
    const chave = [...nomes].sort().join("|");
    if (this._mcCache[chave] != null) return this._mcCache[chave];
    const idx = new Set(nomes.map((n) => lista.indexOf(n) + 1).filter((n) => n > 0));
    if (!idx.size) return (this._mcCache[chave] = "");
    const { w, h, d } = this._mcDados, c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"), out = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) if (d[4 * i + 3] && idx.has(Math.round(d[4 * i] / 10))) { out.data[4 * i] = out.data[4 * i + 1] = out.data[4 * i + 2] = 255; out.data[4 * i + 3] = 255; }
    g.putImageData(out, 0, 0);
    if (Object.keys(this._mcCache).length > 12) this._mcCache = {};
    return (this._mcCache[chave] = c.toDataURL("image/png"));
  }

  // Base do robô no chão (cm): a que o robô manda no mapa (automática); sem mapa, a marcada no editor
  _roboBaseChao() {
    const m = this._roboVivo?.mapa, r = this._robo();
    if (r?.base_origem !== "manual" && m && Array.isArray(m.base) && Array.isArray(m.origem)) { // automática (padrão): a base do mapa do robô
      const rx = (Number(m.base[0]) - Number(m.origem[0])) * 10, ry = (Number(m.base[1]) - Number(m.origem[1])) * 10;
      const q = this._roboParaChao(rx, ry);
      if (q && q.every(Number.isFinite)) return q;
    }
    return Array.isArray(r?.base_chao) ? r.base_chao : r ? this._roboChaoDe(Number(r.x), Number(r.y)) : null;
  }

  _roboVivoHtml() {
    if (!this._roboVivo) return "";
    let L = this._roboVivoLugar();
    const ok = !!(L?.pct && !L.naBase), r = this._robo(), A = this._rvA;
    if (ok && A?.pos) { const q = this._p3d(A.pos[0], A.pos[1], 10); if (q) L = { ...L, pct: q }; }
    const rumo = !ok ? null : A?.rumo3 != null ? A.rumo3 : this._roboRumo((p) => { const q = this._roboParaChao(p[0], p[1]); const v = q && this._p3d(q[0], q[1], 10); return v && [v[0] * r.wh[0], v[1] * r.wh[1]]; });
    const marca = (id) => `<div class="robo-vivo ${this._roboCorEstado()}"${ok ? "" : " hidden"} style="left:${ok ? L.pct[0].toFixed(2) : 0}%;top:${ok ? L.pct[1].toFixed(2) : 0}%;${ok && this._rvLarg3d(this._rvA?.pos || L.chao) ? `width:${this._rvLarg3d(this._rvA?.pos || L.chao).toFixed(3)}%` : ""}" title="${this._escapeHtml(this._roboSituacao() || "")}" aria-hidden="true">
        <svg viewBox="-60 -60 120 120"><g class="rv-g" transform="rotate(${(rumo ?? 0).toFixed(0)})">${this._roboDesenho(id)}</g></svg></div>`;
    return `<div class="rv-camada fantasma">${marca("rv3f")}</div><div class="rv-camada mascarada">${marca("rv3")}</div>`;
  }

  _roboVivoAtualizar() {
    const raiz = this.shadowRoot;
    if (!raiz) return;
    const L = this._roboVivoLugar(), vis = !!(L && !L.naBase);
    const els = [...raiz.querySelectorAll(".robo-vivo")];
    if (!els.length && vis && L.pct) { this._ultimaAssinatura = null; this._render(); return; } // o marcador ainda não existe: desenha uma vez
    const cor = this._roboCorEstado();
    for (const el of els) { el.hidden = !(vis && L.pct); el.className = `robo-vivo ${cor}`; }
    const g = raiz.querySelector(".p2d-vivo"), P = this._p2d();
    if (g) { g.setAttribute("class", `p2d-vivo ${cor}`); g.style.display = vis ? "" : "none"; }
    this._rvAlimentar(L, vis);
    if (this._roboRota) {
      const l3 = raiz.querySelector(".rota3d polyline");
      if (l3) l3.setAttribute("points", this._roboRota3dPts());
      const l2 = raiz.querySelector(".p2d-rota");
      if (l2 && P) l2.setAttribute("points", this._roboRotaChao().map((q) => P.T(q[0], q[1]).map((v) => v.toFixed(1)).join(",")).join(" "));
      if ((!l3 && this._roboVivo?.caminho?.length) || (P && !l2 && this._p2dAtiva() && this._roboVivo?.caminho?.length)) { this._ultimaAssinatura = null; this._render(); }
    }
  }

  _roboSituacao() { return coTextoRobo(this._hass?.states, this._robo()?.entidade); } // a mesma regra do editor

  _roboBateriaId() {
    const r = this._robo();
    return this._roboInfo?.bateria || r?.bateria || this._bateriaDoAparelho([r?.entidade, this._roboInfo?.entidade_origem]) || null;
  }

  // sensor de bateria do mesmo aparelho do robô (registro de entidades do HA), quando o Co-Vacuum não informa: o robô
  // ou a entidade de origem dele (ex.: a do LocalTuya). Guardado por aparelho para não varrer tudo a cada desenho.
  _bateriaDoAparelho(eids) {
    const ents = this._hass?.entities, st = this._hass?.states;
    if (!ents || !st) return null;
    const chave = eids.filter(Boolean).join("|");
    if (this._batCache?.chave === chave && (this._batCache.id === null || st[this._batCache.id])) return this._batCache.id;
    let id = null;
    for (const eid of eids.filter(Boolean)) {
      const dev = ents[eid]?.device_id; if (!dev) continue;
      id = Object.keys(ents).find((e) => e.startsWith("sensor.") && ents[e].device_id === dev && st[e]?.attributes?.device_class === "battery") || null;
      if (id) break;
    }
    this._batCache = { chave, id };
    return id;
  }

  _roboBateria() {
    const r = this._robo(), st = this._hass?.states?.[r?.entidade];
    // sem conexão com o robô, a última bateria guardada é velha: não mostra como se fosse de agora
    if (!st || st.state === "unavailable" || st.state === "unknown") return null;
    const v = st?.attributes?.battery_level ?? this._hass?.states?.[this._roboBateriaId()]?.state;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n) : null;
  }

  _roboCalib(r = this._robo()) {
    const ratio = this._imageRatio || this._numCfg("aspect_ratio", 2);
    const chave = JSON.stringify([r?.calib, r?.calib_chao, ratio, r?.cam, r?.wh]);
    if (this._roboCalibDe !== chave) {
      this._roboCalibDe = chave;
      let c = null;
      if (r?.cam && Array.isArray(r?.wh)) { // pelo chão de verdade (cm): a perspectiva do render não atrapalha longe da base
        // calib_chao: pontos já no chão (cm do Sweet Home), vindos do encaixe automático com o mapa do robô; têm prioridade sobre os pinos
        const auto = (Array.isArray(r.calib_chao) ? r.calib_chao : []).filter((p) => p && [p.x, p.y, p.rx, p.ry].every((v) => Number.isFinite(Number(v))))
          .map((p) => ({ px: Number(p.x), py: Number(p.y), rx: Number(p.rx), ry: Number(p.ry) }));
        const pts = auto.length >= 2 ? auto : (r.calib || []).filter((p) => Number.isFinite(Number(p.px)) && Number.isFinite(Number(p.py)))
          .map((p) => { const q = this._roboChaoDe(Number(p.px), Number(p.py)); return q && { px: q[0], py: q[1], rx: p.rx, ry: p.ry }; }).filter(Boolean);
        const cc = coHouseCalibrar(pts, 1);
        if (cc) c = { ...cc, porChao: true, chaoParaRobo: (x, y) => cc.paraRobo(x, y), paraRobo: (px, py) => { const q = this._roboChaoDe(px, py); return q ? cc.paraRobo(q[0], q[1]) : [NaN, NaN]; } };
      }
      this._roboCalibC = c || coHouseCalibrar(r?.calib, ratio);
    }
    return this._roboCalibC;
  }

  _roboPodeArea() {
    return !!this._roboCalib() && (!this._roboInfo || (this._roboInfo.recursos || []).includes("limpar_area"));
  }

  // O que ela está fazendo (0.16.9): o último cômodo/área que mandamos, enquanto a limpeza não acabou. Acabou (voltando,
  // na base, parada) depois de 90 s do envio = some o destaque no 3D e no 2D. Começou pelo app da marca = sem alvo.
  _roboAlvoExpira() {
    const st = this._hass?.states?.[this._robo()?.entidade]?.state, ativo = st === "cleaning" || st === "paused";
    for (const k of ["_roboAreaAtiva", "_roboComodosAtivos"]) {
      const a = this[k];
      if (a && Date.now() - a.t > 90000 && !ativo) this[k] = null;
    }
  }

  // Alvo guardado no Co-Vacuum (0.4.3+): refaz o destaque verde depois de recarregar a página ou em outro aparelho.
  // Devolve true se mudou o que está na tela.
  _rvSyncAlvo(alvo) {
    const antes = JSON.stringify([this._roboAreaAtiva?.t, this._roboComodosAtivos?.t]);
    if (!alvo) {
      // o HA diz que não há alvo: só apaga o que não acabou de ser mandado daqui (o aviso pode chegar antes do comando)
      for (const k of ["_roboAreaAtiva", "_roboComodosAtivos"]) if (this[k] && Date.now() - this[k].t > 10000) this[k] = null;
    } else {
      const t = Number(alvo.t) * 1000 || Date.now(), r = this._robo();
      if (alvo.tipo === "comodos" && Array.isArray(alvo.salas)) {
        const porId = Object.fromEntries(Object.entries(r?.salas || {}).map(([n, id]) => [Number(id), n]));
        const nomes = alvo.salas.map((id) => porId[Number(id)]).filter(Boolean);
        if (nomes.length && this._roboComodosAtivos?.t !== t) { this._roboComodosAtivos = { nomes, t }; this._roboAreaAtiva = null; }
      } else if (alvo.tipo === "area" && Array.isArray(alvo.zonas) && this._roboAreaAtiva?.t !== t) {
        const chaos = alvo.zonas.map((z) => [[z[0], z[1]], [z[2], z[1]], [z[2], z[3]], [z[0], z[3]]].map((q) => this._roboParaChao(q[0], q[1]))).filter((pl) => pl.every((q) => q && q.every(Number.isFinite)));
        if (chaos.length) { this._roboAreaAtiva = { chao: chaos[0], chaos, nome: alvo.nome || "", t }; this._roboComodosAtivos = null; }
      }
    }
    return antes !== JSON.stringify([this._roboAreaAtiva?.t, this._roboComodosAtivos?.t]);
  }

  _roboAlvoTexto() {
    this._roboAlvoExpira();
    if (this._roboComodosAtivos?.nomes?.length) { const n = this._roboComodosAtivos.nomes; return n.length > 2 ? `${n.length} cômodos` : n.join(" e "); }
    if (this._roboAreaAtiva) return this._roboAreaAtiva.nome ? `«${this._roboAreaAtiva.nome}»` : "área desenhada";
    return "";
  }

  _roboLimpando(sit = this._roboSituacao()) {
    return /limpando|iniciando|indo/i.test(sit || "");
  }

  _renderRobo() {
    const r = this._robo();
    if (!r) return "";
    this._roboCarregarInfo();
    const sit = this._roboSituacao(), bat = this._roboBateria();
    const cls = this._roboLimpando(sit) ? " limpa" : /defeito|erro|sem conex|não encontrado|não existe/i.test(sit) ? " falha" : "";
    let x = Number.isFinite(Number(r.x)) ? Number(r.x) : 50, y = Number.isFinite(Number(r.y)) ? Number(r.y) : 50;
    if (this._roboVivo?.mapa) { const b = this._roboBaseChao(), p = b && this._p3d(b[0], b[1], 10); if (p) [x, y] = p; } // base automática (do robô)
    const esc = Number(r.escala) > 0 ? Math.min(3, Math.max(0.5, Number(r.escala))) : 1;
    const nome = this._roboInfo?.nome || coNome(this._hass?.states?.[r.entidade], "", "Robô");
    const rot = `${nome}: ${sit}${bat != null ? `, bateria ${bat}%` : ""}`;
    // área enviada agora há pouco: fica marcada enquanto ele limpa (some quando para, ou em 20 min)
    const a = this._roboAreaAtiva;
    if (a && (Date.now() - a.t > 20 * 60000 || (Date.now() - a.t > 90000 && !this._roboLimpando(sit)))) this._roboAreaAtiva = null;
    const area = !this._roboAreaAtiva ? "" : this._roboAreaAtiva.chao ? this._p3dAreaAtiva()
      : `<div class="robo-area ativa" style="${this._roboRetEstilo(this._roboAreaAtiva)}" aria-hidden="true"></div>`;
    const desenho = !this._desenho ? "" : this._areaNoChao()
      ? (this._desenho.vista === "3d" ? `<div class="robo-desenho chao" aria-label="Desenhe a área na planta">${this._p3dDesenhoHtml()}</div>` : "")
      : `<div class="robo-desenho" aria-label="Desenhe a área: arraste na planta">
        ${this._desenho.ret ? `<div class="robo-area" style="${this._roboRetEstilo(this._desenho.ret)}"></div>` : ""}</div>`;
    return `${this._renderComodos()}${area ? `<div class="rv-camada mascarada area-camada">${area}</div>` : ""}${desenho}${this._roboRota3dHtml()}${this._roboVivoHtml()}<button class="robo-bt${cls}${this._roboAberto ? " aberto" : ""}" data-robo="1" style="left:${x}%;top:${y}%;--e:${esc}" title="${this._escapeHtml(rot)}" aria-label="${this._escapeHtml(rot)}">
        <ha-icon icon="mdi:robot-vacuum"></ha-icon>${bat != null ? `<span class="robo-bat">${bat}%</span>` : ""}</button>`;
  }

  // ---------------------------------------------------------------- Cômodos do Sweet Home (0.9.1)
  // robo.cam + robo.wh: câmera do render (para saber que ponto do CHÃO cada pixel mostra);
  // robo.comodos = [{ nome, pts: [[x%, y%]], chao: [[x cm, y cm]], sala? }] (sala = número do cômodo no robô)
  _roboChaoDe(px, py) {
    const r = this._robo(), cam = r?.cam, wh = r?.wh;
    if (!cam || !Array.isArray(wh)) return null;
    const [ux, uy] = this._aj3dDesfazer(px, py); // a imagem mostra o ponto já ajustado
    return coHouseChao(cam, wh[0], wh[1], (ux / 100) * wh[0], (uy / 100) * wh[1]);
  }

  _roboComodos() {
    const r = this._robo();
    const salvos = (Array.isArray(r?.comodos) ? r.comodos : []).filter((c) => c && c.nome && Array.isArray(c.pts) && c.pts.length >= 3);
    const sh = this._config.sh3d;
    // pts salvos pelo editor são da câmera crua: o ajuste do 3D entra aqui
    if (salvos.length || !sh?.comodos?.length || !r?.cam || !Array.isArray(r.wh)) return salvos.map((c) => ({ ...c, pts: c.pts.map((p) => this._aj3dAplicar(Number(p[0]), Number(p[1]))), sala: this._p2dSala(c.nome) ?? c.sala }));
    return sh.comodos.filter((c) => c.pontos?.length >= 3).map((c) => ({ nome: c.nome, chao: c.pontos,
      pts: c.pontos.map((q) => this._p3d(q[0], q[1], 0) || [0, 0]), sala: this._p2dSala(c.nome) }));
  }

  _roboPodeComodo() {
    const lista = this._roboComodos();
    if (!lista.length) return false;
    const rec = this._roboInfo?.recursos || [];
    const porNumero = lista.some((c) => Number.isFinite(Number(c.sala))) && (!this._roboInfo || rec.includes("limpar_comodo"));
    return porNumero || this._roboPodeArea();
  }

  _renderComodos() {
    const ativos = this._roboComodosAtivos;
    const sit = this._roboSituacao();
    if (ativos && (Date.now() - ativos.t > 40 * 60000 || (Date.now() - ativos.t > 90000 && !this._roboLimpando(sit)))) this._roboComodosAtivos = null;
    if (!this._modoCom && !this._roboComodosAtivos) return "";
    const escolher3d = !!this._modoCom && !this._roboVer2d; // cômodos: na perspectiva, o chão brilha (máscara do piso)
    const sel = escolher3d ? this._modoCom.sel || [] : [], ativ = this._roboComodosAtivos?.nomes || [];
    const lista = this._roboComodos().filter((c) => escolher3d || ativ.includes(c.nome));
    // o chão sem móveis e paredes vem da máscara do piso (Sweet Home), aplicada no .comodos
    const pol = lista.map((c) => `<polygon class="com${sel.includes(c.nome) ? " sel" : ""}${ativ.includes(c.nome) ? " ativa" : ""}" data-com="${this._escapeHtml(c.nome)}"
        points="${c.pts.map((p) => `${Number(p[0]).toFixed(2)},${Number(p[1]).toFixed(2)}`).join(" ")}"><title>${this._escapeHtml(c.nome)}</title></polygon>`).join("");
    // nome no centro da ÁREA do cômodo (não na média dos cantos: num cômodo em L ela cai na borda), quebrando em
    // duas linhas quando o cômodo é estreito (banheiros lado a lado não se sobrepõem)
    const rot = escolher3d ? lista.map((c) => {
      const [cx, cy] = coCentroPoligono(c.pts), xs = c.pts.map((p) => Number(p[0]));
      const larg = Math.max(4, (Math.max(...xs) - Math.min(...xs)) * 0.92);
      return `<span class="com-rot${sel.includes(c.nome) ? " sel" : ""}" style="left:${cx}%;top:${cy}%;max-width:${larg.toFixed(1)}%">${this._escapeHtml(c.nome)}</span>`;
    }).join("") : "";
    // a borda do cômodo escolhido/limpando fica por cima, SEM a máscara do piso: o brilho mostra só o chão livre
    // (a cama cobre quase todo o quarto), a borda mostra o cômodo inteiro
    // 1.0.6: limpando (sem escolher) com a máscara por cômodo = o verde só no chão daquele cômodo, sem a borda inteira
    const mc = !escolher3d && ativ.length ? this._mascaraDosComodos(ativ) : "";
    const estMc = mc ? ` style="-webkit-mask-image:url('${mc}');mask-image:url('${mc}')"` : "";
    const borda = lista.filter((c) => sel.includes(c.nome) || (ativ.includes(c.nome) && !mc)).map((c) => `<polygon points="${c.pts.map((p) => `${Number(p[0]).toFixed(2)},${Number(p[1]).toFixed(2)}`).join(" ")}"/>`).join("");
    return `<svg class="comodos${escolher3d ? " escolher" : ""}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="${escolher3d ? "false" : "true"}"${estMc}>${pol}</svg>${borda ? `<svg class="com-borda" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${borda}</svg>` : ""}${rot}`;
  }

  _renderComodosBarra() {
    if (!this._modoCom) return "";
    const sel = this._modoCom.sel || [];
    const nomes = sel.length > 2 ? `${sel.length} cômodos` : sel.join(" e ");
    return `<div class="robo-barra" role="toolbar" aria-label="Limpar cômodos">
        <span class="rb-dica">${sel.length ? `Escolhido: <b>${this._escapeHtml(nomes)}</b>. Toque em outros para juntar.` : "Toque no piso dos cômodos que você quer limpar."}</span>
        ${sel.length ? `<button class="rb-b pri" data-rb="com-enviar">Limpar ${this._escapeHtml(nomes)}</button>` : ""}
        <button class="rb-b" data-rb="com-cancelar">Cancelar</button>
        ${this._roboMsg ? `<span role="status" class="rb-msg${this._roboMsg.erro ? " erro" : ""}">${this._escapeHtml(this._roboMsg.texto)}</span>` : ""}</div>`;
  }

  _cssComodos() {
    if (!this._roboComodos().length) return "";
    return `
        .comodos { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 44; pointer-events: none; overflow: visible; }
        .comodos.escolher { pointer-events: auto; }
        .comodos polygon { fill: rgba(79,195,247,.06); stroke: rgba(79,195,247,.55); stroke-width: 1.5px; vector-effect: non-scaling-stroke;
          transition: fill .18s ease, stroke .18s ease, filter .18s ease; }
        .comodos.escolher polygon { cursor: pointer; }
        .comodos.escolher polygon { fill: transparent; stroke: transparent; }
        .comodos.escolher polygon:hover { fill: rgba(102,187,106,.26); stroke: rgba(165,214,167,.85); filter: drop-shadow(0 0 6px rgba(102,187,106,.8)); }
        .comodos polygon.sel, .comodos.escolher polygon.sel:hover { fill: rgba(102,187,106,.42); stroke: #a5d6a7; filter: drop-shadow(0 0 7px rgba(102,187,106,.9)); animation: comPulsa 1.8s ease-in-out infinite; }
        .comodos polygon.ativa { fill: rgba(102,187,106,.20); stroke: #66bb6a; animation: comPulsa 1.8s ease-in-out infinite; }
        @keyframes comPulsa { 50% { fill: rgba(102,187,106,.6); } }
        .com-rot { position: absolute; z-index: 46; transform: translate(-50%, -50%); pointer-events: none; padding: 2px 7px; border-radius: 999px;
          background: rgba(0,0,0,.55); color: #fff; font: 600 12px/1.3 system-ui, sans-serif; white-space: nowrap; text-shadow: 0 1px 2px #000; }
        .com-rot.sel { background: rgba(46,125,50,.85); }
        .com-rot { white-space: normal; text-align: center; width: max-content; overflow-wrap: normal; word-break: keep-all; hyphens: none; line-height: 1.15; } .com-rot.esc { opacity: 0; } /* quebra só entre palavras (nunca letra por letra) */
        .com-borda { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 45; pointer-events: none; overflow: visible; }
        .com-borda polygon { fill: none; stroke: #a5d6a7; stroke-width: 2px; vector-effect: non-scaling-stroke; stroke-linejoin: round;
          filter: drop-shadow(0 0 3px rgba(102,187,106,.9)); }
        @media (prefers-reduced-motion: reduce) { .comodos polygon, .robo-bt, .robo-area { animation: none !important; transition: none !important; } }`;
  }

  async _roboLimparComodos(nomes) {
    const r = this._robo(), lista = this._roboComodos().filter((c) => nomes.includes(c.nome));
    if (!r || !lista.length) return;
    const rec = this._roboInfo?.recursos || [];
    const todosComNumero = lista.every((c) => Number.isFinite(Number(c.sala)));
    try {
      if (todosComNumero && (!this._roboInfo || rec.includes("limpar_comodo"))) {
        await this._hass.callService("co_vacuum", "clean_room", { entity_id: r.entidade, rooms: lista.map((c) => Number(c.sala)) });
      } else {
        // sem número do robô: o piso do Sweet Home vira área (retângulo que cobre o cômodo no mapa do robô)
        const zonas = lista.slice(0, 5).map((c) => this._roboZonaPontos(c)).filter(Boolean);
        if (!zonas.length) throw new Error("Calibre o robô (ou informe o número dos cômodos) no editor da planta.");
        await this._hass.callService("co_vacuum", "clean_zone", { entity_id: r.entidade, zones: zonas });
      }
      this._roboComodosAtivos = { nomes: lista.map((c) => c.nome), t: Date.now() }; this._roboAreaAtiva = null;
      this._modoCom = this._modoCom?.noPainel && this._roboAberto ? { sel: [], noPainel: true } : null;
      this._roboAviso(`${lista.length > 1 ? `${lista.length} cômodos enviados` : `«${lista[0].nome}» enviado`}. Se ele não sair (estava voltando à base), mande de novo quando ele chegar.`);
    } catch (e) {
      this._roboAviso(coHouseErroTexto(e, "Não deu para mandar o cômodo.", "co_vacuum"), true);
    }
    this._ultimaAssinatura = null;
    this._render();
  }

  // Piso de um cômodo → retângulo no mapa do robô (pelo chão do Sweet Home quando há câmera; senão pela imagem)
  _roboZonaPontos(c) {
    const cal = this._roboCalib();
    if (!cal) return null;
    const pts = cal.porChao && Array.isArray(c.chao) && c.chao.length ? c.chao.map((q) => cal.chaoParaRobo(q[0], q[1])) : c.pts.map((p) => cal.paraRobo(p[0], p[1]));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => Math.round(v));
  }

  _roboRetEstilo(q) {
    const x1 = Math.min(q.x1, q.x2), x2 = Math.max(q.x1, q.x2), y1 = Math.min(q.y1, q.y2), y2 = Math.max(q.y1, q.y2);
    return `left:${x1}%;top:${y1}%;width:${x2 - x1}%;height:${y2 - y1}%`;
  }

  // Barra "Limpar área" (uma só): na planta 2D, retângulo ou linhas; sem a 2D, retângulo sobre a imagem
  _renderAreaBarra() {
    const d = this._desenho, p2d = !!this._p2d(), ferr = d.ferramenta || "ret";
    const forma = p2d ? this._p2dForma() : null, partes = forma ? this._p2dZonas(forma).length : 0;
    const pronto = p2d ? partes > 0 : !!(d.ret && Math.abs(d.ret.x2 - d.ret.x1) > 0.4 && Math.abs(d.ret.y2 - d.ret.y1) > 0.4);
    const dica = !p2d ? (pronto ? "Área marcada. Ajuste desenhando de novo, ou:" : "Arraste o dedo (ou o mouse) na planta para marcar a área.")
      : forma ? `Área marcada${partes > 1 ? ` (o robô faz em ${partes} partes)` : ""}.`
      : ferr === "ret" ? "Arraste na planta para marcar o retângulo." : d.pts?.length ? "Toque no próximo canto. Toque no ponto amarelo (o primeiro) para fechar." : "Toque nos cantos da área, um por um (ex.: um L).";
    const ferramentas = !p2d ? "" : `<span class="rb-ferr"><button data-rb="ferr" data-v="ret" class="${ferr === "ret" ? "on" : ""}" aria-pressed="${ferr === "ret"}">▭ Retângulo</button><button data-rb="ferr" data-v="lapis" class="${ferr === "lapis" ? "on" : ""}" aria-pressed="${ferr === "lapis"}">✎ Linhas</button></span>
        ${ferr === "lapis" && !d.fechado ? `<label class="rb-chk"><input type="checkbox" data-rb-chk="livre" ${d.livre ? "" : "checked"}>Cantos retos</label>
          ${d.pts?.length ? `<button class="rb-b" data-rb="ponto-desfazer">↶ Ponto</button>` : ""}${d.pts?.length >= 3 ? `<button class="rb-b" data-rb="fechar-forma">Fechar</button>` : ""}` : ""}`;
    return `<div class="robo-barra" role="toolbar" aria-label="Limpar área">
        ${ferramentas}
        <span class="rb-dica">${dica}</span>
        ${pronto && d.salvando ? `<input class="rb-nome" maxlength="40" placeholder="Nome (ex.: Frente do sofá)" value="${this._escapeHtml(d.nome || "")}"><button class="rb-b" data-rb="salvar-ok">Guardar</button>` : ""}
        ${pronto && !d.salvando ? `<button class="rb-b pri" data-rb="enviar">Limpar esta área</button>${this._hass?.user?.is_admin ? `<button class="rb-b" data-rb="salvar">Guardar com nome</button>` : ""}` : ""}
        <button class="rb-b" data-rb="cancelar">Cancelar</button>
        ${this._roboMsg ? `<span role="status" class="rb-msg${this._roboMsg.erro ? " erro" : ""}">${this._escapeHtml(this._roboMsg.texto)}</span>` : ""}</div>`;
  }

  // Painel do robô (fica por cima da planta, sem escala) e a barra do desenho
  _renderRoboFolha() {
    const r = this._robo();
    if (!r) return "";
    if (this._modoCom && !this._modoCom.noPainel) return this._renderComodosBarra();
    if (this._desenho) return this._renderAreaBarra();
    if (!this._roboAberto) return "";
    const sit = this._roboSituacao(), bat = this._roboBateria();
    const nome = this._roboInfo?.nome || coNome(this._hass?.states?.[r.entidade], "", "Robô");
    const podeArea = this._roboPodeArea(), podeCom = this._roboPodeComodo();
    const areas = podeArea ? (Array.isArray(r.areas) ? r.areas : []).filter((a) => a && a.id) : [];
    const st = this._hass?.states?.[r.entidade]?.state;
    // uma ação principal que muda com o estado (0.16): limpando/voltando = Pausar; pausado = Continuar; senão Iniciar
    // o botão diz o que faz: limpando = Pausar; pausada = Continuar (o que estava fazendo); senão = a casa toda
    const pri = st === "cleaning" || st === "returning" ? ["pausar", "mdi:pause", "Pausar"] : st === "paused" ? ["iniciar", "mdi:play", "Continuar"] : ["iniciar", "mdi:home-floor-a", "Limpar a casa toda"];
    const alvo = this._roboAlvoTexto();
    const sel = this._modoCom?.sel || [];
    const nomesSel = sel.length > 2 ? `${sel.length} cômodos` : sel.join(" e ");
    const msg = this._roboMsg ? `<div class="rb-msg${this._roboMsg.erro ? " erro" : ""}" role="status">${this._escapeHtml(this._roboMsg.texto)}</div>` : "";
    const menu = this._roboMenu ? `<div class="rb-menu" role="menu">
        <button class="rb-mi" role="menuitem" data-rb="localizar"><ha-icon icon="mdi:map-marker-radius"></ha-icon>Localizar (apitar)</button>
        ${this._roboVivo?.caminho?.length ? `<button class="rb-mi" role="menuitem" data-rb="rota"><ha-icon icon="mdi:map-marker-path"></ha-icon>${this._roboRota ? "Esconder a rota" : "Ver a rota"}</button>` : ""}
        ${this._p2d() ? `<button class="rb-mi" role="menuitem" data-rb="ver2d"><ha-icon icon="${this._roboVer2d ? "mdi:cube-outline" : "mdi:floor-plan"}"></ha-icon>${this._roboVer2d ? "Ver na planta" : "Ver de cima (2D)"}</button>` : ""}
      </div>` : "";
    const chips = [
      ...sel.map((n) => `<button class="rb-ch on" data-rb="com-tirar" data-c="${this._escapeHtml(n)}" aria-label="Tirar ${this._escapeHtml(n)}" title="${this._escapeHtml(n)}"><span class="rb-t">${this._escapeHtml(n)}</span><ha-icon icon="mdi:close"></ha-icon></button>`),
      ...areas.map((a) => `<span class="rb-chip"><button data-rb="area" data-id="${this._escapeHtml(a.id)}" title="${this._escapeHtml(a.nome || "Área")}"><ha-icon icon="mdi:vector-square"></ha-icon><span class="rb-t">${this._escapeHtml(a.nome || "Área")}</span></button>${this._hass?.user?.is_admin ? `<button class="rb-del" data-rb="area-apagar" data-id="${this._escapeHtml(a.id)}" aria-label="Apagar ${this._escapeHtml(a.nome || "área")}"><ha-icon icon="mdi:close"></ha-icon></button>` : ""}</span>`),
    ].join("");
    const aba = this._modoCom ? "comodos" : this._roboAba === "area" && podeArea ? "area" : "casa";
    const limpando = st === "cleaning" || st === "paused" || st === "returning";
    const abas = podeCom || podeArea ? `<div class="rb-abas" role="tablist">${[["casa", "mdi:home-outline", "Casa toda", true], ["comodos", "mdi:floor-plan", "Cômodos", podeCom], ["area", "mdi:vector-square", "Área", podeArea]]
      .filter((x) => x[3]).map(([k, ic, t]) => `<button class="rb-aba${aba === k ? " on" : ""}" role="tab" aria-selected="${aba === k}" data-rb="aba" data-v="${k}"><ha-icon icon="${ic}"></ha-icon><span>${t}</span></button>`).join("")}</div>` : "";
    const todos = podeCom ? this._roboComodos().map((c) => c.nome) : [];
    const corpoAba = aba === "comodos" ? `<div class="rb-sec"><div class="rb-tit2"><span>Toque na planta ou aqui</span>${sel.length ? `<button class="rb-lnk" data-rb="com-limpar">Limpar seleção</button>` : ""}</div>
        <div class="rb-chips">${todos.map((n) => `<button class="rb-ch${sel.includes(n) ? " on" : ""}" data-rb="com-tog" data-c="${this._escapeHtml(n)}" aria-pressed="${sel.includes(n)}"><span class="rb-t">${this._escapeHtml(n)}</span></button>`).join("")}</div></div>`
      : aba === "area" ? `<div class="rb-sec"><div class="rb-tit2"><span>Áreas guardadas</span></div>${chips ? `<div class="rb-chips">${chips}</div>` : ""}
        ${areas.length ? "" : `<span class="rb-dica">Desenhe na vista de cima e guarde com um nome para usar depois.</span>`}</div>` : "";
    const info = limpando ? `<div class="rb-info"><div><small>Limpando</small><b>${this._escapeHtml(alvo || "a casa")}</b></div><div><small>Bateria</small><b>${bat != null ? `${bat}%` : "—"}</b></div>
        <div class="rb-info-bts">${this._roboVivo?.caminho?.length ? `<button class="rb-ch${this._roboRota ? " on" : ""}" data-rb="rota"><ha-icon icon="mdi:map-marker-path"></ha-icon>${this._roboRota ? "Esconder a rota" : "Ver a rota"}</button>` : ""}
          ${this._p2d() ? `<button class="rb-ch${this._roboVer2d ? " on" : ""}" data-rb="ver2d"><ha-icon icon="${this._roboVer2d ? "mdi:cube-outline" : "mdi:floor-plan"}"></ha-icon>${this._roboVer2d ? "Ver na planta" : "Ver de cima"}</button>` : ""}</div></div>` : "";
    return `<div class="robo-folha ao-lado" role="dialog" aria-label="${this._escapeHtml(nome)}">
        <div class="rb-topo"><ha-icon icon="mdi:robot-vacuum"></ha-icon><div><b title="${this._escapeHtml(nome)}">${this._escapeHtml(nome)}</b>
          <small>${this._escapeHtml(sit)}${alvo && (st === "cleaning" || st === "paused") ? ` · <b>${this._escapeHtml(alvo)}</b>` : ""}${bat != null ? ` · ${bat}%` : ""}</small></div>
          <button class="rb-x" data-rb="menu" aria-label="Mais ações" aria-expanded="${!!this._roboMenu}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
          <button class="rb-x" data-rb="fechar" aria-label="Fechar"><ha-icon icon="mdi:close"></ha-icon></button></div>
        ${menu}${msg}
        <div class="rb-acao">
          <button class="rb-b${(aba !== "casa" && pri[0] === "iniciar" && st !== "paused") ? "" : " pri"}" data-rb="${pri[0]}"><ha-icon icon="${pri[1]}"></ha-icon><span>${pri[2]}</span></button>
          <button class="rb-b ic" data-rb="voltar" aria-label="Voltar à base" title="Voltar à base" ${st === "docked" ? "disabled" : ""}><ha-icon icon="mdi:home-import-outline"></ha-icon></button>
        </div>
        ${info}${limpando ? "" : abas + corpoAba}
        ${limpando ? "" : this._roboSecaoComo()}
        ${aba === "comodos" && sel.length && !limpando ? `<div class="rb-rodape"><button class="rb-b pri larga" data-rb="com-enviar"><ha-icon icon="mdi:broom"></ha-icon><span>Limpar ${this._escapeHtml(nomesSel)}</span></button></div>` : ""}
        ${aba === "area" && podeArea && !limpando ? `<div class="rb-rodape"><button class="rb-b pri larga" data-rb="desenhar"><ha-icon icon="mdi:selection-drag"></ha-icon><span>Desenhar área</span></button></div>` : ""}
      </div>`;
  }

  // Ajustes guardados no robô para um cômodo (vêm no mapa: Co-Vacuum 0.3.1+). Escala 0–3 (igual aos ajustes gerais).
  _roboAjustesDe(nome) {
    const id = this._p2dSala(nome), cs = this._roboVivo?.mapa?.comodos || [];
    const c = id != null ? cs.find((x) => Number(x.id) === id) : null;
    return c?.ajustes ? { id, ...c.ajustes, ...(this._roboAjPend?.[id] || {}) } : null;
  }

  _roboAjTexto(a) {
    if (!a) return "";
    const P = ["sem aspirar", "suave", "normal", "forte"], A = ["sem água", "pouca água", "água média", "muita água"];
    return `${a.passadas || 1}× · ${P[a.succao] ?? a.succao} · ${A[a.agua] ?? a.agua}${a.pano_y ? " · Y" : ""}`;
  }

  async _roboAjustar(campo, valor) {
    const r = this._robo(), sel = this._modoCom?.sel || [];
    const ids = sel.map((n) => this._p2dSala(n)).filter((n) => n != null);
    if (!r || !ids.length) return;
    const chave = { succao: "suction", agua: "water", passadas: "times", pano_y: "y_mop" }[campo];
    this._roboAjPend = this._roboAjPend || {};
    for (const id of ids) this._roboAjPend[id] = { ...(this._roboAjPend[id] || {}), [campo]: valor }; // mostra já; o mapa confirma
    this._render();
    try {
      await this._hass.callService("co_vacuum", "set_room", { entity_id: r.entidade, rooms: ids, [chave]: valor });
      this._roboAviso("Ajuste enviado ao robô.");
    } catch (e) {
      for (const id of ids) delete this._roboAjPend[id]?.[campo];
      this._roboAviso(coHouseErroTexto(e, "O robô não aceitou o ajuste.", "co_vacuum"), true);
    }
    this._render();
  }

  // Painel: "Como" (0.16). Um conjunto só: com cômodo escolhido (e ajustes no mapa), edita o que está guardado no robô
  // para ele; senão, o geral. À vista: Modo e Potência (+ Água só se o modo usa pano). O resto em "Mais ajustes".
  // protótipo: bloco "Como" do painelRobo (linhas .ln com .sg; "Mais ajustes" com chaves .sw)
  _roboSecaoComo(aba = "") {
    const r = this._robo(), st = this._hass?.states?.[r?.entidade];
    if (!st) return "";
    const resumo = [];
    const seg = (itens) => { const on = itens.find((x) => x[3]); if (on) resumo.push(on[2]); return `<div class="sg${itens.some((x) => String(x[2]).length > 11) ? " sg-longo" : ""}">${itens.map(([rb, attrs, txt, ligado]) => `<button data-rb="${rb}" ${attrs} class="${ligado ? "on" : ""}" aria-pressed="${!!ligado}">${this._escapeHtml(txt)}</button>`).join("")}</div>`; };
    const linha = (rot, conteudo) => `<div class="ln"><small>${this._escapeHtml(rot === "Água do pano" ? "Água" : rot)}</small>${conteudo}</div>`;
    const ops = (this._roboInfo?.opcoes || []).filter((o) => this._hass.states[o.entidade] && this._hass.states[o.entidade].state !== "unavailable");
    const op = (cod) => ops.find((o) => o.codigo === cod);
    const est = (o) => o && this._hass.states[o.entidade];
    this._roboOpIds = ops.length ? ops.map((o) => o.entidade) : null;
    // modo: usa pano?
    const mo = op("work_mode"), smo = est(mo);
    // "Somente Varrer", "Só aspirar", "Sweep only": sem pano. Nome sem palavra conhecida (ex.: "Auto"): mostra a água
    const usaPano = !smo || /pano|mop|esfreg/i.test(smo.state || "") || !/varr|aspir|sweep|vacu/i.test(smo.state || "");
    const sel = this._modoCom?.sel || [];
    const ajs = sel.map((n) => this._roboAjustesDe(n)).filter(Boolean);
    const porComodo = ajs.length && ajs.length === sel.length;
    this._pvComoPorComodo = "";
    const visiveis = [];
    if (smo) visiveis.push(linha("Modo", seg((smo.attributes.options || []).map((v) => ["op-sel", `data-ent="${this._escapeHtml(mo.entidade)}" data-v="${this._escapeHtml(v)}"`, v, v === smo.state]))));
    if (porComodo) {
      const igual = (k) => (ajs.every((a) => a[k] === ajs[0][k]) ? ajs[0][k] : null);
      const aj = (campo, lista) => seg(lista.map(([v, txt]) => ["aj", `data-c="${campo}" data-v="${v}"`, txt, igual(campo) === v]));
      this._pvComoPorComodo = sel.length > 1 ? "esses cômodos" : sel[0];
      visiveis.push(linha("Potência", aj("succao", [...(igual("succao") === 0 ? [[0, "Desligada"]] : []), [1, "Suave"], [2, "Normal"], [3, "Forte"]])));
      if (usaPano) visiveis.push(linha("Água do pano", aj("agua", [[1, "Pouca"], [2, "Média"], [3, "Muita"]])));
      visiveis.push(linha("Passadas", aj("passadas", [[1, "1×"], [2, "2×"], [3, "3×"]])));
    } else if (ops.length) {
      const po = op("suction"), spo = est(po);
      if (spo) visiveis.push(linha("Potência", seg((spo.attributes.options || []).filter((v) => !/^desligada$/i.test(v) || v === spo.state).map((v) => ["op-sel", `data-ent="${this._escapeHtml(po.entidade)}" data-v="${this._escapeHtml(v)}"`, v, v === spo.state]))));
      const ag = op("cistern"), sag = est(ag);
      if (sag && usaPano) visiveis.push(linha("Água do pano", seg((sag.attributes.options || []).filter((v) => !/^sem água$/i.test(v) || v === sag.state).map((v) => ["op-sel", `data-ent="${this._escapeHtml(ag.entidade)}" data-v="${this._escapeHtml(v)}"`, v, v === sag.state]))));
      const pa = op("passadas"), spa = est(pa);
      if (spa) visiveis.push(linha("Passadas", seg((spa.attributes.options || []).map((v) => ["op-sel", `data-ent="${this._escapeHtml(pa.entidade)}" data-v="${this._escapeHtml(v)}"`, v, v === spa.state]))));
    } else {
      // sem Co-Vacuum 0.3: potência do aspirador (fan_speed) e água do mesmo aparelho, se houver
      const NOMES = { closed: "Desligada", off: "Desligada", gentle: "Suave", quiet: "Silenciosa", low: "Suave", normal: "Normal", standard: "Normal", medium: "Normal", strong: "Forte", high: "Forte", turbo: "Turbo", max: "Máxima" };
      const lista = Array.isArray(st.attributes?.fan_speed_list) ? st.attributes.fan_speed_list : [];
      if (lista.length) visiveis.push(linha("Potência", seg(lista.map((v) => ["op-asp", `data-v="${this._escapeHtml(v)}"`, NOMES[String(v).toLowerCase()] || v, v === st.attributes.fan_speed]))));
      const dev = this._hass.entities?.[r.entidade]?.device_id;
      const aguaEnt = dev ? Object.values(this._hass.entities || {}).find((e) => e.device_id === dev && e.entity_id.startsWith("select.")
        && (/water|agua|água|mop|pano|cistern/i.test(e.entity_id))) : null;
      const sa = aguaEnt && this._hass.states[aguaEnt.entity_id];
      this._roboAguaId = aguaEnt?.entity_id || null;
      const AGUA = { low: "Pouca", middle: "Média", medium: "Média", high: "Muita", off: "Sem água", closed: "Sem água" };
      if (sa?.attributes?.options?.length) visiveis.push(linha("Água do pano", seg(sa.attributes.options.map((v) => ["op-agua", `data-ent="${this._escapeHtml(aguaEnt.entity_id)}" data-v="${this._escapeHtml(v)}"`, AGUA[String(v).toLowerCase()] || v, v === sa.state]))));
    }
    // 1.0.6 (D): no dia a dia só o essencial (modo, potência, água). O resto (pano em Y, tapete, recarga, cronograma,
    // peças…) fica na página do robô no HA: "Ajustes do robô" abre lá, sem copiar nada (as entidades são do Co-Vacuum).
    this._pvComoTxt = resumo.slice(0, 2).join(" · ") + (resumo[2] ? ` · água: ${String(resumo[2]).toLowerCase()}` : "");
    const ajustes = `<button class="mais" data-rb="ajustes-robo" style="width:100%;font:inherit;color:inherit;background:none;border:0;border-top:1px solid rgba(255,255,255,.08);text-align:left"><span>Ajustes do robô <small style="color:var(--co-texto-3)">· cronograma, pano, peças</small></span>${this._pvIc("chevron-right")}</button>`;
    if (!visiveis.length) return ajustes;
    return `<div class="blo" style="border-top:1px solid rgba(255,255,255,.08);padding-top:12px"><div class="tit">Como ${this._pvComoPorComodo ? `<a>Guardado para ${this._escapeHtml(this._pvComoPorComodo)}</a>` : ""}</div>${visiveis.join("")}</div>
      ${ajustes}`;
  }

  _cssRobo() {
    if (!this._robo()) return "";
    return `
        /* Robô (0.9.0) */
        .floorplan-scene { container-type: inline-size; } /* ícones do robô proporcionais à planta (cqw); só em casa com robô */
        .robo-bt { position: absolute; z-index: 38; transform: translate(-50%, -50%); display: grid; place-items: center; --tam: clamp(20px, 2.3cqw, 40px); width: calc(var(--tam) * var(--e, 1)); height: calc(var(--tam) * var(--e, 1)); padding: 0;
          border-radius: 50%; border: 2px solid rgba(255,255,255,.85); background: rgba(20,22,26,.78); color: #fff; cursor: pointer;
          box-shadow: 0 2px 8px rgba(0,0,0,.55); -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
        .robo-bt ha-icon { --mdc-icon-size: calc(var(--tam) * .6 * var(--e, 1)); }
        .robo-bt.limpa { border-color: #4caf50; color: #b9f6ca; animation: roboPulsa 1.6s ease-in-out infinite; }
        .robo-bt.falha { border-color: #ef5350; color: #ffcdd2; }
        .robo-bt.aberto { outline: 3px solid rgba(3,169,244,.7); outline-offset: 2px; }
        .robo-bat { position: absolute; bottom: calc(var(--tam, 40px) * -.38 * var(--e, 1)); left: 50%; transform: translateX(-50%); font: 700 clamp(8px, .62cqw, 10px)/1 system-ui, sans-serif; color: #fff;
          text-shadow: 0 1px 2px #000, 0 0 4px #000; white-space: nowrap; }
        @keyframes roboPulsa { 50% { box-shadow: 0 0 0 7px rgba(76,175,80,.25), 0 2px 8px rgba(0,0,0,.55); } }
        .robo-vivo { position: absolute; z-index: 37; transform: translate(-50%, -50%); width: 2%; height: auto; aspect-ratio: 1; pointer-events: none;
          filter: drop-shadow(0 2px 4px rgba(0,0,0,.6)); will-change: left, top; --led: #4caf50; }
        .robo-vivo[hidden] { display: none; }
        .rv-camada.fantasma .robo-vivo { pointer-events: auto; cursor: pointer; } /* tocar: mostra/esconde a rota */
        .rb-sec { display: grid; gap: 6px; margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,.12); }
        .rb-sec > small, .rb-op > small { opacity: .75; font-size: 12px; }
        .rb-op { display: grid; gap: 4px; }
        .rb-seg { display: flex; flex-wrap: wrap; gap: 4px; }
        .rb-seg button { flex: 1 1 auto; min-height: 36px; padding: 6px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,.18);
          background: rgba(255,255,255,.06); color: inherit; font: inherit; font-size: 13px; cursor: pointer; }
        .rb-seg button.on { background: rgba(3,169,244,.28); border-color: #4fc3f7; }
        .rb-op-l { grid-template-columns: 1fr auto; align-items: center; }
        .rb-op-l .rb-seg button { min-width: 96px; }
        .rb-info { font-size: 13px; opacity: .9; }
        .robo-vivo svg { width: 100%; height: 100%; overflow: visible; }
        .robo-vivo.atencao, .p2d-vivo.atencao { --led: #ffca28; }
        .robo-vivo.falha, .p2d-vivo.falha { --led: #ef5350; }
        .rv-led { fill: none; stroke: var(--led, #4caf50); stroke-width: 7; filter: drop-shadow(0 0 6px var(--led, #4caf50)); }
        .robo-vivo.falha .rv-led, .p2d-vivo.falha .rv-led { animation: rvPisca 1s steps(2, start) infinite; }
        @keyframes rvPisca { to { stroke-opacity: .15; } }
        .rota3d polyline { fill: none; stroke: #4fc3f7; stroke-width: 2px; vector-effect: non-scaling-stroke; stroke-linejoin: round; opacity: .9; }
        /* 0.13.0: camadas do 3D só onde o chão aparece (máscara gerada do Sweet Home); o robô atrás da parede vira sombra */
        .rv-camada { position: absolute; inset: 0; pointer-events: none; z-index: 37; }
        .rv-camada.fantasma { opacity: .28; }
        .rv-camada.area-camada { z-index: 35; }
        .comodos.rota3d { z-index: 36; } /* rota embaixo da robô (37): ela anda por cima da linha */
        .rv-camada .comodos { -webkit-mask-image: none; mask-image: none; } /* a camada já tem a máscara */
        .comodos, .rv-camada.mascarada { -webkit-mask-image: var(--mascara-piso); mask-image: var(--mascara-piso);
          -webkit-mask-size: 100% 100%; mask-size: 100% 100%; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; }
        @media (prefers-reduced-motion: reduce) { .robo-vivo, .robo-vivo .rv-g { transition: none; } .rv-led { animation: none !important; } }
        .robo-area { position: absolute; z-index: 37; border: 2px dashed #4fc3f7; background: rgba(79,195,247,.18); border-radius: 4px; pointer-events: none; }
        .robo-area.ativa { border-style: solid; border-color: #66bb6a; background: rgba(102,187,106,.16); animation: roboArea 1.8s ease-in-out infinite; }
        @keyframes roboArea { 50% { background: rgba(102,187,106,.34); } }
        .floorplan-scene.so-robo .light-button, .floorplan-scene.so-robo .medidor, .floorplan-scene.so-robo .chips,
        .floorplan-scene.so-robo .greeting-card { visibility: hidden; }
        .robo-desenho { position: absolute; inset: 0; z-index: 45; cursor: crosshair; touch-action: none; background: rgba(0,0,0,.12); }
        .robo-desenho.chao > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
        .p3d-area { fill: rgba(79,195,247,.24); stroke: #4fc3f7; stroke-width: 2px; stroke-dasharray: 8 5; vector-effect: non-scaling-stroke; }
        .p3d-ret { fill: none; stroke: rgba(255,213,79,.8); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
        .p3d-linha { fill: none; stroke: #4fc3f7; stroke-width: 2.5px; vector-effect: non-scaling-stroke; }
        .p3d-ponto { position: absolute; width: calc(12px / var(--co-zoom, 1)); height: calc(12px / var(--co-zoom, 1)); margin: calc(-6px / var(--co-zoom, 1)); border-radius: 50%; background: #4fc3f7; border: 2px solid #fff; box-sizing: border-box; pointer-events: none; }
        .pv .barra-area, .pv .avisos-a { pointer-events: auto; }
        .pv .barra-area .rb-nome { height: 38px; min-width: 0; width: 200px; padding: 0 12px; border-radius: 11px; border: 1px solid rgba(255,255,255,.2); background: rgba(0,0,0,.25); color: #fff; font: inherit; }
        .pv .barra-area button:focus-visible, .pv .aviso-a a:focus-visible { outline: 2px solid #4fc3f7; outline-offset: 2px; }
        .p3d-ponto.primeiro { background: #ffd54f; width: calc(16px / var(--co-zoom, 1)); height: calc(16px / var(--co-zoom, 1)); margin: calc(-8px / var(--co-zoom, 1)); }
        .robo-folha, .robo-barra { position: absolute; z-index: 60; left: 50%; bottom: 14px; transform: translateX(-50%); width: min(420px, calc(100% - 24px));
          box-sizing: border-box; padding: 12px; border-radius: 14px; background: rgba(24,26,30,.94); color: #fff; line-height: 1.3;
          border: 1px solid rgba(255,255,255,.14); box-shadow: 0 8px 28px rgba(0,0,0,.55); font: 14px/1.3 system-ui, sans-serif;
          backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
        .robo-barra { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; width: min(640px, calc(100% - 24px)); }
        .rb-topo { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
        .rb-topo > ha-icon { --mdc-icon-size: 28px; color: #4fc3f7; }
        .rb-topo div { flex: 1; display: grid; } .rb-topo small { color: #cfd8dc; }
        .rb-x { border: 0; background: none; color: #fff; font-size: 18px; width: 44px; height: 44px; cursor: pointer; border-radius: 10px; }
        .rb-bts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 8px; }
        .rb-b { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 6px 10px; border-radius: 10px;
          border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.07); color: #fff; font: inherit; cursor: pointer; }
        .rb-bts .rb-b { flex-direction: column; gap: 2px; font-size: 12px; padding: 6px 2px; }
        .rb-b:hover { background: rgba(255,255,255,.14); } .rb-b:focus-visible, .rb-x:focus-visible, .robo-bt:focus-visible { outline: 2px solid #4fc3f7; outline-offset: 2px; }
        .rb-b.pri { background: #0288d1; border-color: #0288d1; } .rb-b.larga { width: 100%; margin-top: 6px; }
        .rb-areas { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; align-items: center; } .rb-areas > small { width: 100%; color: #b0bec5; }
        .rb-chip { display: inline-flex; border-radius: 999px; overflow: hidden; border: 1px solid rgba(255,255,255,.2); }
        .rb-chip button { border: 0; background: rgba(255,255,255,.08); color: #fff; font: inherit; min-height: 36px; padding: 0 12px; cursor: pointer; }
        .rb-chip .rb-del { padding: 0 10px; color: #ef9a9a; }
        .rb-nota, .rb-dica { color: #cfd8dc; font-size: 12px; } .rb-dica { flex: 1 1 200px; }
        .rb-msg { display: block; margin-top: 8px; color: #a5d6a7; font-size: 12px; } .rb-msg.erro { color: #ef9a9a; }
        .rb-x ha-icon { --mdc-icon-size: 22px; }
        .p2d-piso { fill: rgba(102,187,106,.42); stroke: rgba(102,187,106,.42); stroke-width: .6px; vector-effect: non-scaling-stroke;
          animation: pisoPulsa 1.8s ease-in-out infinite; }
        @keyframes pisoPulsa { 50% { fill: rgba(102,187,106,.62); stroke: rgba(102,187,106,.62); } }
        @media (prefers-reduced-motion: reduce) { .p2d-piso { animation: none; } }
        .rb-acao { display: grid; grid-template-columns: 1fr 52px; gap: 8px; }
        .rb-acao .rb-b { min-height: 48px; font-weight: 600; } .rb-acao .rb-b ha-icon { --mdc-icon-size: 22px; }
        .rb-b.ic { padding: 0; } .rb-b:disabled { opacity: .4; cursor: default; }
        .rb-menu { display: grid; margin: -4px 0 8px; padding: 4px; border-radius: 12px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1); }
        .rb-mi { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: #fff; font: inherit; text-align: left; cursor: pointer; }
        .rb-mi:hover, .rb-mi:focus-visible { background: rgba(255,255,255,.1); outline: none; } .rb-mi ha-icon { --mdc-icon-size: 20px; color: #81d4fa; }
        .rb-msg { margin: 0 0 8px; padding: 8px 10px; border-radius: 10px; background: rgba(102,187,106,.14); font-size: 13px; }
        .rb-msg.erro { background: rgba(239,83,80,.16); }
        .rb-tit { font-size: 12px; font-weight: 600; letter-spacing: .02em; color: #b0bec5; }
        .rb-sub { color: #9fb3bd; font-size: 12px; }
        .rb-chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .rb-ch { display: inline-flex; align-items: center; gap: 4px; min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,.2);
          background: rgba(255,255,255,.07); color: #fff; font: inherit; font-size: 13px; cursor: pointer; }
        .rb-ch ha-icon { --mdc-icon-size: 16px; } .rb-ch.on { background: rgba(102,187,106,.28); border-color: #81c784; } .rb-ch.novo { border-style: dashed; color: #b3e5fc; }
        .rb-chip button { display: inline-flex; align-items: center; gap: 4px; } .rb-chip ha-icon { --mdc-icon-size: 16px; }
        .rb-sw { position: relative; width: 44px; height: 26px; border-radius: 13px; border: 1px solid rgba(255,255,255,.25); background: rgba(255,255,255,.12); cursor: pointer; padding: 0; }
        .rb-sw span { position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%; background: #cfd8dc; transition: transform .16s ease-out, background .16s; }
        .rb-sw.on { background: #0288d1; border-color: #0288d1; } .rb-sw.on span { transform: translateX(18px); background: #fff; }
        .rb-sw:focus-visible, .rb-ch:focus-visible, .rb-seg button:focus-visible { outline: 2px solid #4fc3f7; outline-offset: 2px; }
        .rb-mais summary { cursor: pointer; min-height: 36px; display: flex; align-items: center; color: #b3e5fc; font-size: 13px; list-style: none; }
        .rb-mais summary::-webkit-details-marker { display: none; } .rb-mais summary::before { content: "›"; display: inline-block; width: 14px; transition: transform .16s; }
        .rb-mais[open] summary::before { transform: rotate(90deg); } .rb-mais > .rb-op { margin-top: 6px; }
        .rb-rodape { position: sticky; bottom: -12px; margin: 10px -12px -12px; padding: 10px 12px 12px; background: linear-gradient(rgba(24,26,30,0), rgba(24,26,30,.98) 30%); }
        .rb-rodape .rb-b { margin: 0; min-height: 48px; font-weight: 600; }
        .robo-folha { max-height: calc(100% - 28px); overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.25) transparent; }
        /* 0.18: abas Casa toda · Cômodos · Área, resumo da limpeza; no computador o painel fica ao lado e a planta encolhe */
        .rb-abas { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; margin-top: 10px; padding: 3px; border-radius: 12px; background: rgba(255,255,255,.06); }
        .rb-aba { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; border: 0; border-radius: 9px; background: none; color: #b0bec5; font: 500 13px/1 system-ui, sans-serif; cursor: pointer; --mdc-icon-size: 17px; }
        .rb-aba.on { background: rgba(255,255,255,.12); color: #fff; }
        .rb-tit2 { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: #90a4ae; }
        .rb-lnk { border: 0; background: none; padding: 0; color: #4fc3f7; font: 500 12.5px/1.2 system-ui, sans-serif; text-transform: none; letter-spacing: 0; cursor: pointer; }
        .rb-ch.on { background: #039be5; border-color: transparent; color: #fff; }
        .rb-info { display: grid; grid-template-columns: 1fr auto; gap: 8px 12px; margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,.12); }
        .rb-info small { display: block; color: #90a4ae; font-size: 12px; } .rb-info b { font-size: 14px; font-weight: 600; }
        .rb-info-bts { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px; }
        .rb-nome { flex: 1 1 160px; min-height: 40px; padding: 0 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,.25); background: rgba(0,0,0,.3); color: #fff; font: inherit; }
        @media (max-width: 900px) and (orientation: landscape), (max-height: 500px) and (orientation: landscape) {
          .robo-bt { --tam: clamp(18px, 2.6cqw, 32px); }
          .robo-folha { left: auto; right: 8px; bottom: 8px; transform: none; width: min(340px, 48%); max-height: calc(100% - 16px); overflow: auto; padding: 8px; }
          .rb-topo { margin-bottom: 6px; } .rb-bts { gap: 4px; } .rb-bts .rb-b { min-height: 40px; }
          .robo-barra { bottom: 8px; padding: 8px; }
        }
        /* nomes longos (robô, cômodos, áreas): cortam com "…" e o nome inteiro fica no title */
        .rb-t { min-width: 0; max-width: 16em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .rb-topo div { min-width: 0; } .rb-topo b, .rb-topo small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        /* toque: alvos de 44 px (vale também com o celular deitado) */
        @media (pointer: coarse) { .robo-barra .rb-b, .rb-ferr button, .rb-chip button, .rb-bts .rb-b { min-height: 44px; } }
      `;
  }

  _roboAviso(texto, erro = false) {
    this._roboMsg = { texto, erro };
    clearTimeout(this._roboMsgT);
    this._roboMsgT = setTimeout(() => { this._roboMsg = null; if (!this._desenho) { this._ultimaAssinatura = null; this._render(); } }, 6000);
  }

  async _roboChamar(dominio, servico, dados, ok) {
    try {
      await this._hass.callService(dominio, servico, dados);
      if (ok) this._roboAviso(ok);
    } catch (e) {
      this._roboAviso(coHouseErroTexto(e, "O robô não respondeu.", "co_vacuum"), true);
    }
    this._render();
  }

  _roboVoltar(r) {
    const v = r.voltar;
    if (typeof v === "string" && v.includes(".")) {
      const d = v.split(".")[0];
      if (d === "button" || d === "input_button") return this._roboChamar(d, "press", { entity_id: v }, "Voltando à base.");
      if (d === "script" || d === "scene") return this._roboChamar(d, "turn_on", { entity_id: v }, "Voltando à base.");
      return this._roboChamar("homeassistant", "turn_on", { entity_id: v }, "Voltando à base.");
    }
    return this._roboChamar("vacuum", "return_to_base", { entity_id: r.entidade }, "Voltando à base.");
  }

  // Retângulo da planta (%) → retângulo no mapa do robô (o maior retângulo alinhado que cobre os 4 cantos)
  _roboZona(q) {
    const c = this._roboCalib();
    if (!c) return null;
    const cantos = [[q.x1, q.y1], [q.x2, q.y1], [q.x2, q.y2], [q.x1, q.y2]].map(([x, y]) => c.paraRobo(x, y));
    const xs = cantos.map((p) => p[0]), ys = cantos.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => Math.round(v));
  }

  async _roboLimparArea(q, nome) {
    const r = this._robo(), zona = this._roboZona(q);
    if (!r || !zona) return;
    try {
      await this._hass.callService("co_vacuum", "clean_zone", { entity_id: r.entidade, zones: [zona], ...(nome ? { name: String(nome).slice(0, 40) } : {}) });
      this._roboAreaAtiva = { ...q, t: Date.now(), nome: nome || "" }; this._roboComodosAtivos = null;
      this._desenho = null;
      this._roboAberto = false;
      this._roboAviso(`${nome ? `«${nome}»` : "Área"} enviada. Se ele não sair (estava voltando à base), toque de novo quando ele chegar.`);
    } catch (e) {
      this._roboAviso(coHouseErroTexto(e, "Não deu para mandar a área.", "co_vacuum"), true);
    }
    this._ultimaAssinatura = null;
    this._render();
  }

  // Guarda/apaga área com nome: grava na configuração da casa (só administrador)
  async _roboGuardarAreas(areas) { return this._roboGuardar({ areas }); }

  async _roboGuardar(mudanca) {
    const casa = this._cardConfig?.casa;
    if (!casa || !this._casaConfig?.robo) { this._roboAviso("Abra a planta pela integração Co-House para salvar.", true); return false; }
    try {
      // só os campos mudados (a integração lê e grava dentro da trava: não apaga o que o editor salvou nesse meio-tempo)
      const res = await this._hass.connection.sendMessagePromise({ type: "co_house/robo", casa, mudanca, protocolo: 3 });
      this._casaConfig = res?.config || { ...this._casaConfig, robo: { ...this._casaConfig.robo, ...mudanca } };
      this._config = { ...this._casaConfig, ...this._cardConfig };
      return true;
    } catch (e) {
      this._roboAviso(coHouseErroTexto(e, "Não deu para guardar."), true);
      return false;
    }
  }

  _ligarRobo() {
    const raiz = this.shadowRoot, r = this._robo();
    if (!r) return;
    raiz.querySelector(".rs-eng")?.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); this.dispatchEvent(new CustomEvent("co-house-editar", { bubbles: true, composed: true })); });
    raiz.querySelector(".rs-robo")?.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); raiz.querySelector(".robo-bt")?.click(); });
    raiz.querySelector(".robo-bt")?.addEventListener("click", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      this._roboAberto = !this._roboAberto;
      this._roboMsg = null;
      // com a vista de cima: já abre escolhendo cômodos (passar o mouse destaca, tocar escolhe) — sem botão a mais
      this._modoCom = this._roboAberto && this._roboPodeComodo() ? { sel: [], noPainel: true } : null;
      if (!this._roboAberto) this._roboVer2d = false;
      this._render();
    });
    // tocar na robô que anda na planta: mostra/esconde a rota
    raiz.querySelectorAll(".rv-camada.fantasma .robo-vivo, .p2d-vivo").forEach((el) => el.addEventListener("click", (ev) => {
      if (this._desenho || !this._roboVivo?.caminho?.length) return;
      ev.preventDefault(); ev.stopPropagation();
      if (!this._roboAberto) { this._roboAberto = true; this._modoCom = null; this._roboAba = "casa"; this._roboExpandido = false; }
      this._roboInfoAberto = !this._roboInfoAberto;
      this._ultimaAssinatura = null; this._render();
    }));
    raiz.querySelectorAll("[data-rb]").forEach((el) => el.addEventListener("click", async (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const a = el.dataset.rb, ent = { entity_id: r.entidade };
      if (a === "fechar") { this._roboAberto = false; this._roboMenu = false; this._modoCom = null; this._roboVer2d = false; this._roboExpandido = false; this._roboAjustarAberto = false; this._ultimaAssinatura = null; this._render(); }
      else if (a === "mais") { this._roboMais = !this._roboMais; this._render(); }
      else if (a === "ajustes-robo") { this._roboMenu = false; this._roboAjustesAbrir(r.entidade); }
      else if (a === "expandir") { this._roboExpandido = true; this._ultimaAssinatura = null; this._render(); }
      else if (a === "ajustar") { this._roboAjustarAberto = true; this._render(); }
      else if (a === "aba") {
        this._roboAba = el.dataset.v; this._roboMsg = null;
        this._modoCom = el.dataset.v === "comodos" ? { sel: this._modoCom?.sel || [], noPainel: true } : null;
        this._ultimaAssinatura = null; this._render();
      }
      else if (a === "com-tog" && this._modoCom) { const n = el.dataset.c, l = this._modoCom.sel || []; this._modoCom.sel = l.includes(n) ? l.filter((x) => x !== n) : [...l, n]; this._render(); }
      else if (a === "com-limpar" && this._modoCom) { this._modoCom.sel = []; this._render(); }
      else if (a === "ver2d") { this._roboMenu = false; this._roboVer2d = !this._roboVer2d; this._ultimaAssinatura = null; this._render(); }
      else if (a === "menu") { this._roboMenu = !this._roboMenu; this._render(); }
      else if (a === "com-tirar" && this._modoCom) { this._modoCom.sel = (this._modoCom.sel || []).filter((x) => x !== el.dataset.c); this._render(); }
      else if (a === "op-asp") this._roboChamar("vacuum", "set_fan_speed", { ...ent, fan_speed: el.dataset.v }, "Aspiração ajustada.");
      else if (a === "aj") this._roboAjustar(el.dataset.c, Number(el.dataset.v));
      else if (a === "op-sel" && el.dataset.ent) this._roboChamar("select", "select_option", { entity_id: el.dataset.ent, option: el.dataset.v }, "Ajustado.");
      else if (a === "op-sw" && el.dataset.ent) this._roboChamar("switch", "toggle", { entity_id: el.dataset.ent }, "Ajustado.");
      else if (a === "op-agua" && el.dataset.ent) this._roboChamar("select", "select_option", { entity_id: el.dataset.ent, option: el.dataset.v }, "Água ajustada.");
      else if (a === "iniciar") {
        const pausada = this._hass?.states?.[r.entidade]?.state === "paused";
        if (!pausada) { this._roboAreaAtiva = null; this._roboComodosAtivos = null; } // casa toda: nenhum destaque antigo
        this._roboChamar("vacuum", "start", ent, pausada ? "Continuando." : "Limpando a casa toda.");
      }
      else if (a === "pausar") this._roboChamar("vacuum", "pause", ent, "Pausado.");
      else if (a === "voltar") this._roboVoltar(r);
      else if (a === "localizar") { this._roboMenu = false; this._roboChamar("vacuum", "locate", ent, "Ele vai apitar ou falar."); }
      else if (a === "rota") { this._roboMenu = false; this._roboRota = !this._roboRota; this._ultimaAssinatura = null; this._render(); }
      else if (a === "comodos") { this._modoCom = { sel: [] }; this._roboAberto = false; this._roboMsg = null; this._render(); }
      else if (a === "com-cancelar") { this._modoCom = null; this._roboMsg = null; this._ultimaAssinatura = null; this._render(); }
      else if (a === "com-enviar" && this._modoCom?.sel?.length) this._roboLimparComodos(this._modoCom.sel);
      else if (a === "ferr") { const d0 = this._desenho || {}; this._desenho = { ferramenta: el.dataset.v, vista: d0.vista, livre: d0.livre }; this._roboMsg = null; this._render(); }
      else if (a === "vista") { if (this._desenho) { this._desenho.vista = el.dataset.v === "3d" ? "3d" : "cima"; this._desenho.cursor = null; } this._ultimaAssinatura = null; this._render(); }
      else if (a === "livre") { if (this._desenho) this._desenho.livre = !this._desenho.livre; this._render(); }
      else if (a === "ponto-desfazer") { this._desenho.pts.pop(); this._render(); }
      else if (a === "fechar-forma") this._p2dFechar();
      else if (a === "desenhar") {
        // desenhar área: sai do "escolher cômodos" (senão a 2D só ouve toque nos cômodos e ignora o desenho) e lembra de
        // voltar ao painel do robô ao cancelar
        this._roboMenu = false; this._voltarPainel = this._roboAberto; this._modoCom = null;
        this._desenho = { ret: null, ferramenta: "ret", vista: "cima" }; this._roboAberto = false; this._roboMsg = null; this._ultimaAssinatura = null; this._render();
      } else if (a === "cancelar") {
        this._desenho = null; this._roboMsg = null; this._ultimaAssinatura = null;
        if (this._voltarPainel) { // volta para o painel de onde veio (com a 2D escolhendo cômodos de novo)
          this._roboAberto = true;
          this._modoCom = this._roboPodeComodo() ? { sel: [], noPainel: true } : null;
        }
        this._voltarPainel = false; this._render();
      }
      else if (a === "enviar" && this._p2d()) { const f = this._p2dForma(); if (f) this._p2dLimpar(f); }
      else if (a === "enviar" && this._desenho?.ret) this._roboLimparArea(this._desenho.ret);
      else if (a === "salvar") { this._desenho.salvando = true; this._render(); raiz.querySelector(".rb-nome")?.focus(); }
      else if (a === "salvar-ok") {
        const nome = String(raiz.querySelector(".rb-nome")?.value || "").trim().slice(0, 40) || "Área";
        const q = this._desenho.ret, rd = (v) => Math.round(v * 100) / 100, forma2d = this._p2d() && this._p2dForma();
        const nova = forma2d ? { id: Date.now().toString(36), nome, chao: forma2d.map((p) => [Math.round(p[0]), Math.round(p[1])]) }
          : { id: Date.now().toString(36), nome, x1: rd(Math.min(q.x1, q.x2)), y1: rd(Math.min(q.y1, q.y2)), x2: rd(Math.max(q.x1, q.x2)), y2: rd(Math.max(q.y1, q.y2)) };
        if (await this._roboGuardarAreas([...(r.areas || []), nova])) { this._desenho = null; this._voltarPainel = false; this._roboAberto = true; this._modoCom = this._roboPodeComodo() ? { sel: [], noPainel: true } : null; this._roboAviso(`«${nome}» guardada. Toque nela para limpar.`); }
        this._ultimaAssinatura = null;
        this._render();
      } else if (a === "area") {
        const q = (r.areas || []).find((x) => x.id === el.dataset.id);
        if (q?.chao) this._p2dLimpar(q.chao, q.nome);
        else if (q) this._roboLimparArea(q, q.nome);
      } else if (a === "area-apagar") {
        if (this._roboApagando !== el.dataset.id) { this._roboApagando = el.dataset.id; this._roboAviso("Toque no ✕ de novo para apagar."); this._render(); return; }
        this._roboApagando = null;
        if (await this._roboGuardarAreas((r.areas || []).filter((x) => x.id !== el.dataset.id))) this._roboAviso("Área apagada.");
        this._render();
      }
    }));
    raiz.querySelector('[data-rb-chk="livre"]')?.addEventListener("change", (ev) => { this._desenho.livre = !ev.target.checked; });
    raiz.querySelector(".rb-mais")?.addEventListener("toggle", (ev) => { this._roboMais = ev.target.open; });
    this._ligarP2d();
    raiz.querySelectorAll(".comodos.escolher polygon[data-com]").forEach((pol) => pol.addEventListener("click", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const n = pol.dataset.com, sel = this._modoCom.sel;
      this._modoCom.sel = sel.includes(n) ? sel.filter((x) => x !== n) : [...sel, n];
      this._render();
    }));
    const tela = raiz.querySelector(".robo-desenho");
    if (tela && this._desenho && this._areaNoChao()) {
      const pct = (e) => { const b = tela.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * 100, ((e.clientY - b.top) / b.height) * 100]; };
      const P = this._p2d();
      this._ligarDesenho(tela, (e) => { const [x, y] = pct(e); return this._roboChaoDe(x, y); }, () => { tela.innerHTML = this._p3dDesenhoHtml(); }, Math.max(P.box[2], P.box[3]) / 40);
    } else if (tela && this._desenho) {
      const pct = (e) => {
        const b = tela.getBoundingClientRect();
        return [Math.min(100, Math.max(0, ((e.clientX - b.left) / b.width) * 100)), Math.min(100, Math.max(0, ((e.clientY - b.top) / b.height) * 100))];
      };
      tela.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        const [x, y] = pct(ev);
        this._desenho = { ret: { x1: x, y1: y, x2: x, y2: y } };
        tela.setPointerCapture(ev.pointerId);
        let caixa = tela.querySelector(".robo-area");
        if (!caixa) { caixa = document.createElement("div"); caixa.className = "robo-area"; tela.appendChild(caixa); }
        const mover = (e) => { const [x2, y2] = pct(e); this._desenho.ret.x2 = x2; this._desenho.ret.y2 = y2; caixa.setAttribute("style", this._roboRetEstilo(this._desenho.ret)); };
        mover(ev);
        tela.addEventListener("pointermove", mover);
        const fim = () => { tela.removeEventListener("pointermove", mover); this._render(); };
        tela.addEventListener("pointerup", fim, { once: true });
        tela.addEventListener("pointercancel", fim, { once: true });
      });
    }
  }

  // ---------------------------------------------------------------- Planta 2D do robô (0.9.2)
  // Desenhada a partir do Sweet Home (cômodos, paredes, portas e móveis, em cm): aparece no lugar do 3D enquanto o painel
  // do robô, o desenho da área ou a escolha de cômodos estão abertos. Precisa da câmera do render (robo.cam) para a calibração.
  _p2d() {
    const sh = this._config.sh3d, r = this._robo();
    if (!r?.cam || !Array.isArray(r.wh) || !sh?.comodos?.length || !sh?.paredes?.length) return null;
    if (this._p2dDe === sh && this._p2dCache) return this._p2dCache;
    // giro da 2D para ficar parecida com o render: direção do eixo X da casa na imagem, arredondada para 90°
    const pr = coHouseProjetar(r.cam, r.wh[0], r.wh[1]);
    const c0 = sh.comodos[0].pontos[0], a = pr(c0[0], c0[1]), b = pr(c0[0] + 100, c0[1]);
    const k = ((Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 2)) % 4) + 4) % 4;
    const T = (x, y) => [[x, y], [-y, x], [-x, -y], [y, -x]][k];
    const Ti = (u, v) => [[u, v], [v, -u], [-u, -v], [-v, u]][k];
    const todos = [...sh.paredes.flatMap((w) => [T(w[0], w[1]), T(w[2], w[3])]), ...sh.comodos.flatMap((c) => c.pontos.map((p) => T(p[0], p[1])))];
    const xs = todos.map((p) => p[0]), ys = todos.map((p) => p[1]), m = 40;
    const box = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) - Math.min(...xs) + 2 * m, Math.max(...ys) - Math.min(...ys) + 2 * m];
    this._p2dDe = sh;
    this._p2dCache = { sh, k, T, Ti, box, giro: k * 90 };
    return this._p2dCache;
  }

  _p2dAtiva() { return !!this._p2d() && !!((this._desenho && this._desenho.vista !== "3d") || this._roboVer2d); }
  // desenho em cm do chão (vale nas duas vistas): precisa da planta do Sweet Home e da câmera do render
  _areaNoChao() { return !!(this._desenho && this._p2d()); }

  // Cômodos com o número do robô (robo.salas ou o que veio salvo em robo.comodos)
  _p2dSala(nome) {
    const r = this._robo(), n = Number(r?.salas?.[nome] ?? (r?.comodos || []).find((c) => c.nome === nome)?.sala);
    return Number.isFinite(n) ? n : null;
  }

  _p2dSvg() {
    const P = this._p2d(), r = this._robo();
    const { sh, T, box, giro } = P;
    const pts = (lista) => lista.map((p) => T(p[0], p[1]).map((v) => v.toFixed(1)).join(",")).join(" ");
    const cores = ["#e57373", "#64b5f6", "#81c784", "#ffb74d", "#ba68c8", "#4db6ac", "#f06292", "#aed581", "#ffd54f", "#90a4ae", "#a1887f", "#4fc3f7"];
    const sel = this._modoCom?.sel || [], ativ = this._roboComodosAtivos?.nomes || [];
    const esc = Math.max(box[2], box[3]) / 100; // 1% do tamanho da casa, para letras e traços
    const vista = r.vista_cima || this._config.imagens?.cima; // escolhida no robô, ou a "Vista de cima" da etapa 2
    const foto = vista && this._cardConfig?.casa ? this._versioned(`/co_house/arquivos/${encodeURIComponent(this._cardConfig.casa)}/imagens/${encodeURIComponent(vista)}`) : "";
    // destaque do que ela limpa: a mesma regra da máscara do 3D (o piso do cômodo/área menos os móveis no chão)
    const alvoPl = ativ.length ? sh.comodos.filter((c) => ativ.includes(c.nome)).map((c) => c.pontos)
      : this._roboAreaAtiva?.chao ? (this._roboAreaAtiva.chaos || [this._roboAreaAtiva.chao]) : [];
    const pisoReal = alvoPl.length > 0;
    const comodos = sh.comodos.map((c, i) => `<polygon class="p2d-com${sel.includes(c.nome) ? " sel" : ""}${ativ.includes(c.nome) && !pisoReal ? " ativa" : ""}" data-com="${this._escapeHtml(c.nome)}"
        points="${pts(c.pontos)}" style="--cor:${cores[i % cores.length]}"><title>${this._escapeHtml(c.nome)}</title></polygon>`).join("");
    const rotulos = sh.comodos.map((c) => {
      const cx = c.pontos.reduce((s, p) => s + p[0], 0) / c.pontos.length, cy = c.pontos.reduce((s, p) => s + p[1], 0) / c.pontos.length;
      const [u, v] = T(cx, cy), n = this._p2dSala(c.nome);
      const vs = c.pontos.map((q) => T(q[0], q[1])), largura = Math.max(...vs.map((q) => q[0])) - Math.min(...vs.map((q) => q[0]));
      const txt = `${c.nome}${n != null ? ` · ${n}` : ""}`, fs = Math.max(esc * 0.9, Math.min(esc * 1.8, (largura * 0.92) / (txt.length * 0.56)));
      const aj = this._modoCom?.noPainel ? this._roboAjTexto(this._roboAjustesDe(c.nome)) : "";
      return `<text class="p2d-rot${sel.includes(c.nome) ? " sel" : ""}" data-rot="${this._escapeHtml(c.nome)}" x="${u.toFixed(1)}" y="${v.toFixed(1)}" style="font-size:${fs.toFixed(1)}px">${this._escapeHtml(c.nome)}${n != null ? ` · ${n}` : ""}${aj ? `<tspan class="p2d-aj" x="${u.toFixed(1)}" dy="1.2em">${this._escapeHtml(aj)}</tspan>` : ""}</text>`;
    }).join("");
    const emoji = (n) => { const s = n.toLowerCase(); return /cama/.test(s) ? "🛏️" : /sofa|sofá/.test(s) ? "🛋️" : /vaso sanit/.test(s) ? "🚽" : /refriger|geladeira/.test(s) ? "🧊" : /poltrona/.test(s) ? "💺" : /lava lg|maquina de lava|máquina de lava/.test(s) ? "🧺" : ""; };
    const moveis = (sh.moveis || []).filter((m) => !m.natal || this._natalAtivo()).map((m) => {
      const [u, v] = T(m.x, m.y), e = emoji(m.nome), ang = (m.ang * 180) / Math.PI + giro;
      const susp = m.elev >= 5;
      return `<g class="p2d-movel${susp ? " susp" : ""}" transform="translate(${u.toFixed(1)} ${v.toFixed(1)}) rotate(${ang.toFixed(1)})"><title>${this._escapeHtml(m.nome)}${susp ? ` (a ${Math.round(m.elev)} cm do chão${m.elev >= 10 ? ": o robô passa por baixo" : ""})` : ""}</title>
        <rect x="${(-m.w / 2).toFixed(1)}" y="${(-m.d / 2).toFixed(1)}" width="${m.w.toFixed(1)}" height="${m.d.toFixed(1)}" rx="3"/>${e ? `<text class="p2d-emo" transform="rotate(${-ang.toFixed(1)})" style="font-size:${Math.min(m.w * 0.6, m.d * 0.6, esc * 3.6).toFixed(1)}px">${e}</text>` : ""}</g>`;
    }).join("");
    const paredes = sh.paredes.map((w) => {
      const [x1, y1, x2, y2, , t] = w, dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * (t / 2), ny = (dx / l) * (t / 2);
      return `<polygon class="p2d-parede" points="${pts([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]])}"/>`;
    }).join("");
    const portas = (sh.portas || []).filter((d) => d.elevacao < 50).map((d) => {
      const [u, v] = T(d.x, d.y), ang = (d.angulo * 180) / Math.PI + giro;
      return `<g class="p2d-porta" transform="translate(${u.toFixed(1)} ${v.toFixed(1)}) rotate(${ang.toFixed(1)})"><rect x="${(-d.largura / 2).toFixed(1)}" y="-9" width="${d.largura.toFixed(1)}" height="18"/></g>`;
    }).join("");
    // base (onde o ícone do robô está no 3D) e o que está sendo limpo
    const base = this._roboBaseChao();
    const podeMover = false; // a base se ajusta no editor (Configurar › Robô › Ajustar a base na vista de cima)
    const [bu, bv] = base ? T(base[0], base[1]) : [null, null];
    // GEO-001 (15/12/2026): verde só onde o chão aparece. De cima, todo móvel cobre o chão embaixo dele (suspenso também:
    // rack, bancada); tapete (menos de 8 cm) não
    const natal = this._natalAtivo(); // a árvore de Natal (móvel marcado natal) só recorta no Natal
    const noChao = (sh.moveis || []).filter((m) => m.w > 0 && m.d > 0 && !(+m.h > 0 && +m.elev + +m.h < 8) && (!m.natal || natal)).map((m) => {
      const [u, v] = T(m.x, m.y), ang = (m.ang * 180) / Math.PI + giro;
      return `<rect x="${(-m.w / 2).toFixed(1)}" y="${(-m.d / 2).toFixed(1)}" width="${m.w.toFixed(1)}" height="${m.d.toFixed(1)}" transform="translate(${u.toFixed(1)} ${v.toFixed(1)}) rotate(${ang.toFixed(1)})" fill="#000"/>`;
    }).join("");
    const ativa = pisoReal ? `<mask id="p2dChao" maskUnits="userSpaceOnUse" x="${box[0].toFixed(1)}" y="${box[1].toFixed(1)}" width="${box[2].toFixed(1)}" height="${box[3].toFixed(1)}">
        <rect x="${box[0].toFixed(1)}" y="${box[1].toFixed(1)}" width="${box[2].toFixed(1)}" height="${box[3].toFixed(1)}" fill="#fff"/>${noChao}</mask>
        <path class="p2d-piso" mask="url(#p2dChao)" d="${alvoPl.map((pl) => `M${pts(pl).replace(/ /g, "L")}Z`).join("")}"/>` : "";
    // a robô ao vivo (Co-Vacuum com o mapa conectado): some quando ela está na base
    const LV = this._roboVivo ? this._roboVivoLugar() : null, lvVis = !!(LV && !LV.naBase);
    const ondeV = this._rvA?.pos || LV?.chao;
    const [lu, lv] = LV ? T(ondeV[0], ondeV[1]) : [0, 0];
    const rumo2 = this._rvA?.rumo2 != null ? this._rvA.rumo2 : LV ? (this._roboRumo((q) => { const c = this._roboParaChao(q[0], q[1]); return c && T(c[0], c[1]); }) ?? 0) : 0;
    const vivo = this._roboVivo ? `<g class="p2d-vivo ${this._roboCorEstado()}" transform="translate(${lu.toFixed(1)} ${lv.toFixed(1)}) rotate(${rumo2.toFixed(0)}) scale(${(this._rvDiam / 100).toFixed(3)})" style="${lvVis ? "" : "display:none"}"><title>${this._escapeHtml(this._roboSituacao() || "Robô agora")}</title>${this._roboDesenho("rv2")}</g>` : "";
    const rota = this._roboRota && this._roboVivo?.caminho?.length ? `<polyline class="p2d-rota" points="${this._roboRotaChao().map((q) => T(q[0], q[1]).map((v) => v.toFixed(1)).join(",")).join(" ")}"/>` : "";
    return `<svg class="p2d-svg" viewBox="${box.map((v) => v.toFixed(1)).join(" ")}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Planta vista de cima">
        ${foto ? `<image class="p2d-foto" href="${this._escapeHtml(foto)}" x="${box[0].toFixed(1)}" y="${box[1].toFixed(1)}" width="${box[2].toFixed(1)}" height="${box[3].toFixed(1)}" preserveAspectRatio="none"/>
          <g class="p2d-pisos">${comodos}</g>` : `<g class="p2d-pisos">${comodos}</g><g class="p2d-moveis">${moveis}</g><g>${paredes}${portas}</g>`}${ativa}
        <g class="p2d-desenho"></g>${bu != null ? `<g class="p2d-base${podeMover ? " arrastavel" : ""}" transform="translate(${bu.toFixed(1)} ${bv.toFixed(1)})"><title>Base do robô</title><circle class="p2d-base-c" r="${(esc * 1.45).toFixed(1)}"/><foreignObject x="${(-esc * 1.05).toFixed(1)}" y="${(-esc * 1.05).toFixed(1)}" width="${(esc * 2.1).toFixed(1)}" height="${(esc * 2.1).toFixed(1)}"><div xmlns="http://www.w3.org/1999/xhtml" class="p2d-base-ic"><ha-icon icon="mdi:robot-vacuum"></ha-icon></div></foreignObject></g>` : ""}${rota}${vivo}
        <g class="p2d-rotulos">${rotulos}</g></svg>`;
  }

  _renderP2d() {
    if (!this._p2dAtiva()) { this._p2dVisivel = false; return ""; }
    const entra = !this._p2dVisivel;
    this._p2dVisivel = true;
    const modo = this._desenho ? ` desenhando ${this._desenho.ferramenta || "ret"}` : this._modoCom ? " escolhendo" : "";
    return `<div class="p2d${entra ? " entra" : ""}${modo}${this._robo()?.vista_cima || this._config.imagens?.cima ? " foto" : ""}">${this._p2dSvg()}</div>`;
  }

  // Desenho na 2D (cm do chão): o que está marcado vira polígono
  _p2dForma() {
    const d = this._desenho;
    if (!d) return null;
    if ((d.ferramenta || "ret") === "ret" && d.ret) {
      const { x1, y1, x2, y2 } = d.ret;
      return Math.abs(x2 - x1) > 15 && Math.abs(y2 - y1) > 15 ? [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] : null;
    }
    return d.fechado && coHousePoligonoValido(d.pts) ? d.pts : null;
  }

  _p2dDesenhoSvg() {
    const P = this._p2d(), d = this._desenho;
    if (!P || !d) return "";
    const pts = (l) => l.map((p) => P.T(p[0], p[1]).map((v) => v.toFixed(1)).join(",")).join(" ");
    const esc = Math.max(P.box[2], P.box[3]) / 100;
    if ((d.ferramenta || "ret") === "ret") {
      const f = d.ret && [[d.ret.x1, d.ret.y1], [d.ret.x2, d.ret.y1], [d.ret.x2, d.ret.y2], [d.ret.x1, d.ret.y2]];
      return f ? `<polygon class="p2d-area" points="${pts(f)}"/>` : "";
    }
    const lista = d.pts || [], solto = d.cursor && !d.fechado ? [...lista, d.cursor] : lista;
    const rets = d.fechado ? coHouseRetangulos(lista).map((q) => `<polygon class="p2d-ret" points="${pts([[q.x1, q.y1], [q.x2, q.y1], [q.x2, q.y2], [q.x1, q.y2]])}"/>`).join("") : "";
    return `${d.fechado ? `<polygon class="p2d-area" points="${pts(lista)}"/>${rets}` : `<polyline class="p2d-linha" points="${pts(solto)}"/>`}
      ${lista.map((p, i) => { const [u, v] = P.T(p[0], p[1]); return `<circle class="p2d-ponto${i === 0 ? " primeiro" : ""}" cx="${u.toFixed(1)}" cy="${v.toFixed(1)}" r="${(esc * (i === 0 ? 1.3 : 0.9)).toFixed(1)}"/>`; }).join("")}`;
  }

  _cssP2d() {
    if (!this._p2d()) return "";
    return `
        /* Planta 2D do robô (0.9.2) */
        .p2d { position: absolute; inset: 0; z-index: 50; background: #12151a; display: grid; place-items: center; padding: 12px 12px 92px; box-sizing: border-box; }
        .robo-folha.ao-lado { left: auto; right: 12px; bottom: 12px; transform: none; width: min(340px, 36%); max-height: calc(100% - 24px); overflow: auto; }
        .p2d:has(~ .robo-folha.ao-lado) { padding: 12px calc(min(340px, 36%) + 24px) 12px 12px; }
        .p2d.entra { animation: p2dEntra .28s ease-out; }
        @keyframes p2dEntra { from { opacity: 0; transform: scale(1.03); } to { opacity: 1; transform: none; } }
        .p2d-svg { width: 100%; height: 100%; touch-action: none; user-select: none; -webkit-user-select: none; }
        .p2d-com { fill: var(--cor); fill-opacity: .22; stroke: none; transition: fill-opacity .18s ease, filter .18s ease; }
        .p2d.escolhendo .p2d-com { cursor: pointer; }
        .p2d.escolhendo .p2d-com:hover { fill-opacity: .55; filter: drop-shadow(0 0 10px var(--cor)); }
        .p2d-com.sel, .p2d.escolhendo .p2d-com.sel:hover { fill: #66bb6a; fill-opacity: .55; filter: drop-shadow(0 0 10px rgba(102,187,106,.9)); }
        .p2d-com.ativa { fill: #66bb6a; animation: p2dPulsa 1.8s ease-in-out infinite; }
        @keyframes p2dPulsa { 0%, 100% { fill-opacity: .25; } 50% { fill-opacity: .55; } }
        .p2d-parede { fill: #cfd8dc; }
        /* com a foto vista de cima: piso invisível; brilho e nome só ao passar (ou escolhido) */
        .p2d.foto .p2d-com { fill-opacity: 0; stroke: transparent; stroke-width: 2px; vector-effect: non-scaling-stroke; }
        .p2d.foto.escolhendo .p2d-com:hover { fill-opacity: .28; stroke: #e1f5fe; filter: drop-shadow(0 0 12px var(--cor)); }
        .p2d.foto .p2d-com.sel, .p2d.foto.escolhendo .p2d-com.sel:hover { fill: #66bb6a; fill-opacity: .38; stroke: #c8e6c9; }
        .p2d.foto .p2d-com.ativa { stroke: #66bb6a; }
        .p2d.foto .p2d-rot { opacity: 0; transition: opacity .15s ease; }
        .p2d.foto .p2d-rot.sel, .p2d.foto .p2d-rot.mostra { opacity: 1; }
        .p2d-porta rect { fill: #12151a; }
        .p2d-movel rect { fill: #5d4037; fill-opacity: .55; stroke: #bcaaa4; stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
        .p2d-movel.susp rect { fill: none; stroke: #8d6e63; stroke-dasharray: 5 4; }
        .p2d-emo, .p2d-base text { text-anchor: middle; dominant-baseline: central; pointer-events: none; }
        .p2d-moveis, .p2d-rotulos, .p2d-base { pointer-events: none; }
        .p2d-base.arrastavel { pointer-events: auto; cursor: grab; }
        .p2d-base.arrastavel circle { stroke: #ffd54f; stroke-width: 3px; }
        .p2d-base.arrastando { cursor: grabbing; }
        .p2d-aj { font-size: .62em; font-weight: 500; opacity: .85; }
        .p2d-rot { fill: #eceff1; text-anchor: middle; dominant-baseline: central; font-family: system-ui, sans-serif; font-weight: 600;
          paint-order: stroke; stroke: rgba(0,0,0,.75); stroke-width: 3px; }
        .p2d-robo { fill: #263238; stroke: #ffd54f; stroke-width: 3px; vector-effect: non-scaling-stroke; filter: drop-shadow(0 1px 3px rgba(0,0,0,.6)); }
        .p2d-robo-emo { text-anchor: middle; dominant-baseline: central; pointer-events: none; }
        .p2d-vivo { pointer-events: auto; cursor: pointer; --led: #4caf50; }
        .p2d-base-c { fill: rgba(20,22,26,.85); stroke: rgba(255,255,255,.9); stroke-width: 2px; vector-effect: non-scaling-stroke; filter: drop-shadow(0 1px 3px rgba(0,0,0,.6)); }
        .p2d-base-ic { width: 100%; height: 100%; display: grid; place-items: center; color: #fff; }
        .p2d-base-ic ha-icon { --mdc-icon-size: 100%; width: 78%; height: 78%; display: block; }
        .p2d-rota { fill: none; stroke: #4fc3f7; stroke-width: 3px; vector-effect: non-scaling-stroke; stroke-linejoin: round; stroke-linecap: round; opacity: .85; pointer-events: none; }
        @media (prefers-reduced-motion: reduce) { .p2d-vivo { transition: none; } }
        .p2d.desenhando .p2d-svg { cursor: crosshair; }
        .p2d-area { fill: rgba(79,195,247,.22); stroke: #4fc3f7; stroke-width: 2px; stroke-dasharray: 8 5; vector-effect: non-scaling-stroke; }
        .p2d-area.ativa { fill: rgba(102,187,106,.25); stroke: #66bb6a; stroke-dasharray: none; animation: p2dPulsaA 1.8s ease-in-out infinite; }
        @keyframes p2dPulsaA { 50% { fill: rgba(102,187,106,.5); } }
        .p2d-ret { fill: none; stroke: rgba(255,213,79,.8); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
        .p2d-linha { fill: none; stroke: #4fc3f7; stroke-width: 2.5px; vector-effect: non-scaling-stroke; }
        .p2d-ponto { fill: #4fc3f7; stroke: #fff; stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
        .p2d-ponto.primeiro { fill: #ffd54f; }
        .rb-ferr { display: inline-flex; border-radius: 10px; overflow: hidden; border: 1px solid rgba(255,255,255,.2); }
        .rb-ferr button { border: 0; background: rgba(255,255,255,.06); color: #fff; font: inherit; min-height: 40px; padding: 0 12px; cursor: pointer; }
        .rb-ferr button.on { background: #0288d1; }
        .rb-chk { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #cfd8dc; }
        @media (max-height: 500px) and (orientation: landscape) {
          .p2d { padding: 4px 4px 54px; }
          .p2d:has(~ .robo-folha.ao-lado) { padding: 4px calc(min(340px, 44%) + 12px) 4px 4px; }
          .robo-folha.ao-lado { width: min(340px, 44%); right: 6px; bottom: 6px; }
          .p2d ~ .robo-barra { bottom: 4px; padding: 5px 8px; gap: 6px; }
          .p2d ~ .robo-barra .rb-dica { display: none; }
          .p2d ~ .robo-barra .rb-b, .rb-ferr button { min-height: 36px; padding: 0 10px; font-size: 13px; }
        }
        @media (prefers-reduced-motion: reduce) { .p2d.entra, .p2d-com.ativa, .p2d-area.ativa { animation: none; } }`;
  }

  // ponteiro → cm do chão
  _p2dChao(svg, ev) {
    const P = this._p2d(), m = svg.getScreenCTM();
    if (!P || !m) return null;
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const q = pt.matrixTransform(m.inverse());
    return P.Ti(q.x, q.y);
  }

  _ligarP2d() {
    const svg = this.shadowRoot.querySelector(".p2d-svg"), P = this._p2d();
    if (!svg || !P) return;
    const camada = svg.querySelector(".p2d-desenho");
    const redesenhar = () => { if (camada) camada.innerHTML = this._p2dDesenhoSvg(); };
    redesenhar();
    svg.querySelectorAll(".p2d-com[data-com]").forEach((pol) => {
      const rot = [...svg.querySelectorAll(".p2d-rot[data-rot]")].find((t) => t.dataset.rot === pol.dataset.com);
      if (!rot) return;
      pol.addEventListener("pointerenter", () => rot.classList.add("mostra"));
      pol.addEventListener("pointerleave", () => rot.classList.remove("mostra"));
    });
    const baseEl = svg.querySelector(".p2d-base.arrastavel");
    if (baseEl) baseEl.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      baseEl.setPointerCapture(ev.pointerId);
      baseEl.classList.add("arrastando");
      let ultimo = null;
      const mover = (e) => { const c = this._p2dChao(svg, e); if (!c) return; ultimo = c; const [u, v] = P.T(c[0], c[1]); baseEl.setAttribute("transform", `translate(${u.toFixed(1)} ${v.toFixed(1)})`); };
      const solta = async () => {
        baseEl.removeEventListener("pointermove", mover);
        baseEl.classList.remove("arrastando");
        if (!ultimo) return;
        const r = this._robo(), base = [Math.round(ultimo[0]), Math.round(ultimo[1])], extra = { base_chao: base };
        if (r?.cam && Array.isArray(r.wh)) { // o ícone do 3D vai para o mesmo ponto do chão
          const [x, y] = this._p3d(base[0], base[1], 0) || [50, 50];
          extra.x = Math.round(x * 100) / 100; extra.y = Math.round(y * 100) / 100;
        }
        if (await this._roboGuardar(extra)) this._roboAviso("Posição da base salva (vale também na vista 3D).");
        this._render();
      };
      baseEl.addEventListener("pointermove", mover);
      baseEl.addEventListener("pointerup", solta, { once: true });
      baseEl.addEventListener("pointercancel", solta, { once: true });
    });
    if (this._modoCom) {
      svg.querySelectorAll(".p2d-com[data-com]").forEach((pol) => pol.addEventListener("click", (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const n = pol.dataset.com, sel = this._modoCom.sel;
        this._modoCom.sel = sel.includes(n) ? sel.filter((x) => x !== n) : [...sel, n];
        this._render();
      }));
      return;
    }
    if (!this._desenho) return;
    this._ligarDesenho(svg, (e) => this._p2dChao(svg, e), redesenhar, Math.max(P.box[2], P.box[3]) / 40);
  }

  // Desenho da área em cm do chão, igual na vista de cima e na perspectiva (só muda como o toque vira ponto do chão).
  // Retângulo: arrastar. Cantos: um toque por canto, lados retos (ou linha livre); tocar no 1º ponto fecha.
  _ligarDesenho(alvo, chaoDe, redesenhar, tol) {
    const d = this._desenho;
    if (!d) return;
    const r10 = (v) => Math.round(v);
    if ((d.ferramenta || "ret") === "ret") {
      alvo.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        const c0 = chaoDe(ev);
        if (!c0) return;
        const c = this._p2dPrender(c0, d); // canto no piso da casa (fora da casa vai para o cômodo mais perto)
        d.ret = { x1: r10(c[0]), y1: r10(c[1]), x2: r10(c[0]), y2: r10(c[1]) };
        alvo.setPointerCapture(ev.pointerId);
        const mover = (e) => { const q0 = chaoDe(e); if (q0) { const q = this._p2dPrender(q0, d); d.ret.x2 = r10(q[0]); d.ret.y2 = r10(q[1]); redesenhar(); } };
        alvo.addEventListener("pointermove", mover);
        const fim = () => { alvo.removeEventListener("pointermove", mover); this._render(); };
        alvo.addEventListener("pointerup", fim, { once: true });
        alvo.addEventListener("pointercancel", fim, { once: true });
      });
      return;
    }
    d.pts = d.pts || [];
    const encaixar = (c0) => {
      // a linha vai do ponto anterior até aqui e para na parede; porta/portal deixa passar
      const ult = d.pts[d.pts.length - 1];
      if (!ult) { const c = this._p2dPrender(c0, d); return [r10(c[0]), r10(c[1])]; }
      const q = d.livre ? c0 : Math.abs(c0[0] - ult[0]) >= Math.abs(c0[1] - ult[1]) ? [c0[0], ult[1]] : [ult[0], c0[1]];
      const f = this._p2dPrender(q, d, ult);
      return [r10(f[0]), r10(f[1])];
    };
    alvo.addEventListener("pointermove", (ev) => {
      if (d.fechado || !d.pts.length) return;
      const c = chaoDe(ev);
      if (c) { d.cursor = encaixar(c); redesenhar(); }
    });
    alvo.addEventListener("pointerdown", (ev) => {
      if (d.fechado) return;
      ev.preventDefault();
      const c = chaoDe(ev);
      if (!c) return;
      const p0 = d.pts[0];
      if (d.pts.length >= 3 && Math.hypot(c[0] - p0[0], c[1] - p0[1]) < tol) { this._p2dFechar(); return; }
      const ponto = encaixar(c);
      if (d.pts.some(p => p[0] === ponto[0] && p[1] === ponto[1])) return;
      d.pts.push(ponto);
      d.cursor = null;
      this._render();
    });
  }

  // Desenho preso ao piso (0.16.4): o que barra é PAREDE. Porta/portal/vão no chão (portas do Sweet Home com elevação
  // baixa) deixam passar para o cômodo vizinho; cômodos sem parede entre eles também. Fora da casa: as paredes de fora
  // barram. Ponto tocado fora de qualquer cômodo vai para o cômodo mais perto. "origem" = ponto anterior (linhas).
  _p2dPrender(c, d, origem = null) {
    const sh = this._config.sh3d || {};
    const pisos = (sh.comodos || []).filter((x) => Array.isArray(x.pontos) && x.pontos.length >= 3);
    if (!pisos.length) return c;
    const dentro = (p, pts) => { let a = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) a = !a; } return a; };
    const perto = (p, pts) => {
      let m = null;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, ay] = pts[j], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2)), q = [ax + t * dx, ay + t * dy], dd = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (!m || dd < m.d) m = { q, d: dd };
      }
      return m;
    };
    // paredes [x1,y1,x2,y2,altura,espessura] e passagens no chão (portas, folhas, porta de vidro, portais)
    const paredes = (sh.paredes || []).filter((w) => Array.isArray(w) && w.length >= 4);
    const vaos = (sh.portas || []).filter((v) => Number(v.elevacao || 0) < 10 && Number(v.largura) > 0);
    const naParede = (p) => paredes.some((w) => {
      const [ax, ay, bx, by] = w, esp = Math.max(4, Number(w[5]) || 10), dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
      const s = ((p[0] - ax) * dx + (p[1] - ay) * dy) / l, dist = Math.abs(-(p[0] - ax) * dy + (p[1] - ay) * dx) / l;
      if (s < -esp / 2 || s > l + esp / 2 || dist > esp / 2 + 1) return false;
      // está dentro de um vão de porta/portal nessa parede? então passa
      return !vaos.some((v) => {
        const sv = ((v.x - ax) * dx + (v.y - ay) * dy) / l, dv = Math.abs(-(v.x - ax) * dy + (v.y - ay) * dx) / l;
        return dv <= esp / 2 + 30 && Math.abs(s - sv) <= Number(v.largura) / 2;
      });
    });
    const noPiso = (p) => pisos.some((x) => dentro(p, x.pontos));
    // 1) o ponto em si: fora de todo cômodo → para o cômodo mais perto (3 cm para dentro)
    let alvo = c;
    if (!noPiso(alvo) && !(origem && !naParede(alvo))) {
      const sala = pisos.reduce((a, x) => (perto(c, x.pontos).d < perto(c, a.pontos).d ? x : a));
      const q = perto(c, sala.pontos).q, pts = sala.pontos, cx = pts.reduce((s2, p) => s2 + p[0], 0) / pts.length, cy = pts.reduce((s2, p) => s2 + p[1], 0) / pts.length;
      const l = Math.hypot(cx - q[0], cy - q[1]) || 1, q2 = [q[0] + ((cx - q[0]) / l) * 3, q[1] + ((cy - q[1]) / l) * 3];
      alvo = dentro(q2, pts) ? q2 : q;
    }
    if (!origem) return alvo;
    // 2) caminho do ponto anterior até ele: anda em passos de 2 cm; bateu em parede (sem vão) ou saiu do piso, para antes
    const L = Math.hypot(alvo[0] - origem[0], alvo[1] - origem[1]), n = Math.max(1, Math.ceil(L / 2));
    let ult = origem;
    // canto anterior EM CIMA de uma parede (tocado rente a ela): a linha pode sair da faixa dessa parede, mas só para
    // dentro do mesmo cômodo; atravessar para o outro lado continua barrado (antes ela "batia" na parede de onde saía)
    let preso = naParede(origem);
    const salasOrigem = preso ? pisos.filter((x) => dentro(origem, x.pontos)) : [];
    if (preso && !salasOrigem.length) {
      // Na borda exata, o teste de ponto interno pode excluir os dois lados.
      // Prefira o cômodo de onde veio a linha; no primeiro canto, o piso mais próximo.
      const anterior = d.pts?.at(-2);
      const distancias = pisos.map(sala => perto(origem, sala.pontos).d);
      const menor = Math.min(...distancias);
      const juntas = pisos.filter((sala, i) => distancias[i] <= menor + 0.01);
      const deOnde = anterior && juntas.find(sala => dentro(anterior, sala.pontos));
      salasOrigem.push(...(deOnde ? [deOnde] : juntas));
    }
    for (let i = 1; i <= n; i++) {
      const p = [origem[0] + ((alvo[0] - origem[0]) * i) / n, origem[1] + ((alvo[1] - origem[1]) * i) / n];
      if (preso) {
        if (naParede(p)) continue;
        preso = false;
        if (!salasOrigem.some((x) => dentro(p, x.pontos))) return origem;
      }
      if (naParede(p) || (!noPiso(p) && !vaos.some((v) => Math.hypot(p[0] - v.x, p[1] - v.y) <= Number(v.largura) / 2 + 15))) return ult;
      ult = p;
    }
    // Um lado pode acompanhar a face da parede dentro do mesmo piso.
    if (preso && salasOrigem.some(s => dentro(alvo, s.pontos))) return alvo;
    return ult;
  }

  _p2dFechar() {
    const d = this._desenho;
    if (!d || d.pts.length < 3) return;
    const pts = d.pts.slice(), primeiro = pts[0], ultimo = pts[pts.length - 1];
    const chega = (a, b) => {
      const fim = this._p2dPrender(b, d, a);
      return Math.round(fim[0]) === b[0] && Math.round(fim[1]) === b[1];
    };
    const ladoLivre = (a, b) => chega(a, b) || chega(b, a);
    if (!d.livre) { // último lado reto até o primeiro ponto: põe o canto que falta
      if (ultimo[0] !== primeiro[0] && ultimo[1] !== primeiro[1]) {
        const canto = [ultimo[0], primeiro[1]];
        if (!ladoLivre(ultimo, canto)) return;
        pts.push(canto);
      }
    }
    if (!coHousePoligonoValido(pts) || !ladoLivre(pts[pts.length - 1], primeiro)) return;
    d.pts = pts;
    d.fechado = true;
    d.cursor = null;
    this._render();
  }

  // Polígono em cm → zonas do robô: divide em retângulos (até 5) e converte cada um pela calibração do chão
  _p2dZonas(poly) {
    const cal = this._roboCalib();
    if (!cal?.chaoParaRobo || !coHousePoligonoValido(poly)) return [];
    const zonas = coHouseRetangulos(poly, 5).map((q) => {
      const c = [[q.x1, q.y1], [q.x2, q.y1], [q.x2, q.y2], [q.x1, q.y2]].map((p) => cal.chaoParaRobo(p[0], p[1]));
      const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => Math.round(v));
    });
    return zonas.every(z => z.every(Number.isFinite) && z[0] < z[2] && z[1] < z[3]) ? zonas : [];
  }

  async _p2dLimpar(poly, nome) {
    const r = this._robo(), zonas = this._p2dZonas(poly);
    if (!r || !zonas.length) { this._roboAviso("Calibre o robô no editor da planta antes de limpar uma área.", true); this._render(); return; }
    try {
      await this._hass.callService("co_vacuum", "clean_zone", { entity_id: r.entidade, zones: zonas, ...(nome ? { name: String(nome).slice(0, 40) } : {}) });
      this._roboAreaAtiva = { chao: poly, t: Date.now(), nome: nome || "" }; this._roboComodosAtivos = null;
      this._desenho = null;
      this._roboAberto = false;
      this._roboAviso(`${nome ? `«${nome}»` : "Área"} enviada${zonas.length > 1 ? ` (${zonas.length} partes)` : ""}. Se ele não sair (estava voltando à base), mande de novo quando ele chegar.`);
    } catch (e) {
      this._roboAviso(coHouseErroTexto(e, "Não deu para mandar a área.", "co_vacuum"), true);
    }
    this._ultimaAssinatura = null;
    this._render();
  }

  // área ativa (cm) desenhada também no 3D, quando a 2D fecha
  // A área (cm do chão) projetada pela câmera do render: mesma forma da vista de cima, sobre a perspectiva
  _p3dDesenhoHtml() {
    const d = this._desenho;
    if (!d) return "";
    const pr = (p) => this._p3d(p[0], p[1], 0) || [0, 0], pts = (l) => l.map((p) => pr(p).map((v) => v.toFixed(2)).join(",")).join(" ");
    const forma = this._p2dForma(), ferr = d.ferramenta || "ret";
    let svg = "";
    if (ferr === "ret") { const f = d.ret && [[d.ret.x1, d.ret.y1], [d.ret.x2, d.ret.y1], [d.ret.x2, d.ret.y2], [d.ret.x1, d.ret.y2]]; if (f) svg = `<polygon class="p3d-area" points="${pts(f)}"/>`; }
    else {
      const lista = d.pts || [], solto = d.cursor && !d.fechado ? [...lista, d.cursor] : lista;
      svg = d.fechado ? `<polygon class="p3d-area" points="${pts(lista)}"/>` : lista.length ? `<polyline class="p3d-linha" points="${pts(solto)}"/>` : "";
    }
    if (forma && coHouseRetangulos(forma, 5).length > 1) svg += coHouseRetangulos(forma, 5).map((q) => `<polygon class="p3d-ret" points="${pts([[q.x1, q.y1], [q.x2, q.y1], [q.x2, q.y2], [q.x1, q.y2]])}"/>`).join("");
    const pontos = ferr === "lapis" ? (d.pts || []).map((p, i) => { const [x, y] = pr(p); return `<i class="p3d-ponto${i === 0 ? " primeiro" : ""}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%"></i>`; }).join("") : "";
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${svg}</svg>${pontos}`;
  }

  // Leitura da área desenhada (cm do chão), em células de 10 cm: tamanho, cômodos e o que o robô não alcança.
  // "movel": embaixo de móvel apoiado no chão (mesma regra da máscara: base abaixo da altura do robô + margem);
  // "oculto": a câmera do render não vê (parede ou móvel na frente); "fora": fora do piso dos cômodos.
  _areaInfo(forma) {
    const sh = this._config.sh3d || {}, r = this._robo() || {}, cam = r.cam;
    const chave = JSON.stringify(forma);
    if (this._areaInfoCache?.chave === chave) return this._areaInfoCache.v;
    const dentro = ([x, y], pol) => { let a = false; for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) { const [xi, yi] = pol[i], [xj, yj] = pol[j]; if ((yi > y) !== (yj > y) && x < xi + ((y - yi) * (xj - xi)) / (yj - yi)) a = !a; } return a; };
    const caixa = (m) => { const c = Math.cos(m.ang || 0), s2 = Math.sin(m.ang || 0); return [[-m.w / 2, -m.d / 2], [m.w / 2, -m.d / 2], [m.w / 2, m.d / 2], [-m.w / 2, m.d / 2]].map(([u, v]) => [m.x + u * c - v * s2, m.y + u * s2 + v * c]); };
    const alt = Number.isFinite(+r.altura_cm) && +r.altura_cm > 0 ? +r.altura_cm : 10, mar = Number.isFinite(+r.margem_cm) && +r.margem_cm >= 0 ? +r.margem_cm : 0;
    const moveis = (sh.moveis || []).filter((m) => m && +m.w > 0 && +m.d > 0 && (!m.natal || this._natalAtivo())).map((m) => ({ ...m, el: +m.elev || 0, h: +m.h || 0, pts: caixa(m) }));
    const noChao = moveis.filter((m) => m.el < alt + mar && m.h >= 8);
    const comodos = (sh.comodos || []).filter((c) => Array.isArray(c.pontos) && c.pontos.length >= 3);
    const paredes = (sh.paredes || []).filter((w) => Array.isArray(w) && w.length >= 4);
    const portas = (sh.portas || []).filter((v) => +v.largura > 0);
    const cruza = (p, q, a, b) => { const rx = q[0] - p[0], ry = q[1] - p[1], sx = b[0] - a[0], sy = b[1] - a[1], den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) return null;
      const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / den, u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / den; return t > 1e-4 && t <= 1 && u >= 0 && u <= 1 ? t : null; };
    const C = cam ? [cam.x, cam.y] : null;
    const oculto = (pt) => {
      if (!C) return false;
      for (const w of paredes) {
        const t = cruza(pt, C, [w[0], w[1]], [w[2], w[3]]); if (t == null) continue;
        const z = t * cam.z, q = [pt[0] + (C[0] - pt[0]) * t, pt[1] + (C[1] - pt[1]) * t];
        if (z >= (+w[4] || 250)) continue;
        if (portas.some((v) => Math.hypot(q[0] - v.x, q[1] - v.y) <= v.largura / 2 && z >= (+v.elevacao || 0) && z <= (+v.elevacao || 0) + (+v.altura || 210))) continue;
        return true;
      }
      for (const m of moveis) for (let i = 0; i < 4; i++) { const t = cruza(pt, C, m.pts[i], m.pts[(i + 1) % 4]); if (t != null && t * cam.z > m.el && t * cam.z < m.el + m.h) return true; }
      return false;
    };
    const xs = forma.map((p) => p[0]), ys = forma.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const passo = Math.max(10, Math.ceil(Math.sqrt(((x1 - x0) * (y1 - y0)) / 6000)));
    let n = 0, nMovel = 0, nOculto = 0, nFora = 0; const nomes = new Map();
    for (let x = x0 + passo / 2; x < x1; x += passo) for (let y = y0 + passo / 2; y < y1; y += passo) {
      if (!dentro([x, y], forma)) continue;
      n++;
      const c = comodos.find((k) => dentro([x, y], k.pontos));
      if (!c) { nFora++; continue; }
      nomes.set(c.nome, (nomes.get(c.nome) || 0) + 1);
      if (noChao.some((m) => dentro([x, y], m.pts))) nMovel++;
      else if (oculto([x, y])) nOculto++;
    }
    const v = { larg: (x1 - x0) / 100, alt: (y1 - y0) / 100, m2: coHouseAreaCm2(forma) / 10000, partes: coHouseRetangulos(forma, 5).length,
      com: [...nomes].filter(([, q]) => q >= n * 0.05).sort((a, b) => b[1] - a[1]).map(([k]) => k),
      movel: n ? nMovel / n : 0, oculto: n ? nOculto / n : 0, fora: n ? nFora / n : 0 };
    this._areaInfoCache = { chave, v };
    return v;
  }

  // Barra do desenho de área no visual aprovado: em cima, vista e ferramentas; embaixo, leitura e ações
  _pvBarraArea() {
    const d = this._desenho, chao = this._areaNoChao(), ferr = d.ferramenta || "ret", vista = d.vista === "3d" ? "3d" : "cima";
    const ic = (i) => `<ha-icon icon="mdi:${i}"></ha-icon>`, e = (t) => this._escapeHtml(t);
    const forma = chao ? this._p2dForma() : null;
    const partes = forma ? this._p2dZonas(forma).length : 0;
    const pronto = chao ? partes > 0 : !!(d.ret && Math.abs(d.ret.x2 - d.ret.x1) > 0.4 && Math.abs(d.ret.y2 - d.ret.y1) > 0.4);
    const inf = forma ? this._areaInfo(forma) : null, pct = (v) => `${Math.round(v * 100)}%`, num = (v) => v.toFixed(1).replace(".", ",");
    const vistas = chao ? `<div class="sg vis" role="group" aria-label="Vista">${[["3d", "cube-outline", "Na planta"], ["cima", "floor-plan", "De cima"]].map(([v, i, t]) => `<button class="${vista === v ? "on" : ""}" aria-pressed="${vista === v}" data-rb="vista" data-v="${v}">${ic(i)}<span class="tx">${t}</span></button>`).join("")}</div><span class="div"></span>` : "";
    const ferrs = chao ? `<button class="${ferr === "ret" ? "on" : ""}" aria-pressed="${ferr === "ret"}" data-rb="ferr" data-ferr="ret" data-v="ret" title="Retângulo">${ic("vector-rectangle")}<span class="tx">Retângulo</span></button><button class="${ferr === "lapis" ? "on" : ""}" aria-pressed="${ferr === "lapis"}" data-rb="ferr" data-ferr="lapis" data-v="lapis" title="Cantos">${ic("vector-polyline")}<span class="tx">Cantos</span></button>
      ${ferr === "lapis" && !d.fechado ? `<span class="div"></span><button class="${d.livre ? "on" : ""}" aria-pressed="${!!d.livre}" data-rb="livre" title="Linha livre (sem cantos retos)">${ic("vector-line")}</button>${d.pts?.length ? `<button data-rb="ponto-desfazer" title="Desfazer o último ponto" aria-label="Desfazer o último ponto">${ic("undo")}</button>` : ""}${d.pts?.length >= 3 ? `<button data-rb="fechar-forma" title="Fechar a forma" aria-label="Fechar a forma">${ic("vector-polygon")}</button>` : ""}` : ""}`
      : `<small>${ic("gesture-tap-hold")} Arraste na planta para marcar</small>`;
    const avisos = !inf ? "" : [inf.oculto > 0.02 && vista === "3d" ? `<span class="aviso-a o">${ic("eye-off-outline")}${pct(inf.oculto)} escondido atrás de parede ou móvel · <a data-rb="vista" data-v="cima" role="button" tabindex="0">ver de cima</a></span>` : "",
      inf.oculto > 0.02 && vista === "cima" ? `<span class="aviso-a o fraco">${ic("eye-off-outline")}${pct(inf.oculto)} não aparece na planta em perspectiva</span>` : "",
      inf.movel > 0.02 ? `<span class="aviso-a m">${ic("sofa-outline")}${pct(inf.movel)} embaixo de móveis no chão: o robô contorna</span>` : "",
      inf.fora > 0.02 ? `<span class="aviso-a f">${ic("wall")}${pct(inf.fora)} fora do piso: ignorado</span>` : ""].join("");
    const dica = ferr === "lapis" && chao ? (d.pts?.length ? "Toque no próximo canto. Toque no primeiro ponto para fechar." : "Toque nos cantos da área; os lados ficam retos.") : "Arraste na planta para marcar.";
    const leitura = inf ? `<span class="leit"><span><b>${num(inf.larg)} × ${num(inf.alt)} m</b> · ${num(inf.m2)} m² · ${e(inf.com.length > 1 ? `${inf.com.slice(0, -1).join(", ")} e ${inf.com[inf.com.length - 1]}` : inf.com[0] || "—")}</span><small>o robô recebe ${partes} retângulo${partes > 1 ? "s" : ""}</small></span>`
      : `<small>${pronto ? "Área marcada." : dica}</small>`;
    const nome = pronto && d.salvando ? `<input class="rb-nome" maxlength="40" placeholder="Nome (ex.: Frente do sofá)" aria-label="Nome da área" value="${e(d.nome || "")}"><button class="pri" data-rb="salvar-ok">Guardar</button>` : "";
    const acoes = d.salvando && pronto ? `${nome}<button data-rb="cancelar">Cancelar</button>`
      : `<span class="sp"></span><button data-rb="cancelar">Cancelar</button>${this._hass?.user?.is_admin ? `<button data-rb="salvar" ${pronto ? "" : "disabled"}>${ic("bookmark-plus-outline")}<span class="tx">Guardar com nome</span></button>` : ""}<button class="pri" data-rb="enviar" ${pronto ? "" : "disabled"}>${ic("broom")}Limpar esta área</button>`;
    const msg = this._roboMsg ? `<span role="status" class="aviso-a${this._roboMsg.erro ? " f" : ""}">${e(this._roboMsg.texto)}</span>` : "";
    return `<div class="barra-area t vidro" role="toolbar" aria-label="Desenhar área">${vistas}${ferrs}</div>
      ${avisos || msg ? `<div class="avisos-a">${avisos}${msg}</div>` : ""}
      <div class="barra-area b vidro" role="toolbar" aria-label="Limpar área">${leitura}${acoes}</div>`;
  }

  _p3dAreaAtiva() {
    const a = this._roboAreaAtiva, r = this._robo();
    if (!a?.chao || !r?.cam || !Array.isArray(r.wh)) return "";
    const poli = (pl) => `<polygon class="ativa" points="${pl.map((p) => { const [x, y] = this._p3d(p[0], p[1], 0) || [0, 0]; return `${x.toFixed(2)},${y.toFixed(2)}`; }).join(" ")}"/>`;
    return `<svg class="comodos" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${(a.chaos || [a.chao]).map(poli).join("")}</svg>`;
  }

  _render() {
    this._roboAlvoExpira();
    if (!this.shadowRoot) return;
    const vez = (this._vezRender = (this._vezRender || 0) + 1);

    // Celular deitado: iPhones grandes passam de 900 px de largura, então vale a altura baixa.
    const isPhoneLandscape = window.innerHeight <= 500 && window.innerWidth > window.innerHeight;
    const isMobile = window.innerWidth <= 900 || isPhoneLandscape;
    const isPortrait = window.innerHeight > window.innerWidth;
    const forceShow = this._config.show_in_portrait === true;
    // Celular em pé (0.17): a planta ocupa a altura toda e desliza para os lados. portrait_warning: true = o aviso antigo
    const emPe = isMobile && isPortrait && !forceShow;
    const imagem = this._baseImage();
    if (this._imagemEnquadrada !== imagem) {
      this._imagemEnquadrada = imagem;
      this._caixaDe = this._caixa = this._imageRatio = this._encaixe = this._zoomV = null;
    }
    const avisoEmPe = emPe && this._config.portrait_warning === true;
    const resumo = this._modoResumo();
    // painel do robô ao lado (protótipo: .cv.com-painel): a planta encolhe; limpando, o painel é o compacto do canto
    const painelAoLado = !coFolhaEmbaixo() && this._pvRoboLado();

    // visual aprovado: enquadramento do protótipo (planta inteira, centralizada, sem deslocamento nem escala extra)
    const sceneOffsetX = resumo ? 0 : this._numCfg("scene_offset_x", 0);
    const sceneOffsetY = resumo ? 0 : this._numCfg("scene_offset_y", 0);
    const sceneScale = resumo ? 1 : this._numCfg("scene_scale", 1);
    const sceneOrigin = this._config.scene_origin || "center top";
    const shellMaxWidth = this._numCfg("shell_max_width", 1600);
    const ratio = this._imageRatio || this._numCfg("aspect_ratio", 2);

    const mobileHeightOffset = this._numCfg("mobile_height_offset", 0);
    const mobileFit = this._config.mobile_fit !== false && this._config.fit_screen !== false;
    // Recorte no celular (% da imagem: x0, y0, x1, y1): tira a margem vazia em volta da casa.
    const crop = Array.isArray(this._config.mobile_crop) && this._config.mobile_crop.length === 4
      ? this._config.mobile_crop.map(Number)
      : [1.5, 2.5, 98.5, 98];
    const cropW = (crop[2] - crop[0]) / 100;
    const cropH = (crop[3] - crop[1]) / 100;
    const cropCx = (crop[0] + crop[2]) / 2;
    const cropCy = (crop[1] + crop[3]) / 2;
    const fitHeight = "calc(100dvh - var(--header-height, 56px) - var(--co-mobile-height-offset) - env(safe-area-inset-bottom, 0px))";

    const iconDesktop = this._numCfg("icon_size_desktop", 40);
    const iconTablet = this._numCfg("icon_size_tablet", 34);
    const iconMobile = this._numCfg("icon_size_mobile", 28);
    const hitboxExtra = this._numCfg("icon_hitbox_extra", 18);

    const greetingWidth = this._numCfg("greeting_width", 230);
    const greetingWidthMobile = this._numCfg("greeting_width_mobile", 180);
    const greetingTop = this._numCfg("greeting_top", 14);
    const greetingTopMobile = this._numCfg("greeting_top_mobile", 11.8);
    const greetingLeft = this._numCfg("greeting_left", 14.5);
    const greetingLeftMobile = this._numCfg("greeting_left_mobile", 12.5);
    const greetingPadY = this._numCfg("greeting_padding_y", 8);
    const greetingPadX = this._numCfg("greeting_padding_x", 12);
    const greetingPadYMobile = this._numCfg("greeting_padding_y_mobile", 6);
    const greetingPadXMobile = this._numCfg("greeting_padding_x_mobile", 10);
    const greetingRadius = this._numCfg("greeting_radius", 11);
    const greetingRadiusMobile = this._numCfg("greeting_radius_mobile", 9);

    const html = `
      <style>
        :host {
          display: block;
          width: 100%;
          --co-floorplan-icon-size: ${iconDesktop}px;
          --co-floorplan-icon-on-color: #03a9f4;
          --co-floorplan-hitbox-extra: ${hitboxExtra}px;
          --co-floorplan-ratio: ${ratio};
          --co-mobile-height-offset: ${mobileHeightOffset}px;
        }

        ha-card {
          overflow: hidden;
          background: transparent;
          box-shadow: none;
          border: none;
        }

        .wrap {
          width: 100%;
          min-height: calc(100dvh - 76px);
          display: flex;
          align-items: flex-start;
          justify-content: center;
          background: #101010;
          overflow: hidden;
        }

        .floorplan-viewport {
          width: 100%;
          max-width: ${shellMaxWidth}px;
          position: relative;
          overflow: hidden;
          margin: 0 auto;
          background: #101010;
        }

        .floorplan-scene {
          width: 100%;
          position: relative;
          margin: 0 auto;
          line-height: 0;
          transform:
            translate(${sceneOffsetX}px, ${sceneOffsetY}px)
            scale(${sceneScale});
          transform-origin: ${this._escapeHtml(sceneOrigin)};
          will-change: transform;
        }

        .base-image {
          width: 100%;
          display: block;
          pointer-events: none;
          user-select: none;
          -webkit-user-drag: none;
        }

        /* Encaixe: planta inteira na área visível, sem rolagem (computador e celular). */
        ${mobileFit ? `
        .wrap {
          min-height: 0;
          height: ${fitHeight};
          align-items: flex-start;
          overflow: hidden;
        }

        .floorplan-viewport {
          width: 100%;
          max-width: none;
          height: ${fitHeight};
          overflow: hidden;
        }

        /* Encaixa a área recortada inteira na tela e centraliza a casa. */
        .floorplan-scene {
          position: absolute;
          left: 50%;
          top: 50%;
          margin: 0;
          width: min(calc(100% / ${cropW}), calc(${fitHeight} * var(--co-floorplan-ratio) / ${cropH}));
          aspect-ratio: var(--co-floorplan-ratio);
          transform: translate(-${cropCx}%, -${cropCy}%);
        }

        .base-image {
          width: 100%;
          height: 100%;
          object-fit: fill;
        }
        ` : ""}

${this._layerDefinitions(true).some((l) => l.piscar) ? `        .light-dif { position: absolute; inset: 0; pointer-events: none; mix-blend-mode: screen; }
        .light-dif img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; }
        .rgb-defs { position: absolute; width: 0; height: 0; overflow: hidden; }
        .light-dif .rgb-dif { position: absolute; inset: 0; isolation: isolate; filter: url(#co-rgb-limpa); }
        .light-dif .rgb-dif .rgb-acesa { mix-blend-mode: difference; }
        .pisca { animation: co-pisca-a var(--pt, 3.6s) linear infinite; }
        .pisca.pb { animation-name: co-pisca-b; }
        .pisca.m-suave { animation: co-pisca-suave var(--pt, 3.6s) ease-in infinite; }
        .pisca.m-pisca { animation: co-pisca-seco var(--pt, 3.6s) steps(1, end) infinite; }
        .pisca.m-aleatorio { animation: co-pisca-mix-a calc(var(--pt, 3.6s) * 4) linear infinite; }
        .pisca.m-aleatorio.pb { animation-name: co-pisca-mix-b; }
        /* colorido: as cores do render e as mesmas giradas (azul, amarelo, roxo), acendendo e apagando em vez;
           suave: acende devagar até o máximo e apaga; pisca: liga e desliga seco. --pb = brilho máximo (dimmer) */
        @keyframes co-pisca-a { 0%, 22% { opacity: var(--pb, 1); filter: none; } 25%, 47% { opacity: calc(var(--pb, 1) * .08); } 50%, 72% { opacity: var(--pb, 1); filter: hue-rotate(90deg) saturate(1.4); } 75%, 100% { opacity: calc(var(--pb, 1) * .08); } }
        @keyframes co-pisca-b { 0%, 22% { opacity: 0; } 25%, 47% { opacity: var(--pb, 1); filter: hue-rotate(200deg) saturate(1.6); } 50%, 72% { opacity: 0; } 75%, 97% { opacity: var(--pb, 1); filter: hue-rotate(290deg) saturate(1.5); } 100% { opacity: 0; } }
        @keyframes co-pisca-suave { 0% { opacity: calc(var(--pb, 1) * .05); } 85% { opacity: var(--pb, 1); } 100% { opacity: calc(var(--pb, 1) * .05); } }
        @keyframes co-pisca-seco { 0% { opacity: var(--pb, 1); } 50% { opacity: 0; } }
        /* aleatório: um ciclo longo e irregular que mistura piscadas secas, subida lenta e troca de cores (as duas cópias
           fora de compasso), como um pisca-pisca de verdade */
        @keyframes co-pisca-mix-a { 0% { opacity: var(--pb, 1); filter: none; } 4% { opacity: 0; } 7% { opacity: var(--pb, 1); } 10% { opacity: 0; } 13%, 24% { opacity: var(--pb, 1); filter: none; } 27% { opacity: calc(var(--pb, 1) * .05); } 45% { opacity: var(--pb, 1); filter: hue-rotate(90deg) saturate(1.4); } 52% { opacity: calc(var(--pb, 1) * .1); } 60% { opacity: var(--pb, 1); filter: none; } 62% { opacity: 0; } 64% { opacity: var(--pb, 1); } 66% { opacity: 0; } 68%, 80% { opacity: var(--pb, 1); filter: hue-rotate(40deg) saturate(1.3); } 92% { opacity: calc(var(--pb, 1) * .2); } 100% { opacity: var(--pb, 1); filter: none; } }
        @keyframes co-pisca-mix-b { 0%, 13% { opacity: 0; } 18%, 26% { opacity: var(--pb, 1); filter: hue-rotate(200deg) saturate(1.6); } 30%, 46% { opacity: 0; } 50% { opacity: var(--pb, 1); filter: hue-rotate(290deg) saturate(1.5); } 54% { opacity: 0; } 57% { opacity: var(--pb, 1); filter: hue-rotate(290deg) saturate(1.5); } 59%, 81% { opacity: 0; } 86% { opacity: var(--pb, 1); filter: hue-rotate(160deg) saturate(1.5); } 96%, 100% { opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { .pisca { animation: none; opacity: var(--pb, 1); } .pisca.pb { display: none; } }
` : ""}        .light-layer {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: fill;
          pointer-events: none;
          mix-blend-mode: lighten;
          user-select: none;
          -webkit-user-drag: none;
        }

        .light-button {
          position: absolute;
          transform: translate(-50%, -50%);
          display: flex;
          align-items: center;
          justify-content: center;
          width: calc(var(--icon-size) + var(--co-floorplan-hitbox-extra));
          height: calc(var(--icon-size) + var(--co-floorplan-hitbox-extra));
          padding: 0;
          border: 0;
          border-radius: 999px;
          background: transparent;
          color: var(--icon-color);
          cursor: pointer;
          line-height: 0;
          z-index: 20;
          pointer-events: auto;
          touch-action: manipulation;
          -webkit-tap-highlight-color: transparent;
        }

        .light-button ha-icon {
          --mdc-icon-size: var(--icon-size);
          filter: drop-shadow(0 2px 4px rgba(0,0,0,0.55));
          pointer-events: none;
        }

        .light-button.is-on ha-icon {
          filter:
            drop-shadow(0 0 5px var(--icon-glow, rgba(3,169,244,0.65)))
            drop-shadow(0 2px 4px rgba(0,0,0,0.55));
        }

        /* Áreas de toque livres (círculo/retângulo) e aparências invisível / ao passar o mouse */
        .co-cortina-bt.ap-invisivel > *, .co-cortina-bt.ap-hover > * { opacity: 0; transition: opacity .15s; }
        .co-cortina-bt.ap-hover:hover > *, .co-cortina-bt.ap-hover:focus-visible > *, .co-cortina-bt.ap-hover:active > * { opacity: 1; }
        .co-cortina-bt.area.ap-hover:hover, .co-cortina-bt.area:focus-visible { box-shadow: inset 0 0 0 2px rgba(255,255,255,.35) !important; }
        @media (hover: none) { .co-cortina-bt.ap-hover:hover:not(:active) > * { opacity: 0; } .co-cortina-bt.area.ap-hover:hover:not(:active) { box-shadow: none !important; } }
        .light-button.area { border-radius: 50%; }
        .light-button.ap-invisivel ha-icon, .ap-label { display: none; }
        .light-button.ap-hover:not(.area) ha-icon { opacity: 0; transition: opacity .15s; }
        .light-button.ap-hover:not(.area):hover ha-icon, .light-button.ap-hover:not(.area):focus-visible ha-icon { opacity: 1; }
        .light-button.ap-invisivel, .light-button.area.ap-hover { transition: background-color .15s, box-shadow .15s; }
        .light-button.area.ap-hover:hover { background: rgba(255,255,255,0.12); box-shadow: inset 0 0 0 2px rgba(255,255,255,0.35); }
        .light-button.ap-invisivel:active, .light-button.ap-hover:active { background: rgba(255,255,255,0.18); }
        @media (hover: none) { /* toque: "Ao passar" não mostra nada; o contorno só acende enquanto o dedo encosta */ .light-button.ap-hover:not(.area):hover ha-icon { opacity: 0; } .light-button.area.ap-hover:hover { background: none; box-shadow: none; }
          .light-button.ap-hover:active, .light-button.area.ap-hover:active { background: rgba(255,255,255,0.18); box-shadow: inset 0 0 0 2px rgba(255,255,255,0.35); } }

        .icon-label {
          position: absolute;
          top: 100%;
          left: 50%;
          transform: translate(-50%, -45%);
          font-size: max(10px, calc(var(--icon-size) * 0.62));
          font-weight: 800;
          line-height: 1;
          color: #fff;
          text-shadow: 0 1px 3px rgba(0,0,0,0.85);
          white-space: nowrap;
          pointer-events: none;
        }

        .icon-label.is-busy {
          transform: translate(-50%, 15%);
          padding: 2px 6px;
          border-radius: 6px;
          background: rgba(0,0,0,0.6);
          font-size: max(9px, calc(var(--icon-size) * 0.42));
          font-weight: 700;
        }

        .icon-label .swatch {
          display: inline-block;
          width: 1.4em;
          height: 0.9em;
          margin: 0 0.35em;
          border-radius: 3px;
          border: 1px solid rgba(255,255,255,0.75);
          vertical-align: -0.1em;
        }

        /* Fita RGB: mapa branco x cor (multiply) somado à planta (screen). */
        .rgb-layer {
          position: absolute;
          inset: 0;
          pointer-events: none;
          isolation: isolate;
          mix-blend-mode: screen;
        }

        .rgb-layer img {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: fill;
          user-select: none;
          -webkit-user-drag: none;
        }

${this._layerDefinitions().some((l) => l.mapBase) ? `        .rgb-defs { position: absolute; width: 0; height: 0; overflow: hidden; }
        .rgb-dif { position: absolute; inset: 0; isolation: isolate; filter: url(#co-rgb-limpa); }
        .rgb-dif .rgb-acesa { mix-blend-mode: difference; }

` : ""}        .rgb-tint {
          position: absolute;
          inset: 0;
          mix-blend-mode: multiply;
        }

        .greeting-card {
          position: absolute;
          top: ${greetingTop}%;
          left: ${greetingLeft}%;
          transform: translate(-50%, -50%);
          width: ${greetingWidth}px;
          padding: ${greetingPadY}px ${greetingPadX}px;
          z-index: 30;
          box-sizing: border-box;
          background: rgba(0,0,0,0.30);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: ${greetingRadius}px;
          text-align: center;
          color: #fff; /* sobre a imagem escura: branco também no tema claro */
          line-height: 1.18;
          backdrop-filter: blur(4px);
          pointer-events: none;
        }

        .greeting-title {
          font-size: 18px;
          font-weight: 700;
          margin-bottom: 3px;
        }

        .greeting-time {
          font-size: 23px;
          font-weight: 800;
          margin-bottom: 3px;
        }

        .greeting-date {
          font-size: 13px;
          opacity: 0.92;
        }

        .chips {
          position: absolute;
          left: 50%;
          bottom: 5.5%;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          z-index: 35;
          line-height: 1;
          white-space: nowrap;
        }

        .chip {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          min-height: 42px;
          padding: 0 18px;
          border-radius: 999px;
          color: #fff; /* sobre a imagem escura: branco também no tema claro */
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
          backdrop-filter: blur(6px);
          touch-action: manipulation;
          -webkit-tap-highlight-color: transparent;
        }

        .chip ha-icon {
          --mdc-icon-size: 23px;
        }

        .chip-neutral {
          background: rgba(255,255,255,0.14);
          border: 1px solid rgba(255,255,255,0.28);
        }

        .chip-neutral ha-icon {
          color: #ffc107;
        }

        .chip-danger {
          background: rgba(255,0,0,0.16);
          border: 1px solid rgba(255,0,0,0.34);
        }

        .chip-danger ha-icon {
          color: #f44336;
        }

        .portrait-card {
          min-height: calc(100dvh - 90px);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 28px;
          text-align: center;
          background: #101010;
          color: #fff; /* sobre a imagem escura: branco também no tema claro */
          border-radius: 0;
        }

        .phone-icon {
          font-size: 64px;
          margin-bottom: 18px;
          transform: rotate(90deg);
        }

        .portrait-title {
          font-size: 26px;
          font-weight: 800;
          margin-bottom: 8px;
        }

        .portrait-text {
          max-width: 320px;
          font-size: 16px;
          opacity: 0.75;
          line-height: 1.4;
        }

        @media (max-width: 900px) and (orientation: landscape), (max-height: 500px) and (orientation: landscape) {
          :host {
            --co-floorplan-icon-size: ${iconMobile}px;
          }


          .greeting-card {
            top: ${mobileFit ? `calc(${crop[1]}% + 6px)` : `${greetingTopMobile}%`};
            left: ${mobileFit ? `calc(${crop[0]}% + 8px)` : `${greetingLeftMobile}%`};
            transform: ${mobileFit ? "none" : "translate(-50%, -50%)"};
            width: ${greetingWidthMobile}px;
            padding: ${greetingPadYMobile}px ${greetingPadXMobile}px;
            border-radius: ${greetingRadiusMobile}px;
          }

          .greeting-title {
            font-size: 15px;
            margin-bottom: 2px;
          }

          .greeting-time {
            font-size: 19px;
            margin-bottom: 2px;
          }

          .greeting-date {
            font-size: 12px;
          }

          .chips {
            bottom: ${mobileFit ? `${100 - crop[3] + 1.5}%` : "4.5%"};
            gap: 8px;
          }

          .chip {
            min-height: 34px;
            padding: 0 12px;
            font-size: 12px;
            gap: 7px;
          }

          .chip ha-icon {
            --mdc-icon-size: 19px;
          }
        }

        @media (min-width: 901px) and (max-width: 1200px) {
          :host {
            --co-floorplan-icon-size: ${iconTablet}px;
          }
        }

        @media (max-width: 380px) and (orientation: landscape) {
          :host {
            --co-floorplan-icon-size: ${Math.max(20, iconMobile - 4)}px;
          }

          .chip {
            font-size: 12px;
            padding: 0 10px;
          }
        }${this._cssMedidores()}${this._cssEscala()}${this._cssRobo()}${this._cssComodos()}${this._cssP2d()}${resumo ? this._cssEnquadrar(fitHeight) : ""}${emPe && !avisoEmPe && !resumo ? `
        .wrap, .floorplan-viewport { height: ${fitHeight}; min-height: 0; }
        .pan { position: absolute; inset: 0; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
        .pan::-webkit-scrollbar { display: none; }
        .pan .floorplan-scene { position: relative; left: 0; top: 0; margin: 0; width: calc(${fitHeight} * var(--co-floorplan-ratio) / ${cropH}); aspect-ratio: var(--co-floorplan-ratio);
          transform: translate(-${crop[0]}%, -${crop[1]}%); }
        .dica-pe { position: absolute; z-index: 45; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: inline-flex; align-items: center; gap: 6px;
          padding: 8px 14px; border-radius: 999px; background: rgba(0,0,0,.62); color: #fff; font: 500 13px/1.2 system-ui, sans-serif; white-space: nowrap; pointer-events: none; --mdc-icon-size: 18px; }` : ""}
      </style>

      ${!this._config.image ? this._renderSetupHint() : avisoEmPe ? this._renderPortraitWarning() : `
        <ha-card>
          <div class="wrap${painelAoLado ? " com-painel" : ""}${resumo ? " com-resumo" : ""}${resumo === "cantos" ? " com-faixa" : ""}">
            <div class="floorplan-viewport"${resumo && this._folhaH ? ` style="--co-folha:${this._folhaH}px"` : ""}>${emPe && !resumo ? `<div class="pan">` : ""}${resumo ? `<div class="zoomer" style="${this._zoomCss()}">` : ""}
              <div class="floorplan-scene${this._desenho || this._modoCom ? " so-robo" : ""}"${this._mascaraPisoUrl() ? ` style="--mascara-piso:url('${this._escapeHtml(this._mascaraPisoUrl())}')"` : ""}>
                <img class="base-image" src="${this._escapeHtml(this._baseImage())}" alt="Planta da casa">
                ${this._renderLayers()}
                ${resumo ? "" : this._renderGreeting()}
                ${this._renderIcons()}
                ${resumo ? "" : this._renderLightChips()}${this._renderMedidores(!!resumo)}${this._renderRobo()}
              </div>${resumo ? `</div><button class="zoom-fit" data-zoom="fit"${this._zoomEstado().s > 1.01 ? "" : " hidden"} aria-label="Ver a casa inteira" title="Ver a casa inteira"><ha-icon icon="mdi:fit-to-screen-outline"></ha-icon></button>` : ""}${this._baseErro && this._baseErro === this._baseImage() ? `<div class="aviso-img" role="alert" style="position:absolute;inset:0;z-index:50;display:grid;place-content:center;gap:6px;padding:24px;text-align:center;background:#101010;color:#fff;font:500 15px/1.4 system-ui,sans-serif">
                Não deu para carregar a imagem da planta.<small style="color:#b0bec5;font-size:13px">Pode ser a rede: atualize a página. Se continuar, confira as imagens no item Casa › Configurar › Imagens.</small></div>` : ""}${emPe && !resumo ? `</div>${this._dicaEmPeVista ? "" : `<div class="dica-pe" aria-hidden="true"><ha-icon icon="mdi:gesture-swipe-horizontal"></ha-icon>Arraste para os lados · deite o celular para ver tudo</div>`}` : ""}${this._renderP2d()}${(this._desenho && !resumo) || (this._modoCom && !this._modoCom.noPainel) ? this._renderRoboFolha() : ""}
            </div>${this._renderPv(resumo, painelAoLado)}${resumo ? this._cssResumo() : ""}
          </div>
        </ha-card>
      `}
    `;
    this._aplicarHtml(html);

    this._syncImageRatio();
    if (vez !== this._vezRender) return;
    if (emPe && !resumo) this._ligarPan();
    if (resumo) {
      this._ligarZoom();
      this.shadowRoot.querySelector(".zoom-fit")?.addEventListener("click", (ev) => { ev.stopPropagation(); this._zoomReset(); });
      const vp = this.shadowRoot.querySelector(".floorplan-viewport");
      if (resumo === "cantos") this._observarEncaixe(vp);
      (globalThis.requestAnimationFrame || setTimeout)(() => { if (vez === this._vezRender) { if (resumo !== "cantos") this._medirFolha(vp); this._rotulosSemColisao(); } });
    }
    this.shadowRoot.querySelector(".base-image")?.addEventListener("error", () => {
      if (this._baseErro === this._baseImage()) return;
      this._baseErro = this._baseImage();
      this._render();
    }, { once: true }); // redesenhou no meio (proporção da imagem): os toques já foram ligados lá; ligar de novo duplicava

    this.shadowRoot.querySelectorAll(".light-button").forEach((btn) => {
      const entityId = btn.getAttribute("data-entity");
      const powerId = btn.getAttribute("data-power");
      const tap = btn.getAttribute("data-tap");
      const holdEntity = btn.getAttribute("data-hold-entity");
      // Segurar (13/12/2026): luz = detalhes nativos do HA, direto (tecla com "hold": os das lâmpadas dela; cor fixa: os do
      // seletor); ar = painel do card. Abrir NUNCA liga nada: luz atrás de um relé sem energia mostra o painel pequeno
      // com "Ligar para ajustar" (ação explícita; o HA não tem equivalente porque a lâmpada some até ligar).
      const details = () => (holdEntity ? this._abrirPainel(holdEntity, { power: this._energiaDaLuz(holdEntity), botao: entityId })
        : this._abrirPainel(entityId, { power: powerId, lightOnly: btn.getAttribute("data-light-only") === "1", botao: entityId }));
      // Segurar ~1 s abre os detalhes: tempo maior para um toque lento não virar "segurar".
      const cancelHold = () => this._cancelarEsperaDetalhes();
      btn.addEventListener("pointerdown", (ev) => {
        if (ev.button > 0) return; // botão direito / do meio
        cancelHold();
        this._apertouEm = { eid: entityId, t: Date.now() }; // por entidade: o botão pode ser redesenhado no meio
        const timer = setTimeout(() => {
          this._esperaDetalhes = null;
          if (this._zoomGesto) return; // estava ampliando ou arrastando a planta
          // o painel redesenha o card: o "click" do soltar chega num botão novo. A marca é do card, não do botão.
          this._seguradoAte = Date.now() + 1500;
          details();
        }, 1000);
        this._esperaDetalhes = {timer,x:ev.clientX,y:ev.clientY};
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach((name) => btn.addEventListener(name, cancelHold));
      btn.addEventListener("contextmenu", (ev) => ev.preventDefault());
      // teclado: Shift+Enter faz o mesmo que segurar (abre a cor / os detalhes)
      btn.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" || !ev.shiftKey) return;
        ev.preventDefault();
        ev.stopPropagation();
        details();
      });

      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (this._seguradoAte && Date.now() < this._seguradoAte) { this._seguradoAte = 0; return; } // fim de um "segurar"
        // clique de dedo ou mouse só vale se o toque COMEÇOU neste botão (ev.detail > 0; teclado tem 0). Sem isso, um
        // toque que começou na janela do HA ainda fechando e terminou aqui virava liga/desliga.
        const ap = this._apertouEm; this._apertouEm = null;
        if (ev.detail > 0 && !(ap && ap.eid === entityId && Date.now() - ap.t < 10000)) return;
        if (!powerId && ["unavailable", "unknown"].includes(this._state(entityId))) this._moreInfo(entityId);
        else if (tap === "more-info") this._abrirPainel(entityId);
        else if (powerId) this._powerTap(entityId, powerId, btn.getAttribute("data-light-only") === "1");
        else this._toggle(entityId);
      });

    });

    this._ligarPainel();
    this.shadowRoot.querySelectorAll(".medidor, .rs-med").forEach((btn) => btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this._moreInfo(btn.getAttribute("data-sensor"));
    }));

    this.shadowRoot.querySelectorAll("[data-action='turn-off-all']").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        // visual aprovado: apaga exatamente as luzes do contador. Visual antigo: como sempre foi (turn_off_all da casa).
        if (this._modoResumo()) {
          const ids = [...new Set(this._luzesAcesas().map((x) => x.apagar))];
          if (ids.length) this._callService("homeassistant", "turn_off", { entity_id: ids });
          return;
        }
        const all = this._config.turn_off_all;
        if (all) this._callService(all.split(".")[0], "turn_off", { entity_id: all });
        else this._callService("homeassistant", "turn_off", { entity_id: this._layerEntities().filter((e) => this._isOn(e)) });
      });
    });
    this._ligarRobo();
    this._ligarCortinas();
    this._ligarBrilho();
  }

  // Brilho dos aparelhos (teste, 29/12/2026): ar ligado acende uma luz colorida que bate nos móveis e para neles. Só carrega com sh3d.brilhos
  _ligarBrilho() {
    if (!this._config.sh3d?.brilhos?.length) { this._brilho?.fechar(); return; }
    if (this._brilho) { this._brilho.ligar(); return; }
    if (this._brilhoPedido) return;
    this._brilhoPedido = import("/co_house/static/co-house-brilho.js?v=9")
      .then((m) => { this._brilho = new m.CoBrilho(this); this._brilho.ligar(); })
      .catch((e) => console.warn("Co-House: brilho não carregou", e));
  }

  // Cortinas que se movem (piloto, 27/12/2026): só carrega o módulo se a configuração tiver sh3d.cortinas
  _ligarCortinas() {
    if (!(this._config.sh3d?.aberturas || this._config.sh3d?.cortinas)?.length) { this._cortinas?.fechar(); return; }
    if (this._cortinas) { this._cortinas.ligar(); return; }
    if (this._cortinasPedidas) return;
    this._cortinasPedidas = import("/co_house/static/co-house-cortinas.js?v=63")
      .then((m) => { this._cortinas = new m.CoCortinas(this); this._cortinas.ligar(); })
      .catch((e) => console.warn("Co-House: cortinas não carregaram", e));
  }
}

if (!customElements.get("co-house-card")) customElements.define("co-house-card", CoHouseCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "co-house-card")) window.customCards.push({
  type: "co-house-card",
  name: "Co-House",
  description: "Planta da casa com luzes acesas por imagem, Led RGB e ar-condicionado.",
});
