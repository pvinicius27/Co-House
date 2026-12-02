/*
  Co-House — item da barra lateral.

  Mostra a planta da casa (o card co-house-card em tela cheia). Para o administrador, o botão "Editar" abre o assistente
  que monta a casa. Etapa 1 (esta versão): importar o Sweet Home 3D. O arquivo .sh3d é aberto aqui no navegador; para o
  Home Assistant vão só as posições (luzes, cômodos, paredes, portas e a câmera escolhida), poucos KB.
*/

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
        if (metodo !== 8) throw new Error(`Compressão não suportada (${metodo}).`);
        const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        return new Uint8Array(await new Response(s).arrayBuffer());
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

    const portas = [...doc.getElementsByTagName("doorOrWindow")].map((d) => ({
      nome: d.getAttribute("name") || "", x: +num(d, "x").toFixed(1), y: +num(d, "y").toFixed(1), largura: +num(d, "width").toFixed(1),
      angulo: +num(d, "angle").toFixed(4), elevacao: +num(d, "elevation").toFixed(1), altura: +num(d, "height").toFixed(1),
    }));

    const cameras = [];
    for (const c of doc.querySelectorAll("camera, observerCamera")) {
      const tipo = c.getAttribute("attribute");
      const nome = tipo === "storedCamera" ? (c.getAttribute("name") || "Câmera") : tipo === "topCamera" ? "Vista aérea (atual)" : "Visitante (atual)";
      cameras.push({ nome, tipo, x: num(c, "x"), y: num(c, "y"), z: num(c, "z"), yaw: num(c, "yaw"), pitch: num(c, "pitch"), fov: num(c, "fieldOfView", 1.1) });
    }
    if (!luzes.length && !comodos.length && !paredes.length) throw new Error("Não achei paredes, cômodos nem luzes no projeto.");
    return { luzes, comodos, paredes, portas, cameras, alturaParede, semNome };
  }

  async function ler(buf) {
    const itens = zip(buf);
    if (!itens["Home.xml"]) throw new Error("Este projeto não tem o Home.xml. Abra e salve de novo num Sweet Home 3D 5.3 ou mais novo.");
    return casa(new TextDecoder().decode(await itens["Home.xml"]()));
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

  // Ponto do chão (z = 0) que um pixel da imagem mostra (para tocar na planta e saber onde é na casa)
  function chao(cam, W, H, px, py) {
    const a = -cam.yaw + Math.PI, f = (W / 2) / Math.tan(cam.fov / 2);
    const dx = (px - W / 2) / f, dy = -(py - H / 2) / f, dz = -1;
    const cp = Math.cos(-cam.pitch), sp = Math.sin(-cam.pitch);
    const y1 = cp * dy - sp * dz, z1 = sp * dy + cp * dz, x1 = dx;
    const ca = Math.cos(a), sa = Math.sin(a);
    const X = ca * x1 + sa * z1, Z = -sa * x1 + ca * z1;
    const t = -cam.z / y1;
    return [cam.x + t * X, cam.y + t * Z];
  }

  return { ler, casa, projetor, chao };
})();
window.CoHouseSh3d = CoHouseSh3d;

/* ---------- etapa 4: monta a planta (camadas + botões) a partir das etapas 1–3 ---------- */

