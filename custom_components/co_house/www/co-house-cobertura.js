// node_modules/@lit/reactive-element/css-tag.js
var e = globalThis, t = e.ShadowRoot && (e.ShadyCSS === void 0 || e.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype, n = Symbol(), r = /* @__PURE__ */ new WeakMap(), i = class {
	constructor(e, t, r) {
		if (this._$cssResult$ = !0, r !== n) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
		this.cssText = e, this.t = t;
	}
	get styleSheet() {
		let e = this.o, n = this.t;
		if (t && e === void 0) {
			let t = n !== void 0 && n.length === 1;
			t && (e = r.get(n)), e === void 0 && ((this.o = e = new CSSStyleSheet()).replaceSync(this.cssText), t && r.set(n, e));
		}
		return e;
	}
	toString() {
		return this.cssText;
	}
}, a = (e) => new i(typeof e == "string" ? e : e + "", void 0, n), o = (e, ...t) => new i(e.length === 1 ? e[0] : t.reduce((t, n, r) => t + ((e) => {
	if (!0 === e._$cssResult$) return e.cssText;
	if (typeof e == "number") return e;
	throw Error("Value passed to 'css' function must be a 'css' function result: " + e + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
})(n) + e[r + 1], e[0]), e, n), s = (n, r) => {
	if (t) n.adoptedStyleSheets = r.map((e) => e instanceof CSSStyleSheet ? e : e.styleSheet);
	else for (let t of r) {
		let r = document.createElement("style"), i = e.litNonce;
		i !== void 0 && r.setAttribute("nonce", i), r.textContent = t.cssText, n.appendChild(r);
	}
}, c = t ? (e) => e : (e) => e instanceof CSSStyleSheet ? ((e) => {
	let t = "";
	for (let n of e.cssRules) t += n.cssText;
	return a(t);
})(e) : e, { is: l, defineProperty: u, getOwnPropertyDescriptor: d, getOwnPropertyNames: ee, getOwnPropertySymbols: te, getPrototypeOf: ne } = Object, f = globalThis, p = f.trustedTypes, re = p ? p.emptyScript : "", ie = f.reactiveElementPolyfillSupport, m = (e, t) => e, h = {
	toAttribute(e, t) {
		switch (t) {
			case Boolean:
				e = e ? re : null;
				break;
			case Object:
			case Array: e = e == null ? e : JSON.stringify(e);
		}
		return e;
	},
	fromAttribute(e, t) {
		let n = e;
		switch (t) {
			case Boolean:
				n = e !== null;
				break;
			case Number:
				n = e === null ? null : Number(e);
				break;
			case Object:
			case Array: try {
				n = JSON.parse(e);
			} catch {
				n = null;
			}
		}
		return n;
	}
}, g = (e, t) => !l(e, t), _ = {
	attribute: !0,
	type: String,
	converter: h,
	reflect: !1,
	useDefault: !1,
	hasChanged: g
};
Symbol.metadata ??= Symbol("metadata"), f.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
var v = class extends HTMLElement {
	static addInitializer(e) {
		this._$Ei(), (this.l ??= []).push(e);
	}
	static get observedAttributes() {
		return this.finalize(), this._$Eh && [...this._$Eh.keys()];
	}
	static createProperty(e, t = _) {
		if (t.state && (t.attribute = !1), this._$Ei(), this.prototype.hasOwnProperty(e) && ((t = Object.create(t)).wrapped = !0), this.elementProperties.set(e, t), !t.noAccessor) {
			let n = Symbol(), r = this.getPropertyDescriptor(e, n, t);
			r !== void 0 && u(this.prototype, e, r);
		}
	}
	static getPropertyDescriptor(e, t, n) {
		let { get: r, set: i } = d(this.prototype, e) ?? {
			get() {
				return this[t];
			},
			set(e) {
				this[t] = e;
			}
		};
		return {
			get: r,
			set(t) {
				let a = r?.call(this);
				i?.call(this, t), this.requestUpdate(e, a, n);
			},
			configurable: !0,
			enumerable: !0
		};
	}
	static getPropertyOptions(e) {
		return this.elementProperties.get(e) ?? _;
	}
	static _$Ei() {
		if (this.hasOwnProperty(m("elementProperties"))) return;
		let e = ne(this);
		e.finalize(), e.l !== void 0 && (this.l = [...e.l]), this.elementProperties = new Map(e.elementProperties);
	}
	static finalize() {
		if (this.hasOwnProperty(m("finalized"))) return;
		if (this.finalized = !0, this._$Ei(), this.hasOwnProperty(m("properties"))) {
			let e = this.properties, t = [...ee(e), ...te(e)];
			for (let n of t) this.createProperty(n, e[n]);
		}
		let e = this[Symbol.metadata];
		if (e !== null) {
			let t = litPropertyMetadata.get(e);
			if (t !== void 0) for (let [e, n] of t) this.elementProperties.set(e, n);
		}
		this._$Eh = /* @__PURE__ */ new Map();
		for (let [e, t] of this.elementProperties) {
			let n = this._$Eu(e, t);
			n !== void 0 && this._$Eh.set(n, e);
		}
		this.elementStyles = this.finalizeStyles(this.styles);
	}
	static finalizeStyles(e) {
		let t = [];
		if (Array.isArray(e)) {
			let n = new Set(e.flat(1 / 0).reverse());
			for (let e of n) t.unshift(c(e));
		} else e !== void 0 && t.push(c(e));
		return t;
	}
	static _$Eu(e, t) {
		let n = t.attribute;
		return !1 === n ? void 0 : typeof n == "string" ? n : typeof e == "string" ? e.toLowerCase() : void 0;
	}
	constructor() {
		super(), this._$Ep = void 0, this.isUpdatePending = !1, this.hasUpdated = !1, this._$Em = null, this._$Ev();
	}
	_$Ev() {
		this._$ES = new Promise((e) => this.enableUpdating = e), this._$AL = /* @__PURE__ */ new Map(), this._$E_(), this.requestUpdate(), this.constructor.l?.forEach((e) => e(this));
	}
	addController(e) {
		(this._$EO ??= /* @__PURE__ */ new Set()).add(e), this.renderRoot !== void 0 && this.isConnected && e.hostConnected?.();
	}
	removeController(e) {
		this._$EO?.delete(e);
	}
	_$E_() {
		let e = /* @__PURE__ */ new Map(), t = this.constructor.elementProperties;
		for (let n of t.keys()) this.hasOwnProperty(n) && (e.set(n, this[n]), delete this[n]);
		e.size > 0 && (this._$Ep = e);
	}
	createRenderRoot() {
		let e = this.shadowRoot ?? this.attachShadow(this.constructor.shadowRootOptions);
		return s(e, this.constructor.elementStyles), e;
	}
	connectedCallback() {
		this.renderRoot ??= this.createRenderRoot(), this.enableUpdating(!0), this._$EO?.forEach((e) => e.hostConnected?.());
	}
	enableUpdating(e) {}
	disconnectedCallback() {
		this._$EO?.forEach((e) => e.hostDisconnected?.());
	}
	attributeChangedCallback(e, t, n) {
		this._$AK(e, n);
	}
	_$ET(e, t) {
		let n = this.constructor.elementProperties.get(e), r = this.constructor._$Eu(e, n);
		if (r !== void 0 && !0 === n.reflect) {
			let i = (n.converter?.toAttribute === void 0 ? h : n.converter).toAttribute(t, n.type);
			this._$Em = e, i == null ? this.removeAttribute(r) : this.setAttribute(r, i), this._$Em = null;
		}
	}
	_$AK(e, t) {
		let n = this.constructor, r = n._$Eh.get(e);
		if (r !== void 0 && this._$Em !== r) {
			let e = n.getPropertyOptions(r), i = typeof e.converter == "function" ? { fromAttribute: e.converter } : e.converter?.fromAttribute === void 0 ? h : e.converter;
			this._$Em = r;
			let a = i.fromAttribute(t, e.type);
			this[r] = a ?? this._$Ej?.get(r) ?? a, this._$Em = null;
		}
	}
	requestUpdate(e, t, n, r = !1, i) {
		if (e !== void 0) {
			let a = this.constructor;
			if (!1 === r && (i = this[e]), n ??= a.getPropertyOptions(e), !((n.hasChanged ?? g)(i, t) || n.useDefault && n.reflect && i === this._$Ej?.get(e) && !this.hasAttribute(a._$Eu(e, n)))) return;
			this.C(e, t, n);
		}
		!1 === this.isUpdatePending && (this._$ES = this._$EP());
	}
	C(e, t, { useDefault: n, reflect: r, wrapped: i }, a) {
		n && !(this._$Ej ??= /* @__PURE__ */ new Map()).has(e) && (this._$Ej.set(e, a ?? t ?? this[e]), !0 !== i || a !== void 0) || (this._$AL.has(e) || (this.hasUpdated || n || (t = void 0), this._$AL.set(e, t)), !0 === r && this._$Em !== e && (this._$Eq ??= /* @__PURE__ */ new Set()).add(e));
	}
	async _$EP() {
		this.isUpdatePending = !0;
		try {
			await this._$ES;
		} catch (e) {
			Promise.reject(e);
		}
		let e = this.scheduleUpdate();
		return e != null && await e, !this.isUpdatePending;
	}
	scheduleUpdate() {
		return this.performUpdate();
	}
	performUpdate() {
		if (!this.isUpdatePending) return;
		if (!this.hasUpdated) {
			if (this.renderRoot ??= this.createRenderRoot(), this._$Ep) {
				for (let [e, t] of this._$Ep) this[e] = t;
				this._$Ep = void 0;
			}
			let e = this.constructor.elementProperties;
			if (e.size > 0) for (let [t, n] of e) {
				let { wrapped: e } = n, r = this[t];
				!0 !== e || this._$AL.has(t) || r === void 0 || this.C(t, void 0, n, r);
			}
		}
		let e = !1, t = this._$AL;
		try {
			e = this.shouldUpdate(t), e ? (this.willUpdate(t), this._$EO?.forEach((e) => e.hostUpdate?.()), this.update(t)) : this._$EM();
		} catch (t) {
			throw e = !1, this._$EM(), t;
		}
		e && this._$AE(t);
	}
	willUpdate(e) {}
	_$AE(e) {
		this._$EO?.forEach((e) => e.hostUpdated?.()), this.hasUpdated || (this.hasUpdated = !0, this.firstUpdated(e)), this.updated(e);
	}
	_$EM() {
		this._$AL = /* @__PURE__ */ new Map(), this.isUpdatePending = !1;
	}
	get updateComplete() {
		return this.getUpdateComplete();
	}
	getUpdateComplete() {
		return this._$ES;
	}
	shouldUpdate(e) {
		return !0;
	}
	update(e) {
		this._$Eq &&= this._$Eq.forEach((e) => this._$ET(e, this[e])), this._$EM();
	}
	updated(e) {}
	firstUpdated(e) {}
};
v.elementStyles = [], v.shadowRootOptions = { mode: "open" }, v[m("elementProperties")] = /* @__PURE__ */ new Map(), v[m("finalized")] = /* @__PURE__ */ new Map(), ie?.({ ReactiveElement: v }), (f.reactiveElementVersions ??= []).push("2.1.2");
// node_modules/lit-html/lit-html.js
var y = globalThis, b = (e) => e, x = y.trustedTypes, S = x ? x.createPolicy("lit-html", { createHTML: (e) => e }) : void 0, C = "$lit$", w = `lit$${Math.random().toFixed(9).slice(2)}$`, T = "?" + w, ae = `<${T}>`, E = document, D = () => E.createComment(""), O = (e) => e === null || typeof e != "object" && typeof e != "function", k = Array.isArray, oe = (e) => k(e) || typeof e?.[Symbol.iterator] == "function", A = "[ 	\n\f\r]", j = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g, M = /-->/g, N = />/g, P = RegExp(`>|${A}(?:([^\\s"'>=/]+)(${A}*=${A}*(?:[^ \t\n\f\r"'\`<>=]|("|')|))|$)`, "g"), F = /'/g, I = /"/g, L = /^(?:script|style|textarea|title)$/i, R = ((e) => (t, ...n) => ({
	_$litType$: e,
	strings: t,
	values: n
}))(1), z = Symbol.for("lit-noChange"), B = Symbol.for("lit-nothing"), V = /* @__PURE__ */ new WeakMap(), H = E.createTreeWalker(E, 129);
function U(e, t) {
	if (!k(e) || !e.hasOwnProperty("raw")) throw Error("invalid template strings array");
	return S === void 0 ? t : S.createHTML(t);
}
var se = (e, t) => {
	let n = e.length - 1, r = [], i, a = t === 2 ? "<svg>" : t === 3 ? "<math>" : "", o = j;
	for (let t = 0; t < n; t++) {
		let n = e[t], s, c, l = -1, u = 0;
		for (; u < n.length && (o.lastIndex = u, c = o.exec(n), c !== null);) u = o.lastIndex, o === j ? c[1] === "!--" ? o = M : c[1] === void 0 ? c[2] === void 0 ? c[3] !== void 0 && (o = P) : (L.test(c[2]) && (i = RegExp("</" + c[2], "g")), o = P) : o = N : o === P ? c[0] === ">" ? (o = i ?? j, l = -1) : c[1] === void 0 ? l = -2 : (l = o.lastIndex - c[2].length, s = c[1], o = c[3] === void 0 ? P : c[3] === "\"" ? I : F) : o === I || o === F ? o = P : o === M || o === N ? o = j : (o = P, i = void 0);
		let d = o === P && e[t + 1].startsWith("/>") ? " " : "";
		a += o === j ? n + ae : l >= 0 ? (r.push(s), n.slice(0, l) + C + n.slice(l) + w + d) : n + w + (l === -2 ? t : d);
	}
	return [U(e, a + (e[n] || "<?>") + (t === 2 ? "</svg>" : t === 3 ? "</math>" : "")), r];
}, W = class e {
	constructor({ strings: t, _$litType$: n }, r) {
		let i;
		this.parts = [];
		let a = 0, o = 0, s = t.length - 1, c = this.parts, [l, u] = se(t, n);
		if (this.el = e.createElement(l, r), H.currentNode = this.el.content, n === 2 || n === 3) {
			let e = this.el.content.firstChild;
			e.replaceWith(...e.childNodes);
		}
		for (; (i = H.nextNode()) !== null && c.length < s;) {
			if (i.nodeType === 1) {
				if (i.hasAttributes()) for (let e of i.getAttributeNames()) if (e.endsWith(C)) {
					let t = u[o++], n = i.getAttribute(e).split(w), r = /([.?@])?(.*)/.exec(t);
					c.push({
						type: 1,
						index: a,
						name: r[2],
						strings: n,
						ctor: r[1] === "." ? le : r[1] === "?" ? ue : r[1] === "@" ? de : q
					}), i.removeAttribute(e);
				} else e.startsWith(w) && (c.push({
					type: 6,
					index: a
				}), i.removeAttribute(e));
				if (L.test(i.tagName)) {
					let e = i.textContent.split(w), t = e.length - 1;
					if (t > 0) {
						i.textContent = x ? x.emptyScript : "";
						for (let n = 0; n < t; n++) i.append(e[n], D()), H.nextNode(), c.push({
							type: 2,
							index: ++a
						});
						i.append(e[t], D());
					}
				}
			} else if (i.nodeType === 8) {
				if (i.data === T) c.push({
					type: 2,
					index: a
				});
				else {
					let e = -1;
					for (; (e = i.data.indexOf(w, e + 1)) !== -1;) c.push({
						type: 7,
						index: a
					}), e += w.length - 1;
				}
			}
			a++;
		}
	}
	static createElement(e, t) {
		let n = E.createElement("template");
		return n.innerHTML = e, n;
	}
};
function G(e, t, n = e, r) {
	if (t === z) return t;
	let i = r === void 0 ? n._$Cl : n._$Co?.[r], a = O(t) ? void 0 : t._$litDirective$;
	return i?.constructor !== a && (i?._$AO?.(!1), a === void 0 ? i = void 0 : (i = new a(e), i._$AT(e, n, r)), r === void 0 ? n._$Cl = i : (n._$Co ??= [])[r] = i), i !== void 0 && (t = G(e, i._$AS(e, t.values), i, r)), t;
}
var ce = class {
	constructor(e, t) {
		this._$AV = [], this._$AN = void 0, this._$AD = e, this._$AM = t;
	}
	get parentNode() {
		return this._$AM.parentNode;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	u(e) {
		let { el: { content: t }, parts: n } = this._$AD, r = (e?.creationScope ?? E).importNode(t, !0);
		H.currentNode = r;
		let i = H.nextNode(), a = 0, o = 0, s = n[0];
		for (; s !== void 0;) {
			if (a === s.index) {
				let t;
				s.type === 2 ? t = new K(i, i.nextSibling, this, e) : s.type === 1 ? t = new s.ctor(i, s.name, s.strings, this, e) : s.type === 6 && (t = new fe(i, this, e)), this._$AV.push(t), s = n[++o];
			}
			a !== s?.index && (i = H.nextNode(), a++);
		}
		return H.currentNode = E, r;
	}
	p(e) {
		let t = 0;
		for (let n of this._$AV) n !== void 0 && (n.strings === void 0 ? n._$AI(e[t]) : (n._$AI(e, n, t), t += n.strings.length - 2)), t++;
	}
}, K = class e {
	get _$AU() {
		return this._$AM?._$AU ?? this._$Cv;
	}
	constructor(e, t, n, r) {
		this.type = 2, this._$AH = B, this._$AN = void 0, this._$AA = e, this._$AB = t, this._$AM = n, this.options = r, this._$Cv = r?.isConnected ?? !0;
	}
	get parentNode() {
		let e = this._$AA.parentNode, t = this._$AM;
		return t !== void 0 && e?.nodeType === 11 && (e = t.parentNode), e;
	}
	get startNode() {
		return this._$AA;
	}
	get endNode() {
		return this._$AB;
	}
	_$AI(e, t = this) {
		e = G(this, e, t), O(e) ? e === B || e == null || e === "" ? (this._$AH !== B && this._$AR(), this._$AH = B) : e !== this._$AH && e !== z && this._(e) : e._$litType$ === void 0 ? e.nodeType === void 0 ? oe(e) ? this.k(e) : this._(e) : this.T(e) : this.$(e);
	}
	O(e) {
		return this._$AA.parentNode.insertBefore(e, this._$AB);
	}
	T(e) {
		this._$AH !== e && (this._$AR(), this._$AH = this.O(e));
	}
	_(e) {
		this._$AH !== B && O(this._$AH) ? this._$AA.nextSibling.data = e : this.T(E.createTextNode(e)), this._$AH = e;
	}
	$(e) {
		let { values: t, _$litType$: n } = e, r = typeof n == "number" ? this._$AC(e) : (n.el === void 0 && (n.el = W.createElement(U(n.h, n.h[0]), this.options)), n);
		if (this._$AH?._$AD === r) this._$AH.p(t);
		else {
			let e = new ce(r, this), n = e.u(this.options);
			e.p(t), this.T(n), this._$AH = e;
		}
	}
	_$AC(e) {
		let t = V.get(e.strings);
		return t === void 0 && V.set(e.strings, t = new W(e)), t;
	}
	k(t) {
		k(this._$AH) || (this._$AH = [], this._$AR());
		let n = this._$AH, r, i = 0;
		for (let a of t) i === n.length ? n.push(r = new e(this.O(D()), this.O(D()), this, this.options)) : r = n[i], r._$AI(a), i++;
		i < n.length && (this._$AR(r && r._$AB.nextSibling, i), n.length = i);
	}
	_$AR(e = this._$AA.nextSibling, t) {
		for (this._$AP?.(!1, !0, t); e !== this._$AB;) {
			let t = b(e).nextSibling;
			b(e).remove(), e = t;
		}
	}
	setConnected(e) {
		this._$AM === void 0 && (this._$Cv = e, this._$AP?.(e));
	}
}, q = class {
	get tagName() {
		return this.element.tagName;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	constructor(e, t, n, r, i) {
		this.type = 1, this._$AH = B, this._$AN = void 0, this.element = e, this.name = t, this._$AM = r, this.options = i, n.length > 2 || n[0] !== "" || n[1] !== "" ? (this._$AH = Array(n.length - 1).fill(/* @__PURE__ */ new String()), this.strings = n) : this._$AH = B;
	}
	_$AI(e, t = this, n, r) {
		let i = this.strings, a = !1;
		if (i === void 0) e = G(this, e, t, 0), a = !O(e) || e !== this._$AH && e !== z, a && (this._$AH = e);
		else {
			let r = e, o, s;
			for (e = i[0], o = 0; o < i.length - 1; o++) s = G(this, r[n + o], t, o), s === z && (s = this._$AH[o]), a ||= !O(s) || s !== this._$AH[o], s === B ? e = B : e !== B && (e += (s ?? "") + i[o + 1]), this._$AH[o] = s;
		}
		a && !r && this.j(e);
	}
	j(e) {
		e === B ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, e ?? "");
	}
}, le = class extends q {
	constructor() {
		super(...arguments), this.type = 3;
	}
	j(e) {
		this.element[this.name] = e === B ? void 0 : e;
	}
}, ue = class extends q {
	constructor() {
		super(...arguments), this.type = 4;
	}
	j(e) {
		this.element.toggleAttribute(this.name, !!e && e !== B);
	}
}, de = class extends q {
	constructor(e, t, n, r, i) {
		super(e, t, n, r, i), this.type = 5;
	}
	_$AI(e, t = this) {
		if ((e = G(this, e, t, 0) ?? B) === z) return;
		let n = this._$AH, r = e === B && n !== B || e.capture !== n.capture || e.once !== n.once || e.passive !== n.passive, i = e !== B && (n === B || r);
		r && this.element.removeEventListener(this.name, this, n), i && this.element.addEventListener(this.name, this, e), this._$AH = e;
	}
	handleEvent(e) {
		typeof this._$AH == "function" ? this._$AH.call(this.options?.host ?? this.element, e) : this._$AH.handleEvent(e);
	}
}, fe = class {
	constructor(e, t, n) {
		this.element = e, this.type = 6, this._$AN = void 0, this._$AM = t, this.options = n;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	_$AI(e) {
		G(this, e);
	}
};
(0, y.litHtmlPolyfillSupport)?.(W, K), (y.litHtmlVersions ??= []).push("3.3.3");
var pe = (e, t, n) => {
	let r = n?.renderBefore ?? t, i = r._$litPart$;
	if (i === void 0) {
		let e = n?.renderBefore ?? null;
		r._$litPart$ = i = new K(t.insertBefore(D(), e), e, void 0, n ?? {});
	}
	return i._$AI(e), i;
}, J = globalThis, Y = class extends v {
	constructor() {
		super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
	}
	createRenderRoot() {
		let e = super.createRenderRoot();
		return this.renderOptions.renderBefore ??= e.firstChild, e;
	}
	update(e) {
		let t = this.render();
		this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(e), this._$Do = pe(t, this.renderRoot, this.renderOptions);
	}
	connectedCallback() {
		super.connectedCallback(), this._$Do?.setConnected(!0);
	}
	disconnectedCallback() {
		super.disconnectedCallback(), this._$Do?.setConnected(!1);
	}
	render() {
		return z;
	}
};
Y._$litElement$ = !0, Y.finalized = !0, J.litElementHydrateSupport?.({ LitElement: Y }), (0, J.litElementPolyfillSupport)?.({ LitElement: Y }), (J.litElementVersions ??= []).push("4.2.2");
// frontend/cobertura/tipos.ts
function me(e) {
	return typeof e.percentual == "number" && Number.isFinite(e.percentual) ? Math.min(100, Math.max(0, e.percentual)) : typeof e.area_m2 == "number" && e.area_m2 > 0 && typeof e.limpa_m2 == "number" && e.limpa_m2 >= 0 ? Math.min(100, e.limpa_m2 / e.area_m2 * 100) : null;
}
// frontend/cobertura/co-house-cobertura-card.ts
var X, Z = "co-house-cobertura-card", Q = 90, $ = class extends Y {
	constructor() {
		super(), this._confirmar = !1;
	}
	setConfig(e) {
		if (!e) throw Error("Configuração vazia.");
		if (e.entity && !e.entity.startsWith("vacuum.")) throw Error("entity precisa ser um robô (vacuum.*).");
		if (e.limite !== void 0 && !(e.limite > 0 && e.limite <= 100)) throw Error("limite vai de 1 a 100.");
		if (e.dados && e.dados.origem !== "ficticio") throw Error("Dados pela configuração são só para prévia e precisam ter origem \"ficticio\".");
		this._config = e, this._confirmar = !1;
	}
	set hass(e) {
		let t = this._hass;
		this._hass = e;
		let n = this._config?.entity;
		(!t || n && t.states[n] !== e.states[n] || t.locale?.language !== e.locale?.language) && this.requestUpdate();
	}
	getCardSize() {
		return 2 + Math.ceil((this._dados()?.comodos.length ?? 1) / 2);
	}
	getGridOptions() {
		return {
			columns: 12,
			min_columns: 6,
			rows: "auto"
		};
	}
	static getStubConfig() {
		return { limite: Q };
	}
	static getConfigForm() {
		return {
			schema: [
				{
					name: "entity",
					selector: { entity: { domain: "vacuum" } }
				},
				{
					name: "titulo",
					selector: { text: {} }
				},
				{
					name: "limite",
					selector: { number: {
						min: 50,
						max: 100,
						step: 5,
						mode: "slider",
						unit_of_measurement: "%"
					} }
				}
			],
			computeLabel: (e) => ({
				entity: "Robô",
				titulo: "Título",
				limite: "Conta como \"faltou\" abaixo de"
			})[e.name] ?? e.name
		};
	}
	_dados() {
		return this._config?.dados ?? null;
	}
	_linhas(e) {
		let t = this._config?.limite ?? Q;
		return e.comodos.map((e) => {
			let n = me(e);
			return {
				...e,
				pct: n,
				faltou: n !== null && n < t
			};
		});
	}
	_fmt(e, t = 0) {
		return new Intl.NumberFormat(this._hass?.locale?.language || "pt-BR", { maximumFractionDigits: t }).format(e);
	}
	_hora(e) {
		let t = new Date(e);
		return Number.isNaN(t.getTime()) ? "" : new Intl.DateTimeFormat(this._hass?.locale?.language || "pt-BR", {
			day: "2-digit",
			month: "2-digit",
			hour: "2-digit",
			minute: "2-digit"
		}).format(t);
	}
	_bloqueio(e, t) {
		if (e.origem === "ficticio") return "Indisponível com dados fictícios.";
		if (!t.length) return null;
		let n = this._config?.entity;
		if (!n) return "Escolha o robô na configuração do card.";
		let r = this._hass?.states[n]?.state;
		return !r || r === "unavailable" || r === "unknown" ? "O robô está indisponível." : t.some((e) => typeof e.numero_robo == "number") ? null : "Os cômodos não têm número no robô.";
	}
	async _limparFaltou(e) {
		let t = this._config?.entity, n = e.map((e) => e.numero_robo).filter((e) => typeof e == "number");
		if (t && n.length && this._hass) {
			this._confirmar = !1;
			try {
				await this._hass.callService("co_vacuum", "clean_room", {
					entity_id: t,
					rooms: n
				}), this._msg = {
					texto: `Robô enviado para ${n.length} ${n.length === 1 ? "cômodo" : "cômodos"}.`,
					erro: !1
				};
			} catch (e) {
				this._msg = {
					texto: `Não deu para mandar o robô: ${e instanceof Error ? e.message : String(e)}`,
					erro: !0
				};
			}
		}
	}
	render() {
		if (!this._config) return B;
		let e = this._config.titulo || "Cobertura da limpeza", t = this._dados();
		if (!t || !t.comodos.length) return R`<ha-card>
        <div class="cab"><h2>${e}</h2></div>
        <p class="vazio">Ainda não há dados de cobertura. Eles virão do Co-Vacuum depois de uma limpeza.</p>
      </ha-card>`;
		let n = this._linhas(t), r = n.filter((e) => typeof e.area_m2 == "number" && e.area_m2 > 0 && typeof e.limpa_m2 == "number"), i = r.length === n.length && r.length ? r.reduce((e, t) => e + t.limpa_m2, 0) / r.reduce((e, t) => e + t.area_m2, 0) * 100 : null, a = n.filter((e) => e.faltou), o = this._bloqueio(t, a), s = this._hora(t.limpeza.inicio), c = {
			limpando: "limpando agora",
			concluida: "concluída",
			interrompida: "interrompida"
		}[t.limpeza.estado ?? "concluida"], l = r.reduce((e, t) => e + t.limpa_m2, 0), u = r.reduce((e, t) => e + t.area_m2, 0), d = i === null ? `${n.length - a.length} de ${n.length} cômodos completos` : `${this._fmt(l, 1)} de ${this._fmt(u, 1)} m²`;
		return R`<ha-card>
      <div class="cab">
        <h2>${e}</h2>
        ${i === null ? B : R`<span class="total" aria-label=${`${this._fmt(i)}% limpo no total`}>${this._fmt(i)}%</span>`}
      </div>
      <p class="sub">
        <span>${d}</span>
        <span>${s ? `${s} · ` : ""}${c}</span>
        ${t.origem === "medido" ? B : R`<span class="origem ${t.origem}">${t.origem === "ficticio" ? "Dados fictícios" : "Estimado"}</span>`}
      </p>

      <ul class="lista">
        ${n.map((e) => R`<li class=${e.faltou ? "faltou" : ""}>
          <span class="nome">${e.nome}</span>
          ${e.pct === null ? R`<span class="sem">sem dado</span>` : R`<span class="barra" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(e.pct)}
                  aria-label=${`${e.nome}: ${this._fmt(e.pct)}% limpo`}><i style=${`width:${e.pct}%`}></i></span>
                <span class="pct">${this._fmt(e.pct)}%</span>`}
          ${e.faltou ? R`<span class="tag">faltou</span>` : B}
        </li>`)}
      </ul>

      ${a.length ? this._acao(a, o) : R`<p class="ok" role="status">Todos os cômodos com dado passaram de ${this._config.limite ?? Q}%.</p>`}
      ${this._msg ? R`<p class="msg ${this._msg.erro ? "erro" : ""}" role="status">${this._msg.texto}</p>` : B}
    </ha-card>`;
	}
	_acao(e, t) {
		let n = e.length, r = `${n} ${n === 1 ? "cômodo" : "cômodos"}`;
		return this._confirmar && !t ? R`<div class="acoes">
        <button class="pri" @click=${() => this._limparFaltou(e)}>Confirmar: limpar ${r}</button>
        <button class="sec" @click=${() => {
			this._confirmar = !1;
		}}>Cancelar</button>
      </div>` : R`<div class="acoes">
      <button class="pri" ?disabled=${!!t} aria-describedby="motivo" @click=${() => {
			this._confirmar = !0, this._msg = void 0;
		}}>
        <ha-icon icon="mdi:robot-vacuum"></ha-icon>Limpar o que faltou (${r})
      </button>
      ${t ? R`<span id="motivo" class="motivo">${t}</span>` : B}
    </div>`;
	}
};
X = $, X.properties = {
	_config: { state: !0 },
	_confirmar: { state: !0 },
	_msg: { state: !0 }
}, X.styles = o`
    :host { display: block; }
    ha-card { padding: 16px; display: grid; gap: 12px; color: var(--primary-text-color); font-variant-numeric: tabular-nums; }
    .cab { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    h2 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.4; }
    .total { font-size: 22px; font-weight: 700; letter-spacing: -0.01em; line-height: 1; }
    .sub { margin: -4px 0 4px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; font-size: 13px; color: var(--secondary-text-color); }
    .origem { font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 999px; white-space: nowrap;
      border: 1px solid currentColor; color: var(--secondary-text-color); }
    .origem.ficticio { color: var(--warning-color, #b7791f); }
    .lista { list-style: none; margin: 0; padding: 0; display: grid; }
    .lista li { display: grid; grid-template-columns: minmax(84px, 1fr) minmax(60px, 2fr) 44px 44px; align-items: center; gap: 10px;
      min-height: 40px; border-top: 1px solid var(--divider-color, rgba(127,127,127,.25)); font-size: 14px; }
    .nome { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .barra { height: 6px; border-radius: 999px; background: rgba(var(--rgb-primary-text-color, 127,127,127), .12); overflow: hidden; }
    .barra i { display: block; height: 100%; border-radius: inherit; background: var(--primary-color); }
    .faltou .barra i { background: var(--warning-color, #b7791f); }
    .pct { text-align: right; }
    .sem { grid-column: 2 / 4; color: var(--secondary-text-color); font-size: 13px; }
    .tag { justify-self: end; font-size: 12px; font-weight: 600; color: var(--warning-color, #b7791f); }
    .acoes { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
    button { font: inherit; min-height: 44px; padding: 0 16px; border-radius: 10px; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; }
    button.pri { border: 0; background: var(--primary-color); color: var(--text-primary-color, #fff); font-weight: 600; }
    button.sec { border: 1px solid var(--divider-color, rgba(127,127,127,.25)); background: none; color: inherit; }
    button:disabled { opacity: .45; cursor: not-allowed; }
    button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    button ha-icon { --mdc-icon-size: 20px; }
    .motivo, .ok, .vazio { font-size: 13px; color: var(--secondary-text-color); margin: 0; }
    .msg { margin: 0; font-size: 13px; }
    .msg.erro { color: var(--error-color, #c0392b); }
    @media (max-width: 400px) { .lista li { grid-template-columns: minmax(70px, 1fr) minmax(48px, 1.4fr) 40px 40px; gap: 8px; } }
  `, customElements.get(Z) || customElements.define(Z, $), window.customCards = window.customCards || [], window.customCards.some((e) => e.type === Z) || window.customCards.push({
	type: Z,
	name: "Co-House: cobertura da limpeza",
	description: "Quanto de cada cômodo o robô limpou e \"Limpar o que faltou\".",
	preview: !1
});
export { $ as CoHouseCoberturaCard };
