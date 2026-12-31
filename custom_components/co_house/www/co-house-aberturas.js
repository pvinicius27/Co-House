/*
  Co-House — tudo o que se move num vão: cortina, persiana, janela, porta e portão (27/12/2026).

  Só dados e contas (sem tela): a biblioteca de modelos, os tecidos e o reconhecimento do que veio do Sweet Home.
  O desenho fica em co-house-cortinas.js; o editor (co-house-panel.js) usa esta mesma lista.

  sh3d.aberturas = [{ id, nome, comodo:[], tipo, p0:[x,y], p1:[x,y], z0, z1, origem, camadas:[{ tecido, nome, cor, passa, o, entidade, inverter }] }]
    tipo: uma chave de MODELOS; p0 → p1: da esquerda para a direita de quem está DENTRO olhando para o vão (cm da casa)
    porta, janela e portão têm também: folhas:[{ f0, f1, o, e, d0, d1, vidro, perfil, … }] (ver folhasPadrao), giro (graus da abertura
    toda), abre (% da abertura de quem corre) e parada (0–100: onde fica sem motor nem sensor). Quem gira, gira sempre para o lado de dentro de p0 → p1.
    origem: "peca" (cortina desenhada no Sweet Home), "janela" (sugerida pelo vão) ou "manual"
  (sh3d.cortinas é o nome do piloto: continua sendo lido.)
*/

// eixo: "lados" (corre na horizontal), "sobe" (recolhe para cima), "gira" e "desliza" (peças rígidas)
// pronto: já tem desenho. Os outros estão mapeados: o editor não oferece, e a entidade certa já é conhecida
export const MODELOS = {
  centro: { nome: "Cortina que abre no meio", classe: "cortina", eixo: "lados", lados: [-1, 1], camadas: 2, recolhido: 0.23, pronto: true },
  direita: { nome: "Cortina que corre para a direita", classe: "cortina", eixo: "lados", lados: [1], camadas: 2, recolhido: 0.23, pronto: true },
  esquerda: { nome: "Cortina que corre para a esquerda", classe: "cortina", eixo: "lados", lados: [-1], camadas: 2, recolhido: 0.23, pronto: true },
  rolo: { nome: "Persiana de rolo", classe: "persiana", eixo: "sobe", camadas: 1, recolhido: 0, pronto: true },
  mista: { nome: "Persiana mista (manual + motor)", classe: "persiana", eixo: "sobe", camadas: 2, recolhido: 0, partes: true, pronto: true }, // dois rolos lado a lado: ver partesDe
  romana: { nome: "Persiana romana", classe: "persiana", eixo: "sobe", camadas: 1, recolhido: 0.14, pronto: true },
  horizontal: { nome: "Persiana de lâminas horizontais", classe: "persiana", eixo: "sobe", camadas: 1, recolhido: 0.1, pronto: true },
  vertical: { nome: "Persiana de lâminas verticais", classe: "persiana", eixo: "lados", lados: [1], camadas: 1, recolhido: 0.14, pronto: true },
  metalica: { nome: "Persiana integrada (de enrolar)", classe: "persiana", eixo: "sobe", camadas: 1, recolhido: 0, pronto: true },
  "janela-correr": { nome: "Janela de correr", classe: "janela", eixo: "desliza", camadas: 1, rigida: true, pronto: true },
  "janela-abrir": { nome: "Janela de abrir", classe: "janela", eixo: "gira", camadas: 1, rigida: true, pronto: true },
  "janela-basculante": { nome: "Janela basculante", classe: "janela", eixo: "gira", camadas: 1, rigida: true, pronto: true },
  "janela-maximo-ar": { nome: "Janela máximo-ar", classe: "janela", eixo: "gira", camadas: 1, rigida: true, pronto: true }, // abre para fora pela borda de baixo (banheiro)
  "janela-guilhotina": { nome: "Janela que sobe", classe: "janela", eixo: "desliza", camadas: 1, rigida: true, pronto: true },
  "porta-abrir": { nome: "Porta de abrir", classe: "porta", eixo: "gira", camadas: 1, rigida: true, pronto: true },
  "porta-dupla": { nome: "Porta de duas folhas", classe: "porta", eixo: "gira", camadas: 1, rigida: true, pronto: true },
  "porta-correr": { nome: "Porta de correr", classe: "porta", eixo: "desliza", camadas: 1, rigida: true, pronto: true },
  "porta-correr-6": { nome: "Porta de correr de 6 folhas (abre no meio)", classe: "porta", eixo: "desliza", camadas: 1, rigida: true, pronto: true }, // 3 para cada lado
  "porta-sanfonada": { nome: "Porta sanfonada", classe: "porta", eixo: "desliza", camadas: 1, rigida: true, pronto: true },
  "vidro-laminas": { nome: "Vidro em lâminas (varanda)", classe: "janela", eixo: "desliza", camadas: 1, rigida: true, pronto: true },
  "vidro-fixo": { nome: "Só vidro (não abre)", classe: "janela", eixo: "desliza", camadas: 1, rigida: true, fixa: true, pronto: true }, // não se move: sem ícone e sem aparelho
  "portao-correr": { nome: "Portão de correr", classe: "portao", eixo: "desliza", camadas: 1, rigida: true, pronto: true },
  "portao-basculante": { nome: "Portão basculante", classe: "portao", eixo: "gira", camadas: 1, rigida: true, pronto: true },
  "portao-enrolar": { nome: "Portão de enrolar", classe: "portao", eixo: "sobe", camadas: 1, recolhido: 0, desenho: "metalica", pronto: true },
  "portao-abrir": { nome: "Portão de duas folhas", classe: "portao", eixo: "gira", camadas: 1, rigida: true, pronto: true },
};

// passa: quanto se vê através (a luz que atravessa sai daqui: ver luzPassa no desenho)
export const TECIDOS = {
  blackout: { nome: "Blackout", cor: [166, 171, 176], passa: 0, dobra: 12, amp: 2.1 },
  linho: { nome: "Linho", cor: [228, 218, 200], passa: 0.2, dobra: 13, amp: 1.8 },
  voil: { nome: "Voil (bem transparente)", cor: [240, 238, 232], passa: 0.45, dobra: 11, amp: 1.6 },
  translucido: { nome: "Tela translúcida", cor: [226, 219, 202], passa: 0.25, dobra: 13, amp: 1.8 },
  laminas: { nome: "Lâminas", cor: [222, 220, 214], passa: 0.06, dobra: 9, amp: 1 },
  metal: { nome: "Metal", cor: [196, 200, 204], passa: 0, dobra: 9, amp: 1 },
};
const PADRAO = { cortina: ["blackout", "linho"], rolo: ["blackout"], mista: ["blackout", "blackout"], romana: ["linho"], horizontal: ["laminas"], vertical: ["laminas"], metalica: ["metal"], "portao-enrolar": ["metal"] };

export const ehRigida = (tipo) => !!MODELOS[tipo]?.rigida;
export const ehVidro = (a) => !!a.folhas?.length && a.folhas.every((f) => f.vidro || f.caixa || f.marco); // a caixa da persiana embutida e o marco não barram a luz do vão
export const CORES_FOLHA = { porta: [205, 176, 142], janela: [236, 239, 238], portao: [196, 200, 204] };