const CoHouseGerar = (() => {
  const palavras = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const mesmoNome = (a, b) => palavras(a).join(" ") === palavras(b).join(" ");

  // Luzes da planta (uma por nome nas imagens), com a ligação da etapa 3
  function luzes(cfg) {
    const lig = cfg.ligacoes?.luzes || {};
    const m = new Map();
    for (const i of cfg.imagens?.itens || []) {
      const l = m.get(i.luz) || { nome: i.luz, itens: [] };
      l.itens.push(i);
      m.set(i.luz, l);
    }
    return [...m.values()].map((l) => {
      const g = lig[l.nome] || {};
      const rgb = l.itens.some((i) => i.tipo === "mapa");
      return { ...l, lig: g, rgb, entity: g.entity || "", chave: g.entity || `luz:${l.nome}` };
    }).filter((l) => l.entity);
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
  function planta(cfg, pasta, W, H, botoes = {}) {
    const url = (a) => pasta + a;
    const ls = luzes(cfg);
    const antigas = cfg.layers || [];
    const ordem = (e) => { const k = antigas.findIndex((l) => (l.entity || l.control_entity) === e); return k < 0 ? 999 : k; };

    // camadas
    const layers = [];
    for (const l of ls) {
      const g = l.lig, op = g.opcoes || {};
      for (const i of l.itens.filter((x) => x.tipo === "mapa")) {
        const c = { entity: l.entity };
        if (g.fallback) c.fallback = g.fallback;
        if (op.energia && g.power) c.power = g.power;
        if (g.restore) c.restore = g.restore;
        if (g.saved) c.saved = g.saved;
        c.map = url(i.arquivo);
        layers.push([ordem(l.entity), c]);
      }
      const cores = l.itens.filter((x) => x.tipo === "cor");
      if (cores.length && op.cor && g.color_entity) {
        layers.push([ordem(l.entity), { entity: l.entity, color_entity: g.color_entity, images: Object.fromEntries(cores.map((i) => [i.cor, url(i.arquivo)])) }]);
      } else if (cores.length) {
        layers.push([ordem(l.entity), { entity: l.entity, image: url(cores[0].arquivo) }]); // sem seletor: a primeira cor
      }
      for (const i of l.itens.filter((x) => x.tipo === "acesa")) layers.push([ordem(l.entity), { entity: l.entity, image: url(i.arquivo) }]);
    }
    layers.sort((a, b) => a[0] - b[0]);

    // botões: os que já existem continuam (mesma posição e jeito); luz sem botão ganha um na posição do Sweet Home
    const lista = [];
    const icons = [];
    const representa = (ic, e) => ic.entity === e || ic.hold === e || (ic.hold_fallback || []).includes(e);
    // jeito do botão escolhido na etapa 4 (sem escolha: ponto com ícone, como sempre foi)
    const jeito = (b, ic) => {
      const forma = ["circulo", "retangulo"].includes(b.forma) ? b.forma : "ponto";
      const aparencia = ["invisivel", "hover"].includes(b.aparencia) ? b.aparencia : "icone";
      return { forma, aparencia, w: b.w ?? (forma === "retangulo" ? 8 : 6), h: b.h ?? 12, icon: b.icon ?? ic?.icon ?? "" };
    };
    const aplicarJeito = (ic, j) => {
      const out = { ...ic };
      if (j.forma !== "ponto") { out.forma = j.forma; out.w = j.w; if (j.forma === "retangulo") out.h = j.h; }
      if (j.aparencia !== "icone") out.aparencia = j.aparencia;
      if (j.icon) out.icon = j.icon;
      return out;
    };
    for (const ic of cfg.icons || []) {
      const luz = ls.find((l) => ic.entity === l.entity) || ls.find((l) => representa(ic, l.entity));
      const chave = ic.entity;
      const b = botoes[chave] || {};
      const j = jeito(b, ic);
      lista.push({ chave, nome: luz?.nome || ic.entity, x: b.x ?? ic.x, y: b.y ?? ic.y, oculto: !!b.oculto, origem: "planta atual", ...j });
      if (!b.oculto) icons.push(aplicarJeito({ ...ic, x: b.x ?? ic.x, y: b.y ?? ic.y }, j));
    }
    const feitos = new Set();
    for (const l of ls) {
      if ((cfg.icons || []).some((ic) => representa(ic, l.entity))) continue;
      if (feitos.has(l.entity)) continue; // duas luzes com a mesma entidade: um botão só
      feitos.add(l.entity);
      const b = botoes[l.entity] || {};
      const sug = posicaoSh3d(cfg, l.nome, W, H);
      const x = b.x ?? sug?.[0] ?? 50, y = b.y ?? sug?.[1] ?? 50;
      const j = jeito(b, l.rgb ? { icon: "mdi:led-strip-variant" } : null);
      lista.push({ chave: l.entity, nome: l.nome, x, y, oculto: !!b.oculto, origem: sug ? "Sweet Home" : "centro (arraste)", ...j });
      if (b.oculto) continue;
      let ic = { entity: l.entity, x, y, color: "white" };
      if (l.rgb) Object.assign(ic, { kind: "rgb", icon: "mdi:led-strip-variant" });
      if (l.rgb && l.lig.opcoes?.energia && l.lig.power) ic.power = l.lig.power;
      if (l.lig.restore) ic.restore = l.lig.restore;
      if (l.lig.saved) ic.saved = l.lig.saved;
      icons.push(aplicarJeito(ic, j));
    }
    return { image: cfg.imagens?.base ? url(cfg.imagens.base) : cfg.image, layers: layers.map((x) => x[1]), icons, lista };
  }

  return { planta, luzes };
})();
window.CoHouseGerar = CoHouseGerar;

/* ---------- o item da barra lateral ---------- */

class CoHousePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._modo = "ver";
    this._cfg = null;
    this._imp = null; // importação em andamento (ainda não salva)
  }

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

  async _carregar() {
    if (!this._hass || this._pedindo) return;
    this._pedindo = true;
    try {
      if (!this._casa) { // a casa e o nome vêm da integração (a que foi criada ao instalar)
        const c = await this._hass.connection.sendMessagePromise({ type: "co_house/casas" });
        this._casa = c?.padrao;
        this._nome = c?.nome;
        this._versao = c?.versao;
      }
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/config", casa: this._casa });
      this._cfg = r?.config || {};
      this._erro = "";
    } catch (e) {
      this._cfg = {};
      this._erro = e?.message || "A integração não respondeu.";
    }
    this._pedindo = false;
    if (!this._cfg.image && this._admin && this._modo === "ver") this._modo = "editar"; // casa vazia: abre o assistente
    this._render();
  }

  _menu() {
    const m = this.shadowRoot.querySelector("ha-menu-button");
    if (m) { m.hass = this._hass; m.narrow = this._narrow; }
  }

  _render() {
    if (!this._hass) return;
    const nome = this._nome || "Casa";
    const editar = this._modo === "editar";
    const temPlanta = !!this._cfg?.image;
    const topo = editar || !temPlanta ? `
      <header class="topo">
        <ha-menu-button></ha-menu-button>
        <h1>${editar ? "Configurar a planta" : "Co-House"} <span>· ${this._e(nome)}</span></h1>
        ${editar && temPlanta ? `<button class="bt" data-a="modo">Ver a planta</button>` : ""}
      </header>` : `
      <div class="flut">
        ${this._narrow ? `<button class="fb menu" data-a="menu" aria-label="Abrir o menu do Home Assistant"><ha-icon icon="mdi:menu"></ha-icon></button>` : "<span></span>"}
        ${this._admin ? `<button class="fb" data-a="modo" aria-label="Configurar a planta" title="Configurar a planta"><ha-icon icon="mdi:cog"></ha-icon></button>` : ""}
      </div>`;
    this.shadowRoot.innerHTML = `
      <style>${CoHousePanel.css}</style>
      ${topo}
      <main class="${editar ? "editor" : temPlanta ? "ver cheia" : "ver"}">${this._cfg === null ? `<p class="vazio">Carregando…</p>` : editar ? this._editor() : this._ver()}</main>
      ${this._aviso ? `<div class="toast" role="status">${this._e(this._aviso)}</div>` : ""}`;
    this._menu();
    if (!editar && this._cfg?.image) this._montarCard();
    if (editar && this._imp) this._desenharPrevia();
    if (editar && this._passo === 3) this._ligarBuscas();
    if (editar && this._passo === 4) this._ligarArrastar();
    this.shadowRoot.querySelectorAll("[data-a]").forEach((el) => el.addEventListener(el.tagName === "SELECT" || el.tagName === "INPUT" ? "change" : "click", (ev) => this._acao(el.dataset.a, el, ev)));
    const solta = this.shadowRoot.querySelector(".solta");
    if (solta) {
      solta.addEventListener("dragover", (ev) => { ev.preventDefault(); solta.classList.add("sobre"); });
      solta.addEventListener("dragleave", () => solta.classList.remove("sobre"));
      solta.addEventListener("drop", (ev) => { ev.preventDefault(); solta.classList.remove("sobre"); if (this._passo === 2) this._enviarImagens(ev.dataTransfer.files); else { const f = ev.dataTransfer.files[0]; if (f) this._importar(f); } });
    }
  }

  _ver() {
    if (this._cfg?.image) return `<div class="planta"></div>`;
    return `<div class="vazio"><h2>Esta casa ainda não tem planta</h2>
      <p>${this._admin ? "Use o assistente para montar." : "Peça a um administrador para montar a planta."}</p>
      ${this._admin ? `<button class="bt" data-a="modo">Montar a planta</button>` : ""}${this._erro ? `<p class="erro">${this._e(this._erro)}</p>` : ""}</div>`;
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
    }
    this._card.hass = this._hass;
    lugar.appendChild(this._card);
  }

  _editor() {
    const imp = this._imp, sh = imp?.dados || this._cfg?.sh3d;
    const passos = ["Sweet Home 3D", "Imagens", "Cômodos e entidades", "Botões e salvar"];
    const passo = this._passo || 1, prontas = 4;
    const nav = `<ol class="passos">${passos.map((p, i) => i < prontas
      ? `<li class="${i + 1 === passo ? "on" : ""}"><button data-a="passo" data-p="${i + 1}" ${i + 1 === passo ? 'aria-current="step"' : ""}><b>${i + 1}</b>${p}</button></li>`
      : `<li class="breve"><b>${i + 1}</b>${p} <small>em breve</small></li>`).join("")}</ol>`;
    const aviso = this._msg ? `<p class="${this._msg.erro ? "erro" : "ok"}">${this._e(this._msg.texto)}</p>` : "";
    if (passo === 2) return `${nav}<section class="etapa"><h2>2. Imagens</h2>${aviso}${this._etapa2()}</section>`;
    if (passo === 3) return `${nav}<section class="etapa"><h2>3. Cômodos e entidades</h2>${aviso}${this._etapa3()}</section>`;
    if (passo === 4) return `${nav}<section class="etapa"><h2>4. Botões e aplicar</h2>${aviso}${this._etapa4()}</section>`;
    const cams = sh?.cameras || [];
    const camSel = imp ? imp.camera : this._cfg?.sh3d?.camera?.nome;
    const corpo = !sh ? `
      <label class="solta">
        <input type="file" accept=".sh3d" data-a="arquivo" hidden>
        <strong>Escolha o projeto do Sweet Home 3D (.sh3d)</strong>
        <span>ou arraste o arquivo para cá. Ele é lido aqui no navegador: para o Home Assistant vão só as posições das luzes,
        dos cômodos e das paredes, e a câmera dos seus renders.</span>
      </label>
      <p class="nota">Opcional: sem o projeto, a planta funciona só com as imagens (os botões você posiciona à mão).</p>
      <div class="acoes"><button class="bt sec" data-a="passo" data-p="2">Pular: só imagens ›</button></div>` : `
      <div class="resumo">
        <div><b>${sh.comodos.length}</b> cômodos</div><div><b>${sh.luzes.filter((l) => l.origem !== "cômodo").length}</b> luzes com nome</div>
        <div><b>${sh.paredes.length}</b> paredes</div><div><b>${sh.portas.length}</b> portas e janelas</div>
        ${sh.semNome ? `<div class="mudo"><b>${sh.semNome}</b> lâmpadas sem nome (agrupadas pelo cômodo)</div>` : ""}
      </div>
      <section class="bloco">
        <h3>Câmera dos renders</h3>
        <p class="nota">Escolha a câmera que você usou para renderizar as imagens. As linhas por cima da planta mostram onde
        ficam as paredes por essa câmera: se elas caírem em cima das paredes da imagem, está certo.</p>
        <select data-a="camera">${cams.map((c) => `<option ${c.nome === camSel ? "selected" : ""}>${this._e(c.nome)}</option>`).join("")}</select>
        <div class="previa">${this._cfg?.image ? `<img src="${this._e(this._cfg.image)}" alt="">` : `<div class="semimg">Sem imagem ainda: as linhas aparecem sobre fundo escuro. Na etapa 2 você envia a imagem.</div>`}<canvas></canvas></div>
        <p class="legenda"><i class="l1"></i>topo das paredes <i class="l2"></i>chão dos cômodos <i class="l3"></i>luzes</p>
      </section>
      <div class="colunas">
        <section class="bloco"><h3>Cômodos</h3><ul>${sh.comodos.map((c) => `<li>${this._e(c.nome)}</li>`).join("")}</ul></section>
        <section class="bloco"><h3>Luzes</h3><ul>${sh.luzes.map((l) => `<li>${l.origem === "cômodo" ? `<i class="sem">sem nome · </i>` : ""}${this._e(l.nome)}<small>${[l.lampadas > 1 ? `${l.lampadas} lâmpadas` : "", l.cores.length ? `${l.cores.length} cores` : ""].filter(Boolean).join(" · ")}</small></li>`).join("")}</ul></section>
      </div>
      <div class="acoes">
        ${imp ? `<button class="bt" data-a="salvar">Salvar importação</button><button class="bt sec" data-a="descartar">Descartar</button>`
              : `<span class="ok">Importado${this._cfg?.sh3d?.arquivo ? ` de ${this._e(this._cfg.sh3d.arquivo)}` : ""}.</span><label class="bt sec">Importar de novo<input type="file" accept=".sh3d" data-a="arquivo" hidden></label><button class="bt" data-a="passo" data-p="2">Avançar: imagens ›</button>`}
      </div>`;
    return `${nav}<section class="etapa"><h2>1. Importar do Sweet Home 3D</h2>${aviso}${corpo}</section>`;
  }

  async _importar(arquivo) {
    this._msg = { texto: "Lendo o projeto…" };
    this._render();
    try {
      const dados = await CoHouseSh3d.ler(await arquivo.arrayBuffer());
      // sugestão: a câmera salva com "HA" no nome; senão uma com "render"; senão a última salva
      const salvas = dados.cameras.filter((c) => c.tipo === "storedCamera");
      const pref = salvas.find((c) => /\bha\b/i.test(c.nome)) || salvas.find((c) => /render/i.test(c.nome)) || salvas[salvas.length - 1] || dados.cameras[0];
      this._imp = { dados, camera: pref?.nome, arquivo: arquivo.name };
      this._msg = null;
    } catch (e) {
      this._msg = { erro: true, texto: e.message || String(e) };
    }
    this._render();
  }

  _camAtual() {
    const sh = this._imp?.dados || this._cfg?.sh3d;
    const nome = this._imp ? this._imp.camera : sh?.camera?.nome;
    return sh?.cameras?.find((c) => c.nome === nome) || sh?.camera;
  }

  _desenharPrevia() {
    const caixa = this.shadowRoot.querySelector(".previa");
    if (!caixa) return;
    const img = caixa.querySelector("img"), cv = caixa.querySelector("canvas"), sh = this._imp?.dados || this._cfg?.sh3d, cam = this._camAtual();
    const desenhar = () => {
      const W = img?.naturalWidth || 2560, H = img?.naturalHeight || 1280;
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
      sh.comodos.forEach((c) => { const cx = c.pontos.reduce((a, q) => a + q[0], 0) / c.pontos.length, cy = c.pontos.reduce((a, q) => a + q[1], 0) / c.pontos.length; const [u, v] = p(cx, cy, 0); g.fillText(c.nome, u, v); });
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
    if (tem("transparent") || tem("transparente")) return { tipo: "nao" };
    const CORES = ["amarela", "neutra", "branca", "quente", "fria"];
    const cor = CORES.find(tem);
    const mapa = tem("mapa");
    const resto = p.filter((w) => w !== "mapa" && !CORES.includes(w));
    // 1º luzes com nome no Sweet Home; 2º cômodos (lâmpadas sem nome agrupadas pelo cômodo); senão o nome do arquivo
    let melhor = null, nota = 0;
    const candidatos = [...luzes.filter((l) => l.origem !== "cômodo").map((l) => [l.nome, 0]),
      ...(this._cfg?.sh3d?.comodos || []).map((c) => [c.nome, -60])];
    for (const [nome, peso] of candidatos) {
      const L = this._palavras(nome);
      if (!L.length) continue;
      const dentro = L.every((w) => resto.includes(w)), contem = resto.length >= 2 && resto.every((w) => L.includes(w));
      const n = dentro ? 100 + L.length + peso : contem ? 50 - L.length + peso : 0;
      if (n > nota) { nota = n; melhor = nome; }
    }
    if (!melhor && (tem("planta") || tem("apagada") || tem("escura") || tem("base"))) return { tipo: "base" };
    const tipo = mapa ? "mapa" : cor ? "cor" : "acesa";
    const corNome = cor ? cor.charAt(0).toUpperCase() + cor.slice(1) : "";
    return { tipo, luz: melhor || this._nomeDoArquivo(arquivo, true), cor: corNome };
  }

  // "Render_Led Painel - Mapa.png" → "Led Painel" (sem cor/mapa quando semCor)
  _nomeDoArquivo(arquivo, semCor) {
    let n = String(arquivo).replace(/\.(png|jpe?g|webp)$/i, "").replace(/^render[_\s-]*/i, "");
    if (semCor) n = n.replace(/\s*-\s*(mapa|amarela|neutra|branca|quente|fria)$/i, "");
    return n.trim();
  }

  async _carregarImagens() {
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/imagens", casa: this._casa });
      this._imgUrl = r.url;
      this._imgs = r.imagens || [];
    } catch (e) {
      this._imgs = [];
      this._msg = { erro: true, texto: e?.message || "Não deu para listar as imagens." };
    }
    // escolhas: as salvas, mais sugestão para as imagens novas
    const salvo = this._cfg?.imagens || {};
    const ja = Object.fromEntries((salvo.itens || []).map((i) => [i.arquivo, i]));
    const luzes = this._cfg?.sh3d?.luzes || [];
    this._esc = this._esc || {};
    for (const im of this._imgs) {
      if (this._esc[im.arquivo]) continue;
      if (salvo.base === im.arquivo) this._esc[im.arquivo] = { tipo: "base" };
      else if (ja[im.arquivo]) this._esc[im.arquivo] = { ...ja[im.arquivo] };
      else this._esc[im.arquivo] = this._sugerir(im.arquivo, luzes);
    }
    for (const k of Object.keys(this._esc)) if (!this._imgs.some((i) => i.arquivo === k)) delete this._esc[k];
    this._render();
  }

  async _enviarImagens(arquivos) {
    const lista = [...arquivos].filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
    if (!lista.length) { this._msg = { erro: true, texto: "Escolha imagens PNG, JPG ou WEBP." }; this._render(); return; }
    const falhas = [];
    for (let i = 0; i < lista.length; i++) {
      this._msg = { texto: `Enviando ${i + 1} de ${lista.length}: ${lista[i].name}…` };
      this._render();
      try {
        const r = await this._hass.fetchWithAuth(`/api/co_house/imagem?casa=${encodeURIComponent(this._casa)}&nome=${encodeURIComponent(lista[i].name)}`,
          { method: "POST", body: lista[i], headers: { "Content-Type": "application/octet-stream" } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) falhas.push(`${lista[i].name}: ${j.mensagem || r.status}`);
        else delete this._esc?.[j.arquivo]; // imagem trocada: sugere de novo
      } catch (e) {
        falhas.push(`${lista[i].name}: ${e.message || e}`);
      }
    }
    this._msg = falhas.length ? { erro: true, texto: `Não foram: ${falhas.join(" · ")}` } : { texto: `${lista.length} ${lista.length === 1 ? "imagem enviada" : "imagens enviadas"}.` };
    await this._carregarImagens();
  }

  _etapa2() {
    if (!this._imgs) { this._carregarImagens(); return `<p class="nota">Carregando as imagens…</p>`; }
    const luzes = this._cfg?.sh3d?.luzes || [];
    // sugestões de nome: luzes com nome e cômodos do Sweet Home, mais os nomes já usados (o campo aceita qualquer nome)
    const nomes = [...new Set([...luzes.filter((l) => l.origem !== "cômodo").map((l) => l.nome), ...(this._cfg?.sh3d?.comodos || []).map((c) => c.nome),
      ...Object.values(this._esc).filter((e) => e.luz).map((e) => e.luz)])];
    const base = Object.entries(this._esc).find(([, e]) => e.tipo === "base")?.[0];
    const usadas = Object.values(this._esc).filter((e) => e.tipo !== "nao" && e.tipo !== "base").length;
    const nLuzes = new Set(Object.values(this._esc).filter((e) => ["acesa", "cor", "mapa"].includes(e.tipo)).map((e) => e.luz)).size;
    const linha = (im) => {
      const e = this._esc[im.arquivo] || { tipo: "nao" };
      const url = `${this._imgUrl}${encodeURIComponent(im.arquivo)}?v=${im.mudou}`;
      const k = this._e(im.arquivo);
      return `<div class="img-l ${e.tipo === "nao" ? "mudo" : ""}">
        <img src="${this._e(url)}" alt="" loading="lazy">
        <div class="img-n"><b title="${k}">${k}</b><small>${(im.tamanho / 1e6).toFixed(1)} MB</small></div>
        <select data-a="img-tipo" data-k="${k}" aria-label="O que é ${k}">
          <option value="base" ${e.tipo === "base" ? "selected" : ""}>Planta apagada</option>
          <option value="acesa" ${e.tipo === "acesa" ? "selected" : ""}>Luz acesa</option>
          <option value="cor" ${e.tipo === "cor" ? "selected" : ""}>Luz acesa numa cor</option>
          <option value="mapa" ${e.tipo === "mapa" ? "selected" : ""}>Mapa de Led RGB</option>
          <option value="nao" ${e.tipo === "nao" ? "selected" : ""}>Não usar</option>
        </select>
        ${["acesa", "cor", "mapa"].includes(e.tipo) ? `<input list="co-nomes" data-a="img-luz" data-k="${k}" value="${this._e(e.luz || "")}"
          placeholder="Nome da luz" aria-label="Nome da luz de ${k}" title="Nome da luz (pode editar)">` : `<span></span>`}
        ${e.tipo === "cor" ? `<input data-a="img-cor" data-k="${k}" value="${this._e(e.cor || "")}" placeholder="Cor" aria-label="Cor de ${k}">` : `<span></span>`}
        <button class="x ${this._apagando === im.arquivo ? "sim" : ""}" data-a="img-apagar" data-k="${k}" title="Apagar a imagem">${this._apagando === im.arquivo ? "Apagar?" : "✕"}</button>
      </div>`;
    };
    return `
      <label class="solta">
        <input type="file" accept=".png,.jpg,.jpeg,.webp" multiple data-a="imagens" hidden>
        <strong>Envie as imagens renderizadas</strong>
        <span>Escolha ou arraste várias de uma vez: a planta apagada e as acesas (mesma câmera e mesmo tamanho). Pelo nome do
        arquivo eu sugiro a luz de cada uma ("Render_Luz Cozinha" → Luz Cozinha; "- Amarela" = cor; "- Mapa" = Led RGB).</span>
      </label>
      ${this._imgs.length ? `
        <div class="resumo"><div><b>${this._imgs.length}</b> imagens</div><div><b>${usadas}</b> ligadas a luzes</div>
          <div class="${base ? "" : "erro"}">${base ? "planta apagada: " + this._e(base) : "falta escolher a planta apagada"}</div>
          <div><b>${nLuzes}</b> luzes</div></div>
        <p class="nota">O nome da luz pode ser editado: imagens com o mesmo nome viram uma luz só (ex.: as cores da mesma luz).</p>
        <datalist id="co-nomes">${nomes.map((n) => `<option value="${this._e(n)}"></option>`).join("")}</datalist>
        <div class="img-lista">${this._imgs.map(linha).join("")}</div>
        <div class="acoes"><button class="bt" data-a="img-salvar" ${base ? "" : "disabled"}>Salvar imagens</button>
          ${this._cfg?.imagens?.itens?.length ? `<button class="bt sec" data-a="passo" data-p="3">Avançar: luzes ›</button>` : ""}
          <button class="bt sec" data-a="passo" data-p="1">‹ Voltar</button></div>` : `<p class="nota">Nenhuma imagem enviada ainda.</p>`}`;
  }

  async _salvarImagens() {
    const base = Object.entries(this._esc).find(([, e]) => e.tipo === "base")?.[0];
    const itens = Object.entries(this._esc).filter(([, e]) => ["acesa", "cor", "mapa"].includes(e.tipo))
      .map(([arquivo, e]) => ({ arquivo, tipo: e.tipo, luz: (e.luz || this._nomeDoArquivo(arquivo, true)).trim(), ...(e.tipo === "cor" ? { cor: e.cor || "" } : {}) }));
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/salvar", casa: this._casa,
        config: { ...this._cfg, imagens: { base, itens, salvo_em: new Date().toISOString() } } });
      this._cfg = r.config;
      this._msg = { texto: `Imagens salvas: planta apagada + ${itens.length} ligadas a luzes. A planta que aparece hoje não muda até a etapa 4.` };
    } catch (e) {
      this._msg = { erro: true, texto: e?.message || "Não deu para salvar." };
    }
    this._render();
  }

  /* ---------- etapa 3: luzes e cômodos ↔ Home Assistant ---------- */

  // As luzes que a planta vai ter: uma por luz das imagens (acesa / cores / mapa de Led RGB)
  _luzesDaPlanta() {
    const itens = this._cfg?.imagens?.itens || [];
    const m = new Map();
    for (const i of itens) {
      const l = m.get(i.luz) || { nome: i.luz, tipos: new Set(), cores: [], arquivos: [] };
      l.tipos.add(i.tipo);
      if (i.tipo === "cor" && i.cor) l.cores.push(i.cor);
      l.arquivos.push(i.arquivo);
      m.set(i.luz, l);
    }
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
    if (this._lig) return;
    try {
      this._areas = await this._hass.connection.sendMessagePromise({ type: "config/area_registry/list" });
    } catch (e) {
      this._areas = [];
    }
    const salvo = this._cfg?.ligacoes || {};
    const atual = this._ligacoesDaPlantaAtual();
    this._lig = { luzes: {}, comodos: { ...(salvo.comodos || {}) } };
    for (const l of this._luzesDaPlanta()) {
      if (salvo.luzes?.[l.nome]) { this._lig.luzes[l.nome] = { ...salvo.luzes[l.nome] }; continue; }
      const daPlanta = l.arquivos.map((a) => atual[a]).find(Boolean);
      if (daPlanta) { this._lig.luzes[l.nome] = { ...daPlanta, origem: "planta atual" }; continue; }
      const ent = this._sugerirEntidade(l.nome, l.tipo === "rgb" ? ["light"] : ["switch", "light"]);
      this._lig.luzes[l.nome] = ent ? { entity: ent, origem: "sugestão" } : {};
    }
    for (const c of this._cfg?.sh3d?.comodos || []) {
      if (this._lig.comodos[c.nome] !== undefined) continue;
      // área com as mesmas palavras; senão a que tiver mais da metade das palavras do cômodo ("Sala de Jantar" → "Sala de Estar/Jantar")
      const pc = this._palavras(c.nome);
      let a = null, nota = 0;
      for (const x of this._areas) {
        const pa = this._palavras(x.name);
        const n = pc.filter((w) => pa.includes(w)).length / pc.length - (pa.length - pc.length) * 0.01;
        if (n > nota) { nota = n; a = x; }
      }
      this._lig.comodos[c.nome] = a && nota >= 0.49 ? a.area_id : "";
    }
    this._render();
  }

  // Entidades do HA para a busca: nome, código, área (pela entidade ou pelo aparelho) e estado
  async _indiceEntidades() {
    if (this._ents) return;
    let reg = [], dev = [];
    try { reg = await this._hass.connection.sendMessagePromise({ type: "config/entity_registry/list" }); } catch (e) { /* sem registro: só nome e código */ }
    try { dev = await this._hass.connection.sendMessagePromise({ type: "config/device_registry/list" }); } catch (e) { /* idem */ }
    const areaDe = Object.fromEntries((this._areas || []).map((a) => [a.area_id, a.name]));
    const devArea = Object.fromEntries(dev.map((d) => [d.id, d.area_id]));
    const regDe = Object.fromEntries(reg.map((r) => [r.entity_id, r]));
    this._ents = Object.entries(this._hass.states).map(([id, st]) => {
      const r = regDe[id] || {};
      const area = areaDe[r.area_id || devArea[r.device_id]] || "";
      const nome = st.attributes?.friendly_name || id;
      return { id, nome, area, dominio: id.split(".")[0], busca: this._palavras(`${nome} ${id.replace(/[._]/g, " ")} ${area}`).join(" ") };
    });
  }

  // Campo de entidade com busca (nome, código ou área), filtrado pelo tipo que cabe nesse campo
  _campoEnt(luz, chave, rotulo, dominios) {
    const v = this._lig.luzes[luz]?.[chave] || "";
    const st = v ? this._hass.states[v] : null;
    return `<label class="lig-c"><span>${rotulo}</span>
      <div class="pick"><input data-a="lig" data-pick="${dominios.join(",")}" data-l="${this._e(luz)}" data-c="${chave}" value="${this._e(v)}"
        placeholder="Procure pelo nome ou área" class="${v && !st ? "ruim" : ""}" spellcheck="false" autocomplete="off"><div class="pick-l" hidden></div></div>
      ${v && !st ? `<small class="erro">não existe no HA</small>` : st ? `<small>${this._e(st.attributes?.friendly_name || "")} · ${this._e(st.state)}</small>` : `<small>&nbsp;</small>`}</label>`;
  }

  _buscar(texto, dominios) {
    const q = this._palavras(texto);
    const lista = (this._ents || []).filter((e) => dominios.includes(e.dominio));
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

  _etapa3() {
    if (!this._cfg?.imagens?.itens?.length) return `<p class="nota">Primeiro envie e salve as imagens (etapa 2).</p>`;
    if (!this._lig) { this._prepararEtapa3(); return `<p class="nota">Carregando as entidades…</p>`; }
    if (!this._ents) { this._indiceEntidades().then(() => this._render()); return `<p class="nota">Carregando as entidades…</p>`; }
    const LIGA = ["switch", "light", "input_boolean", "fan", "group"];
    const luzes = this._luzesDaPlanta();
    const op = (l, o) => {
      const lig = this._lig.luzes[l.nome] || {};
      return lig.opcoes?.[o] ?? (o === "cor" ? l.tipo === "cor" || !!lig.color_entity : o === "energia" ? !!lig.power : false);
    };
    const faltam = luzes.filter((l) => !this._lig.luzes[l.nome]?.entity).length;
    const ruins = luzes.filter((l) => { const v = this._lig.luzes[l.nome]?.entity; return v && !this._hass.states[v]; }).length;
    const linhaLuz = (l) => {
      const lig = this._lig.luzes[l.nome] || {};
      const rgb = l.tipo === "rgb";
      const chk = (o, rot, dica) => `<label class="op" title="${this._e(dica)}"><input type="checkbox" data-a="lig-op" data-l="${this._e(l.nome)}" data-o="${o}" ${op(l, o) ? "checked" : ""}>${rot}</label>`;
      return `<div class="lig-l">
        <div class="lig-n"><b>${this._e(l.nome)}</b>
          <small>${l.arquivos.length} ${l.arquivos.length === 1 ? "imagem" : "imagens"}${rgb ? " · mapa de Led RGB (pintado na cor da lâmpada)" : ""}${l.cores.length ? ` · cores: ${this._e(l.cores.join(", "))}` : ""}${lig.origem ? ` · ${this._e(lig.origem)}` : ""}</small>
          <div class="ops">${chk("cor", "Cor por seletor", "Uma imagem para cada cor; um seletor (input_select) escolhe qual aparece")}${chk("energia", "Energia separada", "Um interruptor/relé que corta a energia desta luz")}</div></div>
        <div class="lig-cs">
          ${this._campoEnt(l.nome, "entity", rgb ? "Lâmpada / controlador" : "Liga/desliga", rgb ? ["light"] : LIGA)}
          ${op(l, "cor") ? this._campoEnt(l.nome, "color_entity", "Seletor da cor", ["input_select", "select"]) : ""}
          ${op(l, "energia") ? this._campoEnt(l.nome, "power", "Energia", ["switch", "input_boolean", "light"]) : ""}
        </div>
      </div>`;
    };
    const comodos = this._cfg?.sh3d?.comodos || [];
    return `<div class="resumo"><div><b>${luzes.length}</b> luzes na planta</div>
        <div class="${faltam ? "erro" : ""}"><b>${luzes.length - faltam}</b> ligadas a entidades</div>
        ${ruins ? `<div class="erro"><b>${ruins}</b> com entidade que não existe</div>` : ""}</div>
      <section class="bloco"><h3>Luzes</h3><p class="nota">Clique no campo e digite parte do nome, do código ou da área: aparecem só as entidades
        que servem para aquele campo. Ligue as opções que a sua luz tiver. Para mudar o nome da luz, volte à etapa 2.</p>
        <div class="lig-lista">${luzes.map(linhaLuz).join("")}</div></section>
      ${comodos.length ? `<section class="bloco"><h3>Cômodos ↔ áreas do HA</h3><p class="nota">Serve para tocar no cômodo e ver os sensores dele (próximas versões).</p>
        <div class="com-lista">${comodos.map((c) => `<label class="com-l"><span>${this._e(c.nome)}</span>
          <select data-a="com" data-c="${this._e(c.nome)}"><option value="">— sem área —</option>
          ${this._areas.map((a) => `<option value="${this._e(a.area_id)}" ${this._lig.comodos[c.nome] === a.area_id ? "selected" : ""}>${this._e(a.name)}</option>`).join("")}</select></label>`).join("")}</div></section>` : ""}
      <div class="acoes"><button class="bt" data-a="lig-salvar">Salvar ligações</button><button class="bt sec" data-a="passo" data-p="2">‹ Voltar</button>
        ${Object.keys(this._cfg?.ligacoes?.luzes || {}).length ? `<button class="bt sec" data-a="passo" data-p="4">Avançar: botões ›</button>` : ""}</div>`;
  }

  async _salvarLigacoes() {
    const luzes = {};
    const tipos = Object.fromEntries(this._luzesDaPlanta().map((l) => [l.nome, l]));
    for (const [n, l] of Object.entries(this._lig.luzes)) {
      if (!tipos[n]) continue; // luz que não está mais nas imagens
      const { origem, ...resto } = l;
      const cor = resto.opcoes?.cor ?? (tipos[n].tipo === "cor" || !!resto.color_entity);
      const energia = resto.opcoes?.energia ?? !!resto.power;
      if (!cor) delete resto.color_entity;
      if (!energia) delete resto.power;
      resto.opcoes = { cor, energia };
      if (resto.entity) luzes[n] = resto;
    }
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/salvar", casa: this._casa,
        config: { ...this._cfg, ligacoes: { luzes, comodos: this._lig.comodos, salvo_em: new Date().toISOString() } } });
      this._cfg = r.config;
      this._msg = { texto: `Ligações salvas: ${Object.keys(luzes).length} luzes. A planta que aparece hoje só muda na etapa 4.` };
    } catch (e) {
      this._msg = { erro: true, texto: e?.message || "Não deu para salvar." };
    }
    this._render();
  }

  /* ---------- etapa 4: botões e aplicar ---------- */

  _pastaImagens() { return `/co_house/arquivos/${this._casa}/imagens/`; }

  _etapa4() {
    const cfg = this._cfg || {};
    if (!cfg.imagens?.base) return `<p class="nota">Primeiro envie as imagens e escolha a planta apagada (etapa 2).</p>`;
    if (!Object.keys(cfg.ligacoes?.luzes || {}).length) return `<p class="nota">Primeiro ligue as luzes às entidades (etapa 3).</p>`;
    const base = this._pastaImagens() + cfg.imagens.base;
    if (!this._baseWH) {
      const im = new Image();
      im.onload = () => { this._baseWH = [im.naturalWidth, im.naturalHeight]; this._render(); };
      im.onerror = () => { this._baseWH = [2560, 1280]; this._render(); };
      im.src = base;
      return `<p class="nota">Carregando a planta…</p>`;
    }
    this._botoes = this._botoes || JSON.parse(JSON.stringify(cfg.botoes || {}));
    const g = CoHouseGerar.planta(cfg, this._pastaImagens(), this._baseWH[0], this._baseWH[1], this._botoes);
    this._gerado = g;
    g.lista.forEach((b) => { if (b.nome === b.chave) b.nome = this._hass.states[b.chave]?.attributes?.friendly_name || b.chave; }); // ar, sensor…: nome do HA
    const vis = g.lista.filter((b) => !b.oculto);
    const sel = g.lista.find((b) => b.chave === this._sel);
    const marca = (b) => {
      const s = b.chave === this._sel ? " sel" : "", k = this._e(b.chave), nome = this._e(b.nome);
      if (b.forma === "retangulo") return `<div class="ar ret${s}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%" title="${nome}">
        <span class="rot">${nome}</span>${["a", "b", "c", "d"].map((c) => `<i class="h ${c}" data-canto="${c}"></i>`).join("")}</div>`;
      if (b.forma === "circulo") return `<div class="ar circ${s}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%" title="${nome}">
        <span class="rot">${nome}</span><i class="h r" data-canto="r"></i></div>`;
      return `<div class="mk${s}${b.aparencia !== "icone" ? " fantasma" : ""}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%" title="${nome}" tabindex="0" role="button" aria-label="Botão ${nome}: arraste"></div>`;
    };
    const seg = (a, atual, ops) => `<div class="seg">${ops.map(([v, r]) => `<button data-a="${a}" data-v="${v}" class="${atual === v ? "on" : ""}">${r}</button>`).join("")}</div>`;
    const num = (k, r, v) => `<label><small>${r}</small><input type="number" step="0.1" data-a="bt-num" data-k="${k}" value="${v}"></label>`;
    const lado = sel ? `<aside class="lado">
        <h3>${this._e(sel.nome)}</h3><small>${this._e(sel.chave)}</small>
        <div class="g"><span>Aparência</span>${seg("bt-ap", sel.aparencia, [["icone", "Ícone"], ["invisivel", "Invisível"], ["hover", "Ao passar o mouse"]])}</div>
        <div class="g"><span>Formato da área de toque</span>${seg("bt-forma", sel.forma, [["ponto", "Ponto"], ["circulo", "Círculo"], ["retangulo", "Retângulo"]])}</div>
        <div class="g"><span>Posição e tamanho (% da planta)</span>
          <div class="linha">${num("x", "X (centro)", sel.x)}${num("y", "Y (centro)", sel.y)}</div>
          ${sel.forma !== "ponto" ? `<div class="linha">${num("w", sel.forma === "circulo" ? "Diâmetro" : "Largura", sel.w)}${sel.forma === "retangulo" ? num("h", "Altura", sel.h) : ""}</div>` : ""}</div>
        <div class="g"><span>Ícone (quando visível)</span><input class="txt" data-a="bt-icone" value="${this._e(sel.icon || "")}" placeholder="mdi:lightbulb"></div>
        <div class="bts"><button class="bt sec" data-a="bt-esconder">Esconder botão</button><button class="bt sec" data-a="bt-padrao">Voltar ao padrão</button></div>
      </aside>` : `<aside class="lado vazio-l"><p class="nota">Clique num botão da planta para escolher a aparência, o formato e o tamanho da área de toque.</p></aside>`;
    return `<p class="nota">Clique num botão para escolher como ele aparece e o formato da área de toque. Arraste para mover; puxe os cantos para
        mudar o tamanho. Os que já existiam continuam no lugar; luz nova aparece na posição da lâmpada no Sweet Home (ou no centro).</p>
      <div class="grade4">
        <div><div class="p4" style="aspect-ratio:${this._baseWH[0]} / ${this._baseWH[1]}">
          <img src="${this._e(base)}" alt="">${vis.map(marca).join("")}</div>
          <div class="leg"><span><i class="l-ic"></i>ícone</span><span><i class="l-fa"></i>ponto invisível</span><span><i class="l-ar"></i>área (círculo / retângulo)</span></div></div>
        ${lado}
      </div>
      <div class="resumo" style="margin-top:12px"><div><b>${g.layers.length}</b> imagens de luz</div><div><b>${vis.length}</b> botões</div>
        ${g.lista.length - vis.length ? `<div class="mudo"><b>${g.lista.length - vis.length}</b> escondidos</div>` : ""}</div>
      <div class="bt-lista">${g.lista.map((b) => `<label class="bt-l"><input type="checkbox" data-a="bt-ver" data-chave="${this._e(b.chave)}" ${b.oculto ? "" : "checked"}>
        <span><b>${this._e(b.nome)}</b><small>${this._e(b.chave)} · ${this._e(b.origem)}${b.forma !== "ponto" ? ` · ${b.forma === "circulo" ? "círculo" : "retângulo"}` : ""}${b.aparencia !== "icone" ? ` · ${b.aparencia === "hover" ? "ao passar o mouse" : "invisível"}` : ""}</small></span></label>`).join("")}</div>
      <div class="aviso">Ao salvar, a planta passa a usar as imagens enviadas na etapa 2 e estes botões. A versão anterior fica guardada no
        histórico do Co-House (dá para voltar).</div>
      <div class="acoes"><button class="bt" data-a="aplicar">Salvar</button><button class="bt sec" data-a="passo" data-p="3">‹ Voltar</button></div>`;
  }

  _botao(chave) {
    const b = this._gerado.lista.find((x) => x.chave === chave);
    return (this._botoes[chave] = { ...(this._botoes[chave] || {}), x: this._botoes[chave]?.x ?? b.x, y: this._botoes[chave]?.y ?? b.y });
  }

  // Arrastar (mover) e puxar cantos (tamanho), com mouse ou dedo; setas movem o selecionado
  _ligarArrastar() {
    const caixa = this.shadowRoot.querySelector(".p4");
    if (!caixa) return;
    const r2 = (v) => Math.round(v * 100) / 100;
    caixa.querySelectorAll(".mk, .ar").forEach((el) => {
      el.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        const chave = el.dataset.chave, canto = ev.target.dataset?.canto;
        const mudouSel = this._sel !== chave;
        this._sel = chave;
        caixa.querySelectorAll(".sel").forEach((x) => x.classList.remove("sel"));
        el.classList.add("sel");
        const r = caixa.getBoundingClientRect(), b = this._botao(chave), ini = { ...b, px: ev.clientX, py: ev.clientY };
        const g = this._gerado.lista.find((x) => x.chave === chave);
        ini.w = b.w ?? g.w; ini.h = b.h ?? g.h;
        el.setPointerCapture(ev.pointerId);
        el.classList.add("arrastando");
        let moveu = false;
        const mover = (e) => {
          moveu = true;
          const dx = ((e.clientX - ini.px) / r.width) * 100, dy = ((e.clientY - ini.py) / r.height) * 100;
          if (!canto) {
            b.x = r2(Math.min(100, Math.max(0, ini.x + dx))); b.y = r2(Math.min(100, Math.max(0, ini.y + dy)));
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
          if (moveu || mudouSel) this._render(); // atualiza os números e o quadro de opções
        };
        el.addEventListener("pointermove", mover);
        el.addEventListener("pointerup", solta, { once: true });
        el.addEventListener("pointercancel", solta, { once: true });
      });
      el.addEventListener("keydown", (ev) => {
        const d = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[ev.key];
        if (!d) return;
        ev.preventDefault();
        const b = this._botao(el.dataset.chave);
        b.x = r2(b.x + d[0]); b.y = r2(b.y + d[1]);
        el.style.left = `${b.x}%`; el.style.top = `${b.y}%`;
      });
    });
  }

  async _aplicar() {
    const g = CoHouseGerar.planta(this._cfg, this._pastaImagens(), this._baseWH[0], this._baseWH[1], this._botoes);
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/salvar", casa: this._casa,
        config: { ...this._cfg, image: g.image, layers: g.layers, icons: g.icons, botoes: this._botoes, aplicado_em: new Date().toISOString() } });
      this._cfg = r.config;
      this._msg = null;
      this._modo = "ver"; // salvou: volta para a planta
      if (this._card) { this._card._casaPedida = undefined; this._card._carregarCasa?.(); }
      this._aviso = "Configurações salvas.";
      clearTimeout(this._avisoT);
      this._avisoT = setTimeout(() => { this._aviso = ""; this.shadowRoot.querySelector(".toast")?.remove(); }, 3500);
    } catch (e) {
      this._msg = { erro: true, texto: e?.message || "Não deu para salvar." };
    }
    this._render();
  }

  async _acao(a, el) {
    if (a === "modo") { this._modo = this._modo === "editar" ? "ver" : "editar"; this._msg = null; if (this._card) { this._card._casaPedida = undefined; this._card._carregarCasa?.(); } this._render(); return; }
    if (a === "menu") { this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })); return; }
    if (a === "arquivo") { const f = el.files?.[0]; if (f) this._importar(f); return; }
    if (a === "passo") { this._passo = +el.dataset.p; this._msg = null; this._apagando = null; this._render(); return; }
    if (a === "imagens") { if (el.files?.length) this._enviarImagens(el.files); return; }
    if (a === "img-tipo" || a === "img-luz" || a === "img-cor") {
      const e = this._esc[el.dataset.k] || {};
      if (a === "img-tipo") {
        if (el.value === "base") Object.values(this._esc).forEach((x) => { if (x.tipo === "base") x.tipo = "nao"; }); // só uma planta apagada
        e.tipo = el.value;
        if (["acesa", "cor", "mapa"].includes(e.tipo) && !e.luz) e.luz = this._sugerir(el.dataset.k, this._cfg?.sh3d?.luzes || []).luz;
      }
      if (a === "img-luz") e.luz = el.value.trim();
      if (a === "img-cor") e.cor = el.value.trim();
      this._esc[el.dataset.k] = e;
      this._render();
      return;
    }
    if (a === "img-apagar") {
      const k = el.dataset.k;
      if (this._apagando !== k) { this._apagando = k; this._render(); return; } // 2º toque confirma
      this._apagando = null;
      try { await this._hass.connection.sendMessagePromise({ type: "co_house/imagem_apagar", casa: this._casa, arquivo: k }); delete this._esc[k]; }
      catch (e) { this._msg = { erro: true, texto: e?.message || "Não deu para apagar." }; }
      await this._carregarImagens();
      return;
    }
    if (a === "img-salvar") { await this._salvarImagens(); return; }
    if (a === "lig") { const l = el.dataset.l; this._lig.luzes[l] = { ...(this._lig.luzes[l] || {}), [el.dataset.c]: el.value.trim() }; delete this._lig.luzes[l].origem; this._render(); return; }
    if (a === "com") { this._lig.comodos[el.dataset.c] = el.value; return; }
    if (a === "lig-op") { const l = el.dataset.l; const lig = this._lig.luzes[l] = { ...(this._lig.luzes[l] || {}) }; lig.opcoes = { ...(lig.opcoes || {}), [el.dataset.o]: el.checked }; this._render(); return; }
    if (a === "lig-salvar") { await this._salvarLigacoes(); return; }
    if (a === "bt-ver") { this._botoes[el.dataset.chave] = { ...(this._botoes[el.dataset.chave] || {}), oculto: !el.checked }; this._render(); return; }
    if (a === "aplicar") { await this._aplicar(); return; }
    if (a === "bt-ap" || a === "bt-forma") { const b = this._botao(this._sel); b[a === "bt-ap" ? "aparencia" : "forma"] = el.dataset.v; this._render(); return; }
    if (a === "bt-num") { const v = parseFloat(String(el.value).replace(",", ".")); if (Number.isFinite(v)) this._botao(this._sel)[el.dataset.k] = Math.max(0, Math.min(100, v)); this._render(); return; }
    if (a === "bt-icone") { this._botao(this._sel).icon = el.value.trim(); this._render(); return; }
    if (a === "bt-esconder") { this._botao(this._sel).oculto = true; this._sel = null; this._render(); return; }
    if (a === "bt-padrao") { const k = this._sel; const { oculto } = this._botoes[k] || {}; delete this._botoes[k]; if (oculto) this._botoes[k] = { oculto }; this._render(); return; }
    if (a === "camera") { if (this._imp) this._imp.camera = el.value; this._desenharPrevia(); return; }
    if (a === "descartar") { this._imp = null; this._msg = null; this._render(); return; }
    if (a === "salvar") {
      const { dados, camera, arquivo } = this._imp;
      const cam = dados.cameras.find((c) => c.nome === camera);
      const sh3d = { ...dados, camera: cam, arquivo, importado_em: new Date().toISOString() };
      try {
        const r = await this._hass.connection.sendMessagePromise({ type: "co_house/salvar", casa: this._casa, config: { ...this._cfg, sh3d } });
        this._cfg = r.config;
        this._imp = null;
        this._msg = { texto: "Importação salva. Agora envie as imagens (etapa 2)." };
      } catch (e) {
        this._msg = { erro: true, texto: e?.message || "Não deu para salvar." };
      }
      this._render();
    }
  }
}

