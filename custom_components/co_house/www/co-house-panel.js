/*
  Co-House — item da barra lateral.

  Mostra a planta da casa (o card co-house-card em tela cheia). Para o administrador, o botão "Editar" abre o assistente
  que monta a casa. Etapa 1 (esta versão): importar o Sweet Home 3D. O arquivo .sh3d é aberto aqui no navegador; para o
  Home Assistant vão só as posições (luzes, cômodos, paredes, portas e a câmera escolhida), poucos KB.
*/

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

// tamanho de arquivo em pt-BR: "2,6 MB"; abaixo de 0,1 MB, em KB (não mostra "0,0 MB")
function coFmtMB(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1e5) return `${Math.max(1, Math.round(n / 1e3)).toLocaleString("pt-BR")} KB`;
  return `${(n / 1e6).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}
const MASCARA_VERSAO = 5; // 5 = todo móvel esconde o chão que cobre na imagem (suspenso na altura real), 15/12/2026; 4 = junto, a máscara por cômodo (Mascara_Comodos.png: o verde da limpeza só no chão do cômodo, 1.0.6)
// 3 = móvel suspenso acima da altura do robô não esconde o piso (GEO-001, 12/12/2026); 2 = blocos sólidos
// altura do robô e margem de segurança (cm), para a máscara do piso (GEO-001): móvel com a base acima de altura + margem
// não esconde o piso (o robô passa embaixo). Padrão igual ao FOLGA_ROBO do co-house-cima.js; cada casa ajusta no robô.
const ROBO_ALTURA_PADRAO = 10, ROBO_MARGEM_PADRAO = 0;
// ações que acontecem dentro de um menu flutuante, ou que o abrem: não fecham os menus
const CO_MENU_ACOES = new Set(["exc-menu", "menu-olho", "menu-leg", "menu-add", "item-menu", "olho-ex", "olho-robo", "olho-rot", "legenda", "natal-ativo"]);
const CO_LIGA = ["switch", "light", "input_boolean", "fan", "group"]; // o que liga e desliga uma luz
// Marca do arquivo do editor (13/12/2026): o publicador troca "fonte" pela marca do arquivo publicado e grava a mesma em
// co-house-build.json. Página guardada no navegador com outra marca = editor de antes da última publicação: não salva.
const CO_EDITOR_BUILD = "fonte";
const PROTOCOLO = 3; // gravação com rascunho e revisão (0.17); 3 desde 13/12/2026. A integração recusa editor de outro protocolo

/* ---------- leitura do .sh3d (um .zip com o Home.xml dentro) ---------- */

const CoHouseSh3d = (() => {
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  // Lê o diretório do zip e devolve { nome: () => Promise<Uint8Array> }
  function zip(buf) {
    const b = new Uint8Array(buf);
    let fim = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) {
      if (u32(b, i) === 0x06054b50) { fim = i; break; }
    }
    if (fim < 0) throw new Error("Este arquivo não parece um projeto do Sweet Home 3D (.sh3d).");
    const total = u16(b, fim + 10);
    let o = u32(b, fim + 16);
    const itens = {};
    for (let n = 0; n < total; n++) {
      if (u32(b, o) !== 0x02014b50) break;
      const metodo = u16(b, o + 10), tam = u32(b, o + 20), lNome = u16(b, o + 28), lExtra = u16(b, o + 30), lCom = u16(b, o + 32);
      const local = u32(b, o + 42);
      const nome = new TextDecoder().decode(b.subarray(o + 46, o + 46 + lNome));
      itens[nome] = async () => {
        const ini = local + 30 + u16(b, local + 26) + u16(b, local + 28);
        const dados = b.subarray(ini, ini + tam);
        if (metodo === 0) return dados;
        if (metodo !== 8) throw new Error(`Este projeto usa uma compressão que o Co-House não lê (${metodo}). Salve de novo no Sweet Home 3D.`);
        if (typeof DecompressionStream === "undefined") throw new Error("Este navegador é antigo demais para ler o projeto. Use o Chrome, o Edge, o Firefox ou o Safari atualizados.");
        if (ini + tam > b.length) throw new Error("O projeto está incompleto (o arquivo foi cortado, talvez numa cópia ou download interrompido). Salve de novo no Sweet Home 3D.");
        try {
          const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
          return new Uint8Array(await new Response(s).arrayBuffer());
        } catch (e) {
          throw new Error("O projeto está corrompido (uma parte dele não abre). Abra e salve de novo no Sweet Home 3D.");
        }
      };
      o += 46 + lNome + lExtra + lCom;
    }
    return itens;
  }

  const num = (el, a, p = 0) => { const v = parseFloat(el.getAttribute(a)); return Number.isFinite(v) ? v : p; };
  // Nome padrão do catálogo (lâmpadas sem nome próprio): ficam de fora da lista
  const PADRAO = /^(fonte de luz|light source|source lumineuse|lichtquelle|fuente de luz|sorgente luminosa)/i;
  const COR = /\s*-\s*(amarela|neutra|branca|quente|fria|warm|neutral|cool|cold|white)$/i;

  function casa(xml) {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("O Home.xml do projeto está ilegível.");
    const home = doc.documentElement;
    const alturaParede = num(home, "wallHeight", 250);

    const comodos = [...doc.getElementsByTagName("room")].map((r, i) => ({
      nome: (r.getAttribute("name") || "").trim() || `Cômodo ${i + 1}`,
      pontos: [...r.getElementsByTagName("point")].map((p) => [+num(p, "x").toFixed(1), +num(p, "y").toFixed(1)]),
    })).filter((r) => r.pontos.length >= 3);
    const dentro = (pts, x, y) => {
      let c = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    const comodoDe = (x, y) => comodos.find((c) => dentro(c.pontos, x, y))?.nome || "";

    // Luz com nome próprio no Sweet Home = uma luz; sem nome (nome padrão do catálogo) = agrupada pelo cômodo onde está
    const grupos = new Map();
    let semNome = 0;
    for (const l of doc.getElementsByTagName("light")) {
      const x = num(l, "x"), y = num(l, "y");
      let nome = (l.getAttribute("name") || "").trim();
      let origem = "sweet home";
      if (!nome || PADRAO.test(nome)) {
        semNome++;
        nome = comodoDe(x, y) || "Fora dos cômodos";
        origem = "cômodo";
      }
      let cor = null;
      const m = origem === "sweet home" ? nome.match(COR) : null;
      if (m) { cor = m[1]; nome = nome.slice(0, m.index); }
      if (origem === "sweet home") nome = nome.replace(/\s*\d+$/, "").replace(/\s*-\s*ponto$/i, "").trim();
      const chave = `${origem}|${nome.toLowerCase()}`;
      const g = grupos.get(chave) || { nome, origem, pontos: [], cores: [], potencia: 0 };
      g.pontos.push([+x.toFixed(1), +y.toFixed(1), +(num(l, "elevation") + num(l, "height") / 2).toFixed(1)]);
      if (cor && !g.cores.includes(cor)) g.cores.push(cor);
      g.potencia = Math.max(g.potencia, num(l, "power", 0.5));
      grupos.set(chave, g);
    }
    const luzes = [...grupos.values()].map((g) => {
      // mesmo ponto (cores diferentes da mesma lâmpada) conta uma vez
      const uni = [];
      g.pontos.forEach((p) => { if (uni.every((q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 30)) uni.push(p); });
      const c = uni.reduce((a, p) => [a[0] + p[0] / uni.length, a[1] + p[1] / uni.length], [0, 0]);
      return { nome: g.nome, origem: g.origem, comodo: g.origem === "cômodo" ? g.nome : comodoDe(c[0], c[1]),
        pontos: uni.length > 40 ? uni.filter((_, k) => k % Math.ceil(uni.length / 40) === 0) : uni,
        centro: [+c[0].toFixed(1), +c[1].toFixed(1)], cores: g.cores, potencia: g.potencia,
        lampadas: Math.round(g.pontos.length / Math.max(1, g.cores.length)) }; // cada cor da mesma lâmpada é outra luz no Sweet Home
    });

    const paredes = [...doc.getElementsByTagName("wall")].map((w) => [num(w, "xStart"), num(w, "yStart"), num(w, "xEnd"), num(w, "yEnd"),
      num(w, "height", alturaParede), num(w, "thickness", 10)].map((v) => +v.toFixed(1)));

    // Peças que se movem (27/12/2026): cortina e persiana desenhadas no projeto dizem o lugar e o tamanho, mesmo escondidas
    // (visible=false: é assim que as fotos saem sem elas); não contam como móvel. O nome pode estar na peça ou no grupo.
    const EH_CORTINA = /cortina|persiana|blackout|curtain|blind|drape|shade|vorhang|rideau|store\b|tenda|roller shutter/i;
    const nomeCortina = (m) => { const l = []; for (let e = m; e && e.getAttribute; e = e.parentNode) if (e.tagName !== "home") l.unshift(e.getAttribute("name") || ""); const n = l.join(" ").replace(/\+/g, " ").trim(); return (EH_CORTINA.test(n) || EH_CORTINA.test(m.getAttribute("catalogId") || "")) && !VIDRO_QUE_CORRE.test(n) ? n : ""; };
    const PRESO_NA_PORTA = /toalheiro|porta[- ]toalhas?|towel|cabideiro de porta/i; // vai preso na folha (ver presos)
    const VIDRO_QUE_CORRE = /cortinas? de vidro|glass curtain|fechamento de vidro|envidra[cç]amento/i; // tem "cortina" no nome, mas é vidro
    const cortinas_pecas = [...doc.getElementsByTagName("pieceOfFurniture")].map((m) => ({ m, nome: nomeCortina(m) })).filter((c) => c.nome).map(({ m, nome }) => {
      const cor = /^[0-9a-f]{8}$/i.test(m.getAttribute("color") || "") ? m.getAttribute("color").slice(2).match(/../g).map((h) => parseInt(h, 16)) : null;
      return { nome, x: +num(m, "x").toFixed(1), y: +num(m, "y").toFixed(1), w: +num(m, "width").toFixed(1), h: +num(m, "height").toFixed(1), elev: +num(m, "elevation").toFixed(1), ang: +num(m, "angle").toFixed(4), ...(cor ? { cor } : {}) };
    });

    const texturaDe = (d) => { const x = [...d.children].find((c) => c.tagName === "texture"), k = x ? num(x, "scale") || 1 : 1; return x ? { img: x.getAttribute("image") || "", l: num(x, "width") * k, a: num(x, "height") * k } : null; };
    // Medidas para achar as folhas dentro do modelo 3D (usadas em ler() e jogadas fora)
    const paraFolhas = (d) => ({ larg: num(d, "width"), prof: num(d, "depth"), alt: num(d, "height"), x: num(d, "x"), y: num(d, "y"), ang: num(d, "angle"), elev: num(d, "elevation"), espelho: d.getAttribute("modelMirrored") === "true",
      giro: (d.getAttribute("modelRotation") || "").trim().split(/\s+/).map(Number).length === 9 ? d.getAttribute("modelRotation").trim().split(/\s+/).map(Number) : null,
      trans: [...d.children].filter((c) => c.tagName === "transformation").map((c) => ({ nome: c.getAttribute("name") || "", m: (c.getAttribute("matrix") || "").trim().split(/\s+/).map(Number) })).filter((c) => c.m.length === 12),
      sash: [...d.children].filter((c) => c.tagName === "sash").map((c) => ({ x: num(c, "xAxis"), y: num(c, "yAxis"), fim: num(c, "endAngle") })),
      parede: { e: num(d, "wallLeft", 0), l: num(d, "wallWidth", 1), d: num(d, "wallDistance", 0), t: num(d, "wallThickness", 1) },
      cor: d.getAttribute("color") || "", textura: texturaDe(d),
      materiais: [...d.children].filter((c) => c.tagName === "material").map((c) => ({ nome: c.getAttribute("name") || "", cor: c.getAttribute("color") || "", textura: texturaDe(c) })) });
    // fechamento de vidro costuma ser desenhado como móvel comum: se o nome diz que é vidro ou janela, entra como vão
    // "Porta-retrato", "porta-canetas"… são objetos, não portas ("porta-balcão" e "porta-janela" continuam portas)
    const OBJETO = /^porta[\s-]+(retrato|foto|caneta|l[aá]pis|copo|x[ií]cara|garrafa|vinho|vela|incenso|toalha|papel|rolo|chave|guarda|livro|revista|carta|j[oó]ia|treco|objeto|sab[aã]o|sabonete|shampoo|xampu|escova|tempero|condimento|talher|prato|panela|p[aã]o|frios|bolo|fruta|casaco|chap[eé]u|sapato|bolsa|mala|pano|planta|vaso|flor|controle|ra[cç][aã]o|bandeira|disco|cd|dvd)/i;
    const fechamentos = [...doc.getElementsByTagName("pieceOfFurniture")].filter((m) => m.getAttribute("visible") !== "false" && !OBJETO.test(m.getAttribute("name") || "") && (VIDRO_QUE_CORRE.test(m.getAttribute("name") || "") || /^(janela|porta|port[aã]o|window|door|gate)\b/i.test(m.getAttribute("name") || "")));
    const portas = [...doc.getElementsByTagName("doorOrWindow"), ...fechamentos].map((d) => ({
      _f: paraFolhas(d), ...(d.tagName === "pieceOfFurniture" ? { avulsa: d } : {}),
      nome: d.getAttribute("name") || "", cat: String(d.getAttribute("catalogId") || "").split("#").pop().slice(0, 40), modelo: d.getAttribute("model") || "",
      ...(d.getElementsByTagName("sash").length ? { folhas: d.getElementsByTagName("sash").length } : {}), x: +num(d, "x").toFixed(1), y: +num(d, "y").toFixed(1), largura: +num(d, "width").toFixed(1),
      angulo: +num(d, "angle").toFixed(4), elevacao: +num(d, "elevation").toFixed(1), altura: +num(d, "height").toFixed(1),
    }));

    // Móveis (planta 2D do robô): o que está no chão ou suspenso baixo; o que fica alto na parede (TV, ar, aéreo) e o que é
    // fino demais (espelho, ripado) fica de fora. Posição = centro (cm), w × d = tamanho, ang = giro, elev = altura do chão.
    // Decoração de época (1.0.6): cada móvel guarda a sua "unidade" (o grupo de fora, ou a própria peça solta), que é o
    // que a pessoa escolhe no editor; pecas = a lista das unidades (móveis e grupos; lâmpadas soltas e portas não)
    const unidade = (el) => { let g = el; for (let e = el.parentNode; e && e.getAttribute; e = e.parentNode) if (e.tagName === "furnitureGroup") g = e; return g; };
    const pecas = [], vistas = new Set();
    for (const el of doc.querySelectorAll("pieceOfFurniture, furnitureGroup")) {
      if (el.getAttribute("visible") === "false") continue;
      const u = unidade(el), id = u.getAttribute("id");
      if (!id || vistas.has(id)) continue;
      vistas.add(id);
      pecas.push({ id, nome: (u.getAttribute("name") || "").replace(/\+/g, " ").trim() || "(sem nome)", ...(u.tagName === "furnitureGroup" ? { grupo: true } : {}) });
    }
    const moveis = [...doc.getElementsByTagName("pieceOfFurniture")].filter((m) => m.getAttribute("visible") !== "false" && !nomeCortina(m)).map((m) => ({
      nome: (m.getAttribute("name") || "").replace(/\+/g, " ").trim(), x: +num(m, "x").toFixed(1), y: +num(m, "y").toFixed(1),
      w: +num(m, "width").toFixed(1), d: +num(m, "depth").toFixed(1), h: +num(m, "height").toFixed(1),
      elev: +num(m, "elevation").toFixed(1), ang: +num(m, "angle").toFixed(4), cat: String(m.getAttribute("catalogId") || "").split("#").pop().slice(0, 40),
      // Natal (1.0.6): "natal" no nome da peça ou do grupo dela = só aparece com o Natal ativo
      ...((() => { for (let e = m; e && e.getAttribute; e = e.parentNode) if (/natal/i.test(e.getAttribute("name") || "")) return true; return false; })() ? { natal: true } : {}),
      ...(unidade(m).getAttribute("id") ? { un: unidade(m).getAttribute("id") } : {}),
      _m: { modelo: m.getAttribute("model") || "", espelho: m.getAttribute("modelMirrored") === "true", torto: !!(num(m, "pitch", 0) || num(m, "roll", 0)), giro: (m.getAttribute("modelRotation") || "").trim().split(/\s+/).map(Number) },
    })).filter((m) => m.elev < 120 && Math.min(m.w, m.d) >= 5 && (m.elev < 5 || m.w * m.d >= 900)); // pequeno e em cima de outro móvel: fora

    // Peças que vão presas na folha da porta (29/12/2026): o toalheiro atrás da porta acompanha a folha quando ela abre.
    // Ficam numa lista à parte (alto e fino demais para "moveis"); pelasPortas (co-house-aberturas.js) prende cada um na sua porta.
    const presos = [...doc.getElementsByTagName("pieceOfFurniture")].filter((m) => m.getAttribute("visible") !== "false" && PRESO_NA_PORTA.test(`${m.getAttribute("name") || ""} ${m.getAttribute("catalogId") || ""}`)).map((m) => ({
      nome: (m.getAttribute("name") || "").replace(/\+/g, " ").trim(), x: +num(m, "x").toFixed(1), y: +num(m, "y").toFixed(1), w: +num(m, "width").toFixed(1), d: +num(m, "depth").toFixed(1),
      h: +num(m, "height").toFixed(1), elev: +num(m, "elevation").toFixed(1), ang: +num(m, "angle").toFixed(4),
    }));

    const cameras = [];
    for (const c of doc.querySelectorAll("camera, observerCamera")) {
      const tipo = c.getAttribute("attribute");
      const nome = tipo === "storedCamera" ? (c.getAttribute("name") || "Câmera") : tipo === "topCamera" ? "Vista aérea (atual)" : "Visitante (atual)";
      cameras.push({ nome, tipo, x: num(c, "x"), y: num(c, "y"), z: num(c, "z"), yaw: num(c, "yaw"), pitch: num(c, "pitch"), fov: num(c, "fieldOfView", 1.1) });
    }
    if (!luzes.length && !comodos.length && !paredes.length) throw new Error("Não achei paredes, cômodos nem luzes no projeto.");
    // aparelhos com nome conhecido (inclusive os do alto da parede): o editor sugere a entidade quando a pessoa toca perto deles
    const aparelhos = [...doc.getElementsByTagName("pieceOfFurniture")].filter((m) => m.getAttribute("visible") !== "false" && /ar[ -]?condicionado|\bsplit\b|air ?condition|aquecedor|heater|ventilador|\bfan\b|umidificador|purificador|toalheiro|tomada|\btv\b|televis/i.test((m.getAttribute("name") || "").replace(/\+/g, " "))).slice(0, 80).map((m) => ({ nome: (m.getAttribute("name") || "").replace(/\+/g, " ").trim(), x: +num(m, "x").toFixed(1), y: +num(m, "y").toFixed(1) }));
    return { luzes, comodos, paredes, portas, ...(aparelhos.length ? { aparelhos } : {}), cortinas_pecas, moveis, presos, pecas, cameras, alturaParede, semNome };
  }

  // O acabamento da folha: o que a pessoa pôs na peça; senão o do material do modelo. Com imagem (madeira), vai um pedaço pequeno
  // dela (textura = { img, l, a }: repete a cada l × a cm) e a cor média.
  async function acabamento(itens, modelo, f, mat, texto, rep) {
    const hex = (h) => (/^[0-9a-f]{8}$/i.test(h) ? h.slice(2).match(/../g).map((v) => parseInt(v, 16)) : null);
    const imagem = async (arq, l, a, kd = [1, 1, 1]) => {
      try {
        const im = await createImageBitmap(new Blob([await itens[arq]()])), tela = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.drawImage(im, 0, 0, w, h); if (kd.some((v) => v < 1)) { g.globalCompositeOperation = "multiply"; g.fillStyle = `rgb(${kd.map((v) => Math.round(Math.min(1, v) * 255))})`; g.fillRect(0, 0, w, h); } return c; };
        const d = tela(16, 16).getContext("2d").getImageData(0, 0, 16, 16).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) s[j] += d[i + j] / 256;
        const k = Math.min(1, 256 / Math.max(im.width, im.height)), ok = l > 4 && a > 4 && l < 1000 && a < 1000;
        return { cor: s.map(Math.round), ...(ok ? { textura: { img: tela(Math.max(1, Math.round(im.width * k)), Math.max(1, Math.round(im.height * k))).toDataURL("image/jpeg", 0.75), l: +l.toFixed(1), a: +a.toFixed(1) } } : {}) };
      } catch (e) { return null; }
    };
    const da = async (t) => (t?.img && itens[t.img] ? imagem(t.img, t.l, t.a) : null), so = (cor) => (cor ? { cor } : null);
    const m = f.materiais.find((x) => x.nome === mat), posto = (await da(f.textura)) || so(hex(f.cor)) || (await da(m?.textura)) || so(hex(m?.cor || ""));
    if (posto) return posto;
    const pasta = modelo.includes("/") ? modelo.slice(0, modelo.lastIndexOf("/") + 1) : "", lib = texto.match(/^mtllib\s+(.+?)\s*$/m)?.[1];
    if (!pasta || !lib || !itens[pasta + lib]) return {};
    let nome = "", kd = null, mapa = "";
    for (const l of new TextDecoder("latin1").decode(await itens[pasta + lib]()).split(/\r?\n/)) {
      const p = l.trim().split(/\s+/);
      if (p[0] === "newmtl") nome = p.slice(1).join(" "); else if (nome === mat && p[0] === "Kd") kd = p.slice(1, 4).map(Number); else if (nome === mat && p[0] === "map_Kd") mapa = p[p.length - 1];
    }
    if (!kd) return {};
    return (mapa && itens[pasta + mapa] ? await imagem(pasta + mapa, rep?.[0], rep?.[1], kd) : null) || { cor: kd.map((v) => Math.round(Math.min(1, v) * 255)) };
  }

  async function ler(buf) {
    const itens = zip(buf);
    if (!itens["Home.xml"]) throw new Error("Este projeto não tem o Home.xml. Abra e salve de novo num Sweet Home 3D 5.3 ou mais novo.");
    const dados = casa(new TextDecoder().decode(await itens["Home.xml"]()));
    // A folha de cada porta e janela é uma parte separada do modelo? (os modelos do Sweet Home dão nome às partes móveis)
    const vistos = new Map(), { partesDoModelo, relevoDoModelo } = await import("/co_house/static/co-house-aberturas.js?v=23"), avulsas = [];
    for (const p of dados.portas) {
      const m = p.modelo;
      if (!vistos.has(m)) {
        let mv = "", txt = "";
        try {
          const u = itens[m] ? await itens[m]() : null, s = u && u.length < 12e6 ? new TextDecoder("latin1").decode(u) : "";
          mv = /sweethome3d_\w*on_rail/i.test(s) ? "corre" : /sweethome3d_\w*on_hinge/i.test(s) ? "gira" : "";
          if (mv && /^v\s/m.test(s)) txt = s; // só modelos em OBJ (o formato em que o Sweet Home guarda)
        } catch (e) { /* modelo ilegível: fica como peça única */ }
        vistos.set(m, { mv, txt });
      }
      const { mv, txt } = vistos.get(m), f = p._f;
      if (mv) p.move = mv;
      if (txt) {
        try {
          const g = partesDoModelo(txt, f);
          if (g) {
            const { mat, vao, rep, ...resto } = g;
            p.partes = { ...resto, ...(await acabamento(itens, m, f, mat, txt, rep)) };
            if (vao) Object.assign(p, vao); // desenhada aberta: o vão é o da parede, não o da peça com a folha para fora
          }
        } catch (e) { console.warn("Co-House: folhas de", p.nome, e); }
      }
      if (p.avulsa) { if (p.partes) avulsas.push(p); else p.fora = true; }
      delete p.modelo; delete p._f; delete p.avulsa;
    }
    dados.portas = dados.portas.filter((p) => !p.fora);
    // o formato real dos móveis perto de porta ou janela (até 1,5 m): esconde a cortina e a sombra no lugar certo
    const lidos = new Map();
    for (const m of dados.moveis) {
      const f = m._m; delete m._m;
      if (!f?.modelo || f.torto || m.h < 15 || !dados.portas.some((p) => { const c = Math.cos(p.angulo || 0), s = Math.sin(p.angulo || 0), dx = m.x - p.x, dy = m.y - p.y, r = Math.hypot(m.w, m.d) / 2; return Math.abs(dx * c + dy * s) < p.largura / 2 + r + 40 && Math.abs(-dx * s + dy * c) < 150 + r; })) continue;
      const giro = f.giro.length === 9 ? f.giro : null, k = [f.modelo, giro, f.espelho, m.w, m.d].join("|");
      if (!lidos.has(k)) {
        let r = null;
        try { const u = itens[f.modelo] ? await itens[f.modelo]() : null; if (u && u.length < 80e6) r = relevoDoModelo(u, { w: m.w, d: m.d, giro, espelho: f.espelho }); } catch (e) { console.warn("Co-House: formato de", m.nome, e); }
        lidos.set(k, r); await new Promise((q) => setTimeout(q)); // deixa a tela respirar entre um modelo e outro
      }
      if (lidos.get(k)) m.relevo = lidos.get(k);
    }
    // o fechamento de vidro virou vão: deixa de ser um bloco de móvel
    dados.moveis = dados.moveis.filter((m) => !avulsas.some((p) => m.nome === p.nome.replace(/\+/g, " ").trim() && Math.hypot(m.x - p.x, m.y - p.y) < 1));
    return dados;
  }

  // Ponto da casa (cm; z = altura) → pixel da imagem renderizada com a câmera (mesma conta do Sweet Home: campo de visão horizontal).
  function projetor(cam, W, H) {
    const a = -cam.yaw + Math.PI, cy = Math.cos(-a), sy = Math.sin(-a), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const f = (W / 2) / Math.tan(cam.fov / 2);
    return (x, y, z = 0) => {
      const X = x - cam.x, Y = z - cam.z, Z = y - cam.y;
      const x1 = cy * X + sy * Z, z1 = -sy * X + cy * Z;
      const y2 = cp * Y - sp * z1, z2 = sp * Y + cp * z1;
      return [W / 2 + f * x1 / -z2, H / 2 - f * y2 / -z2];
    };
  }

  // Ponto do chão (z = 0; ou de outra altura) que um pixel da imagem mostra (para tocar na planta e saber onde é na casa)
  function chao(cam, W, H, px, py, alt = 0) {
    const a = -cam.yaw + Math.PI, f = (W / 2) / Math.tan(cam.fov / 2);
    const dx = (px - W / 2) / f, dy = -(py - H / 2) / f, dz = -1;
    const cp = Math.cos(-cam.pitch), sp = Math.sin(-cam.pitch);
    const y1 = cp * dy - sp * dz, z1 = sp * dy + cp * dz, x1 = dx;
    const ca = Math.cos(a), sa = Math.sin(a);
    const X = ca * x1 + sa * z1, Z = -sa * x1 + ca * z1;
    const t = (alt - cam.z) / y1;
    return [cam.x + t * X, cam.y + t * Z];
  }

  // O mesmo lugar da casa visto por outra câmera (x e y em % da imagem). luz = [x, y, z] da lâmpada do botão, quando há
  const chaveCam = (q) => (q ? [q.x, q.y, q.z, q.yaw, q.pitch, q.fov].map((v) => Math.round(Number(v) * 1000) / 1000).join("|") : "");
  function mudarCamera(sh, de, para, W, H, x, y, luz) {
    const pr = projetor(para, W, H), alt = Number(sh.alturaParede) || 250, em = (z) => [...chao(de, W, H, (x / 100) * W, (y / 100) * H, z), z];
    const dentro = ([a, b]) => (sh.comodos || []).some(({ pontos: q }) => { let d = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > b) !== (q[j][1] > b) && a < ((q[j][0] - q[i][0]) * (b - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) d = !d; return d; });
    let pt;
    if (luz) { // o ponto (no teto, no chão ou no alto da parede) mais perto da lâmpada; longe de todos: a própria lâmpada
      const longe = (q) => Math.hypot(q[0] - luz[0], q[1] - luz[1]);
      pt = [em(luz[2]), em(0), em(alt)].sort((a, b) => longe(a) - longe(b))[0];
      if (longe(pt) > 200) pt = luz;
    } else pt = [em(0), em(alt)].find(dentro) || em(0);
    const [u, v] = pr(...pt), lim = (n) => Math.round(Math.min(98, Math.max(2, n)) * 100) / 100;
    return [lim((u / W) * 100), lim((v / H) * 100)];
  }

  return { ler, casa, projetor, chao, zip, chaveCam, mudarCamera };
})();
window.CoHouseSh3d = CoHouseSh3d;
const CO_DEV = /_dev$/.test("co_house"); // o pacote do laboratório troca este nome (dev/gerar_dev.py)

/* ---------- etapa 4: monta a planta (camadas + botões) a partir das etapas 1–3 ---------- */

// Nome do arquivo da vista de cima 2D que o editor gera do .sh3d (o arquivo é do Co-House, não da pessoa)
const VISTA_GERADA_NOME = "Render_Robo vista de cima.jpg";

const CoHouseGerar = (() => {
  // 14/12/2026: o botão também pode ser um aparelho (ar, cortina/portão, TV/som, umidificador) ou um atalho (cena,
  // script). Fechadura e alarme ficam de fora de propósito: um toque sem querer na planta não pode destrancar nem desarmar.
  const APARELHOS = ["climate", "cover", "media_player", "humidifier", "scene", "script"];
  const ICONE_APARELHO = { climate: "mdi:air-conditioner", cover: "mdi:window-shutter", media_player: "mdi:television", humidifier: "mdi:air-humidifier", scene: "mdi:palette", script: "mdi:script-text-play" };
  const palavras = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const mesmoNome = (a, b) => palavras(a).join(" ") === palavras(b).join(" ");

  // Luzes da planta (uma por nome nas imagens), com a ligação da etapa 3
  function luzes(cfg, todas) {
    const lig = cfg.ligacoes?.luzes || {};
    const m = new Map();
    for (const i of (cfg.imagens?.itens || []).filter((x) => ["acesa", "cor", "mapa"].includes(x?.tipo))) { // "nao" fica guardado, fora da planta
      const l = m.get(i.luz) || { nome: i.luz, itens: [] };
      l.itens.push(i);
      m.set(i.luz, l);
    }
    for (const [nome, g] of Object.entries(lig)) if (g?.extra && !m.has(nome)) m.set(nome, { nome, itens: [], extra: true }); // botão novo sem imagem
    for (const g of Object.values(lig)) if (g?.botao && lig[g.botao] && !m.has(g.botao)) m.set(g.botao, { nome: g.botao, itens: [] }); // botão cujas imagens acendem todas com outra entidade
    return [...m.values()].map((l) => {
      const g = lig[l.nome] || {};
      const rgb = l.itens.some((i) => i.tipo === "mapa");
      return { ...l, lig: g, rgb, entity: g.entity || "", chave: g.entity || `luz:${l.nome}` };
    }).filter((l) => todas || l.entity); // todas: o editor mostra também as que ainda não têm entidade
  }

  // Posição sugerida do botão (em % da imagem): a lâmpada com o mesmo nome no Sweet Home, senão o cômodo com o mesmo nome
  function posicaoSh3d(cfg, nome, W, H) {
    const sh = cfg.sh3d, cam = sh?.camera;
    if (!sh || !cam || !window.CoHouseSh3d) return null;
    const p = window.CoHouseSh3d.projetor(cam, W, H);
    const luz = (sh.luzes || []).find((l) => mesmoNome(l.nome, nome));
    let pt = null;
    if (luz) pt = p(luz.centro[0], luz.centro[1], luz.pontos[0]?.[2] ?? 0);
    else {
      const c = (sh.comodos || []).find((x) => mesmoNome(x.nome, nome) || palavras(nome).join(" ").includes(palavras(x.nome).join(" ")));
      if (c) pt = p(c.pontos.reduce((a, q) => a + q[0], 0) / c.pontos.length, c.pontos.reduce((a, q) => a + q[1], 0) / c.pontos.length, 0);
    }
    if (!pt) return null;
    const x = Math.round((pt[0] / W) * 10000) / 100, y = Math.round((pt[1] / H) * 10000) / 100;
    return x >= 0 && x <= 100 && y >= 0 && y <= 100 ? [x, y] : null;
  }

  // Monta { image, layers, icons, lista } — lista = botões para a tela da etapa 4
  function planta(cfg, pasta, W, H, botoes = {}, op = {}) {
    const url = (a) => pasta + a;
    const ls = luzes(cfg, op.todas);
    const antigas = cfg.layers || [];
    const ordem = (e) => { const k = antigas.findIndex((l) => (l.entity || l.control_entity) === e); return k < 0 ? 999 : k; };

    // luz da decoração de época (1.0.6): marcada na luz; sem a marca, "natal" no nome
    const decL = (l) => (l.lig?.opcoes?.decoracao ?? (/natal/i.test(l.nome || "") || (l.itens || []).some((i) => /\(natal\)\.[a-z0-9]+$/i.test(i.arquivo)))) === true;
    // camadas
    const layers = [], cams = cfg.imagens?.cams || {}, kCam = window.CoHouseSh3d?.chaveCam(cfg.sh3d?.camera); // só fotos da câmera de agora
    for (const l of ls) {
      if (!l.entity) continue;
      const g = l.lig, op = g.opcoes || {}, fotos = l.itens.filter((x) => !cams[x.arquivo] || !kCam || cams[x.arquivo] === kCam);
      // pisca-pisca (1.0.6): jeito, tempo (s) e brilho (%) escolhidos na luz
      const pisca0 = (c) => (op.piscar ? { ...c, piscar: { modo: op.piscar_modo || "colorido", tempo: +op.piscar_tempo || 3.6, brilho: Math.round(+op.piscar_brilho || 100) / 100 } } : c);
      // luz da decoração de época: só aparece com a decoração ligada (o card esconde a camada e o botão)
      const pisca = (c) => (decL(l) ? { ...pisca0(c), natal: true } : pisca0(c));
      for (const i of fotos.filter((x) => x.tipo === "mapa")) {
        const c = { entity: l.entity };
        if (g.fallback) c.fallback = g.fallback;
        if (op.energia && g.power) c.power = g.power;
        if (g.restore) c.restore = g.restore;
        if (g.saved) c.saved = g.saved;
        c.map = url(i.arquivo);
        if (i.rgb_foto && cfg.imagens?.base) c.map_base = url(cfg.imagens.base); // foto da casa acesa: o card tira a planta apagada
        layers.push([ordem(l.entity), pisca(c)]);
      }
      const cores = fotos.filter((x) => x.tipo === "cor");
      if (cores.length && op.cor && g.color_entity) {
        layers.push([ordem(l.entity), { entity: l.entity, color_entity: g.color_entity, images: Object.fromEntries(cores.map((i) => [i.cor, url(i.arquivo)])) }]);
      } else if (cores.length) {
        layers.push([ordem(l.entity), { entity: l.entity, image: url(cores[0].arquivo) }]); // sem seletor: a primeira cor
      }
      for (const i of fotos.filter((x) => x.tipo === "acesa")) layers.push([ordem(l.entity), pisca({ entity: l.entity, image: url(i.arquivo) })]);
    }
    layers.sort((a, b) => a[0] - b[0]);

    // botões: os que já existem continuam (mesma posição e jeito); luz sem botão ganha um na posição do Sweet Home
    const lista = [];
    const icons = [];
    const representa = (ic, e) => ic.entity === e || ic.hold === e || (ic.hold_fallback || []).includes(e);
    // jeito do botão escolhido na etapa 4 (sem escolha: ponto com ícone, como sempre foi)
    const jeito = (b, ic) => {
      const f = b.forma ?? ic?.forma, a = b.aparencia ?? ic?.aparencia;
      const forma = ["circulo", "retangulo"].includes(f) ? f : "ponto";
      let aparencia = ["invisivel", "hover"].includes(a) ? a : "icone";
      if (forma !== "ponto" && aparencia === "icone") aparencia = "invisivel"; // área (círculo/retângulo) não tem ícone
      return { forma, aparencia, w: b.w ?? ic?.w ?? (forma === "retangulo" ? 8 : 6), h: b.h ?? ic?.h ?? 12, icon: b.icon ?? ic?.icon ?? "" };
    };
    const aplicarJeito = (ic, j) => {
      const { forma: _f, aparencia: _a, w: _w, h: _h, ...out } = ic; // tira o jeito antigo antes de pôr o novo
      if (j.forma !== "ponto") { out.forma = j.forma; out.w = j.w; if (j.forma === "retangulo") out.h = j.h; }
      if (j.aparencia !== "icone") out.aparencia = j.aparencia;
      if (j.icon) out.icon = j.icon;
      return out;
    };
    const energia = (ic, g) => { // só quando a opção foi mexida no editor (planta antiga fica como estava)
      if (!g || !("desligar" in g)) return ic;
      const { power: _p, light_only: _l, ...out } = ic;
      if (g.opcoes?.energia && g.power) { out.power = g.power; if (g.desligar === "lampada") out.light_only = true; }
      return out;
    };
    // Segurar (13/12/2026): imagens do botão que acendem com outra lâmpada (ligação com "botao"). O escolhido no editor
    // (botoes[chave].hold; "" = detalhes do próprio botão) vale; sem escolha, o ícone salvo fica como está (planta
    // antiga); sem nada, a 1ª lâmpada dessas imagens. A reserva dela vai junto (hold_fallback).
    const segurar = (ic, l, b) => {
      if (!l) return ic;
      let alvo;
      if (b && "hold" in b) alvo = b.hold || "";
      else if (ic.hold) return ic;
      else alvo = ls.filter((x) => x !== l && x.entity && x.lig.botao === l.nome).map((x) => x.entity).find((e) => e.startsWith("light.") && e !== ic.entity) || "";
      const { hold: _h, hold_fallback: _hf, ...out } = ic;
      if (!alvo) return out;
      const fb = ls.find((x) => x.entity === alvo)?.lig.fallback;
      return { ...out, hold: alvo, ...(Array.isArray(fb) && fb.length ? { hold_fallback: fb } : {}) };
    };
    const r2 = (v) => Math.round(v * 100) / 100;
    for (const ic0 of cfg.icons || []) {
      const { oculto: _o, ...ic } = ic0;
      const luz = ls.find((l) => l.entity && ic.entity === l.entity) || ls.find((l) => l.entity && representa(ic, l.entity));
      const chave = ic.entity;
      const b = botoes[chave] || {};
      const j = jeito(b, ic);
      lista.push({ chave, nome: luz?.nome || ic.entity, luz: luz?.nome, imagens: luz?.itens.length || 0, x: b.x ?? ic.x, y: b.y ?? ic.y, oculto: !!b.oculto, origem: "planta atual", ...j, ...(luz && decL(luz) ? { dec: true } : {}) });
      const pronto = segurar(aplicarJeito(energia({ ...ic, x: b.x ?? ic.x, y: b.y ?? ic.y }, luz && luz.entity === ic.entity ? luz.lig : null), j), luz && luz.entity === ic.entity ? luz : null, botoes[chave]);
      const pr2 = luz && decL(luz) ? { ...pronto, natal: true } : (({ natal: _n, ...r }) => r)(pronto); // botão da decoração de época
      icons.push(b.oculto ? { ...pr2, oculto: true } : pr2); // excluído fica guardado (o card não mostra) para poder voltar
    }
    const feitos = new Set(), novas = [];
    for (const l of ls) {
      if (l.entity && (cfg.icons || []).some((ic) => representa(ic, l.entity))) continue;
      if (l.lig.botao && ls.some((x) => x.nome === l.lig.botao)) continue; // imagem com outra entidade: é do botão de outra luz
      if (feitos.has(l.chave)) continue; // duas luzes com a mesma entidade: um botão só
      feitos.add(l.chave);
      novas.push(l);
    }
    // lugar do botão novo: o escolhido; senão a lâmpada no Sweet Home; senão a parte que clareia na imagem; senão uma fileira
    const lugar = (l) => ({ b: botoes[l.chave] || {}, sug: posicaoSh3d(cfg, l.nome, W, H), auto: op.sugestoes?.[l.nome] });
    const semLugar = novas.filter((l) => { const q = lugar(l); return q.b.x == null && !q.sug && !q.auto; });
    for (const l of novas) {
      const { b, sug, auto } = lugar(l);
      const k = semLugar.indexOf(l), fx = semLugar.length < 2 ? 50 : 6 + (k * 88) / (semLugar.length - 1);
      const x = b.x ?? sug?.[0] ?? auto?.[0] ?? r2(fx), y = b.y ?? sug?.[1] ?? auto?.[1] ?? 50;
      const origem = b.x != null ? "posição escolhida" : sug ? "Sweet Home" : auto ? "parte que acende na imagem" : "fileira (arraste)";
      const dom = String(l.entity || "").split(".")[0], ar = dom === "climate"; // ar: toque abre o controle do ar
      const icAp = ICONE_APARELHO[dom]; // aparelho ou atalho: ícone padrão pelo tipo
      const j = jeito(b, l.rgb ? { icon: "mdi:led-strip-variant" } : icAp ? { icon: icAp } : null);
      lista.push({ chave: l.chave, nome: l.nome, luz: l.nome, imagens: l.itens.length, extra: !!l.extra, semEntidade: !l.entity, x, y, oculto: !!b.oculto, origem, ...j, ...(decL(l) ? { dec: true } : {}) });
      if (b.oculto || !l.entity) continue;
      let ic = { entity: l.entity, x, y, color: "white" };
      if (l.rgb) Object.assign(ic, { kind: "rgb", icon: "mdi:led-strip-variant" });
      else if (ar) Object.assign(ic, { kind: "climate", icon: "mdi:air-conditioner" });
      else if (icAp) ic.icon = j.icon || icAp;
      if (l.lig.opcoes?.energia && l.lig.power && (l.rgb || "desligar" in l.lig)) {
        ic.power = l.lig.power;
        if (l.lig.desligar === "lampada") ic.light_only = true;
      }
      if (l.lig.restore) ic.restore = l.lig.restore;
      if (l.lig.saved) ic.saved = l.lig.saved;
      if (decL(l)) ic.natal = true;
      icons.push(segurar(aplicarJeito(ic, j), l, b));
    }
    return { image: cfg.imagens?.base ? url(cfg.imagens.base) : cfg.image, layers: layers.map((x) => x[1]), icons, lista };
  }

  return { planta, luzes, APARELHOS, ICONE_APARELHO };
})();
window.CoHouseGerar = CoHouseGerar;
const CO_APARELHOS = CoHouseGerar.APARELHOS, CO_ICONE_APARELHO = CoHouseGerar.ICONE_APARELHO;

/* ---------- o item da barra lateral ---------- */

// Calibração planta → robô (0.9.0). pts = [{ px, py, rx, ry }]: ponto na planta (% da imagem) e o mesmo ponto em
// coordenadas do robô. ratio = largura/altura da imagem (a planta em % não tem a mesma escala nos dois eixos).
// 2 pontos: escala + giro + deslocamento (sem espelhar). 3 ou mais: ajuste completo (mínimos quadrados).
// Devolve { paraRobo(px, py) -> [rx, ry], erro (média, em unidades do robô; 0 com 2 pontos), escala (unid. por % da altura) } ou null.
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

// Centro de um polígono pela ÁREA (pts em % da planta). Mesma conta do card (co-house-card.js).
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
function coRoboDoCoVacuum(robos, entidade) {
  return (Array.isArray(robos) ? robos : []).find((x) => x && entidade && (x.entidade === entidade || x.entidade_origem === entidade)) || null;
}

class CoHousePanel extends HTMLElement {
  /*
    Rascunho (0.17): tudo o que se muda no editor (as três abas) fica em memória até Salvar.
      _sh3d (importação nova) · _esc (o que é cada imagem) · _lig (entidades, cômodos ↔ áreas) · _botoes / _icons · _meds
      _extras (saudação, luzes acesas) · _rb (robô e calibração) · _apagar (imagens publicadas a apagar) · _gerados (máscara)
    Imagens enviadas ou geradas vão para o rascunho da sessão na integração (rascunhos/<_sessao>/): a planta publicada só
    muda ao Salvar. Desfazer/Refazer cobre as edições (_estadoPlanta); importar e enviar arquivos têm o próprio desfazer.
  */
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._modo = "ver";
    this._cfg = null;
    this._apagar = [];
    this._teclaFn = (ev) => this._tecla(ev);
    this._sairFn = (ev) => { if (this._modo === "editar" && this._sujo()) { ev.preventDefault(); ev.returnValue = ""; } };
  }

  connectedCallback() {
    window.addEventListener("keydown", this._teclaFn);
    window.addEventListener("beforeunload", this._sairFn);
    if (this._hass && this._cfg && !this._assinando) this._assinar();
    if (this._miniPend) this._agendarMiniaturas("gerando"); // voltou para a tela: continua esperando as miniaturas
  }

  disconnectedCallback() {
    window.removeEventListener("keydown", this._teclaFn);
    window.removeEventListener("beforeunload", this._sairFn);
    this._gravarRascunhoLocal(); // saiu pela barra lateral: o rascunho fica guardado neste navegador
    this._assinando?.then((u) => u?.()).catch(() => {});
    this._assinando = null;
    clearTimeout(this._miniT); // fora da tela não fica perguntando pelas miniaturas (até 40 vezes)
    this._miniT = null;
    this._agrupaVigia?.disconnect();
  }

  // Ctrl+Z desfaz e Ctrl+Y (ou Ctrl+Shift+Z) refaz no editor; Ctrl+S salva; Esc fecha o que estiver aberto
  _tecla(ev) {
    if (!this.isConnected || this._modo !== "editar") return;
    if (ev.key === "Escape" && (this._dialogo || this._zoom || this._versoesAbertas || this._menusAbertos())) {
      ev.preventDefault();
      if (this._dialogo) this._acao("dlg", { dataset: { v: "cancelar" } });
      else if (this._zoom) { const k = this._zoomNome; this._zoom = null; this._render(); this.shadowRoot.querySelector(`[data-a="img-ver"][data-k="${CSS.escape(k || "")}"]`)?.focus(); }
      else if (this._menusAbertos()) { const volta = this._menuFl || (this._menuAdd ? "menu-add" : this._itemMenu ? "item-menu" : ""); this._fecharMenus(); this._render(); if (volta) this.shadowRoot.querySelector(`[data-a="${volta}"]`)?.focus(); }
      else { this._versoesAbertas = false; this._render(); }
      return;
    }
    if (this._dialogo) return;
    if ((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === "s") { ev.preventDefault(); this._salvar(); return; }
    const alvo = ev.composedPath?.()[0];
    if (alvo && (/^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName) || alvo.isContentEditable)) return;
    if (!this._pronto) return;
    if (this._passo === 3 && (ev.key === "Delete" || ev.key === "Backspace") && this._sel && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      // Delete apaga o que está selecionado (dá para voltar com Ctrl+Z)
      ev.preventDefault();
      const s = String(this._sel);
      if (s === "robo") this._acaoPlanta("robo-excluir", { dataset: {} });
      else if (s.startsWith("med:")) this._acaoPlanta("med-excluir", { dataset: { m: s.slice(4) } });
      else if (s.startsWith("ab:")) this._acaoPlanta("ab-excluir", { dataset: {} });
      else if (s.startsWith("br:")) this._acaoPlanta("br-excluir", { dataset: {} });
      else if (s.startsWith("ex:")) this._acaoPlanta("ex-esconder", { dataset: { x: s.slice(3) } });
      else this._acaoPlanta("bt-excluir", { dataset: {} });
      return;
    }
    if (!(ev.ctrlKey || ev.metaKey)) return;
    const k = String(ev.key).toLowerCase();
    if (this._passo === 3 && (k === "c" || k === "v") && !ev.shiftKey && !ev.altKey) { // copiar e colar botão ou indicador
      if (k === "c" && String(globalThis.getSelection?.() || "").trim()) return; // texto selecionado: o copiar normal
      if (k === "c" ? this._copiarItem() : this._colarItem()) ev.preventDefault();
      return;
    }
    if (k !== "z" && k !== "y") return;
    ev.preventDefault();
    this._voltar(k === "y" || ev.shiftKey ? 1 : -1);
  }

  // Ctrl+C / Ctrl+V na aba Planta (14/12/2026). Indicador: a cópia leva tudo (sensor, textos, aparência e tamanho).
  // Botão: a cópia leva o jeito (formato, aparência, ícone, tamanho), mas não a entidade nem as imagens, porque uma
  // entidade é um botão só e cada imagem acende num botão só; o botão colado pede a entidade.
  _copiarItem() {
    const s = String(this._sel || "");
    if (s.startsWith("med:")) {
      const m = this._meds.find((x) => `med:${x.id}` === s);
      if (!m) return false;
      this._copia = { tipo: "med", dados: JSON.parse(JSON.stringify(m)) };
    } else {
      const g = this._gerado?.lista.find((x) => x.chave === s);
      if (!g || s === "robo" || s.startsWith("ex:")) return false;
      const { x: _x, y: _y, oculto: _o, ...jeito } = this._botoes[s] || {};
      this._copia = { tipo: "botao", dados: { ...jeito, forma: g.forma, aparencia: g.aparencia, w: g.w, h: g.h, ...(g.icon ? { icon: g.icon } : {}), x: g.x, y: g.y }, nome: g.nome };
    }
    this._avisar(this._copia.tipo === "med" ? "Indicador copiado. Ctrl+V cola um igual ao lado." : "Botão copiado. Ctrl+V cola um com o mesmo jeito, sem a entidade.");
    return true;
  }
  _colarItem() {
    const c = this._copia;
    if (!c) return false;
    const antes = this._estadoPlanta(), lado = (v) => Math.round(Math.min(97, Math.max(3, (v ?? 50) + 3)) * 100) / 100;
    if (c.tipo === "med") {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const m = { ...JSON.parse(JSON.stringify(c.dados)), id, x: lado(c.dados.x), y: lado(c.dados.y) };
      this._meds.push(m);
      this._sel = `med:${id}`;
      c.dados = { ...c.dados, x: m.x, y: m.y }; // colar de novo: mais um passo ao lado
    } else {
      let n = 1;
      while (this._luzesDaPlanta().some((l) => l.nome === `Novo botão ${n}`) || this._lig.luzes[`Novo botão ${n}`]) n++;
      const nome = `Novo botão ${n}`, d = c.dados;
      this._lig.luzes[nome] = { extra: true };
      this._botoes[`luz:${nome}`] = { ...d, x: lado(d.x), y: lado(d.y) };
      this._sel = `luz:${nome}`;
      c.dados = { ...d, x: lado(d.x), y: lado(d.y) };
    }
    this._marcarNovo(this._sel);
    this._empilhar(antes);
    this._render();
    this._avisar(c.tipo === "med" ? "Indicador colado ao lado." : "Botão colado ao lado: escolha a entidade dele.");
    return true;
  }

  // Estado editável do rascunho (o que Desfazer/Refazer troca e o que diz se há mudança). Ordem fixa: o rascunho guardado
  // no navegador usa a mesma lista.
  _estadoPlanta() { return JSON.stringify([this._esc, this._lig, this._botoes, this._icons, this._meds, this._extras, this._rb ?? null, this._apagar || [], this._natalEd(), this._abs || [], this._camItens ?? null, this._guardarComo || "", this._brs ?? null]); }

  _porEstado(texto) {
    const e = JSON.parse(texto);
    [this._esc, this._lig, this._botoes, this._icons, this._meds, this._extras, this._rb] = e;
    this._apagar = e[7] || [];
    this._natalE = e[8] || undefined;
    this._abs = e[9] || null; // null: volta às da casa salva
    this._camItens = e[10] ?? null; // rascunho de antes de 28/12: sem câmera anotada, vale a do projeto
    this._guardarComo = e[11] || "";
    this._brs = e[12] ?? null; // null: volta aos da casa salva
  }

  // ---------------------------------------------------------------- troca de câmera (28/12/2026)
  // As posições (botões, indicadores, robô) valem para a câmera _camItens. Câmera nova: vão para o mesmo lugar da casa.
  _acertarCamera() {
    const sh = this._sh(), cam = sh?.camera, K = CoHouseSh3d.chaveCam;
    if (!cam || !this._botoes) return;
    const nova = (({ x, y, z, yaw, pitch, fov }) => ({ x, y, z, yaw, pitch, fov }))(cam);
    if (!this._camItens) { this._camItens = nova; return; }
    if (K(this._camItens) === K(nova)) return;
    // nada foi mexido desde a última troca: parte das posições originais (trocar e voltar não tira nada do lugar)
    if (this._camTroca?.depois === this._estadoPlanta()) this._porEstado(this._camTroca.antes);
    const antes = this._estadoPlanta(), de = this._camItens;
    if (K(de) !== K(nova)) {
      const [W, H] = this._whFoto || this._baseWH || [2560, 1280];
      const num = (o, x = "x", y = "y") => o && [o[x], o[y]].every((v) => v !== null && v !== "" && Number.isFinite(Number(v)));
      const lampada = (k) => this._lampadaDe(k, sh);
      const move = (o, luz, x = "x", y = "y") => { if (num(o, x, y)) [o[x], o[y]] = CoHouseSh3d.mudarCamera(sh, de, nova, W, H, Number(o[x]), Number(o[y]), luz); };
      for (const [k, o] of Object.entries(this._botoes)) move(o, lampada(k));
      for (const o of this._icons || []) move(o, lampada(o.entity));
      for (const o of this._meds || []) if ((o.onde || "lugar") === "lugar") move(o);
      if (this._rb) { move(this._rb); for (const o of this._rb.calib || []) move(o, null, "px", "py"); }
      this._camItens = nova;
    }
    this._autoPos = {}; this._autoTentou = null;
    this._camTroca = { antes, depois: this._estadoPlanta() };
  }

  // Onde fica, na casa, a lâmpada do botão (pelo nome da luz ligada a ele)
  _lampadaDe(chave, sh) {
    const n = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(" ");
    const nomes = String(chave).startsWith("luz:") ? [String(chave).slice(4)] : Object.entries(this._lig?.luzes || {}).filter(([, g]) => g?.entity === chave).map(([k]) => k);
    const l = nomes.map((k) => (sh.luzes || []).find((q) => n(q.nome) === n(k))).find(Boolean);
    return l ? [l.centro[0], l.centro[1], l.pontos?.[0]?.[2] ?? 0] : null;
  }

  // Planta salva com a câmera trocada e os botões no lugar antigo: compara os botões das luzes com as lâmpadas do projeto,
  // vistas por cada câmera salva. Devolve a câmera de onde os botões vieram, só quando ela é claramente melhor.
  _cameraTrocada() {
    const sh = this._sh(), K = CoHouseSh3d.chaveCam;
    if (!sh?.camera || !this._icons || K(this._camItens) !== K(sh.camera)) return null;
    const pares = this._icons.map((o) => [Number(o.x), Number(o.y), this._lampadaDe(o.entity, sh)]).filter(([x, y, l]) => l && Number.isFinite(x) && Number.isFinite(y));
    if (pares.length < 4) return null;
    const erro = (cam) => { const p = CoHouseSh3d.projetor(cam, 200, 100), d = pares.map(([x, y, l]) => { const [u, v] = p(...l); return Math.hypot(u - x * 2, v - y) / 2; }).sort((a, b) => a - b); return d[d.length >> 1]; };
    const hoje = erro(sh.camera), [e, cam] = (sh.cameras || []).filter((q) => K(q) !== K(sh.camera)).map((q) => [erro(q), q]).sort((a, b) => a[0] - b[0])[0] || [];
    this._errosCam = [hoje, e];
    return cam && hoje > 10 && e < hoje / 2 ? cam : null;
  }

  _avisoCamera() {
    const cam = this._cameraTrocada();
    return cam ? `<p class="aviso" role="status">Os botões estão no lugar de outra câmera (${this._e(cam.nome)}).</p><button class="bt pri" data-a="levar-botoes"><ha-icon icon="mdi:map-marker-check-outline"></ha-icon>Levar os botões para o lugar</button>` : "";
  }

  // Projeto com câmeras e nenhuma escolhida: a pessoa tem de dizer qual é a dos renders antes de seguir
  _faltaCamera() { const sh = this._sh(); return !!sh && !sh.camera && !!sh.cameras?.length; }

  // A foto do fundo é de outra câmera (ou de uma planta que vai sair)? Enquanto a nova não chega, fica só o desenho
  _fundoVelho() {
    const cam = this._sh()?.camera, cfg = this._cfg || {}, b = this._esc ? this._baseArq() : cfg.imagens?.base || "";
    if (this._faltaCamera()) return true;
    if (!cam || !(b || cfg.image) || (this._imgs || []).find((i) => i.arquivo === b)?.origem === "rascunho") return false;
    if (!b) return !!cfg.imagens?.base && (this._apagar || []).includes(cfg.imagens.base);
    const K = CoHouseSh3d.chaveCam, k = K(cam);
    return !!cfg.sh3d?.camera && K(cfg.sh3d.camera) !== k && this._fotoOk !== k;
  }

  // Imagens em uso que ainda são da câmera antiga
  _fotosVelhas() {
    const k = CoHouseSh3d.chaveCam(this._sh()?.camera);
    return k ? this._imgsVivas().filter((i) => ["base", "acesa", "cor", "mapa"].includes(this._esc?.[i.arquivo]?.tipo) && this._camDaFoto(i) !== k) : [];
  }

  // Foto da pasta que a planta salva não usa: pode ser de outra planta. Só entra numa luz se a pessoa escolher
  _sobra(im) {
    const s = this._cfg?.imagens || {}, itens = Array.isArray(s.itens) ? s.itens : [];
    return im.origem !== "rascunho" && itens.length > 0 && im.arquivo !== s.base && im.arquivo !== s.cima && !itens.some((i) => i?.arquivo === im.arquivo) && !/\(natal\)\.[a-z0-9]+$/i.test(im.arquivo);
  }

  // De que câmera é a foto (imagens.cams, gravado ao salvar): enviada agora = a de agora; sem registro = a da planta salva
  _camDaFoto(im) {
    const K = CoHouseSh3d.chaveCam, k = K(this._sh()?.camera), cfg = this._cfg || {};
    return im.origem === "rascunho" || this._fotoOk === k ? k : cfg.imagens?.cams?.[im.arquivo] || (this._sobra(im) ? "?" : K(cfg.sh3d?.camera) || k);
  }

  // Fundo provisório: chão e paredes do projeto pela câmera escolhida
  _fundoDesenho() {
    if (!this._sh()?.camera) return "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 2 1'/%3E";
    const sh = this._sh(), [W, H] = this._whFoto || [2560, 1280], k = `${CoHouseSh3d.chaveCam(sh.camera)}|${sh.importado_em}|${W}x${H}`;
    if (this._desenhoDe !== k) {
      const p = CoHouseSh3d.projetor(sh.camera, W, H), pt = (...q) => p(...q).map((v) => Math.round(v)).join(",");
      this._desenhoDe = k;
      this._desenho = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#1b1f24"/>`
        + (sh.comodos || []).map((q) => `<polygon points="${q.pontos.map(([x, y]) => pt(x, y, 0)).join(" ")}" fill="#2a3038" stroke="#55606d" stroke-width="${W / 900}"/>`).join("")
        + (sh.paredes || []).map(([x1, y1, x2, y2, h]) => `<polygon points="${pt(x1, y1, 0)} ${pt(x2, y2, 0)} ${pt(x2, y2, h || 250)} ${pt(x1, y1, h || 250)}" fill="#8a97a6" fill-opacity=".07"/><polyline points="${pt(x1, y1, h || 250)} ${pt(x2, y2, h || 250)}" fill="none" stroke="#8a97a6" stroke-width="${W / 640}"/>`).join("")
        + `<text x="${W / 2}" y="${H * 0.97}" fill="#c3ccd6" font-family="Roboto,sans-serif" font-size="${Math.round(W / 70)}" text-anchor="middle">Esperando a foto desta câmera: envie na aba Imagens</text></svg>`)}`;
    }
    return this._desenho;
  }

  // "Começar do zero": a planta de hoje sai inteira ao salvar (as imagens ficam no cofre enquanto houver versão que as use)
  _zerarPlanta() {
    const vista = this._vistaGerada();
    this._apagar = [...new Set([...(this._apagar || []), ...[...(this._imgs || []), ...(this._imgsNatal || [])].filter((i) => i.origem !== "rascunho" && i.arquivo !== vista && !/^(mascara_|render_robo vista de cima)/i.test(i.arquivo)).map((i) => i.arquivo)])];
    this._lig = { luzes: {}, comodos: {} }; this._botoes = {}; this._icons = []; this._meds = []; this._abs = []; this._rb = null;
    this._natalE = { entidade: "", quando: "ligada", pares: {}, rgb: {} };
    if (this._esc?.[vista]) this._esc[vista] = { tipo: "nao" }; // a vista 2D é escolha de cada planta
    this._camItens = null; this._camTroca = null; this._sel = null;
  }

  // ---------------------------------------------------------------- Natal (1.0.6)
  // Imagens "X (Natal).png" (enviadas pelo botão de Natal) trocam a imagem normal com o mesmo nome (ou a mais parecida)
  // enquanto a entidade escolhida está ligada (ou só conectada). Fica em imagens.natal { entidade, quando, trocas, pares }.
  _natalEd() {
    if (this._natalE === undefined) {
      if (!this._cfg) return { entidade: "", quando: "ligada", pares: {} };
      const n = this._cfg.imagens?.natal || {};
      this._natalE = { entidade: n.entidade || "", quando: n.quando === "conectada" ? "conectada" : "ligada", pares: { ...(n.pares || {}) }, rgb: { ...(n.rgb || {}) }, nome: n.nome || "", ...(Array.isArray(n.pecas) ? { pecas: [...n.pecas] } : {}), ...(typeof n.ativo === "boolean" ? { ativo: n.ativo } : {}) };
    }
    return this._natalE;
  }

  // decoração desligada: as luzes dela somem da aba Planta (botão, lista e propriedades)
  _decEsconde(b) { return !!b?.dec && this._natalEd().ativo !== true; }
  // indicador da decoração (o consumo da tomada da árvore): marcado nele; sem a marca, "natal" no nome ou na entidade
  _decMed(m) { return (m?.decoracao ?? /natal/i.test([m?.nome, m?.sensor, this._hass?.states?.[m?.sensor]?.attributes?.friendly_name].filter(Boolean).join(" "))) === true; }
  _decMedEsconde(m) { return this._decMed(m) && this._natalEd().ativo !== true; }

  // imagens da faixa sem par = luzes só da decoração (entram nas luzes da aba Planta, não nas imagens normais)
  _imgsLuzDec() { return (this._imgsNatal || []).filter((i) => !(this._apagar || []).includes(i.arquivo) && !this._natalPar(i.arquivo)); }
  _vivasLuz() { return new Set([...this._imgsVivas(), ...this._imgsLuzDec()].map((i) => i.arquivo)); }
  _sincDecLuz() {
    if (!this._esc || !this._imgsNatal) return;
    const salvo = Object.fromEntries((this._cfg?.imagens?.itens || []).filter((i) => i?.arquivo).map((i) => [i.arquivo, i]));
    const luzDec = new Set(this._imgsLuzDec().map((i) => i.arquivo));
    for (const im of this._imgsNatal) {
      const k = im.arquivo;
      if (luzDec.has(k) && !this._esc[k]) {
        if (salvo[k]) { this._esc[k] = { ...salvo[k] }; continue; }
        // luz que já existe com o mesmo nome (sem "natal", "de", "render"): a imagem entra nela e herda a entidade e o pisca
        const nome = this._nomeDoArquivo(k.replace(/\s*\(natal\)(\.[a-z0-9]+)$/i, "$1"), true);
        const w = (t) => this._palavras(t).filter((x) => !["natal", "de", "da", "do", "render"].includes(x)).join(" ");
        const ja = Object.keys(this._lig?.luzes || {}).find((n) => w(n) && w(n) === w(nome));
        this._esc[k] = { tipo: "acesa", luz: ja || nome };
      }
      else if (!luzDec.has(k)) delete this._esc[k]; // com par: troca a normal, não é luz
    }
  }

  _decNome() { return String(this._natalEd().nome || "").trim() || "Natal"; }

  // peças da decoração (ids das unidades do .sh3d): as escolhidas; sem escolha, as com "natal" no nome
  _decPecas() {
    const e = this._natalEd(), us = this._sh()?.pecas || [];
    if (Array.isArray(e.pecas)) return e.pecas.filter((id) => !us.length || us.some((u) => u.id === id));
    return us.filter((u) => /natal/i.test(u.nome)).map((u) => u.id);
  }

  _natalNomeArq(n) { return String(n).replace(/(\.[a-z0-9]+)$/i, " (Natal)$1"); }

  // a imagem normal que esta de Natal troca: o mesmo nome; senão a de nome mais parecido (sem "Luz", "da", "Mapa")
  _natalSugestao(arqN) {
    const alvo = String(arqN).replace(/\s*\(natal\)(\.[a-z0-9]+)$/i, "$1"), vivas = this._imgsVivas();
    if (vivas.some((i) => i.arquivo === alvo)) return alvo;
    const fora = ["da", "de", "do", "das", "dos", "luz", "mapa", "rgb", "render"];
    const w = (s) => this._palavras(this._nomeDoArquivo(s)).filter((x) => !fora.includes(x));
    const a = w(alvo);
    let melhor = "", nota = 0;
    for (const im of vivas) { const b = w(im.arquivo), c = a.filter((x) => b.includes(x)).length, n = c / Math.max(a.length, b.length, 1); if (n > nota) { nota = n; melhor = im.arquivo; } }
    return nota >= 0.6 ? melhor : "";
  }

  _natalPar(arqN) { const p = this._natalEd().pares; return Object.prototype.hasOwnProperty.call(p, arqN) ? p[arqN] : this._natalSugestao(arqN); }

  _natalGerados() {
    return this._gerados && "natal_gerados" in this._gerados ? (this._gerados.natal_gerados || {}) : (this._cfg?.imagens?.natal?.gerados || {});
  }

  _natalSalvar() {
    const e = this._natalEd(), ger = this._natalGerados();
    if (!this._imgsNatal) return this._cfg?.imagens?.natal; // lista ainda não carregou: fica a salva
    const trocas = {}, pares = {};
    for (const im of this._imgsNatal.filter((i) => !(this._apagar || []).includes(i.arquivo))) {
      const p = this._natalPar(im.arquivo);
      if (p) trocas[p] = im.arquivo;
      if (Object.prototype.hasOwnProperty.call(e.pares, im.arquivo)) pares[im.arquivo] = e.pares[im.arquivo];
    }
    Object.assign(trocas, ger);
    if (!e.entidade && typeof e.ativo !== "boolean" && !Object.keys(trocas).length) return undefined;
    const rgb = Object.fromEntries(Object.entries(e.rgb || {}).filter(([k, v]) => v && this._imgsNatal.some((i) => i.arquivo === k)));
    const nome = String(e.nome || "").trim();
    return { ...(e.entidade ? { entidade: e.entidade, quando: e.quando } : {}), ...(typeof e.ativo === "boolean" ? { ativo: e.ativo } : {}), trocas, pares, gerados: ger, ...(Object.keys(rgb).length ? { rgb } : {}),
      ...(nome && nome !== "Natal" ? { nome } : {}), ...(Array.isArray(e.pecas) ? { pecas: e.pecas } : {}), ...(this._gerados?.natal_pecas ? { pecas_mascara: this._gerados.natal_pecas } : this._cfg?.imagens?.natal?.pecas_mascara ? { pecas_mascara: this._cfg.imagens.natal.pecas_mascara } : {}) };
  }

  async _enviarNatal(arquivos) {
    const lista = [...arquivos].filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
    if (!lista.length) { this._msg = { erro: true, texto: "Escolha imagens PNG, JPG ou WEBP." }; this._render(); return; }
    const falhas = [], comuns = [];
    for (let i = 0; i < lista.length; i++) {
      this._msg = { texto: `Enviando ${i + 1} de ${lista.length}: ${lista[i].name}…` };
      this._render();
      const nome = lista[i].name.replace(/\s*\(natal\)(\.[a-z0-9]+)$/i, "$1");
      // sem imagem normal parecida (a árvore acesa): fica na faixa como luz só da decoração (não vai para as normais)
      if (!this._natalSugestao(this._natalNomeArq(nome))) comuns.push(this._nomeDoArquivo(nome, true));
      try {
        const n = await this._enviarArquivo(this._natalNomeArq(nome), lista[i]);
        this._apagar = (this._apagar || []).filter((x) => x !== n);
      } catch (e) { falhas.push(`${lista[i].name}: ${this._erroTexto(e, "não foi enviada")}`); }
    }
    const ok = lista.length - falhas.length;
    this._msg = falhas.length ? { erro: true, texto: `Não foram: ${falhas.join(" · ")}` }
      : { texto: `${ok} ${ok === 1 ? `imagem de ${this._e(this._decNome())} enviada` : `imagens de ${this._e(this._decNome())} enviadas`}.${comuns.length ? ` Sem par, viraram luz só da decoração: ${comuns.join(", ")} (na aba Planta, escolha a entidade e o pisca).` : ""} Tudo vale ao salvar.` };
    await this._carregarImagens();
  }

  _empilhar(antes) {
    if (!antes || antes === this._estadoPlanta()) return;
    (this._desf = this._desf || []).push(antes);
    if (this._desf.length > 80) this._desf.shift();
    this._ref = [];
    const d = this.shadowRoot.querySelector('[data-a="desfazer"]'), r = this.shadowRoot.querySelector('[data-a="refazer"]');
    if (d) d.disabled = false;
    if (r) r.disabled = true;
    this._mostrarEstado();
    this._agendarRascunhoLocal();
  }

  _voltar(dir) {
    if (!this._pronto) return;
    this._desf = this._desf || [];
    this._ref = this._ref || [];
    const de = dir < 0 ? this._desf : this._ref, para = dir < 0 ? this._ref : this._desf;
    if (!de.length) return;
    para.push(this._estadoPlanta());
    this._porEstado(de.pop());
    this._acertarCamera(); // passo de antes de trocar a câmera: as posições vêm para a de agora
    this._render();
  }

  /* ---------- rascunho: mudança, sessão, guardar no navegador ---------- */

  // Há algo no rascunho diferente do que está publicado?
  _sujo() {
    if (!this._pronto) return false;
    return this._sh3d !== undefined || this._estadoPlanta() !== this._baseEstado || (this._imgs || []).some((i) => i.origem === "rascunho");
  }

  _textoEstado() {
    if (this._salvando) return ["Salvando…", "andando"];
    if (this._protocoloVelho) return ["Recarregue a página para salvar", "erro"];
    if (!this._pronto) return ["", ""];
    return this._sujo() ? ["Mudanças não salvas", "sujo"] : ["Tudo salvo", "limpo"];
  }

  // Atualiza só o aviso de mudança e o botão Salvar (sem redesenhar a tela)
  _mostrarEstado() {
    const el = this.shadowRoot.querySelector(".estado"), bt = this.shadowRoot.querySelector('[data-a="salvar"]');
    const [t, c] = this._textoEstado();
    if (el) { (el.querySelector("span") || el).textContent = t; el.className = `estado ${c}`; }
    if (bt) bt.disabled = !this._podeSalvar();
  }

  _podeSalvar() { return this._pronto && !this._salvando && !this._protocoloVelho && this._sujo(); }

  _novaSessao() {
    const b = new Uint8Array(10);
    crypto.getRandomValues(b);
    return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  _chaveRascunho() { return `co_house_rascunho:${this._casa}:${this._hass?.user?.id || "?"}`; }

  _agendarRascunhoLocal() {
    clearTimeout(this._rascT);
    this._rascT = setTimeout(() => this._gravarRascunhoLocal(), 700);
  }

  // Guarda o rascunho neste navegador (casa, usuário e a revisão em que a edição começou): sair pela barra lateral ou
  // fechar a aba não perde o trabalho. Sem mudança: apaga.
  _gravarRascunhoLocal() {
    clearTimeout(this._rascT);
    if (!this._pronto || !this._casa || this._recuperavel) return;
    try {
      if (!this._sujo()) { localStorage.removeItem(this._chaveRascunho()); return; }
      const d = { v: 1, casa: this._casa, usuario: this._hass?.user?.id || "?", revisao: this._rev, sessao: this._sessao, quando: Date.now(),
        passo: this._passo, estado: this._estadoPlanta(), gerados: this._gerados || null, sh3d: this._sh3d ?? null };
      try { localStorage.setItem(this._chaveRascunho(), JSON.stringify(d)); }
      catch (e) { localStorage.setItem(this._chaveRascunho(), JSON.stringify({ ...d, sh3d: null, semSh3d: this._sh3d !== undefined })); } // cheio: sem o Sweet Home (importa de novo)
    } catch (e) { /* sem armazenamento: só não recupera */ }
  }

  _lerRascunhoLocal() {
    try {
      const d = JSON.parse(localStorage.getItem(this._chaveRascunho()) || "null");
      return d && d.v === 1 && d.casa === this._casa && d.usuario === (this._hass?.user?.id || "?") && typeof d.estado === "string" ? d : null;
    } catch (e) { return null; }
  }

  _apagarRascunhoLocal() { try { localStorage.removeItem(this._chaveRascunho()); } catch (e) { /* idem */ } }

  // Volta o editor para o que está publicado (sem mexer na integração)
  _limparRascunho() {
    this._vezEd = (this._vezEd || 0) + 1;
    this._esc = this._lig = this._imgs = this._icons = this._botoes = this._meds = this._extras = this._versoes = this._gerado = null;
    this._rb = undefined; this._sh3d = undefined; this._shBuf = null; this._gerados = null; this._apagar = []; this._natalE = undefined; this._abs = null; this._absAntes = null; this._camItens = undefined; this._camTroca = null; this._fotoOk = null; this._guardarComo = ""; this._zeroAntes = null; this._abPos = {};
    this._desf = []; this._ref = []; this._sel = null; this._marcando = null; this._rbTeste = null;
    this._autoPos = {}; this._autoTentou = null; this._autoRodando = false; this._outraTela = false; this._recuperavel = null;
    this._pronto = false; this._msg = null; this._apagando = null; this._menuAdd = false;
  }

  // Abre o editor: carrega imagens, ligações e o estado de trabalho de uma vez; guarda o ponto de partida (para saber o
  // que mudou) e oferece o rascunho guardado neste navegador, se houver.
  async _abrirEditor() {
    if (this._pronto || this._abrindo || !this._cfg) return;
    this._abrindo = true;
    this._conferirBuild();
    this._render();
    try {
      for (;;) { // a planta trocou enquanto o editor abria: recomeça, para não juntar partes de duas plantas
      const vez = this._vezEd;
      if (!this._sessao) this._sessao = this._novaSessao();
      await this._carregarImagens();
      this._abM = this._abM || await import("/co_house/static/co-house-aberturas.js?v=23");
      this._abD = this._abD || await import("/co_house/static/co-house-cortinas.js?v=63");
      await this._prepararEtapa3();
      if (vez === this._vezEd) break;
      this._limparRascunho();
      }
      this._iniciarTrabalho();
      this._desf = []; this._ref = [];
      this._baseEstado = this._estadoPlanta();
      this._pronto = true;
      const d = this._lerRascunhoLocal();
      if (d && (d.estado !== this._baseEstado || d.sh3d || d.semSh3d || d.sessao !== this._sessao)) this._recuperavel = d;
      else if (d) this._apagarRascunhoLocal();
    } catch (e) {
      this._msg = { erro: true, texto: this._erroTexto(e, "Não deu para abrir o editor. Tente de novo.") };
    }
    this._abrindo = false;
    this._render();
  }

  async _recuperarRascunho() {
    const d = this._recuperavel;
    if (!d) return;
    this._recuperavel = null;
    const antigo = this._sessao;
    this._porEstado(d.estado);
    this._sh3d = d.sh3d || undefined;
    this._gerados = d.gerados || null;
    this._sessao = d.sessao || this._sessao;
    this._rev = d.revisao ?? this._rev; // começou em outra revisão: o Salvar avisa se a casa mudou desde então
    this._passo = d.passo || this._passo;
    this._desf = []; this._ref = [];
    if (antigo && antigo !== this._sessao) this._descartarSessao(antigo);
    this._acertarCamera();
    await this._carregarImagens();
    this._msg = d.semSh3d ? { erro: true, texto: "O Sweet Home importado não coube no navegador: importe o .sh3d de novo." }
      : { texto: `Rascunho de ${new Date(d.quando).toLocaleString("pt-BR")} recuperado.${d.revisao !== this._revPublicada ? " A planta foi salva depois disso: ao salvar, você vai escolher o que fica." : ""}` };
    this._render();
    this._gravarRascunhoLocal();
  }

  _descartarRascunhoGuardado() {
    const d = this._recuperavel;
    this._recuperavel = null;
    this._apagarRascunhoLocal();
    if (d?.sessao && d.sessao !== this._sessao) this._descartarSessao(d.sessao);
    this._render();
  }

  _descartarSessao(sessao) {
    if (!sessao) return Promise.resolve();
    return this._hass.connection.sendMessagePromise({ type: "co_house/rascunho_descartar", casa: this._casa, sessao }).catch(() => {});
  }

  // Descartar tudo: apaga as imagens do rascunho e volta ao publicado
  async _descartarTudo() {
    await this._descartarSessao(this._sessao);
    this._apagarRascunhoLocal();
    this._sessao = this._novaSessao();
    this._limparRascunho();
  }

  // Lê de novo a casa publicada (outra tela salvou ou o usuário escolheu ver a versão nova)
  async _recarregarCasa() {
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/config", casa: this._casa });
      this._cfg = r?.config || {};
      this._rev = this._revPublicada = r?.revisao ?? "";
    } catch (e) {
      this._msg = { erro: true, texto: this._erroTexto(e, "Não deu para ler a casa.") };
    }
    if (this._card) { this._card._casaPedida = undefined; this._card._carregarCasa?.(); }
    if (this._modo === "editar") { this._limparRascunho(); await this._abrirEditor(); } else this._render();
  }

  // Página em cache (13/12/2026): o ?v= dos arquivos só muda quando o HA reinicia, então uma aba aberta antes da última
  // publicação continua com o editor velho (que já gravou por cima, sem conflito, com regras antigas). Confere a marca do
  // arquivo no ar; diferente = pede para recarregar e não salva (o rascunho fica neste navegador). Sem resposta: segue.
  async _conferirBuild() {
    try {
      const r = await fetch(`/co_house/static/co-house-build.json?t=${Date.now()}`, { cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      if (j?.build && j.build !== CO_EDITOR_BUILD) {
        if (!this._protocoloVelho) { this._protocoloVelho = true; this._render(); }
        return false;
      }
    } catch (e) { /* sem resposta: não bloqueia */ }
    return true;
  }

  // Aviso da integração: a planta foi salva (aqui ou em outra tela)
  _eventoCasa(ev) {
    if (ev?.casa !== this._casa || this._salvando || this._ocupado) return; // salvando ou voltando uma versão: quem pediu já recebe a planta nova
    if (ev.revisao) this._revPublicada = ev.revisao;
    if (ev.revisao && ev.revisao === this._rev) return;
    if (this._modo === "editar" && this._pronto && this._sujo()) { this._outraTela = true; this._render(); return; }
    this._recarregarCasa();
  }

  _assinar() {
    if (this._assinando || !this._hass?.connection) return;
    this._assinando = this._hass.connection.subscribeMessage((ev) => this._eventoCasa(ev), { type: "co_house/assinar" }).catch(() => null);
  }

  // Pergunta na tela (Salvar/Descartar, conflito, voltar versão): { titulo, texto, botoes: [[valor, rótulo, classe]], acao(valor) }
  _perguntar(d) { this._dialogo = d; this._render(); }

  set panel(p) { this._panel = p; this._carregar(); }
  set narrow(n) { const mudou = this._narrow !== n; this._narrow = n; if (mudou && this._hass && this._cfg) this._render(); else this._menu(); }
  set hass(h) {
    const primeiro = !this._hass;
    this._hass = h;
    if (this._card) this._card.hass = h;
    this._menu();
    if (primeiro) { this._carregar(); this._render(); }
  }

  _e(v) { return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
  get _admin() { return !!this._hass?.user?.is_admin; }

  // Erro em português e sem jargão (a tradução fica no card, que o HA carrega em todas as telas)
  _erroTexto(e, padrao, de) { return (window.coHouseErroTexto || ((x, p) => x?.message || p))(e, padrao, de); }

  async _carregar() {
    if (!this._hass || this._pedindo) return;
    this._pedindo = true;
    try {
      let r = null;
      if (!this._casa) { // a casa e o nome vêm da integração (a que foi criada ao instalar)
        // As duas perguntas vão juntas (optimize, 12/12): sem "casa", a integração responde a casa padrão. Se a resposta
        // for de outra casa (não deveria), pergunta de novo pelo nome, como antes.
        const [c, r0] = await Promise.all([this._hass.connection.sendMessagePromise({ type: "co_house/casas" }),
          this._hass.connection.sendMessagePromise({ type: "co_house/config" })]);
        this._casa = c?.padrao;
        this._nome = c?.nome;
        this._versao = c?.versao;
        this._protocoloVelho = c?.protocolo !== PROTOCOLO; // integração de outra versão: esta página está em cache
        if (r0?.casa === this._casa) r = r0;
      }
      if (!r) r = await this._hass.connection.sendMessagePromise({ type: "co_house/config", casa: this._casa });
      this._cfg = r?.config || {};
      this._rev = this._revPublicada = r?.revisao ?? "";
      this._erroLer = "";
      this._danificado = false;
      // cópia da casa publicada para o card da tela Casa usar ao ser criado (não pede de novo); vale uma vez
      this._casaLida = r?.config ? { casa: this._casa, config: JSON.parse(JSON.stringify(r.config)) } : null;
    } catch (e) {
      // falhou ao ler: NÃO é casa vazia (abrir o assistente e salvar apagaria a planta). Mostra o erro e "Tentar de novo".
      this._cfg = null;
      this._danificado = e?.code === "danificado";
      this._erroLer = this._danificado ? "O arquivo da planta está danificado (não dá para ler)." : this._erroTexto(e, "A integração Co-House não respondeu.");
    }
    this._pedindo = false;
    if (this._cfg) this._assinar();
    if (this._cfg && !this._cfg.image && this._admin && this._modo === "ver") { // casa vazia: abre o assistente
      this._modo = "editar";
      this._passo = 1;
      this._abrirEditor();
    }
    this._render();
  }

  _menu() {
    const m = this.shadowRoot.querySelector("ha-menu-button");
    if (m) { m.hass = this._hass; m.narrow = this._narrow; }
  }

  // 14/12/2026: o redesenho troca a tela inteira e a rolagem voltava ao começo (a planta com zoom e o painel lateral
  // "subiam" a cada escolha). Guarda a posição de cada área que rola e devolve no mesmo lugar, se ainda for a mesma
  // tela: mesma aba, mesmo zoom e, no painel, o mesmo item selecionado.
  _guardarRolagem() {
    const sr = this.shadowRoot;
    if (!sr?.querySelector) return null;
    const ctx = `${this._modo}|${this._passo}|${this._zoomP || 1}`, ctxSel = `${ctx}|${this._sel || ""}|${this._imgSel || ""}`;
    return [[".palco-rol", ctx], [".tabw", ctx], [".corpo.imgs .trab", ctx], [".irol", ctxSel], [".gaveta", ctx]]
      .map(([q, c]) => { const el = sr.querySelector(q); return el && (el.scrollTop || el.scrollLeft) ? { q, c, t: el.scrollTop, l: el.scrollLeft } : null; }).filter(Boolean);
  }
  _voltarRolagem(lista) {
    if (!lista?.length) return;
    const ctx = `${this._modo}|${this._passo}|${this._zoomP || 1}`, ctxSel = `${ctx}|${this._sel || ""}|${this._imgSel || ""}`;
    const aplicar = () => lista.forEach((r) => { if (r.c !== (r.q === ".irol" ? ctxSel : ctx)) return; const el = this.shadowRoot.querySelector(r.q); if (el) { el.scrollTop = r.t; el.scrollLeft = r.l; } });
    aplicar();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(aplicar); // a planta mede o tamanho depois de desenhar
  }

  // 14/12/2026: redesenho pedido NO MEIO de outro (trocar o HTML tira o campo em foco, e o navegador manda o "change"
  // dele, que roda a ação e pede outro redesenho) espera o atual terminar e roda depois. Sem isso o desenho de fora
  // terminava por último com o estado velho (ex.: escolher a entidade fechava as Propriedades).
  _render() {
    if (this._desenhando) { this._redesenhar = true; return; }
    this._desenhando = true;
    try { this._render0(); } finally { this._desenhando = false; }
    if (this._redesenhar) { this._redesenhar = false; this._render(); }
  }

  _render0() {
    if (!this._hass) return;
    const nome = this._nome || "Casa";
    const editar = this._modo === "editar" && !!this._cfg;
    const temPlanta = !!this._cfg?.image;
    const topo = editar ? this._barraEditor() : !temPlanta ? `
      <header class="topo">
        <ha-menu-button></ha-menu-button>
        <h1>Co-House <span title="${this._e(nome)}">· ${this._e(nome)}</span>${editar ? ` <em class="chip">Editando</em>` : ""}</h1>
        ${editar && temPlanta ? `<button class="bt" data-a="modo">Ver a planta</button>` : ""}
      </header>` : `
      <div class="flut">
        ${this._narrow ? `<button class="fb fb-ha" data-a="menu" aria-label="Abrir o menu do Home Assistant"><ha-icon icon="mdi:menu"></ha-icon></button>` : "<span></span>"}
        ${this._admin && this._cfg?.resumo === "livre" ? `<button class="fb" data-a="modo" aria-label="Configurar a planta" title="Configurar a planta"><ha-icon icon="mdi:cog"></ha-icon></button>` : ""}
      </div>`;
    const rolou = this._guardarRolagem();
    const corpo = this._erroLer && !this._cfg ? this._telaErro() : this._cfg === null ? `<p class="vazio">Carregando…</p>` : editar ? this._editor() : this._ver();
    this.shadowRoot.innerHTML = `
      <style>${CoHousePanel.css}</style>
      ${topo}
      <main class="${editar ? "editor" : temPlanta ? "ver cheia" : "ver"}">${corpo}</main>
      ${this._aviso ? `<div class="toast" role="status">${this._e(this._aviso)}</div>` : ""}
      ${this._zoom && editar ? `<div class="zoom" data-a="zoom-fechar" role="dialog" aria-modal="true" tabindex="-1" aria-label="${this._e(this._zoomNome)}"><img src="${this._e(this._zoom)}" alt=""><span>${this._e(this._zoomNome)} · toque ou Esc para fechar</span></div>` : ""}
      ${editar && this._versoesAbertas ? this._gavetaVersoes() : ""}
      ${this._ocupado ? `<div class="dlg-fundo"><div class="dlg" role="status"><h2>${this._e(this._ocupado)}</h2><p>As imagens estão sendo trocadas. Pode levar alguns segundos.</p></div></div>` : ""}
      ${this._dialogo ? this._dialogoHtml() : ""}`;
    this._menu();
    this._voltarRolagem(rolou);
    if (!editar && this._cfg?.image) this._montarCard();
    if (editar && this._passo === 1 && this._sh()) this._desenharPrevia();
    if (editar && this._passo > 3) this._passo = 3;
    if (editar && this._pronto && this._passo === 3 && this._gerado) { this._ligarBuscas(); this._ligarArrastar(); }
    if (this._pronto && this._passo === 2) this._ligarBuscas(); // Natal: a entidade da árvore
    if (editar && this._pronto) this._agendarRascunhoLocal();
    const campoD = this._dialogo?.campo && this.shadowRoot.querySelector(".dlg-c input");
    if (campoD) { campoD.addEventListener("input", () => { if (this._dialogo?.campo) this._dialogo.campo.valor = campoD.value; }); setTimeout(() => campoD.focus(), 0); }
    else if (this._dialogo) setTimeout(() => this.shadowRoot.querySelector(".dlg [data-a=dlg]")?.focus(), 0);
    else if (this._zoom && editar) setTimeout(() => this.shadowRoot.querySelector(".zoom")?.focus(), 0);
    // imagem que não abre (sumiu ou corrompida): marca na lista em vez de figura quebrada
    this.shadowRoot.querySelectorAll("img[data-arq]").forEach((im) => im.addEventListener("error", () => {
      const im2 = (this._imgs || []).find((x) => x.arquivo === im.dataset.arq);
      if (im2?.miniatura && im.src.includes(".webp")) { im.src = im2.url; return; } // sem miniatura: tenta a imagem inteira
      const caixa = im.closest(".bib-c, .th");
      if (caixa && !caixa.classList.contains("quebrada")) { caixa.classList.add("quebrada"); caixa.title = "Esta imagem não abre (sumiu ou está corrompida). Envie de novo."; }
    }));
    // a busca fica guardada: um redesenho (mudança no HA, seleção) não perde o filtro nem o que foi digitado
    this.shadowRoot.querySelector(".busca-it")?.addEventListener("input", (ev) => { this._buscaIt = ev.target.value; this._filtrarItens(); });
    this._filtrarItens();
    this.shadowRoot.querySelector(".rb-ajustes")?.addEventListener("toggle", (ev) => { this._rbAjustes = ev.target.open; });
    this.shadowRoot.querySelector(".pos-ex")?.addEventListener("toggle", (ev) => { this._posAberta = ev.target.open; });
    this.shadowRoot.querySelector(".mais-ap")?.addEventListener("toggle", (ev) => { this._medAparAberta = ev.target.open; });
    this.shadowRoot.querySelector(".rb-manual")?.addEventListener("toggle", (ev) => { this._rbManual = ev.target.open; });
    this.shadowRoot.querySelector(".conferir")?.addEventListener("toggle", (ev) => { if (ev.target.open) this._desenharPrevia(); });
    this.shadowRoot.querySelector(".lista-imgs")?.addEventListener("toggle", (ev) => { this._imgsAbertas = ev.target.open; });
    this.shadowRoot.querySelectorAll("[data-a]").forEach((el) => el.addEventListener(el.tagName === "SELECT" || el.tagName === "INPUT" || el.tagName === "TEXTAREA" ? "change" : "click", (ev) => this._acao(el.dataset.a, el, ev)));
    if (!this._foraDoMenuLigado && typeof this.shadowRoot.addEventListener === "function") {
      this._foraDoMenuLigado = true;
      this.shadowRoot.addEventListener("pointerdown", (ev) => {
        if (!this._menusAbertos()) return;
        if (ev.composedPath().some((n) => n.classList?.contains("menu") || CO_MENU_ACOES.has(n.dataset?.a))) return;
        this._fecharMenus();
        this.shadowRoot.querySelectorAll(".menu").forEach((m) => m.remove());
        this.shadowRoot.querySelectorAll('[aria-haspopup="menu"][aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
      }, true);
    }
    if (typeof requestAnimationFrame === "function" && this.shadowRoot.querySelector(".rb-piso-rot")) requestAnimationFrame(() => this._rbRotulosSemColisao());
    const bTh = this.shadowRoot.querySelector(".busca-th");
    bTh?.addEventListener("input", (ev) => { this._buscaTh = ev.target.value; this._filtrarTh(); });
    this._filtrarTh();
    const bImg = this.shadowRoot.querySelector(".busca-img");
    // 14/12/2026: só esconde e mostra (como a busca da aba Planta). Antes redesenhava a tela a cada pausa e, digitando
    // rápido, o campo novo voltava com o texto de antes ("a letra volta").
    bImg?.addEventListener("input", (ev) => { this._buscaImg = ev.target.value; this._filtrarImg(); });
    for (const solta of this.shadowRoot.querySelectorAll(".solta, .solta-area")) {
      solta.addEventListener("dragover", (ev) => { ev.preventDefault(); solta.classList.add("sobre"); });
      solta.addEventListener("dragleave", () => solta.classList.remove("sobre"));
      solta.addEventListener("drop", (ev) => { ev.preventDefault(); solta.classList.remove("sobre"); ev.stopPropagation(); if (this._passo === 2) this._enviarImagens(ev.dataTransfer.files); else { const f = ev.dataTransfer.files[0]; if (f) this._importar(f); } });
    }
  }

  _ver() {
    if (this._cfg?.image) return `<div class="planta"></div>`;
    return `<div class="vazio"><h2>Esta casa ainda não tem planta</h2>
      <p>${this._admin ? "Use o assistente para montar." : "Peça a um administrador para montar a planta."}</p>
      ${this._admin ? `<button class="bt" data-a="modo">Montar a planta</button>` : ""}</div>`;
  }

  _telaErro() {
    if (this._danificado) return `<div class="vazio" role="alert"><h2>A planta não pôde ser lida</h2><p class="erro">${this._e(this._erroLer)}</p>
      <p class="nota">${this._admin ? "Dá para voltar para a última versão salva que está boa. O arquivo danificado fica guardado em Versões." : "Peça a um administrador para abrir o item Casa e voltar para uma versão salva."}</p>
      ${this._admin ? `<button class="bt" data-a="restaurar-boa">Voltar para a última versão boa</button>` : ""}<button class="bt sec" data-a="recarregar">Tentar de novo</button></div>`;
    return `<div class="vazio" role="alert"><h2>Não deu para ler a casa</h2><p class="erro">${this._e(this._erroLer)}</p>
      <p class="nota">A planta salva não foi mexida. Se o Home Assistant está reiniciando, espere um pouco.</p>
      <button class="bt" data-a="recarregar">Tentar de novo</button></div>`;
  }

  // Casa danificada: volta para a versão guardada mais nova que dá para ler (a danificada vai para o histórico)
  async _restaurarBoa() {
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/historico", casa: this._casa });
      const boa = (r?.versoes || []).find((v) => !v.ruim);
      if (!boa) { this._erroLer = "Não há versão salva boa para voltar. Monte a planta de novo pelo assistente."; this._render(); return; }
      this._perguntar({ titulo: "Voltar para a última versão boa?", texto: `A planta volta como estava em ${this._quandoVersao(boa.arquivo)}. O arquivo danificado fica guardado em Versões.`,
        botoes: [["sim", "Voltar para essa versão", ""], ["cancelar", "Cancelar", "sec"]],
        acao: async () => {
          try {
            const x = await this._hass.connection.sendMessagePromise({ type: "co_house/restaurar", casa: this._casa, arquivo: boa.arquivo, revisao: "", forcar: true, protocolo: PROTOCOLO });
            if (x.faltando?.length) this._msg = { erro: true, texto: `Imagens dessa versão que não existem mais: ${x.faltando.join(", ")}.` };
            this._avisar(`Voltou para a versão de ${this._quandoVersao(boa.arquivo)}.`);
          } catch (e) { this._erroLer = this._erroTexto(e, "Não deu para voltar para essa versão."); this._render(); return; }
          this._danificado = false;
          await this._carregar();
        } });
    } catch (e) { this._erroLer = this._erroTexto(e, "Não deu para ler as versões salvas."); this._render(); }
  }

  // Barra única do editor: casa, abas (etapas do mesmo rascunho), situação, desfazer/refazer, versões, Salvar e Fechar
  _barraEditor() {
    const passo = this._passo || 1, [t, c] = this._textoEstado(), nome = this._nome || "Casa";
    let feitas = [false, false, false];
    try { feitas = [!!this._sh(), !!this._baseArq(), !!this._cfg?.image]; } catch (e) { /* ainda carregando */ }
    const abas = ["Projeto 3D", "Imagens", "Planta"].map((p, i) => {
      const on = passo === i + 1, f = feitas[i] && !on;
      return `<button class="aba${on ? " on" : ""}${f ? " feita" : ""}" data-a="passo" data-p="${i + 1}" ${on ? 'aria-current="step"' : ""} title="${p}">
        <i>${f ? '<ha-icon icon="mdi:check"></ha-icon>' : i + 1}</i><span>${p}</span></button>`;
    }).join("");
    const ic = (a, icone, rot, off) => `<button class="ib" data-a="${a}" ${off ? "disabled" : ""} title="${rot}" aria-label="${rot}"><ha-icon icon="${icone}"></ha-icon></button>`;
    return `<header class="top" role="toolbar" aria-label="Editor da planta">
      <ha-menu-button></ha-menu-button>
      <div class="casa"><b title="${this._e(nome)}">${this._e(nome)}</b><small>${!this._sh() && !this._urlBase() ? "Primeira configuração" : "Editando a planta"}</small></div>${CO_DEV ? `<span class="tag am" title="Laboratório: não é a planta em uso">DEV</span>` : ""}
      <nav class="abas" aria-label="Etapas">${abas}</nav>
      <select class="abas-sel" data-a="passo-sel" aria-label="Etapa">${["Projeto 3D", "Imagens", "Planta"].map((p, i) => `<option value="${i + 1}" ${passo === i + 1 ? "selected" : ""}>${i + 1}. ${p}${feitas[i] && passo !== i + 1 ? " ✓" : ""}</option>`).join("")}</select>
      <span class="esp"></span>
      <span class="estado ${c}" role="status"><i></i><span>${t}</span></span>
      ${ic("desfazer", "mdi:undo", "Desfazer (Ctrl+Z)", !this._desf?.length)}${ic("refazer", "mdi:redo", "Refazer (Ctrl+Y)", !this._ref?.length)}
      <span class="sep"></span>
      <button class="bt neu ver" data-a="versoes" aria-expanded="${!!this._versoesAbertas}" title="Versões salvas"><ha-icon icon="mdi:history"></ha-icon><span>Versões</span></button>
      <button class="bt pri" data-a="salvar" ${this._podeSalvar() ? "" : "disabled"} title="Salvar (Ctrl+S)"><ha-icon icon="mdi:content-save-outline"></ha-icon><span>${this._salvando ? "Salvando…" : "Salvar"}</span></button>
      ${this._cfg?.image ? `<button class="bt neu fechar" data-a="modo" title="Fechar o editor e ver a planta"><ha-icon icon="mdi:close"></ha-icon><span>Fechar</span></button>` : ""}
    </header>`;
  }

  // Avisos do editor (no alto da etapa): página velha, outra tela salvou, rascunho guardado neste navegador
  _avisosEditor() {
    const a = [];
    if (this._protocoloVelho) a.push(`<div class="faixa erro-f" role="alert">O Co-House foi atualizado. <b>Recarregue a página</b> (Ctrl+F5) para continuar editando: esta página é da versão anterior.</div>`);
    if (this._outraTela) a.push(`<div class="faixa" role="alert">A planta foi salva em outra tela enquanto você editava. Ao salvar, você escolhe o que fica.
      <button class="bt sec mini" data-a="outra-ver">Ver a versão nova (descarta as suas mudanças)</button></div>`);
    if (this._recuperavel) {
      const d = this._recuperavel;
      a.push(`<div class="faixa" role="alert">Há um rascunho não salvo de ${this._e(new Date(d.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }))}.
        ${d.revisao !== this._revPublicada ? "A planta foi salva depois dele." : ""}
        <button class="bt mini" data-a="rasc-recuperar">Recuperar</button><button class="bt sec mini" data-a="rasc-descartar">Descartar</button></div>`);
    }
    return a.join("");
  }

  _dialogoHtml() {
    const d = this._dialogo;
    return `<div class="dlg-fundo"><div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-x">
      <h2 id="dlg-t">${this._e(d.titulo)}</h2><p id="dlg-x">${this._e(d.texto)}</p>
      ${d.campo ? `<label class="lig-c dlg-c"><span>${this._e(d.campo.rotulo)}</span><input class="txt" maxlength="80" value="${this._e(d.campo.valor)}"></label>` : ""}
      <div class="bts">${d.botoes.map(([v, rot, cls]) => `<button class="bt ${cls || "sec"}" data-a="dlg" data-v="${v}">${this._e(rot)}</button>`).join("")}</div></div></div>`;
  }

  _gavetaVersoes() {
    return `<div class="gaveta-fundo" data-a="versoes"></div><aside class="gaveta" role="dialog" aria-label="Versões salvas">
      <div class="gaveta-topo"><h3>Versões salvas</h3><button class="bt sec ic" data-a="versoes" aria-label="Fechar"><ha-icon icon="mdi:close"></ha-icon></button></div>
      ${this._versoesHtml()}</aside>`;
  }

  _montarCard() {
    const lugar = this.shadowRoot.querySelector(".planta");
    if (!lugar) return;
    if (!customElements.get("co-house-card")) {
      import(`/co_house/static/co-house-card.js?v=${this._versao || ""}`).then(() => this._montarCard());
      return;
    }
    if (!this._card) {
      this._card = document.createElement("co-house-card");
      this._card.style.setProperty("--header-height", "0px");
      this._card.setConfig({ type: "custom:co-house-card", casa: this._casa });
      if (this._casaLida?.casa === this._casa) this._card._usarCasa?.(this._casa, this._casaLida.config);
      this._casaLida = null;
      this._card._engrenagem = true; // visual novo: a engrenagem fica na pílula do robô, dentro do card
      this._card.addEventListener("co-house-editar", () => { if (this._admin && this._modo !== "editar") this._acao("modo", { dataset: {} }); });
    }
    // tela estreita: o botão ≡ do HA fica no canto de cima à esquerda; a pílula da hora começa depois dele
    this._card.style.setProperty("--co-esq-topo", this._narrow ? "52px" : "0px");
    this._card.hass = this._hass;
    lugar.appendChild(this._card);
  }

  // Sweet Home do rascunho (importação nova) ou o publicado
  _sh() { return this._sh3d !== undefined ? this._sh3d : this._cfg?.sh3d; }

  _editor() {
    const passo = Math.min(this._passo || 1, 3);
    const aviso = this._msg ? `<p class="${this._msg.erro ? "erro" : "ok"}" role="status">${this._e(this._msg.texto)}</p>` : "";
    const topo = this._avisosEditor() + aviso;
    if (!this._pronto) return `${this._avisosEditor()}<section class="etapa ed-msg">${this._msg?.erro && !this._abrindo
      ? `<p class="erro" role="alert">${this._e(this._msg.texto)}</p><p class="nota">Nada foi mudado na planta.</p><div class="acoes"><button class="bt" data-a="reabrir">Tentar de novo</button></div>`
      : `<p class="nota" role="status">Abrindo o editor…</p>`}</section>`;
    const faixas = topo ? `<div class="faixas">${topo}</div>` : "";
    const c = passo === 2 ? this._etapa2() : passo === 3 ? this._etapaPlanta() : this._etapa1();
    return faixas + (c.trimStart().startsWith('<div class="corpo') ? c : `<div class="ed-msg">${c}</div>`);
  }

  // Etapa 1 (Projeto 3D): no centro, as paredes do projeto sobre a planta (conferir a câmera); no painel, os detalhes
  _etapa1() {
    const sh = this._sh(), novo = this._sh3d !== undefined;
    const sec = (t, corpo, extra = "") => `<section class="sec"><h4>${t}${extra}</h4>${corpo}</section>`;
    // primeira configuração (casa sem projeto e sem imagens): boas-vindas com a trilha dos 3 passos, como no protótipo
    if (!sh && !this._urlBase()) return `<div class="corpo cheio"><div class="trab"><div class="centro1"><div class="onb">
      <div class="onb-a">
        <h1>Sua casa, acesa como ela é</h1>
        <p>Traga o projeto do Sweet Home 3D: o Co-House encontra as luzes, os cômodos e a câmera dos seus renders.</p>
        <label class="solta grande onb-solta"><input type="file" accept=".sh3d" data-a="arquivo" hidden><ha-icon icon="mdi:file-upload-outline"></ha-icon>
          <strong>Solte aqui o arquivo .sh3d</strong><span>ou toque para escolher · é lido no navegador, só as posições vão para o HA</span></label>
        <p class="onb-alt">Não usa o Sweet Home 3D? <button class="lnk" data-a="passo" data-p="2">Começar só com as imagens</button></p>
      </div>
      <ol class="onb-trilha" aria-label="Os 3 passos">${[["Projeto 3D", "luzes, cômodos e câmera"], ["Imagens", "o fundo da planta e uma imagem por luz acesa"], ["Planta", "confira os botões e salve"]]
        .map(([t, d], i) => `<li${i ? "" : ' class="agora" aria-current="step"'}><i>${i + 1}</i><span><b>${t}</b><small>${d}</small></span></li>`).join("")}</ol>
    </div></div></div></div>`;
    if (!sh) return `<div class="corpo">
      <div class="trab"><div class="centro1">
        <label class="solta grande">
          <input type="file" accept=".sh3d" data-a="arquivo" hidden>
          <ha-icon icon="mdi:cube-outline"></ha-icon>
          <strong>Escolha o projeto do Sweet Home 3D (.sh3d)</strong>
          <span>ou arraste o arquivo para cá</span>
        </label>
        <button class="bt neu" data-a="passo" data-p="2">Pular: usar só imagens ›</button>
      </div></div>
      <div class="insp"><div class="itabs"><span class="itab on">Projeto</span></div><div class="irol">
        ${sec("Para que serve", `<p class="nota">Com o projeto, os botões das luzes já entram no lugar, os cômodos ficam marcados e o robô encaixa na planta.</p>
          <p class="nota">O arquivo é lido aqui no navegador. Para o Home Assistant vão só as posições das luzes, dos cômodos e das paredes, e a câmera dos seus renders.</p>`)}
        ${sec("É opcional", `<p class="nota">Sem o projeto, a planta funciona só com as imagens. Os botões você posiciona à mão.</p>`)}
      </div></div></div>`;
    const cams = sh.cameras || [], camSel = sh.camera?.nome, velho = this._fundoVelho();
    const imgs = this._cfgTrabalho().imagens || {};
    const mascaraVelha = imgs.mascara_piso && ((imgs.mascara_versao || 1) < MASCARA_VERSAO || (imgs.mascara_folga ?? ROBO_ALTURA_PADRAO) !== this._folgaRobo());
    const gerar = (rot, v = "") => `<label class="bt neu" style="white-space:nowrap"><ha-icon icon="mdi:file-upload-outline"></ha-icon>${rot}<input type="file" accept=".sh3d" data-a="gerar-cima" data-v="${v}" hidden></label>`;
    const comodos = sh.comodos || [], luzes = (sh.luzes || []).filter((l) => l.origem !== "cômodo");
    const kv = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    return `<div class="corpo" style="--insp:${this._ladoW || 360}px">
      <div class="trab">
        <div class="palco-w"><div class="centro1">
          <div class="previa">${this._urlBase() && !velho ? `<img src="${this._e(this._urlBase())}" alt="">` : `<div class="semimg"${velho ? ' style="place-items:end center"' : ""}>${this._faltaCamera() ? "Escolha ao lado a câmera dos renders." : velho ? "Esperando a foto desta câmera: envie na aba Imagens." : "Sem imagem ainda: as linhas aparecem sobre fundo escuro."}</div>`}<canvas></canvas></div>
          <div class="cartao1">
            <span class="ok"><ha-icon icon="mdi:check-circle"></ha-icon>${novo ? "Importação nova (vale ao salvar)" : "Projeto importado"}</span>
            <b>${this._e(sh.arquivo || "Projeto do Sweet Home 3D")}</b>
            <small>${comodos.length} cômodos · ${luzes.length} luzes${camSel ? ` · câmera "${this._e(camSel)}"` : ""}</small>
            <div class="bts1">
              <label class="bt neu"><ha-icon icon="mdi:file-replace-outline"></ha-icon>Importar outro projeto<input type="file" accept=".sh3d" data-a="arquivo" hidden></label>
              ${novo ? `<button class="bt neu" data-a="desfazer-imp"><ha-icon icon="mdi:undo"></ha-icon>Desfazer a importação</button>` : ""}
            </div>
            ${this._guardarComo ? `<small>Ao salvar, a planta de hoje fica guardada em Versões como “${this._e(this._guardarComo)}”.</small>` : ""}
          </div>
        </div></div>
        <div class="status"><span>As linhas mostram o projeto pela câmera escolhida: se caírem em cima das paredes da imagem, está certo.</span>
          <span class="leg"><span style="--c:rgb(255,70,70)">topo das paredes</span><span style="--c:rgb(0,220,255)">chão dos cômodos</span><span style="--c:rgb(255,210,80)">luzes</span></span></div>
      </div>
      <div class="insp"><div class="itabs"><span class="itab on">Projeto</span></div><div class="irol">
        ${mascaraVelha ? `<div class="sec"><p class="erro" style="margin:0">${(imgs.mascara_versao || 1) < MASCARA_VERSAO ? "A máscara do piso foi gerada por uma versão antiga. Gere de novo para o verde ficar só no chão que aparece: sem pintar móveis (rack, bancada, painel) nem vazar para o cômodo da frente." : `A máscara do piso foi feita para um robô de ${this._e(String(imgs.mascara_folga ?? ROBO_ALTURA_PADRAO))} cm e o robô agora está com ${this._folgaRobo()} cm (altura + margem). Gere de novo.`}</p><div class="bts1">${gerar("Gerar de novo")}</div><small class="sub-t">Pede o arquivo .sh3d do projeto.</small></div>` : ""}
        ${sec("Arquivo", `<dl class="kv">${kv("Nome", this._e(sh.arquivo || "—"))}${sh.tamanho ? kv("Tamanho", coFmtMB(sh.tamanho)) : ""}${kv("Cômodos", comodos.length)}${kv("Luzes", luzes.length)}${Array.isArray(sh.moveis) ? kv("Móveis", sh.moveis.length) : ""}${kv("Portas e janelas", (sh.portas || []).length)}${kv("Cortinas e persianas", (this._abs || []).filter((x) => !this._abRig(x)).length)}</dl>${this._folhasTxt(sh)}`)}
        ${sec("Câmera dos renders", `<select class="larga" data-a="camera" aria-label="Câmera dos renders">${camSel ? "" : `<option value="" selected disabled>Escolha a câmera…</option>`}${[["Pontos de vista salvos no projeto", cams.filter((c) => c.tipo === "storedCamera")],
          ["Posição atual da câmera (não salva)", cams.filter((c) => c.tipo !== "storedCamera")]].filter(([, l]) => l.length).map(([g, l]) =>
          `<optgroup label="${g}">${l.map((c) => `<option ${c.nome === camSel ? "selected" : ""}>${this._e(c.nome)}</option>`).join("")}</optgroup>`).join("")}</select>
          ${this._faltaCamera() ? `<p class="aviso" role="status">Escolha a câmera usada nas imagens para continuar.</p>` : `<p class="dica">Tem de ser a mesma câmera usada para gerar as imagens.</p>`}
          ${this._avisoCamera()}
          ${velho && this._baseArq() ? `<p class="aviso">A foto antiga é de outra câmera e saiu daqui. Envie as novas na aba Imagens.</p><button class="bt sec" data-a="foto-ok">As fotos já são desta câmera</button>` : ""}`)}
        ${(() => { const vg = this._vistaGerada(), usa = this._vistaMostrada(), outra = !usa && !!imgs.cima;
          const pronta = !!vg || !!this._shBuf, off = this._gerandoCima || this._faltaCamera() ? " disabled" : "";
          return sec("Vista de cima 2D", `${this._gerandoCima ? `<p class="nota" role="status">Preparando a máscara do piso…</p>` : `<p class="dica">Opcional: o desenho da casa no fundo do mapa do robô. Sem ela, o mapa aparece só em linhas.${outra ? " Hoje o robô usa outra imagem." : ""}</p>`}
            ${pronta ? `<div class="seg"><button data-a="vista-tirar" class="${usa ? "" : "on"}" aria-pressed="${!usa}"${off}>Não usar</button><button data-a="${vg ? "vista-mostrar" : "vista-gerar"}" class="${usa ? "on" : ""}" aria-pressed="${usa}"${off}>Usar</button></div>` : ""}
            ${usa && this._shBuf ? `<div class="bts2"><button class="bt neu" data-a="vista-gerar"${off}><ha-icon icon="mdi:refresh"></ha-icon>Gerar de novo</button></div>` : !this._shBuf && (usa || !vg) ? `<div class="bts2">${gerar(usa ? "Gerar de novo" : "Gerar", "mostrar")}</div><small class="sub-t">Pede o arquivo .sh3d do projeto.</small>` : ""}`, usa ? ` <span class="tag ok">em uso</span>` : ""); })()}
        <details class="sec"><summary>Luzes do projeto (${luzes.length})</summary><ul class="lista-col">${luzes.map((l) => `<li>${this._e(l.nome)}<small>${[l.lampadas > 1 ? `${l.lampadas} lâmpadas` : "", l.cores.length ? `${l.cores.length} cores` : ""].filter(Boolean).join(" · ")}</small></li>`).join("")}</ul></details>
        <div class="sec"><button class="bt pri larga" data-a="passo" data-p="2"${this._faltaCamera() ? " disabled" : ""}>Avançar: imagens ›</button></div>
      </div></div>
    </div>`;
  }

  // Importar: vai para o rascunho e já gera a vista de cima e a máscara do piso (no rascunho também)
  async _importar(arquivo, confirmado = false, modo = "") {
    if (!/\.sh3d$/i.test(arquivo.name || "")) { this._msg = { erro: true, texto: "Escolha o projeto do Sweet Home 3D (arquivo .sh3d)." }; this._render(); return; }
    const MB = arquivo.size / 1048576;
    if (MB > 200 && !confirmado) { // o arquivo inteiro vai para a memória do navegador
      this._perguntar({ titulo: "Projeto grande", texto: `O projeto tem ${Math.round(MB)} MB. Ler pode demorar e, no celular, faltar memória. No computador costuma funcionar.`,
        botoes: [["ler", "Ler mesmo assim", ""], ["cancelar", "Cancelar", "sec"]], acao: () => this._importar(arquivo, true, modo) });
      return;
    }
    if (!modo && this._cfg?.image) { // já existe uma planta: o que fazer com ela
      this._perguntar({ titulo: "O que fazer com a planta de hoje?", texto: "Atualizar: ficam os botões, os aparelhos ligados e as imagens; você troca só o que mudou. Começar do zero: a planta fica vazia e a de hoje é guardada inteira, com as imagens, para voltar quando quiser.",
        botoes: [["atualizar", "Atualizar esta casa"], ["zero", "Guardar a de hoje e começar do zero"], ["cancelar", "Cancelar", "sec"]], acao: (v) => {
          if (v !== "zero") return this._importar(arquivo, true, v);
          this._perguntar({ titulo: "Guardar a planta de hoje", texto: "Ela fica em Versões com este nome, junto com as imagens. Nada muda na casa até você salvar.", campo: { rotulo: "Nome", valor: `${this._nome || "Casa"} · ${new Date().toLocaleDateString("pt-BR")}` },
            botoes: [["ok", "Guardar e continuar", "pri"], ["cancelar", "Cancelar", "sec"]], acao: (_v, nome) => { this._nomeGuardar = nome || `${this._nome || "Casa"} · ${new Date().toLocaleDateString("pt-BR")}`; return this._importar(arquivo, true, "zero"); } });
        } });
      return;
    }
    this._msg = { texto: MB > 50 ? `Lendo o projeto (${Math.round(MB)} MB): pode levar um pouco…` : "Lendo o projeto…" };
    this._render();
    try {
      const buf = await arquivo.arrayBuffer();
      const dados = await CoHouseSh3d.ler(buf);
      const salvas = dados.cameras.filter((c) => c.tipo === "storedCamera");
      const mesma = modo !== "zero" && salvas.find((c) => c.nome === this._sh()?.camera?.nome), ops = salvas.length ? salvas : dados.cameras;
      const pref = mesma || (ops.length === 1 ? ops[0] : undefined); // mais de uma: a pessoa escolhe (a errada põe tudo fora do lugar)
      if (modo === "zero") { const antes = this._estadoPlanta(); this._zeroAntes = this._zeroAntes || antes; this._zerarPlanta(); this._guardarComo = this._nomeGuardar; this._empilhar(antes); }
      this._sh3d = { ...dados, camera: pref, arquivo: arquivo.name, tamanho: Number(arquivo.size) || undefined, importado_em: new Date().toISOString() };
      this._shBuf = buf;
      this._absAntes = this._absAntes || this._abs || [];
      this._abs = this._abM ? this._abM.juntar(this._sh3d, this._abs || []) : this._abs;
      this._acertarCamera();
      // sem câmera salva não dá para casar o projeto com os renders: importa o resto e explica
      if (!dados.cameras.length) { this._msg = { erro: true, texto: "O projeto não tem nenhuma câmera (ponto de vista). No Sweet Home 3D, ajuste a vista 3D igual à dos renders, use 3D › Guardar ponto de vista e importe de novo." }; this._render(); return; }
      const falta = [!dados.comodos?.length && "cômodos", !dados.luzes?.length && "luzes"].filter(Boolean);
      this._msg = falta.length ? { erro: true, texto: `Importado, mas o projeto não tem ${falta.join(" nem ")}: ${falta.includes("luzes") ? "os botões você posiciona à mão." : "limpar por cômodo e as áreas do HA ficam sem os cômodos."}` } : null;
      this._render();
      if (pref) await this._gerarCima(buf); // sem câmera escolhida, a máscara sai quando ela for escolhida
    } catch (e) {
      this._msg = { erro: true, texto: this._erroTexto(e, "Não deu para ler o projeto. Ele pode estar incompleto: abra e salve de novo no Sweet Home 3D.") };
      this._render();
    }
  }

  async _desfazerImportacao() {
    const gerados = [this._gerados?.mascara_piso, this._gerados?.mascara_comodos, this._gerados?.vista_gerada, ...Object.entries(this._esc || {}).filter(([, e]) => e.tipo === "cima").map(([k]) => k)]
      .filter((n, i, l) => n && l.indexOf(n) === i);
    const rasc = (await this._hass.connection.sendMessagePromise({ type: "co_house/imagens", casa: this._casa, sessao: this._sessao }).catch(() => ({})))?.imagens || this._imgs || [];
    for (const n of gerados.filter((x) => rasc.some((i) => i.arquivo === x && i.origem === "rascunho"))) await this._hass.connection.sendMessagePromise({ type: "co_house/imagem_apagar", casa: this._casa, sessao: this._sessao, arquivo: n }).catch(() => {});
    this._sh3d = undefined; this._shBuf = null; this._gerados = null;
    if (this._zeroAntes) { this._porEstado(this._zeroAntes); this._zeroAntes = this._absAntes = null; }
    this._acertarCamera(); // antes de devolver as aberturas: assim reconhece que nada mais mudou e volta às posições exatas
    if (this._absAntes) { this._abs = this._absAntes; this._absAntes = null; }
    await this._carregarImagens();
    this._msg = { texto: "Importação desfeita: vale o Sweet Home que estava salvo." };
    this._render();
  }

  async _enviarArquivo(nome, corpo) {
    const r = await this._hass.fetchWithAuth(`/api/co_house/imagem?casa=${encodeURIComponent(this._casa)}&sessao=${this._sessao}&nome=${encodeURIComponent(nome)}`,
      { method: "POST", body: corpo, headers: { "Content-Type": "application/octet-stream" } });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409) this._protocoloVelho = true;
    if (!r.ok || !j.ok) throw new Error(j.mensagem || `não deu para enviar (${r.status})`);
    return j.arquivo || nome;
  }

  // Vista de cima (planta do robô) e máscara do piso: geradas do .sh3d com a câmera do rascunho, enviadas para o rascunho
  // folga do robô para a máscara: altura + margem (do robô do rascunho; sem robô, o padrão)
  _folgaRobo() {
    const r = this._rb || this._cfgTrabalho?.()?.robo || {};
    const alt = Number.isFinite(+r.altura_cm) && +r.altura_cm > 0 ? +r.altura_cm : ROBO_ALTURA_PADRAO;
    const mar = Number.isFinite(+r.margem_cm) && +r.margem_cm >= 0 ? +r.margem_cm : ROBO_MARGEM_PADRAO;
    return Math.round((alt + mar) * 10) / 10;
  }

  // Vista de cima 2D gerada pelo editor (guardada mesmo escondida): nome do arquivo, do rascunho ou da casa salva
  // (casa de antes de 14/12: a planta do robô com o nome que o próprio editor dá à vista gerada também é a gerada)
  _vistaGerada() { const c = this._cfg?.imagens || {}; return this._gerados?.vista_gerada || c.vista_gerada || (c.cima === VISTA_GERADA_NOME ? VISTA_GERADA_NOME : ""); }
  // Está em uso como planta do robô? (aparece nas Imagens)
  _vistaMostrada() { const v = this._vistaGerada(); return !!v && (this._esc ? this._esc[v]?.tipo === "cima" : this._cfg?.imagens?.cima === v); }

  // 14/12/2026: a vista de cima é opcional (fundo do mapa do robô). Ao importar, é gerada e GUARDADA escondida; só
  // aparece nas Imagens e vale como planta do robô quando a pessoa toca em Gerar (mostrar) ou se já estava em uso.
  async _gerarCima(buf, mostrar) {
    const NOME = VISTA_GERADA_NOME, NOME_M = "Mascara_Piso.png";
    const aviso = this._msg?.erro ? `${this._msg.texto} ` : ""; // aviso da importação (ex.: sem cômodos) continua à vista
    this._gerandoCima = true;
    this._render();
    try {
      const sh = this._sh(), cam = sh?.camera;
      if (!cam) throw new Error("Falta a câmera do projeto: importe um .sh3d com um ponto de vista salvo.");
      // giro igual ao do card: direção do eixo X da casa na imagem do render, arredondada para 90°
      const pr = CoHouseSh3d.projetor(cam, 1600, 800), c0 = sh.comodos?.[0]?.pontos?.[0] || [0, 0];
      const a = pr(c0[0], c0[1], 0), b = pr(c0[0] + 100, c0[1], 0);
      const k = ((Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 2)) % 4) + 4) % 4;
      const itens = CoHouseSh3d.zip(buf), arquivos = {};
      for (const [n, ler] of Object.entries(itens)) if (!n.endsWith("/")) arquivos[n] = await ler();
      const { gerarVistaCima, gerarMascaraPiso } = await import(`/co_house/static/co-house-cima.js?v=${this._versao || ""}`);
      // Natal (1.0.6): projeto com móveis "Natal" (a árvore) gera duas de cada: a normal sem eles e a " (Natal)" com eles
      const decIds = (this._sh()?.pecas || []).length ? this._decPecas() : null; // sem a lista (projeto antigo): pelo nome
      const temNatal = decIds ? decIds.length > 0 : (this._sh()?.moveis || []).some((x) => x.natal), trocasNatal = {};
      const nomeNatal = (n) => n.replace(/(\.[a-z0-9]+)$/i, " (Natal)$1");
      const r = await gerarVistaCima(arquivos, { k, pxcm: 2, semNatal: temNatal, ...(decIds ? { decoracao: decIds } : {}) });
      const nome = await this._enviarArquivo(NOME, r.blob);
      if (temNatal) { const rn = await gerarVistaCima(arquivos, { k, pxcm: 2, ...(decIds ? { decoracao: decIds } : {}) }); trocasNatal[nome] = await this._enviarArquivo(nomeNatal(NOME), rn.blob); }
      const usar = mostrar || this._vistaMostrada() || (this._esc && this._esc[nome]?.tipo === "cima");
      // máscara do piso (0.13.0): vista pela câmera do render; o card não desenha nada por cima das paredes
      let avisoMascara = "";
      try {
        const wh = (await this._medirBase()) || [2560, 1280];
        const folga = this._folgaRobo();
        const m = await gerarMascaraPiso(arquivos, { cam, W: wh[0], H: wh[1], escala: 0.5, folga, semNatal: temNatal, ...(decIds ? { decoracao: decIds } : {}) });
        this._gerados = { ...(this._gerados || {}), mascara_piso: await this._enviarArquivo(NOME_M, m.blob), mascara_versao: MASCARA_VERSAO, mascara_folga: folga };
        if (m.comodosBlob) this._gerados = { ...this._gerados, mascara_comodos: await this._enviarArquivo("Mascara_Comodos.png", m.comodosBlob), mascara_comodos_nomes: m.comodosNomes };
        if (temNatal) {
          const mn = await gerarMascaraPiso(arquivos, { cam, W: wh[0], H: wh[1], escala: 0.5, folga, ...(decIds ? { decoracao: decIds } : {}) });
          trocasNatal[NOME_M] = await this._enviarArquivo(nomeNatal(NOME_M), mn.blob);
          if (mn.comodosBlob) trocasNatal["Mascara_Comodos.png"] = await this._enviarArquivo(nomeNatal("Mascara_Comodos.png"), mn.comodosBlob);
        }
      } catch (e) { avisoMascara = ` A máscara do piso não saiu: ${this._erroTexto(e, "tente \"Gerar de novo\".")}`; }
      this._gerados = { ...(this._gerados || {}), vista_gerada: nome, natal_gerados: temNatal ? trocasNatal : null, natal_pecas: decIds ? [...decIds].sort() : null };
      if (this._esc && usar) { // a foto nova é a planta do robô (só uma)
        Object.values(this._esc).forEach((x) => { if (x.tipo === "cima") x.tipo = "nao"; });
        this._esc[nome] = { tipo: "cima" };
      }
      await this._carregarImagens();
      this._msg = { erro: !!aviso, texto: `${aviso}${usar ? `Vista de cima 2D pronta (${r.largura} × ${r.altura}, ${r.pecas} móveis) e máscara do piso` : "Máscara do piso pronta"}${avisoMascara}. Tudo vale ao salvar.` };
    } catch (e) {
      this._msg = { erro: true, texto: `A importação vale, mas a vista de cima não saiu: ${this._erroTexto(e, "tente \"Gerar de novo\".")}` };
    }
    this._gerandoCima = false;
    this._render();
  }

  _camAtual() { return this._sh()?.camera; }

  // Imagem: endereço da do rascunho (se houver) ou da publicada
  _urlImg(nome) {
    const im = (this._imgs || []).find((i) => i.arquivo === nome) || (this._imgsNatal || []).find((i) => i.arquivo === nome);
    return im?.url || this._pastaImagens() + encodeURIComponent(nome) + (im?.impressao ? `?v=${im.impressao.slice(0, 8)}` : ""); // foto trocada com o mesmo nome: endereço novo
  }

  _baseArq() { return this._cfgTrabalho().imagens?.base || ""; }

  _urlBase() { if (this._fundoVelho()) return this._fundoDesenho(); const b = this._baseArq(); return b ? this._urlImg(b) : this._cfg?.image || ""; }

  // Tamanho da planta apagada do rascunho (para posições, máscara e robô)
  _medirBase() {
    const url = this._urlBase();
    if (!url) return Promise.resolve(this._baseWH || null);
    if (this._baseWH && this._baseDe === url) return Promise.resolve(this._baseWH);
    return new Promise((ok) => {
      const im = new Image();
      im.onload = () => { this._baseDe = url; this._baseWH = [im.naturalWidth, im.naturalHeight]; if (!url.startsWith("data:")) this._whFoto = this._baseWH; ok(this._baseWH); };
      im.onerror = () => ok(this._baseWH || null);
      im.src = url;
    });
  }

  _desenharPrevia() {
    const caixa = this.shadowRoot.querySelector(".previa");
    if (!caixa) return;
    const img = caixa.querySelector("img"), cv = caixa.querySelector("canvas"), sh = this._sh(), cam = this._camAtual();
    const desenhar = () => {
      const [w0, h0] = this._whFoto || [2560, 1280], W = img?.naturalWidth || w0, H = img?.naturalHeight || h0;
      cv.width = W; cv.height = H;
      if (!img) caixa.style.aspectRatio = `${W} / ${H}`;
      const g = cv.getContext("2d");
      g.clearRect(0, 0, W, H);
      if (!sh || !cam) return;
      const p = CoHouseSh3d.projetor(cam, W, H), lw = Math.max(2, W / 640);
      g.lineWidth = lw;
      g.strokeStyle = "rgba(0, 220, 255, .9)";
      sh.comodos.forEach((c) => { g.beginPath(); c.pontos.forEach(([x, y], i) => { const [u, v] = p(x, y, 0); i ? g.lineTo(u, v) : g.moveTo(u, v); }); g.closePath(); g.stroke(); });
      g.strokeStyle = "rgba(255, 70, 70, .95)";
      sh.paredes.forEach(([x1, y1, x2, y2, h]) => { const a = p(x1, y1, h), b = p(x2, y2, h); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); });
      g.fillStyle = "rgba(255, 210, 80, .95)";
      sh.luzes.forEach((l) => l.pontos.forEach(([x, y, z]) => { const [u, v] = p(x, y, z); g.beginPath(); g.arc(u, v, lw * 2.2, 0, 7); g.fill(); }));
      g.fillStyle = "#fff"; g.font = `600 ${Math.round(W / 85)}px system-ui`; g.textAlign = "center"; g.shadowColor = "#000"; g.shadowBlur = 4;
      // nomes no centro do cômodo (pela área, como no card); se encostam em outro, descem ou sobem meia linha
      const fs = Math.round(W / 85), postos = [];
      sh.comodos.forEach((c) => {
        const [cx, cy] = coCentroPoligono(c.pontos), [u, v] = p(cx, cy, 0), w = g.measureText(c.nome).width;
        const caixa = (dy) => ({ l: u - w / 2 - 4, r: u + w / 2 + 4, t: v + dy - fs, b: v + dy + fs * 0.3 });
        const bate = (q) => postos.some((o) => q.l < o.r && o.l < q.r && q.t < o.b && o.t < q.b);
        const dy = [0, 0.7, -0.7, 1.4, -1.4].map((k) => k * fs * 1.3).find((d) => !bate(caixa(d))) ?? 0;
        postos.push(caixa(dy)); g.fillText(c.nome, u, v + dy);
      });
    };
    if (img && !img.complete) img.addEventListener("load", desenhar, { once: true }); else desenhar();
  }

  /* ---------- etapa 2: imagens ---------- */

  // Palavras do nome (sem acento, minúsculas, sem "render", extensão e palavras de ligação)
  _palavras(s) {
    return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/\.(png|jpe?g|webp)$/, "").replace(/[_\-.()\/]+/g, " ")
      .split(/\s+/).filter((w) => w && !["render", "da", "de", "do", "das", "dos", "e"].includes(w));
  }

  // Sugestão para uma imagem pelo nome do arquivo: planta apagada, luz (acesa / cor / mapa de Led RGB) ou não usar
  _sugerir(arquivo, luzes) {
    const p = this._palavras(arquivo);
    const tem = (w) => p.includes(w);
    if ((tem("vista") && tem("cima")) || (tem("robo") && tem("cima"))) return { tipo: "cima" }; // foto de cima da planta do robô
    if (tem("transparent") || tem("transparente")) return { tipo: "nao" };
    const CORES = ["amarela", "neutra", "branca", "quente", "fria"];
    const cor = CORES.find(tem);
    const mapa = /\s-\s(rgb|mapa)\.[a-z0-9]+$/i.test(arquivo); // 28/12/2026: " - RGB" no fim do nome (o Co-Render escreve; antes era " - Mapa") já entra como RGB
    const resto = p.filter((w) => w !== "mapa" && !(mapa && w === "rgb") && !CORES.includes(w));
    // 1º luzes com nome no Sweet Home; 2º cômodos (lâmpadas sem nome agrupadas pelo cômodo); senão o nome do arquivo
    let melhor = null, nota = 0;
    const candidatos = [...luzes.filter((l) => l.origem !== "cômodo").map((l) => [l.nome, 0]),
      ...(this._sh()?.comodos || []).map((c) => [c.nome, -60])];
    for (const [nome, peso] of candidatos) {
      const L = this._palavras(nome);
      if (!L.length) continue;
      const dentro = L.every((w) => resto.includes(w)), contem = resto.length >= 2 && resto.every((w) => L.includes(w));
      const n = dentro ? 100 + L.length + peso : contem ? 50 - L.length + peso : 0;
      if (n > nota) { nota = n; melhor = nome; }
    }
    if (!melhor && (tem("planta") || tem("apagada") || tem("escura") || tem("base"))) return { tipo: "base" };
    const tipo = mapa ? "mapa" : "acesa";
    const corNome = ""; // 13/12/2026: a cor de uma foto não sai do nome do arquivo (vem das opções do seletor)
    return { tipo, luz: melhor || this._nomeDoArquivo(arquivo, true), cor: corNome, ...(mapa ? { rgb: true } : {}) };
  }

  // "Render_Led Painel - Mapa.png" → "Led Painel" (sem cor/mapa quando semCor)
  _nomeDoArquivo(arquivo, semCor) {
    let n = String(arquivo).replace(/\.(png|jpe?g|webp)$/i, "").replace(/\s*\(natal\)$/i, "").replace(/^render[_\s-]*/i, "");
    if (semCor) n = n.replace(/\s*-\s*(rgb|mapa|amarela|neutra|branca|quente|fria)$/i, "");
    return n.trim();
  }

  // Imagens publicadas + as do rascunho desta sessão (cada uma com endereço e miniatura, quando pronta)
  async _carregarImagens() {
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/imagens", casa: this._casa, sessao: this._sessao });
      // imagens que o editor gera para o 3D (máscara do piso) não aparecem nas listas
      const tecnicas = new Set([this._cfg?.imagens?.mascara_piso, this._gerados?.mascara_piso, "Mascara_Piso.png", this._cfg?.imagens?.mascara_comodos, this._gerados?.mascara_comodos, "Mascara_Comodos.png"].filter(Boolean));
      this._imgs = (r.imagens || []).filter((im) => !tecnicas.has(im.arquivo));
      // Natal (1.0.6): "X (Natal).png" ficam na faixa de Natal (as geradas pelo projeto, máscaras e vista, nem aparecem)
      const ehNatal = (n) => /\(natal\)\.[a-z0-9]+$/i.test(n);
      const gerN = new Set(Object.values(this._natalGerados()));
      this._imgsNatal = this._imgs.filter((im) => ehNatal(im.arquivo) && !gerN.has(im.arquivo) && !/^mascara_/i.test(im.arquivo) && !/vista de cima/i.test(im.arquivo));
      this._imgs = this._imgs.filter((im) => !ehNatal(im.arquivo));
      this._agendarMiniaturas(r.miniaturas);
    } catch (e) {
      // sem a lista não dá para saber o que existe: não mexe nas escolhas (senão um Salvar tiraria as imagens da planta)
      if (!this._imgs) throw new Error(this._erroTexto(e, "Não deu para listar as imagens da casa."));
      this._msg = { erro: true, texto: this._erroTexto(e, "Não deu para atualizar a lista de imagens.") };
      this._render();
      return;
    }
    // imagens da planta salva que não estão mais na pasta: avisa (ao salvar, os botões ficam sem elas)
    const salvo = this._cfg?.imagens || {};
    const tem = new Set([...this._imgs, ...(this._imgsNatal || [])].map((i) => i.arquivo)); // as da decoração também estão na pasta
    this._imgsSumidas = [...new Set([salvo.base, salvo.cima, ...(Array.isArray(salvo.itens) ? salvo.itens : []).filter((i) => i?.tipo !== "nao").map((i) => i?.arquivo)])]
      .filter((n) => typeof n === "string" && n && !tem.has(n) && !(this._apagar || []).includes(n));
    // escolhas: as salvas, mais sugestão para as imagens novas
    const ja = Object.fromEntries((Array.isArray(salvo.itens) ? salvo.itens : []).filter((i) => i?.arquivo).map((i) => [i.arquivo, i]));
    const luzes = this._sh()?.luzes || [];
    this._esc = this._esc || {};
    for (const im of this._imgs) {
      if (this._esc[im.arquivo]) continue;
      if (salvo.base === im.arquivo) this._esc[im.arquivo] = { tipo: "base" };
      else if (salvo.cima === im.arquivo) this._esc[im.arquivo] = { tipo: "cima" };
      else if (ja[im.arquivo]) { // foto de cima salva como luz (antes do tipo "vista de cima") e sem entidade: reclassifica
        const j = ja[im.arquivo], semEnt = !this._cfg?.ligacoes?.luzes?.[j.luz]?.entity;
        this._esc[im.arquivo] = semEnt && this._sugerir(im.arquivo, luzes).tipo === "cima" ? { tipo: "cima" } : { ...j };
      }
      else if (this._sobra(im)) this._esc[im.arquivo] = { tipo: "nao" };
      else this._esc[im.arquivo] = this._sugerir(im.arquivo, luzes);
    }
    for (const k of Object.keys(this._esc)) if (!this._imgs.some((i) => i.arquivo === k) && !this._imgsNatal?.some((i) => i.arquivo === k)) delete this._esc[k];
    this._sincDecLuz();
    this._render();
  }

  // Miniaturas sendo feitas pela integração: pergunta de novo e só troca as figuras (sem redesenhar a tela)
  _agendarMiniaturas(estado) {
    clearTimeout(this._miniT);
    this._miniTentativas = estado === "gerando" ? (this._miniTentativas || 0) + 1 : 0;
    this._miniPend = estado === "gerando" && this._miniTentativas <= 40;
    if (!this._miniPend) return;
    this._miniT = setTimeout(async () => {
      if (this._modo !== "editar" || !this._imgs) return;
      try {
        const r = await this._hass.connection.sendMessagePromise({ type: "co_house/imagens", casa: this._casa, sessao: this._sessao });
        const por = Object.fromEntries((r.imagens || []).map((i) => [i.arquivo, i]));
        for (const im of this._imgs) {
          const n = por[im.arquivo];
          if (n?.miniatura && n.impressao === im.impressao && !im.miniatura) {
            im.miniatura = n.miniatura;
            this.shadowRoot.querySelectorAll("img[data-arq]").forEach((el) => { if (el.dataset.arq === im.arquivo) el.src = n.miniatura; });
          }
        }
        this._agendarMiniaturas(r.miniaturas);
      } catch (e) { /* sem miniatura: fica a imagem inteira */ }
    }, 3000);
  }

  // Imagens que contam no rascunho (as marcadas para apagar ficam de fora)
  // a vista de cima 2D guardada e não usada fica fora de todas as listas (decidido na hora: o desfazer não precisa recarregar)
  _imgsVivas() { const oculta = this._vistaMostrada() ? "" : this._vistaGerada(); return (this._imgs || []).filter((i) => !(this._apagar || []).includes(i.arquivo) && i.arquivo !== oculta); }

  // A imagem está na planta publicada? (apagar avisa)
  _naPlantaSalva(nome) {
    const im = this._cfg?.imagens || {};
    return [im.base, im.cima, im.mascara_piso, im.mascara_comodos, this._cfg?.robo?.vista_cima].includes(nome) || (im.itens || []).some((i) => i.arquivo === nome && i.tipo !== "nao");
  }

  async _enviarImagens(arquivos) {
    const lista = [...arquivos].filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
    if (!lista.length) { this._msg = { erro: true, texto: "Escolha imagens PNG, JPG ou WEBP." }; this._render(); return; }
    const falhas = [];
    for (let i = 0; i < lista.length; i++) {
      this._msg = { texto: `Enviando ${i + 1} de ${lista.length}: ${lista[i].name}…` };
      this._render();
      try {
        const nome = await this._enviarArquivo(lista[i].name, lista[i]);
        // mesmo nome = nova versão do mesmo render (13/12/2026): fica onde estava (inclusive "sem uso"). Só arquivo novo
        // recebe a sugestão pelo nome.
        this._apagar = (this._apagar || []).filter((n) => n !== nome); // enviou de novo uma que ia apagar: fica a nova
      } catch (e) {
        falhas.push(`${lista[i].name}: ${this._erroTexto(e, "não foi enviada")}`);
      }
    }
    this._msg = falhas.length ? { erro: true, texto: `Não foram: ${falhas.join(" · ")}` } : { texto: `${lista.length} ${lista.length === 1 ? "imagem enviada" : "imagens enviadas"} para o rascunho (valem ao salvar).` };
    await this._carregarImagens();
  }

  // Etapa 2 (13/12/2026, alternativa B): biblioteca de imagens. Enviar, procurar, ver onde cada uma é usada e apagar.
  // A ligação imagem → luz fica só na luz (aba Planta › a luz › Imagens). Aqui só o que é da casa: o fundo da planta e
  // a planta do robô (vista de cima).
  _etapa2() {
    if (!this._imgs) return `<p class="nota">Carregando as imagens…</p>`;
    const vivas = this._imgsVivas();
    const uso = this._usoDasImagens();
    const tipoDe = (im) => (this._esc[im.arquivo] || { tipo: "nao" }).tipo;
    const papel = (im) => { const t = tipoDe(im); return t === "base" ? "fundo" : t === "cima" ? "robo" : uso.get(im.arquivo) ? "luz" : "nao"; };
    const rotulo = (im) => ({ fundo: "Fundo da planta", robo: "Planta do robô", nao: "Sem uso" })[papel(im)] || `Em: ${uso.get(im.arquivo).nome}`;
    const buscaDe = (im) => { const u = uso.get(im.arquivo), e = this._esc[im.arquivo] || {};
      return this._normBusca([this._nomeDoArquivo(im.arquivo), im.arquivo, rotulo(im), u?.nome, e.luz, ...(u?.entidades || []),
        ...(u?.entidades || []).map((x) => this._hass?.states?.[x]?.attributes?.friendly_name)].filter(Boolean).join(" ")); };
    const qImg = this._normBusca(this._buscaImg || "").split(/\s+/).filter(Boolean);
    const acha = (im) => !qImg.length || qImg.every((w) => buscaDe(im).includes(w));
    const filtros = [["todas", "Todas", () => true], ["uso", "Em uso", (im) => papel(im) !== "nao"], ["sem", "Sem uso", (im) => papel(im) === "nao"]];
    const fAtual = filtros.find((f) => f[0] === this._imgFiltro) || filtros[0];
    const ordem = { fundo: 0, robo: 1, luz: 2, nao: 3 };
    this._imgBuscaInfo = vivas.map((im) => ({ b: buscaDe(im), p: papel(im) })); // para a busca sem redesenho (_filtrarImg)
    const doFiltro = vivas.filter((im) => fAtual[2](im))
      .sort((a, b) => ordem[papel(a)] - ordem[papel(b)] || this._nomeDoArquivo(a.arquivo).localeCompare(this._nomeDoArquivo(b.arquivo), "pt-BR"));
    const lista = doFiltro.filter(acha);
    const chips = filtros.map(([k, rot, f]) => `<button class="chipf${fAtual[0] === k ? " on" : ""}" data-a="img-filtro" data-v="${k}" aria-pressed="${fAtual[0] === k}">${rot} <small class="n">${vivas.filter((im) => f(im) && acha(im)).length}</small></button>`).join("");
    const selN = (this._imgsNatal || []).find((im) => im.arquivo === this._imgSel && !(this._apagar || []).includes(im.arquivo)) || null;
    const sel = selN || this._imgSel === "natal:" ? null : lista.find((im) => im.arquivo === this._imgSel) || lista[0] || null;
    const cartao = (im) => { const k = this._e(im.arquivo), on = sel?.arquivo === im.arquivo, p = papel(im);
      return `<button class="bib-c${on ? " on" : ""}${p === "nao" ? " mudo" : ""}" data-a="img-sel" data-k="${k}" aria-pressed="${on}" data-busca="${this._e(buscaDe(im))}"${acha(im) ? "" : " hidden"} title="${k}">
        <img data-arq="${k}" src="${this._e(im.miniatura || im.url)}" alt="" loading="lazy">
        <span class="bib-n"><b>${this._ehRgb(im.arquivo) ? `<span class="selo rgb">RGB</span> ` : ""}${this._e(this._nomeDoArquivo(im.arquivo))}</b><small class="${p}">${im.origem === "rascunho" ? `<span class="selo">${im.substitui ? "nova versão" : "nova"}</span> ` : ""}${this._e(rotulo(im))}</small></span></button>`; };
    const base = vivas.find((im) => tipoDe(im) === "base");
    const sec = (t, corpo) => `<section class="sec"><h4>${t}</h4>${corpo}</section>`;
    const painelN = selN ? (() => { const k = this._e(selN.arquivo), par = this._natalPar(selN.arquivo), conf = this._apagando === selN.arquivo;
      // prévia RGB como nas normais: sobre a planta escura DA DECORAÇÃO (a com a árvore, se houver), ou só a parte que ganha cor
      const rgN = this._natalEd().rgb?.[selN.arquivo] || "";
      const baseN = base ? ((this._imgsNatal || []).find((i) => !(this._apagar || []).includes(i.arquivo) && this._natalPar(i.arquivo) === base.arquivo) || base) : null;
      const sobreN = this._verAcesa && baseN?.url && rgN;
      return `<div class="prev" style="position:relative">${sobreN && rgN === "foto" ? `<div style="position:relative;isolation:isolate;background:#000"><img src="${this._e(baseN.url)}" alt=""><img data-arq="${k}" src="${this._e(selN.url)}" alt="${k}" style="position:absolute;inset:0;width:100%;mix-blend-mode:difference"></div>`
        : sobreN ? `<img src="${this._e(baseN.url)}" alt=""><img data-arq="${k}" src="${this._e(selN.url)}" alt="${k}" style="position:absolute;inset:0;width:100%;mix-blend-mode:lighten">` : `<img data-arq="${k}" src="${this._e(selN.url)}" alt="${k}">`}</div>
        <div class="sec"><dl class="kv"><dt>Arquivo</dt><dd title="${k}">${k}</dd><dt>Tamanho</dt><dd>${coFmtMB(selN.tamanho)}</dd></dl>
          ${selN.origem === "rascunho" ? `<p class="dica">Imagem nova: fica no rascunho até você salvar.</p>` : ""}
          ${rgN && baseN?.url ? `<label class="chk"><input type="checkbox" data-a="ver-acesa" ${this._verAcesa ? "checked" : ""}> ${rgN === "foto" ? "Ver só a parte que ganha cor" : "Ver acesa sobre a planta"}</label>` : ""}</div>
        ${sec(`Imagem de ${this._e(this._decNome())}`, `<label class="lig-c"><span>Troca esta imagem normal</span><select data-a="natal-par" data-k="${k}"><option value="">nenhuma: é uma luz só da decoração</option>${vivas.map((v) => `<option value="${this._e(v.arquivo)}" ${v.arquivo === par ? "selected" : ""}>${this._e(this._nomeDoArquivo(v.arquivo))}</option>`).join("")}</select></label>
          <small class="sub-t">${par ? `Com ${this._e(this._decNome())} ligado, esta aparece no lugar dela.` : `Sem par: é uma luz só da decoração${this._esc?.[selN.arquivo]?.luz ? ` (“${this._e(this._esc[selN.arquivo].luz)}”)` : ""}. Na aba Planta, escolha a entidade dela e o pisca. Se ela deveria trocar uma imagem normal, escolha qual.`} A escolha vem pelo nome do arquivo; mude se estiver errada.</small>`)}
        ${(() => { const rg = this._natalEd().rgb?.[selN.arquivo] || "", op = (v, t) => `<button class="${rg === v ? "on" : ""}" data-a="natal-rgb" data-k="${k}" data-v="${v}" aria-pressed="${rg === v}">${t}</button>`;
          return `<div class="sec"><label class="chk"><input type="checkbox" data-a="natal-rgb" data-k="${k}" data-v="${rg ? "" : "foto"}" ${rg ? "checked" : ""}> Imagem RGB</label>
            <small class="sub-t">Marque na imagem de uma luz que pisca ou muda de cor (a árvore acesa): o Co-House separa só a luz, sem pintar a casa inteira.</small>
            ${rg ? `<div class="rgb-como"><span class="sub-t">Esta imagem é</span><div class="seg" role="group" aria-label="Como é a imagem">${op("foto", "A casa com a luz acesa")}${op("luz", "Só a luz, fundo preto")}</div></div>` : ""}</div>`; })()}
        <div class="sec"><div class="bts2"><button class="bt" data-a="img-ver" data-k="${k}"><ha-icon icon="mdi:magnify-plus-outline"></ha-icon>Ver grande</button>
          <button class="bt${conf ? " sim" : ""}" data-a="img-apagar" data-k="${k}"><ha-icon icon="mdi:trash-can-outline"></ha-icon>${conf ? "Apagar?" : "Apagar"}</button></div></div>`; })() : "";
    const painel = this._imgSel === "natal:" ? this._painelNatal() : selN ? painelN : sel ? (() => {
      const k = this._e(sel.arquivo), p = papel(sel), u = uso.get(sel.arquivo), conf = this._apagando === sel.arquivo;
      const urlBase = base?.url, rgbSel = this._ehRgb(sel.arquivo), sobre = this._verAcesa && urlBase && p === "luz" && rgbSel; // prévia sobre a planta: só ajuda na imagem RGB (fundo preto)
      return `<div class="prev" style="position:relative">${sobre && this._esc[sel.arquivo]?.rgb_foto ? `<div style="position:relative;isolation:isolate;background:#000"><img src="${this._e(urlBase)}" alt=""><img data-arq="${k}" src="${this._e(sel.url)}" alt="${k}" style="position:absolute;inset:0;width:100%;mix-blend-mode:difference"></div>`
        : sobre ? `<img src="${this._e(urlBase)}" alt=""><img data-arq="${k}" src="${this._e(sel.url)}" alt="${k}" style="position:absolute;inset:0;width:100%;mix-blend-mode:lighten">` : `<img data-arq="${k}" src="${this._e(sel.url)}" alt="${k}">`}</div>
        <div class="sec"><dl class="kv"><dt>Arquivo</dt><dd title="${k}">${k}</dd><dt>Tamanho</dt><dd>${coFmtMB(sel.tamanho)}</dd></dl>
          ${sel.origem === "rascunho" ? `<p class="dica">Imagem nova: fica no rascunho até você salvar.</p>` : ""}
          ${p === "luz" && urlBase && rgbSel ? `<label class="chk"><input type="checkbox" data-a="ver-acesa" ${this._verAcesa ? "checked" : ""}> ${this._esc[sel.arquivo]?.rgb_foto ? "Ver só a parte que ganha cor" : "Ver acesa sobre a planta"}</label>` : ""}</div>
        ${p === "fundo" || p === "robo" ? "" : `<div class="sec"><label class="chk"><input type="checkbox" data-a="img-rgb" data-k="${k}" ${this._ehRgb(sel.arquivo) ? "checked" : ""}> Imagem RGB</label>
          <small class="sub-t">Marque quando a imagem for de uma lâmpada RGB: ela aparece na cor que a lâmpada estiver. No botão, é só escolher qual lâmpada ou grupo dá a cor.</small>
          ${rgbSel ? (() => { const foto = !!this._esc[sel.arquivo]?.rgb_foto, op = (v, t, on) => `<button class="${on ? "on" : ""}" data-a="rgb-foto" data-k="${k}" data-v="${v}" aria-pressed="${on}">${t}</button>`;
            return `<div class="rgb-como"><span class="sub-t">Esta imagem é</span><div class="seg" role="group" aria-label="Como é a imagem RGB">${op("foto", "A casa com a luz acesa", foto)}${op("luz", "Só a luz, fundo preto", !foto)}</div>
            <small class="sub-t">${foto ? (urlBase ? "O Co-House tira a planta apagada e pinta só o que esta luz acrescentou, até o que ela ilumina fora do cômodo." : "Falta o fundo da planta: sem ele não dá para separar a luz.") : "A imagem já tem só a luz, com o resto preto (como um mapa do Led)."}</small></div>`; })() : ""}</div>`}
        ${sec("Usada em", p === "luz" ? `<button class="bib-uso" data-a="img-ir" data-c="${this._e(u.chave)}"><ha-icon icon="mdi:lightbulb-outline"></ha-icon><span><b>${this._e(u.nome)}</b><small>Abrir a luz na aba Planta</small></span><ha-icon icon="mdi:chevron-right"></ha-icon></button>`
          : p === "fundo" ? `<p class="nota">Fundo da planta: a casa com tudo apagado. As luzes acendem por cima dela.</p>`
          : p === "robo" ? `<p class="nota">Planta do robô: a vista de cima que aparece ao tocar no robô.</p>`
          : `<p class="nota">Nenhum lugar. Para usar numa luz, abra a luz na aba Planta e toque em <b>Adicionar imagem</b>.</p>`)}
        <div class="sec"><div class="bts2">
          ${p !== "fundo" ? `<button class="bt" data-a="img-papel" data-v="base" data-k="${k}"><ha-icon icon="mdi:floor-plan"></ha-icon>Usar como fundo</button>` : ""}
          ${p !== "robo" && p !== "fundo" ? `<button class="bt" data-a="img-papel" data-v="cima" data-k="${k}"><ha-icon icon="mdi:robot-vacuum"></ha-icon>Usar como planta do robô</button>` : ""}
          <button class="bt" data-a="img-ver" data-k="${k}"><ha-icon icon="mdi:magnify-plus-outline"></ha-icon>Ver grande</button>
          <button class="bt${conf ? " sim" : ""}" data-a="img-apagar" data-k="${k}"><ha-icon icon="mdi:trash-can-outline"></ha-icon>${conf ? "Apagar?" : "Apagar"}</button></div>
          ${p === "luz" ? `<small class="sub-t">Usar como fundo ou como planta do robô tira a imagem de ${this._e(u.nome)}.</small>` : ""}</div>`;
    })() : `<div class="sec"><p class="nota">${vivas.length ? "Nenhuma imagem neste filtro." : "Nenhuma imagem ainda."}</p></div>`;
    const nApagar = (this._apagar || []).length;
    // Natal (1.0.6): faixa separada, abaixo das imagens normais, com miniaturas como as de cima. A tomada fica na aba
    // Planta (Adicionar › Natal): aqui só as imagens.
    const imN = (this._imgsNatal || []).filter((i) => !(this._apagar || []).includes(i.arquivo));
    const nomeN = (a) => this._nomeDoArquivo(String(a).replace(/\s*\(natal\)(\.[a-z0-9]+)$/i, "$1"));
    const cartaoN = (im) => { const k = this._e(im.arquivo), on = selN?.arquivo === im.arquivo, par = this._natalPar(im.arquivo);
      return `<button class="bib-c${on ? " on" : ""}${par ? "" : " mudo"}" data-a="img-sel" data-k="${k}" aria-pressed="${on}" title="${k}">
        <img data-arq="${k}" src="${this._e(im.miniatura || im.url)}" alt="" loading="lazy">
        <span class="bib-n"><b>${this._e(nomeN(im.arquivo))}</b><small class="${par ? "luz" : "nao"}">${im.origem === "rascunho" ? `<span class="selo">nova</span> ` : ""}${par ? `Troca: ${this._e(this._nomeDoArquivo(par))}` : `Luz da decoração${this._esc?.[im.arquivo]?.luz ? `: ${this._e(this._esc[im.arquivo].luz)}` : ""}`}</small></span></button>`; };
    const natalHtml = vivas.length ? `<section class="natal" aria-label="Imagens de ${this._e(this._decNome())}"><div class="natal-faixa" role="separator"><span><ha-icon icon="mdi:pine-tree"></ha-icon>${this._e(this._decNome())}</span></div>
      <div class="natal-cfg"><button class="bt${this._imgSel === "natal:" ? " pri" : ""}" data-a="img-sel" data-k="natal:" aria-pressed="${this._imgSel === "natal:"}" title="Ligar e desligar a decoração de época"><ha-icon icon="mdi:${this._natalEd().ativo ? "pine-tree" : "pine-tree-variant-outline"}"></ha-icon>${this._e(this._decNome())}: ${this._natalEd().ativo ? "ligado" : "desligado"}</button>
        <p class="nota">Imagens com a decoração, com os mesmos nomes das normais: cada uma troca a sua par quando ${this._e(this._decNome())} está ligado.</p>
        <label class="bt"><ha-icon icon="mdi:upload"></ha-icon>Enviar imagens de ${this._e(this._decNome())}<input type="file" accept=".png,.jpg,.jpeg,.webp" multiple data-a="natal-imagens" hidden></label></div>
      ${imN.length ? `<div class="bib natal-bib">${imN.map(cartaoN).join("")}</div>` : `<p class="nota">Nenhuma imagem de ${this._e(this._decNome())} ainda.</p>`}</section>` : "";
    return `<div class="corpo imgs" style="--insp:${this._ladoW || 360}px">
      <div class="trab solta-area"><div class="tabw">
        <div class="tb">${vivas.length ? chips : ""}<span class="esp"></span>
          ${vivas.length ? `<label class="campo busca-c"><ha-icon icon="mdi:magnify"></ha-icon><input class="busca-img" type="search" placeholder="Procurar imagem ou luz" aria-label="Procurar imagem" value="${this._e(this._buscaImg || "")}"></label>` : ""}
          <label class="bt pri" title="Escolha uma ou várias: Ctrl + A pega todas, Ctrl + clique escolhe algumas"><ha-icon icon="mdi:upload"></ha-icon>Enviar imagens<input type="file" accept=".png,.jpg,.jpeg,.webp" multiple data-a="imagens" hidden></label>
          <label class="bt neu" title="Envia de uma vez todas as imagens da pasta"><ha-icon icon="mdi:folder-upload-outline"></ha-icon>Enviar a pasta toda<input type="file" webkitdirectory multiple data-a="pasta" hidden></label>
          <button class="bt ${base && !this._fundoVelho() ? "pri" : "neu"}" data-a="passo" data-p="3">Avançar: planta ›</button></div>
        <p class="nota">Na janela de escolher arquivos, <b>Ctrl + A</b> pega todas as imagens de uma vez.</p>
        ${(() => { const n = this._fotosVelhas().length; return n ? `<p class="aviso" role="status">${n === 1 ? "1 imagem em uso ainda é" : `${n} imagens em uso ainda são`} da câmera antiga e não ${n === 1 ? "encaixa" : "encaixam"} na nova. Até enviar as novas, essas luzes ligam mas não acendem na planta. Com o mesmo nome, cada foto nova troca a sua.</p>` : ""; })()}
        ${vivas.length && !base ? `<p class="aviso" role="alert">Falta o fundo da planta: escolha a imagem da casa com tudo apagado e toque em <b>Usar como fundo</b>.</p>` : ""}
        ${this._imgsSumidas?.length ? `<p class="aviso" role="alert">${this._imgsSumidas.length === 1 ? "Uma imagem da planta salva não está" : `${this._imgsSumidas.length} imagens da planta salva não estão`} na pasta:
          ${this._e(this._imgsSumidas.join(", "))}. Envie de novo com o mesmo nome. Se salvar sem ela${this._imgsSumidas.length === 1 ? "" : "s"}, os botões ficam sem essa${this._imgsSumidas.length === 1 ? "" : "s"} image${this._imgsSumidas.length === 1 ? "m" : "ns"}.</p>` : ""}
        ${nApagar && !this._guardarComo ? `<p class="aviso">${nApagar} ${nApagar === 1 ? "imagem será apagada" : "imagens serão apagadas"} ao salvar (${this._e(this._apagar.join(", "))}).
          <button class="bt neu mini" data-a="img-restaurar">Não apagar</button></p>` : ""}
        ${vivas.length ? `<p class="nota bib-dica">Imagens novas entram sozinhas nas luzes pelo nome do arquivo. Para mudar, abra a luz na aba Planta. Enviar um arquivo com o mesmo nome troca a imagem.</p>
          <div class="bib-acoes"><button class="bt neu mini" data-a="img-apagar-varias"${lista.length ? "" : " hidden"}><ha-icon icon="mdi:trash-can-outline"></ha-icon><span>Apagar <span class="n-apagar">${lista.length === vivas.length ? `todas (${lista.length})` : `as ${lista.length} mostradas`}</span></span></button></div>
          <div class="bib" data-f="${fAtual[0]}" data-rot="${this._e(fAtual[1])}">${doFiltro.map(cartao).join("")}</div>
          <p class="nota busca-img-vazia" role="status"${lista.length ? " hidden" : ""}>${qImg.length ? `Nenhuma imagem com “<b>${this._e(this._buscaImg)}</b>”${fAtual[0] !== "todas" ? ` em ${this._e(fAtual[1])}` : ""}. Procure pelo nome, pelo arquivo, pela luz ou pela entidade.` : "Nenhuma imagem neste filtro."}</p>`
          : `<label class="solta grande"><input type="file" accept=".png,.jpg,.jpeg,.webp" multiple data-a="imagens" hidden><ha-icon icon="mdi:image-multiple-outline"></ha-icon>
            <strong>Envie as imagens renderizadas</strong><span>A casa com tudo apagado e uma imagem por luz acesa, mesma câmera e mesmo tamanho. Ou arraste os arquivos para cá. Ficam no rascunho até você salvar.</span></label>`}
        ${natalHtml}
      </div></div>
      <div class="insp"><div class="itabs"><span class="itab on">Imagem</span></div><div class="irol">${painel}</div></div>
    </div>`;
  }

  // Onde cada imagem é usada: arquivo → { nome do botão, chave, entidades } (pelas luzes e botões da planta de trabalho)
  _usoDasImagens() {
    const m = new Map();
    let lista = [];
    try { lista = CoHouseGerar.planta(this._cfgTrabalho(), this._pastaImagens(), 2560, 1280, this._botoes || {}, { todas: true }).lista; } catch (e) { /* ainda carregando */ }
    const porLuz = new Map();
    for (const b of lista.filter((x) => x.luz && !x.oculto)) for (const n of this._grupoLuzes(b)) if (!porLuz.has(n)) porLuz.set(n, b);
    for (const [arq, e] of Object.entries(this._esc || {})) {
      if (!["acesa", "cor", "mapa"].includes(e.tipo)) continue;
      const n = (e.luz || this._nomeDoArquivo(arq, true)).trim(), b = porLuz.get(n);
      const ents = [...new Set([this._lig?.luzes?.[n]?.entity, b?.chave].filter((x) => x && !String(x).startsWith("luz:")))];
      m.set(arq, { nome: b?.nome || this._lig?.luzes?.[n]?.botao || n, chave: b?.chave || "", entidades: ents });
    }
    return m;
  }

  /* ---------- etapa 3: planta (botões, entidades, medidores e quadros numa tela só) ---------- */

  // As luzes da planta: uma por nome nas imagens (escolhas da etapa 2, ainda não salvas também) + botões novos sem imagem
  _nomeSel() {
    const k = this._sel || "";
    if (k === "robo") return "Robô"; if (k === "ex:saudacao") return "Saudação"; if (k === "ex:luzes") return "Luzes acesas";
    if (k === "ab:+") return "Cortina ou persiana"; if (k === "ab:+r") return "Porta, janela ou portão"; if (k === "br:+") return "Brilho de aparelho"; if (k.startsWith("br:")) return this._brs?.find((b) => `br:${b.id}` === k)?.nome || "Brilho"; if (k.startsWith("ab:")) return this._abs?.find((x) => `ab:${x.id}` === k)?.nome || "Item";
    if (k.startsWith("med:")) { const m = this._meds.find((x) => `med:${x.id}` === k); return m?.nome || coNome(this._hass.states[m?.sensor], "", "Indicador"); }
    return this._gerado?.lista.find((b) => b.chave === k)?.nome || k;
  }

  // cômodo do botão (protótipo: coluna da direita em Itens): pela luz do Sweet Home com o mesmo nome
  _comodoDe(b) {
    const n = String(b.luz || b.nome || "").trim().toLowerCase(); if (!n) return "";
    const l = (this._sh()?.luzes || []).find((x) => String(x.nome).trim().toLowerCase() === n);
    return l?.comodo || "";
  }

  _luzesDaPlanta() {
    const vivas = this._vivasLuz();
    const itens = this._esc
      ? Object.entries(this._esc).filter(([arq, e]) => ["acesa", "cor", "mapa"].includes(e.tipo) && (!this._imgs || vivas.has(arq)))
        .map(([arquivo, e]) => ({ arquivo, tipo: e.tipo, cor: e.cor, luz: (e.luz || this._nomeDoArquivo(arquivo, true)).trim() }))
      : (this._cfg?.imagens?.itens || []).filter((i) => ["acesa", "cor", "mapa"].includes(i?.tipo));
    const m = new Map();
    for (const i of itens) {
      const l = m.get(i.luz) || { nome: i.luz, tipos: new Set(), cores: [], arquivos: [] };
      l.tipos.add(i.tipo);
      if (i.tipo === "cor" && i.cor) l.cores.push(i.cor);
      l.arquivos.push(i.arquivo);
      m.set(i.luz, l);
    }
    for (const [nome, g] of Object.entries(this._lig?.luzes || this._cfg?.ligacoes?.luzes || {})) {
      if (g?.extra && !m.has(nome)) m.set(nome, { nome, tipos: new Set(), cores: [], arquivos: [], extra: true });
    }
    const L = this._lig?.luzes || this._cfg?.ligacoes?.luzes || {};
    for (const [nome, g] of Object.entries(L)) if (g?.botao && m.has(nome) && L[g.botao] && !m.has(g.botao)) m.set(g.botao, { nome: g.botao, tipos: new Set(), cores: [], arquivos: [] });
    return [...m.values()].map((l) => ({ ...l, tipo: l.tipos.has("mapa") ? "rgb" : l.tipos.has("cor") ? "cor" : "acesa" }));
  }

  // Ligações que já existem na planta atual (camadas da configuração): casa pelo nome do arquivo da imagem
  _ligacoesDaPlantaAtual() {
    const porArquivo = {};
    const nome = (u) => decodeURIComponent(String(u || "").split("?")[0].split("/").pop());
    for (const l of this._cfg?.layers || []) {
      const arqs = l.images ? Object.values(l.images) : [l.image || l.on || l.map];
      const lig = { entity: l.entity || l.control_entity };
      if (l.color_entity) lig.color_entity = l.color_entity;
      if (l.power) lig.power = l.power;
      if (l.fallback) lig.fallback = l.fallback;
      if (l.restore) lig.restore = l.restore;
      if (l.saved) lig.saved = l.saved;
      arqs.forEach((a) => { if (a) porArquivo[nome(a)] = lig; });
    }
    return porArquivo;
  }

  // Sugestão de entidade pelo nome da luz (palavras em comum com o nome amigável / id)
  _sugerirEntidade(nomeLuz, dominios) {
    const alvo = this._palavras(nomeLuz).filter((w) => !["luz", "led", "lampada"].includes(w));
    if (!alvo.length) return "";
    let melhor = "", nota = 0;
    for (const [id, st] of Object.entries(this._hass.states)) {
      if (!dominios.includes(id.split(".")[0])) continue;
      const p = new Set([...this._palavras(st.attributes?.friendly_name || ""), ...this._palavras(id.split(".")[1].replace(/_/g, " "))]);
      const n = alvo.filter((w) => p.has(w)).length / alvo.length;
      if (n > nota) { nota = n; melhor = id; }
    }
    return nota >= 0.99 ? melhor : "";
  }

  async _prepararEtapa3() {
    if (this._lig || this._preparando) return;
    this._preparando = true;
    try {
      this._areas = await this._hass.connection.sendMessagePromise({ type: "config/area_registry/list" });
    } catch (e) {
      this._areas = [];
    }
    const salvo = this._cfg?.ligacoes || {};
    const atual = this._ligacoesDaPlantaAtual();
    const lig = { luzes: {}, comodos: { ...(salvo.comodos || {}) } };
    for (const [n, g] of Object.entries(salvo.luzes || {})) if (g?.extra) lig.luzes[n] = { ...g };
    for (const l of this._luzesDaPlanta()) {
      if (salvo.luzes?.[l.nome]) { lig.luzes[l.nome] = { ...salvo.luzes[l.nome] }; continue; }
      const daPlanta = l.arquivos.map((a) => atual[a]).find(Boolean);
      if (daPlanta) { lig.luzes[l.nome] = { ...daPlanta, origem: "planta atual" }; continue; }
      const ent = this._sugerirEntidade(l.nome, l.tipo === "rgb" ? ["light"] : ["switch", "light"]);
      lig.luzes[l.nome] = ent ? { entity: ent, origem: "sugestão" } : {};
    }
    this._lig = lig;
    this._preparando = false;
  }

  // Entidades do HA para a busca: nome, código, área (pela entidade ou pelo aparelho) e estado
  async _indiceEntidades() {
    if (this._ents || this._indexando) return;
    this._indexando = true;
    let reg = [], dev = [];
    try { reg = await this._hass.connection.sendMessagePromise({ type: "config/entity_registry/list" }); } catch (e) { /* sem registro: só nome e código */ }
    try { dev = await this._hass.connection.sendMessagePromise({ type: "config/device_registry/list" }); } catch (e) { /* idem */ }
    const areaDe = Object.fromEntries((this._areas || []).map((a) => [a.area_id, a.name]));
    const devArea = Object.fromEntries(dev.map((d) => [d.id, d.area_id]));
    const regDe = Object.fromEntries(reg.map((r) => [r.entity_id, r]));
    this._ents = Object.entries(this._hass.states).map(([id, st]) => {
      const r = regDe[id] || {};
      const area = areaDe[r.area_id || devArea[r.device_id]] || "";
      const nome = coNome(st, id);
      return { id, nome, area, dominio: id.split(".")[0], busca: this._palavras(`${nome} ${id.replace(/[._]/g, " ")} ${area}`).join(" ") };
    });
    this._indexando = false;
    this._render();
  }

  // Campo de entidade com busca (nome, código ou área), filtrado pelo tipo que cabe nesse campo
  _campoBusca(attrs, v, rotulo, dominios) {
    const st = v ? this._hass.states[v] : null;
    return `<label class="lig-c"><span>${rotulo}</span>
      <div class="pick"><ha-icon class="pick-i" icon="mdi:${/data-c="color_entity"/.test(attrs) ? "palette-outline" : /data-c="power"/.test(attrs) ? "power-plug-outline" : /potencia/.test(dominios.join()) ? "flash" : (CO_ICONE_APARELHO[String(v || "").split(".")[0]] || (dominios.length === 1 && CO_ICONE_APARELHO[dominios[0]]) || "mdi:toggle-switch-outline").slice(4)}"></ha-icon><input ${attrs} data-pick="${dominios.join(",")}" value="${this._e(v)}"
        placeholder="Procure pelo nome ou área" class="${v && !st ? "ruim" : ""}" spellcheck="false" autocomplete="off"><div class="pick-l" hidden></div></div>
      ${v && !st ? `<small class="erro">Não existe no HA: escolha outra.</small>` : st ? `<small>${this._e(st.attributes?.friendly_name || "")} · ${this._e(["unavailable", "unknown"].includes(st.state) ? this._estadoEnt(v) : this._hass.formatEntityState?.(st) ?? `${st.state}${st.attributes?.unit_of_measurement ? ` ${st.attributes.unit_of_measurement}` : ""}`)}</small>` : ""}</label>`;
  }

  // Estado de uma entidade em palavras: não existe no HA × indisponível × sem estado × desligado × ligado
  _estadoEnt(eid) {
    if (!eid || !String(eid).includes(".")) return "";
    const st = this._hass.states[eid];
    if (!st) return "não existe no HA";
    if (st.state === "unavailable") return "indisponível";
    if (st.state === "unknown") return "sem estado";
    return st.state === "off" ? "desligado" : "ligado";
  }

  // Domínios que podem substituir a entidade de um item (o mesmo tipo de aparelho)
  _domsDoItem(ic, eid) {
    const dom = String(eid || "").split(".")[0];
    if (ic?.kind === "climate" || dom === "climate") return ["climate"];
    if (ic?.kind === "rgb") return ["light"];
    return CO_LIGA.includes(dom) || !dom ? CO_LIGA : [dom];
  }

  // Luz com "Mapa de luz RGB" ligada a uma entidade que não muda de cor: devolve o problema (com os arquivos), ou ""
  _mapaSemCor(luz) {
    const l = this._luzesDaPlanta().find((x) => x.nome === luz), eid = this._lig?.luzes?.[luz]?.entity;
    if (l?.tipo !== "rgb" || !eid || !this._hass.states[eid]) return "";
    const erro = this._entCompativel(eid, ["light"], true);
    return erro ? `A imagem RGB ${l.arquivos.filter((a) => this._esc?.[a]?.tipo === "mapa").join(", ")} usa ${eid}, que não dá cor: a planta mostra branco. Abra o botão e, em "Controle RGB", escolha a lâmpada ou o grupo que dá a cor. Se a imagem não for RGB, desmarque "Imagem RGB" na aba Imagens.` : "";
  }

  // A entidade nova serve para o item? (existe, é do mesmo tipo, e o Led/RGB aceita cor). Devolve o problema, ou "".
  _entCompativel(novo, doms, rgb) {
    const st = this._hass.states[novo];
    if (!st) return `${novo} não existe no Home Assistant.`;
    if (!doms.includes(novo.split(".")[0])) return `Este item aceita ${doms.join(", ")}; ${novo} é de outro tipo.`;
    const modos = st.attributes?.supported_color_modes || [];
    if (rgb && modos.length && !modos.some((m) => ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(m))) return `${novo} não muda de cor: escolha uma luz RGB.`;
    return "";
  }

  // Troca a entidade de um botão da planta anterior (chave = entidade): lugar, jeito, ícone e aparência vão junto
  _trocarEntidadeItem(velho, novo) {
    if (!novo || novo === velho) return "";
    const ic = this._icons.find((i) => i.entity === velho);
    if (!ic) return "Item não encontrado.";
    const erro = this._entCompativel(novo, this._domsDoItem(ic, velho), ic.kind === "rgb");
    if (erro) return erro;
    if (this._icons.some((i) => i !== ic && i.entity === novo) || Object.values(this._lig.luzes).some((g) => g.entity === novo) || this._botoes[novo])
      return `${novo} já está em outro botão da planta.`;
    const troca = (e) => (e === velho ? novo : e);
    this._icons = this._icons.map((i) => i !== ic ? i : { ...i, entity: novo, ...(i.hold ? { hold: troca(i.hold) } : {}), ...(Array.isArray(i.hold_fallback) ? { hold_fallback: i.hold_fallback.map(troca) } : {}) });
    if (this._botoes[velho]) { this._botoes[novo] = this._botoes[velho]; delete this._botoes[velho]; }
    if (this._sel === velho) this._sel = novo;
    return "";
  }

  _campoEnt(luz, chave, rotulo, dominios) {
    return this._campoBusca(`data-a="lig" data-l="${this._e(luz)}" data-c="${chave}"`, this._lig.luzes[luz]?.[chave] || "", rotulo, dominios);
  }

  _buscar(texto, dominios) {
    const q = this._palavras(texto);
    const pot = dominios.includes("potencia"), todos = dominios.includes("*"); // potência (W / kW); * = qualquer entidade
    const lista = (this._ents || []).filter((e) => pot
      ? e.dominio === "sensor" && ["W", "kW"].includes(this._hass.states[e.id]?.attributes?.unit_of_measurement)
      : todos || dominios.includes(e.dominio));
    if (!q.length) return lista.slice(0, 40);
    return lista.filter((e) => q.every((w) => e.busca.includes(w))).slice(0, 40);
  }

  _ligarBuscas() {
    this.shadowRoot.querySelectorAll("input[data-pick]").forEach((inp) => {
      const caixa = inp.nextElementSibling, doms = inp.dataset.pick.split(",");
      let sel = -1;
      const mostrar = () => {
        const r = this._buscar(inp.value, doms);
        sel = -1;
        caixa.innerHTML = r.length ? r.map((e, k) => `<button type="button" data-i="${k}" data-id="${this._e(e.id)}"><b>${this._e(e.nome)}</b>
          <small>${this._e(e.id)}${e.area ? ` · ${this._e(e.area)}` : ""}</small></button>`).join("") : `<div class="pick-v">Nada encontrado</div>`;
        caixa.hidden = false;
      };
      const escolher = (id) => { inp.value = id; caixa.hidden = true; inp.dispatchEvent(new Event("change")); };
      inp.addEventListener("focus", mostrar);
      inp.addEventListener("input", mostrar);
      inp.addEventListener("blur", () => setTimeout(() => { caixa.hidden = true; }, 180));
      inp.addEventListener("keydown", (ev) => {
        const bts = [...caixa.querySelectorAll("button")];
        if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
          ev.preventDefault();
          sel = Math.max(0, Math.min(bts.length - 1, sel + (ev.key === "ArrowDown" ? 1 : -1)));
          bts.forEach((b, k) => b.classList.toggle("on", k === sel));
          bts[sel]?.scrollIntoView({ block: "nearest" });
        } else if (ev.key === "Enter" && bts[sel]) { ev.preventDefault(); escolher(bts[sel].dataset.id); }
        else if (ev.key === "Escape") caixa.hidden = true;
      });
      caixa.addEventListener("mousedown", (ev) => { const b = ev.target.closest("button"); if (b) { ev.preventDefault(); escolher(b.dataset.id); } });
    });
  }

  _pastaImagens() { return `/co_house/arquivos/${this._casa}/imagens/`; }

  async _carregarSeletorIcones() {
    if (customElements.get("ha-icon-picker") || this._tentouPicker) return;
    this._tentouPicker = true;
    try {
      const h = await window.loadCardHelpers?.();
      const c = h && await h.createCardElement({ type: "button", entity: "sun.sun" });
      if (c?.constructor?.getConfigElement) await c.constructor.getConfigElement();
      await Promise.race([customElements.whenDefined("ha-icon-picker"), new Promise((r) => setTimeout(r, 3000))]);
    } catch (e) { /* sem o seletor do HA: fica o campo de texto */ }
    if (customElements.get("ha-icon-picker")) this._render();
  }

  // Ligações prontas para gerar/salvar (as opções desligadas tiram a entidade extra só ao salvar)
  _ligLimpa(paraSalvar) {
    const tipos = Object.fromEntries(this._luzesDaPlanta().map((l) => [l.nome, l]));
    const luzes = {};
    for (const [n, l] of Object.entries(this._lig?.luzes || {})) {
      if (!tipos[n]) continue; // luz que não está mais nas imagens
      const { origem, ...resto } = l;
      const cor = resto.opcoes?.cor ?? (tipos[n].tipo === "cor" || !!resto.color_entity);
      const energia = resto.opcoes?.energia ?? !!resto.power;
      if (paraSalvar) { if (!cor) delete resto.color_entity; if (!energia) delete resto.power; }
      resto.opcoes = { ...(resto.opcoes || {}), cor, energia };
      if (resto.entity || resto.extra || resto.botao || !paraSalvar) luzes[n] = resto;
    }
    return luzes;
  }

  // A configuração como ficaria com o rascunho (todas as abas). paraSalvar: tira as entidades extras de opções desligadas.
  _cfgTrabalho(paraSalvar) {
    const esc = this._esc || {};
    const vivas = this._imgs ? this._vivasLuz() : null;
    const vale = ([arq]) => !vivas || vivas.has(arq);
    const ents = Object.entries(esc).filter(vale);
    // "Não usar" também é gravado (13/12/2026): sem isso, ao reabrir, a imagem não aparecia na lista salva e o editor
    // sugeria de novo pelo nome do arquivo, ou seja, a escolha anterior "voltava" (e o Excluir definitivamente desfazia).
    const itens = ents.filter(([, e]) => ["acesa", "cor", "mapa", "nao"].includes(e.tipo))
      .map(([arquivo, e]) => e.tipo === "nao" ? { arquivo, tipo: "nao", ...(e.luz ? { luz: String(e.luz).trim() } : {}), ...(e.rgb ? { rgb: true } : {}), ...(e.rgb && e.rgb_foto ? { rgb_foto: true } : {}) }
        : { arquivo, tipo: e.tipo, luz: (e.luz || this._nomeDoArquivo(arquivo, true)).trim(), ...(e.tipo === "cor" ? { cor: e.cor || "" } : {}), ...(e.rgb && e.tipo !== "mapa" ? { rgb: true } : {}), ...(e.rgb_foto && (e.rgb || e.tipo === "mapa") ? { rgb_foto: true } : {}) });
    const salvo = this._cfg?.imagens || {};
    const base = this._esc ? ents.find(([, e]) => e.tipo === "base")?.[0] : salvo.base;
    const cima = this._esc ? ents.find(([, e]) => e.tipo === "cima")?.[0] : salvo.cima;
    const { cima: _c, base: _b, ...outros } = salvo;
    let sh3d = this._sh();
    // decoração (1.0.6): o móvel das peças escolhidas fica marcado (o card só o mostra com a decoração ligada)
    if (sh3d?.pecas?.length && Array.isArray(sh3d.moveis)) {
      const dec = new Set(this._decPecas());
      sh3d = { ...sh3d, moveis: sh3d.moveis.map((m) => { const { natal: _x, ...r } = m; return m.un ? (dec.has(m.un) ? { ...r, natal: true } : r) : m; }) };
    }
    if (sh3d) { // cortinas e persianas: um lugar só (cortinas = nome do piloto)
      const { cortinas: _ct, cortinas_pecas: _cp, aberturas: ab0, brilhos: br0, ...r } = sh3d, ab = this._abs || ab0 || _ct, br = this._brs || br0;
      sh3d = { ...r, ...(r.portas?.some((p) => p.partes) ? { portas: r.portas.map(({ partes: _pt, ...p }) => p) } : {}), ...(ab?.length ? { aberturas: ab } : {}), ...(br?.length ? { brilhos: br } : {}) };
    }
    const { natal_gerados: _ng, natal_pecas: _np, ...gerados } = this._gerados || {}, natal = this._natalSalvar();
    // foto de outra câmera fica guardada, mas não acende: uma casa apareceria por cima da outra
    const k = CoHouseSh3d.chaveCam(sh3d?.camera), cams = k && this._imgs ? Object.fromEntries([...this._imgs, ...(this._imgsNatal || [])].filter((i) => !/^(mascara_|render_robo vista de cima)/i.test(i.arquivo)).map((i) => [i.arquivo, this._camDaFoto(i)])) : outros.cams;
    if (natal?.trocas && cams && k) natal.trocas = Object.fromEntries(Object.entries(natal.trocas).filter(([, a]) => !cams[a] || cams[a] === k));
    const { natal: _n, ...outros2 } = outros;
    return { ...this._cfg, ...(sh3d ? { sh3d } : {}), imagens: { ...outros2, ...gerados, ...(base ? { base } : {}), ...(cima ? { cima } : {}), itens, ...(cams ? { cams } : {}), ...(natal ? { natal } : {}) },
      ligacoes: { ...(this._cfg?.ligacoes || {}), luzes: this._ligLimpa(paraSalvar), comodos: this._lig?.comodos || {} }, icons: this._icons || [] };
  }

  _iniciarTrabalho() {
    const cfg = this._cfg || {};
    // configuração antiga ou incompleta: cada parte com o tipo certo (o que não dá para usar é ignorado, não trava o editor)
    const copia = (v) => JSON.parse(JSON.stringify(v));
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? copia(v) : {});
    const lista = (v) => (Array.isArray(v) ? copia(v).filter((x) => x && typeof x === "object") : []);
    this._botoes = this._botoes || obj(cfg.botoes);
    this._abs = this._abs || lista(cfg.sh3d?.aberturas || cfg.sh3d?.cortinas);
    this._brs = this._brs || lista(cfg.sh3d?.brilhos);
    if (this._camItens === undefined) this._camItens = cfg.sh3d?.camera ? (({ x, y, z, yaw, pitch, fov }) => ({ x, y, z, yaw, pitch, fov }))(cfg.sh3d.camera) : null;
    this._icons = this._icons || lista(cfg.icons);
    if (!this._meds) {
      const ids = new Set();
      this._meds = lista(cfg.medidores).map((m, i) => { // indicador sem número (ou repetido) ganha um: o painel seleciona por ele
        if (m.id == null || ids.has(String(m.id))) m.id = Date.now() + i;
        ids.add(String(m.id));
        return { x: 50, y: 50, ...m, x: Number.isFinite(Number(m.x)) ? Number(m.x) : 50, y: Number.isFinite(Number(m.y)) ? Number(m.y) : 50 };
      });
    }
    if (this._rb === undefined) {
      const r = cfg.robo && typeof cfg.robo === "object" && typeof cfg.robo.entidade === "string" && cfg.robo.entidade ? copia(cfg.robo) : null;
      this._rb = r ? { ...r, calib: Array.isArray(r.calib) && r.calib.length ? r.calib : this._rbPadraoCalib(), areas: lista(r.areas),
        x: Number.isFinite(Number(r.x)) ? Number(r.x) : 50, y: Number.isFinite(Number(r.y)) ? Number(r.y) : 50 } : null;
    }
    if (!this._extras) {
      const num = (v, p) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : p);
      const def = (k, x, y) => ({ x: num(cfg[k]?.x, x), y: num(cfg[k]?.y, y), escala: Number(cfg[k]?.escala) || 1 });
      this._extras = {
        saudacao: { mostrar: cfg.mostrar_saudacao !== false, ...def("saudacao_pos", cfg.greeting_left ?? 14.5, cfg.greeting_top ?? 14), op: obj(cfg.saudacao_opcoes) },
        luzes: { mostrar: cfg.mostrar_luzes !== false, ...def("luzes_pos", 50, 92), op: obj(cfg.luzes_opcoes) },
        celular: { virar: cfg.portrait_warning === true }, // olhinho › No celular (13/12/2026; preencher a tela virou padrão em 14/12)
        visual: { resumo: ["livre", "ilha"].includes(cfg.resumo) ? cfg.resumo : "cantos" }, // padrão: cantos (o visual aprovado); "livre" = posição livre de antes
      };
    }
    if (this._ladoW === undefined) {
      let w = 360;
      try { w = Number(localStorage.getItem("co_house_lado_w")) || 360; } catch (e) { /* sem armazenamento: padrão */ }
      this._ladoW = Math.min(760, Math.max(320, w));
    }
  }

  // Sem Sweet Home: o botão vai para a parte que clareia na imagem acesa (comparada com a planta apagada)
  async _autoPosicionar(lista) {
    this._autoPos = this._autoPos || {};
    const tentou = (this._autoTentou = this._autoTentou || new Set());
    const faltam = lista.filter((b) => b.origem === "fileira (arraste)" && b.luz && !tentou.has(b.luz));
    if (!faltam.length || this._autoRodando) return;
    // a rodada vale só para o rascunho em que começou: reabrir/descartar no meio (ela espera as imagens) a encerra
    this._autoRodando = tentou;
    const valendo = () => this._autoTentou === tentou;
    const W = 320, H = 160;
    const ler = (arq) => new Promise((ok) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement("canvas"); c.width = W; c.height = H;
        const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H);
        try { ok(g.getImageData(0, 0, W, H).data); } catch (e) { ok(null); }
      };
      im.onerror = () => ok(null);
      im.src = this._urlImg(arq);
    });
    const baseArq = this._fundoVelho() ? "" : this._baseArq();
    const base = baseArq ? await ler(baseArq) : null;
    let achou = false;
    for (const b of faltam) {
      if (!valendo()) break;
      tentou.add(b.luz);
      const arq = Object.entries(this._esc || {}).find(([, e]) => ["acesa", "cor", "mapa"].includes(e.tipo) && (e.luz || "").trim() === b.luz)?.[0];
      const px = base && arq ? await ler(arq) : null;
      if (!valendo()) break;
      if (!px) continue;
      const d = new Float32Array(W * H);
      let max = 0;
      for (let i = 0; i < W * H; i++) {
        const k = i * 4, y = (a) => 0.2126 * a[k] + 0.7152 * a[k + 1] + 0.0722 * a[k + 2];
        d[i] = Math.max(0, y(px) - y(base));
        if (d[i] > max) max = d[i];
      }
      if (max < 12) continue; // imagem quase igual à apagada
      let s = 0, sx = 0, sy = 0;
      for (let i = 0; i < W * H; i++) if (d[i] >= max * 0.5) { s += d[i]; sx += d[i] * (i % W); sy += d[i] * Math.floor(i / W); }
      if (!s) continue;
      this._autoPos[b.luz] = [Math.round((sx / s / W) * 10000) / 100, Math.round((sy / s / H) * 10000) / 100];
      achou = true;
    }
    if (this._autoRodando === tentou) this._autoRodando = false;
    if (valendo() && achou && this._passo === 3 && this._modo === "editar") this._render();
  }

  _etapaPlanta() {
    this._carregarSeletorIcones();
    const carregando = (t) => `<p class="nota">${t}</p>`;
    if (!this._imgs || !this._lig) return carregando("Carregando…");
    const baseArq = this._baseArq();
    const velho = this._fundoVelho();
    if (!baseArq && !velho) return `<div class="corpo"><div class="trab"><div class="centro1">
        <div class="solta grande" role="status" style="cursor:default"><ha-icon icon="mdi:floor-plan"></ha-icon>
          <strong>A planta aparece aqui</strong><span>Falta a imagem da casa com as luzes apagadas (o fundo). Envie as imagens na aba Imagens e, na que tem tudo apagado, toque em Usar como fundo.</span></div>
        <button class="bt" data-a="passo" data-p="2">Ir para Imagens</button>
      </div></div></div>`;
    if (!this._ents) { this._indiceEntidades(); return carregando("Carregando as entidades…"); }
    const base = velho ? this._urlBase() : this._urlImg(baseArq);
    if (!this._baseWH || this._baseDe !== base) {
      this._medirBase().then((wh) => { if (!wh) { this._baseDe = base; this._baseWH = [2560, 1280]; } this._render(); });
      return carregando("Carregando a planta…");
    }
    this._iniciarTrabalho();
    const g = CoHouseGerar.planta(this._cfgTrabalho(), this._pastaImagens(), this._baseWH[0], this._baseWH[1], this._botoes, { todas: true, sugestoes: this._autoPos || {} });
    this._gerado = g;
    g.lista.forEach((b) => { if (b.nome === b.chave) b.nome = coNome(this._hass.states[b.chave], b.chave); }); // ar, sensor…: nome do HA
    this._autoPosicionar(g.lista);
    const vis = g.lista.filter((b) => !b.oculto && !this._decEsconde(b));
    const marca = (b) => {
      const s = b.chave === this._sel ? " sel" : "", k = this._e(b.chave), nome = this._e(b.nome + (b.semEntidade ? " (sem entidade)" : ""));
      if (b.forma === "retangulo") return `<div class="ar ret${s}${b.semEntidade ? " sem" : ""}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%" title="${nome}" tabindex="0" role="button" aria-label="Área ${nome}: Enter seleciona, setas movem">
        <span class="rot">${this._e(b.nome)}</span>${["a", "b", "c", "d"].map((c) => `<i class="h ${c}" data-canto="${c}"></i>`).join("")}</div>`;
      if (b.forma === "circulo") return `<div class="ar circ${s}${b.semEntidade ? " sem" : ""}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%" title="${nome}" tabindex="0" role="button" aria-label="Área ${nome}: Enter seleciona, setas movem">
        <span class="rot">${this._e(b.nome)}</span><i class="h r" data-canto="r"></i></div>`;
      return `<div class="mk${s}${this._piscando(b.chave) ? " pisca" : ""}${String(b.chave).startsWith("climate.") ? " clima" : ""}${b.aparencia !== "icone" ? " fantasma" : ""}${b.semEntidade ? (b.extra ? " novo" : " sem") : ""}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%" title="${nome}" tabindex="0" role="button" aria-label="Botão ${nome}: Enter seleciona, setas movem">${b.aparencia === "icone" ? `<ha-icon icon="${this._e(b.icon || "mdi:lightbulb")}"></ha-icon>` : ""}</div>`;
    };
    const ex = this._extras;
    const agora = new Date();
    const extra = (k) => {
      const x = ex[k], o = x.op || {};
      if (!x.mostrar) return "";
      let corpo;
      if (k === "saudacao") {
        corpo = this._corpoSaudacao(o);
      } else {
        const lm = this._luzModos(o), tc = String(o.texto_contador || "").trim(), tb = String(o.texto_botao || "").trim();
        corpo = `<span class="linha-l">${[o.contador === false ? "" : `<b>💡 2${lm.mc === "simbolo" ? "" : " " + this._e(lm.mc === "proprio" && tc ? tc : "luzes acesas")}</b>`,
          o.botao === false ? "" : `<b>⏻${lm.mb === "simbolo" ? "" : " " + this._e(lm.mb === "proprio" && tb ? tb : "Desligar todas")}</b>`].filter(Boolean).join("")}</span><small>aparece quando há luz acesa</small>`;
      }
      if (!corpo.replace(/<[^>]*>/g, "").trim() || corpo === `<span class="linha-l"></span><small>aparece quando há luz acesa</small>`) corpo = `<small>(nada para mostrar)</small>`;
      return `<div class="mk-ex${this._sel === `ex:${k}` ? " sel" : ""}${k === "saudacao" && o.fundo === false ? " sem-fundo" : ""}" data-extra="${k}" style="left:${x.x}%;top:${x.y}%;--e:${x.escala || 1}" title="Clique para editar; arraste para mover; o canto amarelo muda o tamanho" tabindex="0" role="button" aria-label="${k === "saudacao" ? "Saudação" : "Luzes acesas"}: Enter seleciona, setas movem">${corpo}<i class="h d" data-canto="esc"></i></div>`;
    };
    const kw = (m) => {
      const pv = this._previaIndicador(m);
      return `<div class="kw${this._piscando(`med:${m.id}`) ? " pisca" : ""}${m.fundo ? " fundo" : ""}${this._sel === `med:${m.id}` ? " sel" : ""}${m.sensor ? "" : " sem"}${pv.estado ? " kw-estado" : ""}${m.pulsar ? " pulsa" : ""}${pv.ativo ? "" : " inativo"}" data-med="${this._e(m.id)}" style="left:${m.x}%;top:${m.y}%;transform:translate(-50%,-50%)${m.angulo ? ` rotate(${m.angulo}deg)` : ""};--e:${m.escala || 1}" title="${this._e(m.nome || "Indicador")}${pv.ativo ? "" : " (agora escondido)"}: arraste; o canto amarelo muda o tamanho; a bolinha verde gira" tabindex="0" role="button" aria-label="Indicador ${this._e(m.nome || this._hass.states[m.sensor]?.attributes?.friendly_name || m.sensor || "")}: Enter seleciona, setas movem">${pv.emoji ? `<span class="emo">${this._e(pv.emoji)}</span>` : `<ha-icon icon="${this._e(pv.icone)}"></ha-icon>`}${pv.txt ? `<span>${this._e(pv.txt)}</span>` : ""}<i class="h d" data-canto="esc"></i><i class="h gira" data-canto="girar"></i></div>`;
    };
    if (this._sel !== this._selVisto) { this._selVisto = this._sel; this._itemMenu = false; if (this._sel) this._inspFechado = false; } // escolher um item abre o painel
    const z = this._zoomP || 1, [W, H] = this._baseWH, nb = vis.length, nm = this._meds.length;
    const robo = this._sel === "robo" && this._rbAjustaBase;
    const livre = (this._extras?.visual?.resumo || "cantos") === "livre"; // visual aprovado: saudação e luzes ficam nas bordas do card, não na planta
    const leg = (c, b, t) => `<span style="--c:${c}${b ? `;--b:${b}` : ""}">${t}</span>`;
    return `<div class="corpo${this._inspFechado ? " fechado" : ""}" style="--insp:${this._ladoW}px">
      <div class="trab">
        <div class="palco-w">
          <div class="palco-rol${z > 1 ? " com-zoom" : ""}"><div class="palco${livre ? "" : " com-faixa"}" style="--r:${W / H};--z:${z}">${livre ? "" : this._faixaPrevia()}
            ${robo ? this._rbCimaHtml() + `<div hidden>` : ""}<div class="p4${this._marcando != null ? " marcando" : ""}${this._sel === "robo" && this._rb && !this._rbVerTodos ? " so-robo" : ""}" style="aspect-ratio:${W} / ${H}">
              <img src="${this._e(base)}" alt="">${vis.map(marca).join("")}${livre ? extra("saudacao") + extra("luzes") : ""}${this._meds.filter((m) => (livre || m.onde === "lugar") && !this._decMedEsconde(m)).map(kw).join("")}${this._rbOculto() ? "" : this._rbHtml()}${this._rotulosHtml()}</div>${robo ? "</div>" : ""}
          </div></div>
          ${livre ? "" : this._faixaPrevia(true)}<div class="fl ferr">${this._menuAddHtml()}<span class="sep" style="margin:4px 2px"></span><button class="ib" data-a="menu-olho" title="Mostrar e esconder" aria-haspopup="menu" aria-expanded="${this._menuFl === "menu-olho"}"><ha-icon icon="mdi:eye-outline"></ha-icon></button><button class="ib" data-a="menu-leg" title="Legenda e atalhos" aria-haspopup="menu" aria-expanded="${this._menuFl === "menu-leg"}"><ha-icon icon="mdi:help-circle-outline"></ha-icon></button></div>
          ${this._menuFl === "menu-olho" ? `<div class="menu menu-fl" role="menu" style="left:min(118px, calc(100cqw - 310px))"><div class="t">Mostrar na planta</div>${[["saudacao", "Saudação"], ["luzes", "Luzes acesas"]].filter(([k]) => ex[k]).map(([k, t]) => `<button class="mi" role="menuitemcheckbox" aria-checked="${!!ex[k].mostrar}" data-a="olho-ex" data-x="${k}"><ha-icon icon="mdi:${ex[k].mostrar ? "checkbox-marked" : "checkbox-blank-outline"}"></ha-icon><span><b>${t}</b></span></button>`).join("")}
            ${this._rbCam() && this._sh()?.comodos?.length ? `<button class="mi" role="menuitemcheckbox" aria-checked="${!!this._rotulos}" data-a="olho-rot"><ha-icon icon="mdi:${this._rotulos ? "checkbox-marked" : "checkbox-blank-outline"}"></ha-icon><span><b>Rótulos dos cômodos</b><small>nomes do projeto · só nesta tela do editor</small></span></button>` : ""}
            ${this._rb ? `<button class="mi" role="menuitemcheckbox" aria-checked="${!this._rbOculto()}" data-a="olho-robo"><ha-icon icon="mdi:${this._rbOculto() ? "checkbox-blank-outline" : "checkbox-marked"}"></ha-icon><span><b>Robô</b><small>na planta; a configuração fica guardada</small></span></button>` : ""}
            ${ex.celular ? `<hr><div class="t">No celular</div>${[["virar", "Pedir para virar o celular", "em pé, mostra o desenho pedindo para deitar o telefone"]].map(([k, t, d]) => `<button class="mi" role="menuitemcheckbox" aria-checked="${!!ex.celular[k]}" data-a="olho-cel" data-x="${k}"><ha-icon icon="mdi:${ex.celular[k] ? "checkbox-marked" : "checkbox-blank-outline"}"></ha-icon><span><b>${t}</b><small>${d}</small></span></button>`).join("")}` : ""}
            ${g.lista.some((b) => b.oculto) ? `<hr><button class="mi" data-a="ver-excl"><ha-icon icon="mdi:delete-restore"></ha-icon><span><b>Botões excluídos</b><small>${g.lista.filter((b) => b.oculto).length} guardados, caso queira recuperar</small></span></button>` : ""}</div>`
          : this._menuFl === "menu-leg" ? `<div class="menu menu-fl" style="left:min(156px, calc(100cqw - 310px))"><div class="t">Legenda</div>${[["#03a9f4", "botão"], ["#009688", "ar-condicionado"], ["#2e7d32", "robô"], ["#e53935", "sem entidade"], ["#ffa600", "novo, ainda não salvo"], ["transparent", "invisível (contorno pontilhado)"]]
            .map(([c, t]) => `<div class="mi"><i style="width:12px;height:12px;border-radius:50%;background:${c};border:1px dashed #aaa;margin-top:3px;flex:none"></i><span>${t}</span></div>`).join("")}<hr><div class="mi"><span><small>Arrastar move · setas: ajuste fino · Shift+setas: passo maior · Esc: soltar · Ctrl+Z / Ctrl+Y · Ctrl+S salva</small></span></div></div>` : ""}
          <div class="fl zoomb" role="group" aria-label="Zoom da planta">
            <button class="ib" data-a="zoom-p" data-v="-1" ${z <= 1 ? "disabled" : ""} title="Diminuir" aria-label="Diminuir"><ha-icon icon="mdi:minus"></ha-icon></button>
            <span class="zoom-v">${Math.round(z * 100)}%</span>
            <button class="ib" data-a="zoom-p" data-v="1" ${z >= 3 ? "disabled" : ""} title="Aumentar" aria-label="Aumentar"><ha-icon icon="mdi:plus"></ha-icon></button>
            <button class="ib" data-a="zoom-p" data-v="0" ${z === 1 ? "disabled" : ""} title="Caber na tela" aria-label="Caber na tela"><ha-icon icon="mdi:fit-to-screen-outline"></ha-icon></button>
          </div>
          ${this._inspFechado ? `<button class="ib fl abre-insp" data-a="insp" title="Mostrar o painel" aria-label="Mostrar o painel"><ha-icon icon="mdi:dock-right"></ha-icon></button>` : ""}
        </div>
        <div class="status">${this._sel === "ex:visual" ? `<span><b>Visual do card</b> · vale para a casa toda; não fica num lugar da planta</span>`
            : this._sel ? `<span><b>${this._e(this._nomeSel())}</b>${String(this._sel).startsWith("ab:") ? "" : " · arraste para mover · setas: ajuste fino"} · Esc: soltar</span>` : `<span><b>Toque</b> num item para configurar · <b>arraste</b> para mover</span>`}
          <span class="leg" aria-label="Legenda">${[vis.some((b) => !b.semEntidade && !String(b.chave).startsWith("climate.") && b.aparencia === "icone") && leg("#03a9f4", "", "botão"),
            vis.some((b) => String(b.chave).startsWith("climate.")) && leg("#009688", "", "ar"), this._rb && !this._rbOculto() && leg("#2e7d32", "", "robô"),
            vis.some((b) => b.semEntidade) && leg("#e53935", "", "sem entidade"), vis.some((b) => b.aparencia !== "icone") && leg("transparent", "1px dashed #aaa", "invisível")].filter(Boolean).join("")}</span></div>
      </div>
      ${this._inspetor()}
    </div>`;
  }

  // Painel da direita: abas Itens | Propriedades (o que está escolhido); a borda alarga, o botão recolhe
  _inspetor() {
    const html = this._lado(), itens = html.trimStart().startsWith('<aside class="lado itens"');
    return `<div class="insp"><i class="lado-borda" title="Arraste para alargar" aria-hidden="true"></i>
      <div class="so-cel alca" aria-hidden="true"></div><div class="itabs" role="tablist">
        <button class="itab${itens ? " on" : ""}" role="tab" aria-selected="${itens}" data-a="sel" data-k="">Itens <small style="color:var(--secondary-text-color)">${(this._gerado?.lista || []).filter((b) => !b.oculto).length + this._meds.length + (this._abs || []).length + (this._rb ? 1 : 0) + 3}</small></button>
        <button class="itab${itens ? "" : " on"}" role="tab" aria-selected="${!itens}" ${itens ? 'disabled title="Escolha um item na planta ou na lista"' : ""}>Propriedades</button>
        <button class="ib" data-a="insp" title="Recolher o painel" aria-label="Recolher o painel"><ha-icon icon="mdi:dock-right"></ha-icon></button>
      </div>
      <div class="irol">${html}</div></div>`;
  }

  // Menu "+ Adicionar": tudo o que pode entrar na planta (tipos novos de aparelho entram aqui)
  _menuAddHtml() {
    const ex = this._extras || {};
    const it = (a, icone, rot, sub, extra = "") => `<button class="mi" role="menuitem" data-a="${a}" ${extra}><ha-icon icon="${icone}"></ha-icon><span><b>${rot}</b><small>${sub}</small></span></button>`;
    const itens = [
      it("novo-botao", "mdi:gesture-tap-button", "Botão", "luz ou aparelho que liga e desliga"),
      it("novo-med", "mdi:flash", "Indicador", "consumo (W) ou sensor (presença, porta…)"),
      this._sh()?.camera && this._sh()?.portas?.length ? it("sel", "mdi:curtains", "Cortina ou persiana", "abre e fecha na planta, com ou sem motor", 'data-k="ab:+"') : "",
      this._sh()?.camera && this._sh()?.portas?.length ? it("sel", "mdi:door-open", "Porta, janela ou portão", "a folha se move na planta, por sensor ou motor", 'data-k="ab:+r"') : "",
      this._sh()?.camera ? it("sel", "mdi:creation", "Brilho de aparelho", "ar, tomada ou aparelho ligado brilha na planta", 'data-k="br:+"') : "",
      this._rb ? "" : it("novo-robo", "mdi:robot-vacuum", "Robô aspirador", "situação, limpar cômodo e área"),
      ex.saudacao && !ex.saudacao.mostrar ? it("ex-mostrar", "mdi:weather-sunny", "Saudação", "bom dia, hora e data", 'data-x="saudacao"') : "",
      ex.luzes && !ex.luzes.mostrar ? it("ex-mostrar", "mdi:lightbulb-group", "Luzes acesas", "contador e \"Desligar todas\"", 'data-x="luzes"') : "",
    ].join("");
    return `<button class="bt" data-a="menu-add" aria-haspopup="menu" aria-expanded="${!!this._menuAdd}"><ha-icon icon="mdi:plus"></ha-icon>Adicionar</button>
      ${this._menuAdd ? `<div class="menu" role="menu">${itens}</div>` : ""}`;
  }

  // Luzes de um botão (13/12/2026): a do botão e as das imagens que acendem com outra entidade. Ligadas pelo campo
  // "botao" da ligação (jeito novo) ou, nas plantas antigas, pelo toque longo do ícone (hold): tecla + lâmpadas RGB.
  _grupoLuzes(b) {
    if (!b?.luz) return [];
    const L = this._lig?.luzes || {}, ic = (this._icons || []).find((x) => x.entity === b.chave) || {};
    const segura = new Set([ic.hold, ...(Array.isArray(ic.hold_fallback) ? ic.hold_fallback : [])].filter(Boolean));
    const nomes = new Set(this._luzesDaPlanta().map((l) => l.nome)), minha = L[b.luz]?.entity;
    const subs = Object.entries(L).filter(([n, g]) => n !== b.luz && nomes.has(n)
      && (g?.botao === b.luz || (!g?.botao && g?.entity && g.entity !== minha && segura.has(g.entity)))).map(([n]) => n);
    return [b.luz, ...subs];
  }

  // O que uma entidade faz de verdade (pelos atributos do HA, não pelo nome): cor, temperatura, brilho e, se for grupo
  // de luzes, os membros.
  _capEnt(eid) {
    const st = this._hass?.states || {}, modos = new Set(), membros = [];
    const junta = (e, n = 0) => { const a = st[e]?.attributes || {}; (a.supported_color_modes || []).forEach((m) => modos.add(m));
      if (n < 2 && Array.isArray(a.entity_id)) a.entity_id.forEach((m) => { if (!n) membros.push(m); junta(m, n + 1); }); };
    if (eid) junta(eid);
    const cor = [...modos].some((m) => ["hs", "rgb", "rgbw", "rgbww", "xy"].includes(m)), temperatura = modos.has("color_temp");
    const brilho = cor || temperatura || modos.has("brightness") || modos.has("white");
    const rotulo = !eid ? "" : !st[eid] ? "não existe no HA" : [membros.length ? `grupo de ${membros.length}` : "", cor ? "cor" : "", temperatura ? "temperatura" : "",
      !cor && !temperatura && brilho ? "brilho" : "", !brilho ? "liga e desliga" : ""].filter(Boolean).join(" · ");
    return { cor, temperatura, brilho, membros, rotulo };
  }


  // Qual entidade o "segurar" abre: a escolhida no editor (botoes[chave].hold), senão a do ícone salvo, senão a 1ª
  // lâmpada das imagens com outra entidade ("" = os detalhes da entidade do botão). Igual ao gerador.
  _segurarDe(b, outras) {
    const bt = this._botoes?.[b.chave];
    if (bt && "hold" in bt) return bt.hold || "";
    const ic = (this._icons || []).find((x) => x.entity === b.chave);
    if (ic?.hold) return ic.hold;
    return outras[0] || "";
  }

  // Painel sem seleção: os itens da planta (o que falta, a lista de tudo e os excluídos)
  // O que a luz de um botão faz de verdade, pelas entidades (13/12/2026; não pelo nome "Led"): a entidade do botão, a
  // da luz, a que o toque longo abre e as de reserva; grupo de luzes conta pelos membros. A entidade de energia (relé)
  // não conta: ela só liga a lâmpada. Seletor de cor (input_select) = imagens de cor fixa.
  _capacidadeLuz(b) {
    const st = this._hass?.states || {};
    const lig = (b?.luz && this._lig?.luzes?.[b.luz]) || {};
    const ic = (this._icons || []).find((x) => x.entity === b?.chave) || {};
    const doGrupo = this._grupoLuzes?.(b).map((n) => this._lig?.luzes?.[n]?.entity) || [];
    const ents = [...new Set([b?.chave, lig.entity, ic.hold, ...(Array.isArray(ic.hold_fallback) ? ic.hold_fallback : []), ...(Array.isArray(lig.fallback) ? lig.fallback : []), ...doGrupo]
      .filter((e) => typeof e === "string" && e.startsWith("light.")))];
    const modos = new Set();
    const junta = (e, n = 0) => { const a = st[e]?.attributes || {}; (a.supported_color_modes || []).forEach((m) => modos.add(m));
      if (n < 2 && Array.isArray(a.entity_id)) a.entity_id.forEach((m) => junta(m, n + 1)); }; // grupo de luzes: os membros também
    ents.forEach((e) => junta(e));
    const temMapa = this._luzesDaPlanta?.().find((x) => x.nome === b?.luz)?.tipo === "rgb";
    if ([...modos].some((m) => ["hs", "rgb", "rgbw", "rgbww", "xy"].includes(m))) return { tipo: "rgb", rotulo: "cor RGB" };
    if (lig.color_entity && lig.opcoes?.cor !== false) return { tipo: "seletor", rotulo: "cores fixas" };
    if (modos.has("color_temp")) return { tipo: "temperatura", rotulo: "temperatura de cor" };
    if (modos.has("brightness") || modos.has("white")) return { tipo: "brilho", rotulo: "com brilho" };
    return { tipo: "simples", rotulo: temMapa ? "liga e desliga (sem cor: confira a entidade)" : "" };
  }

  _normBusca(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR"); }

  // Filtra a lista de Itens pela busca guardada (nome, entidade, nome no HA, grupo, tipo e cômodo; sem acento e sem
  // diferença de maiúsculas). Só esconde linhas: nada da planta muda e a seleção continua.
  _filtrarItens() {
    const lado = this.shadowRoot.querySelector(".lado.itens");
    if (!lado) return;
    const q = this._normBusca(this._buscaIt || "").split(/\s+/).filter(Boolean);
    let cab = null, n = 0, total = 0;
    const fecha = () => { if (!cab) return; cab.hidden = !n; const c = cab.querySelector("span:last-child"); if (c) c.textContent = q.length ? `${n} de ${cab.dataset.n}` : cab.dataset.n; };
    lado.querySelectorAll(":scope > .grp, :scope > .it").forEach((x) => {
      if (x.classList.contains("grp")) { fecha(); cab = x; n = 0; return; }
      const alvo = x.dataset.busca || this._normBusca(x.textContent);
      x.hidden = q.length > 0 && !q.every((w) => alvo.includes(w));
      if (!x.hidden) { n++; total++; }
    });
    fecha();
    const vazio = lado.querySelector(".busca-vazia");
    if (vazio) { vazio.hidden = !q.length || total > 0; vazio.querySelector("b").textContent = this._buscaIt || ""; }
    const limpar = lado.querySelector(".busca-limpar");
    if (limpar) limpar.hidden = !q.length;
  }

  _ladoItens(borda) {
    const g = this._gerado, vis = g.lista.filter((b) => !b.oculto && !this._decEsconde(b)), ocultos = g.lista.filter((b) => b.oculto && !this._decEsconde(b));
    const it = (k, icone, nome, sub, at = false, dica = "", grupo = "") => `<button class="it${this._sel === k ? " on" : ""}" data-a="sel" data-k="${this._e(k)}" data-busca="${this._e(this._normBusca([nome, sub, k, this._hass.states[k]?.attributes?.friendly_name, grupo, at ? "precisa de atencao" : "", comodo(this._gerado.lista.find((x) => x.chave === k))].filter(Boolean).join(" ")))}"${dica ? ` title="${this._e(dica)}" aria-label="${this._e(`${nome}: ${dica}`)}"` : ""}><ha-icon icon="${icone}"></ha-icon><span>${this._e(nome)}</span>${sub ? `<small${at ? ' style="color:var(--co-aviso-texto)"' : ""}>${this._e(sub)}</small>` : ""}</button>`;
    const grp = (t, l, cl = "") => l.length ? `<div class="grp${cl ? ` ${cl}` : ""}" data-n="${l.length}"><span>${t}</span><span>${l.length}</span></div>${l.join("")}` : "";
    const existe = (e) => !!this._hass.states[e];
    const sumiu = (b) => !b.semEntidade && String(b.chave).includes(".") && !String(b.chave).startsWith("luz:") && !existe(b.chave);
    const sumidas = this._imgsSumidas || [];
    const ord = (a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR");
    const comodo = (b) => (b && this._comodoDe?.(b)) || "";
    const atencao = [...vis.filter((b) => b.semEntidade).map((b) => it(b.chave, "mdi:alert-circle-outline", b.nome, "sem entidade", true)),
      ...vis.filter(sumiu).map((b) => it(b.chave, "mdi:alert-circle-outline", b.nome, "não existe no HA", true, `${b.chave} não existe mais no Home Assistant: escolha outra`)),
      ...vis.filter((b) => !b.semEntidade && !sumiu(b) && b.luz && !b.imagens && !this._grupoLuzes(b).slice(1).length).map((b) => it(b.chave, "mdi:alert-circle-outline", b.nome, "sem imagem", true)),
      // Mapa de luz RGB ligado a uma entidade que não informa cor (relé, luz só de brilho): a planta pinta de branco
      ...vis.filter((b) => !b.semEntidade && !sumiu(b) && b.luz && this._grupoLuzes(b).some((n) => this._mapaSemCor(n))).map((b) => it(b.chave, "mdi:alert-circle-outline", b.nome, "imagem RGB sem cor", true, this._grupoLuzes(b).map((n) => this._mapaSemCor(n)).find(Boolean))),
      ...vis.filter((b) => !b.semEntidade && b.luz && this._grupoLuzes(b).slice(1).some((n) => !this._lig.luzes[n]?.entity)).map((b) => it(b.chave, "mdi:alert-circle-outline", b.nome, "falta o controle RGB", true, "Este botão tem imagem RGB, mas falta escolher a lâmpada ou o grupo que dá a cor.")),
      ...this._meds.filter((m) => !m.sensor || !existe(m.sensor)).map((m) => it(`med:${m.id}`, "mdi:alert-circle-outline", m.nome || m.sensor || "Indicador", m.sensor ? "não existe no HA" : "sem entidade", true, m.sensor ? `${m.sensor} não existe mais no Home Assistant` : "")),
      ...(this._rb?.entidade && !existe(this._rb.entidade) ? [it("robo", "mdi:alert-circle-outline", "Robô aspirador", "não existe no HA", true, `${this._rb.entidade} não existe mais no Home Assistant`)] : []),
      ...(sumidas.length ? [`<button class="it" data-a="passo" data-p="2"><ha-icon icon="mdi:image-broken-variant"></ha-icon><span>${sumidas.length === 1 ? "1 imagem sumiu da pasta" : `${sumidas.length} imagens sumiram da pasta`}</span><small style="color:var(--co-aviso-texto)">ver em Imagens</small></button>`] : [])];
    const ok = vis.filter((b) => !b.semEntidade && !sumiu(b));
    // grupo pela capacidade de verdade das entidades (não pelo nome): "Luzes com cor" = cor RGB ou seletor de cor fixa
    const capac = (b) => this._capacidadeLuz(b);
    const tipo = (b) => { const d = String(b.chave).split(".")[0]; return d === "climate" ? "ar" : CO_APARELHOS.includes(d) ? "aparelho" : ["rgb", "seletor"].includes(capac(b).tipo) ? "cor" : "luz"; };
    const linha = (b) => { const c = ["ar", "aparelho"].includes(tipo(b)) ? null : capac(b); return it(b.chave, b.icon || (tipo(b) === "ar" ? "mdi:air-conditioner" : tipo(b) === "aparelho" ? CO_ICONE_APARELHO[String(b.chave).split(".")[0]] : tipo(b) === "cor" ? "mdi:palette-outline" : b.forma === "ponto" ? "mdi:lightbulb" : "mdi:vector-square"), b.nome,
      [this._estadoEnt(b.chave) === "indisponível" ? "indisponível" : "", c?.rotulo, comodo(b)].filter(Boolean).join(" · "), this._estadoEnt(b.chave) === "indisponível", "",
      { ar: "ar-condicionado clima", aparelho: "aparelho cortina portao tv som umidificador cena script", cor: "luz luzes com cor rgb led", luz: "luz luzes lampada" }[tipo(b)] + " " + (c?.rotulo || "")); };
    const ex = this._extras || {}, rs = ex.visual?.resumo || "cantos";
    const meds = this._meds.filter((m) => m.sensor && existe(m.sensor) && !this._decMedEsconde(m)).map((m) => it(`med:${m.id}`, m.icone || (m.tipo === "estado" ? "mdi:motion-sensor" : "mdi:flash"), m.nome || this._hass.states[m.sensor]?.attributes?.friendly_name || m.sensor, rs === "livre" || m.onde === "lugar" ? "na casa" : "no resumo", false, "", "indicador indicadores sensor"));
    const extras = [it("ex:visual", "mdi:view-dashboard-outline", "Visual do card", { livre: "posição livre", ilha: "ilha compacta" }[rs] || "faixa no topo"),
      ex.saudacao?.mostrar ? it("ex:saudacao", "mdi:weather-sunny", "Saudação", rs === "livre" ? "posição livre" : rs === "ilha" ? "na ilha" : "na faixa") : "",
      ex.luzes?.mostrar ? it("ex:luzes", "mdi:lightbulb-group", "Luzes acesas", "visível") : "",
      this._rb ? it("robo", "mdi:robot-vacuum", "Robô aspirador", this._rbOculto() ? "escondido na planta" : this._rbCal || (this._rb.calib_chao || []).length >= 2 || (this._rb.calib || []).length >= 2 ? "calibrado" : "falta calibrar") : ""].filter(Boolean);
    const exc = ocultos.map((b) => { const aberto = this._exclMenu === b.chave;
      return `<div class="it it-exc" data-busca="${this._e(this._normBusca([b.nome, b.chave, "excluidos excluido", comodo(b)].join(" ")))}"><ha-icon icon="mdi:delete-outline"></ha-icon><span>${this._e(b.nome)}</span>
        <div class="mais-w"><button class="ib" data-a="exc-menu" data-chave="${this._e(b.chave)}" aria-haspopup="menu" aria-expanded="${aberto}" title="Opções de ${this._e(b.nome)}" aria-label="Opções de ${this._e(b.nome)}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
        ${aberto ? `<div class="menu mais" role="menu"><button class="mi" role="menuitem" data-a="bt-voltar" data-chave="${this._e(b.chave)}"><ha-icon icon="mdi:restore"></ha-icon><span><b>Trazer de volta</b><small>volta para a planta, no mesmo lugar</small></span></button>
          <button class="mi perigo" role="menuitem" data-a="bt-excluir-vez" data-chave="${this._e(b.chave)}"><ha-icon icon="mdi:delete-forever-outline"></ha-icon><span><b>Excluir definitivamente</b><small>tira da configuração; pede confirmação</small></span></button></div>` : ""}</div></div>`; });
    return `<aside class="lado itens" aria-label="Itens da planta">${borda}<label class="busca campo"><ha-icon icon="mdi:magnify"></ha-icon><input class="busca-it" type="search" placeholder="Nome, entidade ou cômodo" aria-label="Procurar item da planta" value="${this._e(this._buscaIt || "")}" style="flex:1;min-width:0;background:none;border:0;color:inherit;font:inherit;outline:0;min-height:0;margin:0;padding:0"><button type="button" class="ib busca-limpar" data-a="busca-limpar" title="Limpar a busca" aria-label="Limpar a busca"${this._buscaIt ? "" : " hidden"}><ha-icon icon="mdi:close"></ha-icon></button></label>
      <p class="dica busca-vazia" role="status" hidden>Nenhum item com “<b></b>”. Procure pelo nome, pela entidade (ex.: light.sala) ou pelo cômodo.</p>
      ${(() => { const av = this._avisoCamera(); return av ? `<div class="sec">${av}</div>` : ""; })()}
      ${grp("Precisa de atenção", atencao)}
      ${grp("Luzes", ok.filter((b) => tipo(b) === "luz").sort(ord).map(linha))}
      ${grp("Luzes com cor", ok.filter((b) => tipo(b) === "cor").sort(ord).map(linha))}
      ${grp("Ar-condicionado", ok.filter((b) => tipo(b) === "ar").sort(ord).map(linha))}
      ${grp("Aparelhos e atalhos", ok.filter((b) => tipo(b) === "aparelho").sort(ord).map(linha))}
      ${[["Cortinas e persianas", false], ["Portas, janelas e portões", true]].map(([t, rig]) => grp(t, (this._abs || []).filter((x) => this._abRig(x) === rig).map((x) => { const falta = x.camadas.find((c) => c.entidade && !existe(c.entidade)); return it(`ab:${x.id}`, this._abIcone(x), x.nome, falta ? "não existe no HA" : x.conferir ? "conferir" : x.camadas.some((c) => c.entidade) ? "com motor ou sensor" : "sem motor", !!(falta || x.conferir), "", rig ? "porta janela portão" : "cortina persiana blackout janela"); }))).join("")}
      ${grp("Brilho dos aparelhos", (this._brs || []).filter((b) => !b.botao).map((b) => it(`br:${b.id}`, this._brIcone(b), b.nome, b.entidade ? (this._hass.states[b.entidade] ? b.entidade : "não existe no HA") : "sem aparelho", !!(b.entidade && !this._hass.states[b.entidade]), "", "brilho ar tomada aparelho")))}
      ${grp("Indicadores", meds)}
      ${grp("Na planta também", extras)}
      ${grp("Excluídos", exc, "grp-excl")}
      ${!vis.length && !this._meds.length ? `<p class="dica" style="padding:0 14px">Use <b>+ Adicionar</b> para pôr botões, indicadores e o robô.</p>` : ""}
    </aside>`;
  }

  // Quadro ao lado: o que está selecionado (botão, medidor) ou a dica
  _lado() {
    const borda0 = "", borda = "";
    if (this._sel === "robo" && this._rb) return this._ladoRobo(borda);
    if (this._sel !== "ab:+") this._abNova = null;
    if (this._sel === "ab:+") return this._ladoAbNova();
    if (this._sel === "br:+") return this._ladoBrNovo();
    if (String(this._sel || "").startsWith("br:")) { const b = (this._brs || []).find((v) => `br:${v.id}` === this._sel); if (b) return this._ladoBr(b); }
    if (this._sel === "ab:+r") return this._ladoRigNova();
    if (String(this._sel || "").startsWith("ab:")) { const x = (this._abs || []).find((v) => `ab:${v.id}` === this._sel); if (x) return this._ladoAb(x); }
    if (String(this._sel || "").startsWith("med:")) {
      const m = this._meds.find((x) => `med:${x.id}` === this._sel);
      if (m) return this._ladoMedidor(m, borda);
    }
    if (this._sel === "ex:visual" && this._extras?.visual) return this._ladoVisual();
    if (String(this._sel || "").startsWith("ex:")) {
      const k = this._sel.slice(3);
      if (this._extras[k]?.mostrar) return this._ladoExtra(k, borda);
    }
    const sel = this._gerado.lista.find((b) => b.chave === this._sel && !b.oculto && !this._decEsconde(b));
    return sel ? this._ladoBotao(sel, borda) : this._ladoItens(borda0);
  }

  // ---------------------------------------------------------------- Cortinas e persianas (27/12/2026)
  // Lugar e tamanho vêm do Sweet Home (peça desenhada ou janela); o desenho que se move é o da biblioteca do Co-House.
  _abRig(x) { const c = this._abM?.MODELOS[x.tipo]?.classe; return !!c && c !== "cortina" && c !== "persiana"; }
  _abIcone(x) { return x.icone || { cortina: "mdi:curtains", janela: "mdi:window-closed-variant", porta: "mdi:door", portao: "mdi:gate" }[this._abM?.MODELOS[x.tipo]?.classe] || "mdi:roller-shade"; }
  // "Ver na planta" é de cada item: mexer em um não abre nem fecha os outros. Porta começa como ela fica na planta
  _abVe(x) { return this._abPos?.[x.id] ?? (this._abRig(x) ? ((x.parada || 0) >= 50 ? 100 : 0) : 40); }
  _abVer(x, v) { this._abPos = { ...(this._abPos || {}), [x.id]: v }; }
  // Janela com persiana integrada (28/12/2026): são duas peças no mesmo vão, a janela e a persiana de enrolar dela, cada
  // uma com o seu aparelho. Devolve a persiana da janela x (null: não tem)
  _abIntegrada(x) {
    const M = this._abM, sh = this._sh();
    if (M.MODELOS[x.tipo]?.classe !== "janela") return null;
    const v = M.vaoDe(sh, x);
    return (v && (this._abs || []).find((o) => o.tipo === "metalica" && M.vaoDe(sh, o) === v)) || null;
  }
  // Uma cortina ou persiana por janela (28/12/2026). A persiana integrada é da própria janela e não conta aqui
  _abPanos(vao) { return vao ? (this._abs || []).filter((o) => !this._abRig(o) && o.tipo !== "metalica" && this._abM.vaoDe(this._sh(), o) === vao) : []; }
  // Mudança feita pela resposta de uma pergunta: entra no Desfazer como as outras
  _abMudar(f) { const antes = this._estadoPlanta(); f(); this._render(); this._empilhar(antes); }
  _abCortinas(x) { return (this._abs || []).filter((o) => o !== x && this._abM.MODELOS[o.tipo]?.classe === "cortina"); }
  // Camadas de x com os tecidos pedidos. O tecido que fica guarda cor e motor; o que troca herda o motor de quem saiu do
  // lugar dele. modelo = cortina de onde vêm a cor e o jeito do tecido
  _abComTecidos(x, quer, modelo = null) {
    const tem = this._abTecidos(x).split("+"), velhas = x.camadas;
    return this._abM.camadasPadrao(x.tipo, quer).map((n, k) => {
      const j = tem.indexOf(quer[k]), v = j >= 0 ? velhas[j] : velhas.find((q, w) => !quer.includes(tem[w]) && (velhas.length === 1 || quer.length === 1 || w === k));
      const motor = { ...(v?.entidade ? { entidade: v.entidade } : {}), ...(v?.inverter ? { inverter: true } : {}) };
      if (modelo) { const { entidade: _e, inverter: _i, ...c } = JSON.parse(JSON.stringify(modelo.camadas[k])); return { ...c, o: n.o, ...motor }; }
      return j >= 0 ? { ...v, o: n.o } : { ...n, ...motor };
    });
  }
  // Tecidos de uma cortina: do lado do vidro para o do cômodo
  _abTecidos(x) { const M = this._abM; return x.camadas.map((c) => c.tecido || Object.keys(M.TECIDOS).find((k) => M.TECIDOS[k].nome.replace(/ \(.*/, "") === c.nome) || "").join("+"); }
  _abMed(x) { return Math.hypot(x.p1[0] - x.p0[0], x.p1[1] - x.p0[1]); }

  _folhasTxt(sh) {
    const l = (sh.portas || []).filter((p) => p.cat), n = l.filter((p) => p.move).length;
    return l.length ? `<p class="dica">${n} de ${l.length} portas e janelas têm a folha separada no modelo: ${n === 1 ? "ela entra sozinha e abre e fecha" : "elas entram sozinhas e abrem e fecham"} na planta. Gere as fotos sem as folhas (no Co-Render, “Sem portas, janelas e cortinas”): folha que ficou na foto não some quando a porta abre.</p>` : "";
  }

  _ladoAbNova() {
    const sh = this._sh() || {}, M = this._abM;
    const vaos = (sh.portas || []).map((p, i) => ({ p, i, l: M.ladoDeDentro(sh, p) })).filter((v) => v.l && M.janelaDo(sh, v.p) === v.p && v.p.largura >= 40 && (M.aceitaPano(v.p) || this._abPanos(v.p).length) && (M.ehJanela(v.p) || !/porta|door/i.test(v.p.nome)));
    const nova = this._abNova !== null && this._abNova !== undefined && vaos.find((v) => v.i === this._abNova);
    if (nova) { // 2º passo: o tipo
      const [atual] = this._abPanos(nova.p), g = (cl, t) => `<div class="g"><span>${t}</span><div class="opcs">${Object.entries(M.MODELOS).filter(([, m]) => m.classe === cl && m.pronto).map(([k, m]) => `<button class="opc" data-a="ab-tipo-novo" data-v="${k}"><ha-icon icon="${cl === "cortina" ? "mdi:curtains" : "mdi:roller-shade"}"></ha-icon><span><b>${m.nome}</b>${atual?.tipo === k ? `<small>é a que está hoje</small>` : ""}</span></button>`).join("")}</div></div>`;
      return `<aside class="lado"><div class="cab"><span class="av"><ha-icon icon="mdi:curtains"></ha-icon></span><div class="nm"><h3>${atual ? "Trocar a cortina" : "Qual é o tipo?"}</h3><small class="sub-t">${this._e(nova.l.comodo.nome)} · ${this._e(nova.p.nome || "Vão")}</small></div></div>
        <div class="g"><button class="bt sec" data-a="ab-voltar"><ha-icon icon="mdi:arrow-left"></ha-icon>Outra janela</button>${atual ? `<p class="dica">A nova entra no lugar de “${this._e(atual.nome)}”.</p>` : ""}</div>
        ${g("cortina", "Cortinas")}${g("persiana", "Persianas")}</aside>`;
    }
    return `<aside class="lado"><div class="cab"><span class="av"><ha-icon icon="mdi:curtains"></ha-icon></span><div class="nm"><h3>Cortina ou persiana</h3><small class="sub-t">escolha a janela; o tamanho já vem dela</small></div></div>
      <div class="g"><span>Janelas do projeto</span><div class="opcs">${vaos.map((v) => { const [tem] = this._abPanos(v.p);
        return `<button class="opc" data-a="ab-nova" data-i="${v.i}"><ha-icon icon="${tem ? "mdi:curtains" : "mdi:window-closed-variant"}"></ha-icon><span><b>${this._e(v.l.comodo.nome)}</b><small>${this._e(v.p.nome || "Vão")} · ${coFmtMedida(v.p.largura / 100, "m")} de largura${tem ? ` · tem ${this._e(M.MODELOS[tem.tipo].nome.toLowerCase())}: trocar` : ""}</small></span></button>`; }).join("") || `<p class="dica">Nenhuma janela encontrada no projeto. No Sweet Home, ponha a janela na parede de um cômodo e use “Atualizar esta casa”.</p>`}</div></div>
      <small class="sub-t">Também dá para desenhar a cortina no Sweet Home, com “cortina” ou “persiana” no nome, e importar o projeto de novo. Gere as fotos com ela escondida.</small></aside>`;
  }

  // Porta, janela ou portão que não veio com a folha separada: a folha é da biblioteca, no tamanho do vão
  _ladoRigNova() {
    const sh = this._sh() || {}, M = this._abM, ab = (this._abs || []).filter((x) => this._abRig(x));
    const vaos = (sh.portas || []).map((p, i) => ({ p, i, l: M.ladoDeDentro(sh, p) })).filter((v) => v.l && M.janelaDo(sh, v.p) === v.p && v.p.largura >= 30 && !ab.some((x) => M.vaoDe(sh, x) === v.p));
    return `<aside class="lado"><div class="cab"><span class="av"><ha-icon icon="mdi:door-open"></ha-icon></span><div class="nm"><h3>Porta, janela ou portão</h3><small class="sub-t">escolha o vão; o tamanho já vem dele</small></div></div>
      <div class="g"><span>Vãos sem folha que se move</span><div class="opcs">${vaos.map((v) => `<button class="opc" data-a="ab-rig" data-i="${v.i}"><ha-icon icon="${(v.p.elevacao || 0) > 30 ? "mdi:window-closed-variant" : "mdi:door"}"></ha-icon><span><b>${this._e(v.l.comodo.nome)}</b><small>${this._e(v.p.nome || "Vão")} · ${coFmtMedida(v.p.largura / 100, "m")} de largura</small></span></button>`).join("") || `<p class="dica">Todas as portas e janelas do projeto já estão na planta.</p>`}</div></div>
      <small class="sub-t">Se a porta aparece fechada na foto, ela continua lá quando a folha abrir: no Sweet Home, troque por uma peça que abre e gere as fotos de novo.</small></aside>`;
  }

  // Toalheiro atrás da porta (29/12/2026): é uma opção da porta de abrir; fica na folha (folha.presos, desenhado em co-house-cortinas.js)
  _abToalheiro(x) { return x?.tipo === "porta-abrir" ? (x.folhas || []).flatMap((f) => f.presos || []).find((p) => p.tipo === "toalheiro") || null : null; }
  _porToalheiro(x) {
    const f = (x.folhas || []).find((q) => q.eixo !== undefined);
    if (f && !(f.presos || []).length) f.presos = [{ nome: "Toalheiro", tipo: "toalheiro", onde: 1, w: 45, z0: 110, z1: 170, prof: 10, lado: 1, cor: [44, 44, 47] }];
    this._abVer(x, 35);
  }

  // Lado da dobradiça e da folha que corre: na tela, de quem ENTRA no cômodo (o contrário de quem está dentro olhando a porta)
  _rigFolha(x) {
    const f = x.folhas || [], tudo = f.every((q) => q.vidro);
    return f.length ? `<div class="g"><span>Folha</span><div class="seg">${[[0, "Inteira", !tudo], [1, "De vidro", tudo]].map(([v, r, on]) => `<button data-a="ab-rig-op" data-c="vidro" data-v="${v}" class="${on ? "on" : ""}" aria-pressed="${on}">${r}</button>`).join("")}</div></div>` : "";
  }
  _rigCampos(x, folha = true) {
    const M = this._abM, f = x.folhas || [], um = f.length === 1, op = (c, rot, l) => `<div class="g"><span>${rot}</span><div class="seg">${l.map(([v, r, on]) => `<button data-a="ab-rig-op" data-c="${c}" data-v="${v}" class="${on ? "on" : ""}" aria-pressed="${!!on}">${r}</button>`).join("")}</div></div>`;
    const porta = M.MODELOS[x.tipo].classe === "porta";
    let h = "";
    if (um && f[0].eixo !== undefined) h += op("eixo", `Dobradiça <small>${porta ? "de quem entra" : "de quem está dentro"}</small>`, porta ? [[1, "Esquerda", f[0].eixo === 1], [0, "Direita", f[0].eixo === 0]] : [[0, "Esquerda", f[0].eixo === 0], [1, "Direita", f[0].eixo === 1]]);
    if (f.some((q) => q.eixo !== undefined || q.topo || q.pilha !== undefined)) h += `<div class="g"><button class="bt sec" data-a="ab-rig-op" data-c="virar" data-v="1">Abrir para o outro lado</button></div>`;
    if (f.some((q) => q.corre) || f.some((q) => q.pilha !== undefined) || f.some((q) => q.dobra !== undefined)) {
      const meio = f.length >= 4 && f.length % 2 === 0 && f.every((q) => q.pilha === undefined && q.dobra === undefined), p = meio ? M.ladoDasFolhas(f) : f.find((q) => q.corre) ? (f.find((q) => q.corre).corre > 0 ? 1 : 0) : f[0].pilha ?? f[0].dobra;
      const dois = x.tipo === "janela-correr" && f.length === 2;
      h += op("corre", "Abre para <small>de quem está dentro</small>", [[0, "Esquerda", !x.ambos && p === 0], ...(meio ? [[2, `No meio <small>${f.length / 2} para cada lado</small>`, p === 2]] : []), [1, "Direita", !x.ambos && p === 1], ...(dois ? [[3, "Os dois lados", !!x.ambos]] : [])]);
    }
    if (folha) h += this._rigFolha(x);
    const t = this._abToalheiro(x);
    if (t) { // toalheiro: sempre na face de trás da folha (o lado para onde ela abre); escolhe cor, onde e altura
      const hex = `#${(t.cor || [44, 44, 47]).map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
      h += `<div class="g"><span>Toalheiro <small>atrás da porta</small></span><div class="sub">
        <label class="lig-c"><span>Cor</span><input type="color" data-a="ab" data-c="toa-cor" value="${hex}"></label>
        <div class="seg" aria-label="Onde fica na folha">${[[0, "Perto da dobradiça"], [1, "No meio"], [2, "Perto da maçaneta"]].map(([v, r]) => `<button data-a="ab-rig-op" data-c="toa-onde" data-v="${v}" class="${t.onde === v || (t.onde === undefined && v === 1) ? "on" : ""}" aria-pressed="${t.onde === v || (t.onde === undefined && v === 1)}">${r}</button>`).join("")}</div>
        <label class="lig-c"><span>Altura do chão até a base (cm)</span><input class="txt" type="number" min="0" max="200" step="1" data-a="ab" data-c="toa-z0" value="${Math.round(t.z0)}"></label>
        <label class="lig-c"><span>Altura do toalheiro (cm)</span><input class="txt" type="number" min="20" max="150" step="1" data-a="ab" data-c="toa-h" value="${Math.round(t.z1 - t.z0)}"></label>
        <small class="sub-t">Fica sempre do lado para onde a porta abre e gira junto com ela.</small></div></div>`;
    }
    if (porta && !f.every((q) => q.vidro) && (this._abs || []).some((o) => o !== x && M.MODELOS[o.tipo].classe === "porta" && !M.ehVidro(o))) h += `<div class="g"><button class="bt sec" data-a="ab-rig-op" data-c="todas" data-v="1">Usar este acabamento em todas as portas</button></div>`;
    if (!x.camadas[0].entidade) h += op("parada", "Sem motor nem sensor, fica", [[100, "Aberta", (x.parada || 0) >= 50], [0, "Fechada", (x.parada || 0) < 50]]);
    // Quanto abre: graus para quem gira, % para quem corre. Aparelho que informa a posição manda sempre
    const eid = x.camadas[0].entidade || "", st = this._hass.states[eid], mede = !!eid && (M.informa(st) || M.comandos(eid, st).posicao || M.comandos(eid, st).mede);
    const campo = (c, rot, un, min, max, v, dica) => `<div class="g"><label class="lig-c"><span>${rot} (${un})</span><input class="txt" type="number" min="${min}" max="${max}" step="1" data-a="ab" data-c="${c}" value="${v}"></label><small class="sub-t">${dica}</small></div>`;
    if (M.gira(x)) h += campo("giro", mede ? "Toda aberta são" : "Aberta em", "graus", 10, 180, x.giro || 90, mede ? "O aparelho diz quanto está aberta; aqui vai o máximo que ela abre." : eid ? "Quando o aparelho disser “aberta”, ela para neste ângulo." : "O ângulo em que ela aparece quando está aberta.");
    return h;
  }

  // Jeito do ícone na planta: formato, aparência, tamanho e desenho (igual ao das luzes)
  _abJeito(x) { return this._abD?.jeito ? this._abD.jeito(x) : { forma: "ponto", ap: "icone", w: 6, h: 12 }; }
  _abJeitoHtml(x, de = "", solto = false) {
    const j = this._abJeito(x), d = de ? ` data-de="${de}"` : "", area = j.forma !== "ponto";
    const seg = (a, atual, ops) => `<div class="seg">${ops.map(([v, t]) => `<button data-a="${a}"${d} data-v="${v}" class="${atual === v ? "on" : ""}" aria-pressed="${atual === v}">${t}</button>`).join("")}</div>`;
    const num = (c, t, v) => `<label class="lig-c"><span>${t}</span><input class="txt" type="number" min="1" max="100" step="0.5" data-a="ab"${d} data-c="${c}" value="${v}"></label>`;
    const corpo = `<div class="g"><span>Formato</span>${seg("ab-forma", j.forma, [["ponto", "Ícone"], ["circulo", "Círculo"], ["retangulo", "Retângulo"]])}</div>
      <div class="g"><span>Aparência</span>${seg("ab-ap", j.ap, area ? [["invisivel", "Invisível"], ["hover", "Contorno ao passar"]] : [["icone", "Sempre"], ["hover", "Ao passar"], ["invisivel", "Invisível"]])}
        ${j.ap === "invisivel" ? `<small class="sub-t">Não aparece, mas tocar no lugar dele continua funcionando.</small>` : j.ap === "hover" ? `<small class="sub-t">No celular e no tablet só aparece enquanto o dedo encosta.</small>` : ""}</div>
      ${area ? `<div class="g">${num("w", j.forma === "circulo" ? "Diâmetro (%)" : "Largura (%)", j.w)}${j.forma === "retangulo" ? num("h", "Altura (%)", j.h) : ""}</div>`
        : j.ap === "invisivel" ? "" : `<div class="g"><span>Desenho do ícone</span>${customElements.get("ha-icon-picker") ? `<ha-icon-picker class="ico-pick-ab"${d}></ha-icon-picker>` : `<input class="txt" data-a="ab"${d} data-c="icone" value="${this._e(x.icone || "")}" placeholder="${this._abIcone(x)}">`}<small class="sub-t">Vazio: o desenho do tipo.</small></div>`}`;
    if (de || solto) return corpo; // já dentro do recolhido da folha ou da persiana
    return this._abRecolhe("icone", "Ícone na planta", this._abJeitoResumo(x), corpo);
  }
  _abJeitoResumo(x) {
    const j = this._abJeito(x), area = j.forma !== "ponto";
    return [{ ponto: "ícone", circulo: "círculo", retangulo: "retângulo" }[j.forma], { icone: "sempre à vista", hover: area ? "contorno ao passar" : "aparece ao passar", invisivel: "invisível" }[j.ap]].join(", ");
  }

  // "Ver na planta" de uma peça (de = "persiana": a embutida na janela)
  _abVerHtml(x, de = "") {
    const v = this._abVe(x);
    return `<div class="g"><span>Ver na planta</span><div class="seg" aria-label="Ver ${de ? "a persiana" : ""} na planta">${[[100, "Aberta"], [40, "40%"], [0, "Fechada"]].map(([p, r]) => `<button data-a="ab-ver"${de ? ` data-de="${de}"` : ""} data-v="${p}" class="${v === p ? "on" : ""}" aria-pressed="${v === p}">${r}</button>`).join("")}</div><small class="sub-t">Só para conferir aqui; não move o motor.</small></div>`;
  }
  _abRecolhe(chave, titulo, resumo, corpo) { return `<details class="g mais-ap" data-abre="${chave}"${this._abDet?.has(chave) ? " open" : ""}><summary>${titulo} <small>${resumo}</small></summary>${corpo}</details>`; }
  // Janela com persiana integrada: são duas peças. Cada uma no seu bloco, com o seu aparelho, o seu "Ver" e o seu ícone
  _blocosIntegrada(x, per, aparelho) {
    const M = this._abM, dois = x.ambos && x.tipo === "janela-correr", de = (h) => h.replace(/data-a="ab"/g, 'data-a="ab" data-de="persiana"');
    const ap = (d, i) => { const c = d.camadas[i] || {}; return aparelho(c, i, c.entidade ? M.comandos(c.entidade, this._hass.states[c.entidade]) : null, d); };
    const hex = (c) => `#${(c.cor || [220, 220, 220]).map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`, md = M.medidasEmbutida(x);
    const bloco = (icone, nome, corpo) => `<h4 class="bloco"><ha-icon icon="${icone}"></ha-icon>${nome}</h4>${corpo}`;
    return bloco("mdi:window-closed-variant", "Janela", `<div class="g"><span>${dois ? "Folha da esquerda <small>1º ponto de toque</small>" : "Aparelho"}</span><div class="sub">${ap(x, 0)}</div></div>
        ${dois ? `<div class="g"><span>Folha da direita <small>2º ponto de toque</small></span><div class="sub">${ap(x, 1)}</div><small class="sub-t">Cada folha corre sozinha e tem o seu ícone na planta.</small></div>` : ""}
        ${this._rigCampos(x, false)}${this._abVerHtml(x)}
        ${this._abRecolhe("jan-cor", "Cor e folha", "da janela", `<label class="lig-c"><span>Cor da janela, da caixa e da persiana</span><input type="color" data-a="ab" data-c="cor-tudo" value="${hex(x.camadas[0])}"></label>${this._rigFolha(x)}`)}
        ${dois ? this._abRecolhe("icone", "Ícone da folha da esquerda", "", this._abJeitoHtml(x, "", true)) + this._abRecolhe("icone-d", "Ícone da folha da direita", "", this._abJeitoHtml(this._abVistaDireita(x), "direita")) : this._abJeitoHtml(x)}`)
      + bloco("mdi:roller-shade", "Persiana", `<div class="g"><span>Aparelho</span><div class="sub">${de(ap(per, 0))}</div></div>${this._abVerHtml(per, "persiana")}
        ${this._abRecolhe("per-cor", "Cor e medidas", "da persiana", `${de(`<label class="lig-c"><span>Cor só da persiana</span><input type="color" data-a="ab" data-c="cor" data-i="0" value="${hex(per.camadas[0])}"></label>`)}
          <label class="lig-c"><span>Altura da caixa (cm)</span><input class="txt" type="number" min="6" max="40" step="1" data-a="ab" data-c="caixa" value="${Math.round(md.caixa)}"></label>
          <label class="lig-c"><span>Altura da janelinha fixa embaixo (cm; 0 = sem)</span><input class="txt" type="number" min="0" step="1" data-a="ab" data-c="bandeira" value="${Math.round(md.bandeira)}"></label>`)}
        ${this._abRecolhe("per-icone", "Ícone na planta", this._abJeitoResumo(per), this._abJeitoHtml(per, "persiana"))}`);
  }

  _ladoAb(x) {
    const M = this._abM, m = M.MODELOS[x.tipo], rig = this._abRig(x), integ = this._abIntegrada(x), num = (c, rot, v) => `<label class="lig-c"><span>${rot}</span><input class="txt" type="number" step="1" data-a="ab" data-c="${c}" value="${Math.round(v)}"></label>`;
    const toa = this._abToalheiro(x), grupo = (cl, t) => `<optgroup label="${t}">${Object.entries(M.MODELOS).filter(([, v]) => v.classe === cl && v.pronto).map(([k, v]) => `<option value="${k}" ${k === x.tipo && !integ && !toa ? "selected" : ""}>${v.nome}</option>`).join("")}${cl === "porta" ? `<option value="porta-abrir-toalheiro" ${toa ? "selected" : ""}>Porta de abrir com toalheiro atrás</option>` : ""}${cl === "janela" ? `<option value="janela-integrada" ${integ && !x.bandeira ? "selected" : ""}>Janela com persiana integrada</option><option value="janela-integrada-fixa" ${integ && x.bandeira ? "selected" : ""}>Janela com persiana integrada e parte fixa embaixo</option>` : ""}</optgroup>`;
    const aparelho = (c, i, pode, dono = x) => `${this._campoBusca(`data-a="ab" data-c="entidade" data-i="${i}"`, c.entidade || "", rig ? "Motor ou sensor (opcional)" : "Motor ou sensor de abertura (opcional)", rig ? ["cover", "binary_sensor", "sensor"] : ["cover", "binary_sensor"])}
        ${c.entidade ? `<label class="op chk-l"><input type="checkbox" data-a="ab" data-c="inverter" data-i="${i}" ${c.inverter ? "checked" : ""}>Inverter aberta e fechada</label>
          <small class="sub-t">${!this._hass.states[c.entidade] ? "" : pode.posicao ? "Este motor aceita posição de 0 a 100%." : pode.manda ? "Este motor só abre e fecha." : pode.mede ? "Medidor: a planta mostra quanto está aberta (em % ou em graus)." : "Sensor: a planta mostra aberta ou fechada."}</small>
          ${i === 0 && !M.gira(dono) ? this._abAbreHtml(dono, "", pode.posicao || pode.mede) : ""}` : ""}`;
    const camada = (c, i) => {
      const pode = c.entidade ? M.comandos(c.entidade, this._hass.states[c.entidade]) : null, n = x.camadas.length;
      return `<div class="g">${rig ? "" : `<span>${m.classe === "cortina" || m.partes ? this._e(c.nome || "Tecido") : "Tecido"}</span>`}
        <select ${rig || m.classe === "cortina" ? `style="display:none" ` : ""}data-a="ab" data-c="tecido" data-i="${i}" aria-label="Tecido">${Object.entries(M.TECIDOS).map(([k, v]) => `<option value="${k}" ${k === c.tecido || (!c.tecido && v.nome === c.nome) ? "selected" : ""}>${v.nome}</option>`).join("")}</select>
        <label class="lig-c"><span>Cor</span><input type="color" data-a="ab" data-c="cor" data-i="${i}" value="#${(c.cor || [220, 220, 220]).map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}"></label>
        <div class="sub">${rig ? "" : aparelho(c, i, pode)}
        ${m.partes && i === 1 && !c.entidade ? `<div class="seg" aria-label="Como a parte manual fica">${[[100, "Aberta"], [50, "Metade"], [0, "Fechada"]].map(([q, r]) => `<button data-a="ab-manual" data-v="${q}" class="${(c.parada || 0) === q ? "on" : ""}" aria-pressed="${(c.parada || 0) === q}">${r}</button>`).join("")}</div><small class="sub-t">É assim que ela aparece na planta. Se um dia ganhar motor, é só pôr o aparelho aqui.</small>` : ""}
        ${n > 1 && m.classe !== "cortina" && !m.partes ? `<button class="bt sec" data-a="ab-tirar" data-i="${i}">Tirar este tecido</button>` : ""}</div></div>`; };
    return `<aside class="lado nv"><div class="cab"><span class="av"><ha-icon icon="${this._abIcone(x)}"></ha-icon></span><div class="nm"><h3>${this._e(x.nome)}</h3><small class="sub-t">${this._e((x.comodo || []).join(", "))} · ${{ peca: "tamanho da peça do Sweet Home", janela: "tamanho sugerido pela janela" }[x.origem] || "tamanho ajustado"}</small></div>
        <div class="mais-w"><button class="ib" data-a="item-menu" aria-haspopup="menu" aria-expanded="${!!this._itemMenu}" title="Mais ações" aria-label="Mais ações"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
        ${this._itemMenu ? `<div class="menu mais" role="menu">${x.desvio || x.direita?.desvio ? `<button class="mi" role="menuitem" data-a="ab-icone"><ha-icon icon="mdi:crosshairs-gps"></ha-icon><span><b>Voltar o ícone ao lugar</b><small>no meio da peça</small></span></button>` : ""}<button class="mi perigo" role="menuitem" data-a="ab-excluir"><ha-icon icon="mdi:delete-outline"></ha-icon><span><b>Excluir</b><small>dá para desfazer</small></span></button></div>` : ""}</div></div>
      ${x.conferir ? `<div class="g"><p class="dica" style="color:var(--co-aviso-texto);margin-top:0">O nome da peça no projeto não diz o tipo ou o tecido. Confira abaixo.</p><button class="bt sec" data-a="ab-ok">Está certo</button></div>` : ""}
      <label class="lig-c g"><span>Nome</span><input class="txt" maxlength="80" data-a="ab" data-c="nome" value="${this._e(x.nome)}"></label>
      <div class="g"><span>Tipo</span><select data-a="ab" data-c="tipo" aria-label="Tipo">${rig ? `${grupo("porta", "Portas")}${grupo("janela", "Janelas")}${grupo("portao", "Portões")}` : `${grupo("cortina", "Cortinas")}${grupo("persiana", "Persianas")}`}</select></div>
      ${m.fixa ? `<div class="g"><small class="sub-t">Fica parado: não abre, não tem aparelho e não tem ícone na planta.</small></div>` : integ ? this._blocosIntegrada(x, integ, aparelho) : rig ? `<div class="g"><span>${x.ambos && x.tipo === "janela-correr" ? "Folha da esquerda <small>1º ponto de toque</small>" : `Aparelho desta ${{ janela: "janela", portao: "abertura" }[m.classe] || "porta"}`}</span><div class="sub">${aparelho(x.camadas[0], 0, x.camadas[0].entidade ? M.comandos(x.camadas[0].entidade, this._hass.states[x.camadas[0].entidade]) : null)}</div></div>${this._rigCampos(x)}${!integ && x.ambos && x.tipo === "janela-correr" ? (() => { const c = x.camadas[1] || {}; return `<div class="g"><span>Folha da direita <small>o 2º ponto de toque</small></span><div class="sub">${aparelho(c, 1, c.entidade ? M.comandos(c.entidade, this._hass.states[c.entidade]) : null)}</div><small class="sub-t">Cada folha corre sozinha: a da esquerda vai para a direita e a da direita para a esquerda. Na planta ficam dois ícones, um em cada folha: arraste cada um para onde quiser tocar.</small>
          <details class="mais-ap"><summary>Ícone da folha da direita</summary>${this._abJeitoHtml(this._abVistaDireita(x), "direita")}</details></div>`; })() : ""}` : ""}
      ${!rig && x.tipo !== "metalica" && this._abPanos(M.vaoDe(this._sh(), x)).length > 1 ? `<div class="g"><p class="aviso" role="status">Esta janela está com mais de uma cortina.</p><button class="bt pri" data-a="ab-so">Ficar só com esta</button></div>` : ""}
      ${m.classe === "cortina" ? (() => { const t = this._abTecidos(x), ops = [["blackout+linho", "Blackout + linho"], ["blackout+voil", "Blackout + voil"], ["blackout", "Só blackout"], ["linho", "Só linho"], ["voil", "Só voil"]];
        return `<div class="g"><span>Tecidos</span><select data-a="ab" data-c="tecidos" aria-label="Tecidos">${ops.some(([k]) => k === t) ? "" : `<option value="" selected>Outra combinação</option>`}${ops.map(([k, n]) => `<option value="${k}" ${k === t ? "selected" : ""}>${n}</option>`).join("")}</select><small class="sub-t">Com dois, o blackout fica do lado do vidro.</small></div>`; })() : ""}
      ${m.classe === "cortina" ? (() => { const v = x.volume || "medio"; return `<div class="g"><span>Volume do tecido</span><div class="seg">${[["fino", "Fino"], ["medio", "Médio"], ["cheio", "Cheio"]].map(([k, r]) => `<button data-a="ab-vol" data-v="${k}" class="${v === k ? "on" : ""}" aria-pressed="${v === k}">${r}</button>`).join("")}</div><small class="sub-t">Quanto as pregas aparecem. Aberta, o tecido juntado no canto fica mais cheio.</small></div>`; })() : ""}
      ${m.partes ? (() => { const [a, b] = M.partesDe(x, this._abMed(x))[1], lado = x.divisao?.lado ? 1 : 0; return `<div class="g"><span>Onde fica a parte manual</span><div class="seg">${[[0, "Esquerda"], [1, "Direita"]].map(([k, r]) => `<button data-a="ab-lado" data-v="${k}" class="${lado === k ? "on" : ""}" aria-pressed="${lado === k}">${r}</button>`).join("")}</div>${num("manual-larg", "Largura da parte manual (cm)", b - a)}<small class="sub-t">De quem está dentro do cômodo. O resto da largura é a parte com motor.</small></div>`; })() : ""}
      ${integ ? "" : (rig ? x.camadas.slice(0, 1) : x.camadas).map(camada).join("")}
      ${m.classe === "cortina" && this._abTecidos(x).replace(/\+/g, "") && this._abCortinas(x).length ? `<div class="g"><button class="bt sec" data-a="ab-todas">Usar em todas as cortinas</button><small class="sub-t">Copia os tecidos, as cores e o volume. O motor de cada uma continua.</small></div>` : ""}
      ${m.classe !== "cortina" && x.camadas.length < m.camadas ? `<div class="g"><button class="bt sec" data-a="ab-mais">Pôr um segundo tecido</button></div>` : ""}
      ${m.fixa || integ ? "" : this._abVerHtml(x)}
      ${m.fixa || integ ? "" : x.ambos && x.tipo === "janela-correr" ? `<details class="g mais-ap" open><summary>Ícone da folha da esquerda</summary>${this._abJeitoHtml(x, "", true)}</details>` : this._abJeitoHtml(x)}
      <details class="g mais-ap" data-abre="medidas"${this._abDet?.has("medidas") ? " open" : ""}><summary>${integ ? "Medidas da janela" : "Medidas"} <small>em cm</small></summary>
        ${num("largura", "Largura", this._abMed(x))}${num("z1", "Altura do topo", x.z1)}${num("z0", rig ? "Altura do chão" : "Altura da barra (do chão)", x.z0)}
        <div class="bts"><button class="bt sec" data-a="ab-mover" data-v="-5">Mover para a esquerda</button><button class="bt sec" data-a="ab-mover" data-v="5">Mover para a direita</button></div>
        <small class="sub-t">Esquerda e direita de quem está dentro do cômodo olhando para ${rig ? "o vão" : "a janela"}.</small></details></aside>`;
  }

  // As cortinas desenhadas em cima da planta do editor, com o mesmo desenho do card
  _desenharAbs(aoVivo = false) { // aoVivo: arrastando uma barra; as telas já estão na planta, só muda o desenho nelas
    const p4 = this.shadowRoot.querySelector(".p4"), sh = this._cfgTrabalho().sh3d;
    if (!p4 || !this._abD || !sh?.aberturas?.length || !this._baseWH) return;
    this.shadowRoot.querySelectorAll("details[data-abre]").forEach((d) => { d.ontoggle = () => { (this._abDet = this._abDet || new Set())[d.open ? "add" : "delete"](d.dataset.abre); }; }); // o que estava aberto continua aberto
    const pos = this._abPos || {}, prop = this._baseWH[1] / this._baseWH[0], natal = this._natalEd().ativo === true;
    const quem = String(this._sel || "").replace(/^ab:/, ""), chave = JSON.stringify([sh.aberturas, sh.camera, pos, prop, natal, sh.importado_em, quem]);
    if (this._absChave !== chave) {
      try { this._absPrev = this._abD.previa(sh, prop, natal, (d) => (this._abVe(d) * this._abM.ateOnde(d)) / 100); } catch (e) { this._absPrev = []; console.warn("Co-House: prévia das cortinas", e); }
      this._absChave = chave;
    }
    if (aoVivo && this._absPrev.length && this._absPrev.every((x) => p4.contains(x.tela))) return;
    p4.querySelectorAll(".ab-mk:not(.br-mk), .co-cortina").forEach((e) => { if (!this._absPrev.some((x) => x.tela === e)) e.remove(); });
    const img = p4.querySelector("img");
    let ult = img; const lug = this._abD.lugares(this._absPrev);
    for (const [n, x] of this._absPrev.entries()) {
      ult.after(x.tela); ult = x.tela; // na ordem: o mais perto da câmera por cima
      const dir = String(x.id).endsWith("~d"), base = dir ? String(x.id).slice(0, -2) : x.id; // janela dos dois lados: a folha da direita tem o seu ícone
      const b = document.createElement("button"), dono = this._abs.find((v) => v.id === base), a = dono && dir ? this._abVistaDireita(dono) : dono, k = `ab:${base}`;
      b.type = "button"; b.className = `ab-mk${this._sel === k ? " sel" : ""}`; b.dataset.ab = x.id; b.style.left = `${lug[n].x}%`; b.style.top = `${lug[n].y}%`; if (lug[n].px) b.style.marginLeft = `${lug[n].px * 32}px`; b.title = a ? a.nome + (dir ? " · folha da direita" : dono?.ambos ? " · folha da esquerda" : "") : ""; b.setAttribute("aria-label", `${b.title || "Cortina"}: configurar; setas ou arrastar movem o ícone`);
      b.innerHTML = `<ha-icon icon="${a ? this._abIcone(a) : "mdi:curtains"}"></ha-icon>`;
      const j = a && this._abJeito(a);
      if (j && j.ap !== "icone") b.classList.add("fantasma"); // no editor continua à vista, mais fraco e tracejado
      if (j && j.forma !== "ponto") { b.classList.add("ar"); b.style.width = `${j.w}%`; b.style.height = j.forma === "circulo" ? "auto" : `${j.h}%`; if (j.forma === "circulo") b.style.aspectRatio = "1"; else b.style.borderRadius = "6px"; }
      b.addEventListener("click", () => { if (b.dataset.andou) { delete b.dataset.andou; return; } this._sel = k; this._render(); });
      if (dono) this._arrastarAb(b, dono, x.meio, p4, dir);
      p4.append(b);
    }
  }

  // Arrastar o ícone (ou setas): guarda o desvio a partir do meio da peça, que acompanha a planta se a câmera mudar
  // Janela de correr dos dois lados: o ícone da folha da direita (forma, aparência, desenho e lugar) fica em x.direita
  _abVistaDireita(x) { const d = x.direita || {}, v = { ...x, camadas: [x.camadas[1] || x.camadas[0]] }; for (const k of ["forma", "aparencia", "w", "h", "icone", "desvio"]) { if (k in d) v[k] = d[k]; else delete v[k]; } return v; }
  _abDireita(x, a, el) {
    const v = this._abVistaDireita(x), i = this._abs.indexOf(x);
    this._abs[i] = v;
    let r;
    try { r = this._acaoAb(a, { dataset: { ...el.dataset, de: "" }, value: el.value, checked: el.checked }); } finally { this._abs[i] = x; }
    x.direita = Object.fromEntries(["forma", "aparencia", "w", "h", "icone", "desvio"].filter((k) => v[k] !== undefined).map((k) => [k, v[k]]));
    this._render(); return r;
  }

  // "Toda aberta aparece em": arrasta até o desenho bater com a casa; o 100% do aparelho vira este tanto, e o meio na mesma conta
  _abAbreHtml(x, de = "", mede = false) {
    const v = this._abM.ateOnde(x), eid = x.camadas?.[0]?.entidade, d = de ? ` data-de="${de}"` : "";
    const meio = x.tipo === "centro", dois = meio && x.abre_dir !== undefined, [e, r] = this._abM.ladosAbrem(x);
    const barra = (c, rot, n) => `<label class="lig-c"><span>${rot}</span><output>${n}%</output></label>
      <input type="range" min="5" max="100" step="1" value="${n}" data-a="ab"${d} data-c="${c}" aria-label="${rot}" oninput="this.getRootNode().host._abAbreAoVivo(this)" onchange="this.getRootNode().host._abAbreAoVivo(this, true)" style="width:100%">`;
    return `<div class="g ab-abre"><div style="display:flex;gap:12px;align-items:center"><div class="ab-des" aria-hidden="true" style="flex:none;line-height:0">${this._abDesenho(x)}</div><div style="flex:1;min-width:0">${dois ? `<span class="tt">Toda aberta aparece em</span>${barra("abre", "Lado esquerdo", e)}${barra("abre_dir", "Lado direito", r)}` : barra("abre", "Toda aberta aparece em", v)}</div></div>
      ${meio ? `<label class="op chk-l"><input type="checkbox" data-a="ab"${d} data-c="dois-lados" ${dois ? "checked" : ""}>Cada lado abre diferente</label>` : ""}
      <small class="sub-t">${eid ? `Arraste até o desenho ficar igual à casa com o aparelho em 100%. ${mede ? "Ex.: 75 → o aparelho em 100% aparece 75%, em 50% aparece 37%." : "Quando ele disser “aberta”, aparece neste tanto."}` : "Quanto ela aparece aberta."}</small></div>`;
  }

  // Desenho pequeno, de frente (de quem está dentro): como ela fica toda aberta. Acompanha a barra ao arrastar
  _abDesenho(x) {
    const M = this._abM, m = M.MODELOS[x.tipo], [e, r] = M.ladosAbrem(x).map((v) => v / 100), W = 84, H = 60, x0 = 6, y0 = 8, w = W - 12, h = H - 14;
    const c = `rgb(${(x.camadas?.[x.camadas.length - 1]?.cor || [220, 220, 220]).map(Math.round).join(",")})`, R = (a, b, l, k, extra = "") => `<rect x="${a.toFixed(1)}" y="${b.toFixed(1)}" width="${Math.max(0, l).toFixed(1)}" height="${Math.max(0, k).toFixed(1)}" ${extra}/>`, pano = `fill="${c}" stroke="#0006" stroke-width=".6"`;
    const prega = (a, l) => Array.from({ length: 6 }, (_, i) => `<path d="M${(a + (l * (i + 0.5)) / 6).toFixed(1)} ${y0}v${h}" stroke="#0004" stroke-width=".8"/>`).join("");
    let s = "";
    if (m.eixo === "lados") for (const l of m.lados) { const cheio = w / m.lados.length, q = cheio * (1 - (1 - m.recolhido) * (l > 0 ? r : e)), a = l > 0 ? x0 + w - q : x0; s += R(a, y0, q, h, pano) + prega(a, q); }
    else if (m.eixo === "sobe") s = R(x0, y0, w, h * (1 - (1 - (m.recolhido || 0)) * e), pano);
    else { const f = (x.folhas || []).filter((q) => !q.caixa && !q.marco); for (const q of f) { const k = (q.corre || 0) * e, sb = (q.sobe ? h * 0.5 * e : 0); let a = q.f0 + k, l = q.f1 - q.f0; if (q.pilha !== undefined || q.dobra !== undefined) { l *= 1 - 0.9 * e; const n = f.indexOf(q); a = (q.pilha ?? q.dobra) ? 1 - (f.length - n) * l : n * l; } s += R(x0 + w * a, y0 + h * (1 - (q.m1 ?? 1)) - sb * (q.sobe > 0 ? 1 : -1), w * l, h * ((q.m1 ?? 1) - (q.m0 ?? 0)), `fill="${q.vidro ? "#9fb6bf55" : c}" stroke="${q.vidro ? "#e8edf0" : "#0006"}" stroke-width="1.4"`); } }
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="6" fill="#3a3e46"/>${R(x0, y0, w, h, 'fill="#1b2434"')}${s}${m.classe === "cortina" || m.eixo === "sobe" ? R(x0 - 2, y0 - 3, w + 4, 3, 'fill="#f3f5f7"') : ""}</svg>`;
  }

  // ---------------------------------------------------------------- Brilho dos aparelhos (29/12/2026)
  // Toca-se na planta no lugar do aparelho: o Co-House acha a parede (ou chão, teto, móvel) e a face; o brilho sai dali.
  // O desenho é de co-house-brilho.js (o mesmo do card); aqui só se escolhe e se vê.
  _brIcone(b) { return b.tipo === "ar" ? "mdi:air-conditioner" : "mdi:power-socket-eu"; }
  _brMod() {
    if (this._brD || this._brPedido || this._brErro) return this._brD;
    this._brPedido = import("/co_house/static/co-house-brilho.js?v=9").then((m) => { this._brD = m; this._render(); }).catch((e) => { console.warn("Co-House: brilho não carregou", e); this._brErro = true; this._brPedido = null; this._render(); }); // sem rede: avisa e oferece tentar de novo
    return null;
  }
  // desenho de exemplo: parede, aparelho e a luz
  _brExemplo(k) {
    return k === "ar"
      ? `<svg viewBox="0 0 120 70" width="150" height="88" aria-hidden="true"><defs><linearGradient id="exj" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46a5ff" stop-opacity=".9"/><stop offset="1" stop-color="#46a5ff" stop-opacity="0"/></linearGradient></defs><rect width="120" height="70" fill="#2a2d33"/><rect x="0" y="0" width="10" height="70" fill="#4a4e57"/><rect x="0" y="58" width="120" height="12" fill="#3a3e46"/><path d="M10 14 L120 40 L120 70 L60 70 Z" fill="url(#exj)"/><rect x="6" y="10" width="14" height="8" rx="2" fill="#e8eaef"/></svg>`
      : `<svg viewBox="0 0 120 70" width="150" height="88" aria-hidden="true"><defs><radialGradient id="exv" cx="22" cy="52" r="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#78f0aa" stop-opacity=".9"/><stop offset="1" stop-color="#78f0aa" stop-opacity="0"/></radialGradient></defs><rect width="120" height="70" fill="#2a2d33"/><rect x="0" y="0" width="10" height="70" fill="#4a4e57"/><rect x="0" y="58" width="120" height="12" fill="#3a3e46"/><circle cx="22" cy="52" r="40" fill="url(#exv)"/><rect x="8" y="46" width="8" height="10" rx="1.5" fill="#e8eaef"/></svg>`;
  }
  _brFalta() {
    this._brMod();
    if (this._brD) return "";
    return this._brErro ? `<div class="g"><p class="aviso" role="alert">Não deu para carregar o brilho. As suas mudanças continuam aqui.</p><button class="bt sec" data-a="br-tentar">Tentar de novo</button></div>` : `<div class="g"><p class="dica" role="status">Carregando o brilho…</p></div>`;
  }
  _ladoBrNovo() {
    return `<aside class="lado nv"><div class="cab"><span class="av"><ha-icon icon="mdi:creation"></ha-icon></span><div class="nm"><h3>Brilho novo</h3><small class="sub-t">o aparelho brilha na planta quando liga</small></div></div>
      ${this._brFalta() || `<div class="g"><div class="br-n1">${this._brExemplo("ar")}</div>
        <p class="br-n2" role="status">Toque na planta, no lugar do aparelho</p>
        <small class="sub-t">Na parede onde fica o ar, na tomada ou no móvel. A luz sai dali e para no primeiro móvel ou parede.</small>
        <small class="sub-t">Depois você escolhe o aparelho, a cor e a força.</small></div>`}
      <div class="g"><button class="bt sec" data-a="br-cancelar">Cancelar</button></div></aside>`;
  }
  _ladoBr(b) {
    return `<aside class="lado nv"><div class="cab"><span class="av"><ha-icon icon="${this._brIcone(b)}"></ha-icon></span><div class="nm"><h3>${this._e(b.nome)}</h3><small class="sub-t">brilho do aparelho${b.ponto ? ` · ${b.n && Math.abs(b.n[2]) > 0.5 ? (b.n[2] > 0 ? "no chão ou em cima de móvel" : "no teto") : "na parede"}, a ${Math.round(b.ponto[2])} cm do chão` : ""}</small></div>
        <div class="mais-w"><button class="ib" data-a="item-menu" aria-haspopup="menu" aria-expanded="${!!this._itemMenu}" title="Mais ações" aria-label="Mais ações"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
        ${this._itemMenu ? `<div class="menu mais" role="menu"><button class="mi perigo" role="menuitem" data-a="br-excluir" data-br="${b.id}"><ha-icon icon="mdi:delete-outline"></ha-icon><span><b>Excluir</b><small>dá para desfazer</small></span></button></div>` : ""}</div></div>
      <label class="lig-c g"><span>Nome</span><input class="txt" maxlength="80" data-a="br" data-br="${b.id}" data-c="nome" value="${this._e(b.nome)}"></label>
      <div class="g"><span>Aparelho</span><div class="sub">${this._campoBusca(`data-a="br" data-br="${b.id}" data-c="entidade"`, b.entidade || "", "Entidade que liga o brilho", ["climate", "switch", "fan", "light", "media_player", "humidifier", "input_boolean", "binary_sensor"])}</div><small class="sub-t">${b.entidade ? "Brilha quando ele estiver ligado." : "Sem aparelho, o brilho só aparece aqui no editor."}</small></div>
      ${this._brCampos(b)}</aside>`;
  }
  // Os ajustes do brilho (jeito, cor, inclinação, alcance, força, ver, altura, lugar): no painel dele e no do botão
  _brCampos(b) {
    const falta = this._brFalta(); if (falta) return falta;
    const ar = b.tipo === "ar", M = this._brD, R = M ? M.alcanceDe(b) : 0, ver = this._brVer?.[b.id] ?? (ar ? "cool" : "on"), hex = `#${(b.cor || M?.COR_PONTO || [120, 240, 170]).map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
    const seg = (a, atual, ops) => `<div class="seg">${ops.map(([v, t]) => `<button data-a="${a}" data-v="${v}" class="${String(atual) === String(v) ? "on" : ""}" aria-pressed="${String(atual) === String(v)}">${t}</button>`).join("")}</div>`;
    const barra = (c, rot, un, min, max, v) => `<div class="br-b"><label class="lig-c"><span>${rot}</span><output>${v}${un}</output></label><input type="range" min="${min}" max="${max}" step="1" value="${v}" data-a="br" data-c="${c}" aria-label="${rot}" oninput="this.previousElementSibling.querySelector('output').value=this.value+'${un}'" style="width:100%"></div>`;
    if (!b.ponto) return `<div class="g"><p class="dica" style="margin-top:0"><b>Toque na planta onde a luz sai</b>: na parede do ar, na tomada, no aparelho.</p></div>`.replace(/data-a="br/g, `data-br="${b.id}" data-a="br`);
    const outra = b.cor && !(M?.PRONTAS || []).some(([, c]) => c.join() === b.cor.join());
    const ex = (k) => this._brExemplo(k);
    const jeito = (k, nome) => `<button data-a="br-tipo" data-v="${k}" class="${b.tipo === k ? "on" : ""}" aria-pressed="${b.tipo === k}">${nome}</button>`;
    const exemplo = (k, nome, txt) => `<figure>${ex(k)}<figcaption><b>${nome}</b>${txt}</figcaption></figure>`;
    return `<div class="g br-jt"><div class="br-t"><span>Jeito</span><button class="ib" type="button" title="Ver um exemplo de cada" aria-label="Ver um exemplo de cada jeito" aria-expanded="false" onclick="const e=this.closest('.br-jt').querySelector('.br-ex');e.hidden=!e.hidden;this.setAttribute('aria-expanded',String(!e.hidden))"><ha-icon icon="mdi:information-outline"></ha-icon></button></div>
        <div class="seg">${jeito("ar", "Jato de luz")}${jeito("ponto", "Em volta")}</div>
        <div class="br-ex" hidden>${exemplo("ar", "Jato de luz", "Sai da frente do aparelho e desce, como o vento do ar.")}${exemplo("ponto", "Em volta", "Um brilho em volta do aparelho, perto dele.")}</div></div>
      <div class="g"><span>Cor</span><div class="cores-br">
        ${(M?.PRONTAS || []).map(([n, c]) => { const on = b.cor && b.cor.join() === c.join(); return `<button data-a="br-cor" data-v="${c.join(",")}" title="${n}" aria-label="${n}" aria-pressed="${!!on}" style="background-color:rgb(${c.join(",")})">${on ? `<ha-icon icon="mdi:check"></ha-icon>` : ""}</button>`; }).join("")}
        <label title="Mais cores" aria-label="Mais cores" style="position:relative;display:inline-block;border-radius:8px;cursor:pointer;background:conic-gradient(from 90deg, #ff4d4d, #ffb84d, #fff34d, #5dff6b, #4dd8ff, #5a6bff, #c94dff, #ff4d9e, #ff4d4d);border:${outra ? "3px solid var(--primary-color)" : "1px solid var(--divider-color)"}">${outra ? `<span style="position:absolute;inset:6px 12px;border-radius:4px;background:rgb(${b.cor.join(",")});box-shadow:0 0 0 1px #0006"></span>` : ""}<input type="color" data-a="br" data-c="cor" value="${hex}" aria-label="Mais cores" style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;border:0;padding:0"></label></div>
        <small class="sub-t">${b.cor ? "Toque de novo na cor escolhida para voltar ao padrão." : ar ? "Padrão: a cor segue o modo do ar (frio azul, quente laranja, desumidificar verde-água)." : "Padrão: verde."}</small></div>
      <div class="g"><span>Luz</span>${ar ? barra("incl", "Inclinação para baixo", "°", 0, 80, b.incl ?? 25) : ""}
      ${barra("alcance", "Alcance", " cm", 30, 700, R)}
      ${barra("forca", "Força", "%", 10, 100, Math.round((b.forca ?? 0.9) * 100))}
        ${(this._abs || []).length ? `<label class="op chk-l"><input type="checkbox" data-a="br" data-c="suave" ${b.suave ? "checked" : ""}>Mais fraco com a luz do cômodo acesa</label>` : ""}</div>
      <div class="g"><span>Lugar</span><button class="bt sec" data-a="br-mover">${this._brMover === b.id ? "Toque na planta no lugar novo…" : "Mudar o lugar (tocar na planta)"}</button><small class="sub-t">Ou arraste o ícone dele na planta.</small>
        <label class="lig-c"><span>Altura do chão (cm)</span><input class="txt" type="number" min="0" max="400" step="1" data-a="br" data-c="z" value="${Math.round(b.ponto[2])}"></label>
        ${b.n && Math.abs(b.n[2]) < 0.5 ? `<button class="bt sec" data-a="br-virar">Virar para o outro lado da parede</button><small class="sub-t">Use quando o brilho sair para o cômodo errado.</small>` : ""}</div>
      ${(() => { const { defs, aberto } = this._brFolhas(), ops = [];
        for (const d of defs) { const mv = (d.folhas || []).map((f, i) => [f, i]).filter(([f]) => f.eixo !== undefined || f.corre || f.topo || f.pilha !== undefined || f.dobra !== undefined || f.sobe); mv.forEach(([, i], k) => ops.push([`${d.id}|${i}`, d.nome + (mv.length > 1 ? ` · folha ${k + 1}` : "")])); }
        if (!ops.length) return "";
        const v = b.preso ? `${b.preso.ab}|${b.preso.f}` : ""; void aberto;
        return `<div class="g"><span>Preso em</span><select data-a="br" data-c="preso" aria-label="Preso em"><option value="" ${v ? "" : "selected"}>Nada (fica parado)</option>${ops.map(([k, n]) => `<option value="${this._e(k)}" ${k === v ? "selected" : ""}>${this._e(n)}</option>`).join("")}</select><small class="sub-t">Preso numa porta, janela ou portão, o brilho anda e gira junto quando ela abre (ex.: toalheiro atrás da porta).</small></div>`; })()}`.replace(/data-a="br/g, `data-br="${b.id}" data-a="br`);
  }
  // No painel do botão (menos luz: a luz já acende pelas fotos do render): a caixinha "Brilho na planta"
  _brNoBotao(sel) {
    if (!sel || sel.semEntidade || !this._sh()?.camera) return "";
    const ent = sel.luz ? this._lig?.luzes?.[sel.luz]?.entity : sel.chave, fotos = sel.luz && Object.values(this._esc || {}).some((e) => (e.luz || "").trim() === sel.luz && e.tipo !== "nao");
    if (!ent || String(ent).startsWith("light.") || fotos || !this._hass.states[ent]) return ""; // luz (ou botão que acende foto de luz): já brilha pelo render
    const b = (this._brs || []).find((x) => x.botao === sel.chave);
    if (b) { this._brMod(); if (b.entidade !== ent) b.entidade = ent; } // trocou a entidade do botão: o brilho segue
    return `<div class="sec"><h4>Brilho na planta</h4><label class="op chk-l"><input type="checkbox" data-a="br-botao" data-k="${this._e(sel.chave)}" ${b ? "checked" : ""}>Brilhar na planta quando estiver ligado</label>
      ${b ? this._brCampos(b) : `<small class="sub-t">Uma luz colorida sai do aparelho e para nos móveis. O ar já vem com as cores do modo.</small>`}</div>`;
  }
  // Preso numa folha: o lugar de agora (como a folha está no editor) e mudar o lugar mantendo preso na mesma folha
  _brAgora(b) { const { defs, aberto } = this._brFolhas(); return this._brD ? this._brD.onde(b, defs, aberto) : b; }
  _brPorLugar(b, ponto, n) {
    b.ponto = ponto; b.n = n;
    if (!b.preso) return;
    const { defs, aberto } = this._brFolhas(), def = defs.find((d) => d.id === b.preso.ab), f = def && this._abD.naFolha(def, b.preso.f, aberto(def));
    if (f) b.preso = { ...b.preso, p: f.folha(ponto).map((k) => Math.round(k * 10) / 10), d: f.folhaDir(n).map((k) => Math.round(k * 1000) / 1000) };
  }
  // Que aparelho está ali? O botão que já fica no lugar; a peça do projeto com nome de aparelho; no ar, o do cômodo. Na dúvida, nenhum
  _brSugerir(b, fx, fy) {
    const DOM = ["climate", "fan", "humidifier", "media_player", "switch"], usados = new Set((this._brs || []).map((x) => x.entidade)), serve = (e) => e && this._hass.states[e] && !usados.has(e) ? e : "";
    const bt = (this._gerado?.lista || []).map((g) => ({ e: g.luz ? this._lig?.luzes?.[g.luz]?.entity : g.chave, d: Math.hypot(Number(g.x) - fx * 100, (Number(g.y) - fy * 100) / 2) })).filter((g) => g.d < 2.5 && DOM.includes(String(g.e || "").split(".")[0])).sort((p, q) => p.d - q.d)[0];
    if (serve(bt?.e)) return bt.e;
    const sh = this._sh(), peca = (sh.aparelhos || []).map((a) => ({ a, d: Math.hypot(a.x - b.ponto[0], a.y - b.ponto[1]) })).filter((q) => q.d < 80).sort((p, q) => p.d - q.d)[0]?.a;
    const daPeca = peca && serve(this._sugerirEntidade(peca.nome, DOM));
    if (daPeca) return daPeca;
    const comodo = b.tipo === "ar" ? this._brD?.comodoDe(sh, b) : "";
    for (const nome of comodo ? [`ar condicionado ${comodo}`, `ar ${comodo}`, comodo, comodo.replace(/^quarto (d[aeo] )?/i, "")] : []) { const e = serve(this._sugerirEntidade(nome, ["climate"])); if (e) return e; }
    return "";
  }
  // Ao salvar: a imagem de cada brilho vai junto com a planta, para o card abrir sem calcular
  async _brGuardar(sh, wh) {
    if (!sh) return sh;
    const { brilhos_mapas: _v, ...r } = sh;
    if (!sh.brilhos?.some((b) => b.ponto && b.entidade)) return _v ? r : sh;
    try {
      const M = this._brD || await import("/co_house/static/co-house-brilho.js?v=9"), D = this._abD || await import("/co_house/static/co-house-cortinas.js?v=63"), A = this._abM || await import("/co_house/static/co-house-aberturas.js?v=23");
      const W = M.LARG, H = Math.round((W * wh[1]) / wh[0]), defs = sh.aberturas?.length ? D.listaDe(sh) : [];
      return { ...r, brilhos_mapas: await M.guardar(sh, W, H, defs, (d) => ({ parada: d.camadas?.[0]?.parada ?? d.parada ?? 0, tem: !!d.camadas?.[0]?.entidade, ate: A.ateOnde(d) }), (d) => A.vaoDe(sh, d)) };
    } catch (e) { console.warn("Co-House: imagens do brilho", e); return r; } // sem imagem, o card calcula
  }
  _brFolhas() {
    const sh = this._cfgTrabalho().sh3d, defs = this._abD?.listaDe ? (() => { try { return this._abD.listaDe(sh); } catch (e) { return []; } })() : [];
    const aberto = (def) => { const x = (this._abs || []).find((v) => v.id === String(def.id).replace(/~d$/, "")); return x ? (this._abVe(x) * (this._abM?.ateOnde(x) ?? 100)) / 10000 : 0; };
    return { defs, aberto };
  }
  // Toque na planta: põe o brilho novo ou muda o lugar do escolhido
  _brPor(fx, fy, b) {
    const M = this._brD, sh = this._sh();
    if (!M || !sh?.camera || !this._baseWH) return false;
    const W = M.LARG, H = Math.round((W * this._baseWH[1]) / this._baseWH[0]);
    let l = M.lugarNaImagem(sh, fx, fy, W, H), topo = false;
    if (l && l.n[2] === 1 && l.ponto[2] >= Math.max(...(sh.paredes || []).map((p) => p[4]), 0) - 3) { const w = M.naParede(sh, l); if (w) { l = w; topo = true; } } // em cima da parede: vai para a face dela
    if (!l) { this._msg = { erro: true, texto: "Nesse ponto não tem parede, chão nem móvel do projeto. Toque em cima da casa." }; this._render(); return false; }
    const antes = this._estadoPlanta();
    const preso = M.prenderEm({ ponto: l.ponto, n: l.n }, ...Object.values(this._brFolhas()));
    if (b) { b.ponto = l.ponto; b.n = l.n; this._brMover = null; if (preso) b.preso = preso; else delete b.preso; }
    else {
      const ar = topo || (l.n[2] === 0 && l.ponto[2] > 150), n = (this._brs || []).length + 1;
      b = { id: `br-${Date.now().toString(36)}`, nome: ar ? `Ar ${n}` : `Brilho ${n}`, tipo: ar ? "ar" : "ponto", ponto: l.ponto, n: l.n, ...(preso ? { preso } : {}) };
      const ent = this._brSugerir(b, fx, fy); // o aparelho que já está ali; a pessoa confere e troca no painel
      if (ent) { b.entidade = ent; b.nome = this._hass.states[ent]?.attributes?.friendly_name || b.nome; }
      this._brs = [...(this._brs || []), b]; this._sel = `br:${b.id}`;
    }
    this._render(); this._empilhar(antes); return true;
  }
  _acaoBr(a, el) {
    if (a === "br-tentar") { this._brErro = false; this._render(); return false; }
    if (a === "br-cancelar") { this._sel = null; this._render(); return false; }
    if (a === "br-botao") { // caixinha do botão: liga ou tira o brilho deste aparelho
      const k = el.dataset.k, tem = (this._brs || []).find((x) => x.botao === k);
      if (el.checked && !tem) { const g = this._gerado.lista.find((x) => x.chave === k), ent = g?.luz ? this._lig?.luzes?.[g.luz]?.entity : k, nb = { id: `br-${Date.now().toString(36)}`, nome: g?.nome || k, botao: k, entidade: ent, tipo: String(ent).startsWith("climate.") ? "ar" : "ponto" }; this._brs = [...(this._brs || []), nb]; this._brMover = nb.id; this._brMod(); }
      else if (!el.checked && tem) { this._brs = this._brs.filter((x) => x !== tem); if (this._brMover === tem.id) this._brMover = null; }
      this._render(); return true;
    }
    const b = (this._brs || []).find((v) => v.id === el.dataset.br) || (this._brs || []).find((v) => `br:${v.id}` === this._sel);
    if (!b) return false;
    const c = el.dataset.c, v = el.value;
    if (a === "br-ver") { this._brVer = { ...(this._brVer || {}), [b.id]: el.dataset.v }; this._render(); return false; }
    if (a === "br-cor") { const v = el.dataset.v; if (v && b.cor?.join() !== v) b.cor = v.split(",").map(Number); else delete b.cor; this._render(); return true; } // a mesma de novo: volta ao padrão
    if (a === "br-virar") { const v = this._brD?.virar(this._sh(), this._brAgora(b)); if (v) this._brPorLugar(b, v.ponto, v.n); this._render(); return true; }
    if (a === "br-mover") { this._brMover = this._brMover === b.id ? null : b.id; this._render(); return false; }
    if (a === "br-excluir") { this._brs = this._brs.filter((x) => x !== b); if (this._sel === `br:${b.id}`) this._sel = null; this._itemMenu = false; this._render(); return true; }
    if (a === "br-tipo") { b.tipo = el.dataset.v; delete b.alcance; delete b.incl; }
    else if (c === "nome") { const t = String(v || "").trim(); if (t) b.nome = t; }
    else if (c === "entidade") { const t = String(v || "").trim(); if (t) b.entidade = t; else delete b.entidade; }
    else if (c === "cor") { const h = String(v || "").replace("#", ""); if (/^[0-9a-f]{6}$/i.test(h)) b.cor = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
    else if (c === "preso") { // prende no lugar de agora, do jeito que a folha está no editor
      const { defs, aberto } = this._brFolhas(), [id, i] = String(v || "").split("|"), def = defs.find((d) => d.id === id), atual = this._brD.onde(b, defs, aberto);
      if (!def) delete b.preso;
      else { const f = this._abD.naFolha(def, Number(i), aberto(def)); if (f) { b.ponto = atual.ponto; b.n = atual.n; b.preso = { ab: id, f: Number(i), p: f.folha(atual.ponto).map((k) => Math.round(k * 10) / 10), d: f.folhaDir(atual.n).map((k) => Math.round(k * 1000) / 1000) }; } }
    }
    else if (c === "suave") { if (el.checked) b.suave = true; else delete b.suave; }
    else if (c === "z") { const n = String(v).trim() ? Number(String(v).replace(",", ".")) : NaN, at = this._brAgora(b); if (Number.isFinite(n)) this._brPorLugar(b, [at.ponto[0], at.ponto[1], Math.max(0, Math.min(400, n))], at.n); }
    else if (c === "incl" || c === "alcance") { const n = Number(v); if (Number.isFinite(n)) b[c] = n; }
    else if (c === "forca") { const n = Number(v); if (Number.isFinite(n)) b.forca = Math.min(1, Math.max(0.1, n / 100)); }
    else return false;
    this._render(); return true;
  }
  // No editor: o brilho de cada um (com a porta como está no "Ver na planta") e o ícone que se toca e arrasta
  _desenharBrs() {
    const p4 = this.shadowRoot.querySelector(".p4"), sh = this._sh(), M = this._brMod();
    if (!p4) return;
    p4.querySelectorAll(".co-brilho, .br-mk").forEach((e) => e.remove());
    if (!sh?.camera || !this._baseWH) return;
    if (this._sel === "br:+" || this._brMover) { // esperando o toque na planta (brilho novo, lugar novo ou a caixinha do botão)
      p4.style.cursor = "crosshair";
      if (!p4._brToque) { p4._brToque = true; p4.addEventListener("click", (ev) => {
        if (!(this._sel === "br:+" || this._brMover) || ev.target.closest?.(".ab-mk, .br-mk, .mk, button")) return;
        const r = p4.getBoundingClientRect(); ev.stopPropagation();
        this._brPor((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height, this._brMover ? this._brs.find((x) => x.id === this._brMover) : null);
      }, true); }
    } else p4.style.cursor = "";
    if (!M || !(this._brs || []).length) return;
    const W = M.LARG, H = Math.round((W * this._baseWH[1]) / this._baseWH[0]);
    const abertas = new Set((this._abs || []).filter((x) => /^porta|^portao/.test(x.tipo) && this._abVe(x) > 3).map((x) => this._abM?.vaoDe(sh, x)).filter(Boolean));
    const kab = (sh.portas || []).map((p, i) => (abertas.has(p) ? i : "")).join();
    this._brCache = this._brCache || new Map();
    const { defs, aberto } = this._brFolhas();
    for (const b0 of this._brs) {
      if (!b0.ponto) continue;
      const b = M.onde(b0, defs, aberto), chave = JSON.stringify([b.ponto, b.n, b.tipo, b.incl, b.alcance, sh.camera, W, H, kab]);
      let a = this._brCache.get(b.id);
      if (!a || a.chave !== chave) { // calcula sem travar o editor; até ficar pronto, vale o desenho de antes
        const pede = (this._brPede = this._brPede || new Map());
        if (pede.get(b.id) !== chave) { pede.set(b.id, chave); M.semTravar(sh, b, W, H, abertas, () => pede.get(b.id) === chave).then((m) => { if (!m) return; pede.delete(b.id); this._brCache.set(b.id, { chave, m }); this._desenharBrs(); this._agrupar(); }).catch((e) => { pede.delete(b.id); console.warn("Co-House: brilho", e); }); }
      } else this._brPede?.delete(b.id);
      const cor = M.corDe(b, null, b.tipo === "ar" ? "cool" : "on"); // no editor, sempre aceso (o ar sem cor escolhida: a do frio)
      if (cor && a) { const t = M.novaTela(W, H); M.pintar(t, a.m, cor, b.forca ?? 0.9); p4.append(t); }
      const [px, py] = M.naTela(sh, W, H, b.ponto), k = b.botao || `br:${b.id}`, bt = document.createElement("button");
      bt.type = "button"; bt.className = `ab-mk br-mk${this._sel === k ? " sel" : ""}`; bt.dataset.br = b.id; bt.dataset.sel = k; bt.title = `Brilho · ${b.nome}`; bt.setAttribute("aria-label", `${b.nome}: configurar; arraste para mudar o lugar`);
      bt.style.left = `${(px / W) * 100}%`; bt.style.top = `${(py / H) * 100}%`; bt.innerHTML = `<ha-icon icon="${this._brIcone(b)}"></ha-icon>`;
      bt.addEventListener("click", () => { if (bt.dataset.andou) { delete bt.dataset.andou; return; } this._sel = k; this._render(); });
      bt.addEventListener("pointerdown", (ev) => { // arrastar: solta no lugar novo
        if (ev.button !== 0) return;
        const r = p4.getBoundingClientRect(); let foi = false;
        const mover = (e) => { if (e.pointerId !== ev.pointerId) return; if (!foi && Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) < 4) return; foi = true; try { bt.setPointerCapture(ev.pointerId); } catch (er) { /* sem captura */ } bt.style.left = `${((e.clientX - r.left) / r.width) * 100}%`; bt.style.top = `${((e.clientY - r.top) / r.height) * 100}%`; };
        const fim = (e) => { if (e.pointerId !== ev.pointerId) return; bt.removeEventListener("pointermove", mover); bt.removeEventListener("pointerup", fim); bt.removeEventListener("pointercancel", fim); if (!foi) return; bt.dataset.andou = "1"; if (e.type === "pointerup") { this._sel = k; this._brPor((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, b0); } else this._render(); };
        bt.addEventListener("pointermove", mover); bt.addEventListener("pointerup", fim); bt.addEventListener("pointercancel", fim);
      });
      p4.append(bt);
    }
  }

  // "O que você quer editar aqui?" (29/12/2026): um toque (sem arrastar) num ponto com dois ou mais itens abre a lista deles.
  // Arrastar continua levando o de cima. Ícone ganha de área: com um ícone embaixo do dedo, as áreas grandes não entram.
  _menuAquiItens(x, y, caixa) {
    const els = [...new Set(this.shadowRoot.elementsFromPoint(x, y).map((e) => e.closest?.(".mk, .ar, .br-mk, .ab-mk, .kw, .mk-ex, .rb-mk")).filter((e) => e && caixa.contains(e)))];
    const area = (e) => e.matches(".ar") || (e.matches(".ab-mk") && e.classList.contains("ar")), icones = els.filter((e) => !area(e)), vale = icones.length ? icones : els;
    const vistos = new Map();
    for (const e of vale) { const it = this._menuAquiDe(e); if (it && !vistos.has(it.k)) vistos.set(it.k, it); }
    return [...vistos.values()];
  }
  // Um item da lista a partir do ícone (ou área) dele na planta
  _menuAquiDe(e) {
    const area = e.matches(".ar") || (e.matches(".ab-mk") && e.classList.contains("ar"));
    const k = e.matches(".mk, .ar") && !e.matches(".ab-mk") ? e.dataset.chave : e.matches(".br-mk") ? e.dataset.sel : e.matches(".ab-mk") ? `ab:${String(e.dataset.ab).replace(/~d$/, "")}` : e.matches(".kw") ? `med:${e.dataset.med}` : e.matches(".mk-ex") ? `ex:${e.dataset.extra}` : e.matches(".rb-mk") ? "robo" : null;
    return k ? { k, nome: (e.getAttribute("title") || e.getAttribute("aria-label") || k).split(":")[0].split(" · arraste")[0], icone: e.querySelector("ha-icon")?.getAttribute("icon") || (area ? "mdi:vector-square" : "mdi:circle-medium") } : null;
  }
  // Celular: ícones a menos de um dedo um do outro viram um número; tocar abre a lista deles. O escolhido fica de fora, para
  // dar para arrastar, e aproximar a planta separa todos
  _agrupar() {
    const c = this.shadowRoot.querySelector(".p4");
    if (!c) return;
    c.querySelectorAll(".mk-grupo").forEach((e) => e.remove()); c.querySelectorAll(".junto").forEach((e) => e.classList.remove("junto"));
    const cr = c.getBoundingClientRect();
    if (!cr.width || !window.matchMedia("(max-width: 600px)").matches) return;
    const PERTO = 30, soltos = [...c.querySelectorAll(".mk, .ab-mk:not(.ar)")].filter((e) => !e.matches(".sel, .pisca, .arrastando")).map((e) => { const r = e.getBoundingClientRect(); return { e, x: r.left + r.width / 2 - cr.left, y: r.top + r.height / 2 - cr.top, w: r.width }; }).filter((p) => p.w);
    let g = soltos.map((p) => ({ l: [p], x: p.x, y: p.y }));
    for (let mudou = true; mudou;) { // junta sempre o par mais próximo, até nenhum ficar a menos de um dedo
      mudou = false; let par = null, d0 = PERTO;
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const d = Math.hypot(g[i].x - g[j].x, g[i].y - g[j].y); if (d < d0) { d0 = d; par = [i, j]; } }
      if (par) { const [a, b] = par.map((i) => g[i]), l = [...a.l, ...b.l], m = (k) => l.reduce((s, p) => s + p[k], 0) / l.length; g = g.filter((q) => q !== a && q !== b); g.push({ l, x: m("x"), y: m("y") }); mudou = true; }
    }
    const esc = [...c.querySelectorAll(".mk.sel, .ab-mk.sel:not(.ar)")].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2 - cr.left, r.top + r.height / 2 - cr.top]; });
    for (const q of g) {
      if (q.l.length > 1) for (const [x, y] of esc) { const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy); if (d < PERTO) { const k = PERTO + 2; q.x = x + (d ? (dx / d) * k : k); q.y = y + (d ? (dy / d) * k : 0); } } // o número sai de baixo do ícone escolhido
      const itens = [...new Map(q.l.map((p) => this._menuAquiDe(p.e)).filter(Boolean).map((it) => [it.k, it])).values()];
      if (itens.length < 2) { q.l.slice(1).forEach((p) => p.e.classList.add("junto")); continue; } // dois ícones da mesma janela: fica um
      q.l.forEach((p) => p.e.classList.add("junto"));
      const b = document.createElement("button"), x = (q.x / cr.width) * 100, y = (q.y / cr.height) * 100;
      b.type = "button"; b.className = "mk-grupo"; b.style.left = `${x}%`; b.style.top = `${y}%`; b.textContent = itens.length; b.title = itens.map((it) => it.nome).join(", "); b.setAttribute("aria-label", `${itens.length} itens aqui: ${b.title}`); b.setAttribute("aria-haspopup", "menu");
      if (this._sel === "br:+" || this._brMover || this._marcando != null) b.style.pointerEvents = "none"; // esperando um toque na planta
      b.addEventListener("click", (ev) => { ev.stopPropagation(); this._menuAqui = { novo: true, itens, x, y }; this._menuAquiPor(); });
      c.append(b);
    }
  }
  _menuAquiLigar(caixa) {
    if (!caixa._menuAqui) {
      caixa._menuAqui = true;
      caixa.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0 || this._marcando != null || this._sel === "br:+" || this._brMover || ev.target.closest?.(".menu-aqui, .mk-grupo")) return;
        const x0 = ev.clientX, y0 = ev.clientY, itens = this._menuAquiItens(x0, y0, caixa);
        if (itens.length < 2) return;
        const fim = (e) => {
          if (e.pointerId !== ev.pointerId) return;
          window.removeEventListener("pointerup", fim, true); window.removeEventListener("pointercancel", fim, true);
          if (e.type !== "pointerup" || Math.hypot(e.clientX - x0, e.clientY - y0) > 4) return; // arrastou: não é escolha
          setTimeout(() => { const c = this.shadowRoot.querySelector(".p4"); if (!c) return; const r = c.getBoundingClientRect(); this._menuAqui = { novo: true, itens, x: ((x0 - r.left) / r.width) * 100, y: ((y0 - r.top) / r.height) * 100 }; this._menuAquiPor(); }, 60); // depois do toque normal (que já escolheu o de cima)
        };
        window.addEventListener("pointerup", fim, true); window.addEventListener("pointercancel", fim, true);
      }, true);
    }
    if (this._menuAqui) this._menuAquiPor();
  }
  _menuAquiPor() {
    const c = this.shadowRoot.querySelector(".p4"), m = this._menuAqui;
    this._menuAquiTira?.(); this._menuAquiTira = null; // o de antes (redesenho): sai com os ouvintes dele
    this.shadowRoot.querySelectorAll(".menu-aqui").forEach((e) => e.remove());
    if (!c || !m) return;
    const d = document.createElement("div");
    d.className = `menu menu-aqui${m.novo ? " entra" : ""}`; m.novo = false; d.setAttribute("role", "menu"); d.setAttribute("aria-label", "O que você quer editar aqui?");
    d.style.cssText = "position:fixed;left:0;top:0;z-index:60;min-width:220px;max-width:min(320px,calc(100vw - 16px));max-height:calc(100dvh - 16px);overflow:auto;box-sizing:border-box";
    d.innerHTML = `<div style="padding:6px 12px 4px;font-size:12px;color:var(--secondary-text-color)">O que você quer editar aqui?</div>${m.itens.map((it, i) => `<button class="mi${this._sel === it.k ? " on" : ""}" role="menuitem" data-i="${i}"><ha-icon icon="${this._e(it.icone)}"></ha-icon><span><b>${this._e(it.nome)}</b></span></button>`).join("")}`;
    d.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", (ev) => { ev.stopPropagation(); this._menuAqui = null; this._menuAquiTira?.(); this._menuAquiTira = null; this._sel = m.itens[+b.dataset.i].k; this._render(); }));
    this.shadowRoot.append(d); // solto na tela, não na planta: no celular a planta é baixa e cortava a lista
    { const r = c.getBoundingClientRect(), x = r.left + (m.x / 100) * r.width, y = r.top + (m.y / 100) * r.height, q = { left: d.offsetLeft, top: d.offsetTop, width: d.offsetWidth, height: d.offsetHeight }, cabe = (v, t, max) => Math.max(8, Math.min(v + 8 + t > max - 8 ? v - t - 8 : v + 8, max - t - 8));
      d.style.left = `${cabe(x, q.width, window.innerWidth) - q.left}px`; d.style.top = `${cabe(y, q.height, window.innerHeight) - q.top}px`; d.style.setProperty("--de", `${d.offsetLeft < x ? "100%" : "0"} ${d.offsetTop < y ? "100%" : "0"}`); }
    d.querySelector("button")?.focus({ preventScroll: true });
    const fora = (ev) => { if (ev.composedPath().includes(d)) return; fechar(); };
    const tecla = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); fechar(); } };
    let ligado = false;
    const tira = () => { d.remove(); if (ligado) { this.shadowRoot.removeEventListener("pointerdown", fora, true); document.removeEventListener("keydown", tecla, true); } ligado = false; };
    const fechar = () => { this._menuAqui = null; tira(); if (this._menuAquiTira === tira) this._menuAquiTira = null; };
    this._menuAquiTira = tira;
    setTimeout(() => { if (!d.isConnected) return; ligado = true; this.shadowRoot.addEventListener("pointerdown", fora, true); document.addEventListener("keydown", tecla, true); }, 0);
  }

  _abAbreAoVivo(el, solta = false) {
    const sel = (this._abs || []).find((v) => `ab:${v.id}` === this._sel), x = sel && el.dataset.de === "persiana" ? this._abIntegrada(sel) : sel;
    if (!x) return;
    const c = el.dataset.c === "abre_dir" ? "abre_dir" : "abre";
    if (!("antes" in el.dataset)) el.dataset.antes = x[c] ?? "";
    if (solta) { if (el.dataset.antes === "") delete x[c]; else x[c] = Number(el.dataset.antes); delete el.dataset.antes; return; } // o "change" grava com desfazer
    x[c] = Number(el.value); this._abVer(x, 100);
    const des = el.closest(".ab-abre")?.querySelector(".ab-des"); if (des) des.innerHTML = this._abDesenho(x);
    const o = el.previousElementSibling?.querySelector("output"); if (o) o.value = `${el.value}%`;
    if (!this._abAoVivo) this._abAoVivo = requestAnimationFrame(() => { this._abAoVivo = 0; this._desenharAbs(true); }); // um desenho por quadro
  }

  _arrastarAb(b, a, meio, p4, dir = false) {
    const r2 = (v) => Math.round(v * 100) / 100, lim = (v) => Math.min(99, Math.max(1, v)), k = `ab:${a.id}`;
    const onde = () => { const c = p4.getBoundingClientRect(), q = b.getBoundingClientRect(); return [((q.left + q.width / 2 - c.left) / c.width) * 100, ((q.top + q.height / 2 - c.top) / c.height) * 100]; };
    const por = ([x, y]) => { b.style.marginLeft = ""; b.style.left = `${x}%`; b.style.top = `${y}%`; };
    const gravar = ([x, y]) => { const antes = this._estadoPlanta(); const dv = [r2(x - meio[0]), r2(y - meio[1])]; if (dir) a.direita = { ...(a.direita || {}), desvio: dv }; else a.desvio = dv; this._sel = k; this._render(); this._empilhar(antes); };
    b.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      const ini = onde(), c = p4.getBoundingClientRect();
      let p = null;
      const mover = (e) => {
        if (e.pointerId !== ev.pointerId) return; // segundo dedo não puxa o ícone
        const dx = e.clientX - ev.clientX, dy = e.clientY - ev.clientY;
        if (!p && Math.hypot(dx, dy) < 4) return;
        if (!p) { try { b.setPointerCapture(ev.pointerId); } catch (er) { /* sem captura */ } }
        p = [lim(ini[0] + (dx / c.width) * 100), lim(ini[1] + (dy / c.height) * 100)]; por(p);
      };
      const fim = (e) => {
        if (e.pointerId !== ev.pointerId) return;
        b.removeEventListener("pointermove", mover); b.removeEventListener("pointerup", fim); b.removeEventListener("pointercancel", fim);
        if (!p) return;
        b.dataset.andou = "1"; // arrastou: não vale como toque
        if (e.type === "pointerup") gravar(p); else por(ini);
      };
      b.addEventListener("pointermove", mover); b.addEventListener("pointerup", fim); b.addEventListener("pointercancel", fim);
    });
    b.addEventListener("keydown", (ev) => {
      const s = ev.shiftKey ? 2 : 0.5, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[ev.key];
      if (!d) return;
      ev.preventDefault(); ev.stopPropagation();
      const [x, y] = onde();
      gravar([lim(x + d[0]), lim(y + d[1])]);
      this.shadowRoot.querySelector(`.p4 [data-ab="${CSS.escape(b.dataset.ab)}"]`)?.focus();
    });
  }

  _porIntegrada(x) {
    const M = this._abM, sh = this._sh(), v = M.vaoDe(sh, x), n = v && M.pelaJanela(sh, v, "metalica", new Set((this._abs || []).map((o) => o.id)));
    if (n) {
      if (x.camadas[0]?.cor) n.camadas.forEach((k) => { k.cor = [...x.camadas[0].cor]; }); // a estrutura toda numa cor só (a pessoa muda depois)
      this._abs = [...this._abs, n];
      const panos = this._abPanos(v);
      if (panos.length) this._perguntar({ titulo: "Esta janela já tem cortina", texto: `A persiana integrada entrou. E “${panos[0].nome}”, continua na frente da janela?`,
        botoes: [["tirar", "Tirar a cortina", "pri"], ["deixar", "Deixar a cortina também"]], acao: (q) => q === "tirar" && this._abMudar(() => { this._abs = this._abs.filter((o) => !panos.some((k) => k.id === o.id)); }) });
    }
    else this._msg = { erro: true, texto: "Esta janela está longe das aberturas do projeto: não deu para pôr a persiana integrada." };
  }

  _acaoAb(a, el) {
    const M = this._abM, sh = this._sh(), escolhido = (this._abs || []).find((v) => `ab:${v.id}` === this._sel);
    if (el.dataset.de === "direita" && escolhido) return this._abDireita(escolhido, a, el);
    const x = el.dataset.de === "persiana" && escolhido ? this._abIntegrada(escolhido) : escolhido; // a persiana embutida se ajusta no painel da janela
    if (a === "ab-ver") { if (x) this._abVer(x, Number(el.dataset.v)); this._render(); return false; }
    if (a === "ab-nova" || a === "ab-voltar") { this._abNova = a === "ab-nova" ? Number(el.dataset.i) : null; this._render(); return false; }
    if (a === "ab-tipo-novo") {
      const p = sh.portas[this._abNova], tipo = el.dataset.v, panos = this._abPanos(p), [velha] = panos;
      if (!p) return false;
      const por = () => {
        const igual = tipo === "metalica" && this._abs.find((o) => o.tipo === "metalica" && M.vaoDe(sh, o) === p); // a integrada já existe: só tira a cortina
        if (velha && !igual) { // a mesma peça muda de tipo: o motor e o lugar do ícone continuam
          this._abs = this._abs.filter((o) => o === velha || !panos.includes(o)); this._sel = `ab:${velha.id}`;
          if (velha.tipo !== tipo) this._acaoAb("ab", { dataset: { c: "tipo" }, value: tipo });
          return;
        }
        const n = igual || M.pelaJanela(sh, p, tipo, new Set(this._abs.map((v) => v.id)));
        if (!n) return;
        this._abs = [...this._abs.filter((o) => !panos.includes(o) && o !== n), n]; this._sel = `ab:${n.id}`;
      };
      if (!velha) { por(); this._render(); return true; }
      this._perguntar({ titulo: "Substituir a cortina desta janela?", texto: `“${velha.nome}” (${M.MODELOS[velha.tipo].nome.toLowerCase()}) sai e entra: ${M.MODELOS[tipo].nome.toLowerCase()}. O motor já ligado continua.`,
        botoes: [["sim", "Substituir", "pri"], ["cancelar", "Cancelar", "sec"]], acao: () => this._abMudar(por) });
      return false;
    }
    if (a === "ab-rig") {
      const p = sh.portas[Number(el.dataset.i)], ids = new Set((this._abs || []).map((v) => v.id)), nome = `${p?.nome} ${p?.cat}`;
      const tipo = /port[aã]o|garag|gate/i.test(nome) ? "portao-basculante" : (p?.elevacao || 0) > 30 || (M.ehJanela(p) && !/porta|door/i.test(nome)) ? "janela-correr" : p?.largura > 120 ? "porta-correr" : "porta-abrir", n = p && M.peloVao(sh, p, tipo, ids);
      if (!n) return false;
      this._abs = [...(this._abs || []), n]; this._sel = `ab:${n.id}`; this._render(); return true;
    }
    if (!x) return false;
    if (a === "ab-rig-op") {
      const q = el.dataset.c, v = Number(el.dataset.v), f = x.folhas || [];
      const espelha = () => { x.folhas = f.map((k) => ({ ...k, ...(k.presos ? { presos: k.presos.map((p) => (p.s !== undefined ? { ...p, s: +(1 - p.s).toFixed(3) } : p)) } : {}), f0: +(1 - k.f1).toFixed(3), f1: +(1 - k.f0).toFixed(3), ...(k.eixo !== undefined ? { eixo: 1 - k.eixo } : {}), ...(k.pilha !== undefined ? { pilha: 1 - k.pilha } : {}), ...(k.dobra !== undefined ? { dobra: 1 - k.dobra } : {}), ...(k.corre ? { corre: -k.corre } : {}) })).sort((k, w) => k.f0 - w.f0); };
      if (q === "eixo" && f[0].eixo !== v) espelha();
      else if (q === "corre" && f.length >= 4 && f.length % 2 === 0 && f.every((k) => k.pilha === undefined && k.dobra === undefined)) { // várias folhas: todas para um lado ou metade para cada (P24)
        M.abreNoMeio(f, v); if (x.tipo === "porta-correr" || x.tipo === "porta-correr-6") x.tipo = v === 2 && f.length === 6 ? "porta-correr-6" : "porta-correr"; this._abVer(x, 100);
      }
      else if (q === "corre" && v === 3) { const { entidade, inverter, ...c } = x.camadas[0]; x.ambos = true; x.camadas = [x.camadas[0], x.camadas[1] || { ...c, nome: "Folha da direita" }]; }
      else if (q === "corre") { if (x.ambos) { delete x.ambos; x.camadas = [x.camadas[0]]; } const at = f.find((k) => k.corre) ? (f.find((k) => k.corre).corre > 0 ? 1 : 0) : f[0].pilha ?? f[0].dobra; if (at !== v) espelha(); }
      else if (q === "virar") { // a dobradiça fica no mesmo lugar da parede; muda o lado para onde a folha vai
        [x.p0, x.p1] = [x.p1, x.p0]; espelha();
        const L2 = this._abMed(x), n = [-(x.p1[1] - x.p0[1]) / L2, (x.p1[0] - x.p0[0]) / L2], md = [(x.p0[0] + x.p1[0]) / 2, (x.p0[1] + x.p1[1]) / 2];
        for (let d = 5; d <= 40; d += 5) { const k = (sh.comodos || []).find((w) => M.noPoligono(w.pontos, md[0] + n[0] * d, md[1] + n[1] * d)); if (k) { x.comodo = [k.nome]; break; } }
      } else if (q === "vidro") { x.folhas = f.map(({ vidro: _v, perfil: _p, ...k }) => (v ? { ...k, vidro: true, perfil: _p || [4, 4] } : k)); x.camadas[0].passa = v ? 1 : 0; delete x.camadas[0].textura; x.camadas[0].cor = [...M.CORES_FOLHA[v ? "janela" : M.MODELOS[x.tipo].classe]]; }
      else if (q === "parada") { x.parada = v; this._abVer(x, v); }
      else if (q === "toa-onde") { const t = this._abToalheiro(x); if (t) { t.onde = v; delete t.s; } this._abVer(x, 35); }
      else if (q === "todas") for (const o of this._abs) if (o !== x && M.MODELOS[o.tipo].classe === "porta" && !M.ehVidro(o)) { const c = o.camadas[0], { cor, textura } = x.camadas[0]; c.cor = [...cor]; if (textura) c.textura = { ...textura }; else delete c.textura; }
      this._render(); return true;
    }
    const i = Number(el.dataset.i), c = el.dataset.c, L = this._abMed(x), u = [(x.p1[0] - x.p0[0]) / L, (x.p1[1] - x.p0[1]) / L], r1 = (v) => Math.round(v * 10) / 10;
    const por = (s0, s1) => { const o = x.p0; [x.p0, x.p1] = [s0, s1].map((s) => [r1(o[0] + u[0] * s), r1(o[1] + u[1] * s)]); x.origem = "manual"; };
    if (a === "ab-forma") {
      const v = el.dataset.v, ap = this._abJeito(x).ap;
      if (v === "ponto") { delete x.forma; if (ap === "invisivel") x.aparencia = "icone"; }
      else { x.forma = v; if (ap === "icone") x.aparencia = "invisivel"; }
    }
    else if (a === "ab-ap") x.aparencia = el.dataset.v;
    else if (a === "ab-vol") { if (el.dataset.v === "medio") delete x.volume; else x.volume = el.dataset.v; }
    else if (a === "ab-todas") {
      const quer = this._abTecidos(x).split("+"), l = this._abCortinas(x).map((o) => [o, this._abComTecidos(o, quer, x)]), motores = (c) => c.filter((k) => k.entidade).length;
      const perde = l.filter(([o, c]) => motores(c) < motores(o.camadas)).map(([o]) => `“${o.nome}”`);
      const por = () => l.forEach(([o, c]) => { o.camadas = c; if (x.volume) o.volume = x.volume; else delete o.volume; });
      if (perde.length) { this._perguntar({ titulo: "Usar em todas as cortinas?", texto: `Esta cortina tem menos tecidos. ${perde.join(", ")}: o motor do tecido que sai é desligado da planta.`, botoes: [["sim", "Usar em todas", "pri"], ["cancelar", "Cancelar", "sec"]], acao: () => this._abMudar(por) }); return false; }
      por();
    }
    else if (a === "ab-so") { const l = this._abPanos(M.vaoDe(sh, x)); this._abs = this._abs.filter((o) => o === x || !l.includes(o)); }
    else if (a === "ab-lado") x.divisao = { ...(x.divisao || {}), lado: Number(el.dataset.v) };
    else if (a === "ab-manual") { x.camadas[1].parada = Number(el.dataset.v); }
    else if (a === "ab-icone") { delete x.desvio; if (x.direita) delete x.direita.desvio; this._itemMenu = false; }
    else if (a === "ab-excluir") { const par = this._abIntegrada(x); if (par) this._abs = this._abs.filter((v) => v !== par); this._abs = this._abs.filter((v) => v !== x); this._sel = null; this._itemMenu = false; }
    else if (a === "ab-ok") delete x.conferir;
    else if (a === "ab-mover") { const d = Number(el.dataset.v); por(d, L + d); }
    else if (a === "ab-tirar") { x.camadas.splice(i, 1); }
    else if (a === "ab-mais") {
      const outra = x.camadas[0].passa ? "blackout" : "linho", [f, d] = M.camadasPadrao(x.tipo, ["blackout", "linho"]); // blackout sempre do lado do vidro
      x.camadas = outra === "blackout" ? [f, { ...x.camadas[0], o: d.o }] : [{ ...x.camadas[0], o: f.o }, d];
    } else if (c === "tipo") {
      const par = this._abIntegrada(x), fixa = el.value === "janela-integrada-fixa", junta = fixa || el.value === "janela-integrada", jan = M.MODELOS[x.tipo].classe === "janela", toa = el.value === "porta-abrir-toalheiro";
      if (x.tipo === "porta-abrir" && (toa || el.value === "porta-abrir")) { // a mesma porta: só entra (ou sai) o toalheiro
        if (toa) this._porToalheiro(x); else (x.folhas || []).forEach((f) => delete f.presos);
        this._render(); return true;
      }
      if (junta) { const H = x.z1 - x.z0; if (fixa) { x.bandeira = Math.round(H / 3); x.caixa = Math.round(H * 0.16); } else { delete x.bandeira; delete x.caixa; } } // parte fixa: 1/3 da altura e caixa de 16% (J12: 50 e 24 de 150)
      if (par && !junta) this._abs = this._abs.filter((o) => o !== par); // outro tipo de janela: sem a persiana embutida
      if ((junta && x.tipo === "janela-correr") || (!junta && par && el.value === x.tipo)) { // a janela já serve (a integrada é sempre de correr, 2 folhas): só entra (ou sai) a persiana
        if (junta && !par) this._porIntegrada(x);
        this._render(); return true;
      }
      const v = junta ? "janela-correr" : toa ? "porta-abrir" : el.value, m = M.MODELOS[v];
      if (!m?.pronto) return false;
      if (this._abRig(x)) {
        const vao = M.vaoDe(sh, x) || { x: (x.p0[0] + x.p1[0]) / 2, y: (x.p0[1] + x.p1[1]) / 2, largura: L, altura: x.z1 - x.z0, elevacao: x.z0, angulo: Math.atan2(u[1], u[0]) }, n = M.peloVao(sh, vao, v, new Set(), {});
        if (!n) return false;
        const { entidade, inverter } = x.camadas[0], cor = M.MODELOS[x.tipo].classe === m.classe && !M.ehVidro(x) === !M.ehVidro(n) ? { cor: x.camadas[0].cor, ...(x.camadas[0].textura ? { textura: x.camadas[0].textura } : {}) } : {};
        x.tipo = v; x.folhas = n.folhas; x.giro = n.giro; delete x.abre; x.camadas = [{ ...n.camadas[0], ...cor, ...(entidade && !m.fixa ? { entidade } : {}), ...(inverter ? { inverter } : {}) }];
        if (junta) this._porIntegrada(x);
        if (toa) this._porToalheiro(x);
        this._render(); return true;
      }
      const antes = M.MODELOS[x.tipo], motor = x.camadas.map(({ entidade, inverter }) => ({ ...(entidade ? { entidade } : {}), ...(inverter ? { inverter } : {}) }));
      const cor0 = ["rolo", "mista"].includes(x.tipo) && ["rolo", "mista"].includes(v) && x.camadas[0].cor; // a mesma persiana, agora dividida (ou inteira)
      x.tipo = v; delete x.conferir; if (v !== "centro") delete x.abre_dir; if (!m.partes) delete x.divisao;
      if (antes.classe !== m.classe || m.classe === "persiana") {
        x.camadas = M.camadasPadrao(v).map((k, n) => ({ ...k, ...(cor0 ? { cor: [...cor0] } : {}), ...(motor[n] || {}) }));
        const vao = M.vaoDe(sh, x);
        if (vao && (antes.classe !== m.classe || v === "metalica")) { // cortina vai até o chão, persiana fica na janela: o tamanho muda junto
          const s = M.pelaJanela(sh, vao, v);
          if (v === "metalica") this._abs = this._abs.filter((o) => o === x || o.tipo !== "metalica" || M.vaoDe(sh, o) !== vao);
          if (s) { if (/^(Cortina|Persiana( integrada)?) · /.test(x.nome)) x.nome = s.nome; x.p0 = s.p0; x.p1 = s.p1; x.z0 = s.z0; x.z1 = s.z1; x.origem = "janela"; }
        }
      }
    } else if (c === "tecidos") {
      const quer = String(el.value || "").split("+").filter(Boolean);
      if (!quer.length) return false;
      x.camadas = this._abComTecidos(x, quer);
    } else if (c === "tecido") { const { entidade, inverter, o } = x.camadas[i]; x.camadas[i] = { ...M.novaCamada(el.value, o), ...(entidade ? { entidade } : {}), ...(inverter ? { inverter } : {}) }; }
    else if (c === "entidade") { const v = String(el.value || "").trim(); if (v) x.camadas[i].entidade = v; else { delete x.camadas[i].entidade; delete x.camadas[i].inverter; } }
    else if (c === "cor") { if (/^#[0-9a-f]{6}$/i.test(el.value)) delete x.camadas[i].textura, x.camadas[i].cor = el.value.slice(1).match(/../g).map((h) => parseInt(h, 16)); }
    else if (c === "cor-tudo") { // janela com persiana integrada: a mesma cor na estrutura toda
      if (/^#[0-9a-f]{6}$/i.test(el.value)) { const cor = el.value.slice(1).match(/../g).map((h) => parseInt(h, 16)), par = this._abIntegrada(x); delete x.camadas[0].textura; x.camadas[0].cor = cor; if (par) par.camadas.forEach((k) => { k.cor = [...cor]; }); }
    }
    else if (c === "caixa" || c === "bandeira") {
      const v = Math.round(parseFloat(String(el.value).replace(",", ".")));
      if (Number.isFinite(v)) { if (c === "bandeira" && v <= 0) delete x.bandeira; else x[c] = c === "caixa" ? Math.min(40, Math.max(6, v)) : Math.max(0, v); }
    }
    else if (c === "toa-cor" || c === "toa-z0" || c === "toa-h") {
      const t = this._abToalheiro(x);
      if (t && c === "toa-cor" && /^#[0-9a-f]{6}$/i.test(el.value)) t.cor = el.value.slice(1).match(/../g).map((h) => parseInt(h, 16));
      else if (t) { const v = Math.round(parseFloat(String(el.value).replace(",", "."))), h = t.z1 - t.z0; if (Number.isFinite(v)) { if (c === "toa-z0") { t.z0 = Math.min(200, Math.max(0, v)); t.z1 = t.z0 + h; } else t.z1 = t.z0 + Math.min(150, Math.max(20, v)); } }
      this._abVer(x, 35);
    }
    else if (c === "inverter") { if (el.checked) x.camadas[i].inverter = true; else delete x.camadas[i].inverter; }
    else if (c === "dois-lados") { if (el.checked) x.abre_dir = M.ateOnde(x); else delete x.abre_dir; this._abVer(x, 100); }
    else if (c === "giro" || c === "abre" || c === "abre_dir") { // já mostra aberta, para ver o efeito
      const v = Math.round(parseFloat(String(el.value).replace(",", "."))), [a0, a1] = c === "giro" ? [10, 180] : [5, 100];
      if (Number.isFinite(v)) { x[c] = Math.min(a1, Math.max(a0, v)); this._abVer(x, 100); }
    }
    else if (c === "icone") { const v = String(el.value || "").trim(); if (/^[a-z0-9]+:[a-z0-9-]+$/i.test(v)) x.icone = v; else delete x.icone; }
    else if (c === "w" || c === "h") { const v = parseFloat(String(el.value).replace(",", ".")); if (Number.isFinite(v)) x[c] = Math.min(100, Math.max(1, v)); }
    else if (c === "manual-larg") { const v = parseFloat(String(el.value).replace(",", ".")); if (Number.isFinite(v)) x.divisao = { ...(x.divisao || {}), largura: Math.round(Math.min(L - 10, Math.max(10, v))) }; }
    else if (c === "nome") x.nome = String(el.value || "").trim() || x.nome;
    else {
      const v = parseFloat(String(el.value).replace(",", "."));
      if (Number.isFinite(v)) {
        if (c === "largura" && v >= 20 && v <= 1500) por((L - v) / 2, (L + v) / 2);
        else if (c === "z0" && v >= 0 && v < x.z1 - 10) x.z0 = v;
        else if (c === "z1" && v > x.z0 + 10) x.z1 = Math.min(v, Math.max(sh.alturaParede || 0, ...(sh.paredes || []).map((w) => w[4] || 0)) || 800);
      }
    }
    this._render();
    return true;
  }

  // Título da saudação como o card vai mostrar (automático ou o texto escolhido; {saudacao} = Bom dia / Boa tarde / Boa noite)
  _tituloSaudacao(o) {
    const h = new Date().getHours();
    const auto = h >= 5 && h < 12 ? "☀️ Bom dia!" : h >= 12 && h < 18 ? "🌤️ Boa tarde!" : "🌙 Boa noite!";
    const texto = String(o?.texto || "").trim();
    return texto ? texto.replace(/\{saudacao\}/gi, auto.replace(/^\S+\s+/, "").replace(/!$/, "")) : auto;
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

  // Texto da saudação (o antigo, de uma linha com marcar texto/hora/data, vira o mesmo texto em linhas)
  _modeloSaudacao(o) {
    if (typeof o?.modelo === "string") return o.modelo;
    return [o?.titulo === false ? null : (String(o?.texto || "").trim() || "{emoji} {saudacao}!"),
      o?.hora === false ? null : "{hora}", o?.data === false ? null : "Hoje é {data}."].filter((v) => v !== null).join("\n");
  }

  _corpoSaudacao(o) {
    const tag = { hora: ["span class=\"hh\"", "span"], data: ["small", "small"], titulo: ["b", "b"] };
    return this._modeloSaudacao(o).split(/\r?\n/).filter((l) => l.trim())
      .map((l) => { const [a, f] = tag[this._estiloLinha(l)]; return `<${a}>${this._e(this._marcasSaudacao(l))}</${f}>`; }).join("");
  }

  _limpaModelo(v) { return String(v || "").replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, ""); }

  _salvarModelo(v) {
    const antes = this._estadoPlanta(), o = this._extras.saudacao.op || (this._extras.saudacao.op = {});
    o.modelo = this._limpaModelo(v);
    delete o.texto; delete o.titulo; delete o.hora; delete o.data;
    this._empilhar(antes);
  }

  // Natal (1.0.6): a tomada da árvore liga o Natal (as imagens ficam na aba Imagens, faixa Natal)
  // Natal (1.0.6): painel da aba Imagens (botão "Natal" da faixa); é o único lugar de ligar e desligar a decoração.
  _painelNatal() {
    const nat = this._natalEd(), nome = this._decNome(), imN = (this._imgsNatal || []).filter((i) => !(this._apagar || []).includes(i.arquivo));
    const comPar = imN.filter((i) => this._natalPar(i.arquivo)).length, ativo = nat.ativo === true;
    const us = this._sh()?.pecas || [], dec = new Set(this._decPecas());
    const feitas = this._gerados?.natal_pecas || this._cfg?.imagens?.natal?.pecas_mascara;
    const mudou = us.length && Array.isArray(feitas) && JSON.stringify([...dec].sort()) !== JSON.stringify([...feitas].sort());
    const lista = [...us].sort((a, b) => (dec.has(b.id) - dec.has(a.id)) || a.nome.localeCompare(b.nome, "pt-BR"));
    return `<div class="sec"><h4 style="margin-top:0">Decoração de época</h4>
        <label class="lig-c"><span>Nome</span><input type="text" class="dec-nome" data-a="natal-nome" value="${this._e(nat.nome || "")}" placeholder="Natal" maxlength="30" spellcheck="false"></label>
        <label class="chk"><input type="checkbox" data-a="natal-ativo" ${ativo ? "checked" : ""}> ${this._e(nome)} ligado agora</label>
        <small class="sub-t">${ativo ? `Marcado: a planta usa as imagens de ${this._e(nome)} e mostra as peças da decoração. Desmarque e salve quando tirar a decoração.` : `Desmarcado: a planta é a de sempre. Marque e salve quando montar a decoração.`}</small></div>
      <div class="sec"><h4>Imagens</h4><small class="sub-t">${imN.length ? `${imN.length} ${imN.length === 1 ? "imagem" : "imagens"} de ${this._e(nome)}, ${comPar} com par.` : `Nenhuma imagem de ${this._e(nome)} ainda.`} Cada uma troca a imagem normal do par. Toque numa delas para ver o par e se é imagem RGB.</small></div>
      <div class="sec"><h4>Peças da decoração</h4>
        <small class="sub-t">Móveis do projeto (Sweet Home) que só existem com a decoração ligada: entram e saem do verde do robô e da vista de cima.</small>
        ${!us.length ? `<p class="nota">Importe o .sh3d de novo (Projeto 3D) para escolher as peças. Até lá, valem as com "Natal" no nome.</p>`
          : `<div class="dec-lista">${lista.map((u) => `<label class="chk"><input type="checkbox" data-a="natal-peca" data-k="${this._e(u.id)}" ${dec.has(u.id) ? "checked" : ""}> ${this._e(u.nome)}${u.grupo ? ` <small class="sub-t">grupo</small>` : ""}</label>`).join("")}</div>`}
        ${mudou ? `<p class="aviso">As peças mudaram: gere de novo a máscara (Projeto 3D) para o verde do robô seguir a escolha.</p>` : ""}</div>
      <div class="sec"><h4>Pisca-pisca</h4><small class="sub-t">Qualquer luz pode piscar: na aba Planta, abra a luz (a imagem dela acesa), escolha a entidade e marque "Piscar quando ligada". Lá também ficam o jeito, o tempo e o brilho.</small></div>`;
  }

  _ladoExtra(k, borda) {
    const x = this._extras[k], o = x.op || (x.op = {});
    const chk = (c, rot) => `<label class="op chk-l"><input type="checkbox" data-a="ex-op" data-x="${k}" data-c="${c}" ${o[c] === false ? "" : "checked"}>${rot}</label>`;
    const tam = `<div class="g"><span>Tamanho</span><small class="sub-t">Puxe o canto amarelo na planta (agora: ${Math.round((x.escala || 1) * 100)}%). O texto é redesenhado no tamanho novo: continua nítido.</small></div>`;
    const bts = `<div class="bts"><button class="bt sec" data-a="ex-esconder" data-x="${k}">Esconder</button><button class="bt sec" data-a="ex-padrao" data-x="${k}">Voltar ao padrão</button></div>`;
    if (k === "saudacao") {
      return `<aside class="lado">${borda}<h3>Saudação</h3><small class="sub-t">fica sempre na planta</small>
        <div class="g"><label class="lig-c"><span>Texto (cada linha aqui é uma linha na planta)</span>
          <textarea class="txt modelo" rows="5" data-a="ex-op" data-x="saudacao" data-c="modelo" spellcheck="false">${this._e(this._modeloSaudacao(o))}</textarea></label>
          <div class="ins"><span>Inserir:</span><button type="button" data-t="{emoji}">☀️ emoji do horário</button><button type="button" data-t="{saudacao}">Bom dia / tarde / noite</button><button type="button" data-t="{hora}">Hora</button><button type="button" data-t="{data}">Data</button><button type="button" data-t="{semana}">Dia da semana</button></div>
          <small class="sub-t">A linha com a hora sai grande; a com a data ou o dia da semana sai pequena; as outras saem como título. Apague a linha para tirar.</small></div>
        <div class="g"><span>Aparência</span><div class="seg">${[["1", "Com fundo"], ["0", "Só o texto"]].map(([v, r]) => `<button data-a="ex-op" data-x="saudacao" data-c="fundo" data-v="${v}" class="${(o.fundo === false ? "0" : "1") === v ? "on" : ""}">${r}</button>`).join("")}</div></div>
        ${tam}${bts}</aside>`;
    }
    // textos (14/12/2026): Padrão / Texto próprio / Só o símbolo, para o contador e para o botão
    const lt = this._luzModos(o);
    const modo = (c, atual, rotPad, campo, valor, ex) => `<div class="seg">${[["padrao", "Padrão"], ["proprio", "Texto próprio"], ["simbolo", "Só o símbolo"]].map(([v, r]) => `<button data-a="ex-modo" data-x="luzes" data-c="${c}" data-v="${v}" class="${atual === v ? "on" : ""}" aria-pressed="${atual === v}">${r}</button>`).join("")}</div>
        ${atual === "proprio" ? `<label class="lig-c"><input class="txt" data-a="ex-op" data-x="luzes" data-c="${campo}" value="${this._e(valor || "")}" placeholder="${this._e(ex)}" aria-label="Texto"></label><small class="sub-t">Aparece igual com 1 ou mais luzes (não muda para o singular).</small>` : `<small class="sub-t">${atual === "simbolo" ? "Só o ícone" : rotPad}.</small>`}`;
    return `<aside class="lado">${borda}<h3>Luzes acesas</h3><small class="sub-t">aparece só quando há luz acesa</small>
      <div class="g"><span>Mostrar</span><div class="chks">${chk("contador", "Quantas luzes estão acesas")}${chk("botao", "Botão de desligar todas")}</div></div>
      ${o.contador === false ? "" : `<div class="g"><span>Texto do contador</span>${modo("modo_contador", lt.mc, "Ícone, número e \"luzes acesas\"", "texto_contador", o.texto_contador, "ex.: ligadas")}</div>`}
      ${o.botao === false ? "" : `<div class="g"><span>Texto do botão</span>${modo("modo_botao", lt.mb, "Ícone e \"Desligar todas\"", "texto_botao", o.texto_botao, "ex.: Apagar tudo")}</div>`}
      ${tam}${bts}</aside>`;
  }

  // Visual do card (vale para a casa toda): posição livre (como sempre), resumo nos cantos ou ilha compacta
  _ladoVisual() {
    const v = this._extras.visual.resumo || "cantos";
    const op = (k, ic, t, sub) => `<button class="opc${v === k ? " on" : ""}" data-a="visual-resumo" data-v="${k}" aria-pressed="${v === k}"><ha-icon icon="${ic}"></ha-icon><span><b>${t}</b><small>${sub}</small></span></button>`;
    return `<aside class="lado">
      <div class="cab"><span class="av"><ha-icon icon="mdi:view-dashboard-outline"></ha-icon></span><div class="nm"><h3>Visual do card</h3><small class="sub-t">vale para a casa toda</small></div></div>
      <div class="g"><span>Resumo da casa</span><div class="opcs">
        ${op("cantos", "mdi:page-layout-header", "Faixa no topo (padrão)", "uma faixa acima da planta: hora e saudação à esquerda, luzes acesas e Desligar todas no meio, robô e engrenagem à direita")}
        ${op("ilha", "mdi:dock-bottom", "Ilha compacta", "tudo numa barra só, embaixo da planta; a planta fica mais livre")}
        ${op("livre", "mdi:cursor-move", "Posição livre", "saudação, luzes acesas e indicadores onde você colocou na planta (o visual antigo)")}
        <button class="opc" disabled><ha-icon icon="mdi:floor-plan"></ha-icon><span><b>Por cômodos</b><small>em breve: controles de cada cômodo (junto com o 3D)</small></span></button></div>
        <small class="sub-t">Na faixa e na ilha, a saudação, as luzes acesas e os indicadores saem da planta; a posição livre deles fica guardada para quando você voltar. A escolha vale depois de Salvar.</small></div>
      <div class="g"><span>O que aparece</span><small class="sub-t">Saudação e Luzes acesas continuam com os textos e as opções de cada uma, em Itens.</small></div>
    </aside>`;
  }

  // Versões guardadas pela integração a cada Salvar (as 20 últimas), com "voltar para esta"
  _quandoVersao(a) {
    const m = String(a).match(/config-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]}` : a;
  }

  async _carregarVersoes() {
    if (this._carregandoV) return;
    this._carregandoV = true;
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/historico", casa: this._casa });
      this._versoes = r?.versoes || [];
    } catch (e) {
      this._versoes = [];
      this._msg = { erro: true, texto: this._erroTexto(e, "Não deu para ler as versões salvas.") };
    }
    this._carregandoV = false;
    this._render();
  }

  _versoesHtml() {
    if (!this._versoes) { this._carregarVersoes(); return `<p class="nota">Carregando…</p>`; }
    if (!this._versoes.length) return `<p class="nota">Nenhuma ainda: cada Salvar guarda a configuração de antes.</p>`;
    return `<p class="nota">Cada Salvar guarda a planta de antes, com as imagens dela. Voltar troca a planta inteira, e a de agora também fica guardada. Sem nome, ficam só as 3 últimas; com nome (lápis), ela não some.</p>
      <div class="vers"><div class="ver-l atual"><span><b>Agora</b><small>a planta salva que está em uso</small></span><span class="tag ok">atual</span></div>${[...this._versoes.filter((v) => v.nome), ...this._versoes.filter((v) => !v.nome).slice(0, this._versoesTodas ? undefined : 3)].map((v) => `<div class="ver-l"><span><b>${v.nome ? this._e(v.nome) : this._quandoVersao(v.arquivo)}</b><small>${v.nome ? `guardada · ${this._quandoVersao(v.arquivo)} · ` : ""}${v.ruim ? "arquivo com defeito" : `${v.botoes != null ? `${v.botoes} botões` : "configuração salva"}${v.imagens ? ` · ${v.imagens} imagens` : ""}${v.forcado ? " · guardada antes de salvar por cima" : ""}`}</small></span>
        <span class="ver-b">${v.ruim ? "" : `<button class="ib" data-a="versao-nome" data-k="${this._e(v.arquivo)}" title="${v.nome ? "Mudar o nome" : "Dar nome e guardar"}" aria-label="${v.nome ? "Mudar o nome" : "Dar nome e guardar"}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button><button class="bt sec${this._restaurando === v.arquivo ? " perigo" : ""}" data-a="versao" data-k="${this._e(v.arquivo)}">${this._restaurando === v.arquivo ? "Confirmar: voltar" : "Voltar para esta"}</button>`}</span></div>`).join("")}${(() => { const n = this._versoes.filter((v) => !v.nome).length - 3; return n > 0 ? `<button class="bt neu" data-a="versoes-todas">${this._versoesTodas ? "Mostrar só as 3 últimas" : `Mostrar mais ${n}`}</button>` : ""; })()}</div>`;
  }


  _ladoBotao(sel, borda) {
    const seg = (a, atual, ops) => `<div class="seg">${ops.map(([v, r]) => `<button data-a="${a}" data-v="${v}" class="${atual === v ? "on" : ""}">${r}</button>`).join("")}</div>`;
    const num = (k, r, v) => `<label><small>${r}</small><input type="number" step="0.1" data-a="bt-num" data-k="${k}" value="${v}"></label>`;
    const LIGA = [...CO_LIGA, ...CO_APARELHOS]; // o botão também pode ser um aparelho ou um atalho
    let luzHtml = "";
    if (sel.luz) {
      // Painel da luz (13/12/2026, revisto): escolha rápida por miniaturas, como antes. Tocar marca ou desmarca; duas
      // imagens = duas marcadas. Imagem "Mapa" (pintada na cor de uma lâmpada) numa tecla sem cor vai para a lâmpada com
      // cor ligada a esta tecla (Led RGB atrás da tecla: entidade própria, energia na tecla), nunca para a tecla.
      const main = sel.luz, grupo = this._grupoLuzes(sel), L = this._e(main);
      if (this._buscaThSel !== sel.chave) { this._buscaTh = ""; this._buscaThSel = sel.chave; } // outro botão: busca limpa
      const ligDe = (n) => this._lig.luzes[n] || {};
      const lig = ligDe(main);
      const nomeE = (e) => coNome(this._hass.states[e], e, e);
      const opcoesSel = this._hass.states[lig.color_entity]?.attributes?.options || [];
      const comSeletor = lig.opcoes?.cor ?? !!lig.color_entity; // a caixinha marcada já pede o seletor (antes de escolher a entidade)
      // imagens da faixa da decoração também (a árvore acesa, um pisca-pisca): escolhida aqui, vira luz só da decoração
      const ehDec = (a) => /\(natal\)\.[a-z0-9]+$/i.test(a);
      const vivas = [...this._imgsVivas(), ...(this._imgsNatal || []).filter((i) => !(this._apagar || []).includes(i.arquivo))];
      const usada = (e) => ["acesa", "cor", "mapa"].includes(e?.tipo);
      const luzDe = (a) => (this._esc[a]?.luz || this._nomeDoArquivo(a, true)).trim();
      const doGrupo = (a) => usada(this._esc[a]) && grupo.includes(luzDe(a));
      const ordem = (im) => doGrupo(im.arquivo) ? 0 : usada(this._esc[im.arquivo]) ? 2 : 1;
      const imgs = vivas.filter((im) => !["base", "cima"].includes(this._esc[im.arquivo]?.tipo)).sort((a, b) => ordem(a) - ordem(b));
      const marcadas = imgs.filter((im) => doGrupo(im.arquivo));
      // busca (13/12/2026): pelo nome da imagem, pelo arquivo, pelo botão onde ela está ou "rgb". Filtra sem redesenhar
      // (_filtrarTh), para não atrapalhar quem está digitando.
      const buscaDe = (im) => this._normBusca([this._nomeDoArquivo(im.arquivo), im.arquivo, luzDe(im.arquivo), this._lig.luzes[luzDe(im.arquivo)]?.botao, this._ehRgb(im.arquivo) ? "rgb" : "", ehDec(im.arquivo) ? `decoracao ${this._decNome()}` : ""].filter(Boolean).join(" "));
      const numDe = (a) => marcadas.findIndex((im) => im.arquivo === a) + 1;
      const th = (im, i) => {
        const a = im.arquivo, e = this._esc[a] || {}, on = doGrupo(a), n = on ? luzDe(a) : "", k = this._e(a);
        const ent = on ? ligDe(n).entity : "";
        const rgb = this._ehRgb(a);
        const info = on ? (e.tipo === "cor" && comSeletor && e.cor ? `<em>${this._e(e.cor)}</em>` : e.tipo === "mapa" ? `<em>RGB · ${this._e(ent ? nomeE(ent) : "falta o controle")}</em>` : "")
          : usada(e) ? `<em class="outra">${rgb ? "RGB · " : ""}em: ${this._e(this._lig.luzes[luzDe(a)]?.botao || luzDe(a))}</em>` : rgb ? `<em>RGB</em>` : ehDec(a) ? `<em>${this._e(this._decNome())}</em>` : "";
        return `<button class="th${on ? " on" : ""}${rgb ? " rgb" : ""}" data-a="th" data-k="${k}" data-q="${this._e(buscaDe(im))}" data-i="${i}"${on ? ` data-n="${numDe(a)}"` : ""} aria-pressed="${on}" title="${k}${rgb ? " · imagem RGB" : ""}"><img data-arq="${k}" src="${this._e(im.miniatura || im.url)}" alt="" loading="lazy"><span>${this._e(this._nomeDoArquivo(a))}</span>${info}</button>`;
      };
      const limTh = Math.max(6, marcadas.length);
      // Cores fixas (13/12/2026): a cor de cada foto sai das opções da entidade do seletor, escolhida pela pessoa.
      // Nada de adivinhar pelo nome do arquivo. Sem seletor escolhido, as fotos não mostram cor nenhuma.
      const corSel = (im) => {
        const a = im.arquivo, e = this._esc[a] || {};
        if (!comSeletor || e.tipo !== "cor" || luzDe(a) !== main || !lig.color_entity) return "";
        const fora = e.cor && !opcoesSel.includes(e.cor) ? [e.cor] : [];
        if (!opcoesSel.length && !fora.length) return `<p class="falta esc-c">O seletor escolhido não tem opções.</p>`;
        return `<div class="esc-c"><label class="esc-cor"><span>Cor desta foto</span><select data-a="img-cor-sel" data-k="${this._e(a)}"><option value="" ${e.cor ? "" : "selected"}>— escolha —</option>${[...opcoesSel, ...fora].map((c) => `<option value="${this._e(c)}" ${c === e.cor ? "selected" : ""}>${this._e(c)}${fora.includes(c) ? " (não existe no seletor)" : ""}</option>`).join("")}</select></label>${e.cor ? "" : `<p class="falta">Escolha a cor desta foto.</p>`}</div>`;
      };
      const ctlRgb = (im, i) => {
        const n = luzDe(im.arquivo);
        if (n === main || !grupo.includes(n) || this._esc[im.arquivo]?.tipo !== "mapa") return "";
        const pri = marcadas.findIndex((x) => luzDe(x.arquivo) === n);
        if (pri !== i) return `<small class="esc-c">Mesma cor da Imagem ${pri + 1}.</small>`;
        const g = ligDe(n);
        return `<div class="esc-c">${this._campoEnt(n, "entity", "Controle RGB: lâmpada ou grupo que dá a cor", ["light"])}
          ${g.entity ? `<small class="sub-t">Tocar liga e desliga ${this._e(nomeE(lig.entity || sel.chave))}; segurar abre ${this._e(nomeE(g.entity))} para escolher a cor.</small>` : `<p class="falta">Escolha o controle RGB: a lâmpada ou o grupo que dá a cor desta imagem.</p>`}</div>`;
      };
      const tipoDe = (a) => this._ehRgb(a) ? `<span class="selo rgb">RGB</span>` : this._esc[a]?.tipo === "cor" && comSeletor ? `<small>cor fixa</small>` : `<small>comum</small>`;
      // luz que muda de cor com foto comum: a planta acende, mas não mostra a cor (28/12/2026)
      const faltaRgb = marcadas.length && !comSeletor && !marcadas.some((im) => this._ehRgb(im.arquivo) || this._esc[im.arquivo]?.tipo === "mapa") && this._capEnt(lig.entity).cor;
      const secImgs = `<div class="sec"><h4>Imagens que acendem · ${marcadas.length}${imgs.length > limTh || this._verTodas ? ` <a data-a="ver-todas">${this._verTodas ? "Ver menos" : `Ver todas (${imgs.length})`}</a>` : ""}</h4>
          ${marcadas.length ? `<ol class="esc-l">${marcadas.map((im, i) => `<li><div class="esc-r"><b>Imagem ${i + 1}</b><span title="${this._e(im.arquivo)}">${this._e(this._nomeDoArquivo(im.arquivo))}</span>${tipoDe(im.arquivo)}<button class="x" data-a="th" data-k="${this._e(im.arquivo)}" aria-label="Tirar a imagem ${i + 1}" title="Tirar deste botão"><ha-icon icon="mdi:close"></ha-icon></button></div>${ctlRgb(im, i)}${corSel(im)}</li>`).join("")}</ol>` : imgs.length ? `<p class="falta">Nenhuma imagem escolhida: toque nas miniaturas.</p>` : ""}
          ${faltaRgb ? `<p class="dica" style="color:var(--co-aviso-texto)">Esta luz muda de cor, mas a foto é comum: a planta não mostra a cor. Gere a imagem RGB desta luz no Co-Render (coluna “Muda de cor”) e marque “Imagem RGB” na aba Imagens.</p>` : ""}
          ${imgs.length > 6 ? `<label class="campo busca-c busca-th-c"><ha-icon icon="mdi:magnify"></ha-icon><input class="busca-th" type="search" placeholder="Procurar imagem" aria-label="Procurar imagem" value="${this._e(this._buscaTh || "")}"></label>` : ""}
          <div class="mini mini-th" data-lim="${limTh}" data-todas="${this._verTodas ? 1 : ""}">${imgs.map(th).join("")}</div>
          <p class="nota th-vazia" role="status" hidden></p>
          ${imgs.length ? `<div class="dica">Toque para escolher ou tirar. Pode escolher quantas quiser, comuns e RGB juntas.</div>` : `<div class="dica">Nenhuma imagem: envie na aba Imagens.</div>`}
          </div>`;
      const outrasLuzes = [...new Set(grupo.slice(1).map((n) => ligDe(n).entity).filter((e) => String(e || "").startsWith("light.") && e !== sel.chave))];
      const segAtual = this._segurarDe(sel, outrasLuzes);
      const secSegurar = outrasLuzes.length >= 2 ? `<div class="sec"><h4>Ao segurar o botão</h4>
          <select class="larga" data-a="segurar" aria-label="Ao segurar o botão, abrir">${[["", `Detalhes de ${nomeE(sel.chave)}`], ...outrasLuzes.map((e) => [e, `Cor e brilho de ${nomeE(e)}`])]
            .map(([v, r]) => `<option value="${this._e(v)}" ${v === segAtual ? "selected" : ""}>${this._e(r)}</option>`).join("")}</select>
          <small class="sub-t">Abre os detalhes do Home Assistant da entidade escolhida.</small></div>` : "";
      const iguais = Object.entries(this._lig.luzes).filter(([n, x]) => n !== main && x.entity && x.entity === lig.entity && !grupo.includes(n)).map(([n]) => n);
      luzHtml = `
        <div class="sec"><h4>Entidade</h4>${this._campoEnt(main, "entity", "Entidade do botão: luz, interruptor, ar, cortina, TV, cena…", marcadas.some((im) => luzDe(im.arquivo) === main && this._esc[im.arquivo].tipo === "mapa") ? ["light"] : LIGA)}
          ${iguais.length ? `<small class="sub-t">Mesma entidade de: ${this._e(iguais.join(", "))}. As luzes acendem juntas, num botão só.</small>` : ""}
          ${(() => { const dec = (lig.opcoes?.decoracao ?? /natal/i.test(main)) === true;
            return `<div class="g"><label class="op chk-l"><input type="checkbox" data-a="lig-op" data-l="${L}" data-o="decoracao" ${dec ? "checked" : ""}>Faz parte da decoração “${this._e(this._decNome())}”</label>
              <small class="sub-t">${dec ? "Só aparece na planta com a decoração ligada (aba Imagens, faixa da decoração)." : "Marque na luz de uma decoração de época (árvore, pisca-pisca)."}</small></div>
            ${dec ? "" : `<div class="g"><label class="op chk-l"><input type="checkbox" data-a="lig-op" data-l="${L}" data-o="cor" ${comSeletor ? "checked" : ""}>Muda de cor por um seletor (uma imagem por cor)</label>
            ${comSeletor ? `<div class="sub">${this._campoEnt(main, "color_entity", "Seletor de cor", ["input_select", "select"])}${opcoesSel.length ? `<div class="dica">Opções: ${this._e(opcoesSel.join(", "))}</div>` : ""}</div>` : ""}</div>`}`; })()}
          <div class="g"><label class="op chk-l"><input type="checkbox" data-a="lig-op" data-l="${L}" data-o="piscar" ${lig.opcoes?.piscar ? "checked" : ""}>Piscar quando ligada (pisca-pisca)</label>
            ${lig.opcoes?.piscar ? (() => { const o = lig.opcoes, modo = o.piscar_modo || "colorido", t = +o.piscar_tempo || 3.6, b = +o.piscar_brilho || 100;
              return `<div class="sub pisca-op"><label class="lig-c"><span>Jeito</span><select data-a="lig-pisca" data-l="${L}" data-o="piscar_modo">${[["colorido", "Colorido (troca as cores)"], ["suave", "Suave (acende devagar, vai aumentando)"], ["pisca", "Pisca (liga e desliga)"], ["aleatorio", "Aleatório (mistura os três)"]].map(([v, r]) => `<option value="${v}" ${modo === v ? "selected" : ""}>${r}</option>`).join("")}</select></label>
                <label class="lig-c"><span>Tempo de cada ciclo: <b>${String(t).replace(".", ",")} s</b></span><input type="range" min="1" max="10" step="0.5" value="${t}" data-a="lig-pisca" data-l="${L}" data-o="piscar_tempo" aria-label="Tempo de cada ciclo, em segundos"></label>
                <label class="lig-c"><span>Brilho: <b>${b}%</b></span><input type="range" min="10" max="100" step="5" value="${b}" data-a="lig-pisca" data-l="${L}" data-o="piscar_brilho" aria-label="Brilho, em porcentagem"></label></div>`; })() : ""}</div>
          </div>${secImgs}${secSegurar}`;
    } else {
      const ic = this._icons.find((i) => i.entity === sel.chave);
      luzHtml = `<div class="sec"><h4>Entidade</h4>${this._campoBusca(`data-a="ic-ent" data-k="${this._e(sel.chave)}"`, sel.chave, "Entidade deste botão", this._domsDoItem(ic, sel.chave))}
        <small class="sub-t">Trocar a entidade mantém o lugar, o tamanho, o formato, o ícone e a aparência.</small>
        <p class="nota">Botão da planta anterior (sem imagem de luz): dá para trocar a entidade, o jeito e o lugar.</p></div>`;
    }
    const nome = sel.luz
      ? `<input class="nome-luz" data-a="luz-nome" data-l="${this._e(sel.luz)}" value="${this._e(sel.luz)}" aria-label="Nome do botão" title="Nome (clique para mudar)">`
      : `<h3>${this._e(sel.nome)}</h3>`;
    const mais = `<div class="mais-w"><button class="ib" data-a="item-menu" aria-haspopup="menu" aria-expanded="${!!this._itemMenu}" title="Mais ações" aria-label="Mais ações"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
      ${this._itemMenu ? `<div class="menu mais" role="menu"><button class="mi" role="menuitem" data-a="bt-padrao"><ha-icon icon="mdi:restore"></ha-icon><span><b>Voltar ao padrão</b><small>posição e jeito de antes</small></span></button>
        <button class="mi perigo" role="menuitem" data-a="bt-excluir"><ha-icon icon="mdi:delete-outline"></ha-icon><span><b>Excluir botão</b><small>vai para Excluídos, em Itens</small></span></button></div>` : ""}</div>`;
    return `<aside class="lado">${borda}
        <div class="cab"><span class="av"><ha-icon icon="${this._e(sel.icon || (sel.forma === "ponto" ? "mdi:lightbulb" : "mdi:vector-square"))}"></ha-icon></span><div class="nm">${nome}<small class="sub-t">${this._e(sel.semEntidade ? "sem entidade: escolha uma abaixo" : [this._lig?.luzes?.[sel.luz]?.entity || sel.chave, this._estadoEnt(this._lig?.luzes?.[sel.luz]?.entity || sel.chave), this._comodoDe(sel)].filter(Boolean).join(" · "))}</small></div>${mais}</div>
        ${sel.semEntidade ? `<p class="falta">Falta escolher a entidade. Sem ela o botão não aparece na planta (aqui ele fica vermelho).</p>` : ""}
        ${luzHtml}
        ${this._brNoBotao(sel)}
        <div class="sec"><h4>Na planta</h4><div class="lbl" style="margin-top:0">Formato</div>${seg("bt-forma", sel.forma, [["ponto", "Ícone"], ["circulo", "Círculo"], ["retangulo", "Retângulo"]])}
        <div class="lbl">Aparência</div>${sel.forma === "ponto"
          ? seg("bt-ap", sel.aparencia, [["icone", "Sempre"], ["hover", "Ao passar"], ["invisivel", "Invisível"]])
          : seg("bt-ap", sel.aparencia, [["invisivel", "Invisível"], ["hover", "Contorno ao passar o mouse"]])}
          ${sel.aparencia === "hover" ? `<small class="sub-t">No celular e no tablet (sem mouse) ${sel.forma === "ponto" ? "o ícone aparece fraco" : "aparece um contorno fino"}, para dar para achar.</small>`
            : sel.aparencia === "invisivel" ? `<small class="sub-t">Não aparece em nenhuma tela: bom para tocar direto num objeto da imagem (ex.: o abajur).</small>` : ""}
        ${sel.forma === "ponto" && sel.aparencia !== "invisivel" ? `<div class="lbl">Ícone</div>${customElements.get("ha-icon-picker") ? `<ha-icon-picker class="ico-pick"></ha-icon-picker>`
          : `<div class="ico-txt"><ha-icon icon="${this._e(sel.icon || "mdi:lightbulb")}"></ha-icon><input class="txt" data-a="bt-icone" value="${this._e(sel.icon || "")}" placeholder="mdi:lightbulb"></div>`}` : ""}</div>
        <div class="sec${this._posAberta ? "" : " fech"}"><h4 data-a="pos-tog" style="cursor:pointer">Posição exata <span class="v">${String(Number(sel.x).toFixed(1)).replace(".", ",")}% · ${String(Number(sel.y).toFixed(1)).replace(".", ",")}% ${this._posAberta ? "▾" : "›"}</span></h4>
          ${this._posAberta ? `<div class="linha">${num("x", "X (%)", sel.x)}${num("y", "Y (%)", sel.y)}</div>
          ${sel.forma !== "ponto" ? `<div class="linha">${num("w", sel.forma === "circulo" ? "Diâmetro" : "Largura", sel.w)}${sel.forma === "retangulo" ? num("h", "Altura", sel.h) : ""}</div>` : ""}` : ""}</div>
      </aside>`;
  }

  // Prévia do indicador no editor: { icone, txt, ativo, estado } (mostra mesmo escondido, mais apagado)
  _previaIndicador(m) {
    const st = this._hass.states[m.sensor];
    const fmt = (x) => { if (!x) return ""; try { return this._hass.formatEntityState ? this._hass.formatEntityState(x) : x.state; } catch (e) { return x.state; } };
    if (m.tipo !== "estado") {
      const v = parseFloat(st?.state), un = st?.attributes?.unit_of_measurement || "W", min = Number(m.minimo);
      const resumo = m.onde !== "lugar" && (this._extras?.visual?.resumo || "cantos") !== "livre";
      const semTxt = !m.sensor ? "Escolha o sensor" : !st ? "Não existe no HA" : st.state === "unavailable" ? "Indisponível" : "Sem leitura";
      const txt = Number.isFinite(v) ? coFmtMedida(v, un) : semTxt;
      const abaixo = Number.isFinite(v) && v < (Number.isFinite(min) ? min : 0);
      return { icone: m.icone || "mdi:flash", emoji: m.emoji, txt, ativo: resumo ? !(m.ocultar_abaixo && abaixo) : Number.isFinite(v) && !abaixo };
    }
    const s = String(st?.state || "").toLowerCase(), q = m.quando || "ligado";
    const ativo = !!st && (q === "sempre" || (q === "igual" ? s === String(m.valor || "").trim().toLowerCase() : ["on", "home", "open", "detected", "occupied", "active", "true", "unlocked", "playing"].includes(s)));
    const txt = m.texto === "estado" ? fmt(st) : m.texto === "outra" ? (fmt(this._hass.states[m.texto_entidade]) || "(mensagem)") : m.texto === "fixo" ? String(m.texto_fixo || "") : "";
    return { icone: m.icone || "mdi:motion-sensor", emoji: m.emoji, txt, ativo, estado: true };
  }

  _ladoMedidor(m, borda) {
    const id = this._e(m.id), estado = m.tipo === "estado";
    const segM = (c, atual, ops) => `<div class="seg">${ops.map(([v, r]) => `<button data-a="med" data-m="${id}" data-c="${c}" data-v="${v}" class="${atual === v ? "on" : ""}">${r}</button>`).join("")}</div>`;
    const txt = (c, rot, ph, tipo = "text") => `<label class="lig-c"><span>${rot}</span><input class="txt" type="${tipo}" data-a="med" data-m="${id}" data-c="${c}" value="${this._e(m[c] ?? "")}" placeholder="${this._e(ph)}"></label>`;
    const icone = m.icone || (estado ? "mdi:motion-sensor" : "mdi:flash");
    const pv = this._previaIndicador(m);
    const livre = (this._extras?.visual?.resumo || "cantos") === "livre", noLugar = livre || m.onde === "lugar";
    return `<aside class="lado">${borda}
        <div class="cab"><span class="av"><ha-icon icon="${this._e(m.emoji ? (estado ? "mdi:motion-sensor" : "mdi:flash") : icone)}"></ha-icon></span><div class="nm"><h3>${this._e(m.nome || "Indicador")}</h3><small class="sub-t">${noLugar ? "um ícone livre na planta" : "um valor no resumo de cima"}; tocar abre a entidade</small></div>
          <div class="mais-w"><button class="ib" data-a="item-menu" aria-haspopup="menu" aria-expanded="${!!this._itemMenu}" title="Mais ações" aria-label="Mais ações"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
          ${this._itemMenu ? `<div class="menu mais" role="menu"><button class="mi perigo" role="menuitem" data-a="med-excluir" data-m="${id}"><ha-icon icon="mdi:delete-outline"></ha-icon><span><b>Excluir indicador</b><small>dá para desfazer</small></span></button></div>` : ""}</div></div>
        <div class="g"><span>Tipo</span>${segM("tipo", estado ? "estado" : "consumo", [["consumo", "Consumo (W)"], ["estado", "Sensor / estado"]])}</div>
        <div class="g"><label class="op chk-l"><input type="checkbox" data-a="med-dec" data-m="${id}" ${this._decMed(m) ? "checked" : ""}>Faz parte da decoração “${this._e(this._decNome())}”</label><small class="sub-t">Só aparece na planta com a decoração ligada.</small></div>
        <div class="g">${this._campoBusca(`data-a="med" data-m="${id}" data-c="sensor"`, m.sensor || "", estado ? "Entidade (presença, movimento, porta…)" : "Sensor de potência (W)", estado ? ["*"] : ["potencia"])}</div>
        <div class="g">${txt("nome", "Nome", estado ? "Ex.: Presença na sala" : "Ex.: Fogão")}</div>
        ${livre ? "" : `<div class="g"><span>Onde aparece</span>${segM("onde", noLugar ? "lugar" : "resumo", [["resumo", "No resumo"], ["lugar", "Num lugar da casa"]])}<small class="sub-t">${noLugar ? "Num lugar: um ícone na planta, perto do aparelho." : "No resumo: na pílula de cima, junto do robô (consumo da casa, temperatura externa)."}</small></div>`}
        ${estado ? `
        <div class="g"><span>Quando aparece</span>${segM("quando", m.quando || "ligado", [["ligado", "Ligado / detectado"], ["sempre", "Sempre"], ["igual", "Estado igual a…"]])}
          ${m.quando === "igual" ? `<div class="sub">${txt("valor", "Estado", "Ex.: open")}</div>` : ""}
          <small class="sub-t">Agora: ${this._e(this._hass.states[m.sensor]?.state ?? "—")} · ${pv.ativo ? "aparecendo" : "escondido"}.</small></div>
        <div class="g"><span>Ao lado do ícone</span>${segM("texto", m.texto || "nada", [["nada", "Nada"], ["estado", "Estado dele"], ["outra", "Outra entidade"], ["fixo", "Texto fixo"]])}
          ${m.texto === "outra" ? `<div class="sub">${this._campoBusca(`data-a="med" data-m="${id}" data-c="texto_entidade"`, m.texto_entidade || "", "Entidade com a mensagem", ["*"])}</div>` : ""}
          ${m.texto === "fixo" ? `<div class="sub">${txt("texto_fixo", "Texto", "Ex.: Alguém na sala")}</div>` : ""}</div>
        <div class="g"><label class="op chk-l"><input type="checkbox" data-a="med" data-m="${id}" data-c="pulsar" ${m.pulsar ? "checked" : ""}>Pulsar enquanto aparece</label></div>`
        : noLugar ? `<div class="g">${txt("minimo", "Aparece a partir de (W)", "5", "number")}<small class="sub-t">Abaixo disso o indicador some (aparelho desligado).</small></div>`
        : `<div class="g"><label class="op chk-l"><input type="checkbox" data-a="med" data-m="${id}" data-c="ocultar_abaixo" ${m.ocultar_abaixo ? "checked" : ""}>Esconder quando estiver baixo</label>
          ${m.ocultar_abaixo ? `<div class="sub">${txt("minimo", "Esconder abaixo de (W)", "5", "number")}</div>` : ""}
          <small class="sub-t">${m.ocultar_abaixo ? "Abaixo desse valor o indicador some do resumo." : "Sempre aparece no resumo, inclusive com 0 W. Sem leitura, mostra o motivo."} Agora: ${this._e(pv.txt)}.</small></div>`}
        <details class="g mais-ap"${this._medAparAberta ? " open" : ""}><summary>Aparência <small>ícone${noLugar ? " e fundo" : ""}</small></summary>
        <div class="g"><span>Ícone</span>${segM("modo_icone", m.emoji ? "emoji" : "ha", [["ha", "Do Home Assistant"], ["emoji", "Colorido (emoji)"]])}
          ${m.emoji ? `<div class="emos">${"⚡ 🔌 🔥 🍳 💡 🚶 🧍 👶 🐶 🚪 🪟 🔒 🔓 💧 🚿 🌡️ ❄️ 💨 📺 🧺 🔔 🚨 ⚠️ ✅ 🟢 🔴 ☀️ 🌙 🚗 📦".split(" ").map((e) => `<button data-a="med" data-m="${id}" data-c="emoji" data-v="${e}" class="${m.emoji === e ? "on" : ""}" aria-label="${e}">${e}</button>`).join("")}</div>
            <label class="lig-c"><span>Ou cole outro emoji</span><input class="txt" data-a="med" data-m="${id}" data-c="emoji" value="${this._e(m.emoji)}" maxlength="16"></label>
            <small class="sub-t">O desenho do emoji muda um pouco conforme o aparelho (Windows, iPhone, Android).</small>`
          : `<div class="sub">${customElements.get("ha-icon-picker") ? `<ha-icon-picker class="ico-pick-m"></ha-icon-picker>`
            : `<div class="ico-txt"><ha-icon icon="${this._e(icone)}"></ha-icon><input class="txt" data-a="med" data-m="${id}" data-c="icone" value="${this._e(m.icone || "")}" placeholder="${this._e(icone)}"></div>`}</div>`}</div>
        ${noLugar ? `<div class="g"><span>Fundo</span>${segM("fundo", m.fundo ? "1" : "0", [["0", "Só ícone e texto"], ["1", "Com fundo"]])}</div>
` : ""}
        </details>
      </aside>`;
  }

  // ---------------------------------------------------------------- Robô (0.9.0): base na planta e calibração
  // ---------------- calibração e divisões automáticas pelo mapa do robô (0.15)
  // Posição da base: escolha + qual origem vale AGORA. Automática (padrão) = a base que o Co-Vacuum manda no mapa do robô;
  // se o mapa não manda (ou o Co-Vacuum não está), vale a posição arrastada. Manual = sempre a arrastada.
  _rbBaseHtml() {
    const r = this._rb, manual = r.base_origem === "manual", info = this._rbBaseInfo;
    if (!manual && r.entidade && (!info || info.eid !== r.entidade)) { // pergunta uma vez por robô; não bloqueia a tela
      this._rbBaseInfo = { eid: r.entidade, lendo: true };
      this._rbMapa().then((m) => { const b = m?.mapa?.base, o = m?.mapa?.origem; this._rbBaseInfo = { eid: r.entidade, tem: Array.isArray(b) && Array.isArray(o) }; },
        (e) => { this._rbBaseInfo = { eid: r.entidade, tem: false, erro: e?.message || String(e) }; }).finally(() => { if (this._sel === "robo") this._render(); });
    }
    const i = this._rbBaseInfo?.eid === r.entidade ? this._rbBaseInfo : null;
    const uso = manual ? ["pan", "a posição arrastada (o mapa do robô é ignorado)"]
      : i?.lendo ? ["loading", "consultando o mapa do robô…"]
      : i?.tem ? ["map-marker-check", "a base do mapa do robô (automática)"]
      : ["pan", `a posição arrastada: o mapa do robô não informou a base${i?.erro ? ` (${i.erro})` : ""}`];
    return `<div class="lbl" style="margin-top:0">Posição da base</div>
      <div class="seg sg-base" role="radiogroup" aria-label="Posição da base">${[["auto", "map-marker-radius-outline", "Do mapa (automática)"], ["manual", "gesture-tap-hold", "Arrastar (manual)"]].map(([v, ic, t]) =>
        `<button class="${(v === "manual") === manual ? "on" : ""}" role="radio" aria-checked="${(v === "manual") === manual}" data-a="robo-base" data-v="${v}"><ha-icon icon="mdi:${ic}"></ha-icon>${t}</button>`).join("")}</div>
      <div class="dica base-uso" role="status"><ha-icon icon="mdi:${uso[0]}"></ha-icon> Em uso agora: <b>${this._e(uso[1])}</b></div>`;
  }

  async _rbMapa() {
    const m = await this._hass.connection.sendMessagePromise({ type: "co_vacuum/mapa", entity_id: this._rb.entidade });
    if (!m?.mapa) throw new Error("o Co-Vacuum ainda não recebeu o mapa do robô (espere uns segundos)");
    return m;
  }

  async _rbCalcular() {
    const { calibrar, celulasDoMapa } = await import(`/co_house/static/co-house-calibrar.js?v=${this._versao || ""}`);
    const comodos = (this._sh()?.comodos || []).filter((c) => c.nome && c.pontos?.length >= 3);
    const m = await this._rbMapa();
    const cel = await celulasDoMapa(m.mapa), cal = calibrar(m.mapa, cel, comodos);
    { // de que cômodo do robô é um ponto (unidades do robô: 10 por célula a partir da origem); 0 = fora/parede
      const W = m.mapa.largura, H = m.mapa.altura, [ox, oy] = m.mapa.origem.map(Number);
      cal.salaEm = (rx, ry) => { const x = Math.round(rx / 10 + ox), y = Math.round(ry / 10 + oy); if (x < 0 || y < 0 || x >= W || y >= H) return 0; const v = cel[y * W + x]; return v && v < 0xf0 ? v >> 2 : 0; };
    }
    cal.total = comodos.length; cal.mapaId = m.mapa_id;
    return { cal, comodos, m };
  }

  async _rbCalibrar(silencioso = false) {
    if (!this._rb || this._rbOcupado) return;
    this._rbOcupado = true; this._render();
    try {
      const { cal } = await this._rbCalcular();
      if (cal.iou < 0.12) throw new Error(`o mapa do robô não encaixou bem na planta (${Math.round(cal.iou * 100)}%). Faça uma limpeza completa e tente de novo.`);
      this._rbCal = cal;
      this._rb.calib_chao = cal.calib_chao;
      this._rb.salas = { ...cal.salas };
      this._rbMsg = { texto: `✓ Calibrado e ${Object.keys(cal.salas).length} cômodos achados. Toque em Salvar.` };
    } catch (e) {
      if (!silencioso) this._rbMsg = { erro: true, texto: `Não deu para calibrar: ${this._erroTexto(e, "o robô não respondeu.", "co_vacuum")}` };
    }
    this._rbOcupado = false; this._render();
  }

  async _rbServico(servico, dados) {
    const r = await this._hass.connection.sendMessagePromise({ type: "call_service", domain: "co_vacuum", service: servico,
      service_data: { entity_id: this._rb.entidade, ...dados }, return_response: true });
    return r?.response || {};
  }

  // Prévia (1.0.6): calcula o que o ajuste faria e mostra na planta; não manda nada para o robô
  async _rbDivPreparar() {
    if (!this._rb || this._rbOcupado) return;
    this._rbOcupado = true; this._rbDivLog = null; this._render();
    try {
      const { previa } = await import(`/co_house/static/co-house-divisoes.js?v=${this._versao || ""}`);
      const { cal, comodos } = await this._rbCalcular();
      this._rbCal = cal;
      this._rbDivPrevia = previa(cal, comodos);
    } catch (e) {
      this._rbDivPrevia = null;
      this._rbMsg = { erro: true, texto: `Não deu para preparar a prévia: ${this._erroTexto(e, "o robô não respondeu.", "co_vacuum")}` };
    }
    this._rbOcupado = false; this._render();
  }

  // linhas de corte e cômodos a juntar da prévia, na planta (mesma projeção dos cômodos: GEO-001)
  _rbDivPreviaSvg() {
    const itens = this._rbDivPrevia, cam = this._rbCam();
    if (!itens?.length || !cam || !this._baseWH) return "";
    const [W, H] = this._baseWH, pr = CoHouseSh3d.projetor(cam, W, H);
    const pct = (q) => { const [x, y] = pr(q[0], q[1], 0); return this._rbAj((x / W) * 100, (y / H) * 100).map((v) => v.toFixed(2)); };
    const pisos = this._rbComodos();
    return itens.map((p, i) => {
      if (p.tipo === "cortar") { const [a, b] = p.seg.map(pct);
        return `<line class="rb-corte" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"><title>${i + 1}. cortar entre ${this._e(p.nomes.join(" e "))}</title></line>`; }
      const c = pisos.find((x) => x.nome === p.comodo);
      return c ? `<polygon class="rb-juntar" points="${c.pts.map((q) => this._rbAj(q[0], q[1]).join(",")).join(" ")}"><title>${i + 1}. juntar ${this._e(p.comodo)}</title></polygon>` : "";
    }).join("");
  }

  // número de cada passo no meio da linha de corte (HTML por cima: texto no SVG esticado sairia torto)
  _rbDivPreviaNums() {
    const itens = this._rbDivPrevia, cam = this._rbCam();
    if (!itens?.length || !cam || !this._baseWH) return "";
    const [W, H] = this._baseWH, pr = CoHouseSh3d.projetor(cam, W, H), pisos = this._rbComodos();
    return itens.map((p, i) => {
      let x, y;
      if (p.tipo === "cortar") { const m = [(p.seg[0][0] + p.seg[1][0]) / 2, (p.seg[0][1] + p.seg[1][1]) / 2], q = pr(m[0], m[1], 0); [x, y] = this._rbAj((q[0] / W) * 100, (q[1] / H) * 100); }
      else { const c = pisos.find((k) => k.nome === p.comodo); if (!c) return ""; [x, y] = coCentroPoligono(c.pts.map((q) => this._rbAj(q[0], q[1]))); }
      return `<span class="rb-passo ${p.tipo}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%" aria-hidden="true">${i + 1}</span>`;
    }).join("");
  }

  // Zonas proibidas / sem pano (1.0.6, melhoria C). Ficam SÓ no robô (o Co-House não guarda): a lista vem do
  // Co-Vacuum (co_vacuum/robos › zonas, null = o robô ainda não contou) e volta inteira pelo co_vacuum.set_zones.
  _rbZonasInfo() { return coRoboDoCoVacuum(this._rbLista, this._rb?.entidade)?.zonas; }
  _rbZonasAtuais() {
    if (this._rbZonasRasc && this._rbZonasRasc.eid === this._rb?.entidade) return this._rbZonasRasc.lista;
    return (this._rbZonasInfo() || []).map((z) => ({ tipo: z.tipo, pontos: z.pontos.map((q) => [Math.round(q[0]), Math.round(q[1])]) }));
  }
  _rbZonasMudar(fn) { const l = this._rbZonasAtuais().map((z) => ({ ...z })); fn(l); this._rbZonasRasc = { eid: this._rb.entidade, lista: l }; this._render(); }
  _rbParaPct(rx, ry) {
    const c = this._rbCalibrado(), cam = this._rbCam();
    if (!c?.roboParaCm || !cam || !this._baseWH) return null;
    const [W, H] = this._baseWH, [x, y] = c.roboParaCm(rx, ry), q = CoHouseSh3d.projetor(cam, W, H)(x, y, 0);
    return this._rbAj((q[0] / W) * 100, (q[1] / H) * 100);
  }
  _rbZonasSvg() {
    if (this._sel !== "robo" || !this._rb) return "";
    return this._rbZonasAtuais().map((z, i) => { const pts = z.pontos.map((q) => this._rbParaPct(q[0], q[1]));
      return pts.every(Boolean) ? `<polygon class="rb-zona ${z.tipo === "sem_pano" ? "sem-pano" : "proibida"}" points="${pts.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" ")}"><title>Zona ${i + 1}</title></polygon>` : ""; }).join("")
      + (this._rbZonaA ? (() => { const p = this._rbZonaA; return `<circle class="rb-zona-a" cx="${p.px}" cy="${p.py}" r=".6"/>`; })() : "");
  }
  _rbZonasNums() {
    if (this._sel !== "robo" || !this._rb) return "";
    return this._rbZonasAtuais().map((z, i) => { const pts = z.pontos.map((q) => this._rbParaPct(q[0], q[1]));
      if (!pts.every(Boolean)) return ""; const [x, y] = coCentroPoligono(pts);
      return `<span class="rb-passo zona ${z.tipo === "sem_pano" ? "sem-pano" : ""}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%" aria-hidden="true">${i + 1}</span>`; }).join("");
  }
  // dois toques na planta = os cantos; o retângulo segue as paredes da casa (feito em cm do chão) e vai em 4 pontos
  _rbZonaCanto(px, py) {
    const c = this._rbCalibrado();
    if (!c?.chao) return;
    if (!this._rbZonaA) { this._rbZonaA = { px, py }; this._marcando = "zona"; this._render(); return; }
    const a = c.chao(this._rbZonaA.px, this._rbZonaA.py), b = c.chao(px, py);
    this._rbZonaA = null;
    if (Math.abs(a[0] - b[0]) < 20 || Math.abs(a[1] - b[1]) < 20) { this._rbMsg = { erro: true, texto: "Zona pequena demais (menos de 20 cm). Toque em dois cantos opostos." }; this._render(); return; }
    const cm = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
    const pontos = cm.map((q) => c.cmParaRobo(q[0], q[1]).map((v) => Math.max(-32767, Math.min(32767, Math.round(v)))));
    this._rbZonasMudar((l) => l.push({ tipo: this._rbZonaTipo || "proibida", pontos }));
  }
  async _rbZonasEnviar() {
    if (!this._rbZonasRasc || this._rbOcupado) return;
    this._rbOcupado = true; this._render();
    try {
      await this._rbServico("set_zones", { zones: this._rbZonasRasc.lista.map((z) => ({ type: z.tipo, points: z.pontos })) });
      this._rbZonasRasc = null; this._rbZonasConfirma = false;
      this._rbMsg = { texto: "✓ Zonas enviadas ao robô. O app da marca mostra as mesmas." };
      this._rbLista = undefined; setTimeout(() => this._rbCarregarLista(), 3000);
    } catch (e) {
      this._rbMsg = { erro: true, texto: `Não deu para enviar as zonas: ${this._erroTexto(e, "o robô não respondeu.", "co_vacuum")}` };
    }
    this._rbOcupado = false; this._render();
  }

  async _rbDivisoes() {
    if (!this._rb || this._rbOcupado) return;
    this._rbDivPrevia = null;
    const { proximoPasso } = await import(`/co_house/static/co-house-divisoes.js?v=${this._versao || ""}`);
    this._rbOcupado = true; this._rbDivLog = ["Começando…"]; this._render();
    const log = (t) => { this._rbDivLog = [...this._rbDivLog, t]; this._render(); };
    const espera = (ms) => new Promise((r) => setTimeout(r, ms));
    const tentados = new Set();
    try {
      for (let passo = 1; passo <= 16; passo++) {
        const { cal, comodos } = await this._rbCalcular();
        const p = proximoPasso(cal, comodos, tentados);
        if (!p) {
          const falta = [...cal.juntos.map((j) => `${j.comodos.join(" + ")} juntos no ${j.sala}`), ...cal.repartidos.map((q) => `${q.comodo} repartido (${q.salas.join(", ")})`)];
          log(falta.length ? `Parei: o robô não aceitou deixar igual. Falta: ${falta.join("; ")}. Dá para terminar no app da marca.` : "✓ As divisões do robô batem com a planta.");
          break;
        }
        log(`${passo}. ${p.texto}…`);
        const res = p.tipo === "cortar" ? await this._rbServico("split_room", { room: p.sala, start: p.a, end: p.b })
          : await this._rbServico("merge_rooms", { rooms: p.salas });
        if (res.resposta && !res.resposta.aceito) { tentados.add(p.chave); log("   o robô recusou (sobraria um pedaço pequeno); vou tentar outro jeito."); continue; }
        let mudou = false;
        for (let t = 0; t < 15 && !mudou; t++) { await espera(2000); try { mudou = (await this._rbMapa()).mapa_id !== cal.mapaId; } catch (e) { /* tenta de novo */ } }
        if (!mudou) { tentados.add(p.chave); log("   o mapa do robô não mudou; pulando este passo."); continue; }
        log("   feito.");
        for (const k of p.esquecer || []) tentados.delete(k); // o cômodo mudou: o corte recusado pode dar agora
      }
      if (this._rbDivNomes) {
        const { cal } = await this._rbCalcular();
        const nomes = Object.fromEntries(Object.entries(cal.salas).map(([n, id]) => [id, n.slice(0, 19)]));
        if (Object.keys(nomes).length) { await this._rbServico("rename_rooms", { names: nomes }); await espera(6000); log("✓ Nomes da planta enviados ao robô."); }
      }
    } catch (e) {
      log(`Parou: ${this._erroTexto(e, "o robô não respondeu.", "co_vacuum")}`);
    }
    this._rbOcupado = false;
    await this._rbCalibrar(true);
  }

  // this._rb = { entidade, x, y, voltar?, calib: [{rx, ry, px?, py?}], areas: [...] } (planta em %; rx/ry = coordenadas do robô)
  async _rbCarregarLista() {
    if (this._rbLista !== undefined || this._rbBuscando) return;
    this._rbBuscando = true;
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_vacuum/robos" });
      this._rbLista = r?.robos || [];
    } catch (e) {
      this._rbLista = null; // Co-Vacuum não instalado
    }
    this._rbBuscando = false;
    if (this._passo === 3 && this._modo === "editar") this._render();
  }

  // Vista de cima (mesma conta do card): caixa = paredes + cômodos ± 40 cm, girada como o render
  _rbCima() {
    const sh = this._sh(), cam = this._rbCam();
    if (!sh?.comodos?.length || !sh?.paredes?.length || !cam || !this._baseWH) return null;
    const [W, H] = this._baseWH, pr = CoHouseSh3d.projetor(cam, W, H);
    const c0 = sh.comodos[0].pontos[0], a = pr(c0[0], c0[1], 0), b = pr(c0[0] + 100, c0[1], 0);
    const k = ((Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 2)) % 4) + 4) % 4;
    const T = (x, y) => [[x, y], [-y, x], [-x, -y], [y, -x]][k], Ti = (u, v) => [[u, v], [v, -u], [-u, -v], [-v, u]][k];
    const todos = [...sh.paredes.flatMap((w) => [T(w[0], w[1]), T(w[2], w[3])]), ...sh.comodos.flatMap((c) => c.pontos.map((p) => T(p[0], p[1])))];
    const xs = todos.map((p) => p[0]), ys = todos.map((p) => p[1]), m = 40;
    const box = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) - Math.min(...xs) + 2 * m, Math.max(...ys) - Math.min(...ys) + 2 * m];
    const foto = this._rb?.vista_cima || this._cfgTrabalho().imagens?.cima;
    return { T, Ti, box, foto: foto ? this._pastaImagens() + encodeURIComponent(foto) : null };
  }

  // tela de ajuste da base na vista de cima (troca a planta 3D pela foto de cima; um pontinho arrastável)
  _rbCimaHtml() {
    const C = this._rbCima();
    if (!C) return `<p class="erro">Precisa do Sweet Home importado (etapa 1) para a vista de cima.</p>`;
    const r = this._rb, [u, v] = Array.isArray(r.base_chao) ? C.T(r.base_chao[0], r.base_chao[1]) : [C.box[0] + C.box[2] / 2, C.box[1] + C.box[3] / 2];
    const esc = Math.max(C.box[2], C.box[3]) / 100;
    return `<div class="rb-cima" style="aspect-ratio:${C.box[2].toFixed(1)} / ${C.box[3].toFixed(1)}">
      <svg class="rb-cima-svg" viewBox="${C.box.map((x) => x.toFixed(1)).join(" ")}" preserveAspectRatio="xMidYMid meet">
        ${C.foto ? `<image href="${this._e(C.foto)}" x="${C.box[0].toFixed(1)}" y="${C.box[1].toFixed(1)}" width="${C.box[2].toFixed(1)}" height="${C.box[3].toFixed(1)}" preserveAspectRatio="none"/>` : `<rect x="${C.box[0]}" y="${C.box[1]}" width="${C.box[2]}" height="${C.box[3]}" fill="#1c1f26"/>`}
        <g class="rb-cima-base" transform="translate(${u.toFixed(1)} ${v.toFixed(1)})"><circle class="rb-cima-robo" r="${(esc * 1.6).toFixed(1)}"/><text class="rb-cima-emo" style="font-size:${(esc * 1.9).toFixed(1)}px">🤖</text></g>
      </svg></div>
      <p class="nota">${Array.isArray(r.base_chao) ? "Arraste a robô até onde a base fica de verdade." : "<b>A base ainda não foi marcada.</b> Arraste a robô até onde ela fica."} Fica salvo ao tocar em <b>Salvar</b> (lá embaixo). O ícone da vista 3D não muda: ele fica onde você puser no 3D.</p>`;
  }

  _rbPadraoCalib() { return [{ rx: 0, ry: 0 }, { rx: 150, ry: 0 }, { rx: 0, ry: 150 }]; }

  // Ajuste do 3D (0.11.0): mesma conta do card (deslocar e esticar a partir do centro, em % da imagem)
  _rbAj3d() { const a = this._rb?.ajuste3d || {}; return { sx: Number(a.sx) || 1, sy: Number(a.sy) || 1, dx: Number(a.dx) || 0, dy: Number(a.dy) || 0 }; }
  _rbAj(x, y) { const a = this._rbAj3d(); return [(x - 50) * a.sx + 50 + a.dx, (y - 50) * a.sy + 50 + a.dy]; }
  _rbAjDes(x, y) { const a = this._rbAj3d(); return [(x - 50 - a.dx) / a.sx + 50, (y - 50 - a.dy) / a.sy + 50]; }

  _rbCam() { return this._sh()?.camera && window.CoHouseSh3d ? this._sh().camera : null; }

  _rbCalibrado() {
    if (!this._rb || !this._baseWH) return null;
    const [W, H] = this._baseWH, cam = this._rbCam();
    if (cam) { // pelo chão de verdade (cm do Sweet Home): a casa inteira fica precisa
      const chao = (px, py) => { const [ux, uy] = this._rbAjDes(px, py); return CoHouseSh3d.chao(cam, W, H, (ux / 100) * W, (uy / 100) * H); };
      const auto = (this._rb.calib_chao || []).map((p) => ({ px: p.x, py: p.y, rx: p.rx, ry: p.ry })); // encaixe automático pelo mapa do robô
      const pts = auto.length >= 2 ? auto : (this._rb.calib || []).filter((p) => Number.isFinite(p.px) && Number.isFinite(p.py)).map((p) => { const q = chao(p.px, p.py); return { px: q[0], py: q[1], rx: p.rx, ry: p.ry }; });
      const c = coHouseCalibrar(pts, 1);
      if (c) {
        // inversa (robô → cm do chão): a conta é afim, então 3 pontos bastam para achar e inverter a matriz
        const o = c.paraRobo(0, 0), ex = c.paraRobo(100, 0), ey = c.paraRobo(0, 100);
        const a = (ex[0] - o[0]) / 100, b = (ey[0] - o[0]) / 100, d = (ex[1] - o[1]) / 100, e = (ey[1] - o[1]) / 100, det = a * e - b * d;
        const roboParaCm = Math.abs(det) < 1e-12 ? null : (rx, ry) => { const u = rx - o[0], v = ry - o[1]; return [(e * u - b * v) / det, (-d * u + a * v) / det]; };
        return { ...c, porChao: true, auto: auto.length >= 2, chao, cmParaRobo: c.paraRobo, roboParaCm, paraRobo: (px, py) => { const q = chao(px, py); return c.paraRobo(q[0], q[1]); } };
      }
    }
    return coHouseCalibrar(this._rb.calib, W / H);
  }

  // Cômodos do Sweet Home na imagem (% ) e no chão (cm), com o número do cômodo no robô
  _rbComodos() {
    const sh = this._sh(), cam = this._rbCam();
    if (!sh?.comodos?.length || !cam || !this._baseWH) return [];
    const [W, H] = this._baseWH, pr = CoHouseSh3d.projetor(cam, W, H), r2 = (v) => Math.round(v * 100) / 100;
    return sh.comodos.filter((c) => c.pontos?.length >= 3).map((c) => {
      const sala = Number(this._rb?.salas?.[c.nome]);
      return { nome: c.nome, pts: c.pontos.map((q) => { const [x, y] = pr(q[0], q[1], 0); return [r2((x / W) * 100), r2((y / H) * 100)]; }),
        chao: c.pontos.map((q) => [Math.round(q[0]), Math.round(q[1])]), ...(Number.isFinite(sala) && sala >= 0 ? { sala } : {}) };
    });
  }

  _rbHtml() {
    const r = this._rb;
    if (!r) return "";
    const pinos = (Array.isArray(r.calib_chao) && r.calib_chao.length >= 2 ? [] : (r.calib || [])).map((p, i) => {
      const ok = Number.isFinite(p.px) && Number.isFinite(p.py);
      const e = Number(r.escala) || 1, x = ok ? p.px : Math.min(98, Math.max(2, Number(r.x) + 2 + 2.5 * e + i * 4)), y = ok ? p.py : Math.min(98, Math.max(4, Number(r.y) - 3 - 3 * e));
      return `<div class="rb-pin${ok ? "" : " rb-falta"}" data-pin="${i}" style="left:${x}%;top:${y}%" title="Ponto ${i + 1}: arraste até onde o robô parou" role="button" tabindex="0" aria-label="Ponto ${i + 1} da calibração: arraste">${i + 1}</div>`;
    }).join("");
    const teste = this._rbTeste ? `<div class="rb-pin teste" style="left:${this._rbTeste.px}%;top:${this._rbTeste.py}%" title="Teste">✓</div>` : "";
    const pisos = (this._sel === "robo" ? this._rbComodos() : []).map((c) => ({ ...c, pts: c.pts.map((q) => this._rbAj(q[0], q[1])) }));
    const svg = pisos.length ? `<svg class="rb-pisos" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${pisos.map((c) => `<polygon points="${c.pts.map((q) => q.join(",")).join(" ")}"/>`).join("")}${this._rbDivPreviaSvg()}${this._rbZonasSvg()}</svg>${this._rbDivPreviaNums()}${this._rbZonasNums()}` +
      pisos.map((c) => { const [cx, cy] = coCentroPoligono(c.pts); // mesma conta do card (centro pela área)
        const curto = Number.isFinite(c.sala) ? String(c.sala) : String(c.nome).slice(0, 3);
        return `<span class="rb-piso-rot" style="left:${cx}%;top:${cy}%" title="${this._e(c.nome)}${Number.isFinite(c.sala) ? ` · nº ${c.sala}` : ""}"><span class="rl">${this._e(c.nome)}${Number.isFinite(c.sala) ? ` · ${c.sala}` : ""}</span><span class="rc">${this._e(curto)}</span></span>`; }).join("") : "";
    return `${svg}${pinos}${teste}<div class="rb-mk${this._sel === "robo" ? " sel" : ""}" data-robo="1" style="left:${r.x}%;top:${r.y}%;--e:${r.escala || 1}" title="Robô (fica no lugar da base): arraste para mover; o canto amarelo muda o tamanho" tabindex="0" role="button" aria-label="Robô: Enter seleciona, setas movem"><ha-icon icon="mdi:robot-vacuum"></ha-icon><i class="h d" data-canto="esc"></i></div>`;
  }

  // Rótulos dos cômodos na planta do editor (menu do olho, protótipo N): o nome de cada cômodo do .sh3d, no centro da
  // área dele, pela MESMA projeção da câmera dos renders que o card usa (GEO-001; com o ajuste fino do robô, quando há).
  // Vista do editor: não vai para a configuração nem para o card. Com o robô escolhido, os nomes numerados dele já aparecem.
  _rotulosHtml() {
    if (!this._rotulos || (this._sel === "robo" && this._rb && !this._rbOculto())) return "";
    const aj = (q) => (this._rb ? this._rbAj(q[0], q[1]) : q);
    return this._rbComodos().map((c) => { const [cx, cy] = coCentroPoligono(c.pts.map(aj));
      return `<span class="rb-piso-rot rot-com" style="left:${cx}%;top:${cy}%" title="${this._e(c.nome)}"><span class="rl">${this._e(c.nome)}</span><span class="rc">${this._e(String(c.nome).slice(0, 3))}</span></span>`; }).join("");
  }

  // Nomes dos cômodos no editor do robô: se encostam em outro nome ou no robô, descem ou sobem meia linha até caber.
  // No editor nenhum nome some (é onde se confere a numeração); se não houver lugar, fica no centro, por cima.
  _rbRotulosSemColisao() {
    const rots = [...this.shadowRoot.querySelectorAll(".rb-piso-rot")];
    if (!rots.length) return;
    rots.forEach((r) => { r.style.removeProperty("--dy"); r.classList.remove("aperto"); });
    const mk = this.shadowRoot.querySelector(".rb-mk")?.getBoundingClientRect();
    const postos = mk && mk.width ? [mk] : [];
    const area = this.shadowRoot.querySelector(".palco-w")?.getBoundingClientRect();
    const fora = (b) => area && area.height > 0 && (b.top < area.top || b.bottom > area.bottom);
    const bate = (b) => fora(b) || postos.some((o) => b.left < o.right + 2 && o.left < b.right + 2 && b.top < o.bottom + 2 && o.top < b.bottom + 2);
    for (const el of rots) {
      const b = el.getBoundingClientRect(); if (!b.width) continue;
      const h = b.height + 2;
      let dy = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8].map((k) => Math.round(k * h)).find((d) => !bate({ left: b.left, right: b.right, top: b.top + d, bottom: b.bottom + d }));
      if (dy == null) { // sem lugar (planta pequena): fica só o número do cômodo; o nome está na lista e ao passar o mouse
        el.classList.add("aperto");
        const c = el.getBoundingClientRect(), h2 = c.height + 2;
        dy = [0, 0.6, -0.6, 1.2, -1.2].map((k) => Math.round(k * h2)).find((d) => !bate({ left: c.left, right: c.right, top: c.top + d, bottom: c.bottom + d })) ?? 0;
        if (dy) el.style.setProperty("--dy", `${dy}px`);
        postos.push({ left: c.left, right: c.right, top: c.top + dy, bottom: c.bottom + dy }); continue;
      }
      if (dy) el.style.setProperty("--dy", `${dy}px`);
      postos.push({ left: b.left, right: b.right, top: b.top + dy, bottom: b.bottom + dy });
    }
  }

  // Robô no editor: Aparelho · Encaixe na planta · Cômodos do robô · (calibração manual, passo a passo) · Na planta · Avançado; ⋮ = importar e tirar
  _ladoRobo(borda) {
    const r = this._rb;
    this._rbCarregarLista();
    const lista = this._rbLista;
    const vacuos = Object.keys(this._hass.states).filter((e) => e.startsWith("vacuum."));
    const opcoes = (lista && lista.length ? lista.map((x) => [x.entidade, `${x.nome} (${x.perfil === "tuya_laser" ? "Tuya laser" : "básico"})`]) : vacuos.map((e) => [e, coNome(this._hass.states[e], e)]));
    const noCoVacuum = coRoboDoCoVacuum(lista, r.entidade), existe = !!this._hass.states[r.entidade];
    if (r.entidade && !opcoes.some(([v]) => v === r.entidade)) opcoes.unshift([r.entidade, `${r.entidade} (${!existe ? "não existe no HA" : lista && lista.length ? "fora do Co-Vacuum" : this._hass.states[r.entidade]?.attributes?.friendly_name || "vacuum"})`]);
    // a casa aponta um robô que existe no HA mas não é o que o Co-Vacuum lista (ex.: o vacuum de origem do LocalTuya):
    // limpar funciona (o Co-Vacuum aceita), mas bateria, recursos e situação do Co-Vacuum não chegam
    const dicaCv = r.entidade && existe && !noCoVacuum && lista && lista.length
      ? `<small class="sub-t">O Co-Vacuum controla este robô como <b>${this._e(lista.map((x) => x.entidade).join(", "))}</b>. Escolha essa entidade para ver bateria e situação do Co-Vacuum; a calibração continua valendo.</small>` : "";
    const info = coRoboDoCoVacuum(lista, r.entidade);
    // tudo automático: robô com mapa e sem calibração = calibra sozinho (uma vez por abertura)
    if ((info?.recursos || []).includes("posicao") && !r.calib_chao && !this._rbAutoTentou) { this._rbAutoTentou = true; setTimeout(() => this._rbCalibrar(true), 0); }
    const podeArea = !lista || !info || (info.recursos || []).includes("limpar_area");
    const temMapa = (info?.recursos || []).includes("posicao");
    const c = this._rbCalibrado(), cam = this._rbCam();
    const marcados = (r.calib || []).filter((p) => Number.isFinite(p.px)).length;
    const cal = this._rbCal, prob = cal ? [...cal.juntos.map((j) => `no robô, ${j.comodos.join(" + ")} estão no mesmo cômodo (${j.sala})`),
      ...cal.repartidos.map((q) => `${q.comodo} está repartido no robô (${q.salas.join(", ")})`)] : [];
    const manual = podeArea && (this._rbManual ?? (!c?.auto && (!temMapa || !!c)));
    this._rbManualAgora = manual;
    const sec = (t, corpo, extra = "") => `<div class="sec"><h4><span>${t}${extra}</span></h4>${corpo}</div>`; // protótipo: seções .sec
    const msg = this._rbMsg ? `<small role="status" class="${this._rbMsg.erro ? "erro" : "sub-t ok-t"}">${this._e(this._rbMsg.texto)}</small>` : "";
    const nomeRb = r.entidade ? coNome(this._hass.states[r.entidade], r.entidade) : "Robô aspirador";
    const mais = `<div class="mais-w"><button class="ib" data-a="item-menu" aria-haspopup="menu" aria-expanded="${!!this._itemMenu}" title="Mais ações" aria-label="Mais ações"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
      ${this._itemMenu ? `<div class="menu mais" role="menu">
        <label class="mi" role="menuitem"><ha-icon icon="mdi:file-import-outline"></ha-icon><span><b>Importar calibração de um arquivo</b><small>feita no PC ou em outro HA</small></span><input type="file" accept=".json,application/json" data-a="robo-importar" hidden></label>
        ${c?.auto ? `<button class="mi" role="menuitem" data-a="robo-auto-limpar"><ha-icon icon="mdi:map-marker-multiple-outline"></ha-icon><span><b>Usar os pontos marcados à mão</b><small>no lugar da calibração pelo mapa</small></span></button>` : ""}
        <button class="mi perigo" role="menuitem" data-a="robo-excluir"><ha-icon icon="mdi:delete-outline"></ha-icon><span><b>${this._rbExcluirConfirma ? "Toque de novo para confirmar" : "Tirar o robô da planta"}</b><small>a calibração sai junto</small></span></button></div>` : ""}</div>`;
    // encaixe: resumo do estado da calibração
    const estado = c?.auto ? ["ok", "mdi:check-circle", "Pelo mapa do robô", cal ? `${Object.keys(cal.salas).length} cômodos do robô batem com a planta` : Object.keys(r.salas || {}).length ? `${Object.keys(r.salas).length} cômodos do robô batem com a planta` : "calibrado"]
      : c ? ["ok", "mdi:check-circle", `Pontos à mão · ${marcados}`, marcados >= 3 ? `diferença média de ${Math.round(c.erro)} unidades do robô` : "2 pontos: dá para melhorar com o 3º"]
      : ["am", "mdi:alert-circle-outline", "Ainda não calibrado", temMapa ? "o mapa do robô encaixa a planta sozinho" : "marque 2 ou 3 pontos à mão"];
    const encaixe = podeArea && cam ? sec("Encaixe na planta", `
      <div class="ok-box ${estado[0]}"><ha-icon icon="${estado[1]}"></ha-icon><span><b>${estado[2]}</b><small>${this._e(estado[3])}</small></span></div>
      ${cal?.duvida ? `<small class="erro">A planta é quase simétrica e o encaixe ficou em dúvida: confira se o robô aparece no lugar certo durante uma limpeza. Se não, faça uma limpeza completa e calibre de novo.</small>` : ""}
      ${temMapa ? "" : `<small class="sub-t">Para calibrar sozinho, o <b>Co-Vacuum</b> precisa do mapa conectado (Co-Vacuum › Configurar › Conectar o mapa).</small>`}
      <div class="bts2">${c ? `<button class="bt" data-a="robo-testar" title="Você toca num lugar da planta e o robô limpa um quadrado de ~1,5 m ali">${this._marcando === "teste" ? "Toque na planta…" : "Testar num ponto"}</button>` : ""}
        ${temMapa ? `<button class="bt${c?.auto ? "" : " pri"}" data-a="robo-calibrar" ${this._rbOcupado ? "disabled" : ""}>${c?.auto ? "Calibrar de novo" : "Calibrar pelo mapa"}</button>` : ""}</div>
      ${manual ? "" : `<div class="lnk">Não encaixou? <a data-a="rb-manual">Marcar pontos à mão</a></div>`}
      ${manual ? "" : msg}`, ` <span class="tag ${estado[0]}">${c ? "calibrado" : "falta"}</span>`) : "";
    // cômodos do robô: nome na planta × número no robô (correção) e divisões que não batem
    const pisos = this._rbComodos();
    const comodos = pisos.length || prob.length ? sec("Cômodos do robô", `
      ${pisos.length && !this._rbCorrigir ? pisos.map((x) => { const p0 = prob.find((t) => t.includes(x.nome)); return `<div class="cm${p0 ? " aviso" : ""}" title="${this._e(p0 || "")}"><span>${this._e(x.nome)}</span><small>${p0 ? "divisão diferente" : Number.isFinite(x.sala) ? `nº ${x.sala}` : "sem número"}</small></div>`; }).join("") : ""}
      ${pisos.length && this._rbCorrigir ? `<div class="rb-salas">${pisos.map((x) => `<label class="cm${prob.some((t) => t.includes(x.nome)) ? " aviso" : ""}"><span title="${this._e(x.nome)}">${this._e(x.nome)}</span><small>nº</small><input type="number" min="0" max="255" step="1" data-a="robo-sala" data-c="${this._e(x.nome)}" value="${Number.isFinite(x.sala) ? x.sala : ""}" placeholder="—" aria-label="Número de ${this._e(x.nome)} no robô"></label>`).join("")}</div>
        <small class="sub-t">A calibração preenche os números. Mude só se "Limpar cômodo" mandar o robô para o cômodo errado.</small>` : ""}
      ${pisos.length ? `<div class="lnk"><a data-a="robo-corrigir">${this._rbCorrigir ? "Pronto" : "Corrigir números à mão"}</a></div>` : ""}
      ${prob.length ? `<small class="sub-t aviso-t">As divisões do robô não batem com a planta:<br>• ${prob.map((t) => this._e(t)).join("<br>• ")}</small>
        ${this._rbDivPrevia ? `<div class="rb-previa" role="status"><b>O que vai mudar no robô</b>${this._rbDivPrevia.length ? `<ol>${this._rbDivPrevia.map((p) => `<li><i class="${p.tipo}"></i>${p.tipo === "cortar" ? `Cortar entre <b>${this._e(p.nomes[0])}</b> e <b>${this._e(p.nomes[1])}</b>` : `Juntar <b>${this._e(p.comodo)}</b> (${p.salas.join(" + ")})`}</li>`).join("")}</ol>
          <small class="sub-t">Na planta: <span class="lg-corte">linha vermelha</span> = corte; <span class="lg-juntar">amarelo</span> = cômodo que vira um só. Se o robô recusar um passo, o ajuste tenta outro jeito.</small>` : `<small class="sub-t">Não achei divisas na planta para cortar. Corrija os números à mão.</small>`}</div>
        <div class="bts2"><button class="bt" data-a="robo-div-cancelar">Cancelar</button>${this._rbDivPrevia.length ? `<button class="bt pri" data-a="robo-divisoes" ${this._rbOcupado ? "disabled" : ""}>Aplicar no robô</button>` : ""}</div>`
        : `<div class="bts2"><button class="bt pri" data-a="robo-div-ver" ${this._rbOcupado ? "disabled" : ""}>Ver o que vai mudar</button></div>`}
        <small class="sub-t">Corta e junta os cômodos <b>no robô</b> (o app da marca também muda), um passo por vez, conferindo pelo mapa. O robô não anda.</small>
        <label class="op chk-l"><input type="checkbox" data-a="robo-div-nomes" ${this._rbDivNomes ? "checked" : ""}>Dar aos cômodos do robô os nomes da planta (senão ficam "room1", "room2"…)</label>` : cal ? `<small class="sub-t ok-t">✓ As divisões do robô batem com a planta.</small>` : ""}
      ${this._rbDivLog?.length ? `<div class="rb-log" role="log" aria-live="polite">${this._rbDivLog.map((t) => `<small class="sub-t">${this._e(t)}</small>`).join("")}</div>` : ""}`, ` <a>${pisos.length}</a>`) : "";
    // zonas proibidas / sem pano (só robô com zonas no Co-Vacuum e calibrado pelo chão)
    const zInfo = info ? info.zonas : undefined, zonas = this._rbZonasAtuais(), zMudou = !!this._rbZonasRasc && this._rbZonasRasc.eid === r.entidade;
    const zonasHtml = zInfo !== undefined && c?.chao ? sec("Zonas proibidas", `
      ${zInfo === null && !zMudou ? `<small class="sub-t aviso-t">O robô ainda não contou as zonas que já tem. Enviar daqui <b>troca todas</b> as zonas dele (as do app da marca também).</small>` : ""}
      ${zonas.length ? `<div class="rb-zonas">${zonas.map((z, i) => `<div class="cm"><span><b class="zn ${z.tipo === "sem_pano" ? "sem-pano" : ""}">${i + 1}</b> ${z.tipo === "sem_pano" ? "Sem pano" : "Proibida"}</span>
        <span class="zb"><button class="link" data-a="robo-zona-tipo" data-i="${i}">${z.tipo === "sem_pano" ? "virar proibida" : "virar sem pano"}</button><button class="ib" data-a="robo-zona-tirar" data-i="${i}" title="Tirar a zona ${i + 1}" aria-label="Tirar a zona ${i + 1}"><ha-icon icon="mdi:close"></ha-icon></button></span></div>`).join("")}</div>` : `<small class="sub-t">${zInfo === null && !zMudou ? "" : "Nenhuma zona. "}Proibida: o robô não entra. Sem pano: entra só sem o pano (tapete).</small>`}
      <div class="bts2"><button class="bt${this._marcando === "zona" ? " pri" : ""}" data-a="robo-zona-nova" ${zonas.length >= 10 ? "disabled" : ""}>${this._marcando === "zona" ? (this._rbZonaA ? "Toque no canto oposto…" : "Toque num canto da zona…") : "Desenhar zona"}</button>
        <select data-a="robo-zona-novo-tipo" aria-label="Tipo da zona nova" style="flex:1;min-width:0;width:auto"><option value="proibida" ${this._rbZonaTipo !== "sem_pano" ? "selected" : ""}>Proibida</option><option value="sem_pano" ${this._rbZonaTipo === "sem_pano" ? "selected" : ""}>Sem pano</option></select></div>
      ${zMudou ? `<div class="bts2"><button class="bt" data-a="robo-zona-descartar">Desfazer</button><button class="bt pri" data-a="robo-zona-enviar" ${this._rbOcupado ? "disabled" : ""}>${this._rbZonasConfirma ? "Toque de novo: trocar todas" : "Enviar ao robô"}</button></div>
        <small class="sub-t">Ainda não foi para o robô. Enviar troca as zonas dele por estas ${zonas.length}.</small>` : ""}`,
      ` <a>${zonas.length}</a>`) : "";
    // calibração manual, passo a passo (os mesmos pontos, comandos e marcação de hoje)
    const passo = (p, i) => {
      const ok = Number.isFinite(p.px), at = this._marcando === i || (!ok && (r.calib || []).findIndex((q) => !Number.isFinite(q.px)) === i);
      return `<div class="pas${ok ? " ok" : ""}${at && !ok ? " at" : ""}">
        <i>${ok ? '<ha-icon icon="mdi:check"></ha-icon>' : i + 1}</i>
        <div><b>Ponto ${i + 1}${i === 2 ? " <small>(opcional, mais preciso)</small>" : ""}</b>
          <small>${ok ? "marcado na planta" : this._marcando === i ? "toque no lugar da planta onde o robô parou" : "Limpar aqui e, quando ele parar, marque o centro na planta"}</small>
          <div class="xy"><label><small>X</small><input type="number" step="1" data-a="robo-coord" data-i="${i}" data-c="rx" value="${Number(p.rx) || 0}"></label>
            <label><small>Y</small><input type="number" step="1" data-a="robo-coord" data-i="${i}" data-c="ry" value="${Number(p.ry) || 0}"></label></div>
          <div class="pbt"><button class="bt neu mini" data-a="robo-ir" data-i="${i}" ${r.entidade ? "" : "disabled"} title="O robô vai até este ponto e limpa um quadrado de ~1,5 m em volta">Limpar aqui</button>
            <button class="bt ${ok ? "neu" : "pri"} mini" data-a="robo-marcar" data-i="${i}">${this._marcando === i ? "Toque na planta…" : ok ? "Remarcar" : "Marcar na planta"}</button></div></div></div>`;
    };
    const manualHtml = !podeArea ? sec("Área e ponto", `<small class="sub-t">Este robô (perfil básico) não aceita área nem ponto: só situação e botões.</small>`)
      : manual || !cam ? sec("Calibração manual", `
        <small class="sub-t">Para cada ponto, o robô vai até lá e limpa um quadrado de ~1,5 m; você marca o centro dele na planta (ou arrasta o número roxo). Vale o centro, não o quadrado.</small>
        <label class="op chk-l"><input type="checkbox" data-a="robo-ver-todos" ${this._rbVerTodos ? "checked" : ""}>Mostrar os outros botões na planta (para usar de referência)</label>
        <div class="passos">${(r.calib || []).map(passo).join("")}</div>
        <small class="sub-t ${c ? "ok-t" : ""}">${c ? `✓ Calibrado com ${marcados} pontos.` : `Faltam ${Math.max(0, 2 - marcados)} ${2 - marcados === 1 ? "ponto" : "pontos"}.`}</small>
        ${!cam && c ? `<div class="bts2"><button class="bt neu" data-a="robo-testar">${this._marcando === "teste" ? "Toque na planta…" : "Testar num ponto"}</button></div>` : ""}
        <div class="bts2"><button class="bt neu mini" data-a="robo-calib-limpar">Recomeçar a calibração</button></div>
        ${msg}`, cam ? ` <button class="link" data-a="rb-manual">fechar</button>` : "") : "";
    const a3 = cam ? (() => {
      const a = this._rbAj3d(), sl = (k, min, max, ps, v, rot) => `<label class="rb-aj"><span>${rot}</span><input type="range" min="${min}" max="${max}" step="${ps}" value="${v}" data-a="robo-aj3d" data-c="${k}"><b>${k.startsWith("s") ? `${Math.round(v * 100)}%` : `${v > 0 ? "+" : ""}${v.toFixed(1)}`}</b></label>`;
      return `<details class="rb-reserva"><summary>Ajuste manual do 3D</summary>
        <small class="sub-t">Normalmente não precisa: o Co-House calcula tudo do Sweet Home. Quando usar: a imagem 3D foi editada depois (cortada ou esticada); mova e estique até os contornos azuis encaixarem nas paredes.</small>
        ${sl("dx", -10, 10, 0.1, a.dx, "Esquerda / direita")}${sl("dy", -10, 10, 0.1, a.dy, "Subir / descer")}${sl("sx", 0.85, 1.15, 0.005, a.sx, "Esticar na largura")}${sl("sy", 0.85, 1.15, 0.005, a.sy, "Esticar na altura")}
        <div class="bts2"><button class="bt neu mini" data-a="robo-aj3d-zerar">Voltar ao original</button></div></details>`;
    })() : "";
    return `<aside class="lado robo-ed">${borda}
      <div class="cab"><span class="av rb"><ha-icon icon="mdi:robot-vacuum"></ha-icon></span><div class="nm"><h3 title="${this._e(r.entidade || "")}">${this._e(nomeRb)}</h3><small class="sub-t">${this._e([r.entidade ? "robô aspirador" : "escolha o robô", (r.entidade ? coTextoRobo(this._hass.states, r.entidade).toLowerCase() : ""), (() => { const b = this._hass.states[r.entidade]?.attributes?.battery_level; return b != null ? `${Math.round(b)}%` : ""; })()].filter(Boolean).join(" · "))}</small></div>${mais}</div>
      ${sec("Aparelho", `<select data-a="robo" data-c="entidade" aria-label="Robô"><option value="">— escolha —</option>${opcoes.map(([v, t]) => `<option value="${this._e(v)}" ${r.entidade === v ? "selected" : ""}>${this._e(t)}</option>`).join("")}</select>
        ${r.entidade ? `<small class="sub-t ent-id">Entidade: ${this._e(r.entidade)}</small>` : ""}
        ${lista === null ? `<small class="sub-t">Para limpar cômodo, área e ponto, instale a integração <b>Co-Vacuum</b>. Sem ela, só aparecem a situação e os botões.</small>` : dicaCv}`)}
      ${encaixe}${manual || !cam ? manualHtml : ""}${comodos}${zonasHtml}
      ${sec("Na planta", `${this._rbBaseHtml()}<div class="dica">${Array.isArray(r.base_chao) ? "Posição arrastada: marcada na vista de cima (Avançado)." : "Posição arrastada: arraste o ícone na planta; o canto amarelo muda o tamanho"} · ${Math.round((r.escala || 1) * 100)}%</div>
        <div class="lbl">Suavidade do movimento</div><div style="display:flex;align-items:center;gap:10px"><input type="range" min="0" max="5" step="1" value="${r.vivo_suave ?? 2}" data-a="robo-vivo" data-c="vivo_suave" style="flex:1" aria-label="Suavidade do movimento"><b style="font-size:12.5px;font-weight:500">${["0 · tempo real", "1 · segue de perto", "2 · suave", "3", "4", "5 · bem macio"][r.vivo_suave ?? 2]}</b></div>
        <label class="chk"><input type="checkbox" data-a="robo-vivo" data-c="vivo_prever" ${r.vivo_prever ? "checked" : ""}> Adivinhar o caminho entre uma posição e outra <small class="sub-t">mais fluido, pode errar nas curvas</small></label>`)}
      ${(() => { const im = this._cfgTrabalho().imagens || {}, f = this._folgaRobo(), velha = im.mascara_piso && (im.mascara_folga ?? ROBO_ALTURA_PADRAO) !== f;
        return sec("Altura do robô", `<div class="linha"><label><small>Altura (cm)</small><input type="number" min="1" max="60" step="0.5" inputmode="decimal" data-a="robo-alt" data-c="altura_cm" value="${this._e(String(r.altura_cm ?? ROBO_ALTURA_PADRAO))}"></label>
          <label><small>Margem de segurança (cm)</small><input type="number" min="0" max="20" step="0.5" inputmode="decimal" data-a="robo-alt" data-c="margem_cm" value="${this._e(String(r.margem_cm ?? ROBO_MARGEM_PADRAO))}"></label></div>
          <small class="sub-t">O verde dos cômodos passa embaixo de móvel suspenso a mais de ${f} cm do chão (rack, bancada, armário). É o piso livre do projeto, não o mapa do robô.</small>
          ${velha ? `<p class="erro">A máscara foi feita para ${this._e(String(im.mascara_folga ?? ROBO_ALTURA_PADRAO))} cm. <button class="bt neu mini" data-a="passo" data-p="1">Gerar de novo no Projeto 3D</button></p>` : ""}`); })()}
      <div class="sec${this._rbAjustes ? "" : " fech"}"><h4 data-a="robo-avanc" style="cursor:pointer">Avançado <span class="v">vista de cima, 3D, botão da base ${this._rbAjustes ? "▾" : "›"}</span></h4>${this._rbAjustes ? `
        ${cam ? `<label class="lig-c"><span>Foto vista de cima</span><select data-a="robo" data-c="vista_cima">
          <option value="">${this._cfgTrabalho().imagens?.cima ? "Automática (a vista de cima 2D do Projeto 3D)" : "— planta desenhada (sem foto) —"}</option>${this._imgsVivas().map((im) => `<option value="${this._e(im.arquivo)}" ${r.vista_cima === im.arquivo ? "selected" : ""}>${this._e(im.arquivo)}</option>`).join("")}</select></label>
          <small class="sub-t">Aparece ao desenhar uma área. É gerada sozinha ao importar o Sweet Home; aqui é só para trocar.</small>
          <div class="bts2"><button class="bt${this._rbAjustaBase ? " pri" : ""}" data-a="robo-ajusta-base">${this._rbAjustaBase ? "✓ Voltar para a planta 3D" : "Ajustar a base na vista de cima"}</button></div>` : ""}
        <div class="sub">${this._campoBusca(`data-a="robo" data-c="voltar"`, r.voltar || "", "Botão de voltar à base (opcional)", ["switch", "button", "input_button", "script"])}
          <small class="sub-t">Vazio = comando padrão do robô. Se o "voltar" é um interruptor separado (ex.: pelo LocalTuya), escolha aqui.</small></div>
        ${a3}` : ""}</div>
    </aside>`;
  }

  async _rbIr(rx, ry, px, py) {
    try {
      await this._hass.callService("co_vacuum", "go_to", { entity_id: this._rb.entidade, x: Math.round(rx), y: Math.round(ry) });
      this._rbMsg = { texto: px === undefined ? `Enviado: limpar aqui (${Math.round(rx)}, ${Math.round(ry)}). Ele limpa um quadrado de ~1,5 m em volta do ponto: marque na planta o centro desse quadrado. Se ele estava voltando à base, mande de novo quando chegar.`
        : "Enviado. Veja se o quadrado que ele limpa fica em volta de onde você tocou (marcador ✓)." };
    } catch (e) {
      this._rbMsg = { erro: true, texto: this._erroTexto(e, "O robô não respondeu.", "co_vacuum") };
    }
    this._render();
  }

  async _acaoRobo(a, el) {
    if (a === "novo-robo") {
      this._rbCarregarLista();
      const primeiro = (this._rbLista || [])[0]?.entidade || Object.keys(this._hass.states).find((e) => e.startsWith("vacuum.")) || "";
      this._rb = { entidade: primeiro, x: 50, y: 50, calib: this._rbPadraoCalib(), areas: [] };
      this._sel = "robo";
      this._render();
      return true;
    }
    if (!this._rb) return false;
    if (a === "robo-base") { // origem da posição da base: do mapa do robô (automática, padrão) ou a arrastada (manual)
      if (el.dataset.v === "manual") this._rb.base_origem = "manual"; else delete this._rb.base_origem;
      this._render();
      return true;
    }
    if (a === "robo-vivo") {
      if (el.type === "checkbox") { if (el.checked) this._rb.vivo_prever = true; else delete this._rb.vivo_prever; }
      else { const v = Math.round(parseFloat(el.value)); if (v >= 0 && v <= 5 && v !== 2) this._rb[el.dataset.c] = v; else delete this._rb[el.dataset.c]; }
      this._render();
      return true;
    }
    if (a === "robo-alt") { // altura e margem do robô (cm): número dentro de limites; vazio = padrão
      const v = parseFloat(String(el.value).replace(",", ".")), [mi, ma] = el.dataset.c === "altura_cm" ? [1, 60] : [0, 20];
      if (Number.isFinite(v)) this._rb[el.dataset.c] = Math.min(ma, Math.max(mi, Math.round(v * 10) / 10)); else delete this._rb[el.dataset.c];
      this._render();
      return true;
    }
    if (a === "robo") {
      const v = String(el.value || "").trim();
      if (v) this._rb[el.dataset.c] = v; else delete this._rb[el.dataset.c];
      this._render();
      return true;
    }
    if (a === "robo-coord") {
      const p = this._rb.calib[+el.dataset.i], v = Math.round(parseFloat(String(el.value).replace(",", ".")));
      if (p) p[el.dataset.c] = Number.isFinite(v) ? Math.max(-32767, Math.min(32767, v)) : 0;
      this._render();
      return true;
    }
    if (a === "robo-marcar" || a === "robo-testar") {
      const alvo = a === "robo-testar" ? "teste" : +el.dataset.i;
      this._marcando = this._marcando === alvo ? null : alvo;
      this._render();
      return true;
    }
    if (a === "robo-ir") {
      const p = this._rb.calib[+el.dataset.i];
      if (p) await this._rbIr(p.rx, p.ry);
      return true; // não muda a configuração: o desfazer ignora
    }
    if (a === "robo-sala") {
      const v = parseInt(el.value, 10), salas = this._rb.salas = { ...(this._rb.salas || {}) };
      if (Number.isFinite(v) && v >= 0 && v <= 255) salas[el.dataset.c] = v; else delete salas[el.dataset.c];
      this._render();
      return true;
    }
    if (a === "robo-importar") { // arquivo gerado no PC a partir do mapa do robô: calibração pelo chão + números dos cômodos
      const f = el.files?.[0];
      if (!f) return true;
      try {
        const d = JSON.parse(await f.text());
        const pts = (Array.isArray(d.calib_chao) ? d.calib_chao : []).filter((p) => p && [p.x, p.y, p.rx, p.ry].every((v) => Number.isFinite(Number(v))))
          .map((p) => ({ x: Math.round(Number(p.x) * 10) / 10, y: Math.round(Number(p.y) * 10) / 10, rx: Math.round(Number(p.rx)), ry: Math.round(Number(p.ry)) }));
        if (pts.length < 2) throw new Error("o arquivo não tem a calibração (calib_chao)");
        const nomes = new Set(this._rbComodos().map((c) => c.nome));
        const salas = Object.fromEntries(Object.entries(d.salas || {}).filter(([n, v]) => nomes.has(n) && Number.isInteger(v) && v >= 0 && v <= 255));
        const fora = Object.keys(d.salas || {}).filter((n) => !nomes.has(n));
        this._rb.calib_chao = pts;
        this._rb.salas = { ...(this._rb.salas || {}), ...salas };
        this._rbMsg = { texto: `✓ Importado: calibração automática (${pts.length} pontos) e ${Object.keys(salas).length} cômodos.${fora.length ? ` Sem par na planta: ${fora.join(", ")}.` : ""} Toque em Salvar.` };
      } catch (e) {
        this._rbMsg = { erro: true, texto: `Não consegui ler o arquivo: ${this._erroTexto(e, "ele não parece uma calibração do Co-House.")}` };
      }
      el.value = "";
      this._render();
      return true;
    }
    if (a === "robo-aj3d") {
      const v = parseFloat(el.value), aj = this._rb.ajuste3d = { ...this._rbAj3d() };
      if (Number.isFinite(v)) aj[el.dataset.c] = v;
      this._render();
      return true;
    }
    if (a === "robo-aj3d-zerar") { delete this._rb.ajuste3d; this._render(); return true; }
    if (a === "robo-calibrar") { this._rbCalibrar(); return true; }
    if (a === "robo-div-nomes") { this._rbDivNomes = !!el.checked; return true; }
    if (a === "robo-zona-nova") { this._rbZonaA = null; this._marcando = this._marcando === "zona" ? null : "zona"; this._render(); return true; }
    if (a === "robo-zona-novo-tipo") { this._rbZonaTipo = el.value; return true; }
    if (a === "robo-zona-tipo") { this._rbZonasMudar((l) => { const z = l[+el.dataset.i]; if (z) z.tipo = z.tipo === "sem_pano" ? "proibida" : "sem_pano"; }); return true; }
    if (a === "robo-zona-tirar") { this._rbZonasMudar((l) => l.splice(+el.dataset.i, 1)); return true; }
    if (a === "robo-zona-descartar") { this._rbZonasRasc = null; this._rbZonasConfirma = false; this._render(); return true; }
    if (a === "robo-zona-enviar") {
      if (this._rbZonasInfo() === null && !this._rbZonasConfirma) { this._rbZonasConfirma = true; this._render(); return true; }
      this._rbZonasEnviar(); return true;
    }
    if (a === "robo-div-ver") { this._rbDivPreparar(); return true; }
    if (a === "robo-div-cancelar") { this._rbDivPrevia = null; this._render(); return true; }
    if (a === "robo-divisoes") { if (this._rbDivPrevia?.length) this._rbDivisoes(); return true; }
    if (a === "robo-auto-limpar") { delete this._rb.calib_chao; this._rbMsg = { texto: "Voltou a usar os pontos marcados à mão." }; this._render(); return true; }
    if (a === "robo-corrigir") { this._rbCorrigir = !this._rbCorrigir; this._render(); return true; }
    if (a === "robo-avanc") { this._rbAjustes = !this._rbAjustes; this._render(); return true; }
    if (a === "robo-ajusta-base") { this._rbAjustaBase = !this._rbAjustaBase; this._marcando = null; this._render(); return true; }
    if (a === "robo-ver-todos") { this._rbVerTodos = !!el.checked; this._render(); return true; }
    if (a === "robo-calib-limpar") { this._rb.calib = this._rbPadraoCalib(); this._rbTeste = null; this._marcando = null; this._render(); return true; }
    if (a === "robo-excluir" && !this._rbExcluirConfirma) { this._rbExcluirConfirma = true; this._render(); return true; }
    if (a === "robo-excluir") { this._rbExcluirConfirma = false; this._rb = null; this._sel = null; this._marcando = null; this._render(); return true; }
    return false;
  }

  // O que vai para a configuração (pontos sem marcação ficam de fora; áreas guardadas na planta vão junto)
  // Escolha de texto das luzes acesas (a mesma regra do card: _luzTextos); sem escolha, o texto do botão já escrito vale
  _luzModos(o = {}) {
    const ok = (m) => ["padrao", "proprio", "simbolo"].includes(m);
    return { mc: ok(o.modo_contador) ? o.modo_contador : "padrao", mb: ok(o.modo_botao) ? o.modo_botao : (String(o.texto_botao || "").trim() ? "proprio" : "padrao") };
  }

  // Prévia da faixa de cima do card (13/12/2026), no lugar em que ela fica na tela inicial. Os indicadores "No resumo"
  // aparecem aqui (tocar seleciona); saudação, luzes, robô e engrenagem aparecem apagados, só de referência. Não arrasta.
  _faixaPrevia(alto = false) {
    const ex = this._extras || {}, ilha = ex.visual?.resumo === "ilha";
    const ic = (n) => `<ha-icon icon="mdi:${n}"></ha-icon>`;
    const meds = this._meds.filter((m) => m.onde !== "lugar" && !this._decMedEsconde(m)).map((m) => {
      const pv = this._previaIndicador(m), k = `med:${m.id}`;
      return `<button class="fp-med${this._sel === k ? " sel" : ""}${this._piscando(k) ? " pisca" : ""}" data-a="sel" data-k="${this._e(k)}" title="${this._e(m.nome || "Indicador")}: tocar para configurar">${pv.emoji ? `<span aria-hidden="true">${this._e(pv.emoji)}</span>` : ic(String(pv.icone).replace(/^mdi:/, ""))}<span>${this._e(pv.txt || m.nome || "Indicador")}</span></button>`;
    }).join("");
    const sau = ex.saudacao?.mostrar ? `<button class="fp-ref${this._sel === "ex:saudacao" ? " sel" : ""}" data-a="sel" data-k="ex:saudacao" title="Hora e saudação: tocar para configurar">${ic("weather-sunny")}<span class="fp-t">Hora e saudação</span></button>` : "";
    const luzes = ex.luzes?.mostrar ? `<button class="fp-ref${this._sel === "ex:luzes" ? " sel" : ""}" data-a="sel" data-k="ex:luzes" title="Luzes acesas: tocar para configurar">${ic("lightbulb-group")}<span class="fp-t">Luzes acesas</span></button>` : "";
    const robo = this._rb && !this._rbOculto() ? `<span class="fp-ref">${ic("robot-vacuum")}</span>` : "";
    const lados = ilha ? `<div class="fp-g">${sau}${luzes}${meds}${robo}<span class="fp-ref">${ic("cog-outline")}</span></div>`
      : `<div class="fp-g">${sau}</div><div class="fp-g">${luzes}</div><div class="fp-g">${meds}${robo}<span class="fp-ref">${ic("cog-outline")}</span></div>`;
    return `<div class="faixa-prev${ilha ? " ilha" : ""}${alto ? " fp-alto" : ""}" aria-label="Prévia da faixa de cima do card">${lados}</div>`;
  }

  // Item recém-adicionado (13/12/2026): pisca no meio da planta até ser movido (arrastar ou setas). Só na tela do editor.
  _posItem(chave) {
    if (String(chave).startsWith("med:")) { const m = this._meds.find((x) => `med:${x.id}` === chave); return m ? `${m.x},${m.y}` : null; }
    const b = this._botoes[chave]; return b ? `${b.x},${b.y}` : null;
  }
  _marcarNovo(chave) { this._novo = { chave, pos: this._posItem(chave) }; }
  _piscando(chave) {
    if (!this._novo || this._novo.chave !== chave) return false;
    if (this._posItem(chave) !== this._novo.pos) { this._novo = null; return false; } // moveu: para de piscar
    return true;
  }

  // Robô escondido pelo olhinho (robo.mostrar: false): some da planta (robô, base, rota); calibração e áreas ficam guardadas
  _rbOculto() { return this._rb?.mostrar === false; }

  _rbParaSalvar() {
    const r = this._rb, n = (v) => Math.round(Number(v) * 100) / 100;
    return { entidade: r.entidade, ...(r.mostrar === false ? { mostrar: false } : {}), x: n(r.x), y: n(r.y), ...(r.vista_cima ? { vista_cima: r.vista_cima } : {}), ...(Array.isArray(r.base_chao) ? { base_chao: r.base_chao } : {}), ...(r.base_origem === "manual" ? { base_origem: "manual" } : {}), ...(r.escala && r.escala !== 1 ? { escala: n(r.escala) } : {}), ...(r.voltar ? { voltar: r.voltar } : {}),
      calib: (r.calib || []).map((p) => ({ rx: Math.round(Number(p.rx) || 0), ry: Math.round(Number(p.ry) || 0),
        ...(Number.isFinite(p.px) ? { px: n(p.px), py: n(p.py) } : {}) })),
      areas: (r.areas || []).filter((a) => a && a.id),
      ...(r.salas && Object.keys(r.salas).length ? { salas: r.salas } : {}),
      ...(Array.isArray(r.calib_chao) && r.calib_chao.length >= 2 ? { calib_chao: r.calib_chao } : {}),
      ...(r.ajuste3d && ["sx", "sy", "dx", "dy"].some((k) => Number(r.ajuste3d[k]) !== (k[0] === "s" ? 1 : 0)) ? { ajuste3d: (({ sx, sy, dx, dy }) => ({ sx: n(sx || 1), sy: n(sy || 1), dx: n(dx || 0), dy: n(dy || 0) }))(r.ajuste3d) } : {}),
      ...(this._rbCam() && this._baseWH ? { cam: (({ x, y, z, yaw, pitch, fov }) => ({ x, y, z, yaw, pitch, fov }))(this._rbCam()), wh: this._baseWH, comodos: this._rbComodos() } : {}) };
  }

  _botao(chave) {
    const b = this._gerado.lista.find((x) => x.chave === chave) || {};
    return (this._botoes[chave] = { ...(this._botoes[chave] || {}), x: this._botoes[chave]?.x ?? b.x, y: this._botoes[chave]?.y ?? b.y });
  }

  // Arrastar (mover) e puxar cantos (tamanho), com mouse ou dedo; setas movem o selecionado
  _ligarArrastar() {
    this._desenharAbs();
    this._desenharBrs();
    const caixa = this.shadowRoot.querySelector(".p4");
    if (!caixa) return;
    this._menuAquiLigar(caixa);
    this._agrupar();
    this._agrupaVigia = this._agrupaVigia || new ResizeObserver(() => this._agrupar()); // zoom ou giro: junta ou separa de novo
    this._agrupaVigia.disconnect(); this._agrupaVigia.observe(caixa);
    const r2 = (v) => Math.round(v * 100) / 100;
    // Teclado: Enter/Espaço seleciona; setas movem 0,5% (Shift: 2%); cada toque entra no Desfazer
    const teclado = (el, alvo, chave) => el.addEventListener("keydown", (ev) => {
      const passo = ev.shiftKey ? 2 : 0.5;
      const d = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[ev.key];
      if (!d) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this._sel = chave; this._render(); // o foco volta para o mesmo objeto (as setas seguem valendo)
        const k = ["chave", "extra", "med", "robo"].find((x) => el.dataset[x] !== undefined);
        if (k) this.shadowRoot.querySelector(`.p4 [data-${k}="${CSS.escape(el.dataset[k])}"]`)?.focus(); } return; }
      ev.preventDefault();
      const antes = this._estadoPlanta(), o = alvo();
      if (!o) return;
      o.x = r2(lim(o.x + d[0])); o.y = r2(lim(o.y + d[1]));
      el.style.left = `${o.x}%`; el.style.top = `${o.y}%`;
      this._empilhar(antes);
    });
    const lim = (v) => r2(Math.min(100, Math.max(0, v)));
    // 14/12/2026: com zoom, segurar e arrastar o fundo da planta (ou o botão do meio do mouse em qualquer lugar) move a
    // vista, como uma mão. Botões, indicadores e alças continuam com o arrastar deles; um toque sem arrastar segue igual.
    const rol = this.shadowRoot.querySelector(".palco-rol");
    if (rol) rol.addEventListener("pointerdown", (ev) => {
      if (this._marcando != null || (ev.button !== 0 && ev.button !== 1) || ev.pointerType === "touch") return; // no toque, o próprio navegador já rola
      if (rol.scrollWidth <= rol.clientWidth + 1 && rol.scrollHeight <= rol.clientHeight + 1) return;
      if (ev.button === 0 && ev.target.closest?.(".mk, .ar, .kw, .mk-ex, .rb-mk, .rb-pin, .rb-cima-svg, [data-a], button, input, select, textarea, a, label")) return;
      const x0 = ev.clientX, y0 = ev.clientY, l0 = rol.scrollLeft, t0 = rol.scrollTop;
      let andou = false;
      if (ev.button === 1) ev.preventDefault(); // sem o "autoscroll" do botão do meio
      const mover = (e) => {
        const dx = e.clientX - x0, dy = e.clientY - y0;
        if (!andou && Math.hypot(dx, dy) < 4) return;
        if (!andou) { andou = true; rol.classList.add("pan"); try { rol.setPointerCapture(ev.pointerId); } catch (er) { /* sem captura */ } }
        rol.scrollLeft = l0 - dx; rol.scrollTop = t0 - dy;
      };
      const fim = () => {
        rol.removeEventListener("pointermove", mover); rol.removeEventListener("pointerup", fim); rol.removeEventListener("pointercancel", fim);
        rol.classList.remove("pan");
        if (andou) rol.addEventListener("click", (c) => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true }); // arrastou: não vale como toque
      };
      rol.addEventListener("pointermove", mover);
      rol.addEventListener("pointerup", fim);
      rol.addEventListener("pointercancel", fim);
    });
    // 14/12/2026: rodinha do mouse em cima da planta = zoom no ponto do mouse (Shift + rodinha rola para os lados, como
    // sempre). Vários giros seguidos viram um redesenho só por quadro; o ponto embaixo do mouse fica no lugar.
    if (rol) rol.addEventListener("wheel", (ev) => {
      if (ev.shiftKey || this._marcando != null) return;
      ev.preventDefault();
      const palco = rol.querySelector(".palco");
      if (!palco) return;
      const z0 = this._zoomP || 1, dy = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY;
      const z1 = Math.round(Math.min(3, Math.max(1, (this._zoomRoda ?? z0) * Math.exp(-dy * 0.0015))) * 20) / 20;
      this._zoomRoda = z1;
      const r = palco.getBoundingClientRect();
      this._zoomAncora = { cx: ev.clientX, cy: ev.clientY, fx: (ev.clientX - r.left) / r.width, fy: (ev.clientY - r.top) / r.height };
      if (this._zoomRodaPend) return;
      this._zoomRodaPend = true;
      requestAnimationFrame(() => {
        this._zoomRodaPend = false;
        const z = this._zoomRoda; this._zoomRoda = undefined;
        if (z === (this._zoomP || 1)) { this._zoomAncora = null; return; } // já no limite: nada muda
        this._zoomP = z;
        this._render();
      });
    }, { passive: false });
    if (rol && this._zoomAncora) { // depois do zoom pela rodinha: devolve o ponto que estava embaixo do mouse
      const a = this._zoomAncora; this._zoomAncora = null;
      const ajustar = () => { const pa = rol.querySelector(".palco"); if (!pa) return; const r = pa.getBoundingClientRect();
        rol.scrollLeft += r.left + a.fx * r.width - a.cx; rol.scrollTop += r.top + a.fy * r.height - a.cy; };
      ajustar();
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(ajustar);
    }
    // quadro do lado: a borda esquerda alarga / estreita (fica lembrado neste navegador)
    const borda = this.shadowRoot.querySelector(".lado-borda"), grade = this.shadowRoot.querySelector(".corpo");
    if (borda && grade) borda.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      const w0 = this._ladoW, x0 = ev.clientX;
      borda.setPointerCapture(ev.pointerId);
      const mover = (e) => { this._ladoW = Math.round(Math.min(760, Math.max(320, w0 - (e.clientX - x0)))); grade.style.setProperty("--insp", `${this._ladoW}px`); };
      borda.addEventListener("pointermove", mover);
      borda.addEventListener("pointerup", () => {
        borda.removeEventListener("pointermove", mover);
        try { localStorage.setItem("co_house_lado_w", String(this._ladoW)); } catch (e) { /* sem armazenamento */ }
      }, { once: true });
    });
    // saudação, quadro de luzes e medidores: arrastar move; o canto amarelo muda o tamanho
    const livre = (el, obj, aoSoltar) => el.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      const antes = this._estadoPlanta();
      const r = caixa.getBoundingClientRect(), modo = ev.target.dataset?.canto, esc = modo === "esc";
      const er = el.getBoundingClientRect(), cx = er.left + er.width / 2, cy = er.top + er.height / 2;
      const ini = { x: obj.x, y: obj.y, e: obj.escala || 1, px: ev.clientX, py: ev.clientY, d: Math.hypot(ev.clientX - cx, ev.clientY - cy) || 1 };
      el.setPointerCapture(ev.pointerId);
      let moveu = false;
      const mover = (e) => {
        moveu = true;
        if (esc) obj.escala = r2(Math.min(3, Math.max(this._meds.includes(obj) ? 0.3 : 0.5, (ini.e * Math.hypot(e.clientX - cx, e.clientY - cy)) / ini.d)));
        else if (modo === "girar") { // a bolinha fica em cima: 0° = em pé; encosta nos múltiplos de 45°
          let a = Math.round((Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90);
          if (a > 180) a -= 360;
          for (const s of [-135, -90, -45, 0, 45, 90, 135, 180, -180]) if (Math.abs(a - s) <= 4) a = s === -180 ? 180 : s;
          obj.angulo = a;
        } else { obj.x = lim(ini.x + ((e.clientX - ini.px) / r.width) * 100); obj.y = lim(ini.y + ((e.clientY - ini.py) / r.height) * 100); }
        el.style.left = `${obj.x}%`; el.style.top = `${obj.y}%`; el.style.setProperty("--e", String(obj.escala || 1));
        el.style.transform = `translate(-50%,-50%)${obj.angulo ? ` rotate(${obj.angulo}deg)` : ""}`;
      };
      const solta = () => { el.removeEventListener("pointermove", mover); if (moveu) this._empilhar(antes); aoSoltar(moveu); };
      el.addEventListener("pointermove", mover);
      el.addEventListener("pointerup", solta, { once: true });
      el.addEventListener("pointercancel", solta, { once: true });
    });
    if (this._marcando != null && this._rb) caixa.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const b = caixa.getBoundingClientRect(), px = lim(((ev.clientX - b.left) / b.width) * 100), py = lim(((ev.clientY - b.top) / b.height) * 100);
      const m = this._marcando;
      this._marcando = null;
      if (m === "zona") { this._rbZonaCanto(px, py); return; }
      if (m === "teste") {
        const c = this._rbCalibrado();
        if (c) { const [rx, ry] = c.paraRobo(px, py); this._rbTeste = { px, py }; this._rbIr(rx, ry, px, py); }
        return;
      }
      const antes = this._estadoPlanta(), p = this._rb.calib[m];
      if (p) { p.px = px; p.py = py; this._rbMsg = null; }
      this._empilhar(antes);
      this._render();
    }, { capture: true });
    caixa.querySelectorAll(".rb-pin[data-pin]").forEach((pin) => pin.addEventListener("pointerdown", (ev) => {
      if (this._marcando != null) return; // no modo "toque na planta" quem manda é o toque
      ev.preventDefault(); ev.stopPropagation();
      const p = this._rb?.calib?.[+pin.dataset.pin];
      if (!p) return;
      const antes = this._estadoPlanta(), r = caixa.getBoundingClientRect();
      const ini = { x: parseFloat(pin.style.left), y: parseFloat(pin.style.top), px: ev.clientX, py: ev.clientY };
      pin.setPointerCapture(ev.pointerId);
      pin.classList.add("arrastando");
      let moveu = false;
      const mover = (e) => {
        moveu = true;
        p.px = lim(ini.x + ((e.clientX - ini.px) / r.width) * 100); p.py = lim(ini.y + ((e.clientY - ini.py) / r.height) * 100);
        pin.style.left = `${p.px}%`; pin.style.top = `${p.py}%`; pin.classList.remove("rb-falta");
      };
      const solta = () => { pin.removeEventListener("pointermove", mover); if (moveu) { this._rbMsg = null; this._empilhar(antes); } this._render(); };
      pin.addEventListener("pointermove", mover);
      pin.addEventListener("pointerup", solta, { once: true });
      pin.addEventListener("pointercancel", solta, { once: true });
    }));
    const cimaSvg = this.shadowRoot.querySelector(".rb-cima-svg"), C = cimaSvg && this._rbCima();
    if (cimaSvg && C) {
      const ponto = cimaSvg.querySelector(".rb-cima-base");
      const chao = (e) => { const m = cimaSvg.getScreenCTM(); if (!m) return null; const pt = cimaSvg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(m.inverse()); return [q.x, q.y]; };
      cimaSvg.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        const antes = this._estadoPlanta();
        cimaSvg.setPointerCapture(ev.pointerId);
        const mover = (e) => { const q = chao(e); if (!q) return; ponto.setAttribute("transform", `translate(${q[0].toFixed(1)} ${q[1].toFixed(1)})`); const f = C.Ti(q[0], q[1]); this._rb.base_chao = [Math.round(f[0]), Math.round(f[1])]; };
        mover(ev);
        cimaSvg.addEventListener("pointermove", mover);
        const fim = () => { cimaSvg.removeEventListener("pointermove", mover); this._empilhar(antes); this._render(); };
        cimaSvg.addEventListener("pointerup", fim, { once: true });
        cimaSvg.addEventListener("pointercancel", fim, { once: true });
      });
    }
    const rbEl = caixa.querySelector(".rb-mk");
    if (rbEl && this._rb) livre(rbEl, this._rb, (moveu) => { if (moveu || this._sel !== "robo") { this._sel = "robo"; this._render(); } });
    caixa.querySelectorAll(".mk-ex").forEach((el) => livre(el, this._extras[el.dataset.extra], (moveu) => {
      const k = `ex:${el.dataset.extra}`;
      if (moveu || this._sel !== k) { this._sel = k; this._render(); }
    }));
    caixa.querySelectorAll(".kw").forEach((el) => {
      const m = this._meds.find((x) => String(x.id) === el.dataset.med);
      if (m) livre(el, m, (moveu) => { const k = `med:${m.id}`; if (moveu || this._sel !== k) { this._sel = k; this._render(); } });
    });
    // seletor de ícones do HA (quando existe): valor do botão selecionado
    const pick = this.shadowRoot.querySelector("ha-icon-picker.ico-pick");
    if (pick && this._sel) {
      pick.hass = this._hass;
      pick.value = this._gerado.lista.find((x) => x.chave === this._sel)?.icon || "";
      pick.addEventListener("value-changed", (ev) => { const antes = this._estadoPlanta(); this._botao(this._sel).icon = ev.detail?.value || ""; this._render(); this._empilhar(antes); });
    }
    this.shadowRoot.querySelectorAll("ha-icon-picker.ico-pick-ab").forEach((pk) => {
      const x = (this._abs || []).find((v) => `ab:${v.id}` === this._sel), alvo = x && pk.dataset.de === "persiana" ? this._abIntegrada(x) : x && pk.dataset.de === "direita" ? this._abVistaDireita(x) : x;
      if (!alvo) return;
      pk.hass = this._hass; pk.value = alvo.icone || ""; pk.placeholder = this._abIcone(alvo);
      pk.addEventListener("value-changed", (ev) => { const antes = this._estadoPlanta(); if (this._acaoAb("ab", { dataset: { c: "icone", de: pk.dataset.de }, value: ev.detail?.value || "" })) this._empilhar(antes); });
    });
    const area = this.shadowRoot.querySelector("textarea.modelo");
    if (area) {
      const atualizar = () => {
        const mk = caixa.querySelector('.mk-ex[data-extra="saudacao"]');
        if (mk) mk.innerHTML = (this._corpoSaudacao({ modelo: area.value }) || "<small>(nada para mostrar)</small>") + '<i class="h d" data-canto="esc"></i>';
      };
      area.addEventListener("input", atualizar);
      this.shadowRoot.querySelectorAll(".ins button").forEach((b) => {
        b.addEventListener("mousedown", (ev) => ev.preventDefault()); // não tira o cursor da caixa
        b.addEventListener("click", () => {
          const s = area.selectionStart ?? area.value.length, f = area.selectionEnd ?? s, m = b.dataset.t;
          area.value = area.value.slice(0, s) + m + area.value.slice(f);
          area.focus();
          area.selectionStart = area.selectionEnd = s + m.length;
          atualizar();
          this._salvarModelo(area.value);
        });
      });
    }
    const pickM = this.shadowRoot.querySelector("ha-icon-picker.ico-pick-m");
    const mSel = String(this._sel || "").startsWith("med:") && this._meds.find((x) => `med:${x.id}` === this._sel);
    if (pickM && mSel) {
      pickM.hass = this._hass;
      pickM.value = mSel.icone || "";
      pickM.addEventListener("value-changed", (ev) => this._acaoPlanta("med", { dataset: { m: String(mSel.id), c: "icone" }, value: ev.detail?.value || "" }));
    }
    caixa.querySelectorAll(".mk, .ar").forEach((el) => {
      el.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        const chave = el.dataset.chave, canto = ev.target.dataset?.canto;
        const mudouSel = this._sel !== chave, antes = this._estadoPlanta();
        this._sel = chave;
        caixa.querySelectorAll(".sel").forEach((x) => x.classList.remove("sel"));
        el.classList.add("sel");
        // o ajuste do botão só nasce se ele for arrastado (tocar para selecionar não muda a planta)
        const g = this._gerado.lista.find((x) => x.chave === chave), b0 = this._botoes[chave] || {};
        const r = caixa.getBoundingClientRect(), ini = { ...b0, x: b0.x ?? g.x, y: b0.y ?? g.y, px: ev.clientX, py: ev.clientY };
        ini.w = b0.w ?? g.w; ini.h = b0.h ?? g.h;
        let b = null;
        el.setPointerCapture(ev.pointerId);
        el.classList.add("arrastando");
        let moveu = false;
        const mover = (e) => {
          moveu = true;
          b = b || this._botao(chave);
          const dx = ((e.clientX - ini.px) / r.width) * 100, dy = ((e.clientY - ini.py) / r.height) * 100;
          if (!canto) {
            b.x = lim(ini.x + dx); b.y = lim(ini.y + dy);
          } else if (canto === "r") { // círculo: a bolinha da borda muda o diâmetro
            b.w = r2(Math.max(1, Math.abs((e.clientX - r.left) / r.width * 100 - ini.x) * 2));
          } else { // retângulo: o canto puxado anda, o oposto fica parado
            const sx = canto === "b" || canto === "d" ? 1 : -1, sy = canto === "c" || canto === "d" ? 1 : -1;
            const w = Math.max(1, ini.w + sx * dx), h = Math.max(1, ini.h + sy * dy);
            b.w = r2(w); b.h = r2(h);
            b.x = r2(ini.x + sx * (w - ini.w) / 2); b.y = r2(ini.y + sy * (h - ini.h) / 2);
          }
          el.style.left = `${b.x}%`; el.style.top = `${b.y}%`;
          if (b.w != null && el.classList.contains("ar")) el.style.width = `${b.w}%`;
          if (b.h != null && el.classList.contains("ret")) el.style.height = `${b.h}%`;
        };
        const solta = () => {
          el.classList.remove("arrastando");
          el.removeEventListener("pointermove", mover);
          if (moveu) this._empilhar(antes);
          if (moveu || mudouSel) this._render(); // atualiza os números e o quadro de opções
        };
        el.addEventListener("pointermove", mover);
        el.addEventListener("pointerup", solta, { once: true });
        el.addEventListener("pointercancel", solta, { once: true });
      });
      teclado(el, () => this._botao(el.dataset.chave), el.dataset.chave);
    });
    caixa.querySelectorAll(".mk-ex").forEach((el) => teclado(el, () => this._extras[el.dataset.extra], `ex:${el.dataset.extra}`));
    caixa.querySelectorAll(".kw").forEach((el) => teclado(el, () => this._meds.find((m) => String(m.id) === el.dataset.med), `med:${el.dataset.med}`));
    const rbMk = caixa.querySelector(".rb-mk");
    if (rbMk && this._rb) teclado(rbMk, () => this._rb, "robo");
  }

  // A configuração completa a publicar (as três abas). Sem a planta apagada, vai só o que já existe (Sweet Home, imagens).
  async _cfgParaSalvar() {
    if (this._faltaCamera()) throw new Error("Escolha a câmera usada nas imagens na aba Projeto 3D antes de salvar.");
    if (this._fundoVelho()) throw new Error("A foto principal ainda é da planta antiga. Envie a nova na aba Imagens antes de salvar.");
    const cfgT = this._cfgTrabalho(true);
    const agora = new Date().toISOString();
    const out = { ...cfgT, imagens: { ...cfgT.imagens, salvo_em: agora }, ligacoes: { ...cfgT.ligacoes, salvo_em: agora } };
    if (!cfgT.imagens.base) return out;
    const wh = (await this._medirBase()) || [2560, 1280];
    out.sh3d = await this._brGuardar(out.sh3d, wh);
    this._iniciarTrabalho();
    // as imagens do rascunho vão para a pasta publicada ao salvar: os endereços da planta já apontam para lá
    const g = CoHouseGerar.planta(cfgT, this._pastaImagens(), wh[0], wh[1], this._botoes, { sugestoes: this._autoPos || {} });
    const ex = this._extras;
    const pos = (o) => ({ x: o.x, y: o.y, ...(o.escala && o.escala !== 1 ? { escala: o.escala } : {}) });
    const { robo: _r, resumo: _v, ...semRobo } = out, { resumo: _v2, ...comRobo } = out;
    const resumo = ex.visual?.resumo && ex.visual.resumo !== "cantos" ? { resumo: ex.visual.resumo } : {}; // cantos é o padrão: não precisa gravar
    const { portrait_warning: _pw, preencher_tela: _pt, ...semCel } = this._rb?.entidade ? comRobo : semRobo;
    const cel = ex.celular?.virar ? { portrait_warning: true } : {}; // só grava se estiver marcado; preencher_tela antiga sai
    return { ...semCel, ...cel, ...resumo, image: g.image, layers: g.layers, icons: g.icons, botoes: this._botoes, aplicado_em: agora,
      mostrar_saudacao: ex.saudacao.mostrar, mostrar_luzes: ex.luzes.mostrar, saudacao_pos: pos(ex.saudacao), luzes_pos: pos(ex.luzes),
      saudacao_opcoes: ex.saudacao.op || {}, luzes_opcoes: ex.luzes.op || {},
      medidores: this._meds.filter((m) => m.sensor).map((m) => { const { natal: _n, ...r } = m; return this._decMed(m) ? { ...r, natal: true } : r; }), ...(this._rb?.entidade ? { robo: this._rbParaSalvar() } : {}) };
  }

  // Salvar: publica o rascunho inteiro de uma vez (configuração + imagens novas + apagadas), conferindo a revisão.
  // depois(): o que fazer ao salvar (ex.: sair do editor)
  async _salvar(forcar = false, depois = null) {
    if (this._salvando || !this._pronto || this._protocoloVelho) return false;
    if (!forcar && !this._sujo()) return true;
    if (!(await this._conferirBuild())) { this._gravarRascunhoLocal(); this._render(); return false; }
    this._salvando = true;
    this._mostrarEstado();
    let ok = false;
    try {
      const config = await this._cfgParaSalvar();
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/salvar", casa: this._casa, config, revisao: this._rev,
        forcar, sessao: this._sessao, apagar: this._apagar || [], protocolo: PROTOCOLO, ...(this._guardarComo ? { guardar_como: this._guardarComo } : {}) });
      this._cfg = r.config;
      this._rev = this._revPublicada = r.revisao;
      this._apagarRascunhoLocal();
      this._sessao = this._novaSessao(); // a pasta da sessão foi esvaziada ao publicar
      this._limparRascunho();
      if (this._card) { this._card._casaPedida = undefined; this._card._carregarCasa?.(); }
      this._avisar(forcar ? "Salvo por cima. A versão da outra tela ficou em Versões." : "Planta salva.");
      ok = true;
      if (depois) depois();
      else if (this._cfg.image && this._passo === 3) this._modo = "ver"; // salvou a planta: volta para ela
    } catch (e) {
      this._salvando = false;
      if (e?.code === "conflito") {
        this._perguntar({ titulo: "A planta mudou em outra tela", texto: "Alguém salvou a planta depois que você começou a editar. O que fica?",
          botoes: [["ver", "Ver a versão nova (descarta as suas mudanças)"], ["forcar", "Salvar a minha por cima (a outra fica em Versões)", "perigo"], ["cancelar", "Cancelar", "sec"]],
          acao: async (v) => { if (v === "forcar") await this._salvar(true, depois); else if (v === "ver") { await this._descartarTudo(); await this._recarregarCasa(); } } });
        return false;
      }
      if (e?.code === "desatualizado") { this._protocoloVelho = true; this._gravarRascunhoLocal(); } // o rascunho fica no navegador para depois de recarregar
      this._msg = { erro: true, texto: `${this._guardarComo && e?.code === "invalid_format" ? "Para guardar a planta antiga, falta reiniciar o Home Assistant (a integração mudou)." : this._erroTexto(e, "Não salvou.")} As suas mudanças continuam aqui.` };
    }
    this._salvando = false;
    if (this._modo === "editar" && !this._pronto) await this._abrirEditor();
    this._render();
    return ok;
  }

  _avisar(texto) {
    this._aviso = texto;
    clearTimeout(this._avisoT);
    this._avisoT = setTimeout(() => { this._aviso = ""; this.shadowRoot.querySelector(".toast")?.remove(); }, 3500);
  }

  // Voltar para uma versão salva (troca a planta inteira; a de agora fica guardada)
  async _restaurarVersao(k, forcar = false) {
    if (this._ocupado) return;
    this._ocupado = "Voltando para a planta escolhida…";
    this._render();
    try { await this._restaurarVersaoJa(k, forcar); } finally { this._ocupado = ""; this._render(); }
  }

  async _restaurarVersaoJa(k, forcar) {
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/restaurar", casa: this._casa, arquivo: k, revisao: this._revPublicada ?? this._rev, forcar, protocolo: PROTOCOLO });
      await this._descartarSessao(this._sessao);
      this._apagarRascunhoLocal();
      this._sessao = this._novaSessao();
      this._cfg = r.config;
      this._rev = this._revPublicada = r.revisao;
      this._limparRascunho();
      this._versoesAbertas = false;
      if (this._card) { this._card._casaPedida = undefined; this._card._carregarCasa?.(); }
      this._avisar(`Voltou para a versão de ${this._quandoVersao(k)}.`);
      if (r.faltando?.length) this._msg = { erro: true, texto: `Imagens dessa versão que não existem mais: ${r.faltando.join(", ")}. Os botões delas ficam sem imagem.` };
      if (this._modo === "editar") await this._abrirEditor();
    } catch (e) {
      if (e?.code === "conflito") {
        this._perguntar({ titulo: "A planta mudou em outra tela", texto: "Alguém salvou a planta agora há pouco. Voltar mesmo assim? A atual fica em Versões.",
          botoes: [["forcar", "Voltar mesmo assim", "perigo"], ["cancelar", "Cancelar", "sec"]],
          acao: (v) => v === "forcar" && this._restaurarVersao(k, true) });
        return;
      }
      if (e?.code === "desatualizado") this._protocoloVelho = true;
      this._msg = { erro: true, texto: this._erroTexto(e, "Não deu para voltar para essa versão.") };
    }
    this._render();
  }

  // Sair do editor: com mudança, pergunta (Salvar / Descartar / Continuar)
  _sairEditor() {
    const sair = () => { this._modo = "ver"; this._msg = null; this._versoesAbertas = false; if (this._card) { this._card._casaPedida = undefined; this._card._carregarCasa?.(); } this._render(); };
    if (!this._sujo()) { this._limparRascunho(); sair(); return; }
    this._perguntar({ titulo: "Mudanças não salvas", texto: "Você mudou a planta e ainda não salvou.",
      botoes: [["salvar", "Salvar", ""], ["descartar", "Descartar as mudanças", "perigo"], ["cancelar", "Continuar editando", "sec"]],
      acao: async (v) => {
        if (v === "salvar") await this._salvar(false, sair);
        else if (v === "descartar") { await this._descartarTudo(); sair(); }
      } });
  }

  // Troca a entidade de uma luz: o botão (posição/jeito) e o ícone da planta atual vão junto
  _trocarEntidade(luz, novo) {
    const lig = this._lig.luzes[luz] = { ...(this._lig.luzes[luz] || {}) };
    const velho = lig.entity || "";
    lig.entity = novo;
    delete lig.origem;
    // entidade de outra luz/botão: não leva nada daquele botão (os dois viram um botão só)
    const outraUsa = (e) => !!e && Object.entries(this._lig.luzes).some(([n, g]) => n !== luz && g.entity === e);
    const kv = velho || `luz:${luz}`, kn = novo || `luz:${luz}`;
    const destinoLivre = !outraUsa(novo) && !this._icons.some((ic) => ic.entity === novo || ic.hold === novo || (ic.hold_fallback || []).includes(novo));
    const minha = !outraUsa(velho); // a entidade antiga era só desta luz: o ícone dela é deste botão
    if (destinoLivre && minha && velho && novo && velho !== novo) this._icons = this._icons.map((ic) => ic.entity === velho ? { ...ic, entity: novo } : ic);
    if (destinoLivre && (minha || kv.startsWith("luz:")) && kv !== kn && this._botoes[kv] && !this._botoes[kn]) { this._botoes[kn] = this._botoes[kv]; delete this._botoes[kv]; }
    if (!minha && destinoLivre && this._botoes[`luz:${luz}`] && !this._botoes[kn]) { this._botoes[kn] = this._botoes[`luz:${luz}`]; delete this._botoes[`luz:${luz}`]; }
  }

  // O que a exclusão definitiva tira: a ligação da luz, o lugar do botão, o ícone da planta anterior e a marca das
  // imagens SÓ desta luz (viram "Não usar"; os arquivos ficam). Entidade do HA, imagens de outros itens e versões salvas não mudam.
  _planoExcluirDeVez(k) {
    const b = this._gerado?.lista.find((x) => x.chave === k);
    if (!b) return null;
    const luz = b.luz || null, ent = luz ? this._lig.luzes[luz]?.entity || "" : (String(k).includes(".") && !String(k).startsWith("luz:") ? k : "");
    const imgs = luz ? Object.entries(this._esc || {}).filter(([a, e]) => ["acesa", "cor", "mapa"].includes(e.tipo) && (e.luz || this._nomeDoArquivo(a, true)).trim() === luz).map(([a]) => a) : [];
    const outras = ent ? Object.entries(this._lig.luzes).filter(([n, g]) => n !== luz && g.entity === ent).map(([n]) => n) : [];
    return { b, luz, ent, imgs, outras };
  }

  _excluirDeVez(k) {
    const pl = this._planoExcluirDeVez(k);
    if (!pl) return false;
    const { luz, ent, imgs, outras } = pl;
    for (const a of imgs) this._esc[a] = { ...this._esc[a], tipo: "nao", ...(this._ehRgb(a) ? { rgb: true } : {}) }; // rgb_foto vem junto (...) // o nome da luz fica: se marcar de novo, volta junto
    if (luz) for (const [n, g] of Object.entries(this._lig.luzes)) if (g?.botao === luz) { // imagens com outra entidade deste botão
      Object.entries(this._esc || {}).forEach(([arq, e]) => { if ((e.luz || "").trim() === n && ["acesa", "cor", "mapa"].includes(e.tipo)) this._esc[arq] = { ...e, tipo: "nao", ...(e.tipo === "mapa" || e.rgb ? { rgb: true } : {}) }; });
      delete this._lig.luzes[n];
    }
    if (luz) { delete this._lig.luzes[luz]; delete this._botoes[`luz:${luz}`]; }
    if (ent && !outras.length) this._icons = this._icons.filter((ic) => ic.entity !== ent);
    if (!outras.length) delete this._botoes[k];
    if (this._sel === k) this._sel = null;
    return true;
  }

  _confirmarExcluirDeVez(k) {
    const pl = this._planoExcluirDeVez(k);
    if (!pl) return;
    const partes = [`"${pl.b.nome}" sai da configuração da planta: lugar, jeito e ligação${pl.ent ? ` com ${pl.ent}` : ""}.`,
      pl.imgs.length ? `${pl.imgs.length === 1 ? "A imagem dela fica" : `As ${pl.imgs.length} imagens dela ficam`} na pasta, marcada${pl.imgs.length === 1 ? "" : "s"} como "Sem uso".` : "",
      pl.outras.length ? `O botão continua, porque ${pl.outras.join(", ")} usa a mesma entidade.` : "",
      "A entidade do Home Assistant não é apagada. Dá para desfazer antes de salvar; depois de salvar, a versão anterior fica em Versões."].filter(Boolean);
    this._perguntar({ titulo: "Excluir definitivamente?", texto: partes.join(" "),
      botoes: [["excluir", "Excluir definitivamente", "perigo"], ["cancelar", "Cancelar", "sec"]],
      acao: (v) => { if (v !== "excluir") return; const antes = this._estadoPlanta(); if (this._excluirDeVez(k)) { this._empilhar(antes); this._render(); } } });
  }

  // Põe a imagem no botão: acende com a entidade do botão. "Na cor da lâmpada" só se o nome sugere e a entidade tem cor;
  // com seletor de cor, entra como uma das cores (o nome do arquivo sugere qual). Tudo editável depois na linha.
  // Busca das miniaturas do passo 3: só esconde e mostra (o campo não é redesenhado enquanto se digita)
  _filtrarImg() {
    const bib = this.shadowRoot?.querySelector?.(".bib");
    if (!bib) return;
    const q = this._normBusca(this._buscaImg || "").split(/\s+/).filter(Boolean), acha = (b) => q.every((w) => b.includes(w));
    let n = 0;
    bib.querySelectorAll(".bib-c[data-busca]").forEach((c) => { const ver = acha(c.dataset.busca); c.hidden = !ver; if (ver) n++; });
    // a imagem do painel ao lado some na busca: o painel passa para a primeira encontrada (troca só o painel, não o campo)
    const atual = bib.querySelector('.bib-c[aria-pressed="true"]'), primeira = bib.querySelector(".bib-c:not([hidden])");
    if (primeira && (!atual || atual.hidden)) {
      this._imgSel = primeira.dataset.k;
      bib.querySelectorAll(".bib-c").forEach((c) => { const on = c === primeira; c.classList.toggle("on", on); c.setAttribute("aria-pressed", String(on)); });
      const t = document.createElement("template"); t.innerHTML = this._etapa2();
      const novo = t.content.querySelector(".irol"), irol = this.shadowRoot.querySelector(".insp .irol");
      if (novo && irol) irol.innerHTML = novo.innerHTML;
    }
    const regra = { todas: () => true, uso: (p) => p !== "nao", sem: (p) => p === "nao" };
    this.shadowRoot.querySelectorAll('.chipf[data-a="img-filtro"]').forEach((ch) => { const f = regra[ch.dataset.v], el = ch.querySelector(".n");
      if (f && el) el.textContent = (this._imgBuscaInfo || []).filter((i) => f(i.p) && acha(i.b)).length; });
    const btA = this.shadowRoot.querySelector('[data-a="img-apagar-varias"]');
    if (btA) { btA.hidden = !n; const t = btA.querySelector(".n-apagar"); if (t) t.textContent = n === (this._imgBuscaInfo || []).length ? `todas (${n})` : `as ${n} mostradas`; }
    const vazia = this.shadowRoot.querySelector(".busca-img-vazia");
    if (vazia) {
      vazia.hidden = n > 0;
      const em = bib.dataset.f !== "todas" ? ` em ${bib.dataset.rot}` : "";
      vazia.textContent = n ? "" : q.length ? `Nenhuma imagem com “${(this._buscaImg || "").trim()}”${em}. Procure pelo nome, pelo arquivo, pela luz ou pela entidade.` : "Nenhuma imagem neste filtro.";
    }
  }

  _filtrarTh() {
    const caixa = this.shadowRoot?.querySelector?.(".mini-th");
    if (!caixa) return;
    const q = this._normBusca(this._buscaTh || "").split(/\s+/).filter(Boolean), lim = +caixa.dataset.lim || 6, todas = !!caixa.dataset.todas;
    let n = 0;
    caixa.querySelectorAll(".th[data-q]").forEach((t) => { const ver = q.length ? q.every((w) => t.dataset.q.includes(w)) : todas || +t.dataset.i < lim; t.hidden = !ver; if (ver) n++; });
    const vazia = this.shadowRoot.querySelector(".th-vazia");
    if (vazia) { vazia.hidden = !(q.length && !n); vazia.textContent = q.length && !n ? `Nenhuma imagem com “${this._buscaTh.trim()}”.` : ""; }
  }

  // Imagem RGB: a marca da aba Imagens (rgb) ou uma imagem que já pinta na cor de uma lâmpada (tipo "mapa")
  _ehRgb(k) { const e = this._esc?.[k]; return !!(e && (e.rgb || e.tipo === "mapa")); }

  // Põe a imagem neste botão. Imagem RGB numa tecla: vai para o controle RGB do botão (a lâmpada ou o grupo que dá a
  // cor), como a camada do card antigo: entidade = controle RGB, energia = a tecla, reserva = as lâmpadas do grupo.
  _porNoBotao(b, k) {
    const e = this._esc[k] || {}, velha = ["acesa", "cor", "mapa"].includes(e.tipo) ? (e.luz || "").trim() : "";
    const lig = this._lig.luzes[b.luz] || {};
    if (this._ehRgb(k)) {
      let destino = this._capEnt(lig.entity).cor ? b.luz
        : this._grupoLuzes(b).slice(1).find((n) => { const g = this._lig.luzes[n] || {}; return !g.entity || this._capEnt(g.entity).cor; });
      if (!destino) {
        const base = `RGB ${b.luz}`;
        destino = base;
        for (let i = 2; this._lig.luzes[destino] || this._luzesDaPlanta().some((l) => l.nome === destino); i++) destino = `${base} ${i}`;
        this._lig.luzes[destino] = { botao: b.luz, opcoes: { cor: false, energia: false } };
        this._completarRgb(destino);
      }
      this._esc[k] = { tipo: "mapa", luz: destino, cor: "", rgb: true, ...(e.rgb_foto ? { rgb_foto: true } : {}) };
    } else {
      const seletor = lig.opcoes?.cor ?? !!lig.color_entity;
      this._esc[k] = { tipo: seletor ? "cor" : "acesa", luz: b.luz, cor: e.cor || "" };
    }
    if (velha && velha !== this._esc[k].luz) this._limparLuzVazia(velha);
  }

  // Controle RGB de uma tecla (ligação com "botao"): a tecla vira a energia e as lâmpadas do grupo, a reserva. Por baixo,
  // sem pergunta: é o que o card antigo escrevia à mão (power e fallback). Plantas antigas (sem "botao") não mudam.
  _completarRgb(n) {
    const g = this._lig.luzes[n];
    if (!g?.botao) return;
    const tecla = this._lig.luzes[g.botao]?.entity || "";
    const capT = tecla ? this._capEnt(tecla) : null; // tecla = interruptor, ou "light" só liga/desliga (sem brilho nem cor)
    if (/^(switch|input_boolean)\./.test(tecla) || (/^light\./.test(tecla) && !capT.brilho && !capT.cor)) { g.power = tecla; g.opcoes = { ...(g.opcoes || {}), energia: true }; }
    else { delete g.power; g.opcoes = { ...(g.opcoes || {}), energia: false }; }
    const membros = this._capEnt(g.entity).membros.filter((e) => this._hass?.states?.[e]);
    if (membros.length) g.fallback = membros; else delete g.fallback;
  }

  // Botão em que a imagem acende (pelo grupo de luzes de cada botão)
  _botaoDaImagem(k) {
    const n = (this._esc[k]?.luz || this._nomeDoArquivo(k, true)).trim();
    return (this._gerado?.lista || []).find((b) => b.luz && !b.oculto && this._grupoLuzes(b).includes(n)) || null;
  }

  // Desmarcar: a imagem fica sem uso (o arquivo continua). A configuração da luz nunca some em silêncio: luz com
  // entidade, energia ou reserva fica guardada (sem imagem); só a ligação vazia, criada por este botão, sai.
  _tirarDoBotao(b, k, n) {
    this._esc[k] = { ...this._esc[k], tipo: "nao", ...(this._ehRgb(k) ? { rgb: true } : {}) }; // a marca RGB fica com a imagem
    if (this._luzesDaPlanta().some((l) => l.nome === n)) return;
    const g = this._lig.luzes[n] || {};
    if (n === b.luz || g.entity || g.power || g.fallback) this._lig.luzes[n] = { ...g, extra: true };
    else this._limparLuzVazia(n);
  }

  // Ligação presa a um botão (imagem com outra entidade) que ficou sem imagem e sem nada configurado: sai, e o
  // "segurar" que abria ela também.
  _limparLuzVazia(n) {
    const g = this._lig.luzes[n];
    if (!g?.botao || g.entity || g.power || g.fallback || this._luzesDaPlanta().some((l) => l.nome === n)) return;
    delete this._lig.luzes[n];
  }

  // Lista de botões como está AGORA (o _gerado só é refeito no redesenho, que pode ter sido adiado)
  _listaAgora() {
    if (!this._baseWH) return this._gerado?.lista || [];
    try { return CoHouseGerar.planta(this._cfgTrabalho(), this._pastaImagens(), this._baseWH[0], this._baseWH[1], this._botoes, { todas: true, sugestoes: this._autoPos || {} }).lista; }
    catch (e) { return this._gerado?.lista || []; }
  }

  _renomearLuz(velho, novo) {
    if (!novo || novo === velho || this._luzesDaPlanta().some((l) => l.nome === novo)) return false;
    this._lig.luzes[novo] = this._lig.luzes[velho] || {};
    delete this._lig.luzes[velho];
    Object.values(this._esc).forEach((e) => { if ((e.luz || "").trim() === velho) e.luz = novo; });
    Object.values(this._lig.luzes).forEach((g) => { if (g?.botao === velho) g.botao = novo; });
    const kv = `luz:${velho}`, kn = `luz:${novo}`;
    if (this._botoes[kv]) { this._botoes[kn] = this._botoes[kv]; delete this._botoes[kv]; }
    if (this._autoPos?.[velho]) this._autoPos[novo] = this._autoPos[velho];
    if (this._sel === kv) this._sel = kn;
    return true;
  }

  async _acaoPlanta(a, el) {
    if (a === "desfazer" || a === "refazer") { this._voltar(a === "desfazer" ? -1 : 1); return true; }
    const antes = this._estadoPlanta();
    const r = await this._acaoPlanta0(a, el);
    if (r) this._empilhar(antes);
    return r;
  }

  async _acaoPlanta0(a, el) {
    if (a.startsWith("novo-") || a === "ex-mostrar" || /^(ab|br):\+/.test(el.dataset?.k || "")) this._menuAdd = false;
    if (a === "ab" || a.startsWith("ab-")) return this._acaoAb(a, el);
    if (a === "br" || a.startsWith("br-")) return this._acaoBr(a, el);
    if (a === "novo-robo" || a.startsWith("robo")) return this._acaoRobo(a, el);
    if (a === "sel") { this._sel = el.dataset.k || null; this._marcando = null; this._render(); return true; }
    if (a === "busca-limpar") { this._buscaIt = ""; const i = this.shadowRoot.querySelector(".busca-it"); if (i) { i.value = ""; i.focus(); } this._filtrarItens(); return false; }
    if (a === "exc-menu") { this._exclMenu = this._exclMenu === el.dataset.chave ? null : el.dataset.chave; this._render(); return false; }
    if (a === "bt-excluir-vez") { this._exclMenu = null; this._confirmarExcluirDeVez(el.dataset.chave); return false; }
    if (a === "bt-voltar") { this._exclMenu = null; const k = el.dataset.chave; const b = { ...(this._botoes[k] || {}) }; delete b.oculto; if (Object.keys(b).length) this._botoes[k] = b; else delete this._botoes[k]; this._sel = k; this._render(); return true; }
    if (a === "ex-mostrar") { const k = el.dataset.x; this._extras[k].mostrar = true; this._sel = `ex:${k}`; this._render(); return true; }
    if (a === "olho-rot") { this._rotulos = !this._rotulos; this._render(); return true; } // rótulos dos cômodos (protótipo): só a vista do editor, não salva
    if (a === "olho-robo") { if (!this._rb) return; if (this._rbOculto()) delete this._rb.mostrar; else this._rb.mostrar = false; if (this._sel === "robo" && this._rbOculto()) this._sel = null; this._render(); return true; } // salvo: a planta esconde robô, base e rota
    if (a === "olho-cel") { const c = this._extras?.celular; if (!c || !(el.dataset.x in c)) return; c[el.dataset.x] = !c[el.dataset.x]; this._render(); return true; } // salvo: portrait_warning / preencher_tela
    if (a === "olho-ex") { const x = this._extras?.[el.dataset.x]; if (!x) return; x.mostrar = !x.mostrar; this._render(); return true; } // menu do olho (protótipo)
    const sel = () => this._gerado?.lista.find((b) => b.chave === this._sel);
    if (a === "ex-op") {
      const x = this._extras[el.dataset.x], o = x.op || (x.op = {}), c = el.dataset.c;
      if (el.dataset.v !== undefined) o[c] = el.dataset.v === "1";
      else if (el.type === "checkbox") o[c] = el.checked;
      else if (c === "modelo") { o.modelo = this._limpaModelo(el.value); delete o.texto; delete o.titulo; delete o.hora; delete o.data; }
      else o[c] = String(el.value || "").trim();
      this._render();
      return true;
    }
    if (a === "ex-modo") { const x = this._extras[el.dataset.x], o = x.op || (x.op = {}); o[el.dataset.c] = el.dataset.v; this._render(); return true; } // Padrão / Texto próprio / Só o símbolo
    if (a === "visual-resumo") { this._extras.visual.resumo = el.dataset.v || "cantos"; this._render(); return true; }
    if (a === "ex-esconder") { this._extras[el.dataset.x].mostrar = false; this._sel = null; this._render(); return true; }
    if (a === "ex-padrao") {
      const k = el.dataset.x, cfg = this._cfg || {};
      Object.assign(this._extras[k], { op: {}, escala: 1 }, k === "saudacao" ? { x: cfg.greeting_left ?? 14.5, y: cfg.greeting_top ?? 14 } : { x: 50, y: 92 });
      this._render();
      return true;
    }
    if (a === "novo-botao") {
      let n = 1;
      while (this._luzesDaPlanta().some((l) => l.nome === `Novo botão ${n}`)) n++;
      const nome = `Novo botão ${n}`;
      this._lig.luzes[nome] = { extra: true };
      this._botoes[`luz:${nome}`] = { x: 50, y: 50 };
      this._sel = `luz:${nome}`;
      this._marcarNovo(this._sel);
      this._render();
      return true;
    }
    if (a === "novo-med") {
      const id = Date.now().toString(36);
      this._meds.push({ id, sensor: "", nome: "", minimo: 5, x: 50, y: 50, escala: 1, fundo: false, onde: "lugar" }); // nasce na planta, no meio
      this._sel = `med:${id}`;
      this._marcarNovo(this._sel);
      this._render();
      return true;
    }
    if (a === "med" || a === "med-fundo" || a === "med-excluir") {
      const i = this._meds.findIndex((x) => String(x.id) === el.dataset.m);
      if (i < 0) return true;
      const m = this._meds[i];
      if (a === "med-excluir") { this._meds.splice(i, 1); this._sel = null; }
      else if (a === "med-fundo") m.fundo = el.dataset.v === "1";
      else if (el.dataset.c === "minimo") { const v = parseFloat(String(el.value).replace(",", ".")); m.minimo = Number.isFinite(v) && v >= 0 ? v : 0; }
      else if (el.dataset.c === "angulo") { const v = Math.round(parseFloat(String(el.value).replace(",", "."))); m.angulo = Number.isFinite(v) ? (((v % 360) + 540) % 360) - 180 : 0; }
      else if (el.dataset.c === "modo_icone") { if (el.dataset.v === "emoji") m.emoji = m.emoji || (m.tipo === "estado" ? "🚶" : "⚡"); else delete m.emoji; }
      else if (el.dataset.c === "emoji" && el.dataset.v === undefined) { const v = String(el.value || "").trim().slice(0, 16); if (v) m.emoji = v; else delete m.emoji; }
      else if (el.dataset.v !== undefined) {
        const antes = m.onde;
        m[el.dataset.c] = el.dataset.c === "fundo" ? el.dataset.v === "1" : el.dataset.v;
        if (el.dataset.c === "onde" && el.dataset.v === "lugar" && antes !== "lugar") this._marcarNovo(`med:${m.id}`); // desceu para a planta: pisca até mover
      }
      else if (el.type === "checkbox") m[el.dataset.c] = el.checked;
      else {
        m[el.dataset.c] = el.value.trim();
        if (el.dataset.c === "sensor" && !m.nome) m.nome = coNome(this._hass.states[m.sensor], "", "");
      }
      this._render();
      return true;
    }
    // Imagens do botão (13/12/2026): pôr, tirar, acender com outra entidade, voltar para a do botão, aparência e cor
    if (a === "th") { // miniatura: marca ou desmarca a imagem neste botão
      const b = sel(), k = el.dataset.k;
      if (!b?.luz || !k) return false;
      // imagem da faixa da decoração posta numa luz: é luz só da decoração (não troca imagem normal)
      if (/\(natal\)\.[a-z0-9]+$/i.test(k)) { const e = this._natalEd(); e.pares = { ...e.pares, [k]: "" }; }
      const e = this._esc[k] || { tipo: "nao" }, usada = ["acesa", "cor", "mapa"].includes(e.tipo);
      const n0 = usada ? (e.luz || this._nomeDoArquivo(k, true)).trim() : "", grupo = this._grupoLuzes(b);
      if (usada && grupo.includes(n0)) { this._tirarDoBotao(b, k, n0); this._render(); return true; }
      const onde = n0 ? (this._lig.luzes[n0]?.botao || n0) : "";
      if (onde) { // está em outro botão: mover só com confirmação
        this._perguntar({ titulo: "Mover a imagem?", texto: `"${this._nomeDoArquivo(k)}" está em ${onde}. Ela sai de lá e passa a acender com ${b.nome}.`,
          botoes: [["mover", "Mover para cá", ""], ["cancelar", "Cancelar", "sec"]],
          acao: (v) => { if (v !== "mover") return; const antes = this._estadoPlanta(); this._porNoBotao(b, k); this._empilhar(antes); this._render(); } });
        return false;
      }
      this._porNoBotao(b, k);
      this._render();
      return true;
    }
    if (a === "img-cor-sel") { const k = el.dataset.k; if (!this._esc[k]) return false; this._esc[k] = { ...this._esc[k], cor: el.value }; this._render(); return true; }
    if (a === "segurar") { this._botao(this._sel).hold = el.value || ""; this._render(); return true; }
    if (a === "luz-nome") {
      const velho = el.dataset.l, novo = el.value.trim();
      if (!this._renomearLuz(velho, novo)) {
        el.value = velho;
        const outro = novo && novo !== velho ? this._listaAgora().find((b) => b.luz === novo || b.nome === novo) : null;
        if (novo && novo !== velho) this._avisar(outro?.oculto ? `Já existe um botão "${novo}", em Excluídos (lista de Itens): traga de volta lá ou use outro nome.`
          : `Já existe um botão ou luz com o nome "${novo}". Use outro nome.`);
      }
      this._render();
      return true;
    }
    if (a === "ic-ent") {
      const erro = this._trocarEntidadeItem(el.dataset.k, el.value.trim());
      if (erro) { this._avisar(erro); el.value = el.dataset.k; }
      this._render();
      return !erro;
    }
    if (a === "lig") {
      const l = el.dataset.l, c = el.dataset.c, v = el.value.trim();
      const rgbL = this._luzesDaPlanta().find((x) => x.nome === l)?.tipo === "rgb";
      const erroL = c === "entity" && v ? this._entCompativel(v, rgbL ? ["light"] : [...CO_LIGA, ...CO_APARELHOS], rgbL) : "";
      // 14/12/2026: botão que nasceu de uma imagem RGB e recebe uma TECLA (entidade sem cor): a tecla liga e desliga, e
      // a imagem RGB vai para o Controle RGB do botão (o que abre ao segurar), como ao pôr uma imagem RGB num botão de tecla
      if (erroL && rgbL && !this._lig.luzes[l]?.botao && CO_LIGA.includes(v.split(".")[0]) && this._hass.states[v] && !this._capEnt(v).cor) {
        this._trocarEntidade(l, v);
        const b = { luz: l, chave: v };
        for (const [k, e] of Object.entries(this._esc)) if (e.tipo === "mapa" && (e.luz || "").trim() === l) this._porNoBotao(b, k);
        this._render();
        const nb = this._listaAgora().find((x) => x.luz === l);
        if (nb && nb.chave !== this._sel) { this._sel = nb.chave; this._render(); }
        this._avisar(`${coNome(this._hass.states[v], v)} liga e desliga. A imagem RGB foi para o Controle RGB: escolha a lâmpada que dá a cor (abre ao segurar o botão).`);
        return true;
      }
      if (erroL) { this._avisar(erroL); this._render(); return false; }
      if (c === "entity") { this._trocarEntidade(l, v); this._completarRgb(l); }
      else { this._lig.luzes[l] = { ...(this._lig.luzes[l] || {}), [c]: v }; delete this._lig.luzes[l].origem; }
      this._render();
      // o botão desta luz pode ter mudado de chave; entidade que já era de outro botão junta os dois num só (fica escolhido)
      const agora = this._listaAgora();
      const b = agora.find((x) => x.luz === l) || (c === "entity" && v ? agora.find((x) => x.chave === v && !x.oculto) : null);
      if (b && b.luz !== l && c === "entity") this._avisar(`${coNome(this._hass.states[v], v)} já estava no botão "${b.nome}": os dois viraram um botão só. Desfaça (Ctrl+Z) para separar.`);
      if (b && b.chave !== this._sel) { this._sel = b.chave; this._render(); }
      return true;
    }
    if (a === "lig-pisca") { // jeito, tempo e brilho do pisca-pisca (1.0.6)
      const l = el.dataset.l, lig = this._lig.luzes[l] = { ...(this._lig.luzes[l] || {}) };
      lig.opcoes = { ...(lig.opcoes || {}), [el.dataset.o]: el.dataset.o === "piscar_modo" ? el.value : +el.value };
      this._render();
      return true;
    }
    if (a === "lig-op") {
      const l = el.dataset.l, lig = this._lig.luzes[l] = { ...(this._lig.luzes[l] || {}) };
      lig.opcoes = { ...(lig.opcoes || {}), [el.dataset.o]: el.checked };
      if (el.dataset.o === "energia") lig.desligar = lig.desligar || "interruptor"; // mexeu: o botão segue o que estiver marcado
      if (el.dataset.o === "cor" && !el.checked) // desmarcou: as fotos voltam a ser comuns (a cor escolhida fica, se marcar de novo)
        Object.values(this._esc).forEach((e) => { if (e.tipo === "cor" && (e.luz || "").trim() === l) e.tipo = "acesa"; });
      if (el.dataset.o === "cor" && el.checked) { // imagens acesas desta luz viram "uma cor" (o nome vem do arquivo)
        Object.entries(this._esc).forEach(([k, e]) => { if (e.tipo === "acesa" && (e.luz || "").trim() === l) Object.assign(e, { tipo: "cor", cor: e.cor || "" }); });
      }
      this._render();
      return true;
    }
    if (a === "bt-ap" || a === "bt-forma") {
      const b = this._botao(this._sel), atual = sel() || {};
      b[a === "bt-ap" ? "aparencia" : "forma"] = el.dataset.v;
      if (a === "bt-forma") { // trocou o formato: a aparência tem de valer para ele
        const ap = b.aparencia ?? atual.aparencia;
        if (el.dataset.v !== "ponto" && (!ap || ap === "icone")) b.aparencia = "invisivel";
        if (el.dataset.v === "ponto" && ap === "invisivel" && atual.forma !== "ponto") b.aparencia = "icone";
      }
      this._render();
      return true;
    }
    if (a === "bt-num") { const v = parseFloat(String(el.value).replace(",", ".")); if (Number.isFinite(v)) this._botao(this._sel)[el.dataset.k] = Math.max(0, Math.min(100, v)); this._render(); return true; }
    if (a === "bt-icone") { this._botao(this._sel).icon = el.value.trim(); this._render(); return true; }
    if (a === "bt-excluir") {
      const b = sel();
      if (b?.extra && b.luz && !b.imagens) { delete this._lig.luzes[b.luz]; delete this._botoes[b.chave]; } // botão novo sem imagem: some de vez
      else this._botao(this._sel).oculto = true; // os outros ficam em "Excluídos" (Itens da planta) para voltar
      this._sel = null;
      this._render();
      return true;
    }
    if (a === "bt-padrao") { const k = this._sel; const { oculto } = this._botoes[k] || {}; delete this._botoes[k]; if (oculto) this._botoes[k] = { oculto }; this._render(); return true; }
    return false;
  }

  // Menus flutuantes (Adicionar, olho, legenda, ⋮ do item): abrir um fecha os outros; usar outra ferramenta fecha
  _menusAbertos() { return !!(this._exclMenu || this._menuFl || this._menuAdd || this._itemMenu || this._legenda); }
  _fecharMenus() { this._exclMenu = null; this._menuFl = null; this._menuAdd = false; this._itemMenu = false; this._legenda = false; }

  async _acao(a, el) {
    if (!CO_MENU_ACOES.has(a) && this._menusAbertos()) this._fecharMenus();
    if (a === "dlg") { const d = this._dialogo; this._dialogo = null; this._render(); if (d && el.dataset.v !== "cancelar") await d.acao?.(el.dataset.v, d.campo ? String(d.campo.valor || "").trim() : undefined); return; }
    if (a === "recarregar") { this._carregar(); return; }
    if (a === "restaurar-boa") { await this._restaurarBoa(); return; }
    if (a === "reabrir") { this._msg = null; this._imgs = null; this._lig = null; await this._abrirEditor(); return; }
    if (a === "modo") {
      if (this._modo === "editar") { this._sairEditor(); return; }
      this._modo = "editar"; this._msg = null; this._passo = this._cfg?.image ? 3 : 1; this._sel = null;
      this._render();
      this._abrirEditor();
      return;
    }
    if (a === "menu") { this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })); return; }
    if (a === "salvar") { await this._salvar(); return; }
    if (a === "desfazer" || a === "refazer") { this._voltar(a === "desfazer" ? -1 : 1); return; }
    if (a === "versoes") { this._versoesAbertas = !this._versoesAbertas; if (this._versoesAbertas) this._versoes = null; this._restaurando = null; this._render(); return; }
    if (a === "versoes-todas") { this._versoesTodas = !this._versoesTodas; this._render(); return; }
    if (a === "versao-nome") {
      const k = el.dataset.k, v = (this._versoes || []).find((q) => q.arquivo === k);
      this._perguntar({ titulo: v?.nome ? "Mudar o nome" : "Guardar esta planta", texto: "Com nome, ela não some. Deixe vazio para voltar a ser uma versão comum: dessas, ficam só as 3 últimas.", campo: { rotulo: "Nome", valor: v?.nome || `${this._nome || "Casa"} · ${this._quandoVersao(k).split(" ")[0]}` },
        botoes: [["ok", "Guardar", "pri"], ["cancelar", "Cancelar", "sec"]], acao: async (_v, nome) => {
          try { await this._hass.connection.sendMessagePromise({ type: "co_house/nomear", casa: this._casa, arquivo: k, nome, protocolo: PROTOCOLO }); this._versoes = null; }
          catch (e) { this._msg = { erro: true, texto: e?.code === "unknown_command" ? "Falta reiniciar o Home Assistant para dar nome às plantas (a integração mudou)." : this._erroTexto(e, "Não deu para dar o nome.") }; }
          this._render();
        } });
      return;
    }
    if (a === "versao") {
      const k = el.dataset.k;
      if (this._restaurando !== k) { this._restaurando = k; this._render(); return; } // 2º toque confirma
      this._restaurando = null;
      if (this._sujo()) {
        this._perguntar({ titulo: "Voltar para esta versão?", texto: "As mudanças que você não salvou serão descartadas.",
          botoes: [["sim", "Descartar e voltar", "perigo"], ["cancelar", "Cancelar", "sec"]], acao: () => this._restaurarVersao(k) });
        return;
      }
      await this._restaurarVersao(k);
      return;
    }
    if (a === "rasc-recuperar") { await this._recuperarRascunho(); return; }
    if (a === "rasc-descartar") { this._descartarRascunhoGuardado(); return; }
    if (a === "outra-ver") { await this._descartarTudo(); await this._recarregarCasa(); return; }
    if (!this._pronto) return;
    if (a === "menu-add") { const ab = !this._menuAdd; this._fecharMenus(); this._menuAdd = ab; this._render(); return; }
    if (a === "rb-manual") { this._rbManual = !this._rbManualAgora; this._render(); return; }
    if (a === "item-menu") { const ab = !this._itemMenu; this._fecharMenus(); this._itemMenu = ab; this._render(); return; }
    if (a === "rgb-foto") { // a imagem RGB é a foto da casa acesa (o card tira a planta apagada) ou só a luz (fundo preto)
      const antes = this._estadoPlanta(), k = el.dataset.k, e = { ...(this._esc[k] || {}) };
      if (el.dataset.v === "foto") e.rgb_foto = true; else delete e.rgb_foto;
      this._esc[k] = e;
      this._render();
      this._empilhar(antes);
      return;
    }
    if (a === "ver-acesa") { this._verAcesa = !this._verAcesa; this._render(); return; }
    if (a === "pos-tog") { this._posAberta = !this._posAberta; this._render(); return; }
    if (a === "ver-todas") { this._verTodas = !this._verTodas; this._render(); return; }
    if (a === "menu-olho" || a === "menu-leg") { const ab = this._menuFl === a ? null : a; this._fecharMenus(); this._menuFl = ab; this._render(); return; }
    if (a === "ver-excl") { // abre Itens já na lista "Excluídos" (no celular, abre o painel)
      this._menuFl = null; this._sel = null; this._inspFechado = false; this._buscaIt = ""; this._render();
      const grupo = this.shadowRoot.querySelector(".grp-excl");
      if (grupo) { grupo.scrollIntoView?.({ block: "start", behavior: "smooth" }); grupo.classList.add("destaque"); setTimeout(() => grupo.classList.remove("destaque"), 1600); }
      return;
    }
    if (a === "zoom-p") { const v = +el.dataset.v; this._zoomP = v ? Math.min(3, Math.max(1, (this._zoomP || 1) + v * 0.25)) : 1; this._render(); return; }
    if (a === "insp") { this._inspFechado = !this._inspFechado; this._render(); return; }
    if (a === "legenda") { const ab = !this._legenda; this._fecharMenus(); this._legenda = ab; this._render(); return; }
    if (a === "arquivo") { const f = el.files?.[0]; if (f) this._importar(f); return; }
    if (a === "gerar-cima") { const f = el.files?.[0]; if (f) { const buf = await f.arrayBuffer(); this._shBuf = buf; await this._gerarCima(buf, el.dataset.v === "mostrar"); } return; }
    if (a === "vista-gerar") { if (this._shBuf) await this._gerarCima(this._shBuf, true); return; }
    if (a === "vista-mostrar" || a === "vista-tirar") { // a vista guardada passa a valer como planta do robô (aparece nas Imagens), ou volta a ficar guardada
      const v = this._vistaGerada();
      if (!v || !this._esc) return;
      const antes = this._estadoPlanta();
      if (a === "vista-mostrar") { Object.values(this._esc).forEach((x) => { if (x.tipo === "cima") x.tipo = "nao"; }); this._esc[v] = { tipo: "cima" }; }
      else delete this._esc[v];
      this._empilhar(antes);
      this._msg = { texto: a === "vista-mostrar" ? "Vista de cima 2D em uso: é o fundo do mapa do robô e aparece nas Imagens. Vale ao salvar." : "Vista de cima 2D guardada, fora do mapa do robô. Vale ao salvar." };
      this._render();
      return;
    }
    if (a === "levar-botoes") {
      const cam = this._cameraTrocada();
      if (!cam) return;
      const antes = this._estadoPlanta();
      this._camItens = (({ x, y, z, yaw, pitch, fov }) => ({ x, y, z, yaw, pitch, fov }))(cam);
      this._camTroca = null; this._acertarCamera(); this._camTroca = null;
      this._msg = { texto: "Botões no lugar da câmera de agora. Confira na aba Planta (Ctrl+Z desfaz)." };
      this._render(); this._empilhar(antes); this._agendarRascunhoLocal();
      return;
    }
    if (a === "foto-ok") { // a câmera salva é que estava errada: as fotos e as posições de hoje já valem para esta
      this._fotoOk = CoHouseSh3d.chaveCam(this._sh()?.camera);
      if (this._camTroca?.depois === this._estadoPlanta()) this._porEstado(this._camTroca.antes);
      this._camItens = null; this._camTroca = null; this._acertarCamera();
      this._render(); this._agendarRascunhoLocal();
      return;
    }
    if (a === "desfazer-imp") { await this._desfazerImportacao(); return; }
    if (a === "camera") {
      const sh = this._sh(), cam = sh?.cameras?.find((c) => c.nome === el.value);
      if (!cam) return;
      this._sh3d = { ...sh, camera: cam };
      this._msg = null;
      this._acertarCamera();
      this._render();
      this._desenharPrevia();
      this._mostrarEstado();
      this._agendarRascunhoLocal();
      if (this._shBuf) await this._gerarCima(this._shBuf); // vista de cima e máscara dependem da câmera
      else this._msg = { texto: "Câmera trocada. Para refazer a máscara do piso (e a vista de cima 2D) com ela, envie o .sh3d de novo." }, this._render();
      return;
    }
    if (a === "passo-sel") { el.dataset.p = el.value; a = "passo"; }
    if (a === "passo" && +el.dataset.p > 1 && this._faltaCamera()) { this._passo = 1; this._msg = { erro: true, texto: "Antes de continuar, escolha a câmera usada nas imagens." }; this._render(); return; }
    if (a === "passo") { this._passo = +el.dataset.p; this._msg = null; this._apagando = null; this._menuAdd = this._legenda = false; if (this._passo !== 3) this._sel = null; this._render(); return; }
    if (a === "pasta") { // todas as imagens da pasta escolhida (as subpastas, como a _trabalho do Co-Render, ficam de fora)
      const l = [...(el.files || [])].filter((f) => (f.webkitRelativePath || f.name).split("/").length <= 2 && !/^[._]/.test(f.name));
      this._enviarImagens(l);
      return;
    }
    if (a === "imagens") { if (el.files?.length) this._enviarImagens(el.files); return; }
    if (a === "natal-imagens") { if (el.files?.length) this._enviarNatal(el.files); return; }
    if (a === "natal-ativo") {
      const antes = this._estadoPlanta(), e = this._natalEd();
      e.ativo = el.type === "checkbox" ? !!el.checked : !(e.ativo === true);
      e.entidade = "";
      this._render(); this._empilhar(antes);
      return;
    }
    if (a === "natal-nome") { const antes = this._estadoPlanta(); this._natalEd().nome = el.value.trim().slice(0, 30); this._render(); this._empilhar(antes); return; }
    if (a === "natal-peca") {
      const antes = this._estadoPlanta(), e = this._natalEd(), dec = new Set(this._decPecas());
      if (el.checked) dec.add(el.dataset.k); else dec.delete(el.dataset.k);
      e.pecas = [...dec];
      this._render(); this._empilhar(antes);
      return;
    }
    if (a === "med-dec") { const antes = this._estadoPlanta(), m = this._meds.find((x) => String(x.id) === el.dataset.m); if (m) m.decoracao = !!el.checked; this._render(); this._empilhar(antes); return; }
    if (a === "natal-ent" || a === "natal-quando" || a === "natal-par" || a === "natal-rgb") {
      const antes = this._estadoPlanta(), e = this._natalEd();
      if (a === "natal-ent") e.entidade = el.value.trim();
      if (a === "natal-quando") e.quando = el.value === "conectada" ? "conectada" : "ligada";
      if (a === "natal-par") { e.pares = { ...e.pares, [el.dataset.k]: el.value }; this._sincDecLuz(); }
      if (a === "natal-rgb") e.rgb = { ...(e.rgb || {}), [el.dataset.k]: el.dataset.v || "" };
      this._render();
      this._empilhar(antes);
      return;
    }
    if (a === "img-papel") { // fundo da planta ou planta do robô: uma de cada; a anterior fica sem uso
      const antes = this._estadoPlanta(), k = el.dataset.k, v = el.dataset.v === "cima" ? "cima" : "base";
      Object.entries(this._esc).forEach(([x, e]) => { if (e.tipo === v) this._esc[x] = { ...e, tipo: "nao" }; });
      this._esc[k] = { ...(this._esc[k] || {}), tipo: v };
      this._render();
      this._empilhar(antes);
      return;
    }
    if (a === "img-rgb") { // marca RGB da imagem (aba Imagens): a imagem em uso segue a regra na hora
      const antes = this._estadoPlanta(), k = el.dataset.k, e = { ...(this._esc[k] || { tipo: "nao" }) };
      const usada = ["acesa", "cor", "mapa"].includes(e.tipo), b = usada ? this._botaoDaImagem(k) : null, n0 = (e.luz || "").trim();
      if (this._ehRgb(k)) {
        e.rgb = false;
        delete e.rgb_foto;
        if (e.tipo === "mapa") { e.tipo = "acesa"; if (b) e.luz = b.luz; }
        this._esc[k] = e;
        if (b && n0 && n0 !== e.luz && !this._luzesDaPlanta().some((l) => l.nome === n0)) { const g = this._lig.luzes[n0] || {}; if (g.entity) this._lig.luzes[n0] = { ...g, extra: true }; else this._limparLuzVazia(n0); }
      } else {
        this._esc[k] = { ...e, rgb: true, rgb_foto: true }; // padrão: a foto da casa acesa (o que qualquer render dá); "Só a luz" é escolha
        if (usada && b) this._porNoBotao(b, k); else if (usada) this._esc[k].tipo = "mapa";
      }
      this._render();
      this._empilhar(antes);
      return;
    }
    if (a === "img-ir") { this._passo = 3; this._sel = el.dataset.c || null; this._msg = null; this._render(); return; }
    if (a === "img-apagar") {
      const k = el.dataset.k, im = this._imgs?.find((x) => x.arquivo === k) || this._imgsNatal?.find((x) => x.arquivo === k);
      if (!im) return;
      if (this._apagando !== k) { this._apagando = k; this._render(); return; } // 2º toque confirma
      this._apagando = null;
      if (im.origem === "rascunho") { // enviada agora: sai do rascunho (se substituía uma salva, volta a salva)
        try { await this._hass.connection.sendMessagePromise({ type: "co_house/imagem_apagar", casa: this._casa, sessao: this._sessao, arquivo: k }); if (!im.substitui) delete this._esc[k]; }
        catch (e) { this._msg = { erro: true, texto: this._erroTexto(e, "Não deu para tirar a imagem.") }; }
        await this._carregarImagens();
        return;
      }
      const antes = this._estadoPlanta(); // publicada: só apaga ao salvar (desfazível)
      this._apagar = [...new Set([...(this._apagar || []), k])];
      this._render();
      this._empilhar(antes);
      return;
    }
    if (a === "img-apagar-varias") { // as que estão na lista agora (filtro + busca), com confirmação; salvas só saem ao salvar
      const ks = [...this.shadowRoot.querySelectorAll(".bib .bib-c:not([hidden])")].map((c) => c.dataset.k), ims = ks.map((k) => this._imgs?.find((x) => x.arquivo === k)).filter(Boolean);
      if (!ims.length) return;
      const uso = this._usoDasImagens(), tipo = (k) => this._esc[k]?.tipo;
      const fundo = ims.some((im) => tipo(im.arquivo) === "base"), robo = ims.some((im) => tipo(im.arquivo) === "cima"), emLuz = ims.filter((im) => uso.get(im.arquivo)).length;
      const n = ims.length, um = n === 1;
      const avisos = [fundo ? "o fundo da planta" : "", robo ? "a planta do robô" : "", emLuz ? `${emLuz} usada${emLuz === 1 ? "" : "s"} em luzes (os botões ficam sem ela${emLuz === 1 ? "" : "s"})` : ""].filter(Boolean);
      this._perguntar({ titulo: um ? "Apagar 1 imagem?" : `Apagar ${n} imagens?`,
        texto: [avisos.length ? `Entre elas: ${avisos.join(", ")}.` : "", "As imagens novas saem na hora. As que já estavam salvas só são apagadas quando você salvar: até lá, dá para voltar com Não apagar ou desfazer."].filter(Boolean).join(" "),
        botoes: [["apagar", um ? "Apagar 1 imagem" : `Apagar ${n} imagens`, "perigo"], ["cancelar", "Cancelar", "sec"]],
        acao: async (v) => {
          if (v !== "apagar") return;
          const novas = ims.filter((im) => im.origem === "rascunho"), salvas = ims.filter((im) => im.origem !== "rascunho");
          if (salvas.length) { const antes = this._estadoPlanta(); this._apagar = [...new Set([...(this._apagar || []), ...salvas.map((im) => im.arquivo)])]; this._empilhar(antes); }
          let falhou = 0;
          for (const im of novas) {
            try { await this._hass.connection.sendMessagePromise({ type: "co_house/imagem_apagar", casa: this._casa, sessao: this._sessao, arquivo: im.arquivo }); if (!im.substitui) delete this._esc[im.arquivo]; }
            catch (e) { falhou++; }
          }
          if (falhou) this._msg = { erro: true, texto: `Não deu para tirar ${falhou === 1 ? "1 imagem nova" : `${falhou} imagens novas`}. Tente de novo.` };
          if (novas.length) await this._carregarImagens(); else this._render();
        } });
      return;
    }
    if (a === "img-restaurar") { const antes = this._estadoPlanta(); this._apagar = []; this._render(); this._empilhar(antes); return; }
    if (a === "img-sel") { this._imgSel = el.dataset.k || null; this._render(); return; }
    if (a === "img-filtro") { this._imgFiltro = el.dataset.v; this._render(); return; }
    if (a === "img-ver") { const im = this._imgs?.find((x) => x.arquivo === el.dataset.k) || this._imgsNatal?.find((x) => x.arquivo === el.dataset.k); this._zoom = im?.url || null; this._zoomNome = el.dataset.k; this._render(); return; }
    if (a === "zoom-fechar") { this._zoom = null; this._render(); return; }
    if (this._passo === 3) await this._acaoPlanta(a, el);
  }
}

CoHousePanel.css = `
  .natal { margin-top: 20px; }
  .natal-faixa { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; color: var(--secondary-text-color); }
  .natal-faixa::before, .natal-faixa::after { content: ""; flex: 1; border-top: 1px solid var(--divider-color); }
  .natal-faixa span { display: inline-flex; align-items: center; gap: 6px; font-weight: 500; }
  .natal-faixa ha-icon { --mdc-icon-size: 18px; color: var(--co-ok); }
  .natal-cfg { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; margin: 8px 0 12px; }
  .natal-cfg .nota { flex: 1 1 320px; margin: 0; }
  .dec-nome { width: 100%; box-sizing: border-box; height: 40px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--divider-color); background: rgba(255,255,255,.03); color: var(--primary-text-color); font: inherit; font-size: 14px; }
  .dec-lista { display: grid; gap: 2px; max-height: 260px; overflow: auto; margin-top: 6px; padding: 4px 0; }
  .pisca-op { display: grid; gap: 8px; margin-top: 6px; }
  .pisca-op input[type="range"] { width: 100%; accent-color: var(--primary-color); }
  :host { ${CO_TOKENS} ${CO_TOKENS_TEMA} ${CO_TIPO} --co-r-campo: 8px; --co-r-bloco: var(--ha-card-border-radius, 12px); display: block; height: 100%; background: var(--primary-background-color); color: var(--primary-text-color); font-family: var(--co-fonte); }
  .topo { display: flex; align-items: center; gap: 8px; height: var(--header-height, 56px); padding: 0 12px 0 4px; box-sizing: border-box;
          background: var(--app-header-background-color, var(--primary-color)); color: var(--app-header-text-color, #fff); border-bottom: var(--app-header-border-bottom, none); }
  .topo h1 { flex: 1; min-width: 0; display: flex; align-items: center; margin: 0 0 0 8px; font-size: 20px; font-weight: 400; white-space: nowrap; }
  .topo h1 span { opacity: .75; min-width: 0; margin-left: .3em; overflow: hidden; text-overflow: ellipsis; }
  .topo h1 .chip { flex: none; margin-left: 8px; padding: 2px 10px; border-radius: 12px; background: rgba(255,255,255,.18); font: 500 12px/1.6 inherit; font-style: normal; vertical-align: 3px; }
  .bt { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 14px; border-radius: 18px; border: 0; cursor: pointer;
        background: var(--primary-color); color: var(--text-primary-color, #fff); font: 500 14px/1 inherit; }
  .topo .bt { background: rgba(255,255,255,.16); color: inherit; }
  .bt.sec { background: transparent; color: var(--primary-color); border: 1px solid var(--divider-color); }
  .topo .bt.sec { color: inherit; border-color: rgba(255,255,255,.4); }
  .bt:focus-visible, select:focus-visible, .solta:focus-within { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  main.ver { height: calc(100% - var(--header-height, 56px)); }
  main.ver.cheia { height: 100%; }
  .flut { position: fixed; z-index: 65; top: calc(10px + env(safe-area-inset-top, 0px)); left: 10px; right: 10px; display: flex; justify-content: space-between; pointer-events: none; }
  .fb { pointer-events: auto; width: 42px; height: 42px; display: grid; place-items: center; border-radius: 50%; border: 1px solid rgba(255,255,255,.22);
        background: rgba(0,0,0,.38); color: #fff; cursor: pointer; backdrop-filter: blur(6px); --mdc-icon-size: 22px; }
  .fb:hover { background: rgba(0,0,0,.55); }
  .fb:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .toast { position: fixed; z-index: 50; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); padding: 10px 18px;
           border-radius: 22px; background: var(--success-color, var(--co-ok-forte)); color: #fff; font-weight: 500; box-shadow: 0 6px 20px rgba(0,0,0,.35); }
  .planta { height: 100%; }
  main.editor { max-width: 1100px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
  .vazio { max-width: 440px; margin: 12vh auto; padding: 0 16px; text-align: center; }
  .vazio h2 { font-weight: 500; }
  .etapa { background: var(--card-background-color); border-radius: var(--co-r-bloco); border: 1px solid var(--divider-color); padding: 16px 20px 20px; }
  .etapa h2 { margin: 0 0 12px; font-size: 18px; font-weight: 500; }
  .solta { display: grid; gap: 6px; padding: 28px 20px; border: 2px dashed var(--divider-color); border-radius: var(--co-r-bloco); text-align: center; cursor: pointer; }
  .solta.sobre { border-color: var(--primary-color); background: rgba(3,169,244,.06); }
  .solta span, .nota, .legenda { color: var(--secondary-text-color); font-size: 13px; line-height: 1.45; }
  .bloco { margin-top: 16px; }
  .bloco h3 { margin: 0 0 4px; font-size: 15px; font-weight: 500; }
  select { min-height: 36px; padding: 0 8px; border-radius: var(--co-r-campo); border: 1px solid var(--divider-color); background: var(--card-background-color); color: inherit; font: inherit; }
  .previa { position: relative; margin-top: 10px; border-radius: var(--co-r-campo); overflow: hidden; background: #101010; line-height: 0; }
  .previa img { width: 100%; display: block; }
  .previa canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .semimg { position: absolute; inset: 0; display: grid; place-items: center; padding: 16px; color: #aaa; font-size: 13px; line-height: 1.4; text-align: center; }
  .legenda i { display: inline-block; width: 14px; height: 3px; margin: 0 4px 3px 10px; vertical-align: middle; }
  .legenda i.l1 { background: rgb(255,70,70); } .legenda i.l2 { background: rgb(0,220,255); } .legenda i.l3 { background: rgb(255,210,80); height: 8px; width: 8px; border-radius: 50%; }
  .acoes { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 20px; }
  .bt[disabled] { opacity: .45; cursor: default; }
  .p4 { position: relative; margin-top: 10px; border-radius: var(--co-r-campo); overflow: hidden; background: #101010; touch-action: none; }
  .p4 img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; user-select: none; -webkit-user-drag: none; }
  .mk { position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; cursor: grab; touch-action: none;
        background: rgba(3,169,244,.9); border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.6); }
  .mk.arrastando { cursor: grabbing; transform: scale(1.25); }
  .mk.fantasma { background: rgba(255,255,255,.08); border-style: dashed; }
  .mk.sel, .ar.sel { outline: 3px solid #ffd27a; outline-offset: 2px; }
  .mk-ex { position: absolute; transform: translate(-50%, -50%); display: grid; gap: 1px; padding: 6px 10px; border-radius: 10px; cursor: move; touch-action: none;
           background: rgba(0,0,0,.55); border: 1.5px dashed rgba(255,255,255,.6); color: #fff; text-align: center; white-space: nowrap; font-size: 12px; }
  .mk-ex b { font-weight: 600; } .mk-ex small { opacity: .7; font-size: 12px; }
  .ico-txt { display: flex; align-items: center; gap: 8px; } .ico-txt ha-icon { --mdc-icon-size: 22px; flex: none; } .ico-pick { display: block; }
  .grade4 { display: grid; grid-template-columns: minmax(0, 1fr) var(--lado-w, 400px); gap: 16px; align-items: start; }
  .ar { position: absolute; transform: translate(-50%, -50%); cursor: move; touch-action: none; border: 2px dashed rgba(255,210,80,.95); background: rgba(255,210,80,.10); box-sizing: border-box; }
  .ar.circ { aspect-ratio: 1; border-radius: 50%; border-color: rgba(120,220,140,.95); background: rgba(120,220,140,.10); }
  .ar.ret { border-radius: 4px; }
  .ar.sel { border-style: solid; outline: none; box-shadow: 0 0 0 1px rgba(0,0,0,.6); }
  .ar .rot { position: absolute; left: 6px; top: 4px; font-size: 12px; font-weight: 600; color: #ffd250; text-shadow: 0 1px 2px #000; white-space: nowrap; pointer-events: none; }
  .ar.circ .rot { left: 50%; top: 50%; transform: translate(-50%, -50%); color: #78dc8c; }
  .ar .rot { opacity: 0; transition: opacity .15s; } .ar.sel .rot, .ar:hover .rot, .ar:focus-visible .rot { opacity: 1; } /* nome da área só escolhida ou com o mouse: não cobre a planta */
  .ar .h { position: absolute; width: 12px; height: 12px; background: #ffd250; border: 2px solid #111; border-radius: 3px; touch-action: none; }
  .ar .h.a { left: -7px; top: -7px; cursor: nwse-resize; } .ar .h.b { right: -7px; top: -7px; cursor: nesw-resize; }
  .ar .h.c { left: -7px; bottom: -7px; cursor: nesw-resize; } .ar .h.d { right: -7px; bottom: -7px; cursor: nwse-resize; }
  .ar .h.r { right: -7px; top: 50%; margin-top: -7px; border-radius: 50%; background: #78dc8c; cursor: ew-resize; }
  .lado { background: var(--secondary-background-color, rgba(0,0,0,.15)); border: 1px solid var(--divider-color); border-radius: var(--co-r-bloco); padding: 14px; }
  .lado h3 { margin: 0; font-size: 15px; font-weight: 500; } .lado > small { color: var(--secondary-text-color); font-size: 12px; word-break: break-all; } .lado > small.sub-t { word-break: normal; }
  .lado select { width: 100%; max-width: 100%; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lado .g > small.sub-t { display: block; margin-top: 6px; }
  .lado .g { margin-top: 12px; } .lado .g > span { display: block; font-size: 12px; color: var(--secondary-text-color); margin-bottom: 4px; }
  .seg { display: flex; border: 1px solid var(--divider-color); border-radius: var(--co-r-campo); overflow: hidden; }
  .sg-base button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; } .sg-base ha-icon { --mdc-icon-size: 16px; }
  .base-uso { display: flex; align-items: center; gap: 6px; margin-top: 6px; } .base-uso ha-icon { --mdc-icon-size: 16px; flex: none; }
  .seg button { flex: 1; padding: 7px 4px; border: 0; border-right: 1px solid var(--divider-color); background: none; color: inherit; font: 500 13px/1.2 inherit; cursor: pointer; }
  .rgb-como { display: grid; gap: 6px; margin-top: 10px; }
  .seg button:last-child { border-right: 0; } .seg button.on { background: rgba(3,169,244,.2); color: var(--primary-color); }
  .linha { display: flex; gap: 8px; margin-top: 6px; } .linha label { flex: 1; display: grid; gap: 2px; } .linha small { color: var(--secondary-text-color); font-size: 12px; }
  .lado input { width: 100%; box-sizing: border-box; min-height: 32px; border-radius: var(--co-r-campo); border: 1px solid var(--divider-color); background: var(--card-background-color); color: inherit; padding: 0 8px; font: inherit; }
  .lado .bts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
  .leg { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 8px; font-size: 12px; color: var(--secondary-text-color); }
  .leg i { display: inline-block; width: 12px; height: 12px; margin-right: 5px; vertical-align: -2px; border-radius: 50%; }
  .leg .l-ic { background: rgba(3,169,244,.9); } .leg .l-fa { border: 2px dashed #fff; } .leg .l-ar { border: 2px dashed #ffd250; border-radius: 3px; }
  @media (max-width: 900px) { .grade4 { grid-template-columns: 1fr; } }
  .mk:focus-visible { outline: 3px solid #ffd27a; outline-offset: 2px; }
  .aviso { margin-top: 16px; padding: 10px 12px; border-radius: var(--co-r-campo); background: rgba(255,193,7,.1); border: 1px solid rgba(255,193,7,.35); font-size: 13px; line-height: 1.45; }
  .lig-n small, .lig-c small { color: var(--secondary-text-color); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .op { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; cursor: pointer; }
  .lig-c { display: grid; gap: 2px; min-width: 0; }
  .lig-c span { font-size: 12px; color: var(--secondary-text-color); }
  .pick { position: relative; } .pick > .pick-i { display: none; } .insp .sec .pick > .pick-i { display: block; }
  .pick input { width: 100%; box-sizing: border-box; min-height: 36px; padding: 0 10px; border-radius: var(--co-r-campo); border: 1px solid var(--divider-color);
                background: var(--card-background-color); color: inherit; font: inherit; }
  .pick input.ruim { border-color: var(--co-erro-texto); }
  .pick-l { position: absolute; z-index: 5; left: 0; right: 0; top: calc(100% + 2px); max-height: 280px; overflow: auto; border-radius: var(--co-r-campo);
            background: var(--card-background-color); border: 1px solid var(--divider-color); box-shadow: 0 8px 24px rgba(0,0,0,.35); }
  .pick-l button { display: grid; width: 100%; padding: 7px 10px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .pick-l button:hover, .pick-l button.on { background: rgba(3,169,244,.14); }
  .pick-l b { font-weight: 500; font-size: 14px; }
  .pick-l small { color: var(--secondary-text-color); font-size: 12px; }
  .pick-v { padding: 10px; color: var(--secondary-text-color); font-size: 13px; }
  .lig-c small.erro { color: var(--co-erro-texto); }
  @media (max-width: 900px) { .lig-l { grid-template-columns: 1fr; } .lig-cs { grid-template-columns: 1fr; } }
           padding: 6px; border: 1px solid var(--divider-color); border-radius: 10px; }
  .img-sec { margin: 10px 0 0; font-size: 15px; font-weight: 500; } .img-sec small { color: var(--secondary-text-color); font-weight: 400; font-size: 12px; margin-left: 6px; }
  .so-cel { display: none; }
  .como { margin: 4px 0 12px; padding-left: 20px; color: var(--secondary-text-color); font-size: 13px; line-height: 1.6; } .como b { color: var(--primary-text-color); font-weight: 500; }
  .zoom { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; align-content: center; gap: 10px; padding: 24px; background: rgba(0,0,0,.85); cursor: zoom-out; }
  .zoom img { max-width: 100%; max-height: calc(100vh - 90px); border-radius: var(--co-r-campo); box-shadow: 0 10px 40px rgba(0,0,0,.6); }
  .zoom span { color: #ddd; font-size: 13px; }
  .x { min-height: 34px; border-radius: var(--co-r-campo); border: 1px solid var(--divider-color); background: none; color: var(--secondary-text-color); cursor: pointer; font: inherit; }
  .x.sim { color: #fff; background: var(--error-color, #db4437); border-color: transparent; }
  @media (max-width: 900px) {
    .so-cel { display: inline; }
    .x { flex: 0 0 64px; margin-left: auto; }
  }
  main.editor.larga { max-width: 1500px; }
  .barra { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0 2px; }
  .bt.mudo-b { color: var(--secondary-text-color); }
  .lado { position: relative; }
  .lado-borda { position: absolute; left: -12px; top: 0; bottom: 0; width: 12px; cursor: col-resize; touch-action: none; }
  .lado-borda::after { content: ""; position: absolute; left: 4px; top: 50%; width: 4px; height: 44px; margin-top: -22px; border-radius: 2px; background: var(--divider-color); }
  .lado-borda:hover::after { background: var(--primary-color); }
  .nome-luz { width: 100%; box-sizing: border-box; min-height: 34px; padding: 0 8px; margin: 0 0 0 -8px; border: 1px solid transparent; border-radius: var(--co-r-campo);
              background: transparent; color: inherit; font: 500 16px/1.2 inherit; font-family: inherit; }
  .nome-luz:hover, .nome-luz:focus { border-color: var(--divider-color); background: var(--card-background-color); }
  .lado .sub-t { display: block; color: var(--secondary-text-color); font-size: 12px; overflow-wrap: anywhere; }
  .ths { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 6px; max-height: 340px; overflow: auto; padding: 2px; }
  .th { display: grid; align-content: start; padding: 0; border: 1.5px solid var(--divider-color); border-radius: var(--co-r-campo); overflow: hidden; background: none;
        color: var(--secondary-text-color); font-size: 12px; line-height: 1.3; font-family: inherit; text-align: left; cursor: pointer; }
  .th img { width: 100%; aspect-ratio: 2 / 1; object-fit: cover; display: block; background: #101010; }
  .th span { padding: 3px 6px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .th em { padding: 0 6px 4px; font-style: normal; color: #ffd27a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .th em.outra { color: var(--secondary-text-color); }
  .th span:last-child { padding-bottom: 4px; }
  .th.on { border-color: var(--primary-color); color: var(--primary-text-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
  .th:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .chk-l { font-size: 14px; }
  .sub { display: grid; gap: 8px; margin-top: 8px; padding-left: 10px; border-left: 2px solid var(--divider-color); }
  .rot-s { font-size: 12px; color: var(--secondary-text-color); }
  .campo-ro { display: grid; gap: 2px; padding: 6px 10px; border: 1px solid var(--divider-color); border-radius: var(--co-r-campo); }
  .campo-ro b { font-weight: 500; word-break: break-all; } .campo-ro small { color: var(--secondary-text-color); font-size: 12px; }
  .mk.sem { background: rgba(219,68,55,.9); } .mk.novo { background: rgba(120,220,140,.95); }
  .ar.sem { border-color: rgba(219,68,55,.95); background: rgba(219,68,55,.12); }
  .rb-mk { position: absolute; transform: translate(-50%, -50%); width: calc(34px * var(--e, 1)); height: calc(34px * var(--e, 1)); display: grid; place-items: center; border-radius: 50%;
    background: rgba(20,22,26,.85); border: 2px solid var(--co-info); color: #fff; cursor: move; touch-action: none; z-index: 6; box-shadow: 0 2px 6px rgba(0,0,0,.5); }
  .rb-mk ha-icon { --mdc-icon-size: calc(20px * var(--e, 1)); pointer-events: none; }
  .rb-mk .h { position: absolute; right: -7px; bottom: -7px; width: 11px; height: 11px; background: #ffd250; border: 2px solid #111; border-radius: 3px; cursor: nwse-resize; touch-action: none; }
  .p4.so-robo .rb-mk:not(.sel) .h { display: none; }
  .rb-mk.sel { outline: 3px solid #ffc107; outline-offset: 2px; }
  .rb-pin { position: absolute; transform: translate(-50%, -100%); min-width: 24px; height: 24px; padding: 0 5px; border-radius: 12px 12px 12px 0;
    background: var(--co-calib); color: #fff; font: 700 13px/24px system-ui, sans-serif; text-align: center; z-index: 7; box-shadow: 0 1px 4px rgba(0,0,0,.6);
    cursor: grab; touch-action: none; user-select: none; }
  .rb-pin::after { content: ""; position: absolute; left: -2px; bottom: -3px; width: 6px; height: 6px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 2px var(--co-calib); }
  .rb-pin.rb-falta { opacity: .6; outline: 2px dashed #b39ddb; outline-offset: 1px; }
  .rb-pin.arrastando { cursor: grabbing; transform: translate(-50%, -100%) scale(1.15); }
  .p4.so-robo .mk, .p4.so-robo .ar, .p4.so-robo .mk-ex, .p4.so-robo .kw { display: none; }
  .rb-pin.teste { background: var(--co-ok-forte); }
  .p4.marcando, .p4.marcando * { cursor: crosshair !important; }
  .p4.marcando { outline: 3px dashed var(--co-calib); outline-offset: 2px; }
  .rb-tab { display: grid; gap: 6px; margin: 6px 0; }
  .rb-cima { width: 100%; margin-top: 10px; border-radius: var(--co-r-campo); overflow: hidden; background: #12151a; }
  .rb-cima-svg { width: 100%; height: 100%; display: block; cursor: crosshair; touch-action: none; }
  .rb-cima-robo { fill: #263238; stroke: var(--co-luz-claro); stroke-width: 3px; vector-effect: non-scaling-stroke; filter: drop-shadow(0 1px 3px rgba(0,0,0,.6)); }
  .rb-cima-emo { text-anchor: middle; dominant-baseline: central; pointer-events: none; }
  .rb-pisos { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; }
  .rb-pisos polygon { fill: rgba(79,195,247,.08); stroke: rgba(129,212,250,.7); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
  .rb-pisos .rb-corte { stroke: var(--co-erro); stroke-width: 3px; stroke-dasharray: 8 5; stroke-linecap: round; vector-effect: non-scaling-stroke; }
  .rb-pisos polygon.rb-juntar { fill: color-mix(in srgb, var(--co-alerta) 22%, transparent); stroke: var(--co-alerta); stroke-width: 2px; }
  .rb-passo { position: absolute; z-index: 5; transform: translate(-50%, -50%); min-width: 20px; height: 20px; padding: 0 4px; box-sizing: border-box; border-radius: 10px; display: grid; place-items: center; font: 700 var(--co-f-rotulo)/1 var(--co-fonte); color: #fff; background: var(--co-erro); box-shadow: 0 1px 3px rgba(0,0,0,.5); pointer-events: none; }
  .rb-pisos polygon.rb-zona { fill: color-mix(in srgb, var(--co-erro) 25%, transparent); stroke: var(--co-erro); stroke-width: 2px; stroke-dasharray: 4 3; }
  .rb-pisos polygon.rb-zona.sem-pano { fill: color-mix(in srgb, var(--co-info) 25%, transparent); stroke: var(--co-info); }
  .rb-pisos .rb-zona-a { fill: var(--co-erro); }
  .rb-passo.zona.sem-pano, .zn.sem-pano { background: var(--co-info); color: #000; }
  .rb-zonas .cm { display: flex; justify-content: space-between; align-items: center; }
  .rb-zonas .zb { display: flex; align-items: center; gap: 4px; }
  .zn { display: inline-grid; place-items: center; min-width: 18px; height: 18px; border-radius: 9px; font-size: var(--co-f-rotulo); color: #fff; background: var(--co-erro); }
  .rb-passo.juntar { background: var(--co-alerta); color: #000; }
  .rb-previa { margin: 6px 0; padding: 8px 10px; border-radius: 8px; background: var(--secondary-background-color); }
  .rb-previa ol { margin: 6px 0 4px; padding-left: 20px; }
  .rb-previa li { margin: 2px 0; }
  .rb-previa li i { display: inline-block; width: 12px; height: 3px; margin-right: 6px; vertical-align: middle; }
  .rb-previa li i.cortar, .lg-corte { color: var(--co-erro); } .rb-previa li i.cortar { background: currentColor; }
  .rb-previa li i.juntar { height: 10px; background: color-mix(in srgb, var(--co-alerta) 60%, transparent); border-radius: 2px; } .lg-juntar { color: var(--co-aviso-texto); }
  .rb-piso-rot .rc { display: none; } .rb-piso-rot.aperto .rl { display: none; } .rb-piso-rot.aperto .rc { display: inline; }
  .rb-piso-rot { position: absolute; transform: translate(-50%, calc(-50% + var(--dy, 0px))); z-index: 4; pointer-events: none; padding: 1px 6px; border-radius: 999px;
    background: rgba(0,0,0,.6); color: #e1f5fe; font: 600 12px/1.4 system-ui, sans-serif; white-space: nowrap; }
  .rb-salas { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; margin-top: 6px; }
  .rb-reserva > summary { cursor: pointer; color: var(--secondary-text-color); font-size: 13px; }
  .resumo1 { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 6px 0 12px; font-size: 15px; }
  .resumo1 .ok-t { color: var(--co-ok-texto); font-weight: 700; }
  .cam-l { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; font-size: 13px; color: var(--secondary-text-color); }
  .conferir > summary { cursor: pointer; min-height: 36px; display: flex; align-items: center; color: var(--primary-color); font-weight: 500; }
  .pos-ex > summary { cursor: pointer; min-height: 36px; display: flex; align-items: center; color: var(--primary-color); font-weight: 500; font-size: 13px; }
  .rb-ajustes, .rb-manual { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--divider-color); }
  .rb-ajustes > summary, .rb-manual > summary { cursor: pointer; min-height: 36px; display: flex; align-items: center; color: var(--primary-color); font-weight: 500; }
  .rb-ajustes[open] > summary, .rb-manual[open] > summary { margin-bottom: 6px; }
  .mais-ap > summary { cursor: pointer; min-height: 36px; display: flex; align-items: center; gap: 8px; color: var(--primary-color); font-weight: 500; }
  .mais-ap > summary small { color: var(--secondary-text-color); font-weight: 400; } .mais-ap[open] > summary { margin-bottom: 6px; }
  .bt.sec.perigo { background: none; color: var(--co-erro-texto); border: 1px solid var(--error-color, #db4437); }
  .rb-aj { display: grid; grid-template-columns: 1fr 120px 48px; align-items: center; gap: 8px; font-size: 13px; margin: 4px 0; }
  .rb-aj input { width: 100%; } .rb-aj b { font-variant-numeric: tabular-nums; text-align: right; font-weight: 600; }
  .rb-salas label { display: grid; grid-template-columns: 1fr 58px; align-items: center; gap: 6px; font-size: 13px; }
  .rb-salas input { width: 100%; box-sizing: border-box; }
  .rb-lin { display: grid; grid-template-columns: 18px 64px 64px auto auto; gap: 6px; align-items: end; padding: 4px; border-radius: var(--co-r-campo); }
  .rb-lin.on { background: rgba(124,77,255,.18); }
  .rb-lin label { display: grid; } .rb-lin input { width: 100%; box-sizing: border-box; }
  .bt.mini { padding: 6px 8px; font-size: 12px; min-height: 34px; }
  .ok-t { color: var(--co-ok-texto); }
  .kw { position: absolute; display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; cursor: move; touch-action: none; white-space: nowrap;
        color: #fff; font-weight: 800; font-size: 13px; text-shadow: 0 1px 2px #000, 0 0 6px rgba(0,0,0,.7); border: 1.5px dashed rgba(255,255,255,.5); border-radius: 8px;
        --mdc-icon-size: 16px; }
  .kw ha-icon { color: var(--co-luz); filter: drop-shadow(0 1px 2px rgba(0,0,0,.9)); }
  .kw.fundo { background: rgba(255,152,0,.92); color: #1b1206; text-shadow: none; border-radius: 999px; }
  .kw.fundo ha-icon { color: #1b1206; filter: none; }
  .kw.sem { opacity: .7; }
  .kw.kw-estado ha-icon { color: var(--co-info); }
  .kw.fundo.kw-estado { background: rgba(3,169,244,.9); color: #fff; }
  .kw.fundo.kw-estado ha-icon { color: #fff; }
  .kw.inativo { opacity: .5; }
  .kw .emo { font-size: calc(16px * var(--e, 1)); line-height: 1; text-shadow: none; filter: drop-shadow(0 1px 2px rgba(0,0,0,.85)); }
  .kw.pulsa .emo { animation: co-pulsa 1.6s ease-in-out infinite; }
  textarea.modelo { width: 100%; box-sizing: border-box; min-height: 110px; padding: 8px 10px; border-radius: var(--co-r-campo); border: 1px solid var(--divider-color);
    background: var(--card-background-color); color: inherit; font: 15px/1.5 inherit; font-family: inherit; resize: vertical; }
  textarea.modelo:focus { outline: 2px solid var(--primary-color); outline-offset: 0; }
  .ins { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0; }
  .ins span { font-size: 12px; color: var(--secondary-text-color); }
  .ins button { min-height: 30px; padding: 0 10px; border-radius: 18px; border: 1px solid var(--divider-color); background: none; color: var(--primary-color); font: 500 12px/1 inherit; font-family: inherit; cursor: pointer; }
  .ins button:hover { background: rgba(3,169,244,.1); }
  .emos { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 4px; margin: 6px 0 8px; }
  .emos button { height: 40px; border: 1px solid var(--divider-color); border-radius: var(--co-r-campo); background: none; font-size: 21px; line-height: 1; cursor: pointer; }
  .emos button.on { border-color: var(--primary-color); background: rgba(3,169,244,.18); box-shadow: inset 0 0 0 1px var(--primary-color); }
  .emos button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .kw.pulsa ha-icon { animation: co-pulsa 1.6s ease-in-out infinite; }
  @keyframes co-pulsa { 50% { opacity: .35; } }
  .mk.pisca, .kw.pisca { animation: co-novo 1.1s ease-out infinite; z-index: 60; }
  @keyframes co-novo { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--primary-color) 85%, transparent); } 100% { box-shadow: 0 0 0 16px transparent; } }
  @media (prefers-reduced-motion: reduce) { .kw.pulsa ha-icon { animation: none; } .mk.pisca, .kw.pisca { animation: none; box-shadow: 0 0 0 4px var(--primary-color); } }
  .kw.sel, .mk-ex.sel { outline: 3px solid #ffd27a; outline-offset: 2px; }
  .mk-ex .h, .kw .h { position: absolute; right: -7px; bottom: -7px; width: 11px; height: 11px; background: #ffd250; border: 2px solid #111; border-radius: 3px; cursor: nwse-resize; touch-action: none; }
  .leg .l-sem { background: rgba(219,68,55,.9); } .leg .l-nv { background: rgba(120,220,140,.95); } .leg .l-h { background: #ffd250; border-radius: 3px; }
  .mais h3 { margin: 0 0 4px; font-size: 15px; font-weight: 500; }
  .lado .txt { min-height: 36px; }
  .lado input[type=checkbox] { width: auto; min-height: 0; margin: 0; flex: none; }
  .grade4 > div:first-child { position: sticky; top: 8px; }
  @media (max-width: 900px) { .grade4 > div:first-child { position: static; } }
  @media (max-width: 900px) { .lado-borda { display: none; } }
  .barra .esp { flex: 1; }
  .mk-ex { font-size: calc(12px * var(--e, 1)); padding: calc(6px * var(--e, 1)) calc(10px * var(--e, 1)); border-radius: calc(10px * var(--e, 1)); }
  .mk-ex small { font-size: calc(12px * var(--e, 1)); }
  .mk-ex .hh { font-size: calc(16px * var(--e, 1)); font-weight: 800; line-height: 1.15; }
  .mk-ex .linha-l { display: flex; gap: .8em; justify-content: center; }
  .mk-ex.sem-fundo { background: rgba(0,0,0,.12); text-shadow: 0 1px 3px #000, 0 0 6px rgba(0,0,0,.6); }
  .kw { font-size: calc(13px * var(--e, 1)); --mdc-icon-size: calc(16px * var(--e, 1)); }
  .kw .h.gira { right: auto; bottom: auto; left: 50%; top: -20px; margin-left: -6px; border-radius: 50%; background: #78dc8c; cursor: grab; }
  .kw .h.gira::after { content: ""; position: absolute; left: 3px; top: 9px; width: 2px; height: 8px; background: #78dc8c; }
  .falta { margin: 8px 0 0; padding: 7px 10px; border-radius: var(--co-r-campo); background: rgba(219,68,55,.12); color: var(--co-erro-texto); font-size: 13px; line-height: 1.4; }
  .chks { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .vers { display: grid; gap: 6px; margin: 6px 0 14px; }
  .ver-l { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 10px; border: 1px solid var(--divider-color); border-radius: var(--co-r-campo); }
  .ver-l span { display: grid; } .ver-l b { font-weight: 500; } .ver-l small { color: var(--secondary-text-color); font-size: 12px; }
  .bt.perigo { background: var(--error-color, #db4437); color: #fff; border-color: transparent; }
  .ok { color: var(--co-ok-texto); }
  .erro { color: var(--co-erro-texto); }
  @media (max-width: 600px) { main.editor { padding: 8px; } .etapa { padding: 12px; } }

  /* barra fixa do editor (0.17) */
  .barra-ed { position: sticky; top: 0; z-index: 30; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 16px; box-sizing: border-box;
              background: var(--card-background-color, var(--primary-background-color)); border-bottom: 1px solid var(--divider-color); }
  .barra-ed .esp { flex: 1; }
  .cam-l { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; color: var(--secondary-text-color); font-size: 13px; }
  .abas { display: flex; gap: 4px; flex-wrap: wrap; }
  .aba { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 12px; border-radius: 18px; border: 1px solid transparent; background: none;
         color: var(--secondary-text-color); font: 500 14px/1 inherit; cursor: pointer; }
  .aba b { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--divider-color); color: var(--primary-text-color); font-size: 12px; }
  .aba:hover { color: var(--primary-text-color); }
  .aba.on { color: var(--primary-text-color); border-color: var(--primary-color); }
  .aba.on b { background: var(--primary-color); color: var(--text-primary-color, #fff); }
  .aba:focus-visible, .it:focus-visible, .mi:focus-visible, .volta:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .estado { font-size: 13px; color: var(--secondary-text-color); white-space: nowrap; }
  .estado.sujo { color: var(--co-aviso-texto); font-weight: 500; }
  .estado.erro { color: var(--co-erro-texto); font-weight: 500; }
  .bt.ic { width: 36px; padding: 0; justify-content: center; --mdc-icon-size: 20px; }
  .bt ha-icon { --mdc-icon-size: 18px; }
  .bt.mini { min-height: 30px; padding: 0 10px; font-size: 13px; }
  .bt.perigo { background: var(--error-color, #db4437); color: #fff; border-color: transparent; }
  .faixa { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0 0 12px; padding: 10px 14px; border-radius: var(--co-r-bloco); font-size: 14px;
           border: 1px solid var(--warning-color, #ffa600); background: rgba(255,166,0,.08); }
  .faixa.erro-f { border-color: var(--co-erro-texto); background: rgba(219,68,55,.08); }
  .selo { display: inline-block; padding: 1px 6px; border-radius: 8px; background: var(--primary-color); color: var(--text-primary-color, #fff); font-size: 12px; font-weight: 600; }
  .aviso { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--co-aviso-texto); font-size: 14px; }
  .lado h3, .it-x b, .ver-l b { overflow-wrap: anywhere; }
  /* diálogo e gaveta de versões */
  .dlg-fundo { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 16px; background: rgba(0,0,0,.5); }
  .dlg { max-width: 460px; width: 100%; padding: 20px; border-radius: var(--co-r-bloco); background: var(--card-background-color, #1c1c1c);
         box-shadow: 0 12px 40px rgba(0,0,0,.45); }
  .dlg h2 { margin: 0 0 8px; font-size: 18px; font-weight: 500; }
  .dlg p { margin: 0 0 16px; color: var(--secondary-text-color); line-height: 1.45; }
  .dlg-c { display: grid; gap: 6px; margin: 0 0 16px; } .dlg-c input { width: 100%; box-sizing: border-box; min-height: 40px; }
  .dlg .bts { display: flex; flex-direction: column; gap: 8px; }
  .dlg .bts .bt { justify-content: center; min-height: 40px; }
  .gaveta-fundo { position: fixed; inset: 0; z-index: 44; background: rgba(0,0,0,.35); }
  .gaveta { position: fixed; z-index: 45; top: 0; right: 0; bottom: 0; width: min(420px, 100vw); overflow: auto; padding: 16px; box-sizing: border-box;
            background: var(--card-background-color, #1c1c1c); border-left: 1px solid var(--divider-color); box-shadow: -8px 0 30px rgba(0,0,0,.35); }
  .gaveta-topo { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
  .gaveta-topo h3 { margin: 0; font-size: 16px; font-weight: 500; }
  .vers { display: grid; gap: 6px; margin-top: 10px; }
  .ver-l { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--divider-color); }
  .ver-l span { display: grid; gap: 2px; } .ver-l small { color: var(--secondary-text-color); font-size: 12px; }
  /* menu Adicionar, legenda e itens da planta */
  .menu-w { position: relative; }
  .menu { position: absolute; z-index: 35; top: calc(100% + 6px); left: 0; min-width: 280px; padding: 6px; border-radius: var(--co-r-bloco); display: grid; gap: 2px;
          background: var(--card-background-color, #1c1c1c); color: var(--primary-text-color); border: 1px solid var(--divider-color); box-shadow: 0 10px 30px rgba(0,0,0,.4); } /* cor do tema: o menu abre sobre a barra escura da planta e herdava o texto claro dela (tema claro: título sumia) */
  .mi { display: flex; align-items: center; gap: 12px; padding: 8px 10px; border: 0; border-radius: var(--co-r-campo); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .mi:hover, .it:hover { background: rgba(127,127,127,.12); }
  .mi span, .it span { display: grid; gap: 2px; min-width: 0; } .mi small, .it small { color: var(--secondary-text-color); font-size: 12px; }
  .mi ha-icon, .it ha-icon { --mdc-icon-size: 20px; color: var(--secondary-text-color); flex: none; }
  .leg-pop { position: absolute; z-index: 6; top: 8px; left: 8px; display: grid; gap: 4px; padding: 10px 12px; border-radius: var(--co-r-bloco); font-size: 12px; line-height: 1.3;
             background: rgba(0,0,0,.78); color: #fff; }
  .leg-pop span { display: flex; align-items: center; gap: 8px; } .leg-pop ha-icon { --mdc-icon-size: 14px; }
  .leg-pop i { display: inline-block; width: 12px; height: 12px; border-radius: 50%; flex: none; }
  .leg-pop .l-ic { background: rgba(3,169,244,.9); border: 2px solid #fff; } .leg-pop .l-sem { background: var(--error-color, #db4437); border: 2px solid #fff; }
  .leg-pop .l-nv { background: var(--warning-color, #ffa600); border: 2px solid #fff; } .leg-pop .l-ar { border: 2px dashed rgba(255,210,80,.95); border-radius: 3px; }
  .leg-pop .l-fa { border: 2px dashed #fff; } .leg-pop .l-h { background: #ffd250; border: 2px solid #111; border-radius: 3px; }
  .lado .g { margin-top: 14px; } .lado .g > span { display: block; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--secondary-text-color); }
  .its { display: grid; gap: 2px; margin-top: 6px; }
  .it { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px; border: 0; border-radius: var(--co-r-campo); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .it b { font-weight: 500; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .it.falta ha-icon { color: var(--co-erro-texto); }
  .it-x { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; }
  .it-x span { display: grid; min-width: 0; } .it-x small { color: var(--secondary-text-color); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  .volta { display: inline-flex; align-items: center; gap: 2px; margin: 0 0 8px -6px; padding: 4px 6px; border: 0; border-radius: var(--co-r-campo); background: none;
           color: var(--primary-color); font: 500 13px/1 inherit; cursor: pointer; --mdc-icon-size: 18px; }
  .sub-t { color: var(--secondary-text-color); font-size: 12px; }
  .quebrada { position: relative; } .quebrada img { opacity: .25; }
  .quebrada::after { content: "não abre"; position: absolute; inset: auto 0 4px; text-align: center; font: 600 12px/1.2 system-ui, sans-serif; color: var(--co-erro-texto); }
  @media (max-width: 700px) { .barra-ed { padding: 6px 8px; } .aba { padding: 0 8px; } .estado { order: 9; width: 100%; } }

  .p4 .mk:focus-visible, .p4 .ar:focus-visible, .p4 .mk-ex:focus-visible, .p4 .kw:focus-visible, .p4 .rb-mk:focus-visible, .zoom:focus-visible { outline: 3px solid #ffd27a; outline-offset: 3px; }
  /* toque (sem mouse): alvos de 44 px; no computador fica a densidade de sempre */
  @media (pointer: coarse) {
    .bt, .aba, select, .seg button, .it, .mi, .volta, .x, .th, .lado input { min-height: 44px; }
    .bt.ic { width: 44px; }
    .p4 .mk::after { content: ""; position: absolute; inset: -11px; border-radius: 50%; }
  }

  /* ===== editor (0.18): barra única, área de trabalho no centro, painel à direita ===== */
  main.editor { max-width: none; margin: 0; padding: 0; height: calc(100% - 52px); height: calc(100dvh - 52px); display: flex; flex-direction: column; }
  main.editor > .corpo { flex: 1 1 0; }
  .top { display: flex; align-items: center; gap: 6px; height: 52px; padding: 0 10px 0 4px; box-sizing: border-box; min-width: 0;
         background: var(--app-header-background-color, var(--card-background-color)); color: var(--app-header-text-color, var(--primary-text-color)); border-bottom: 1px solid var(--divider-color); }
  .top ha-menu-button { flex: none; }
  .ib { display: inline-grid; place-items: center; width: 36px; height: 36px; flex: none; border-radius: 50%; border: 0; background: none; color: inherit; cursor: pointer; --mdc-icon-size: 20px; }
  .ib:hover:not([disabled]) { background: rgba(127,127,127,.16); } .ib[disabled] { opacity: .35; cursor: default; }
  .ib:focus-visible, .aba:focus-visible, .itab:focus-visible, .chipf:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .casa { display: flex; flex-direction: column; line-height: 1.15; margin: 0 6px 0 2px; min-width: 0; max-width: 220px; }
  .casa b { font-size: 15px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .casa small { opacity: .7; font-size: 12px; }
  .top .abas { display: flex; gap: 2px; padding: 3px; margin: 0 0 0 6px; background: rgba(127,127,127,.08); border: 1px solid var(--divider-color); border-radius: 999px; }
  .top .aba { display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 13px 0 5px; border: 0; border-radius: 999px; background: none; color: inherit; opacity: .78; cursor: pointer; white-space: nowrap; font-weight: 500; font-size: 14px; line-height: 1; }
  .top .aba i { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; font-weight: 600; font-size: 11px; line-height: 1; font-style: normal; background: rgba(127,127,127,.2); --mdc-icon-size: 14px; }
  .top .aba.feita i { background: rgba(67,160,71,.24); color: var(--co-ok-texto); }
  .top .aba.on { opacity: 1; background: rgba(3,169,244,.18); } .top .aba.on i { background: var(--primary-color); color: #fff; }
  .top .esp { flex: 1; min-width: 8px; }
  .top .estado { display: inline-flex; align-items: center; gap: 6px; margin: 0 4px 0 0; font-size: 12.5px; opacity: .8; white-space: nowrap; }
  .top .estado i { width: 8px; height: 8px; border-radius: 50%; background: var(--co-ok-forte); flex: none; }
  .top .estado.sujo { opacity: 1; color: var(--co-aviso-texto); } .top .estado.sujo i { background: var(--co-alerta); }
  .top .estado.erro { opacity: 1; color: var(--co-erro-texto); } .top .estado.erro i { background: var(--error-color, #db4437); }
  .top .estado.andando i { background: var(--primary-color); }
  .top .sep { width: 1px; height: 24px; background: var(--divider-color); margin: 0 4px; flex: none; }
  .top .bt { height: 34px; min-height: 34px; padding: 0 14px; --mdc-icon-size: 18px; flex: none; }
  .bt.neu { background: transparent; color: inherit; border: 1px solid var(--divider-color); }
  .bt.pri { background: var(--primary-color); color: var(--text-primary-color, #fff); }
  .bt.pri[disabled] { opacity: .45; }
  .bt.larga, select.larga { width: 100%; justify-content: center; }
  .bt.mini { min-height: 30px; padding: 0 12px; font-size: 13px; }
  .faixas { padding: 8px 12px 0; display: grid; gap: 6px; } .faixas > * { margin: 0; }
  .ed-msg { padding: 20px; overflow: auto; } section.etapa.ed-msg { margin: 20px; }
  .corpo { display: grid; grid-template-columns: minmax(0, 1fr) var(--insp, 360px); min-height: 0; position: relative; }
  .corpo.fechado { grid-template-columns: minmax(0, 1fr) 0; } .corpo.fechado .insp { display: none; }
  .trab { position: relative; display: grid; grid-template-rows: minmax(0, 1fr) auto; min-height: 0; min-width: 0; background: #0b0b0b; color: #e6e6e6; }
  .palco-w { position: relative; container-type: size; min-height: 0; min-width: 0; }
  .palco-rol.com-zoom .p4 { cursor: grab; } .palco-rol.com-zoom.pan, .palco-rol.com-zoom.pan .p4 { cursor: grabbing; user-select: none; }
  .palco-rol { position: absolute; inset: 0; overflow: auto; display: flex; padding: 58px 20px 20px; box-sizing: border-box; scrollbar-width: thin; }
  .palco { margin: auto; flex: none; width: calc(min(100cqw - 40px, (100cqh - 78px) * var(--r, 2)) * var(--z, 1)); }
  .palco .p4 { margin: 0; width: 100%; border-radius: 6px; box-shadow: 0 0 0 1px rgba(255,255,255,.07); }
  .fl { position: absolute; z-index: 6; display: flex; align-items: center; gap: 4px; padding: 4px; background: rgba(28,28,28,.92); border: 1px solid rgba(255,255,255,.12);
          border-radius: 12px; box-shadow: 0 4px 16px rgba(0,0,0,.45); color: #eee; }
  .fl .bt { height: 32px; min-height: 32px; border: 0; padding: 0 12px; }
  .fl .ib { width: 32px; height: 32px; border-radius: 8px; }
  .fl.ferr { top: 10px; left: 10px; } .fl.zoomb { bottom: 10px; right: 10px; } .fl.abre-insp { top: 10px; right: 10px; width: 40px; height: 40px; padding: 0; border-radius: 10px; }
  .zoom-v { min-width: 44px; text-align: center; font-size: 12px; opacity: .75; font-variant-numeric: tabular-nums; }
  .fl.ferr .menu { position: absolute; top: calc(100% + 6px); left: 0; }
  .status { display: flex; align-items: center; gap: 18px; min-height: 34px; padding: 0 14px; border-top: 1px solid rgba(255,255,255,.08); background: #141414;
            color: #a8a8a8; font-size: 12px; white-space: nowrap; overflow: hidden; }
  .status b { color: #eee; font-weight: 500; } .status > span:first-child, .status .dica-s { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .status .leg { display: flex; gap: 14px; margin: 0 0 0 auto; flex-wrap: nowrap; flex: none; }
  .status .leg span::before { content: ""; display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; background: var(--c); border: var(--b, 0); box-sizing: border-box; }
  .insp { position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; min-width: 0; border-left: 1px solid var(--divider-color); background: var(--card-background-color); }
  .insp .lado-borda { left: -6px; width: 12px; z-index: 3; }
  .itabs { display: flex; align-items: center; gap: 2px; padding: 6px 6px 0 10px; border-bottom: 1px solid var(--divider-color); }
  .itab { height: 38px; padding: 0 12px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--secondary-text-color); font-weight: 500; font-size: 14px; line-height: 38px; cursor: pointer; }
  .itab.on { color: var(--primary-text-color); border-bottom-color: var(--primary-color); } .itab[disabled] { cursor: default; opacity: .5; }
  span.itab { cursor: default; }
  .itabs .ib { margin-left: auto; width: 32px; height: 32px; color: var(--secondary-text-color); }
  .irol { overflow: auto; min-height: 0; scrollbar-width: thin; }
  /* o quadro de propriedades vira seções separadas por linhas, sem caixa dentro de caixa */
  .insp .lado { background: none; border: 0; border-radius: 0; padding: 4px 14px 24px; }
  .insp .lado > .g, .insp .lado > details.g { margin: 0 -14px; padding: 12px 14px; border-top: 1px solid var(--divider-color); }
  .insp .lado > .g > span:first-child { font-weight: 500; font-size: var(--co-f-rotulo); line-height: 1.2; letter-spacing: .06em; text-transform: uppercase; margin-bottom: 8px; }
  .insp .lado > .bts { margin: 0 -14px; padding: 14px 14px 0; border-top: 1px solid var(--divider-color); }
  .insp .lado > .nome-luz, .insp .lado > h3 { margin-top: 10px; }
  .insp .lado > .sub-t, .insp .lado > small.sub-t { margin-bottom: 12px; }
  .insp .lado.itens > h3 { margin-top: 4px; }
  .busca-it, .busca-img { width: 100%; box-sizing: border-box; min-height: 36px; margin: 10px 0 8px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--divider-color);
                          background: rgba(127,127,127,.06); color: inherit; font: inherit; }
  .busca-img { width: 220px; margin: 0; }
  .sec { border-top: 1px solid var(--divider-color); padding: 12px 14px 14px; margin: 0; }
  .irol > .sec:first-child, .irol > .prev + .sec { border-top: 0; }
  .sec h4 { display: flex; align-items: center; justify-content: space-between; margin: 0 0 10px; font-weight: 500; font-size: var(--co-f-rotulo); line-height: 1.2; letter-spacing: .06em; text-transform: uppercase; color: var(--secondary-text-color); }
  details.sec > summary { cursor: pointer; font-weight: 500; font-size: var(--co-f-rotulo); line-height: 1.2; letter-spacing: .06em; text-transform: uppercase; color: var(--secondary-text-color); }
  details.sec[open] > summary { margin-bottom: 10px; }
  .sec .nota, .sec .dica { margin: 0 0 8px; } .dica { font-size: 12.5px; color: var(--secondary-text-color); line-height: 1.45; margin: 8px 0 0; }
  .kv { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 12px; font-size: 13px; margin: 0; }
  .kv dt { color: var(--secondary-text-color); } .kv dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tag { padding: 2px 8px; border-radius: 999px; font-weight: 500; font-size: 12px; line-height: 1.4; letter-spacing: 0; text-transform: none; }
  .tag.ok { background: rgba(102,187,106,.18); color: var(--co-ok-texto); }
  .bts1 { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; justify-content: center; }
  .sec .bts1 { justify-content: flex-start; }
  /* etapa 1 */
  .corpo.cheio { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }
  .onb { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 40px; align-items: center; max-width: 980px; width: 100%; }
  .onb h1 { font-size: 30px; font-weight: 600; margin: 0 0 8px; letter-spacing: -.01em; line-height: 1.2; }
  .onb-a > p { color: var(--secondary-text-color); margin: 0 0 22px; font-size: 15px; line-height: 1.45; }
  .onb .onb-solta { width: 100%; border: 1.5px dashed rgba(79,195,247,.55); border-radius: 16px; background: rgba(3,155,229,.06); color: inherit; }
  .onb .onb-solta span { color: var(--secondary-text-color); }
  .onb-a > p.onb-alt { margin: 16px 0 0; font-size: 13.5px; }
  .lnk { border: 0; background: none; padding: 0; color: var(--primary-color); font: inherit; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
  .lnk:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 4px; }
  .onb-trilha { list-style: none; margin: 0; padding: 0; display: grid; gap: 18px; }
  .onb-trilha li { display: grid; grid-template-columns: 34px 1fr; gap: 12px; align-items: center; }
  .onb-trilha i { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-weight: 600; background: rgba(127,127,127,.16); }
  .onb-trilha li.agora i { background: var(--primary-color); color: #fff; }
  .onb-trilha b { display: block; font-weight: 500; } .onb-trilha small { color: var(--secondary-text-color); font-size: 13px; }
  @media (max-width: 700px) { .onb { grid-template-columns: 1fr; gap: 24px; } .onb h1 { font-size: 24px; } }
  .centro1 { position: absolute; inset: 0; display: grid; place-items: center; align-content: safe center; gap: 16px; padding: 24px; overflow: auto; }
  .centro1 .previa { width: min(100%, (100cqh - 220px) * 2); margin: 0; border-radius: 6px; box-shadow: 0 0 0 1px rgba(255,255,255,.07); }
  .cartao1 { display: grid; justify-items: center; gap: 4px; padding: 14px 22px; border-radius: 14px; background: rgba(28,28,28,.92); border: 1px solid rgba(255,255,255,.12); text-align: center; color: #eee; }
  .cartao1 b { font-size: 17px; font-weight: 500; } .cartao1 small { color: #a8a8a8; font-size: 12.5px; }
  .ok { display: inline-flex; align-items: center; gap: 6px; color: var(--co-robo-claro); font-size: 13px; --mdc-icon-size: 18px; }
  .cartao1 .bt.neu, .fl .bt.neu { color: var(--primary-color); border-color: rgba(255,255,255,.18); }
  .solta.grande { width: min(560px, 100%); box-sizing: border-box; padding: 40px 24px; justify-items: center; --mdc-icon-size: 40px; color: #ddd; border-color: rgba(255,255,255,.2); }
  .solta.grande ha-icon { color: var(--primary-color); } .solta.grande span { color: #a8a8a8; }
  .solta-area.sobre { outline: 2px dashed var(--primary-color); outline-offset: -8px; }
  /* etapa 2 */
  .tabw { overflow: auto; min-height: 0; padding: 14px 18px 24px; scrollbar-width: thin; }
  .tb { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; } .tb .esp { flex: 1; }
  .bib-acoes { display: flex; justify-content: flex-end; margin: -4px 0 8px; } .bib-acoes .bt { white-space: nowrap; } .bib-acoes .bt[hidden] { display: none; }
  .chipf .n { font-size: var(--co-f-legenda, 12px); font-weight: 500; opacity: .75; margin-left: 2px; }
  .chipf { height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--divider-color); background: none; color: var(--secondary-text-color); font-size: 13px; line-height: 1; cursor: pointer; }
  .chipf.on { background: rgba(3,169,244,.18); color: var(--primary-text-color); border-color: transparent; } .chipf b { color: var(--primary-text-color); font-weight: 500; margin-left: 6px; }
  .corpo.imgs .trab { background: var(--primary-background-color); color: var(--primary-text-color); }
  .tabw .aviso { color: var(--primary-text-color); } .tabw .nota { color: var(--secondary-text-color); }
  .busca-limpar[hidden], .busca-vazia[hidden] { display: none !important; }
  .lado.itens > .it[hidden], .lado.itens > .grp[hidden] { display: none !important; }
  .busca-limpar { flex: none; width: 32px; height: 32px; margin: -6px -6px -6px 0; }
  .prev { position: relative; display: block; box-sizing: border-box; width: calc(100% - 28px); margin: 14px; padding: 0; border: 1px solid var(--divider-color); border-radius: 8px; overflow: hidden; background: #000; cursor: zoom-in; }
  .prev img { width: 100%; display: block; } .prev span { position: absolute; right: 6px; bottom: 6px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: rgba(0,0,0,.6); color: #fff; --mdc-icon-size: 16px; }
  .abas-sel { display: none; }
  .palco { container-type: inline-size; --mk: clamp(13px, 2.3cqw, 24px); }
  .ab-mk { touch-action: none; position: absolute; transform: translate(-50%, -50%); width: 30px; height: 30px; padding: 0; display: grid; place-items: center; border: 1.5px solid transparent; border-radius: 50%; background: none; color: #fff; cursor: pointer; --mdc-icon-size: 18px; filter: drop-shadow(0 1px 3px rgba(0, 0, 0, .8)); }
  .junto { visibility: hidden; } .ab-mk.sel, .mk.sel { z-index: 26; } .mk-grupo { position: absolute; z-index: 25; transform: translate(-50%, -50%); width: 32px; height: 32px; padding: 0; border: 2px solid #fff; border-radius: 50%; background: #1f2933; color: #fff; font-family: inherit; font-size: 13px; font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums; cursor: pointer; box-shadow: 0 1px 4px rgba(0,0,0,.6); } .mk-grupo:focus-visible { outline: 3px solid #ffd27a; outline-offset: 2px; }
  .ab-mk.fantasma { border: 1.5px dashed rgba(255,255,255,.45); } .ab-mk.fantasma ha-icon { opacity: .5; } .ab-mk.sel { border-color: var(--primary-color); }
  .palco .mk { width: var(--mk); height: var(--mk); margin: calc(var(--mk) / -2) 0 0 calc(var(--mk) / -2); display: grid; place-items: center; color: #fff; box-sizing: border-box; border-width: 1.5px; }
  .palco .mk ha-icon { --mdc-icon-size: calc(var(--mk) * .62); pointer-events: none; }
  .palco .mk::before { content: ""; position: absolute; inset: -8px; border-radius: 50%; }
  .vers { position: relative; display: grid; gap: 0; margin-top: 8px; font-variant-numeric: tabular-nums; }
  .vers::before { content: ""; position: absolute; left: 6px; top: 18px; bottom: 18px; width: 2px; background: var(--divider-color); }
  .ver-l { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0 10px 24px !important; border: 0 !important; border-bottom: 1px solid rgba(127,127,127,.12) !important; border-radius: 0 !important; background: none !important; }
  .ver-l::before { content: ""; position: absolute; left: 1px; top: 50%; width: 8px; height: 8px; margin-top: -6px; border-radius: 50%; border: 2px solid #777; background: var(--card-background-color); }
  .ver-l.atual::before { background: var(--co-ok-forte); border-color: var(--co-ok-forte); }
  .ver-l b { font-weight: 500; } .ver-l small { display: block; color: var(--secondary-text-color); font-size: 12px; }
  .ver-l .bt { min-height: 32px; font-size: 13px; } .ver-l .ver-b { display: flex; align-items: center; gap: 4px; flex: none; }
  .insp .cab { display: flex; align-items: center; gap: 10px; margin: 10px 0 12px; }
  .insp .cab .av { display: grid; place-items: center; width: 38px; height: 38px; flex: none; border-radius: 10px; background: rgba(3,169,244,.16); color: var(--primary-color); --mdc-icon-size: 20px; }
  .insp .cab .nm { flex: 1; min-width: 0; } .insp .cab .nome-luz, .insp .cab h3 { margin: 0 0 0 -8px; }
  .insp .cab .sub-t { margin: 0 !important; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mais-w { position: relative; flex: none; } .menu.mais { position: absolute; right: 0; top: calc(100% + 4px); left: auto; z-index: 8; width: 250px; }
  .mi.perigo b, .mi.perigo ha-icon { color: var(--co-erro-texto); }
  .insp .cab .av.rb { background: rgba(46,125,50,.2); color: var(--co-ok-texto); }
  .ok-box { display: flex; gap: 10px; align-items: center; padding: 10px; border-radius: 10px; background: rgba(102,187,106,.08); border: 1px solid rgba(102,187,106,.25); --mdc-icon-size: 22px; }
  .ok-box ha-icon { color: var(--co-ok-texto); flex: none; } .ok-box b { display: block; font-size: 13.5px; font-weight: 500; } .ok-box small { font-size: 12px; color: var(--secondary-text-color); }
  .ok-box.am { background: rgba(255,167,38,.08); border-color: rgba(255,167,38,.3); } .ok-box.am ha-icon { color: var(--co-aviso-texto); }
  .tag.am { background: rgba(255,167,38,.18); color: var(--co-aviso-texto); }
  .bts2 { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; } .bts2 .bt { min-height: 32px; font-size: 13px; --mdc-icon-size: 16px; }
  .lnk { margin: 10px 0 0; font-size: 12.5px; color: var(--secondary-text-color); }
  .link { border: 0; background: none; padding: 0; color: var(--primary-color); font: inherit; cursor: pointer; text-transform: none; letter-spacing: 0; }
  .g > span .link { font-size: 12.5px; float: right; }
  .rb-salas { display: grid; gap: 0; } .rb-salas label.cm { display: grid; grid-template-columns: minmax(0, 1fr) auto 64px; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid rgba(127,127,127,.12); }
  .rb-salas label.cm span { font-size: 13.5px; color: var(--primary-text-color); margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rb-salas label.cm small { color: var(--secondary-text-color); font-size: 12px; } .rb-salas input { min-height: 30px; text-align: center; }
  .rb-salas label.cm.aviso span { color: var(--co-aviso-texto); } .aviso-t { color: var(--co-aviso-texto) !important; margin-top: 8px; }
  .passos { display: grid; gap: 4px; margin-top: 8px; }
  .pas { display: flex; gap: 10px; padding: 8px 0; } .pas > i { flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 600; font-style: normal; border: 1.5px solid var(--divider-color); color: var(--secondary-text-color); --mdc-icon-size: 15px; }
  .pas > div { flex: 1; min-width: 0; } .pas b { display: block; font-size: 13.5px; font-weight: 500; } .pas b small { color: var(--secondary-text-color); font-weight: 400; } .pas > div > small { display: block; font-size: 12px; color: var(--secondary-text-color); }
  .pas.ok > i { background: var(--co-robo); border-color: transparent; color: #fff; }
  .pas.at { background: rgba(171,71,188,.08); border-radius: 10px; padding: 8px; margin: 0 -8px; } .pas.at > i { background: #ab47bc; border-color: transparent; color: #fff; }
  .pas .xy { display: flex; gap: 8px; margin-top: 6px; } .pas .xy label { flex: 1; display: flex; align-items: center; gap: 6px; } .pas .xy small { color: var(--secondary-text-color); font-size: 12px; } .pas .xy input { min-height: 30px; }
  .pas .pbt { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .robo-ed details.rb-reserva { margin-top: 12px; } .robo-ed details > summary { cursor: pointer; }
  .insp .lado > details.g > summary { font-size: var(--co-f-rotulo); font-weight: 500; letter-spacing: .06em; text-transform: uppercase; color: var(--secondary-text-color); }
  .insp .lado > details.g[open] > summary { margin-bottom: 10px; }
  .insp .cab .nome-luz { border-color: transparent; background: transparent; } .insp .cab .nome-luz:hover, .insp .cab .nome-luz:focus { border-color: var(--divider-color); }
  .opcs { display: grid; gap: 6px; } .opc { display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 10px; border-radius: 10px; border: 1px solid var(--divider-color); background: none; color: inherit; text-align: left; cursor: pointer; font: inherit; --mdc-icon-size: 20px; }
  .opc ha-icon { color: var(--secondary-text-color); margin-top: 1px; } .opc b { display: block; font-weight: 500; font-size: 14px; } .opc small { display: block; color: var(--secondary-text-color); font-size: 12px; }
  .opc.on { border-color: var(--primary-color); background: rgba(3,169,244,.1); } .opc.on ha-icon { color: var(--primary-color); } .opc[disabled] { opacity: .5; cursor: default; }
  @media (max-width: 1100px) { .status .dica-s { display: none; } .casa { display: none; } }
  @media (max-width: 600px) {
    .top { gap: 2px; padding-right: 6px; } .top .abas { display: none; } .abas-sel { display: block; flex: none; width: auto; max-width: 160px; min-height: 34px; margin-left: 2px; border-radius: 999px; padding: 0 10px; background: rgba(3,169,244,.16); border-color: transparent; color: inherit; font-weight: 500; }
    .top .ib { width: 32px; height: 32px; } .top .estado { margin: 0 2px; } .fl.zoomb .zoom-v { display: none; }
    .palco-rol { padding: 54px 8px 8px; } .palco { width: calc(min(100cqw - 16px, (100cqh - 62px) * var(--r, 2)) * var(--z, 1)); }
  }
  @media (max-width: 900px) {
    .top .aba:not(.on) span, .top .estado span, .top .bt span { display: none; }
    .top .aba { padding: 0 6px; } .top .aba.on { padding-right: 12px; } .top .bt { width: 34px; padding: 0; justify-content: center; } .top .sep { display: none; }
    .corpo { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1.25fr) minmax(0, 1fr); } .corpo.fechado { grid-template-rows: minmax(0, 1fr) 0; }
    .insp { border-left: 0; border-top: 1px solid var(--divider-color); } .insp .lado-borda { display: none; }
    .status .leg { display: none; } .busca-img { width: 100%; order: 9; }
  }
  /* celular deitado (pouca altura): painel ao lado, como no tablet; embaixo ele deixava a planta minúscula */
  @media (max-height: 500px) and (orientation: landscape) {
    .corpo { grid-template-columns: minmax(0, 1fr) min(300px, 42vw); grid-template-rows: minmax(0, 1fr); }
    .corpo.fechado { grid-template-columns: minmax(0, 1fr) 0; grid-template-rows: minmax(0, 1fr); }
    .insp { border-top: 0; border-left: 1px solid var(--divider-color); }
    .status { display: none; }
  }

  /* PX-CSS:INICIO — gerado de layout/projeto/editor.css (protótipo aprovado) por gera_px.py */
.insp .cab { display: flex; gap: 10px; align-items: center; padding: 14px 14px 10px; }
.insp .cab .av { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; background: rgba(3,169,244,.16); color: var(--primary-color); flex: none; }
.insp .cab .nm { flex: 1; min-width: 0; }
.insp .cab input { width: 100%; font: 500 16px/1.2 Roboto, sans-serif; color: var(--primary-text-color); background: none; border: 1px solid transparent; border-radius: 8px; padding: 4px 6px; margin-left: -6px; }
.insp .cab small { display: block; color: var(--secondary-text-color); font-size: 12px; }
.insp .sec { border-top: 1px solid var(--divider-color); padding: 12px 14px 14px; }
.insp .sec h4 { display: flex; align-items: center; justify-content: space-between; margin: 0 0 10px; font: 500 11.5px/1 Roboto, sans-serif; letter-spacing: .06em; text-transform: uppercase; color: var(--secondary-text-color); }
.insp .sec h4 a { text-transform: none; letter-spacing: 0; font-size: 12.5px; color: var(--primary-color); font-weight: 400; }
.insp .sec.fech h4 { margin: 0; } .insp .sec.fech h4 span.v { text-transform: none; letter-spacing: 0; color: var(--primary-text-color); font-size: 13px; font-weight: 400; }
.insp .campo { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 10px; border: 1px solid var(--divider-color); border-radius: 8px; background: rgba(255,255,255,.03); min-width: 0; }
.insp .campo span { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .insp .campo ha-icon { color: var(--secondary-text-color); }
.insp .lbl { font-size: 12px; color: var(--secondary-text-color); margin: 10px 0 6px; }
.insp .chk { display: flex; gap: 8px; align-items: center; margin-top: 10px; font-size: 13px; }
.insp .chk i { width: 16px; height: 16px; border: 1.5px solid #888; border-radius: 4px; }
.insp .seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; border: 1px solid var(--divider-color); border-radius: 8px; overflow: hidden; }
.insp .seg button { height: 34px; border: 0; border-left: 1px solid var(--divider-color); background: none; color: var(--primary-text-color); font-size: 13px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; }
.insp .seg button:first-child { border-left: 0; } .insp .seg button.on { background: rgba(3,169,244,.18); color: var(--primary-color); font-weight: 500; }
.insp .seg ha-icon { --mdc-icon-size: 16px; }
.insp .mini { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
/* biblioteca de imagens (13/12/2026): grade de miniaturas; o uso de cada uma logo abaixo do nome */
.bib-dica { margin: 4px 0 12px; }
.bib { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 10px; }
.bib-c[hidden] { display: none; }
.bib-c { display: grid; padding: 0; border: 1px solid var(--divider-color); border-radius: var(--co-r-bloco); overflow: hidden; background: var(--card-background-color); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.bib-c:hover { border-color: var(--secondary-text-color); }
.bib-c:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
.bib-c.on { border-color: var(--primary-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
.bib-c.mudo img { opacity: .55; }
.bib-c.quebrada { border-style: dashed; }
.bib-c img { width: 100%; aspect-ratio: 2 / 1; object-fit: cover; display: block; background: #000; }
.bib-n { display: grid; gap: 2px; padding: 6px 8px 8px; min-width: 0; }
.bib-n b { font-weight: 500; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bib-n small { font-size: 12px; color: var(--primary-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bib-n small.nao { color: var(--secondary-text-color); }
.selo.rgb { background: var(--co-info, var(--primary-color)); vertical-align: 1px; }
.bib-uso { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 8px 10px; border: 1px solid var(--divider-color); border-radius: var(--co-r-campo); background: none; color: var(--primary-text-color); font: inherit; text-align: left; cursor: pointer; }
.bib-uso:hover { border-color: var(--primary-color); }
.bib-uso:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
.bib-uso span { display: grid; gap: 2px; min-width: 0; } .bib-uso b { font-weight: 500; font-size: 14px; overflow-wrap: anywhere; }
.bib-uso small { font-size: 12px; color: var(--secondary-text-color); }
.bib-uso ha-icon { --mdc-icon-size: 20px; color: var(--secondary-text-color); }
@media (max-width: 600px) { .bib { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; } }
.insp .th { position: relative; display: grid; align-content: start; border-radius: 6px; overflow: hidden; border: 1px solid var(--divider-color); background: #000; }
.insp .th img { width: 100%; aspect-ratio: 2 / 1; height: auto; object-fit: cover; display: block; }
.insp .th.on { border: 2px solid var(--primary-color); }
.insp .th[hidden] { display: none; }
@media (min-width: 601px) and (min-height: 501px) { .palco.com-faixa { width: calc(min(100cqw - 40px, (100cqh - 78px - 40px) * var(--r, 2)) * var(--z, 1)); } } /* 40 = faixa (34) + espaço (6) */
/* tela baixa (celular deitado): a faixa sobe para a linha das ferramentas, à direita delas; a planta fica do tamanho cheio */
.faixa-prev.fp-alto { display: none; }
@media (min-width: 601px) and (max-height: 500px) { .palco > .faixa-prev { display: none; }
  .palco-w > .faixa-prev.fp-alto { display: flex; position: absolute; z-index: 5; top: 18px; right: 10px; max-width: calc(100% - 250px); justify-content: safe flex-end; margin: 0; }
  .faixa-prev.fp-alto .fp-ref .fp-t { display: none; } .faixa-prev.fp-alto .fp-ref { padding: 0 7px; } } /* celular: a planta já rola na altura */
.faixa-prev { display: flex; justify-content: space-between; align-items: center; gap: 8px; height: 34px; margin: 0 0 6px; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.faixa-prev.ilha { justify-content: center; }
.faixa-prev .fp-g { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; flex: none; }
@media (max-width: 600px) { .faixa-prev { height: auto; min-height: 34px; flex-wrap: wrap; overflow: visible; } .faixa-prev .fp-g { flex-wrap: wrap; flex: 0 1 auto; min-width: 0; } } /* celular em pé: a planta já rola na altura; a faixa quebra a linha */
.faixa-prev .fp-ref, .faixa-prev .fp-med { display: inline-flex; align-items: center; gap: 4px; height: 28px; box-sizing: border-box; padding: 0 10px; border-radius: 999px; font-size: 12px; white-space: nowrap; --mdc-icon-size: 16px; }
.faixa-prev .fp-ref { color: var(--secondary-text-color); border: 1px dashed var(--divider-color); opacity: .7; background: none; font: inherit; font-size: 12px; }
.faixa-prev button.fp-ref { cursor: pointer; } .faixa-prev button.fp-ref:hover, .faixa-prev button.fp-ref.sel { opacity: 1; } .faixa-prev .fp-ref.sel { outline: 3px solid #ffd27a; outline-offset: 2px; }
.faixa-prev .fp-med { color: var(--primary-text-color); background: rgba(255,255,255,.06); border: 1px solid var(--divider-color); cursor: pointer; font: inherit; font-size: 12px; }
.faixa-prev .fp-med ha-icon { color: var(--co-luz); }
.faixa-prev .fp-med.sel { outline: 3px solid #ffd27a; outline-offset: 2px; }
.faixa-prev .fp-med.pisca { animation: co-novo 1.1s ease-out infinite; }
@media (prefers-reduced-motion: reduce) { .faixa-prev .fp-med.pisca { animation: none; box-shadow: 0 0 0 4px var(--primary-color); } }
.insp .grp.grp-excl.destaque { background: color-mix(in srgb, var(--primary-color) 18%, transparent); transition: background .3s; }
.insp .esc-l { list-style: none; margin: 0 0 10px; padding: 0; display: grid; gap: 4px; }
.insp .esc-l li { border: 1px solid var(--divider-color); border-radius: 8px; font-size: 13px; }
.insp .esc-r { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 4px 0 10px; }
.insp .esc-l { grid-template-columns: minmax(0, 1fr); } .insp .esc-l li { min-width: 0; }
.insp .esc-c { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; padding: 0 10px 10px; } .insp .esc-c .sub-t { white-space: normal; overflow-wrap: anywhere; } .insp small.esc-c { display: block; color: var(--secondary-text-color); font-size: 12px; }
.insp .esc-c .falta { margin: 0; }
.insp .esc-cor { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; align-items: center; font-size: 12px; color: var(--secondary-text-color); }
.insp .esc-cor select { min-height: 36px; }
.insp .esc-l b { white-space: nowrap; font-weight: 500; color: var(--primary-color); }
.insp .esc-l span:not(.selo) { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.insp .esc-l small { color: var(--secondary-text-color); font-size: 12px; white-space: nowrap; }
.insp .esc-l .x { flex: none; width: 40px; height: 40px; display: grid; place-items: center; border: 0; background: none; color: var(--secondary-text-color); cursor: pointer; border-radius: 8px; padding: 0; }
.insp .esc-l .x:hover { color: var(--primary-text-color); background: rgba(127,127,127,.12); }
.insp .esc-l .x ha-icon { --mdc-icon-size: 18px; }
.insp .th.on::after { content: attr(data-n); position: absolute; top: 3px; right: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--primary-color); color: #fff; font-size: 11px; display: grid; place-items: center; }
.insp .th span { padding: 3px 5px 4px; font-size: 12px; line-height: 1.3; color: var(--primary-text-color); background: var(--card-background-color); white-space: normal; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: calc(2 * 1.3em + 7px); } /* nome em até 2 linhas, embaixo da imagem */
.insp .busca-th-c { margin: 0 0 8px; height: 40px; } .insp .busca-th-c input { flex: 1; background: none; border: 0; color: inherit; font: inherit; outline: 0; min-width: 0; min-height: 0; margin: 0; padding: 0; width: auto; } .insp .busca-th-c:focus-within { border-color: var(--primary-color); }
.insp .dica { font-size: 12px; color: var(--secondary-text-color); margin-top: 8px; }
.insp .busca { margin: 12px 14px 6px; }
.insp .grp { padding: 12px 14px 4px; font: 500 11.5px/1 Roboto, sans-serif; letter-spacing: .06em; text-transform: uppercase; color: var(--secondary-text-color); display: flex; justify-content: space-between; }
.insp .it { display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box; min-height: 38px; padding: 4px 14px; border: 0; background: none; text-align: left; }
.insp .it.it-exc { padding-right: 6px; } .insp .it .mais-w { flex: none; margin-left: auto; }
.insp .it.on { background: rgba(3,169,244,.14); box-shadow: inset 3px 0 0 var(--primary-color); }
.insp .it ha-icon { color: var(--secondary-text-color); flex: none; } .insp .it span { flex: 1; min-width: 0; overflow-wrap: anywhere; line-height: 1.25; } /* nome longo quebra em mais linhas */
.insp .it small { color: var(--secondary-text-color); font-size: 12px; flex: none; max-width: 45%; text-align: right; overflow-wrap: anywhere; }
.insp .it .menu .mi small { max-width: none; text-align: left; overflow-wrap: normal; } /* menu dentro da linha: não herda o texto à direita da lista */
.insp button.th { padding: 0; cursor: pointer; color: #fff; font: inherit; text-align: left; }
.insp .th em { display: none; }
.insp .th.rgb::before { content: "RGB"; position: absolute; top: 3px; left: 3px; padding: 0 5px; border-radius: 8px; background: var(--co-info, var(--primary-color)); color: #fff; font-size: 12px; font-weight: 500; line-height: 16px; }
.insp .it { color: var(--primary-text-color); cursor: pointer; font: inherit; border-radius: 0; }
.insp .it.on small, .insp .it:hover { background-color: rgba(255,255,255,.03); }
.insp .lado { padding: 0 !important; }
.insp .lado > .g, .insp .lado > h3, .insp .lado > .sub-t, .insp .lado > .bts, .insp .lado > p, .insp .lado > details.g { margin-left: 14px; margin-right: 14px; }
.insp .lado > details.mais-ap > summary { min-height: 36px; display: flex; align-items: center; gap: 8px; } .insp .lado > details.mais-ap > summary small { text-transform: none; letter-spacing: 0; font-weight: 400; font-size: 12px; }
.insp .lado > details.mais-ap > .g { margin: 12px 0 0; padding: 12px 0 0; border-top: 1px solid var(--divider-color); }
.insp .lado > details.mais-ap > .g > span:first-child { font-weight: 500; font-size: var(--co-f-rotulo); line-height: 1.2; letter-spacing: .06em; text-transform: uppercase; margin-bottom: 8px; }
.insp .sec .g { margin-top: 10px; } .insp .sec .sub { margin-top: 6px; }
.insp .sec .linha { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.fl .sep { width: 1px; height: 24px; background: var(--divider-color); flex: none; }
.mk.clima { background: rgba(0,150,136,.95) !important; } /* ar-condicionado: não usar a classe "ar" (é das áreas) */

/* campo de entidade com o desenho do .campo do protótipo (ícone · entidade · seta); a busca continua a mesma */
.insp .sec .lig-c { display: block; } .insp .sec .lig-c > span { display: block; font-size: 12px; color: var(--secondary-text-color); margin: 10px 0 6px; }
.insp .sec > .lig-c:nth-child(2) > span { display: none; }
.insp .sec .pick-i { position: absolute; left: 10px; top: 11px; color: var(--secondary-text-color); pointer-events: none; z-index: 1; }
.insp .sec .pick::after { content: ""; position: absolute; right: 14px; top: 16px; width: 7px; height: 7px; border-right: 1.5px solid var(--secondary-text-color); border-bottom: 1.5px solid var(--secondary-text-color); transform: rotate(45deg); pointer-events: none; }
.insp .sec .pick input { height: 40px; min-height: 40px; padding: 0 30px 0 36px; border-radius: 8px; background: rgba(255,255,255,.03); font-size: 14px; }
.insp .sec .lig-c > small:not(.erro) { display: none; }
/* aba Imagens como a tabela do protótipo (.tab): linhas baixas, grupos sem caixa, miniatura 72×36 */
.tabw .tb .busca-c { height: 34px; width: 200px; } .tabw .tb .busca-c input { flex: 1; background: none; border: 0; color: inherit; font: inherit; outline: 0; min-width: 0; min-height: 0; margin: 0; padding: 0; width: auto; }
.insp .bts2 { display: flex; gap: 8px; margin-top: 10px; } .insp .bts2 .bt { height: 32px; font-size: 13px; } .insp .bts2 .bt.sim { background: rgba(219,68,55,.2); }
.insp .prev { margin: 14px; border-radius: 8px; overflow: hidden; border: 1px solid var(--divider-color); display: block; padding: 0; }
.insp .prev img { width: 100%; display: block; }
.tabw .campo { display: flex; align-items: center; gap: 8px; padding: 0 10px; border: 1px solid var(--divider-color); border-radius: 8px; background: rgba(255,255,255,.03); } .tabw .campo ha-icon { color: var(--secondary-text-color); }
.insp .bts2 .bt { background: none; border: 1px solid var(--divider-color); color: var(--primary-text-color); font-weight: 400; }
.insp .tag { text-transform: none; letter-spacing: 0; font-size: 12px; padding: 2px 8px; border-radius: 999px; font-weight: 500; }
.insp .tag.ok { background: rgba(102,187,106,.18); color: var(--co-ok-texto); } .insp .tag.am { background: rgba(255,167,38,.18); color: var(--co-aviso-texto); }
.insp .ok-box { display: flex; gap: 10px; align-items: center; padding: 10px; border-radius: 10px; background: rgba(102,187,106,.08); border: 1px solid rgba(102,187,106,.25); }
.insp .ok-box ha-icon { color: var(--co-ok-texto); } .insp .ok-box b { display: block; font-size: 13.5px; font-weight: 500; } .insp .ok-box small { font-size: 12px; color: var(--secondary-text-color); }
.insp .bts2 { display: flex; gap: 8px; margin-top: 10px; } .insp .bts2 .bt { height: 32px; font-size: 13px; }
.insp .lnk { margin-top: 10px; font-size: 12.5px; color: var(--secondary-text-color); } .insp .lnk a { color: var(--primary-color); }
.insp .cm { display: flex; justify-content: space-between; padding: 7px 0; font-size: 13.5px; font-variant-numeric: tabular-nums; border-bottom: 1px solid rgba(255,255,255,.05); } .insp .cm small { color: var(--secondary-text-color); }
.insp .cm.aviso small { color: var(--co-aviso-texto); }
.insp .pas { display: flex; gap: 10px; padding: 8px 0; } .insp .pas > i { flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font: 600 12px Roboto; font-style: normal; border: 1.5px solid var(--divider-color); color: var(--secondary-text-color); }
.insp .pas.ok > i { background: var(--co-robo); border-color: transparent; color: #fff; } .insp .pas.ok > i ha-icon { --mdc-icon-size: 15px; }
.insp .pas.at > i { background: #ab47bc; border-color: transparent; color: #fff; } .insp .pas b { display: block; font-size: 13.5px; font-weight: 500; } .insp .pas small { font-size: 12px; color: var(--secondary-text-color); }
.insp .pas .pbt { margin-top: 6px; } .insp .pas .pbt .bt { height: 30px; font-size: 12.5px; }
.insp .pas.at { background: rgba(171,71,188,.08); border-radius: 10px; padding: 8px; margin: 0 -8px; }
.insp .robo-ed select[data-c="entidade"] { width: 100%; height: 40px; border-radius: 8px; border: 1px solid var(--divider-color); background: rgba(255,255,255,.03); color: inherit; font: inherit; padding: 0 10px; }
.insp .ok-box.am { background: rgba(255,167,38,.08); border-color: rgba(255,167,38,.25); } .insp .ok-box.am ha-icon { color: var(--co-aviso-texto); }
.insp .lnk a { cursor: pointer; } .insp .sec h4 a { cursor: pointer; }
.insp .bts2 .bt.pri { background: var(--primary-color); border-color: transparent; color: #fff; font-weight: 500; }
.insp .so-cel { display: none; }
@media (max-width: 600px) { /* protótipo: planta em cima, painel como folha embaixo, zoom no alto */
  .corpo, .corpo.fechado { grid-template-rows: auto minmax(0, 1fr); }
  .trab { grid-template-rows: auto; } .status { display: none; }
  .centro1 { position: relative; inset: auto; padding: 16px 12px; } /* sem isso, a escolha do .sh3d ficava com 0 px de altura */
  .palco-w { container-type: inline-size; } .palco-rol { position: relative; inset: auto; padding: 52px 8px 10px; }
  .palco { width: calc((100cqw - 16px) * var(--z, 1)); }
  .fl.zoomb { bottom: auto; top: 10px; right: 10px; } .fl.zoomb .zoom-v { display: inline-grid; }
  .insp { border-top: 1px solid var(--divider-color); border-radius: 16px 16px 0 0; box-shadow: 0 -8px 24px rgba(0,0,0,.4); grid-template-rows: auto auto 1fr; }
  .insp .so-cel { display: block; } .insp .alca { width: 36px; height: 4px; border-radius: 2px; background: #555; margin: 8px auto 0; }
}
/* aba Imagens no celular em pé: a lista rola em cima e o painel da imagem escolhida fica embaixo, com altura própria
   (antes a lista ocupava tudo e o painel ficava com 0 px: tocar numa imagem não mostrava nada) */
@media (max-width: 600px) {
  .corpo.imgs, .corpo.imgs.fechado { grid-template-rows: minmax(0, 1fr) auto; }
  .corpo.imgs .trab { overflow: auto; min-height: 0; }
  .corpo.imgs .insp { max-height: 48vh; min-height: 120px; }
}
/* menus do olho e da legenda: presos ao quadro da planta, abrem logo abaixo da barra de ferramentas (antes iam para baixo
   do quadro, fora da tela); a altura máxima cabe na planta e o resto rola */
.palco-w > .menu-fl { --topo-menu: 60px; top: var(--topo-menu); box-sizing: border-box;
  min-width: min(294px, 100%); max-height: calc(100% - var(--topo-menu) - 10px); overflow-y: auto; overscroll-behavior: contain; }
/* toque (celular e tablet): botões da barra de cima e da planta com alvo de dedo; no celular estreito o estado sai
   (o Salvar aceso já diz que há mudança) para tudo caber sem cortar */
.nv .lig-c:has(> output) { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; } .nv output { font-size: 13px; font-variant-numeric: tabular-nums; }
.insp .nv .cab h3 { margin: 0; } .nv .g > span small { font-size: 12px; font-weight: 400; text-transform: none; letter-spacing: 0; }
.nv .g > :not(span):not(.sub-t):not(.br-t) + :not(.sub-t) { margin-top: 10px; } .nv .sub > .chk-l { margin-top: 6px; } .nv input[type=range] { padding: 0; margin-left: 0; margin-right: 0; accent-color: var(--primary-color); }
.br-b + .br-b, .br-b + .chk-l { margin-top: 10px; } .nv .sub-t + .lig-c { margin-top: 12px; }
.nv .mais-ap > summary { list-style: none; } .nv .mais-ap > summary::-webkit-details-marker { display: none; } .nv .mais-ap > summary::after { content: ""; flex: none; width: 7px; height: 7px; margin: 0 4px 0 auto; border: solid var(--secondary-text-color); border-width: 0 2px 2px 0; transform: translateY(-2px) rotate(45deg); } .nv .mais-ap[open] > summary::after { transform: translateY(2px) rotate(225deg); }
.br-n1 svg { display: block; width: 100%; height: auto; border-radius: 8px; } .nv .br-n2 { margin: 12px 0 4px; font-size: 14px; font-weight: 500; }
.nv .seg button, .nv .bt { font-family: inherit; font-size: var(--co-f-controle); font-weight: 500; } .nv select, .nv .txt, .nv .pick input { font-family: inherit; font-size: var(--co-f-corpo); }
.nv .sub-t, .nv .dica { line-height: 1.4; text-wrap: pretty; } .nv .cab .sub-t { line-height: 1.3; } .nv .cab h3 { text-wrap: balance; } .nv .g > .tt { font-size: 12px; color: var(--secondary-text-color); } .nv .g > .tt + .seg { margin-top: 4px !important; }
.nv .seg button.on, .nv .bt.sec:not(.perigo), .nv .mais-ap .g .mais-ap > summary, .nv .g > .mais-ap > summary { color: color-mix(in srgb, var(--primary-color) 62%, var(--primary-text-color)); }
.nv .bt.sec:not(.perigo) { border-color: color-mix(in srgb, var(--primary-color) 45%, var(--divider-color)); }
.cores-br > button { display: grid; place-items: center; padding: 0; border: 1px solid rgba(127,127,127,.45); border-radius: 50%; color: #1c1c1c; cursor: pointer; --mdc-icon-size: 18px; } .cores-br > button[aria-pressed=true] { outline: 2px solid var(--primary-text-color); outline-offset: 2px; }
@keyframes nv-entra { from { opacity: 0; transform: scale(.96); } } @keyframes nv-desce { from { opacity: 0; transform: translateY(-6px); } } @keyframes nv-some { from { opacity: 0; } }
.menu-aqui.entra { transform-origin: var(--de, 0 0); animation: nv-entra .14s cubic-bezier(.16,1,.3,1); } .br-ex:not([hidden]) { animation: nv-desce .18s cubic-bezier(.16,1,.3,1); }
.nv .mais-ap > summary::after { transition: transform .18s ease; } .cores-br > button, .nv .bt { transition: transform .1s ease; } .cores-br > button:active { transform: scale(.9); } .nv .bt:active { transform: scale(.98); }
@media (prefers-reduced-motion: reduce) { .menu-aqui.entra, .br-ex:not([hidden]) { animation-name: nv-some; } .nv .mais-ap > summary::after, .cores-br > button, .nv .bt { transition: none; } .cores-br > button:active, .nv .bt:active { transform: none; } }
@media (forced-colors: active) { .nv .seg button.on, .cores-br > button[aria-pressed=true] { outline: 2px solid Highlight; outline-offset: -2px; } .cores-br > * { forced-color-adjust: none; } }
.nv .nm h3 { overflow-wrap: anywhere; }
.insp .nv h4.bloco { display: flex; align-items: center; gap: 8px; margin: 10px 0 0; padding: 10px 14px; border-radius: 8px; background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); font-size: 14px; font-weight: 500; color: var(--primary-text-color); text-transform: none; letter-spacing: 0; --mdc-icon-size: 18px; }
.br-t { display: flex; align-items: center; justify-content: space-between; margin: -4px 0 4px; } .br-t > span { font-size: var(--co-f-rotulo); font-weight: 500; line-height: 1.2; text-transform: uppercase; letter-spacing: .06em; color: var(--secondary-text-color); } .br-t .ib { width: 32px; height: 32px; --mdc-icon-size: 18px; }
.br-ex:not([hidden]) { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .br-ex figure { margin: 0; } .br-ex svg { display: block; width: 100%; height: auto; border-radius: 8px; } .br-ex figcaption { margin-top: 6px; font-size: 12px; line-height: 1.35; color: var(--secondary-text-color); } .br-ex b { display: block; font-weight: 500; color: var(--primary-text-color); }
@media (pointer: coarse) { .br-t .ib { width: 44px; height: 44px; } }
.cores-br { display: flex; align-items: center; justify-content: space-between; gap: 6px; max-width: 320px; } .cores-br > button { flex: none; width: 28px; height: 28px; } .cores-br > label { flex: none; width: 44px; height: 28px; } /* tudo numa linha só, a paleta no fim */
.nv .chk-l { min-height: 28px; } .nv input[type=checkbox] { accent-color: var(--primary-color); } .ab-abre .tt { display: block; margin-bottom: 6px; font-size: 12px; } .nv .sub-t:empty { display: none; }
@media (pointer: coarse) {
  .insp .nv .txt, .insp .nv select, .insp .nv .pick input { font-size: 16px; } /* abaixo disso o iPhone dá zoom sozinho ao tocar */
  .cores-br { gap: 2px; max-width: 380px; } .cores-br > button { width: 34px; height: 34px; position: relative; } .cores-br > button::after { content: ""; position: absolute; inset: -5px -3px; } .cores-br > label { height: 34px; } .nv .chk-l, .insp .nv .txt, .insp .lado.nv details.mais-ap > summary { min-height: 44px; } .insp .nv .cab .ib { width: 44px; height: 44px; } .nv summary { align-content: center; }
  .top .ib, .top .bt { width: 40px; height: 40px; min-height: 40px; } .top .bt { padding: 0; justify-content: center; }
  .fl .ib { width: 40px; height: 40px; } .fl .bt { min-height: 40px; }
}
@media (pointer: coarse) and (min-width: 901px) { .top .bt { width: auto; padding: 0 14px; } }
@media (max-width: 480px) {
  .top .estado { display: none; } .abas-sel { max-width: 124px; } .fl.zoomb .zoom-v { display: none; }
  .top .ib, .top .bt { width: 38px; height: 38px; min-height: 38px; }
}
  /* PX-CSS:FIM */
`;

if (!customElements.get("co-house-panel")) customElements.define("co-house-panel", CoHousePanel);
