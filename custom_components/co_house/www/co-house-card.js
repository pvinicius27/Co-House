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

// Efeitos do Led (Tuya) que mudam de cor sozinhos: animação no card. A configuração "rgb_effects" acrescenta outros.
const CO_RGB_EFFECTS = {
  "Soft": { anim: "co-rgb-cycle", ms: 16000, steps: false },
  "Colorful": { anim: "co-rgb-cycle", ms: 8000, steps: false },
  "Gorgeous": { anim: "co-rgb-cycle", ms: 5000, steps: false },
  "Dazzling": { anim: "co-rgb-jump", ms: 2400, steps: true },
};

const CO_CLIMATE_COLORS = {
  cool: "#03a9f4",
  heat: "#ff9800",
  heat_cool: "#4caf50",
  auto: "#4caf50",
  dry: "#ffc107",
  fan_only: "#b0bec5",
};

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

  // Configuração salva na integração (websocket co_house/config). O que estiver no card tem prioridade.
  async _carregarCasa() {
    const casa = this._cardConfig?.casa;
    if (!casa || !this._hass?.connection || this._casaPedida === casa) return;
    this._casaPedida = casa;
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "co_house/config", casa });
      this._casaConfig = r?.config || {};
      this._casaErro = "";
    } catch (e) {
      this._casaConfig = {};
      this._casaErro = e?.message || "A integração Co-House não respondeu.";
    }
    this._config = { ...this._casaConfig, ...this._cardConfig };
    this._imageRatio = this._numCfg("aspect_ratio", 0) || null;
    this._ultimaAssinatura = null;
    this._render();
    // salvou no editor: recarrega sozinho
    if (!this._casaEvento) {
      this._casaEvento = this._hass.connection.subscribeMessage((ev) => {
        if (ev?.casa === this._cardConfig?.casa) { this._casaPedida = undefined; this._carregarCasa(); }
      }, { type: "co_house/assinar" }).catch(() => null);
    }
  }

  connectedCallback() {
    window.addEventListener("resize", this._resizeHandler);
    window.addEventListener("orientationchange", this._resizeHandler);
    this._render();
  }

  disconnectedCallback() {
    if (this._casaEvento) {
      this._casaEvento.then((desfazer) => desfazer && desfazer());
      this._casaEvento = null;
    }
    window.removeEventListener("resize", this._resizeHandler);
    window.removeEventListener("orientationchange", this._resizeHandler);
    this._restoreTick(false);
  }

  set hass(hass) {
    this._hass = hass;
    this._carregarCasa();
    // O HA chama isto a cada mudança de QUALQUER entidade da casa (várias vezes por segundo). Redesenhar a planta inteira
    // toda vez fazia o toque "travar". Agora só redesenha quando muda algo que a planta usa, ou o minuto do relógio.
    const assinatura = this._assinatura();
    if (assinatura === this._ultimaAssinatura) return;
    this._ultimaAssinatura = assinatura;
    this._render();
  }

  // Entidades que a planta usa (camadas, botões, sensor de luzes acesas) e quando cada uma mudou pela última vez
  _entidadesUsadas() {
    if (this._usadasDe === this._config) return this._usadas;
    const ids = new Set();
    const add = (v) => [].concat(v || []).forEach((e) => { if (typeof e === "string" && e.includes(".")) ids.add(e); });
    for (const l of this._layerDefinitions()) add([l.entity, l.controlEntity, l.colorEntity, l.power, l.fallback, l.restore, l.saved]);
    for (const i of this._iconDefinitions()) add([i.entity, i.power, i.hold, i.holdFallback, i.fallback, i.restore, i.saved]);
    add(this._config.lights_on_sensor);
    for (const m of this._medidores()) add([m.sensor, m.texto_entidade]);
    this._usadasDe = this._config;
    this._usadas = [...ids];
    this._preCarregar();
    return this._usadas;
  }

  _assinatura() {
    const st = this._hass?.states || {};
    const partes = this._entidadesUsadas().map((e) => `${e}=${st[e]?.state ?? "-"}@${st[e]?.last_updated ?? ""}`);
    return `${Math.floor(Date.now() / 60000)}|${partes.join(";")}`;
  }

  // Deixa as imagens das luzes já carregadas: acender fica instantâneo (sem baixar 2 MB na hora)
  _preCarregar() {
    if (typeof Image === "undefined") return; // fora do navegador (testes)
    const urls = new Set();
    for (const l of this._layerDefinitions()) [l.on, l.map, ...Object.values(l.images || {})].filter(Boolean).forEach((u) => urls.add(this._versioned(u)));
    this._imgsPre = [...urls].map((u) => { const i = new Image(); i.decoding = "async"; i.src = u; return i; });
  }

  static getStubConfig() {
    return { casa: "casa" };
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

  _isOn(entityId) {
    return this._state(entityId) === "on";
  }

  _callService(domain, service, data) {
    if (!this._hass) return;
    this._hass.callService(domain, service, data);
  }

  _toggle(entityId) {
    if (!entityId) return;
    const domain = entityId.split(".")[0];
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

  // Detalhes (cores) do Led: liga a energia se precisar e espera o controlador voltar (até 60 s).
  _powerDetails(entityId, powerId, key = entityId) {
    const ready = () => !["unavailable", "unknown"].includes(this._state(entityId));
    if (this._isOn(powerId) && ready()) {
      this._moreInfo(entityId);
      return;
    }
    if (!this._isOn(powerId)) this._callService("switch", "turn_on", { entity_id: powerId });
    // Aviso na planta (abaixo do ícone) enquanto a lâmpada/controlador conecta; a janela de cor abre quando responder.
    this._connecting = this._connecting || {};
    clearInterval(this._connecting[key]?.timer);
    const aviso = { failed: false };
    this._connecting[key] = aviso;
    this._render();
    const t0 = Date.now();
    aviso.timer = setInterval(() => {
      if (ready()) {
        clearInterval(aviso.timer);
        delete this._connecting[key];
        this._render();
        this._moreInfo(entityId);
      } else if (Date.now() - t0 > 60000) {
        clearInterval(aviso.timer);
        aviso.failed = true;
        this._render();
        setTimeout(() => {
          if (this._connecting[key] === aviso) delete this._connecting[key];
          this._render();
        }, 6000);
      }
    }, 500);
  }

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
    const left = Math.ceil((this._restoreEstimate(item.entity) - (Date.now() - this._restoreRuns[item.entity])) / 1000);
    return { seconds: left > 0 ? `${left}s` : "…", swatch: this._savedSwatch(item) };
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

  // Redesenha a cada 1 s enquanto alguma contagem está ativa (o HA não manda atualização a cada segundo).
  _restoreTick(active) {
    if (active && !this._restoreTimer) this._restoreTimer = setInterval(() => this._render(), 1000);
    if (!active && this._restoreTimer) {
      clearInterval(this._restoreTimer);
      this._restoreTimer = null;
    }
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
    return `${src}?v=${CO_FLOORPLAN_IMG_VERSION}`;
  }

  _attr(entityId, name) {
    return this._hass?.states?.[entityId]?.attributes?.[name];
  }

  _baseImage() {
    return this._versioned(this._config.image || "");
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
  _layerDefinitions() {
    return this._camel(Array.isArray(this._config.layers) ? this._config.layers : []).map((l) => {
      const type = l.type || (l.images ? "color" : l.map ? "rgb" : "switch");
      return {
        ...l,
        type,
        on: l.on || l.image,
        controlEntity: l.controlEntity || l.entity,
      };
    });
  }

  // Ícones clicáveis (x, y em % da imagem).
  _iconDefinitions() {
    return this._camel(Array.isArray(this._config.icons) ? this._config.icons : []).filter((c) => c && c.entity && !c.oculto);
  }

  _rgbColor(entityId) {
    const rgb = this._attr(entityId, "rgb_color");
    if (Array.isArray(rgb) && rgb.length === 3) return `rgb(${rgb.map((v) => Math.round(Number(v) || 0)).join(",")})`;
    const hs = this._attr(entityId, "hs_color");
    if (Array.isArray(hs) && hs.length === 2) return `hsl(${Number(hs[0]) || 0}, ${Number(hs[1]) || 0}%, 50%)`;
    return "rgb(255,255,255)";
  }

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

  _renderRgbLayer(layer) {
    const view = this._rgbView(layer);
    if (!view) return "";
    const brightness = Number(view.brightness);
    const level = view.brightness !== null && Number.isFinite(brightness) ? Math.max(0.1, Math.pow(brightness / 255, 0.6)) : 1;
    const effect = { ...CO_RGB_EFFECTS, ...(this._config.rgb_effects || {}) }[view.effect];
    // Fase calculada pelo relógio: a animação não reinicia a cada atualização do HA.
    const anim = effect
      ? `animation: ${effect.anim} ${effect.ms}ms ${effect.steps ? "steps(6, jump-none)" : "linear"} infinite;
         animation-delay: -${Date.now() % effect.ms}ms;`
      : "";
    return `
      <div class="rgb-layer" style="opacity:${level.toFixed(3)};">
        <img src="${this._escapeHtml(this._versioned(layer.map))}" alt="">
        <div class="rgb-tint" style="background:${view.color};${anim}"></div>
      </div>
    `;
  }

  _renderLayers() {
    return this._layerDefinitions().map((layer) => {
      if (layer.type === "rgb") return this._renderRgbLayer(this._resolveCfg(layer));

      let src = this._transparentImage();

      if (layer.type === "switch") {
        src = this._isOn(layer.entity) ? this._versioned(layer.on) : this._transparentImage();
      }

      if (layer.type === "color") {
        if (this._isOn(layer.controlEntity)) {
          const colorState = this._state(layer.colorEntity);
          src = this._versioned(layer.images[colorState]) || this._transparentImage();
        }
      }

      return `<img class="light-layer" src="${this._escapeHtml(src)}" alt="">`;
    }).join("");
  }

  _renderIcons() {
    const iconSize = Number(this._config.icon_size || 0);
    const cssSize = iconSize > 0 ? `${iconSize}px` : "var(--co-floorplan-icon-size)";

    return this._iconDefinitions().map((cfg) => {
      const item = this._resolveCfg(cfg);
      const state = this._state(item.entity);
      const powerOff = item.power ? !this._isOn(item.power) : false;
      // Led com relé: segue o relé na hora e usa a última cor enquanto o controlador reconecta.
      const rgbView = item.kind === "rgb" && item.power ? this._rgbView(item) : undefined;
      // Sem energia o Led aparece apagado (não indisponível).
      const unavailable = !powerOff && !rgbView && (state === "unavailable" || state === "unknown");
      let on = rgbView !== undefined ? Boolean(rgbView) : (!powerOff && state === "on");
      let color = on ? "var(--co-floorplan-icon-on-color)" : (item.color || "white");
      let glow = "rgba(3,169,244,0.65)";
      let label = "";

      if (item.kind === "climate") {
        on = !unavailable && state !== "off";
        const modeColor = CO_CLIMATE_COLORS[state] || "var(--co-floorplan-icon-on-color)";
        color = on ? modeColor : (item.color || "white");
        glow = on ? modeColor : glow;
        const target = Number(this._attr(item.entity, "temperature"));
        if (on && Number.isFinite(target)) label = `${Math.round(target)}°`;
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
          labelHtml = `<span class="icon-label is-busy">Ajustando ${swatch}${this._escapeHtml(busy.seconds)}</span>`;
        }
      }

      const opacity = unavailable ? 0.35 : (item.opacity ?? 0.8);
      const action = item.kind === "climate" ? "more-info" : "toggle";
      // Área de toque livre (editor do Co-House): formato círculo/retângulo com tamanho em % da planta; aparência
      // invisível ou só ao passar o mouse. Sem esses campos o botão fica exatamente como antes.
      const forma = ["circulo", "retangulo"].includes(item.forma) ? item.forma : "";
      const aparencia = ["invisivel", "hover"].includes(item.aparencia) ? item.aparencia : "";
      const w = Math.max(0.5, Math.min(100, Number(item.w) || 6)), h = Math.max(0.5, Math.min(100, Number(item.h) || 8));
      const extraClass = `${forma ? ` area area-${forma}` : ""}${aparencia ? ` ap-${aparencia}` : ""}`;
      const extraStyle = forma === "circulo" ? `width:${w}%;height:auto;aspect-ratio:1;`
        : forma === "retangulo" ? `width:${w}%;height:${h}%;border-radius:6px;` : "";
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
        >
          ${!aparencia || (aparencia === "hover" && !forma) ? `<ha-icon icon="${this._escapeHtml(item.icon || "mdi:lightbulb")}"></ha-icon>` : ""}
          ${labelHtml}
        </button>
      `;
    }).join("");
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
          .greeting-date { font-size: ${f(11, e1)}px; }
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
        @media (max-width: 380px) and (orientation: landscape) { .chip { font-size: ${f(11, e2)}px; padding: 0 ${f(10, e2)}px; } }`;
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
    return (Array.isArray(this._config.medidores) ? this._config.medidores : []).filter((m) => m && typeof m.sensor === "string" && m.sensor.includes("."));
  }

  _textoPotencia(sensor) {
    const st = this._hass?.states?.[sensor];
    const v = parseFloat(st?.state);
    if (!Number.isFinite(v)) return null;
    const un = st.attributes?.unit_of_measurement || "W";
    const casas = un === "W" ? 0 : (Math.abs(v) < 10 ? 2 : 1);
    return { v, txt: `${v.toLocaleString("pt-BR", { maximumFractionDigits: casas })} ${un}` };
  }

  // O que um indicador mostra agora: { icone, txt, estado } ou null (escondido).
  // tipo "consumo" (padrão): potência acima do mínimo. tipo "estado": presença, movimento, porta… quando ligado/sempre/igual a.
  _vistaIndicador(m) {
    if (m.tipo !== "estado") {
      const p = this._textoPotencia(m.sensor), minimo = Number(m.minimo);
      if (!p || p.v < (Number.isFinite(minimo) ? minimo : 0)) return null;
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

  _renderMedidores() {
    return this._medidores().map((m) => {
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
    return [...new Set(this._layerDefinitions().map((l) => l.power || l.controlEntity || l.entity).filter(Boolean))];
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
          <span>${safeCount} ${label}</span>
        </button>`}
        ${o.botao === false ? "" : `<button class="chip chip-danger" data-action="turn-off-all">
          <ha-icon icon="mdi:power"></ha-icon>
          <span>${this._escapeHtml(String(o.texto_botao || "").trim() || "Desligar Todas as Luzes")}</span>
        </button>`}
      </div>
    `;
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
        <div class="phone-icon">📱</div>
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
      if (!img.naturalWidth || !img.naturalHeight) return;
      const ratio = img.naturalWidth / img.naturalHeight;
      if (Number.isFinite(ratio) && ratio > 0 && Math.abs((this._imageRatio || 0) - ratio) > 0.001) {
        this._imageRatio = ratio;
        this._render();
      }
    };

    if (img.complete) update();
    img.addEventListener("load", update, { once: true });
  }

  _render() {
    if (!this.shadowRoot) return;

    // Celular deitado: iPhones grandes passam de 900 px de largura, então vale a altura baixa.
    const isPhoneLandscape = window.innerHeight <= 500 && window.innerWidth > window.innerHeight;
    const isMobile = window.innerWidth <= 900 || isPhoneLandscape;
    const isPortrait = window.innerHeight > window.innerWidth;
    const forceShow = this._config.show_in_portrait === true;

    const sceneOffsetX = this._numCfg("scene_offset_x", 0);
    const sceneOffsetY = this._numCfg("scene_offset_y", 0);
    const sceneScale = this._numCfg("scene_scale", 1);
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

    this.shadowRoot.innerHTML = `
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

        .light-layer {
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
        .light-button.area { border-radius: 50%; }
        .light-button.ap-invisivel ha-icon, .ap-label { display: none; }
        .light-button.ap-hover:not(.area) ha-icon { opacity: 0; transition: opacity .15s; }
        .light-button.ap-hover:not(.area):hover ha-icon, .light-button.ap-hover:not(.area):focus-visible ha-icon { opacity: 1; }
        .light-button.ap-invisivel, .light-button.area.ap-hover { transition: background-color .15s, box-shadow .15s; }
        .light-button.area.ap-hover:hover { background: rgba(255,255,255,0.12); box-shadow: inset 0 0 0 2px rgba(255,255,255,0.35); }
        .light-button.ap-invisivel:active, .light-button.ap-hover:active { background: rgba(255,255,255,0.18); }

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

        .rgb-tint {
          position: absolute;
          inset: 0;
          mix-blend-mode: multiply;
        }

        @keyframes co-rgb-cycle {
          0% { background: #ff0000; }
          16.66% { background: #ffff00; }
          33.33% { background: #00ff00; }
          50% { background: #00ffff; }
          66.66% { background: #0000ff; }
          83.33% { background: #ff00ff; }
          100% { background: #ff0000; }
        }

        @keyframes co-rgb-jump {
          0% { background: #ff0000; }
          20% { background: #ffff00; }
          40% { background: #00ff00; }
          60% { background: #00ffff; }
          80% { background: #0000ff; }
          100% { background: #ff00ff; }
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
          color: var(--primary-text-color, #fff);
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
          color: var(--primary-text-color, #fff);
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
          color: var(--primary-text-color, #fff);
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
            font-size: 11px;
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
            font-size: 11px;
            padding: 0 10px;
          }
        }${this._cssMedidores()}${this._cssEscala()}
      </style>

      ${!this._config.image ? this._renderSetupHint() : (isMobile && isPortrait && !forceShow) ? this._renderPortraitWarning() : `
        <ha-card>
          <div class="wrap">
            <div class="floorplan-viewport">
              <div class="floorplan-scene">
                <img class="base-image" src="${this._escapeHtml(this._baseImage())}" alt="Floorplan">
                ${this._renderLayers()}
                ${this._renderGreeting()}
                ${this._renderIcons()}
                ${this._renderLightChips()}${this._renderMedidores()}
              </div>
            </div>
          </div>
        </ha-card>
      `}
    `;

    this._syncImageRatio();

    this.shadowRoot.querySelectorAll(".light-button").forEach((btn) => {
      const entityId = btn.getAttribute("data-entity");
      const powerId = btn.getAttribute("data-power");
      const tap = btn.getAttribute("data-tap");
      const canHold = btn.getAttribute("data-hold") === "1";
      const holdEntity = btn.getAttribute("data-hold-entity");
      // Tecla com "hold": segurar abre o editor de cor das lâmpadas que ela alimenta (liga a tecla e espera, se preciso).
      const details = () => (holdEntity ? this._powerDetails(holdEntity, entityId, entityId)
        : powerId ? this._powerDetails(entityId, powerId) : this._moreInfo(entityId));
      let holdTimer = null;
      let held = false;

      // Segurar ~1 s abre os detalhes (escolha de cor): tempo maior para um toque lento não virar "segurar".
      const cancelHold = () => {
        clearTimeout(holdTimer);
        holdTimer = null;
      };
      btn.addEventListener("pointerdown", () => {
        held = false;
        if (!canHold) return;
        cancelHold();
        holdTimer = setTimeout(() => {
          held = true;
          details();
        }, 1000);
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach((name) => btn.addEventListener(name, cancelHold));
      btn.addEventListener("contextmenu", (ev) => ev.preventDefault());

      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (held) {
          held = false;
          return;
        }
        if (tap === "more-info") this._moreInfo(entityId);
        else if (powerId) this._powerTap(entityId, powerId, btn.getAttribute("data-light-only") === "1");
        else this._toggle(entityId);
      });
      btn.addEventListener("dblclick", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        // Com energia/tecla (Led e banheiros) o 1º clique já liga/desliga: aí só o "segurar" abre a cor.
        if (powerId || holdEntity) return;
        details();
      });
    });

    this.shadowRoot.querySelectorAll(".medidor").forEach((btn) => btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this._moreInfo(btn.getAttribute("data-sensor"));
    }));

    this.shadowRoot.querySelectorAll("[data-action='turn-off-all']").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const all = this._config.turn_off_all;
        if (all) this._callService(all.split(".")[0], "turn_off", { entity_id: all });
        else this._callService("homeassistant", "turn_off", { entity_id: this._layerEntities().filter((e) => this._isOn(e)) });
      });
    });
  }
}

if (!customElements.get("co-house-card")) customElements.define("co-house-card", CoHouseCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "co-house-card")) window.customCards.push({
  type: "co-house-card",
  name: "Co-House",
  description: "Planta da casa com luzes acesas por imagem, Led RGB e ar-condicionado.",
});