export const novaCamada = (tecido, o) => { const t = TECIDOS[tecido] || TECIDOS.linho; return { tecido, nome: t.nome.replace(/ \(.*/, ""), cor: [...t.cor], passa: t.passa, dobra: t.dobra, amp: t.amp, o }; };
export function camadasPadrao(tipo, tecidos) {
  const m = MODELOS[tipo], l = (tecidos?.length ? tecidos : PADRAO[m.classe === "cortina" ? "cortina" : tipo] || ["linho"]).slice(0, m.camadas);
  if (m.partes) return l.map((t, i) => ({ ...novaCamada(t, 6.5), nome: i ? "Parte manual" : "Parte com motor" }));
  return l.map((t, i) => novaCamada(t, m.classe === "cortina" ? 3.2 + 6.2 * i : tipo === "metalica" || tipo === "portao-enrolar" ? 2 : 6.5)); // a 1ª camada é a mais perto do vidro
}

/* Persiana mista (29/12/2026): dois rolos lado a lado na mesma janela, cada um sobe sozinho. camadas[0] = parte com motor,
   camadas[1] = parte manual (parada: 0–100, onde ela fica; ganha entidade no dia em que tiver motor ou sensor).
   divisao = { lado: 0 esquerda | 1 direita (de quem está dentro), largura: cm } da parte manual; sem ela, 15% da largura.
   Devolve o trecho [de, até] de cada camada, em cm; null = não é dividida */
export function partesDe(a, L) {
  if (!MODELOS[a.tipo]?.partes) return null;
  const m = Math.max(Math.min(10, L / 2), Math.min(L - 10, a.divisao?.largura ?? L * 0.15));
  return a.divisao?.lado ? [[0, L - m], [L - m, L]] : [[m, L], [0, m]];
}
const MANUAL = /manual|corrente/, COM_MOTOR = /motor|automat|eletric/;

/* ---------- contas da planta ---------- */
export const noPoligono = (pts, x, y) => pts.reduce((r, a, i) => { const b = pts[(i + 1) % pts.length]; return (a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !r : r; }, false);
const area = (pts) => Math.abs(pts.reduce((s, a, i) => { const b = pts[(i + 1) % pts.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const limpo = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const r1 = (v) => Math.round(v * 10) / 10;

export const EH_CORTINA = /cortina|persiana|blackout|curtain|blind|drape|shade|vorhang|rideau|store\b|tenda|roller shutter/i;
export const VIDRO_QUE_CORRE = /cortinas? de vidro|glass curtain|fechamento de vidro|envidra[cç]amento/i; // tem "cortina" no nome, mas é vidro
export const ehCortina = (nome) => EH_CORTINA.test(nome || "") && !VIDRO_QUE_CORRE.test(nome || "");
const EH_JANELA = /janela|window|fenster|fen[eê]tre|ventana|finestra|vidro|glass/i;
export const ehJanela = (p) => EH_JANELA.test(`${p.nome} ${p.cat || ""}`);

// Quanto cômodo há daquele ponto para lá (cm, até 200)
const fundura = (k, x, y, n) => { let d = 0; while (d < 200 && noPoligono(k.pontos, x + n[0] * (d + 5), y + n[1] * (d + 5))) d += 5; return d; };

// De que lado do vão fica o cômodo da cortina: { u (ao longo), n (para dentro), comodo, face: distância do vão até a parede }
export function ladoDeDentro(sh, vao, perto) {
  const u0 = [Math.cos(vao.angulo || 0), Math.sin(vao.angulo || 0)], op = [];
  for (const s of [1, -1]) {
    const n = [-u0[1] * s, u0[0] * s];
    for (let d = 2; d <= 40; d += 0.5) {
      const x = vao.x + n[0] * d, y = vao.y + n[1] * d, k = (sh.comodos || []).filter((c) => noPoligono(c.pontos, x, y)).sort((a, b) => area(a.pontos) - area(b.pontos))[0];
      if (k) { op.push({ u: [n[1], -n[0]], n, comodo: k, face: d, perto: perto ? (perto[0] - vao.x) * n[0] + (perto[1] - vao.y) * n[1] : 0 }); break; }
    }
  }
  if (!op.length) return null;
  // vão dentro do cômodo (vidro da varanda recuado do contorno): os dois lados dão o mesmo nome; o de dentro é o que tem mais espaço
  if (op.length > 1 && op[0].comodo === op[1].comodo) return op.sort((a, b) => fundura(b.comodo, vao.x, vao.y, b.n) - fundura(a.comodo, vao.x, vao.y, a.n))[0];
  // com a peça desenhada, é o lado dela; sem peça, o cômodo maior (a varanda fica do lado de fora)
  return op.sort((a, b) => (perto ? b.perto - a.perto : area(b.comodo.pontos) - area(a.comodo.pontos)))[0];
}

// Até onde a parede vai, para cada lado do meio do vão (cm), dentro do cômodo e sem parede no caminho
function folga(sh, vao, l) {
  const o = l.face + 8, anda = (s) => {
    let d = 0;
    while (d < 600) {
      const x = vao.x + l.u[0] * s * (d + 2) + l.n[0] * o, y = vao.y + l.u[1] * s * (d + 2) + l.n[1] * o;
      if (!(sh.comodos || []).some((c) => c.nome === l.comodo.nome && noPoligono(c.pontos, x, y))) break;
      d += 2;
    }
    return d;
  };
  return [anda(-1), anda(1)];
}

const nomeDe = (tipo, comodo) => `${tipo === "metalica" ? "Persiana integrada" : MODELOS[tipo].classe === "persiana" ? "Persiana" : "Cortina"} · ${comodo}`;
const novoId = (usados, base) => { const b = limpo(base).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "vao"; let k = b, i = 2; while (usados.has(k)) k = `${b}-${i++}`; usados.add(k); return k; };

// Uma cortina no tamanho que costuma ter naquela janela (a pessoa ajusta no editor)
export function pelaJanela(sh, vao, tipo, usados = new Set()) {
  const l = ladoDeDentro(sh, vao);
  if (!l) return null;
  const teto = sh.alturaParede || Math.max(...(sh.paredes || []).map((w) => w[4]), 250), pano = MODELOS[tipo].classe === "cortina";
  const [e, d] = folga(sh, vao, l), sobra = pano ? 25 : tipo === "metalica" ? 0 : 6, meio = vao.largura / 2;
  const a = -Math.min(e || meio, meio + sobra), b = Math.min(d || meio, meio + sobra);
  const no = (s) => [r1(vao.x + l.u[0] * s + l.n[0] * l.face), r1(vao.y + l.u[1] * s + l.n[1] * l.face)];
  const elev = vao.elevacao || 0, topo = elev + vao.altura;
  return { id: novoId(usados, `${tipo}-${l.comodo.nome}`), nome: nomeDe(tipo, l.comodo.nome), comodo: [l.comodo.nome], tipo, origem: "janela", p0: no(a), p1: no(b),
    z0: pano ? 1 : Math.max(1, r1(elev - (elev > 10 && tipo !== "metalica" ? 8 : 0))), z1: pano ? teto : Math.min(teto, r1(topo + (tipo === "metalica" ? 0 : 10))), camadas: camadasPadrao(tipo) };
}

function tipoPeloNome(nome, pecas, larg) {
  const t = limpo(nome);
  if (/roman/.test(t)) return ["romana", true];
  if (/vertical/.test(t)) return ["vertical", true];
  if (/metal|aluminio|enrolar|shutter|integrad/.test(t)) return ["metalica", true];
  if (/horizontal|lamina|venezian|veneti/.test(t)) return ["horizontal", true];
  if (/\bmist[ao]\b/.test(t) || (pecas.some((p) => MANUAL.test(limpo(p.nome)) && !COM_MOTOR.test(limpo(p.nome))) && pecas.some((p) => COM_MOTOR.test(limpo(p.nome)) && !MANUAL.test(limpo(p.nome))))) return ["mista", true];
  if (/\brol[oo]|roller|cassete/.test(t) || (/persiana|blind/.test(t) && !/cortina|curtain/.test(t))) return ["rolo", /rol|cassete/.test(t)];
  if (/centro|meio|dupla|center/.test(t)) return ["centro", true];
  if (/direita|right/.test(t)) return ["direita", true];
  if (/esquerda|left/.test(t)) return ["esquerda", true];
  // o nome não diz: panos recolhidos (peças mais estreitas) mostram para que lado a cortina corre
  const curtas = pecas.filter((p) => p.s1 - p.s0 < larg * 0.85 && !p.trilho);
  if (curtas.length) {
    const dir = curtas.some((p) => p.s1 > larg / 2 - 6), esq = curtas.some((p) => p.s0 < -larg / 2 + 6);
    if (dir !== esq) return [dir ? "direita" : "esquerda", true];
  }
  return ["centro", false];
}

// Cortinas desenhadas no Sweet Home → aberturas. Peças do mesmo vão (trilho, blackout, linho, posições) viram uma só
export function pelasPecas(sh, usados = new Set()) {
  const vaos = sh.portas || [], porVao = new Map();
  for (const p of sh.cortinas_pecas || []) {
    const v = vaos.map((q) => {
      const u = [Math.cos(q.angulo || 0), Math.sin(q.angulo || 0)], dx = p.x - q.x, dy = p.y - q.y;
      return { q, ao: Math.abs(dx * u[0] + dy * u[1]), fora: Math.abs(-dx * u[1] + dy * u[0]), par: Math.abs(Math.cos((p.ang || 0) - (q.angulo || 0))) };
    }).filter((c) => c.fora < 45 && c.par > 0.9 && c.ao < c.q.largura / 2 + p.w / 2).sort((a, b) => a.ao + a.fora - b.ao - b.fora)[0];
    if (!v) continue; // longe de qualquer janela: a pessoa põe à mão
    (porVao.get(v.q) || porVao.set(v.q, []).get(v.q)).push(p);
  }
  const out = [];
  for (const [vao, ps] of porVao) {
    const m = ps.reduce((a, p) => [a[0] + p.x / ps.length, a[1] + p.y / ps.length], [0, 0]), l = ladoDeDentro(sh, vao, m);
    if (!l) continue;
    const it = ps.map((p) => {
      const dx = p.x - vao.x, dy = p.y - vao.y, s = dx * l.u[0] + dy * l.u[1];
      return { ...p, s0: s - p.w / 2, s1: s + p.w / 2, o: dx * l.n[0] + dy * l.n[1], z0: p.elev, z1: p.elev + p.h, trilho: /trilho|cassete|varao|rail|rod|cassette|mecanismo/.test(limpo(p.nome)) };
    });
    const s0 = Math.min(...it.map((p) => p.s0)), s1 = Math.max(...it.map((p) => p.s1)), larg = s1 - s0, nomes = ps.map((p) => p.nome).join(" ");
    const panos = it.filter((p) => !p.trilho), [tipo, certo] = tipoPeloNome(nomes, it.map((p) => ({ ...p, s0: p.s0 - (s0 + s1) / 2, s1: p.s1 - (s0 + s1) / 2 })), larg);
    // de fora para dentro: um tecido por distância da parede
    const faixas = [];
    for (const p of panos.sort((a, b) => a.o - b.o)) if (!faixas.length || p.o - faixas[faixas.length - 1].o > 2.5) faixas.push(p);
    const tecido = (p, i, n) => { const t = limpo(p.nome); return /blackout|black-out|blecaute/.test(t) ? "blackout" : /voil|voal|sheer/.test(t) ? "voil" : /linho|linen|forro/.test(t) ? "linho" : MODELOS[tipo].classe === "cortina" ? (n > 1 && i === 0 ? "blackout" : "linho") : (PADRAO[tipo] || ["linho"])[0]; };
    // mista: cada parte tem a sua peça, uma ao lado da outra (não uma atrás da outra)
    const so = (sim, nao) => it.filter((p) => sim.test(limpo(p.nome)) && !nao.test(limpo(p.nome))), man = so(MANUAL, COM_MOTOR), mot = so(COM_MOTOR, MANUAL), duas = tipo === "mista" && man.length && mot.length;
    const ext = (l) => [Math.min(...l.map((p) => p.s0)), Math.max(...l.map((p) => p.s1))], [m0, m1] = duas ? ext(man) : [0, 0], divisao = duas ? { lado: m0 + m1 > ext(mot)[0] + ext(mot)[1] ? 1 : 0, largura: r1(m1 - m0) } : null;
    const usa = duas ? [mot, man].map((l) => l.find((p) => !p.trilho) || l[0]) : (faixas.length ? faixas : it).slice(0, MODELOS[tipo].camadas), base = camadasPadrao(tipo, usa.map((p, i) => tecido(p, i, usa.length)));
    if (tipo === "mista") base.forEach((c, i) => { c.nome = i ? "Parte manual" : "Parte com motor"; });
    base.forEach((c, i) => { const cor = usa[i]?.cor; if (cor) c.cor = cor; });
    const c0 = (s) => [r1(vao.x + l.u[0] * s + l.n[0] * l.face), r1(vao.y + l.u[1] * s + l.n[1] * l.face)];
    const dizTecido = usa.some((p) => /blackout|black-out|blecaute|voil|voal|linho|linen|sheer|forro/.test(limpo(p.nome)));
    out.push({ id: novoId(usados, `${tipo}-${l.comodo.nome}`), nome: nomeDe(tipo, l.comodo.nome), comodo: [l.comodo.nome], tipo, origem: "peca", p0: c0(s0), p1: c0(s1),
      z0: r1(Math.max(0, Math.min(...it.map((p) => p.z0)))), z1: r1(Math.max(...it.map((p) => p.z1))), camadas: base, ...(divisao ? { divisao } : {}), ...(certo && (dizTecido || duas) ? {} : { conferir: true }) });
  }
  return out;
}

const meio = (a) => [(a.p0[0] + a.p1[0]) / 2, (a.p0[1] + a.p1[1]) / 2];
// A parede onde está a peça: { o: do p0→p1 até o meio da parede (para dentro é +), m: metade da espessura } ou null
export function paredeDe(sh, a, ate = 40) {
  const L = Math.hypot(a.p1[0] - a.p0[0], a.p1[1] - a.p0[1]) || 1, n = [-(a.p1[1] - a.p0[1]) / L, (a.p1[0] - a.p0[0]) / L], [x, y] = meio(a);
  let r = null;
  for (const [xa, ya, xb, yb, , es] of sh?.paredes || []) {
    const l = Math.hypot(xb - xa, yb - ya) || 1, s = ((x - xa) * (xb - xa) + (y - ya) * (yb - ya)) / l, o = (xa - x) * n[0] + (ya - y) * n[1];
    if (s < -5 || s > l + 5 || Math.abs((xb - xa) * n[0] + (yb - ya) * n[1]) / l > 0.05 || Math.abs(o) > ate) continue;
    if (!r || Math.abs(o) < Math.abs(r.o)) r = { o, m: (es || 10) / 2 };
  }
  return r;
}
/* Cada peça no lugar certo, qualquer que seja a planta (29/12/2026). Só monta o desenho: não muda o que está salvo.
   - cortina e persiana: sempre do lado de dentro, encostadas na face da parede (o vidro da varanda pode estar recuado dela);
   - persiana de rolo: a caixa (ROLO x ROLO cm) fica logo acima do vão e o tecido desce rente à janela;
   - janela: dentro da espessura da parede, sem passar para o cômodo. */
export const ROLO = 10;
const RECUO = 2, lim2 = (v, x, y) => Math.max(x, Math.min(y, v)); // cm da face da parede até a janela
export function assentar(a, sh) {
  const L = Math.hypot(a.p1[0] - a.p0[0], a.p1[1] - a.p0[1]);
  if (!L) return a;
  const normal = () => [-(a.p1[1] - a.p0[1]) / L, (a.p1[0] - a.p0[0]) / L], anda = (p, n, d) => [r1(p[0] + n[0] * d), r1(p[1] + n[1] * d)];
  let n = normal();
  if (ehRigida(a.tipo)) {
    if (MODELOS[a.tipo].classe !== "janela" || !a.folhas?.length) return a;
    const w = paredeDe(sh, a, 15);
    if (!w) return a;
    const fora = w.o - w.m + 0.3, dentro = w.o + w.m - Math.min(RECUO, w.m * 0.5); // recuada da face de dentro
    const de = Math.min(...a.folhas.map((f) => (f.o || 0) - (f.e || 4) / 2)), ate = Math.max(...a.folhas.map((f) => (f.o || 0) + (f.e || 4) / 2));
    if (de >= fora - 0.05 && ate <= dentro + 0.05) return a;
    const k = Math.min(1, (dentro - fora) / (ate - de)), c = (de + ate) / 2, novo = lim2(c, fora + ((ate - de) * k) / 2, dentro - ((ate - de) * k) / 2) - w.o;
    return { ...a, p0: anda(a.p0, n, w.o), p1: anda(a.p1, n, w.o), folhas: a.folhas.map((f) => ({ ...f, o: +(((f.o || 0) - c) * k + novo).toFixed(2), e: +((f.e || 4) * k).toFixed(2) })) };
  }
  const k = (sh?.comodos || []).find((c) => [].concat(a.comodo).includes(c.nome)), v = vaoDe(sh, a);
  if (k) { // guardada virada para a rua (vão recuado, lido antes desta data): volta para dentro
    const [x, y] = meio(a), tras = fundura(k, x, y, [-n[0], -n[1]]);
    if (tras >= 40 && fundura(k, x, y, n) * 2 <= tras) { a = { ...a, p0: a.p1, p1: a.p0, tipo: { direita: "esquerda", esquerda: "direita" }[a.tipo] || a.tipo, ...(a.divisao ? { divisao: { ...a.divisao, lado: a.divisao.lado ? 0 : 1 } } : {}) }; n = normal(); }
  }
  const w = v && paredeDe(sh, a, 30);
  if (w && Math.abs(w.o + w.m) > 0.4) a = { ...a, p0: anda(a.p0, n, w.o + w.m), p1: anda(a.p1, n, w.o + w.m) };
  if (a.tipo === "rolo" || a.tipo === "mista") {
    const teto = sh?.alturaParede || Math.max(...(sh?.paredes || []).map((q) => q[4]), 250), topo = v ? (v.elevacao || 0) + v.altura : 0;
    a = { ...a, z1: Math.max(a.z1, Math.min(teto, topo + ROLO)), camadas: a.camadas.map((c, i) => ({ ...c, o: 1.5 + (a.tipo === "mista" ? 0 : 3 * i) })) };
  }
  return a;
}
// Buraco na parede e vidro desenhados como duas peças no mesmo lugar são UMA janela: vale a peça que tem a folha (a medida é a
// dela). Mesmo lugar = paralelas, até 40 cm uma da outra e uma cobrindo a outra quase toda, na largura e na altura
export function janelaDo(sh, p) {
  if (!p || p.move) return p;
  const c = Math.cos(p.angulo || 0), s = Math.sin(p.angulo || 0), junto = (a, b, d, e) => Math.min(b, e) - Math.max(a, d) >= 0.7 * Math.max(b - a, e - d), alt = (q) => [q.elevacao || 0, (q.elevacao || 0) + q.altura];
  return (sh?.portas || []).find((q) => {
    const x = q.x - p.x, y = q.y - p.y, l = x * c + y * s;
    return q.move && Math.abs(Math.sin((q.angulo || 0) - (p.angulo || 0))) < 0.1 && Math.abs(-x * s + y * c) < 40 && junto(-p.largura / 2, p.largura / 2, l - q.largura / 2, l + q.largura / 2) && junto(...alt(p), ...alt(q));
  }) || p;
}
export function vaoDe(sh, a) { // o vão que uma abertura cobre (o mais perto do meio dela)
  const [x, y] = meio(a), L = Math.hypot(a.p1[0] - a.p0[0], a.p1[1] - a.p0[1]);
  return janelaDo(sh, (sh.portas || []).map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) })).filter((q) => q.d < Math.max(60, L / 2 + 25)).sort((q, r) => q.d - r.d)[0]?.p) || null;
}

/* ---------- janela com persiana integrada (28/12/2026) ----------
  É uma peça só, embutida na parede, sem nada para fora: de dentro do cômodo se vê o quadro e as folhas de vidro; atrás do
  vidro (dentro da espessura da parede) corre a persiana de enrolar, que sai da caixa no alto do vão. A caixa fica rente ao
  quadro, na cor da estrutura. Opcional: parte fixa embaixo (bandeira), separada por uma travessa, em 2 vidros quando a
  janela tem 2 folhas; a persiana desce até embaixo e cobre também a parte fixa (J12 do pacote de esquadrias, 29/12/2026).
  Na casa ficam guardadas as duas peças de sempre (a janela e a persiana "metalica" no mesmo vão, cada uma com o seu
  aparelho). A janela guarda caixa (cm, altura da caixa) e bandeira (cm, altura da janelinha de baixo; 0 = sem).
  embutir() só monta o desenho: devolve a lista com as duas peças já no lugar (não muda o que está salvo). */
export const CAIXA_PADRAO = 18;
const limita = (v, a, b) => Math.min(b, Math.max(a, v));
// espessura da parede onde está o vão (cm)
function paredeEm(sh, x, y) {
  let t = 0, melhor = 1e9;
  for (const [xa, ya, xb, yb, , es] of sh?.paredes || []) {
    const l = Math.hypot(xb - xa, yb - ya) || 1, s = ((x - xa) * (xb - xa) + (y - ya) * (yb - ya)) / l, d = Math.abs(((x - xa) * (yb - ya) - (y - ya) * (xb - xa)) / l);
    if (s > -5 && s < l + 5 && d < (es || 10) / 2 + 6 && d < melhor) { melhor = d; t = es || 10; }
  }
  return t || 15;
}
export function medidasEmbutida(j) { // { caixa, bandeira } em cm, dentro do que cabe na janela
  const H = j.z1 - j.z0, caixa = limita(Number(j.caixa) || CAIXA_PADRAO, 6, Math.max(6, H * 0.4));
  return { caixa, bandeira: limita(Number(j.bandeira) || 0, 0, Math.max(0, H - caixa - 30)) };
}
// O marco: a moldura fixa em volta das folhas da janela de correr, rente ao vão (só no desenho)
export function emoldurar(a) {
  if (a.tipo !== "janela-correr" || !a.folhas?.length) return a;
  const L = Math.hypot(a.p1[0] - a.p0[0], a.p1[1] - a.p0[1]) || 1, H = a.z1 - a.z0, q = a.folhas.filter((f) => !f.caixa), tem = a.folhas.find((f) => f.caixa), alto = tem ? tem.m0 : 1;
  const de = Math.min(...q.map((f) => (f.o || 0) - (f.e || 4) / 2)), ate = Math.max(...q.map((f) => (f.o || 0) + (f.e || 4) / 2)), M = 2.6, fixa = { o: (de + ate) / 2, e: ate - de + 0.3, d0: 0, d1: 0, marco: true };
  return { ...a, folhas: [...a.folhas, { ...fixa, f0: 0, f1: M / L, m0: 0, m1: alto }, { ...fixa, f0: 1 - M / L, f1: 1, m0: 0, m1: alto }, { ...fixa, f0: M / L, f1: 1 - M / L, m0: 0, m1: M / H }, ...(tem ? [] : [{ ...fixa, f0: M / L, f1: 1 - M / L, m0: 1 - M / H, m1: 1 }])] };
}
export function embutir(lista, sh) {
  const janelas = lista.filter((a) => ehRigida(a.tipo) && MODELOS[a.tipo].classe === "janela" && a.folhas?.length), par = new Map();
  for (const p of lista) {
    if (p.tipo !== "metalica") continue;
    const v = vaoDe(sh, p), [x, y] = meio(p);
    const j = janelas.find((a) => !par.has(a) && (v ? vaoDe(sh, a) === v : Math.hypot(meio(a)[0] - x, meio(a)[1] - y) < 40));
    if (j) par.set(j, p);
  }
  if (!par.size) return lista;
  const troca = new Map();
  for (const [j, p] of par) {
    const H = j.z1 - j.z0, { caixa, bandeira } = medidasEmbutida(j), [cx, cy] = meio(j), meia = paredeEm(sh, cx, cy) / 2;
    const frente = Math.max(...j.folhas.map((f) => (f.o || 0) + (f.e || 4) / 2)), tras = Math.min(...j.folhas.map((f) => (f.o || 0) - (f.e || 4) / 2));
    const lo = bandeira / H, hi = (H - caixa) / H, ajusta = (f) => ({ ...f, m0: lo + (f.m0 ?? 0) * (hi - lo), m1: lo + (f.m1 ?? 1) * (hi - lo) });
    const fundoCaixa = -(meia - 0.8), frenteCaixa = Math.min(meia - RECUO * 0.75, frente + 0.4); // não passa da face da parede
    const folhas = [...j.folhas.map(ajusta),
      ...(bandeira ? (j.folhas.length > 1 ? [[0.01, 0.5], [0.5, 0.99]] : [[0.01, 0.99]]).map(([f0, f1]) => ({ f0, f1, o: 0, e: Math.max(2.2, frente - tras), d0: 0.5, d1: 0, vidro: true, perfil: [4, 3], m0: 0, m1: lo })) : []),
      { f0: 0, f1: 1, o: (fundoCaixa + frenteCaixa) / 2, e: frenteCaixa - fundoCaixa, d0: 0, d1: 1, m0: hi, m1: 1, caixa: true }];
    troca.set(j, { ...j, folhas, camadas: [{ ...j.camadas[0], textura: undefined }] }); // alumínio: a cor da estrutura vale para tudo
    const o = Math.max(-(meia - 1.2), tras - 2.5); // atrás do vidro, dentro da parede
    troca.set(p, { ...p, p0: j.p0, p1: j.p1, z0: j.z0, z1: j.z1 - caixa, embutida: true, quadro: [folhas[0], folhas[j.folhas.length - 1]].map((f, i) => [i ? f.f1 : f.f0, f.o || 0]), camadas: p.camadas.map((c) => ({ ...c, o })) });
  }
  return lista.map((a) => troca.get(a) || a);
}

/* ---------- porta, janela e portão: as folhas ----------
  folha = { f0, f1: onde começa e acaba no vão (0 a 1, de p0 a p1); o: distância da linha do vão e e: espessura (cm); d0, d1: folga
  embaixo e em cima (cm); vidro; perfil: [lados, em cima e embaixo] do quadro (cm); e UM movimento:
    eixo: 0 | 1 (gira na ponta de p0 ou de p1) · corre: quanto anda (fração do vão) · sobe: quanto sobe (fração da altura dela)
    topo: 1 (gira pela borda de cima) · pilha: 0 | 1 (lâmina que corre até a ponta e vira) · dobra: 0 | 1 (sanfona presa nessa ponta)
  Sem nenhum deles, a folha é fixa. } */
export function folhasPadrao(tipo, L, op = {}) {
  const lado = op.lado ?? 1, vidro = op.vidro ?? (MODELOS[tipo].classe === "janela" || tipo === "porta-correr-6"), q = { d0: 0.5, d1: 1, vidro, ...(vidro ? { perfil: [4, 4] } : {}) }, face = op.face ?? 8;
  if (tipo === "porta-abrir") return [{ f0: 0.02, f1: 0.98, o: 2, e: 4, ...q, eixo: lado }];
  if (tipo === "porta-dupla" || tipo === "portao-abrir") return [{ f0: 0.01, f1: 0.498, o: 2, e: 4, ...q, eixo: 0 }, { f0: 0.502, f1: 0.99, o: 2, e: 4, ...q, eixo: 1 }];
  if (tipo === "janela-abrir") return L > 85 ? [{ f0: 0.02, f1: 0.499, o: 2, e: 3, ...q, eixo: 0 }, { f0: 0.501, f1: 0.98, o: 2, e: 3, ...q, eixo: 1 }] : [{ f0: 0.03, f1: 0.97, o: 2, e: 3, ...q, eixo: lado }];
  if (tipo === "janela-maximo-ar") return [{ f0: 0.01, f1: 0.99, o: 0, e: 3, ...q, topo: -1 }]; // topo -1: a borda de baixo sai para fora
  if (tipo === "porta-correr-6") { // trilhos: as das pontas por fora, as do meio por dentro; cada trio empilha na sua ponta
    const tr = [-3, 0, 3, 3, 0, -3], anda = [0, -1, -2, 2, 1, 0];
    return tr.map((o, i) => ({ f0: Math.max(0.002, i / 6 - 0.004), f1: Math.min(0.998, (i + 1) / 6 + 0.004), o, e: 2.2, ...q, ...(anda[i] ? { corre: +(anda[i] / 6).toFixed(4) } : {}) }));
  }
  if (tipo === "janela-basculante" || tipo === "portao-basculante") return [{ f0: 0.01, f1: 0.99, o: 0, e: 3, ...q, topo: 1 }];
  if (tipo === "janela-guilhotina") return [{ f0: 0.02, f1: 0.98, o: -1.5, e: 2.5, ...q, m0: 0.5, m1: 1 }, { f0: 0.02, f1: 0.98, o: 1.5, e: 2.5, ...q, m0: 0, m1: 0.5, sobe: 0.98 }];
  if (tipo === "portao-correr") return [{ f0: -0.01, f1: 1.01, o: face + 4, e: 4, ...q, corre: lado ? 1 : -1 }];
  if (tipo === "porta-sanfonada") return Array.from({ length: Math.max(4, Math.round(L / 14)) }, (_, i, n = Math.max(4, Math.round(L / 14))) => ({ f0: i / n, f1: (i + 1) / n, o: 0, e: 1, ...q, dobra: lado }));
  if (tipo === "vidro-fixo") return [{ f0: 0.002, f1: 0.998, o: 0, e: 1, d0: 1, d1: 1, vidro: true, perfil: [0, 0.8] }];
  if (tipo === "vidro-laminas") { const n = Math.max(2, Math.round(L / 50)); return Array.from({ length: n }, (_, i) => ({ f0: i / n + 0.002, f1: (i + 1) / n - 0.002, o: 0, e: 1, d0: 1, d1: 1, vidro: true, perfil: [0, 0.8], pilha: lado })); }
  // de correr: a folha do lado escolhido passa por cima da outra
  return [{ f0: 0.01, f1: 0.515, o: -1.8, e: 2.2, ...q, ...(lado ? {} : { corre: 0.475 }) }, { f0: 0.485, f1: 0.99, o: 1.8, e: 2.2, ...q, ...(lado ? { corre: -0.475 } : {}) }];
}

const nomeRigida = (tipo, comodo) => `${MODELOS[tipo].fixa ? "Vidro" : { janela: "Janela", porta: "Porta", portao: "Portão" }[MODELOS[tipo].classe]} · ${comodo}`;
// Vão que pode ter cortina: janela e porta larga. Porta estreita que gira não tem (a folha bateria nela)
export const aceitaPano = (p) => !(p.move === "gira" && (p.elevacao || 0) < 30 && p.largura < 120);
const camadaRigida = (tipo, cor, vidro, textura) => ({ ...(textura && !vidro ? { textura } : {}), nome: { janela: "Janela", porta: "Porta", portao: "Portão" }[MODELOS[tipo].classe], cor: [...(cor || CORES_FOLHA[vidro ? "janela" : MODELOS[tipo].classe])], passa: vidro ? 1 : 0, o: 0 });

// Um vão sem folha no projeto (ou com a peça inteiriça): a folha vem da biblioteca, no tamanho dele
export function peloVao(sh, vao, tipo, usados = new Set(), op = {}) {
  const l = ladoDeDentro(sh, vao);
  if (!l) return null;
  const no = (s) => [r1(vao.x + l.u[0] * s), r1(vao.y + l.u[1] * s)], m = vao.largura / 2, z0 = vao.elevacao || 0;
  const [e, d] = folga(sh, vao, l), folhas = folhasPadrao(tipo, vao.largura, { face: l.face, lado: tipo === "portao-correr" ? Number(d >= e) : 1, ...op }), vidro = folhas.every((f) => f.vidro);
  const ab = { id: novoId(usados, `${tipo}-${l.comodo.nome}`), nome: nomeRigida(tipo, l.comodo.nome), comodo: [l.comodo.nome], tipo, origem: "janela", p0: no(-m), p1: no(m), z0: r1(z0), z1: r1(z0 + vao.altura), giro: tipo === "janela-maximo-ar" ? 35 : 90, parada: 0,
    folhas: tipo === "portao-enrolar" ? undefined : folhas, camadas: tipo === "portao-enrolar" ? camadasPadrao(tipo) : [camadaRigida(tipo, null, vidro)] };
  return MODELOS[tipo].classe === "porta" && MODELOS[tipo].eixo === "gira" ? prenderNaFolha(sh, ab, l.n) : ab;
}

/* Peça presa na folha (29/12/2026): toalheiro atrás da porta (sh.presos, lidos do projeto). Entra na folha da porta de abrir
   que fica na frente dele (até 25 cm da parede, dentro da largura da folha) e gira com ela.
   folha.presos = [{ nome, tipo: "toalheiro", s, w, z0, z1, prof, lado }]: s = meio (fração do vão, como f0/f1), w = largura (cm),
   z0/z1 = altura do chão (cm), prof = quanto sai da folha, lado 1 = do lado para onde a porta abre (o de +o), -1 = do outro. */
export function prenderNaFolha(sh, ab, n) {
  const L = Math.hypot(ab.p1[0] - ab.p0[0], ab.p1[1] - ab.p0[1]) || 1, u = [(ab.p1[0] - ab.p0[0]) / L, (ab.p1[1] - ab.p0[1]) / L];
  for (const t of sh.presos || []) {
    const r = [t.x - ab.p0[0], t.y - ab.p0[1]], s = (r[0] * u[0] + r[1] * u[1]) / L, d = r[0] * n[0] + r[1] * n[1];
    if (Math.abs(d) > 25 || t.elev > ab.z1 || t.elev + t.h < ab.z0) continue;
    const f = (ab.folhas || []).find((q) => q.eixo !== undefined && s > q.f0 && s < q.f1);
    if (!f) continue;
    const c = Math.cos(t.ang || 0), q = Math.sin(t.ang || 0), larg = Math.abs(t.w * (c * u[0] + q * u[1])) + Math.abs(t.d * (-q * u[0] + c * u[1])); // largura no sentido da folha
    const prof = Math.abs(t.w * (c * n[0] + q * n[1])) + Math.abs(t.d * (-q * n[0] + c * n[1]));
    (f.presos = f.presos || []).push({ nome: t.nome, tipo: "toalheiro", s: Math.round(s * 1000) / 1000, w: r1(Math.min(larg, (f.f1 - f.f0) * L - 4)), z0: r1(t.elev), z1: r1(t.elev + t.h), prof: r1(Math.min(prof, 15)), lado: d >= 0 ? 1 : -1 });
  }
  return ab;
}

/* Folhas de correr (em ordem, da esquerda para a direita): para onde cada uma vai quando abre (corre, fração do vão).
   lado 0: todas para a esquerda; 1: todas para a direita; 2: abre no meio (metade para cada lado, a do meio anda mais). */
export function abreNoMeio(folhas, lado = 2) {
  const n = folhas.length, r = (v) => Math.round(v * 1000) / 1000;
  folhas.forEach((q, i) => {
    const v = lado === 0 ? folhas[0].f0 - q.f0 : lado === 1 ? folhas[n - 1].f0 - q.f0 : i < n / 2 ? -i / n : (n - 1 - i) / n;
    if (Math.abs(v) > 1e-6) q.corre = r(v); else delete q.corre;
  });
  return folhas;
}
export const ladoDasFolhas = (f) => (f.some((q) => q.corre < 0) && f.some((q) => q.corre > 0) ? 2 : f.some((q) => q.corre > 0) ? 1 : 0);

// Portas e janelas do projeto com a folha separada no modelo (p.partes, lidas por partesDoModelo) → aberturas prontas
export function pelasPortas(sh, usados = new Set()) {
  const out = [];
  for (const p of sh.portas || []) {
    const g = p.partes;
    if (!g?.folhas?.length) continue;
    const u0 = [Math.cos(p.angulo || 0), Math.sin(p.angulo || 0)], n0 = [-u0[1], u0[0]], gira = g.modo === "gira";
    let l = ladoDeDentro(sh, p);
    if (!l) continue;
    // quem gira abre sempre para o lado de dentro de p0 → p1: o cômodo é o que recebe a folha
    if (gira) {
      const n = n0.map((v) => v * (g.lado || 1)), q = ladoDeDentro(sh, p, [p.x + n[0] * 50, p.y + n[1] * 50]);
      l = { ...(q && q.n[0] * n[0] + q.n[1] * n[1] > 0 ? q : l), u: [n[1], -n[0]], n };
    }
    const ks = Math.sign(u0[0] * l.u[0] + u0[1] * l.u[1]) || 1, ko = Math.sign(n0[0] * l.n[0] + n0[1] * l.n[1]) || 1, L = p.largura, z0 = p.elevacao || 0, z1 = z0 + p.altura;
    const r3 = (v) => Math.round(v * 1000) / 1000, f = (s) => r3((s * ks + L / 2) / L);
    const folhas = g.folhas.map((q) => ({ f0: Math.min(f(q.s0), f(q.s1)), f1: Math.max(f(q.s0), f(q.s1)), o: r1(((q.o0 + q.o1) / 2) * ko), e: Math.max(0.6, r1(q.o1 - q.o0)), d0: r1(Math.max(0, q.z0 - z0)), d1: r1(Math.max(0, z1 - q.z1)),
      ...(q.vidro ? { vidro: true, perfil: q.perfil } : {}), ...(q.eixo !== undefined ? { eixo: (q.eixo - (q.s0 + q.s1) / 2) * ks > 0 ? 1 : 0 } : {}) })).sort((a, b) => a.f0 - b.f0);
    const nome = `${p.nome} ${p.cat || ""}`, portao = /port[aã]o|garag|\bgate\b/i.test(nome), jan = !portao && (z0 > 30 || (/janela|window|fenster|fen[eê]tre|ventana|finestra/i.test(nome) && !/porta|door/i.test(nome)));
    let tipo;
    if (g.modo === "laminas") { tipo = "vidro-laminas"; const lado = folhas[0].eixo ?? 0; folhas.forEach((q) => { delete q.eixo; q.pilha = lado; }); }
    else if (g.modo === "topo") { tipo = portao ? "portao-basculante" : "janela-basculante"; folhas.forEach((q) => { delete q.eixo; q.topo = 1; }); }
    else if (gira) { tipo = portao ? "portao-abrir" : jan ? "janela-abrir" : folhas.length > 1 ? "porta-dupla" : "porta-abrir"; folhas.forEach((q) => { q.eixo = q.eixo ?? 1; }); }
    else {
      const a = folhas[0], b = folhas[folhas.length - 1];
      if (folhas.length > 1 && Math.min(a.f1, b.f1) - Math.max(a.f0, b.f0) > 0.7 * (b.f1 - b.f0)) { // uma em cima da outra
        tipo = "janela-guilhotina"; const baixo = folhas.reduce((x, y) => (y.d0 < x.d0 ? y : x)); baixo.sobe = 0.98;
      } else {
        tipo = portao ? "portao-correr" : jan ? "janela-correr" : "porta-correr";
        if (!portao && !jan && folhas.length >= 4 && folhas.length % 2 === 0) { abreNoMeio(folhas); if (folhas.length === 6) tipo = "porta-correr-6"; } // P24: 3 folhas para cada lado
        else if (folhas.length > 1) folhas.slice(1).forEach((q) => { q.corre = r3(a.f0 - q.f0); });
        else if (a.f1 - a.f0 < 0.75) a.corre = a.f0 + a.f1 > 1 ? r3(0.01 - a.f0) : r3(0.99 - a.f1); // a outra metade é fixa
        else { const [e, d] = folga(sh, p, l); a.corre = d >= e ? 1 : -1; }
      }
    }
    const vidro = folhas.every((q) => q.vidro), no = (s) => [r1(p.x + l.u[0] * s), r1(p.y + l.u[1] * s)];
    // o nome que a pessoa deu à peça fica; nome de catálogo vira “Porta · Cômodo”
    const generico = !p.nome || /^(porta|janela|door|window|folha|slid|janela de correr|porta de vidro|double|single|fechamento)/i.test(p.nome) && !(sh.comodos || []).some((c) => limpo(p.nome).includes(limpo(c.nome).split(" ").pop()));
    out.push({ id: novoId(usados, generico ? `${tipo}-${l.comodo.nome}` : p.nome), nome: generico ? nomeRigida(tipo, l.comodo.nome) : p.nome, comodo: [l.comodo.nome], tipo, origem: "peca", p0: no(-L / 2), p1: no(L / 2), z0: r1(z0), z1: r1(z1),
      giro: 90, parada: g.aberta || 0, folhas, camadas: [camadaRigida(tipo, g.cor, vidro, g.textura)] });
    if (gira) prenderNaFolha(sh, out[out.length - 1], l.n);
  }
  return out;
}

/* Onde estão as folhas dentro do modelo 3D. O Sweet Home dá nome às partes que se movem (…_on_hinge_1, …_on_rail_1).
   a = { larg, prof, alt, x, y, ang, elev, espelho, giro:[9], trans:[{ nome, m:[12] }], sash:[{ x, y, fim }], parede:{ e, l, d, t } }
   Devolve { modo, folhas (cm, a partir do meio do vão), lado, aberta, mat, vao } ou null se for peça única. */
const PARTE = /sweethome3d_\w*?_on_(hinge|rail)_(\d+)/i;
/* Formato real do móvel (29/12/2026), lido do modelo 3D: visto de cima, quadradinho por quadradinho, de que altura a que altura
   ele é cheio. Com isso a cortina some exatamente onde a poltrona começa, e não no contorno da caixa dela.
   u = bytes do OBJ; a = { w, d (cm), giro, espelho }. Devolve { nx, ny, z } (z: 2 letras por quadradinho, base e topo em
   90 partes da altura; "  " = vazio) ou null (modelo que não dá para ler, ou que já é uma caixa) */
const NIVEIS = 90;
export function relevoDoModelo(u, a) {
  const V = [], F = [], n = u.length; let i = 0;
  const numero = () => { // lê o próximo número da linha
    while (u[i] === 32 || u[i] === 9) i++;
    let s = 1, v = 0, e = 0; if (u[i] === 45) { s = -1; i++; } else if (u[i] === 43) i++;
    while (u[i] >= 48 && u[i] <= 57) v = v * 10 + u[i++] - 48;
    if (u[i] === 46) { i++; let k = 0.1; while (u[i] >= 48 && u[i] <= 57) { v += (u[i++] - 48) * k; k /= 10; } }
    if (u[i] === 101 || u[i] === 69) { i++; let q = 1; if (u[i] === 45) { q = -1; i++; } else if (u[i] === 43) i++; while (u[i] >= 48 && u[i] <= 57) e = e * 10 + u[i++] - 48; v *= 10 ** (q * e); }
    return s * v;
  };
  while (i < n) {
    if (u[i] === 118 && u[i + 1] === 32) { i += 2; V.push(numero(), numero(), numero()); }
    else if (u[i] === 102 && u[i + 1] === 32) {
      i += 2; const q = [];
      while (i < n && u[i] !== 10 && u[i] !== 13) { while (u[i] === 32 || u[i] === 9) i++; if (!(u[i] === 45 || (u[i] >= 48 && u[i] <= 57))) break; const k = numero(); q.push(k < 0 ? V.length / 3 + k : k - 1); while (i < n && u[i] > 32) i++; }
      for (let k = 2; k < q.length; k++) F.push(q[0], q[k - 1], q[k]);
    }
    while (i < n && u[i] !== 10) i++;
    i++;
  }
  if (!F.length) return null;
  const R = a.giro, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  if (R) for (let k = 0; k < V.length; k += 3) { const [x, y, z] = [V[k], V[k + 1], V[k + 2]]; for (let j = 0; j < 3; j++) V[k + j] = R[3 * j] * x + R[3 * j + 1] * y + R[3 * j + 2] * z; }
  for (const k of F) for (let j = 0; j < 3; j++) { const v = V[3 * k + j]; if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; }
  const tam = hi.map((v, j) => v - lo[j]);
  if (!tam.every((v) => v > 1e-9)) return null;
  const lado = Math.max(1.5, Math.max(a.w, a.d) / 56), nx = Math.max(2, Math.round(a.w / lado)), ny = Math.max(2, Math.round(a.d / lado)), de = new Float32Array(nx * ny).fill(2), ate = new Float32Array(nx * ny).fill(-1);
  const ponto = (k) => { const x = (V[3 * k] - lo[0]) / tam[0]; return [(a.espelho ? 1 - x : x) * nx, ((V[3 * k + 2] - lo[2]) / tam[2]) * ny, (V[3 * k + 1] - lo[1]) / tam[1]]; };
  for (let f = 0; f < F.length; f += 3) {
    const A = ponto(F[f]), B = ponto(F[f + 1]), C = ponto(F[f + 2]), m = Math.max(1, Math.ceil(Math.max(Math.hypot(B[0] - A[0], B[1] - A[1]), Math.hypot(C[0] - A[0], C[1] - A[1]), Math.hypot(C[0] - B[0], C[1] - B[1])) / 0.7));
    for (let p = 0; p <= m; p++) for (let q = 0; q <= m - p; q++) {
      const s = p / m, t = q / m, r = 1 - s - t, x = Math.min(nx - 1, Math.max(0, Math.floor(A[0] * r + B[0] * s + C[0] * t))), y = Math.min(ny - 1, Math.max(0, Math.floor(A[1] * r + B[1] * s + C[1] * t))), z = A[2] * r + B[2] * s + C[2] * t, c = y * nx + x;
      if (z < de[c]) de[c] = z; if (z > ate[c]) ate[c] = z;
    }
  }
  let cheios = 0, z = "";
  const letra = (v) => String.fromCharCode(35 + Math.round(Math.min(1, Math.max(0, v)) * (NIVEIS - 1))).replace("\\", "[");
  for (let c = 0; c < nx * ny; c++) { if (ate[c] < 0) { z += "  "; continue; } if (ate[c] > 0.95 && de[c] < 0.06) cheios++; z += letra(de[c]) + letra(ate[c]); }
  return cheios > 0.93 * nx * ny ? null : { nx, ny, z };
}
export const abrirRelevo = (r) => { const n = r.nx * r.ny, de = new Float32Array(n), ate = new Float32Array(n); for (let i = 0; i < n; i++) { const a = r.z.charCodeAt(2 * i), b = r.z.charCodeAt(2 * i + 1); de[i] = a === 32 ? 2 : (a - 35) / (NIVEIS - 1); ate[i] = b === 32 ? -1 : (b - 35) / (NIVEIS - 1); } return { nx: r.nx, ny: r.ny, de, ate }; };

export function partesDoModelo(txt, a) {
  const V = [], T2 = [], G = new Map();
  let nome = "", mat = "";
  for (const l of txt.split(/\r?\n/)) {
    if (l[0] === "v" && l[1] === " ") V.push(l.trim().split(/\s+/).slice(1, 4).map(Number));
    else if (l.startsWith("vt ")) T2.push(l.trim().split(/\s+/).slice(1, 3).map(Number));
    else if (l[0] === "g" || l[0] === "o") nome = l.slice(1).trim();
    else if (l.startsWith("usemtl")) mat = l.slice(6).trim();
    else if (l[0] === "f" && l[1] === " ") {
      const g = G.get(nome) || G.set(nome, { nome, mat, v: new Set(), t: new Set() }).get(nome);
      for (const q of l.trim().split(/\s+/).slice(1)) { const i = parseInt(q, 10); g.v.add(i < 0 ? V.length + i : i - 1); const j = parseInt(q.split("/")[1], 10); if (j) g.t.add(j < 0 ? T2.length + j : j - 1); }
    }
  }
  const R = a.giro, roda = (p) => (R ? [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]] : p);
  const de = (n, k) => new RegExp(`(?:^|_)${k.replace(/^sweethome3d_/i, "")}(?!\\d)`, "i").test(n);
  const move = (n, p) => { for (const t of a.trans || []) if (de(n, t.nome)) { const m = t.m; p = [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]]; } return p; };
  const vazia = () => [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]], poe = (c, p) => { for (let i = 0; i < 3; i++) { c[0][i] = Math.min(c[0][i], p[i]); c[1][i] = Math.max(c[1][i], p[i]); } };
  const B = vazia(); // a caixa da peça como está no projeto (com a folha aberta, se foi desenhada aberta)
  for (const g of G.values()) { g.cx = vazia(); for (const i of g.v) if (V[i]) { poe(g.cx, roda(V[i])); poe(B, roda(move(g.nome, V[i]))); } }
  const partes = [...G.values()].filter((g) => PARTE.test(g.nome));
  if (!partes.length || !(B[1][0] > B[0][0])) return null;
  const E = [0, 1, 2].map((i) => [a.larg, a.alt, a.prof][i] / Math.max(1e-6, B[1][i] - B[0][i])), M = [0, 1, 2].map((i) => (B[0][i] + B[1][i]) / 2), k = a.espelho ? -1 : 1, w = a.parede || {};
  // o meio do vão na parede, medido do meio da peça
  const vs = a.trans?.length && w.l ? k * (-0.5 + (w.e || 0) + w.l / 2) * a.larg : 0, vo = a.trans?.length && w.t ? (-0.5 + (w.d || 0) + w.t / 2) * a.prof : 0;
  const lx = (x) => k * (x - M[0]) * E[0] - vs, lo = (z) => (z - M[2]) * E[2] - vo, lz = (y) => (a.elev || 0) + (y - B[0][1]) * E[1];
  const cx = (c) => { const s = [lx(c[0][0]), lx(c[1][0])]; return { s0: Math.min(...s), s1: Math.max(...s), o0: lo(c[0][2]), o1: lo(c[1][2]), z0: lz(c[0][1]), z1: lz(c[1][1]) }; };
  const porN = new Map();
  for (const g of partes) { // lâmina que corre e gira tem os dois nomes: vale a dobradiça
    const m = [...g.nome.matchAll(new RegExp(PARTE.source, "gi"))].map((x) => [x[1].toLowerCase(), x[2]]), n = m[0][1], f = porN.get(`${m[0][0]}${n}`) || porN.set(`${m[0][0]}${n}`, { n, tipo: m[0][0], g: [] }).get(`${m[0][0]}${n}`);
    f.g.push(g);
  }
  const laminas = [...G.keys()].some((n) => /hinge_\d+\w*_and_\w*on_rail/i.test(n)), lista = [...porN.values()].filter((f) => !laminas || f.tipo === "hinge");
  const folhas = [], r1 = (v) => Math.round(v * 10) / 10;
  let modo = laminas ? "laminas" : lista.some((f) => f.tipo === "hinge") ? "gira" : "corre", lado = 0, aberta = 0, matFolha = "", maior = 0, rep = null;
  for (const f of lista) {
    if (modo === "gira" && f.tipo !== "hinge") continue;
    const T = vazia(); f.g.forEach((g) => { poe(T, g.cx[0]); poe(T, g.cx[1]); });
    const t = cx(T), grandes = f.g.map((g) => ({ g, c: cx(g.cx) })).filter(({ c }) => c.s1 - c.s0 > 0.5 * (t.s1 - t.s0) || c.z1 - c.z0 > 0.5 * (t.z1 - t.z0));
    if (!grandes.length) continue;
    const q = { s0: Math.min(...grandes.map((x) => x.c.s0)), s1: Math.max(...grandes.map((x) => x.c.s1)), o0: Math.min(...grandes.map((x) => x.c.o0)), o1: Math.max(...grandes.map((x) => x.c.o1)), z0: Math.min(...grandes.map((x) => x.c.z0)), z1: Math.max(...grandes.map((x) => x.c.z1)) };
    const pano = grandes.filter((x) => /window_pane/i.test(x.g.nome)).sort((x, y) => (y.c.s1 - y.c.s0) - (x.c.s1 - x.c.s0))[0];
    if (pano) { q.vidro = true; q.perfil = [r1(Math.max(0, Math.min(pano.c.s0 - q.s0, q.s1 - pano.c.s1))), r1(Math.max(0, Math.min(pano.c.z0 - q.z0, q.z1 - pano.c.z1)))]; }
    const corpo = grandes.filter((x) => x !== pano).sort((x, y) => (y.c.s1 - y.c.s0) * (y.c.z1 - y.c.z0) - (x.c.s1 - x.c.s0) * (x.c.z1 - x.c.z0))[0], ar = (q.s1 - q.s0) * (q.z1 - q.z0);
    if (corpo && !pano && /glass|vidro|verre|\bglas/i.test(`${corpo.g.mat} ${corpo.g.nome}`)) { q.vidro = true; q.perfil = [0, 0]; } // folha toda de vidro, sem quadro
    if (corpo && !q.perfil?.every((v) => !v) && ar > maior) { // rep: de quantos em quantos cm a imagem do material se repete na folha
      maior = ar; matFolha = corpo.g.mat; rep = null;
      const m = [1e9, 1e9, -1e9, -1e9]; for (const j of corpo.g.t) { const p = T2[j]; if (p) { m[0] = Math.min(m[0], p[0]); m[1] = Math.min(m[1], p[1]); m[2] = Math.max(m[2], p[0]); m[3] = Math.max(m[3], p[1]); } }
      if (m[2] - m[0] > 0.01 && m[3] - m[1] > 0.01) rep = [(corpo.c.s1 - corpo.c.s0) / (m[2] - m[0]), (corpo.c.z1 - corpo.c.z0) / (m[3] - m[1])];
    }
    if (f.tipo === "hinge") {
      const h = vazia(); let tem = false;
      for (const g of G.values()) if (new RegExp(`^sweethome3d_hinge_${f.n}(?!\\d)`, "i").test(g.nome)) { poe(h, g.cx[0]); poe(h, g.cx[1]); tem = true; }
      const s = (a.sash || [])[folhas.length], d = tem ? cx(h) : null, tr = (a.trans || []).find((x) => new RegExp(`hinge_${f.n}$`, "i").test(x.nome));
      q.eixo = d ? (d.s0 + d.s1) / 2 : s ? k * (s.x - 0.5) * a.larg - vs : q.s1;
      if (d && d.s1 - d.s0 > 0.4 * (q.s1 - q.s0) && d.z1 - d.z0 < 0.3 * (q.z1 - q.z0)) modo = "topo";
      if (tr) { // desenhada aberta: o giro dela diz o lado e quanto
        const c = [0, 1, 2].map((i) => (T[0][i] + T[1][i]) / 2), d2 = roda(move(f.g[0].nome, c));
        lado = lado || Math.sign(d2[2] - c[2]); aberta = Math.max(aberta, Math.min(100, Math.round((Math.acos(Math.max(-1, Math.min(1, tr.m[0]))) / (Math.PI / 2)) * 100)));
      }
      const fora = d ? (d.o0 + d.o1) / 2 : 0;
      if (!lado && d && fora > q.o1 + 0.2) lado = 1; else if (!lado && d && fora < q.o0 - 0.2) lado = -1; // a dobradiça fica do lado para onde abre
      if (!lado && s) lado = -Math.sin(s.fim) >= 0 ? 1 : -1;
    }
    folhas.push(q);
  }
  if (!folhas.length) return null;
  const out = { modo, folhas: folhas.map((q) => ({ ...q, s0: r1(q.s0), s1: r1(q.s1), o0: r1(q.o0), o1: r1(q.o1), z0: r1(q.z0), z1: r1(q.z1), ...(q.eixo !== undefined ? { eixo: r1(q.eixo) } : {}) })), lado: lado || 1, aberta: aberta > 94 ? 100 : aberta, mat: matFolha, rep };
  if (a.trans?.length && w.l) { const c = Math.cos(a.ang || 0), s = Math.sin(a.ang || 0); out.vao = { x: r1(a.x + vs * c - vo * s), y: r1(a.y + vs * s + vo * c), largura: r1(w.l * a.larg) }; }
  return out;
}