CoHousePanel.css = `
  :host { display: block; height: 100%; background: var(--primary-background-color); color: var(--primary-text-color); font-family: var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif); }
  .topo { display: flex; align-items: center; gap: 8px; height: var(--header-height, 56px); padding: 0 12px 0 4px; box-sizing: border-box;
          background: var(--app-header-background-color, var(--primary-color)); color: var(--app-header-text-color, #fff); border-bottom: var(--app-header-border-bottom, none); }
  .topo h1 { flex: 1; margin: 0 0 0 8px; font-size: 20px; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .topo h1 span { opacity: .75; }
  .bt { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 14px; border-radius: 18px; border: 0; cursor: pointer;
        background: var(--primary-color); color: var(--text-primary-color, #fff); font: 500 14px/1 inherit; }
  .topo .bt { background: rgba(255,255,255,.16); color: inherit; }
  .bt.sec { background: transparent; color: var(--primary-color); border: 1px solid var(--divider-color); }
  .topo .bt.sec { color: inherit; border-color: rgba(255,255,255,.4); }
  .bt:focus-visible, select:focus-visible, .solta:focus-within { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  main.ver { height: calc(100% - var(--header-height, 56px)); }
  main.ver.cheia { height: 100%; }
  .flut { position: fixed; z-index: 40; top: calc(10px + env(safe-area-inset-top, 0px)); left: 10px; right: 10px; display: flex; justify-content: space-between; pointer-events: none; }
  .fb { pointer-events: auto; width: 42px; height: 42px; display: grid; place-items: center; border-radius: 50%; border: 1px solid rgba(255,255,255,.22);
        background: rgba(0,0,0,.38); color: #fff; cursor: pointer; backdrop-filter: blur(6px); --mdc-icon-size: 22px; }
  .fb:hover { background: rgba(0,0,0,.55); }
  .fb:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .toast { position: fixed; z-index: 50; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); padding: 10px 18px;
           border-radius: 22px; background: var(--success-color, #43a047); color: #fff; font-weight: 500; box-shadow: 0 6px 20px rgba(0,0,0,.35); }
  .planta { height: 100%; }
  main.editor { max-width: 1100px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
  .vazio { max-width: 440px; margin: 12vh auto; padding: 0 16px; text-align: center; }
  .vazio h2 { font-weight: 500; }
  .passos { display: flex; flex-wrap: wrap; gap: 8px; list-style: none; padding: 0; margin: 0 0 16px; }
  .passos li { display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 16px; background: var(--card-background-color); border: 1px solid var(--divider-color); font-size: 14px; }
  .passos li b { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--divider-color); font-size: 12px; }
  .passos li.on { border-color: var(--primary-color); }
  .passos li.on b { background: var(--primary-color); color: var(--text-primary-color, #fff); }
  .passos li.breve { opacity: .6; }
  .passos small { color: var(--secondary-text-color); }
  .etapa { background: var(--card-background-color); border-radius: var(--ha-card-border-radius, 12px); border: 1px solid var(--divider-color); padding: 16px 20px 20px; }
  .etapa h2 { margin: 0 0 12px; font-size: 18px; font-weight: 500; }
  .solta { display: grid; gap: 6px; padding: 28px 20px; border: 2px dashed var(--divider-color); border-radius: 12px; text-align: center; cursor: pointer; }
  .solta.sobre { border-color: var(--primary-color); background: rgba(3,169,244,.06); }
  .solta span, .nota, .legenda { color: var(--secondary-text-color); font-size: 13px; line-height: 1.45; }
  .resumo { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-bottom: 12px; font-size: 14px; }
  .resumo b { font-size: 18px; margin-right: 4px; }
  .resumo .mudo { color: var(--secondary-text-color); }
  .bloco { margin-top: 16px; }
  .bloco h3 { margin: 0 0 4px; font-size: 15px; font-weight: 500; }
  select { min-height: 36px; padding: 0 8px; border-radius: 8px; border: 1px solid var(--divider-color); background: var(--card-background-color); color: inherit; font: inherit; }
  .previa { position: relative; margin-top: 10px; border-radius: 8px; overflow: hidden; background: #101010; line-height: 0; }
  .previa img { width: 100%; display: block; }
  .previa canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .semimg { position: absolute; inset: 0; display: grid; place-items: center; padding: 16px; color: #aaa; font-size: 13px; line-height: 1.4; text-align: center; }
  .legenda i { display: inline-block; width: 14px; height: 3px; margin: 0 4px 3px 10px; vertical-align: middle; }
  .legenda i.l1 { background: rgb(255,70,70); } .legenda i.l2 { background: rgb(0,220,255); } .legenda i.l3 { background: rgb(255,210,80); height: 8px; width: 8px; border-radius: 50%; }
  .colunas { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 0 24px; }
  .colunas ul { margin: 6px 0 0; padding: 0; list-style: none; columns: 2 160px; font-size: 14px; }
  .colunas li { padding: 3px 0; break-inside: avoid; }
  .colunas small { color: var(--secondary-text-color); margin-left: 6px; }
  .colunas i.sem { color: var(--secondary-text-color); font-style: normal; font-size: 12px; }
  .acoes { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 20px; }
  .bt[disabled] { opacity: .45; cursor: default; }
  .p4 { position: relative; margin-top: 10px; border-radius: 8px; overflow: hidden; background: #101010; touch-action: none; }
  .p4 img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; user-select: none; -webkit-user-drag: none; }
  .mk { position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; cursor: grab; touch-action: none;
        background: rgba(3,169,244,.9); border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.6); }
  .mk.arrastando { cursor: grabbing; transform: scale(1.25); }
  .mk.fantasma { background: rgba(255,255,255,.08); border-style: dashed; }
  .mk.sel, .ar.sel { outline: 3px solid #ffd27a; outline-offset: 2px; }
  .grade4 { display: grid; grid-template-columns: minmax(0, 1fr) 290px; gap: 16px; align-items: start; }
  .ar { position: absolute; transform: translate(-50%, -50%); cursor: move; touch-action: none; border: 2px dashed rgba(255,210,80,.95); background: rgba(255,210,80,.10); box-sizing: border-box; }
  .ar.circ { aspect-ratio: 1; border-radius: 50%; border-color: rgba(120,220,140,.95); background: rgba(120,220,140,.10); }
  .ar.ret { border-radius: 4px; }
  .ar.sel { border-style: solid; outline: none; box-shadow: 0 0 0 1px rgba(0,0,0,.6); }
  .ar .rot { position: absolute; left: 6px; top: 4px; font-size: 12px; font-weight: 600; color: #ffd250; text-shadow: 0 1px 2px #000; white-space: nowrap; pointer-events: none; }
  .ar.circ .rot { left: 50%; top: 50%; transform: translate(-50%, -50%); color: #78dc8c; }
  .ar .h { position: absolute; width: 12px; height: 12px; background: #ffd250; border: 2px solid #111; border-radius: 3px; touch-action: none; }
  .ar .h.a { left: -7px; top: -7px; cursor: nwse-resize; } .ar .h.b { right: -7px; top: -7px; cursor: nesw-resize; }
  .ar .h.c { left: -7px; bottom: -7px; cursor: nesw-resize; } .ar .h.d { right: -7px; bottom: -7px; cursor: nwse-resize; }
  .ar .h.r { right: -7px; top: 50%; margin-top: -7px; border-radius: 50%; background: #78dc8c; cursor: ew-resize; }
  .lado { background: var(--secondary-background-color, rgba(0,0,0,.15)); border: 1px solid var(--divider-color); border-radius: 10px; padding: 14px; }
  .lado h3 { margin: 0; font-size: 15px; font-weight: 500; } .lado > small { color: var(--secondary-text-color); font-size: 12px; word-break: break-all; }
  .lado .g { margin-top: 12px; } .lado .g > span { display: block; font-size: 12px; color: var(--secondary-text-color); margin-bottom: 4px; }
  .seg { display: flex; border: 1px solid var(--divider-color); border-radius: 8px; overflow: hidden; }
  .seg button { flex: 1; padding: 7px 4px; border: 0; border-right: 1px solid var(--divider-color); background: none; color: inherit; font: 500 13px/1.2 inherit; cursor: pointer; }
  .seg button:last-child { border-right: 0; } .seg button.on { background: rgba(3,169,244,.2); color: var(--primary-color); }
  .linha { display: flex; gap: 8px; margin-top: 6px; } .linha label { flex: 1; display: grid; gap: 2px; } .linha small { color: var(--secondary-text-color); font-size: 12px; }
  .lado input { width: 100%; box-sizing: border-box; min-height: 32px; border-radius: 8px; border: 1px solid var(--divider-color); background: var(--card-background-color); color: inherit; padding: 0 8px; font: inherit; }
  .lado .bts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
  .leg { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 8px; font-size: 12px; color: var(--secondary-text-color); }
  .leg i { display: inline-block; width: 12px; height: 12px; margin-right: 5px; vertical-align: -2px; border-radius: 50%; }
  .leg .l-ic { background: rgba(3,169,244,.9); } .leg .l-fa { border: 2px dashed #fff; } .leg .l-ar { border: 2px dashed #ffd250; border-radius: 3px; }
  @media (max-width: 900px) { .grade4 { grid-template-columns: 1fr; } }
  .mk:focus-visible { outline: 3px solid #ffd27a; outline-offset: 2px; }
  .bt-lista { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px 16px; margin-top: 8px; }
  .bt-l { display: flex; gap: 8px; align-items: flex-start; cursor: pointer; }
  .bt-l span { display: grid; min-width: 0; }
  .bt-l b { font-weight: 500; font-size: 14px; }
  .bt-l small { color: var(--secondary-text-color); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .aviso { margin-top: 16px; padding: 10px 12px; border-radius: 8px; background: rgba(255,193,7,.1); border: 1px solid rgba(255,193,7,.35); font-size: 13px; line-height: 1.45; }
  .lig-lista { display: grid; gap: 6px; margin-top: 8px; }
  .lig-l { display: grid; grid-template-columns: minmax(200px, 1fr) minmax(0, 2.2fr); gap: 12px; align-items: start;
           padding: 10px 12px; border: 1px solid var(--divider-color); border-radius: 10px; }
  .lig-n { display: grid; gap: 2px; min-width: 0; }
  .lig-n b { font-weight: 500; }
  .lig-n small, .lig-c small { color: var(--secondary-text-color); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ops { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 4px; }
  .op { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; cursor: pointer; }
  .lig-cs { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
  .lig-c { display: grid; gap: 2px; min-width: 0; }
  .lig-c span, .com-l span { font-size: 12px; color: var(--secondary-text-color); }
  .pick { position: relative; }
  .pick input { width: 100%; box-sizing: border-box; min-height: 36px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--divider-color);
                background: var(--card-background-color); color: inherit; font: inherit; }
  .pick input.ruim { border-color: var(--error-color, #db4437); }
  .pick-l { position: absolute; z-index: 5; left: 0; right: 0; top: calc(100% + 2px); max-height: 280px; overflow: auto; border-radius: 8px;
            background: var(--card-background-color); border: 1px solid var(--divider-color); box-shadow: 0 8px 24px rgba(0,0,0,.35); }
  .pick-l button { display: grid; width: 100%; padding: 7px 10px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .pick-l button:hover, .pick-l button.on { background: rgba(3,169,244,.14); }
  .pick-l b { font-weight: 500; font-size: 14px; }
  .pick-l small { color: var(--secondary-text-color); font-size: 12px; }
  .pick-v { padding: 10px; color: var(--secondary-text-color); font-size: 13px; }
  .lig-c small.erro { color: var(--error-color, #db4437); }
  .com-lista { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px 16px; margin-top: 8px; }
  .com-l { display: grid; gap: 2px; }
  @media (max-width: 900px) { .lig-l { grid-template-columns: 1fr; } .lig-cs { grid-template-columns: 1fr; } }
  .passos li button { display: flex; align-items: center; gap: 8px; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  .img-lista { display: grid; gap: 6px; margin-top: 8px; }
  .img-l { display: grid; grid-template-columns: 96px minmax(0, 1fr) 190px minmax(140px, 220px) 110px 64px; gap: 10px; align-items: center;
           padding: 6px; border: 1px solid var(--divider-color); border-radius: 10px; }
  .img-l.mudo { opacity: .55; }
  .img-l img { width: 96px; height: 48px; object-fit: cover; border-radius: 6px; background: #101010; }
  .img-n { min-width: 0; display: grid; }
  .img-n b { font-weight: 500; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .img-n small { color: var(--secondary-text-color); font-size: 12px; }
  .img-l input { min-height: 34px; padding: 0 8px; border-radius: 8px; border: 1px solid var(--divider-color); background: var(--card-background-color); color: inherit; font: inherit; width: 100%; box-sizing: border-box; }
  .img-l select { width: 100%; }
  .x { min-height: 34px; border-radius: 8px; border: 1px solid var(--divider-color); background: none; color: var(--secondary-text-color); cursor: pointer; font: inherit; }
  .x.sim { color: #fff; background: var(--error-color, #db4437); border-color: transparent; }
  @media (max-width: 900px) {
    .img-l { display: flex; flex-wrap: wrap; gap: 8px; }
    .img-l img { width: 72px; height: 40px; flex: none; }
    .img-n { flex: 1 1 calc(100% - 90px); }
    .img-l select, .img-l input { flex: 1 1 calc(50% - 4px); width: auto; min-width: 0; }
    .img-l > span { display: none; }
    .x { flex: 0 0 64px; margin-left: auto; }
  }
  .ok { color: var(--success-color, #43a047); }
  .erro { color: var(--error-color, #db4437); }
  @media (max-width: 600px) { main.editor { padding: 8px; } .etapa { padding: 12px; } }
`;

if (!customElements.get("co-house-panel")) customElements.define("co-house-panel", CoHousePanel);
