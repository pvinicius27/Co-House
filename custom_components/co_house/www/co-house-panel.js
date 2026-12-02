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
  function luzes(cfg, todas) {
    const lig = cfg.ligacoes?.luzes || {};
    const m = new Map();
    for (const i of cfg.imagens?.itens || []) {
      const l = m.get(i.luz) || { nome: i.luz, itens: [] };
      l.itens.push(i);
      m.set(i.luz, l);
    }
    for (const [nome, g] of Object.entries(lig)) if (g?.extra && !m.has(nome)) m.set(nome, { nome, itens: [], extra: true }); // botão novo sem imagem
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

    // camadas
    const layers = [];
    for (const l of ls) {
      if (!l.entity) continue;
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
    const r2 = (v) => Math.round(v * 100) / 100;
    for (const ic0 of cfg.icons || []) {
      const { oculto: _o, ...ic } = ic0;
      const luz = ls.find((l) => l.entity && ic.entity === l.entity) || ls.find((l) => l.entity && representa(ic, l.entity));
      const chave = ic.entity;
      const b = botoes[chave] || {};
      const j = jeito(b, ic);
      lista.push({ chave, nome: luz?.nome || ic.entity, luz: luz?.nome, imagens: luz?.itens.length || 0, x: b.x ?? ic.x, y: b.y ?? ic.y, oculto: !!b.oculto, origem: "planta atual", ...j });
      const pronto = aplicarJeito(energia({ ...ic, x: b.x ?? ic.x, y: b.y ?? ic.y }, luz && luz.entity === ic.entity ? luz.lig : null), j);
      icons.push(b.oculto ? { ...pronto, oculto: true } : pronto); // excluído fica guardado (o card não mostra) para poder voltar
    }
    const feitos = new Set(), novas = [];
    for (const l of ls) {
      if (l.entity && (cfg.icons || []).some((ic) => representa(ic, l.entity))) continue;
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
      const j = jeito(b, l.rgb ? { icon: "mdi:led-strip-variant" } : null);
      lista.push({ chave: l.chave, nome: l.nome, luz: l.nome, imagens: l.itens.length, extra: !!l.extra, semEntidade: !l.entity, x, y, oculto: !!b.oculto, origem, ...j });
      if (b.oculto || !l.entity) continue;
      let ic = { entity: l.entity, x, y, color: "white" };
      if (l.rgb) Object.assign(ic, { kind: "rgb", icon: "mdi:led-strip-variant" });
      if (l.lig.opcoes?.energia && l.lig.power && (l.rgb || "desligar" in l.lig)) {
        ic.power = l.lig.power;
        if (l.lig.desligar === "lampada") ic.light_only = true;
      }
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
    window.addEventListener("keydown", (ev) => this._tecla(ev));
  }

  // Ctrl+Z desfaz e Ctrl+Y (ou Ctrl+Shift+Z) refaz na etapa Planta; dentro de um campo de texto vale o do campo
  _tecla(ev) {
    if (!this.isConnected || this._modo !== "editar" || this._passo !== 3) return;
    const alvo = ev.composedPath?.()[0];
    if (alvo && (/^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName) || alvo.isContentEditable)) return;
    if ((ev.key === "Delete" || ev.key === "Backspace") && this._sel && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      // Delete apaga o que está selecionado (dá para voltar com Ctrl+Z)
      ev.preventDefault();
      const s = String(this._sel);
      if (s.startsWith("med:")) this._acaoPlanta("med-excluir", { dataset: { m: s.slice(4) } });
      else if (s.startsWith("ex:")) this._acaoPlanta("ex-esconder", { dataset: { x: s.slice(3) } });
      else this._acaoPlanta("bt-excluir", { dataset: {} });
      return;
    }
    if (!(ev.ctrlKey || ev.metaKey)) return;
    const k = String(ev.key).toLowerCase();
    if (k !== "z" && k !== "y") return;
    ev.preventDefault();
    this._voltar(k === "y" || ev.shiftKey ? 1 : -1);
  }

  _estadoPlanta() { return JSON.stringify([this._esc, this._lig, this._botoes, this._icons, this._meds, this._extras]); }

  _empilhar(antes) {
    if (!antes || antes === this._estadoPlanta()) return;
    (this._desf = this._desf || []).push(antes);
    if (this._desf.length > 80) this._desf.shift();
    this._ref = [];
    const d = this.shadowRoot.querySelector('[data-a="desfazer"]'), r = this.shadowRoot.querySelector('[data-a="refazer"]');
    if (d) d.disabled = false;
    if (r) r.disabled = true;
  }

  _voltar(dir) {
    this._desf = this._desf || [];
    this._ref = this._ref || [];
    const de = dir < 0 ? this._desf : this._ref, para = dir < 0 ? this._ref : this._desf;
    if (!de.length) return;
    para.push(this._estadoPlanta());
    [this._esc, this._lig, this._botoes, this._icons, this._meds, this._extras] = JSON.parse(de.pop());
    this._render();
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
      <main class="${editar ? `editor${this._passo === 3 ? " larga" : ""}` : temPlanta ? "ver cheia" : "ver"}">${this._cfg === null ? `<p class="vazio">Carregando…</p>` : editar ? this._editor() : this._ver()}</main>
      ${this._aviso ? `<div class="toast" role="status">${this._e(this._aviso)}</div>` : ""}
      ${this._zoom && editar ? `<div class="zoom" data-a="zoom-fechar" role="dialog" aria-label="${this._e(this._zoomNome)}"><img src="${this._e(this._zoom)}" alt=""><span>${this._e(this._zoomNome)} · toque para fechar</span></div>` : ""}`;
    this._menu();
    if (!editar && this._cfg?.image) this._montarCard();
    if (editar && this._imp) this._desenharPrevia();
    if (editar && this._passo > 3) this._passo = 3;
    if (editar && this._passo === 3) { this._ligarBuscas(); this._ligarArrastar(); }
    this.shadowRoot.querySelectorAll("[data-a]").forEach((el) => el.addEventListener(el.tagName === "SELECT" || el.tagName === "INPUT" || el.tagName === "TEXTAREA" ? "change" : "click", (ev) => this._acao(el.dataset.a, el, ev)));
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
    const passos = ["Sweet Home 3D", "Imagens", "Planta"];
    const passo = Math.min(this._passo || 1, 3), prontas = 3;
    const nav = `<ol class="passos">${passos.map((p, i) => i < prontas
      ? `<li class="${i + 1 === passo ? "on" : ""}"><button data-a="passo" data-p="${i + 1}" ${i + 1 === passo ? 'aria-current="step"' : ""}><b>${i + 1}</b>${p}</button></li>`
      : `<li class="breve"><b>${i + 1}</b>${p} <small>em breve</small></li>`).join("")}</ol>`;
    const aviso = this._msg ? `<p class="${this._msg.erro ? "erro" : "ok"}">${this._e(this._msg.texto)}</p>` : "";
    if (passo === 2) return `${nav}<section class="etapa"><h2>2. Imagens</h2>${aviso}${this._etapa2()}</section>`;
    if (passo === 3) return `${nav}<section class="etapa"><h2>3. Planta</h2>${aviso}${this._etapaPlanta()}</section>`;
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
        <select data-a="camera">${[["Pontos de vista salvos no projeto", cams.filter((c) => c.tipo === "storedCamera")],
          ["Posição atual da câmera (não salva)", cams.filter((c) => c.tipo !== "storedCamera")]].filter(([, l]) => l.length).map(([g, l]) =>
          `<optgroup label="${g}">${l.map((c) => `<option ${c.nome === camSel ? "selected" : ""}>${this._e(c.nome)}</option>`).join("")}</optgroup>`).join("")}</select>
        <p class="nota">Escolha o ponto de vista que você usou para renderizar as imagens (no Sweet Home: os pontos de vista salvos com nome).</p>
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
        <button class="img-ver" data-a="img-ver" data-k="${k}" title="Ver grande"><img src="${this._e(url)}" alt="${k}" loading="lazy"></button>
        <div class="img-n"><b title="${k}">${this._e(this._nomeDoArquivo(im.arquivo))}</b><small title="${k}">${k} · ${(im.tamanho / 1e6).toFixed(1)} MB</small></div>
        <select data-a="img-tipo" data-k="${k}" aria-label="O que é ${k}">
          <option value="base" ${e.tipo === "base" ? "selected" : ""}>Planta apagada (fundo)</option>
          <option value="acesa" ${e.tipo === "acesa" ? "selected" : ""}>Luz acesa</option>
          <option value="cor" ${e.tipo === "cor" ? "selected" : ""}>Luz acesa numa cor</option>
          <option value="mapa" ${e.tipo === "mapa" ? "selected" : ""}>Mapa de Led RGB</option>
          <option value="nao" ${e.tipo === "nao" ? "selected" : ""}>Não usar</option>
        </select>
        ${["acesa", "cor", "mapa"].includes(e.tipo) ? `<label class="img-luz"><small class="so-cel">Luz</small><input list="co-nomes" data-a="img-luz" data-k="${k}" value="${this._e(e.luz || "")}"
          placeholder="Nome da luz" aria-label="Luz de ${k}"></label>` : `<span class="vazio-c">—</span>`}
        ${e.tipo === "cor" ? `<label class="img-luz"><small class="so-cel">Cor</small><input data-a="img-cor" data-k="${k}" value="${this._e(e.cor || "")}" placeholder="Ex.: Amarela" aria-label="Cor de ${k}"></label>` : `<span class="vazio-c">—</span>`}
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
        <ol class="como"><li>Escolha qual imagem é a <b>planta apagada</b> (o fundo, com tudo apagado).</li>
          <li>Em cada imagem acesa, confira o <b>nome da luz</b>: imagens com o mesmo nome viram <b>um botão só</b> (ex.: as três cores da sala).</li>
          <li>O que não for usar, marque <b>Não usar</b>. Toque na miniatura para ver a imagem grande.</li></ol>
        <datalist id="co-nomes">${nomes.map((n) => `<option value="${this._e(n)}"></option>`).join("")}</datalist>
        <div class="img-lista">
          <div class="img-cab" aria-hidden="true"><span>Imagem</span><span>Arquivo</span><span>O que é</span><span>Luz (nome do botão)</span><span>Cor</span><span></span></div>
          ${this._gruposImagens(linha)}
        </div>
        <div class="acoes"><button class="bt" data-a="img-salvar" ${base ? "" : "disabled"}>Salvar imagens</button>
          <button class="bt sec" data-a="img-avancar" ${base ? "" : "disabled"}>Salvar e avançar: planta ›</button>
          <button class="bt sec" data-a="passo" data-p="1">‹ Voltar</button></div>` : `<p class="nota">Nenhuma imagem enviada ainda.</p>`}`;
  }

  // Lista da etapa 2 agrupada: planta apagada, uma caixa por luz (as imagens dela) e as não usadas
  _gruposImagens(linha) {
    let base = null;
    const grupos = new Map(), nao = [];
    for (const im of this._imgs) {
      const e = this._esc[im.arquivo] || { tipo: "nao" };
      if (e.tipo === "base") base = im;
      else if (!["acesa", "cor", "mapa"].includes(e.tipo)) nao.push(im);
      else {
        const n = (e.luz || "").trim() || "(sem nome)";
        if (!grupos.has(n)) grupos.set(n, []);
        grupos.get(n).push(im);
      }
    }
    const caixa = (tit, sub, corpo, cls = "") => `<section class="img-g ${cls}"><h4>${tit}${sub ? ` <small>${sub}</small>` : ""}</h4>${corpo}</section>`;
    let html = caixa("Planta apagada", "o fundo da planta, com tudo apagado",
      base ? linha(base) : `<p class="erro img-falta">Falta escolher: em "O que é", marque <b>Planta apagada (fundo)</b> na imagem certa.</p>`, "base");
    const ordem = [...grupos.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
    if (ordem.length) html += `<h3 class="img-sec">Luzes <small>${ordem.length} ${ordem.length === 1 ? "botão" : "botões"} na planta</small></h3>`;
    for (const [n, ims] of ordem) {
      const es = ims.map((im) => this._esc[im.arquivo]);
      const cores = es.filter((e) => e.tipo === "cor").map((e) => e.cor || "?");
      const info = [`${ims.length} ${ims.length === 1 ? "imagem" : "imagens"}`, cores.length ? `cores: ${cores.join(", ")}` : "",
        es.some((e) => e.tipo === "mapa") ? "Led RGB" : ""].filter(Boolean).join(" · ");
      html += caixa(`💡 ${this._e(n)}`, this._e(info), ims.map(linha).join(""));
    }
    if (nao.length) html += caixa("Não usadas", "ficam guardadas, mas fora da planta", nao.map(linha).join(""), "nao");
    return html;
  }

  async _salvarImagens() {
    const base = Object.entries(this._esc).find(([, e]) => e.tipo === "base")?.[0];
    const itens = Object.entries(this._esc).filter(([, e]) => ["acesa", "cor", "mapa"].includes(e.tipo))
      .map(([arquivo, e]) => ({ arquivo, tipo: e.tipo, luz: (e.luz || this._nomeDoArquivo(arquivo, true)).trim(), ...(e.tipo === "cor" ? { cor: e.cor || "" } : {}) }));
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/salvar", casa: this._casa,
        config: { ...this._cfg, imagens: { base, itens, salvo_em: new Date().toISOString() } } });
      this._cfg = r.config;
      this._msg = { texto: `Imagens salvas: planta apagada + ${itens.length} ligadas a luzes. A planta que aparece hoje só muda ao salvar a etapa 3.` };
    } catch (e) {
      this._msg = { erro: true, texto: e?.message || "Não deu para salvar." };
    }
    this._render();
  }

  /* ---------- etapa 3: planta (botões, entidades, medidores e quadros numa tela só) ---------- */

  // As luzes da planta: uma por nome nas imagens (escolhas da etapa 2, ainda não salvas também) + botões novos sem imagem
  _luzesDaPlanta() {
    const itens = this._esc
      ? Object.entries(this._esc).filter(([, e]) => ["acesa", "cor", "mapa"].includes(e.tipo))
        .map(([arquivo, e]) => ({ arquivo, tipo: e.tipo, cor: e.cor, luz: (e.luz || this._nomeDoArquivo(arquivo, true)).trim() }))
      : (this._cfg?.imagens?.itens || []);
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
    for (const c of this._cfg?.sh3d?.comodos || []) {
      if (lig.comodos[c.nome] !== undefined) continue;
      // área com as mesmas palavras; senão a que tiver mais da metade das palavras do cômodo ("Sala de Jantar" → "Sala de Estar/Jantar")
      const pc = this._palavras(c.nome);
      let a = null, nota = 0;
      for (const x of this._areas) {
        const pa = this._palavras(x.name);
        const n = pc.filter((w) => pa.includes(w)).length / pc.length - (pa.length - pc.length) * 0.01;
        if (n > nota) { nota = n; a = x; }
      }
      lig.comodos[c.nome] = a && nota >= 0.49 ? a.area_id : "";
    }
    this._lig = lig;
    this._preparando = false;
    this._render();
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
      const nome = st.attributes?.friendly_name || id;
      return { id, nome, area, dominio: id.split(".")[0], busca: this._palavras(`${nome} ${id.replace(/[._]/g, " ")} ${area}`).join(" ") };
    });
    this._indexando = false;
    this._render();
  }

  // Campo de entidade com busca (nome, código ou área), filtrado pelo tipo que cabe nesse campo
  _campoBusca(attrs, v, rotulo, dominios) {
    const st = v ? this._hass.states[v] : null;
    return `<label class="lig-c"><span>${rotulo}</span>
      <div class="pick"><input ${attrs} data-pick="${dominios.join(",")}" value="${this._e(v)}"
        placeholder="Procure pelo nome ou área" class="${v && !st ? "ruim" : ""}" spellcheck="false" autocomplete="off"><div class="pick-l" hidden></div></div>
      ${v && !st ? `<small class="erro">não existe no HA</small>` : st ? `<small>${this._e(st.attributes?.friendly_name || "")} · ${this._e(st.state)}${st.attributes?.unit_of_measurement ? ` ${this._e(st.attributes.unit_of_measurement)}` : ""}</small>` : ""}</label>`;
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
      if (resto.entity || resto.extra || !paraSalvar) luzes[n] = resto;
    }
    return luzes;
  }

  // A configuração como ficaria com o que está na tela (imagens da etapa 2 + ligações + botões)
  _cfgTrabalho(paraSalvar) {
    const esc = this._esc || {};
    const itens = Object.entries(esc).filter(([, e]) => ["acesa", "cor", "mapa"].includes(e.tipo))
      .map(([arquivo, e]) => ({ arquivo, tipo: e.tipo, luz: (e.luz || this._nomeDoArquivo(arquivo, true)).trim(), ...(e.tipo === "cor" ? { cor: e.cor || "" } : {}) }));
    const base = Object.entries(esc).find(([, e]) => e.tipo === "base")?.[0] || this._cfg?.imagens?.base;
    return { ...this._cfg, imagens: { ...(this._cfg?.imagens || {}), base, itens },
      ligacoes: { ...(this._cfg?.ligacoes || {}), luzes: this._ligLimpa(paraSalvar), comodos: this._lig?.comodos || {} }, icons: this._icons || [] };
  }

  _iniciarTrabalho() {
    const cfg = this._cfg || {};
    const copia = (v) => JSON.parse(JSON.stringify(v));
    this._botoes = this._botoes || copia(cfg.botoes || {});
    this._icons = this._icons || copia(cfg.icons || []);
    this._meds = this._meds || copia(cfg.medidores || []);
    if (!this._extras) {
      const def = (k, x, y) => ({ x: cfg[k]?.x ?? x, y: cfg[k]?.y ?? y, escala: Number(cfg[k]?.escala) || 1 });
      this._extras = {
        saudacao: { mostrar: cfg.mostrar_saudacao !== false, ...def("saudacao_pos", cfg.greeting_left ?? 14.5, cfg.greeting_top ?? 14), op: { ...(cfg.saudacao_opcoes || {}) } },
        luzes: { mostrar: cfg.mostrar_luzes !== false, ...def("luzes_pos", 50, 92), op: { ...(cfg.luzes_opcoes || {}) } },
      };
    }
    if (this._ladoW === undefined) {
      let w = 400;
      try { w = Number(localStorage.getItem("co_house_lado_w")) || 400; } catch (e) { /* sem armazenamento: padrão */ }
      this._ladoW = Math.min(760, Math.max(320, w));
    }
  }

  // Sem Sweet Home: o botão vai para a parte que clareia na imagem acesa (comparada com a planta apagada)
  async _autoPosicionar(lista) {
    this._autoPos = this._autoPos || {};
    this._autoTentou = this._autoTentou || new Set();
    const faltam = lista.filter((b) => b.origem === "fileira (arraste)" && b.luz && !this._autoTentou.has(b.luz));
    if (!faltam.length || this._autoRodando) return;
    this._autoRodando = true;
    const W = 320, H = 160;
    const ler = (arq) => new Promise((ok) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement("canvas"); c.width = W; c.height = H;
        const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H);
        try { ok(g.getImageData(0, 0, W, H).data); } catch (e) { ok(null); }
      };
      im.onerror = () => ok(null);
      im.src = `${this._imgUrl}${encodeURIComponent(arq)}`;
    });
    const baseArq = Object.entries(this._esc || {}).find(([, e]) => e.tipo === "base")?.[0];
    const base = baseArq ? await ler(baseArq) : null;
    let achou = false;
    for (const b of faltam) {
      this._autoTentou.add(b.luz);
      const arq = Object.entries(this._esc || {}).find(([, e]) => ["acesa", "cor", "mapa"].includes(e.tipo) && (e.luz || "").trim() === b.luz)?.[0];
      const px = base && arq ? await ler(arq) : null;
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
    this._autoRodando = false;
    if (achou && this._passo === 3 && this._modo === "editar") this._render();
  }

  _etapaPlanta() {
    this._carregarSeletorIcones();
    const cfg = this._cfg || {};
    const carregando = (t) => `<p class="nota">${t}</p>`;
    if (!this._imgs) { this._carregarImagens(); return carregando("Carregando as imagens…"); }
    const baseArq = Object.entries(this._esc || {}).find(([, e]) => e.tipo === "base")?.[0] || cfg.imagens?.base;
    if (!baseArq) return carregando("Primeiro envie as imagens e escolha a planta apagada (etapa 2).");
    if (!this._lig) { this._prepararEtapa3(); return carregando("Carregando as entidades…"); }
    if (!this._ents) { this._indiceEntidades(); return carregando("Carregando as entidades…"); }
    const base = this._pastaImagens() + baseArq;
    if (!this._baseWH || this._baseDe !== base) {
      this._baseDe = base;
      this._baseWH = null;
      const im = new Image();
      im.onload = () => { this._baseWH = [im.naturalWidth, im.naturalHeight]; this._render(); };
      im.onerror = () => { this._baseWH = [2560, 1280]; this._render(); };
      im.src = base;
      return carregando("Carregando a planta…");
    }
    this._iniciarTrabalho();
    const g = CoHouseGerar.planta(this._cfgTrabalho(), this._pastaImagens(), this._baseWH[0], this._baseWH[1], this._botoes, { todas: true, sugestoes: this._autoPos || {} });
    this._gerado = g;
    g.lista.forEach((b) => { if (b.nome === b.chave) b.nome = this._hass.states[b.chave]?.attributes?.friendly_name || b.chave; }); // ar, sensor…: nome do HA
    this._autoPosicionar(g.lista);
    const vis = g.lista.filter((b) => !b.oculto);
    const semEnt = g.lista.filter((b) => b.semEntidade && !b.oculto).length;
    const marca = (b) => {
      const s = b.chave === this._sel ? " sel" : "", k = this._e(b.chave), nome = this._e(b.nome + (b.semEntidade ? " (falta a entidade)" : ""));
      if (b.forma === "retangulo") return `<div class="ar ret${s}${b.semEntidade ? " sem" : ""}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%" title="${nome}">
        <span class="rot">${this._e(b.nome)}</span>${["a", "b", "c", "d"].map((c) => `<i class="h ${c}" data-canto="${c}"></i>`).join("")}</div>`;
      if (b.forma === "circulo") return `<div class="ar circ${s}${b.semEntidade ? " sem" : ""}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%" title="${nome}">
        <span class="rot">${this._e(b.nome)}</span><i class="h r" data-canto="r"></i></div>`;
      return `<div class="mk${s}${b.aparencia !== "icone" ? " fantasma" : ""}${b.semEntidade ? (b.extra ? " novo" : " sem") : ""}" data-chave="${k}" style="left:${b.x}%;top:${b.y}%" title="${nome}" tabindex="0" role="button" aria-label="Botão ${nome}: arraste"></div>`;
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
        corpo = `<span class="linha-l">${[o.contador === false ? "" : "<b>💡 2 luzes acesas</b>",
          o.botao === false ? "" : `<b>⏻ ${this._e(String(o.texto_botao || "").trim() || "Desligar todas")}</b>`].filter(Boolean).join("")}</span><small>aparece quando há luz acesa</small>`;
      }
      if (!corpo.replace(/<[^>]*>/g, "").trim() || corpo === `<span class="linha-l"></span><small>aparece quando há luz acesa</small>`) corpo = `<small>(nada para mostrar)</small>`;
      return `<div class="mk-ex${this._sel === `ex:${k}` ? " sel" : ""}${k === "saudacao" && o.fundo === false ? " sem-fundo" : ""}" data-extra="${k}" style="left:${x.x}%;top:${x.y}%;--e:${x.escala || 1}" title="Clique para editar; arraste para mover; o canto amarelo muda o tamanho">${corpo}<i class="h d" data-canto="esc"></i></div>`;
    };
    const kw = (m) => {
      const pv = this._previaIndicador(m);
      return `<div class="kw${m.fundo ? " fundo" : ""}${this._sel === `med:${m.id}` ? " sel" : ""}${m.sensor ? "" : " sem"}${pv.estado ? " estado" : ""}${m.pulsar ? " pulsa" : ""}${pv.ativo ? "" : " inativo"}" data-med="${this._e(m.id)}" style="left:${m.x}%;top:${m.y}%;transform:translate(-50%,-50%)${m.angulo ? ` rotate(${m.angulo}deg)` : ""};--e:${m.escala || 1}" title="${this._e(m.nome || "Indicador")}${pv.ativo ? "" : " (agora escondido)"}: arraste; o canto amarelo muda o tamanho; a bolinha verde gira">${pv.emoji ? `<span class="emo">${this._e(pv.emoji)}</span>` : `<ha-icon icon="${this._e(pv.icone)}"></ha-icon>`}${pv.txt ? `<span>${this._e(pv.txt)}</span>` : ""}<i class="h d" data-canto="esc"></i><i class="h gira" data-canto="girar"></i></div>`;
    };
    const ocultos = g.lista.filter((b) => b.oculto);
    const comodos = cfg.sh3d?.comodos || [];
    return `<p class="nota">Os botões já vêm criados, um por luz das imagens (no lugar da lâmpada no Sweet Home, ou na parte que clareia na imagem).
        Clique num botão para configurar tudo dele ao lado. Arraste para mover; o canto amarelo aumenta e diminui; Delete apaga o
        selecionado (Ctrl+Z desfaz).</p>
      <div class="barra"><button class="bt sec" data-a="novo-botao">+ Novo botão</button><button class="bt sec" data-a="novo-med">+ Novo indicador</button>
        <button class="bt sec mudo-b" data-a="mais" aria-expanded="${this._mais ? "true" : "false"}">${this._mais ? "Menos opções" : "Mais opções"} (versões salvas${comodos.length ? ", cômodos ↔ áreas" : ""})</button>
        <span class="esp"></span><button class="bt sec" data-a="desfazer" ${this._desf?.length ? "" : "disabled"} title="Desfazer (Ctrl+Z)">↶ Desfazer</button><button class="bt sec" data-a="refazer" ${this._ref?.length ? "" : "disabled"} title="Refazer (Ctrl+Y)">↷ Refazer</button></div>
      <div class="grade4" style="--lado-w:${this._ladoW}px">
        <div><div class="p4" style="aspect-ratio:${this._baseWH[0]} / ${this._baseWH[1]}">
          <img src="${this._e(base)}" alt="">${vis.map(marca).join("")}${extra("saudacao")}${extra("luzes")}${this._meds.map(kw).join("")}</div>
          <div class="leg"><span><i class="l-ic"></i>botão</span><span><i class="l-sem"></i>falta a entidade</span><span><i class="l-nv"></i>botão novo</span><span><i class="l-ar"></i>área (círculo / retângulo)</span><span>⚡ indicador (consumo, presença…)</span><span><i class="l-h"></i>aumentar / diminuir</span></div>
          <div class="ops-pl"><label class="op"><input type="checkbox" data-a="ex-ver" data-x="saudacao" ${ex.saudacao.mostrar ? "checked" : ""}>Mostrar saudação (Bom dia, hora e data)</label>
            <label class="op"><input type="checkbox" data-a="ex-ver" data-x="luzes" ${ex.luzes.mostrar ? "checked" : ""}>Mostrar luzes acesas e "Desligar todas"</label></div>
        </div>
        ${this._lado()}
      </div>
      ${this._mais ? `<section class="bloco mais">
        ${this._versoesHtml()}
        ${ocultos.length ? `<h3>Botões excluídos</h3><p class="nota">Marque para trazer de volta. As imagens dessas luzes continuam acendendo pela entidade.</p>
          <div class="bt-lista">${ocultos.map((b) => `<label class="bt-l"><input type="checkbox" data-a="bt-ver" data-chave="${this._e(b.chave)}"><span><b>${this._e(b.nome)}</b><small>${this._e(b.chave)}</small></span></label>`).join("")}</div>` : ""}
        ${comodos.length ? `<h3 style="margin-top:12px">Cômodos ↔ áreas do HA</h3><p class="nota">Serve para tocar no cômodo e ver os sensores dele (próximas versões).${this._areas.length ? "" : " <b>Nenhuma área no Home Assistant:</b> crie em Configurações › Áreas, ou pule (é opcional)."}</p>
          <div class="com-lista">${comodos.map((c) => `<label class="com-l"><span>${this._e(c.nome)}</span>
            <select data-a="com" data-c="${this._e(c.nome)}"><option value="">— sem área —</option>
            ${this._areas.map((a) => `<option value="${this._e(a.area_id)}" ${this._lig.comodos[c.nome] === a.area_id ? "selected" : ""}>${this._e(a.name)}</option>`).join("")}</select></label>`).join("")}</div>` : ""}</section>` : ""}
      <div class="resumo" style="margin-top:12px"><div><b>${g.layers.length}</b> imagens de luz</div><div><b>${vis.length}</b> botões</div>
        ${this._meds.length ? `<div><b>${this._meds.length}</b> ${this._meds.length === 1 ? "indicador" : "indicadores"}</div>` : ""}
        ${semEnt ? `<div class="erro"><b>${semEnt}</b> sem entidade (não aparecem na planta)</div>` : ""}
        ${ocultos.length ? `<div class="mudo"><b>${ocultos.length}</b> excluídos</div>` : ""}</div>
      <div class="aviso">Ao salvar, a planta passa a usar estas imagens, entidades e botões. A configuração de antes fica guardada
        (as 20 últimas): para voltar, <b>Mais opções › Versões salvas</b>.</div>
      <div class="acoes"><button class="bt" data-a="aplicar">Salvar</button><button class="bt sec" data-a="passo" data-p="2">‹ Voltar</button></div>`;
  }

  // Quadro ao lado: o que está selecionado (botão, medidor) ou a dica
  _lado() {
    const borda = `<i class="lado-borda" title="Arraste para alargar" aria-hidden="true"></i>`;
    if (String(this._sel || "").startsWith("med:")) {
      const m = this._meds.find((x) => `med:${x.id}` === this._sel);
      if (m) return this._ladoMedidor(m, borda);
    }
    if (String(this._sel || "").startsWith("ex:")) {
      const k = this._sel.slice(3);
      if (this._extras[k]?.mostrar) return this._ladoExtra(k, borda);
    }
    const sel = this._gerado.lista.find((b) => b.chave === this._sel);
    if (!sel) return `<aside class="lado vazio-l">${borda}<p class="nota">Clique num botão ou num medidor da planta para configurar.</p>
      <p class="nota"><b>+ Novo botão</b> cria um botão a mais (marque as imagens que ele acende, ou deixe sem imagem: só liga e desliga).
      <b>+ Novo indicador</b> mostra em cima da planta o consumo de um aparelho (⚡ 1.250 W) ou um sensor (presença, movimento, porta…).</p></aside>`;
    return this._ladoBotao(sel, borda);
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
    return `<aside class="lado">${borda}<h3>Luzes acesas</h3><small class="sub-t">aparece só quando há luz acesa</small>
      <div class="g"><span>Mostrar</span><div class="chks">${chk("contador", "Quantas luzes estão acesas")}${chk("botao", "Botão de desligar todas")}</div></div>
      ${o.botao === false ? "" : `<div class="g"><label class="lig-c"><span>Texto do botão</span><input class="txt" data-a="ex-op" data-x="luzes" data-c="texto_botao" value="${this._e(o.texto_botao || "")}" placeholder="Desligar Todas as Luzes"></label></div>`}
      ${tam}${bts}</aside>`;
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
      this._msg = { erro: true, texto: e?.message || "Não deu para ler as versões salvas." };
    }
    this._carregandoV = false;
    this._render();
  }

  _versoesHtml() {
    const tit = `<h3>Versões salvas</h3>`;
    if (!this._versoes) { this._carregarVersoes(); return `${tit}<p class="nota">Carregando…</p>`; }
    if (!this._versoes.length) return `${tit}<p class="nota">Nenhuma ainda: cada Salvar guarda a configuração de antes.</p>`;
    return `${tit}<p class="nota">Cada Salvar guarda a configuração de antes (as 20 últimas). Voltar para uma delas troca a planta inteira; a que está agora também fica guardada.</p>
      <div class="vers">${this._versoes.map((v) => `<div class="ver-l"><span><b>${this._quandoVersao(v.arquivo)}</b><small>${v.ruim ? "arquivo com defeito" : `${v.botoes} botões${v.medidores ? ` · ${v.medidores} ${v.medidores === 1 ? "indicador" : "indicadores"}` : ""}`}</small></span>
        ${v.ruim ? "" : `<button class="bt sec${this._restaurando === v.arquivo ? " perigo" : ""}" data-a="versao" data-k="${this._e(v.arquivo)}">${this._restaurando === v.arquivo ? "Confirmar: voltar" : "Voltar para esta"}</button>`}</div>`).join("")}</div>`;
  }

  _ladoBotao(sel, borda) {
    const seg = (a, atual, ops) => `<div class="seg">${ops.map(([v, r]) => `<button data-a="${a}" data-v="${v}" class="${atual === v ? "on" : ""}">${r}</button>`).join("")}</div>`;
    const num = (k, r, v) => `<label><small>${r}</small><input type="number" step="0.1" data-a="bt-num" data-k="${k}" value="${v}"></label>`;
    const LIGA = ["switch", "light", "input_boolean", "fan", "group"];
    let luzHtml = "";
    if (sel.luz) {
      const l = this._luzesDaPlanta().find((x) => x.nome === sel.luz) || { nome: sel.luz, tipo: "acesa", cores: [], arquivos: [] };
      const lig = this._lig.luzes[sel.luz] || {};
      const rgb = l.tipo === "rgb";
      const op = (o) => lig.opcoes?.[o] ?? (o === "cor" ? l.tipo === "cor" || !!lig.color_entity : !!lig.power);
      const L = this._e(sel.luz);
      const chk = (o, rot) => `<label class="op chk-l"><input type="checkbox" data-a="lig-op" data-l="${L}" data-o="${o}" ${op(o) ? "checked" : ""}>${rot}</label>`;
      // miniaturas: as desta luz primeiro, depois as livres, depois as de outras luzes
      const ordem = (im) => { const e = this._esc[im.arquivo] || {}; const usada = ["acesa", "cor", "mapa"].includes(e.tipo); return !usada ? 1 : (e.luz || "").trim() === sel.luz ? 0 : 2; };
      const imgs = this._imgs.filter((im) => this._esc[im.arquivo]?.tipo !== "base").sort((a, b) => ordem(a) - ordem(b));
      const th = (im) => {
        const e = this._esc[im.arquivo] || {}, usada = ["acesa", "cor", "mapa"].includes(e.tipo), on = usada && (e.luz || "").trim() === sel.luz;
        const k = this._e(im.arquivo), url = `${this._imgUrl}${encodeURIComponent(im.arquivo)}?v=${im.mudou}`;
        const info = on ? (e.tipo === "cor" ? `<em>cor: ${this._e(e.cor || "?")}</em>` : e.tipo === "mapa" ? `<em>Led RGB</em>` : "")
          : usada ? `<em class="outra">em: ${this._e(e.luz)}</em>` : "";
        return `<button class="th${on ? " on" : ""}" data-a="th" data-k="${k}" aria-pressed="${on}" title="${k}"><img src="${this._e(url)}" alt="" loading="lazy"><span>${on ? "✓ " : ""}${this._e(this._nomeDoArquivo(im.arquivo))}</span>${info}</button>`;
      };
      const coresMarcadas = Object.entries(this._esc).filter(([, e]) => e.tipo === "cor" && (e.luz || "").trim() === sel.luz);
      const opcoesSel = this._hass.states[lig.color_entity]?.attributes?.options || [];
      const iguais = Object.entries(this._lig.luzes).filter(([n, x]) => n !== sel.luz && x.entity && x.entity === lig.entity).map(([n]) => n);
      luzHtml = `
        <div class="g"><span>Imagens que acendem (toque para marcar)</span><div class="ths">${imgs.map(th).join("")}</div>
          ${imgs.length ? "" : `<p class="nota">Nenhuma imagem: envie na etapa 2.</p>`}</div>
        <div class="g">${this._campoEnt(sel.luz, "entity", rgb ? "Entidade (lâmpada / controlador do Led)" : "Entidade que liga e desliga", rgb ? ["light"] : LIGA)}
          ${iguais.length ? `<small class="sub-t">Mesma entidade de: ${this._e(iguais.join(", "))}. As luzes acendem juntas, num botão só.</small>` : ""}</div>
        <div class="g">${chk("cor", "Muda de cor por um seletor")}
          ${op("cor") ? `<div class="sub">${this._campoEnt(sel.luz, "color_entity", "Seletor da cor", ["input_select", "select"])}
            ${coresMarcadas.length ? `<div class="cores-l"><span>Cor de cada imagem (igual às opções do seletor)</span>
              ${opcoesSel.length ? `<datalist id="co-cores">${opcoesSel.map((o) => `<option value="${this._e(o)}"></option>`).join("")}</datalist>` : ""}
              ${coresMarcadas.map(([a, e]) => `<label><small title="${this._e(a)}">${this._e(this._nomeDoArquivo(a))}</small><input data-a="img-cor" data-k="${this._e(a)}" value="${this._e(e.cor || "")}" list="co-cores" placeholder="Cor"></label>`).join("")}</div>` : ""}</div>` : ""}</div>
        ${String(lig.entity || "").startsWith("light.") || op("energia") ? `<div class="g">${chk("energia", "Esta lâmpada inteligente recebe energia de um interruptor")}
          ${op("energia") ? `<div class="sub">${this._campoEnt(sel.luz, "power", "Interruptor que dá a energia", ["switch", "input_boolean"])}
            <small class="sub-t">Com o interruptor desligado, a luz aparece apagada e o toque liga o interruptor.</small>
            <span class="rot-s">Tocar com a luz acesa</span>${seg("lig-desl", lig.desligar === "lampada" ? "lampada" : "interruptor", [["interruptor", "Desliga o interruptor (recomendado)"], ["lampada", "Desliga só a lâmpada"]])}</div>`
            : `<small class="sub-t">Marque só se houver um interruptor inteligente cortando a energia desta lâmpada (ex.: Led ligado num relé). Lâmpada comum: escolha o interruptor como entidade e deixe desmarcado.</small>`}</div>` : ""}`;
    } else {
      const st = this._hass.states[sel.chave];
      luzHtml = `<div class="g"><span>Entidade</span><div class="campo-ro"><b>${this._e(sel.chave)}</b><small>${st ? `${this._e(st.attributes?.friendly_name || "")} · ${this._e(st.state)}` : "não existe no HA"}</small></div>
        <p class="nota">Botão da planta anterior (sem imagem de luz): dá para mudar o jeito e o lugar.</p></div>`;
    }
    const nome = sel.luz
      ? `<input class="nome-luz" data-a="luz-nome" data-l="${this._e(sel.luz)}" value="${this._e(sel.luz)}" aria-label="Nome do botão" title="Nome (clique para mudar)">`
      : `<h3>${this._e(sel.nome)}</h3>`;
    return `<aside class="lado">${borda}
        ${nome}<small class="sub-t">${this._e(sel.semEntidade ? "falta escolher a entidade" : sel.chave)} · ${this._e(sel.origem)}</small>
        ${sel.semEntidade ? `<p class="falta">Falta escolher a entidade. Sem ela o botão não aparece na planta (aqui ele fica vermelho).</p>` : ""}
        ${luzHtml}
        <div class="g"><span>Formato</span>${seg("bt-forma", sel.forma, [["ponto", "Ícone"], ["circulo", "Círculo"], ["retangulo", "Retângulo"]])}</div>
        <div class="g"><span>Aparência</span>${sel.forma === "ponto"
          ? seg("bt-ap", sel.aparencia, [["icone", "Sempre"], ["hover", "Ao passar o mouse"], ["invisivel", "Invisível"]])
          : seg("bt-ap", sel.aparencia, [["invisivel", "Invisível"], ["hover", "Contorno ao passar o mouse"]])}</div>
        ${sel.forma === "ponto" && sel.aparencia !== "invisivel" ? `<div class="g"><span>Ícone</span>${customElements.get("ha-icon-picker") ? `<ha-icon-picker class="ico-pick"></ha-icon-picker>`
          : `<div class="ico-txt"><ha-icon icon="${this._e(sel.icon || "mdi:lightbulb")}"></ha-icon><input class="txt" data-a="bt-icone" value="${this._e(sel.icon || "")}" placeholder="mdi:lightbulb"></div>`}</div>` : ""}
        <div class="g"><span>Posição e tamanho (% da planta)</span>
          <div class="linha">${num("x", "X (centro)", sel.x)}${num("y", "Y (centro)", sel.y)}</div>
          ${sel.forma !== "ponto" ? `<div class="linha">${num("w", sel.forma === "circulo" ? "Diâmetro" : "Largura", sel.w)}${sel.forma === "retangulo" ? num("h", "Altura", sel.h) : ""}</div>` : ""}</div>
        <div class="bts"><button class="bt sec" data-a="bt-excluir">Excluir botão</button><button class="bt sec" data-a="bt-padrao">Voltar ao padrão</button></div>
      </aside>`;
  }

  // Prévia do indicador no editor: { icone, txt, ativo, estado } (mostra mesmo escondido, mais apagado)
  _previaIndicador(m) {
    const st = this._hass.states[m.sensor];
    const fmt = (x) => { if (!x) return ""; try { return this._hass.formatEntityState ? this._hass.formatEntityState(x) : x.state; } catch (e) { return x.state; } };
    if (m.tipo !== "estado") {
      const v = parseFloat(st?.state), un = st?.attributes?.unit_of_measurement || "W", min = Number(m.minimo);
      const txt = Number.isFinite(v) ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: un === "W" ? 0 : 2 })} ${un}` : "— W";
      return { icone: m.icone || "mdi:flash", emoji: m.emoji, txt, ativo: Number.isFinite(v) && v >= (Number.isFinite(min) ? min : 0) };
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
    return `<aside class="lado">${borda}
        <h3>Indicador</h3><small class="sub-t">um ícone livre na planta; tocar abre a entidade</small>
        <div class="g"><span>Tipo</span>${segM("tipo", estado ? "estado" : "consumo", [["consumo", "Consumo (W)"], ["estado", "Sensor / estado"]])}</div>
        <div class="g">${this._campoBusca(`data-a="med" data-m="${id}" data-c="sensor"`, m.sensor || "", estado ? "Entidade (presença, movimento, porta…)" : "Sensor de potência (W)", estado ? ["*"] : ["potencia"])}</div>
        <div class="g">${txt("nome", "Nome", estado ? "Ex.: Presença na sala" : "Ex.: Fogão")}</div>
        ${estado ? `
        <div class="g"><span>Quando aparece</span>${segM("quando", m.quando || "ligado", [["ligado", "Ligado / detectado"], ["sempre", "Sempre"], ["igual", "Estado igual a…"]])}
          ${m.quando === "igual" ? `<div class="sub">${txt("valor", "Estado", "Ex.: open")}</div>` : ""}
          <small class="sub-t">Agora: ${this._e(this._hass.states[m.sensor]?.state ?? "—")} · ${pv.ativo ? "aparecendo" : "escondido"}.</small></div>
        <div class="g"><span>Ao lado do ícone</span>${segM("texto", m.texto || "nada", [["nada", "Nada"], ["estado", "Estado dele"], ["outra", "Outra entidade"], ["fixo", "Texto fixo"]])}
          ${m.texto === "outra" ? `<div class="sub">${this._campoBusca(`data-a="med" data-m="${id}" data-c="texto_entidade"`, m.texto_entidade || "", "Entidade com a mensagem", ["*"])}</div>` : ""}
          ${m.texto === "fixo" ? `<div class="sub">${txt("texto_fixo", "Texto", "Ex.: Alguém na sala")}</div>` : ""}</div>
        <div class="g"><label class="op chk-l"><input type="checkbox" data-a="med" data-m="${id}" data-c="pulsar" ${m.pulsar ? "checked" : ""}>Pulsar enquanto aparece</label></div>`
        : `<div class="g">${txt("minimo", "Aparece a partir de (W)", "5", "number")}<small class="sub-t">Abaixo disso o indicador some (aparelho desligado).</small></div>`}
        <div class="g"><span>Ícone</span>${segM("modo_icone", m.emoji ? "emoji" : "ha", [["ha", "Do Home Assistant"], ["emoji", "Colorido (emoji)"]])}
          ${m.emoji ? `<div class="emos">${"⚡ 🔌 🔥 🍳 💡 🚶 🧍 👶 🐶 🚪 🪟 🔒 🔓 💧 🚿 🌡️ ❄️ 💨 📺 🧺 🔔 🚨 ⚠️ ✅ 🟢 🔴 ☀️ 🌙 🚗 📦".split(" ").map((e) => `<button data-a="med" data-m="${id}" data-c="emoji" data-v="${e}" class="${m.emoji === e ? "on" : ""}" aria-label="${e}">${e}</button>`).join("")}</div>
            <label class="lig-c"><span>Ou cole outro emoji</span><input class="txt" data-a="med" data-m="${id}" data-c="emoji" value="${this._e(m.emoji)}" maxlength="16"></label>
            <small class="sub-t">O desenho do emoji muda um pouco conforme o aparelho (Windows, iPhone, Android).</small>`
          : `<div class="sub">${customElements.get("ha-icon-picker") ? `<ha-icon-picker class="ico-pick-m"></ha-icon-picker>`
            : `<div class="ico-txt"><ha-icon icon="${this._e(icone)}"></ha-icon><input class="txt" data-a="med" data-m="${id}" data-c="icone" value="${this._e(m.icone || "")}" placeholder="${this._e(icone)}"></div>`}</div>`}</div>
        <div class="g"><span>Aparência</span>${segM("fundo", m.fundo ? "1" : "0", [["0", "Só ícone e texto"], ["1", "Com fundo"]])}</div>
        <div class="g"><span>Tamanho e ângulo</span><small class="sub-t">Na planta, o canto amarelo aumenta e diminui (agora: ${Math.round((m.escala || 1) * 100)}%) e a bolinha verde de cima gira.</small>
          <div class="linha"><label><small>Ângulo (graus)</small><input type="number" step="1" data-a="med" data-m="${id}" data-c="angulo" value="${Number(m.angulo) || 0}"></label></div></div>
        <div class="bts"><button class="bt sec" data-a="med-excluir" data-m="${id}">Excluir indicador</button></div>
      </aside>`;
  }

  _botao(chave) {
    const b = this._gerado.lista.find((x) => x.chave === chave) || {};
    return (this._botoes[chave] = { ...(this._botoes[chave] || {}), x: this._botoes[chave]?.x ?? b.x, y: this._botoes[chave]?.y ?? b.y });
  }

  // Arrastar (mover) e puxar cantos (tamanho), com mouse ou dedo; setas movem o selecionado
  _ligarArrastar() {
    const caixa = this.shadowRoot.querySelector(".p4");
    if (!caixa) return;
    const r2 = (v) => Math.round(v * 100) / 100;
    const lim = (v) => r2(Math.min(100, Math.max(0, v)));
    // quadro do lado: a borda esquerda alarga / estreita (fica lembrado neste navegador)
    const borda = this.shadowRoot.querySelector(".lado-borda"), grade = this.shadowRoot.querySelector(".grade4");
    if (borda && grade) borda.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      const w0 = this._ladoW, x0 = ev.clientX;
      borda.setPointerCapture(ev.pointerId);
      const mover = (e) => { this._ladoW = Math.round(Math.min(760, Math.max(320, w0 - (e.clientX - x0)))); grade.style.setProperty("--lado-w", `${this._ladoW}px`); };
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
        if (esc) obj.escala = r2(Math.min(3, Math.max(0.5, (ini.e * Math.hypot(e.clientX - cx, e.clientY - cy)) / ini.d)));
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
      pick.addEventListener("value-changed", (ev) => { this._botao(this._sel).icon = ev.detail?.value || ""; this._render(); });
    }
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
      el.addEventListener("keydown", (ev) => {
        const d = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[ev.key];
        if (!d) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this._sel = el.dataset.chave; this._render(); } return; }
        ev.preventDefault();
        const b = this._botao(el.dataset.chave);
        b.x = r2(b.x + d[0]); b.y = r2(b.y + d[1]);
        el.style.left = `${b.x}%`; el.style.top = `${b.y}%`;
      });
    });
  }

  async _aplicar() {
    const cfgT = this._cfgTrabalho(true);
    const g = CoHouseGerar.planta(cfgT, this._pastaImagens(), this._baseWH[0], this._baseWH[1], this._botoes, { sugestoes: this._autoPos || {} });
    const agora = new Date().toISOString(), ex = this._extras;
    const pos = (o) => ({ x: o.x, y: o.y, ...(o.escala && o.escala !== 1 ? { escala: o.escala } : {}) });
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/salvar", casa: this._casa,
        config: { ...cfgT, imagens: { ...cfgT.imagens, salvo_em: agora }, ligacoes: { ...cfgT.ligacoes, salvo_em: agora },
          image: g.image, layers: g.layers, icons: g.icons, botoes: this._botoes, aplicado_em: agora,
          mostrar_saudacao: ex.saudacao.mostrar, mostrar_luzes: ex.luzes.mostrar, saudacao_pos: pos(ex.saudacao), luzes_pos: pos(ex.luzes),
          saudacao_opcoes: ex.saudacao.op || {}, luzes_opcoes: ex.luzes.op || {},
          medidores: this._meds.filter((m) => m.sensor) } });
      this._cfg = r.config;
      this._msg = null;
      this._icons = this._meds = this._extras = this._botoes = this._versoes = null; // próxima edição parte do que foi salvo
      this._desf = []; this._ref = [];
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

  _renomearLuz(velho, novo) {
    if (!novo || novo === velho || this._luzesDaPlanta().some((l) => l.nome === novo)) return false;
    this._lig.luzes[novo] = this._lig.luzes[velho] || {};
    delete this._lig.luzes[velho];
    Object.values(this._esc).forEach((e) => { if ((e.luz || "").trim() === velho) e.luz = novo; });
    const kv = `luz:${velho}`, kn = `luz:${novo}`;
    if (this._botoes[kv]) { this._botoes[kn] = this._botoes[kv]; delete this._botoes[kv]; }
    if (this._autoPos?.[velho]) this._autoPos[novo] = this._autoPos[velho];
    if (this._sel === kv) this._sel = kn;
    return true;
  }

  async _acaoPlanta(a, el) {
    if (a === "desfazer" || a === "refazer") { this._voltar(a === "desfazer" ? -1 : 1); return true; }
    const antes = ["mais", "aplicar", "versao"].includes(a) ? null : this._estadoPlanta();
    const r = await this._acaoPlanta0(a, el);
    if (r) this._empilhar(antes);
    return r;
  }

  async _acaoPlanta0(a, el) {
    const sel = () => this._gerado?.lista.find((b) => b.chave === this._sel);
    if (a === "mais") { this._mais = !this._mais; if (this._mais) this._versoes = null; this._restaurando = null; this._render(); return true; }
    if (a === "versao") {
      const k = el.dataset.k;
      if (this._restaurando !== k) { this._restaurando = k; this._render(); return true; } // 2º toque confirma
      this._restaurando = null;
      try {
        const r = await this._hass.connection.sendMessagePromise({ type: "co_house/restaurar", casa: this._casa, arquivo: k });
        this._cfg = r.config;
        this._lig = this._esc = this._imgs = this._icons = this._botoes = this._meds = this._extras = this._versoes = this._baseWH = null;
        this._autoPos = {}; this._autoTentou = null; this._desf = []; this._ref = []; this._sel = null;
        if (this._card) { this._card._casaPedida = undefined; this._card._carregarCasa?.(); }
        this._msg = { texto: `Voltou para a versão de ${this._quandoVersao(k)}. A que estava antes também ficou guardada.` };
      } catch (e) {
        this._msg = { erro: true, texto: e?.message || "Não deu para voltar." };
      }
      this._render();
      return true;
    }
    if (a === "ex-op") {
      const x = this._extras[el.dataset.x], o = x.op || (x.op = {}), c = el.dataset.c;
      if (el.dataset.v !== undefined) o[c] = el.dataset.v === "1";
      else if (el.type === "checkbox") o[c] = el.checked;
      else if (c === "modelo") { o.modelo = this._limpaModelo(el.value); delete o.texto; delete o.titulo; delete o.hora; delete o.data; }
      else o[c] = String(el.value || "").trim();
      this._render();
      return true;
    }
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
      this._render();
      return true;
    }
    if (a === "novo-med") {
      const id = Date.now().toString(36);
      this._meds.push({ id, sensor: "", nome: "", minimo: 5, x: 88, y: 12, escala: 1, fundo: false });
      this._sel = `med:${id}`;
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
      else if (el.dataset.v !== undefined) m[el.dataset.c] = el.dataset.c === "fundo" ? el.dataset.v === "1" : el.dataset.v;
      else if (el.type === "checkbox") m[el.dataset.c] = el.checked;
      else {
        m[el.dataset.c] = el.value.trim();
        if (el.dataset.c === "sensor" && !m.nome) m.nome = this._hass.states[m.sensor]?.attributes?.friendly_name || "";
      }
      this._render();
      return true;
    }
    if (a === "th") { // miniatura: marca/desmarca a imagem nesta luz
      const b = sel();
      if (!b?.luz) return true;
      const k = el.dataset.k, e = this._esc[k] || { tipo: "nao" };
      const usada = ["acesa", "cor", "mapa"].includes(e.tipo);
      if (usada && (e.luz || "").trim() === b.luz) {
        e.tipo = "nao";
        const lig = this._lig.luzes[b.luz] = { ...(this._lig.luzes[b.luz] || {}) };
        if (!this._luzesDaPlanta().some((l) => l.nome === b.luz)) lig.extra = true; // tirou a última imagem: o botão fica (só liga e desliga)
      } else {
        const s = this._sugerir(k, this._cfg?.sh3d?.luzes || []);
        const lig = this._lig.luzes[b.luz] || {};
        const corOn = lig.opcoes?.cor ?? !!lig.color_entity;
        let tipo = usada ? e.tipo : ["acesa", "cor", "mapa"].includes(s.tipo) ? s.tipo : "acesa";
        if (tipo === "acesa" && corOn) tipo = "cor";
        Object.assign(e, { tipo, luz: b.luz, cor: e.cor || s.cor || "" });
      }
      this._esc[k] = e;
      this._render();
      return true;
    }
    if (a === "luz-nome") {
      const velho = el.dataset.l, novo = el.value.trim();
      if (!this._renomearLuz(velho, novo)) el.value = velho;
      this._render();
      return true;
    }
    if (a === "lig") {
      const l = el.dataset.l, c = el.dataset.c, v = el.value.trim();
      if (c === "entity") this._trocarEntidade(l, v);
      else { this._lig.luzes[l] = { ...(this._lig.luzes[l] || {}), [c]: v }; delete this._lig.luzes[l].origem; }
      this._render();
      const b = this._gerado?.lista.find((x) => x.luz === l); // o botão desta luz pode ter mudado de chave
      if (b && b.chave !== this._sel) { this._sel = b.chave; this._render(); }
      return true;
    }
    if (a === "lig-op") {
      const l = el.dataset.l, lig = this._lig.luzes[l] = { ...(this._lig.luzes[l] || {}) };
      lig.opcoes = { ...(lig.opcoes || {}), [el.dataset.o]: el.checked };
      if (el.dataset.o === "energia") lig.desligar = lig.desligar || "interruptor"; // mexeu: o botão segue o que estiver marcado
      if (el.dataset.o === "cor" && el.checked) { // imagens acesas desta luz viram "uma cor" (o nome vem do arquivo)
        Object.entries(this._esc).forEach(([k, e]) => { if (e.tipo === "acesa" && (e.luz || "").trim() === l) Object.assign(e, { tipo: "cor", cor: e.cor || this._sugerir(k, []).cor || "" }); });
      }
      this._render();
      return true;
    }
    if (a === "lig-desl") { const l = sel()?.luz; if (l) { this._lig.luzes[l] = { ...(this._lig.luzes[l] || {}), desligar: el.dataset.v }; this._render(); } return true; }
    if (a === "com") { this._lig.comodos[el.dataset.c] = el.value; return true; }
    if (a === "bt-ver") { this._botoes[el.dataset.chave] = { ...(this._botoes[el.dataset.chave] || {}), oculto: !el.checked }; this._render(); return true; }
    if (a === "aplicar") { await this._aplicar(); return true; }
    if (a === "ex-ver") { this._extras[el.dataset.x].mostrar = el.checked; this._render(); return true; }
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
      else this._botao(this._sel).oculto = true; // os outros ficam em "Mais opções" para voltar
      this._sel = null;
      this._render();
      return true;
    }
    if (a === "bt-padrao") { const k = this._sel; const { oculto } = this._botoes[k] || {}; delete this._botoes[k]; if (oculto) this._botoes[k] = { oculto }; this._render(); return true; }
    return false;
  }

  async _acao(a, el) {
    if (a === "modo") { this._modo = this._modo === "editar" ? "ver" : "editar"; this._msg = null; if (this._card) { this._card._casaPedida = undefined; this._card._carregarCasa?.(); } this._render(); return; }
    if (a === "menu") { this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })); return; }
    if (a === "arquivo") { const f = el.files?.[0]; if (f) this._importar(f); return; }
    if (a === "passo") { this._passo = +el.dataset.p; this._msg = null; this._apagando = null; this._render(); return; }
    if (a === "imagens") { if (el.files?.length) this._enviarImagens(el.files); return; }
    if (a === "img-tipo" || a === "img-luz" || a === "img-cor") {
      const antes = this._passo === 3 ? this._estadoPlanta() : null;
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
      this._empilhar(antes);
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
    if (a === "img-ver") { const im = this._imgs?.find((x) => x.arquivo === el.dataset.k); this._zoom = im ? `${this._imgUrl}${encodeURIComponent(im.arquivo)}?v=${im.mudou}` : null; this._zoomNome = el.dataset.k; this._render(); return; }
    if (a === "zoom-fechar") { this._zoom = null; this._render(); return; }
    if (a === "img-salvar") { await this._salvarImagens(); return; }
    if (a === "img-avancar") { // "Avançar" salva sozinho: não se perde o que foi feito
      await this._salvarImagens();
      if (!this._msg?.erro) { this._passo = 3; this._msg = null; this._sel = null; this._render(); }
      return;
    }
    if (this._passo === 3 && await this._acaoPlanta(a, el)) return;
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
  .mk-ex { position: absolute; transform: translate(-50%, -50%); display: grid; gap: 1px; padding: 6px 10px; border-radius: 10px; cursor: move; touch-action: none;
           background: rgba(0,0,0,.55); border: 1.5px dashed rgba(255,255,255,.6); color: #fff; text-align: center; white-space: nowrap; font-size: 12px; }
  .mk-ex b { font-weight: 600; } .mk-ex small { opacity: .7; font-size: 11px; }
  .ops-pl { display: flex; flex-wrap: wrap; gap: 6px 20px; }
  .ico-txt { display: flex; align-items: center; gap: 8px; } .ico-txt ha-icon { --mdc-icon-size: 22px; flex: none; } .ico-pick { display: block; }
  .img-luz { display: flex; align-items: center; gap: 6px; min-width: 0; } .img-luz small { color: var(--secondary-text-color); font-size: 12px; flex: none; }
  .img-luz input:focus { outline: 2px solid var(--primary-color); outline-offset: 0; }
  .grade4 { display: grid; grid-template-columns: minmax(0, 1fr) var(--lado-w, 400px); gap: 16px; align-items: start; }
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
  .img-l, .img-cab { display: grid; grid-template-columns: 112px minmax(0, 1fr) 200px minmax(160px, 240px) 130px 64px; gap: 10px; align-items: center;
           padding: 6px; border: 1px solid var(--divider-color); border-radius: 10px; }
  .img-l.mudo { opacity: .55; }
  .img-l img { width: 112px; height: 56px; object-fit: cover; border-radius: 6px; background: #101010; display: block; }
  .img-ver { padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: 6px; }
  .img-ver:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .img-cab { padding: 0 6px; margin-bottom: 2px; font-size: 12px; color: var(--secondary-text-color); border: 0; }
  .img-g { display: grid; gap: 6px; padding: 10px 12px 12px; border: 1px solid var(--divider-color); border-radius: 12px; background: rgba(127,127,127,.04); }
  .img-g h4 { margin: 0 0 2px; font-size: 15px; font-weight: 500; } .img-g h4 small { color: var(--secondary-text-color); font-weight: 400; font-size: 12px; margin-left: 6px; }
  .img-g.base { border-color: rgba(3,169,244,.5); } .img-g.nao { opacity: .85; }
  .img-g .img-l { border-color: transparent; background: var(--card-background-color); }
  .img-sec { margin: 10px 0 0; font-size: 15px; font-weight: 500; } .img-sec small { color: var(--secondary-text-color); font-weight: 400; font-size: 12px; margin-left: 6px; }
  .img-falta { margin: 4px 0; font-size: 13px; }
  .vazio-c { color: var(--secondary-text-color); opacity: .5; padding-left: 4px; }
  .so-cel { display: none; }
  .como { margin: 4px 0 12px; padding-left: 20px; color: var(--secondary-text-color); font-size: 13px; line-height: 1.6; } .como b { color: var(--primary-text-color); font-weight: 500; }
  .zoom { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; align-content: center; gap: 10px; padding: 24px; background: rgba(0,0,0,.85); cursor: zoom-out; }
  .zoom img { max-width: 100%; max-height: calc(100vh - 90px); border-radius: 8px; box-shadow: 0 10px 40px rgba(0,0,0,.6); }
  .zoom span { color: #ddd; font-size: 13px; }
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
    .img-cab { display: none; }
    .so-cel { display: inline; }
    .img-l .img-luz, .img-l select { flex: 1 1 100%; }
    .x { flex: 0 0 64px; margin-left: auto; }
  }
  main.editor.larga { max-width: 1500px; }
  .barra { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0 2px; }
  .bt.mudo-b { color: var(--secondary-text-color); }
  .lado { position: relative; }
  .lado-borda { position: absolute; left: -12px; top: 0; bottom: 0; width: 12px; cursor: col-resize; touch-action: none; }
  .lado-borda::after { content: ""; position: absolute; left: 4px; top: 50%; width: 4px; height: 44px; margin-top: -22px; border-radius: 2px; background: var(--divider-color); }
  .lado-borda:hover::after { background: var(--primary-color); }
  .nome-luz { width: 100%; box-sizing: border-box; min-height: 34px; padding: 0 8px; margin: 0 0 0 -8px; border: 1px solid transparent; border-radius: 8px;
              background: transparent; color: inherit; font: 500 16px/1.2 inherit; font-family: inherit; }
  .nome-luz:hover, .nome-luz:focus { border-color: var(--divider-color); background: var(--card-background-color); }
  .lado .sub-t { display: block; color: var(--secondary-text-color); font-size: 12px; overflow-wrap: anywhere; }
  .ths { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 6px; max-height: 340px; overflow: auto; padding: 2px; }
  .th { display: grid; align-content: start; padding: 0; border: 1.5px solid var(--divider-color); border-radius: 8px; overflow: hidden; background: none;
        color: var(--secondary-text-color); font-size: 11px; line-height: 1.3; font-family: inherit; text-align: left; cursor: pointer; }
  .th img { width: 100%; aspect-ratio: 2 / 1; object-fit: cover; display: block; background: #101010; }
  .th span { padding: 3px 6px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .th em { padding: 0 6px 4px; font-style: normal; color: #ffd27a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .th em.outra { color: var(--secondary-text-color); }
  .th span:last-child { padding-bottom: 4px; }
  .th.on { border-color: var(--primary-color); color: var(--primary-text-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
  .th:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .chk-l { font-size: 14px; }
  .sub { display: grid; gap: 8px; margin-top: 8px; padding-left: 10px; border-left: 2px solid var(--divider-color); }
  .rot-s, .cores-l > span { font-size: 12px; color: var(--secondary-text-color); }
  .cores-l { display: grid; gap: 4px; }
  .cores-l label { display: grid; grid-template-columns: minmax(0, 1fr) 130px; gap: 8px; align-items: center; }
  .cores-l small { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .campo-ro { display: grid; gap: 2px; padding: 6px 10px; border: 1px solid var(--divider-color); border-radius: 8px; }
  .campo-ro b { font-weight: 500; word-break: break-all; } .campo-ro small { color: var(--secondary-text-color); font-size: 12px; }
  .mk.sem { background: rgba(219,68,55,.9); } .mk.novo { background: rgba(120,220,140,.95); }
  .ar.sem { border-color: rgba(219,68,55,.95); background: rgba(219,68,55,.12); }
  .kw { position: absolute; display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; cursor: move; touch-action: none; white-space: nowrap;
        color: #fff; font-weight: 800; font-size: 13px; text-shadow: 0 1px 2px #000, 0 0 6px rgba(0,0,0,.7); border: 1.5px dashed rgba(255,255,255,.5); border-radius: 8px;
        --mdc-icon-size: 16px; }
  .kw ha-icon { color: #ffb300; filter: drop-shadow(0 1px 2px rgba(0,0,0,.9)); }
  .kw.fundo { background: rgba(255,152,0,.92); color: #1b1206; text-shadow: none; border-radius: 999px; }
  .kw.fundo ha-icon { color: #1b1206; filter: none; }
  .kw.sem { opacity: .7; }
  .kw.estado ha-icon { color: #4fc3f7; }
  .kw.fundo.estado { background: rgba(3,169,244,.9); color: #fff; }
  .kw.fundo.estado ha-icon { color: #fff; }
  .kw.inativo { opacity: .5; }
  .kw .emo { font-size: calc(16px * var(--e, 1)); line-height: 1; text-shadow: none; filter: drop-shadow(0 1px 2px rgba(0,0,0,.85)); }
  .kw.pulsa .emo { animation: co-pulsa 1.6s ease-in-out infinite; }
  textarea.modelo { width: 100%; box-sizing: border-box; min-height: 110px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--divider-color);
    background: var(--card-background-color); color: inherit; font: 15px/1.5 inherit; font-family: inherit; resize: vertical; }
  textarea.modelo:focus { outline: 2px solid var(--primary-color); outline-offset: 0; }
  .ins { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0; }
  .ins span { font-size: 12px; color: var(--secondary-text-color); }
  .ins button { min-height: 30px; padding: 0 10px; border-radius: 15px; border: 1px solid var(--divider-color); background: none; color: var(--primary-color); font: 500 12px/1 inherit; font-family: inherit; cursor: pointer; }
  .ins button:hover { background: rgba(3,169,244,.1); }
  .emos { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 4px; margin: 6px 0 8px; }
  .emos button { height: 40px; border: 1px solid var(--divider-color); border-radius: 8px; background: none; font-size: 21px; line-height: 1; cursor: pointer; }
  .emos button.on { border-color: var(--primary-color); background: rgba(3,169,244,.18); box-shadow: inset 0 0 0 1px var(--primary-color); }
  .emos button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .kw.pulsa ha-icon { animation: co-pulsa 1.6s ease-in-out infinite; }
  @keyframes co-pulsa { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) { .kw.pulsa ha-icon { animation: none; } }
  .kw.sel, .mk-ex.sel { outline: 3px solid #ffd27a; outline-offset: 2px; }
  .mk-ex .h, .kw .h { position: absolute; right: -7px; bottom: -7px; width: 11px; height: 11px; background: #ffd250; border: 2px solid #111; border-radius: 3px; cursor: nwse-resize; touch-action: none; }
  .leg .l-sem { background: rgba(219,68,55,.9); } .leg .l-nv { background: rgba(120,220,140,.95); } .leg .l-h { background: #ffd250; border-radius: 3px; }
  .ops-pl { margin-top: 10px; }
  .mais h3 { margin: 0 0 4px; font-size: 15px; font-weight: 500; }
  .lado .txt { min-height: 36px; }
  .lado input[type=checkbox] { width: auto; min-height: 0; margin: 0; flex: none; }
  .grade4 > div:first-child { position: sticky; top: 8px; }
  @media (max-width: 900px) { .grade4 > div:first-child { position: static; } }
  @media (max-width: 900px) { .lado-borda { display: none; } }
  .barra .esp { flex: 1; }
  .mk-ex { font-size: calc(12px * var(--e, 1)); padding: calc(6px * var(--e, 1)) calc(10px * var(--e, 1)); border-radius: calc(10px * var(--e, 1)); }
  .mk-ex small { font-size: calc(11px * var(--e, 1)); }
  .mk-ex .hh { font-size: calc(16px * var(--e, 1)); font-weight: 800; line-height: 1.15; }
  .mk-ex .linha-l { display: flex; gap: .8em; justify-content: center; }
  .mk-ex.sem-fundo { background: rgba(0,0,0,.12); text-shadow: 0 1px 3px #000, 0 0 6px rgba(0,0,0,.6); }
  .kw { font-size: calc(13px * var(--e, 1)); --mdc-icon-size: calc(16px * var(--e, 1)); }
  .kw .h.gira { right: auto; bottom: auto; left: 50%; top: -20px; margin-left: -6px; border-radius: 50%; background: #78dc8c; cursor: grab; }
  .kw .h.gira::after { content: ""; position: absolute; left: 3px; top: 9px; width: 2px; height: 8px; background: #78dc8c; }
  .falta { margin: 8px 0 0; padding: 7px 10px; border-radius: 8px; background: rgba(219,68,55,.12); color: var(--error-color, #db4437); font-size: 13px; line-height: 1.4; }
  .chks { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .vers { display: grid; gap: 6px; margin: 6px 0 14px; }
  .ver-l { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 10px; border: 1px solid var(--divider-color); border-radius: 8px; }
  .ver-l span { display: grid; } .ver-l b { font-weight: 500; } .ver-l small { color: var(--secondary-text-color); font-size: 12px; }
  .bt.perigo { background: var(--error-color, #db4437); color: #fff; border-color: transparent; }
  .ok { color: var(--success-color, #43a047); }
  .erro { color: var(--error-color, #db4437); }
  @media (max-width: 600px) { main.editor { padding: 8px; } .etapa { padding: 12px; } }
`;

if (!customElements.get("co-house-panel")) customElements.define("co-house-panel", CoHousePanel);