// Projeto importado de novo: a peça desenhada manda no lugar, no tamanho e no tipo; nome, motor e sentido ficam os escolhidos
// O que a pessoa escolheu para o ícone (lugar, formato, aparência, tamanho e desenho) continua ao importar de novo
const escolhas = (a) => Object.fromEntries([...(ehRigida(a.tipo) ? [] : ["volume", "abre", ...(a.tipo === "centro" ? ["abre_dir"] : [])]), "desvio", "forma", "aparencia", "w", "h", "icone"].filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
export function juntar(sh, atuais = []) {
  const grupo = (t) => (ehRigida(t) || t === "portao-enrolar" ? "rigida" : t === "metalica" ? "metalica" : "pano");
  const usados = new Set(atuais.map((a) => a.id)), novas = [...pelasPecas(sh, usados), ...pelasPortas(sh, usados)], sobra = [...atuais], out = [];
  for (const n of novas) {
    const v = vaoDe(sh, n), i = sobra.findIndex((a) => vaoDe(sh, a) === v && grupo(a.tipo) === grupo(n.tipo));
    if (i < 0) { out.push(n); continue; }
    const [a] = sobra.splice(i, 1), motor = (k) => ({ ...(a.camadas[k]?.entidade ? { entidade: a.camadas[k].entidade } : {}), ...(a.camadas[k]?.inverter ? { inverter: true } : {}), ...(a.camadas[k]?.parada !== undefined ? { parada: a.camadas[k].parada } : {}) });
    if (a.tipo === "mista" && n.tipo === "rolo") { // o projeto só tem um rolo inteiro: a divisão escolhida no editor continua
      out.push({ ...n, id: a.id, nome: a.nome, tipo: a.tipo, camadas: a.camadas, ...(a.divisao ? { divisao: a.divisao } : {}), conferir: undefined, ...escolhas(a) }); continue;
    }
    if (MODELOS[a.tipo]?.fixa) { out.push({ ...n, id: a.id, nome: a.nome, tipo: a.tipo, folhas: a.folhas, camadas: a.camadas, parada: 0, ...escolhas(a) }); continue; } // no projeto é porta, mas a pessoa disse que é só vidro
    if (grupo(n.tipo) === "rigida") { // o toalheiro posto no editor fica, se o projeto não trouxer um
      if (n.tipo === "porta-abrir" && a.tipo === "porta-abrir" && !n.folhas.some((f) => f.presos?.length)) { const p = (a.folhas || []).flatMap((f) => f.presos || []); const f = n.folhas.find((q) => q.eixo !== undefined); if (p.length && f) f.presos = p.map((q) => ({ ...q })); }
      out.push({ ...n, id: a.id, nome: a.nome, parada: a.parada ?? n.parada, giro: a.giro || n.giro, ...(a.abre ? { abre: a.abre } : {}), ...escolhas(a), camadas: n.camadas.map((c, k) => ({ ...c, ...motor(k) })) }); continue; }
    const tipo = n.conferir ? a.tipo : n.tipo, camadas = (n.conferir ? a.camadas : n.camadas).map((c, k) => ({ ...c, ...motor(k) }));
    out.push({ ...n, id: a.id, nome: a.nome, comodo: a.comodo, tipo, camadas, conferir: undefined, ...escolhas(a) });
  }
  return [...sobra, ...out];
}

/* ---------- posição: da entidade para 0–100 (100 = aberta) ---------- */
// giro: quantos graus é a abertura toda. abre: quem corre, até quantos % vai quando o aparelho só diz aberta ou fechada
export const gira = (def) => !!def.folhas?.some((f) => f.eixo !== undefined || f.topo);
// Toda aberta aparece em (abre, %): o 100% do aparelho vira este tanto no desenho; o meio, na mesma proporção (29/12/2026: vale também para cortina e persiana)
const umLado = (v) => Math.min(100, Math.max(5, Number(v) || 100));
// Cortina que abre no meio: cada lado pode abrir diferente (abre = esquerda, abre_dir = direita, de quem está dentro)
export const ladosAbrem = (def) => { const e = umLado(def.abre); return [e, def.tipo === "centro" && def.abre_dir !== undefined ? umLado(def.abre_dir) : e]; };
export const ateOnde = (def) => (gira(def) ? 100 : Math.max(...ladosAbrem(def)));
// O aparelho diz quanto está aberta? (motor com posição ou medidor)
export function informa(st) {
  const p = st?.attributes?.current_position;
  return (p !== undefined && p !== null && Number.isFinite(Number(p))) || (String(st?.entity_id || "").startsWith("sensor.") && Number.isFinite(parseFloat(st.state)));
}
export function abertura(st, inverter, giro = 90, abre = 100) {
  if (!st || ["unavailable", "unknown"].includes(st.state)) return null;
  const p = st.attributes?.current_position, n = Number(p);
  if (String(st.entity_id || "").startsWith("sensor.")) { // medidor: em graus ou em %
    const m = parseFloat(st.state);
    if (Number.isFinite(m)) { const q = Math.min(100, Math.max(0, /°|deg|grau/i.test(st.attributes?.unit_of_measurement || "") ? (Math.abs(m) / (giro || 90)) * 100 : m)); return ((inverter ? 100 - q : q) * abre) / 100; }
  }
  let v = p !== undefined && p !== null && Number.isFinite(n) ? n : { open: 100, on: 100, closed: 0, off: 0, opening: 50, closing: 50 }[st.state];
  if (v === undefined) return null;
  v = inverter ? 100 - v : v;
  return (v * abre) / 100; // com posição ou só aberta/fechada: o 100 do aparelho é o "toda aberta" do desenho
}
// O que dá para mandar: posição, só abrir/fechar, parar. Sensor (binary_sensor): nada, só mostra
export function comandos(eid, st) {
  const dom = String(eid || "").split(".")[0];
  if (dom !== "cover") return { manda: false, mede: dom === "sensor" };
  const f = Number(st?.attributes?.supported_features) || 0;
  return { manda: true, posicao: !!(f & 4), parar: !!(f & 8) };
}
