// Divisões do robô pela planta (Co-House 0.15): decide o próximo corte/junção para os cômodos do robô ficarem iguais
// aos do Sweet Home. Usa o resultado de calibrar() (co-house-calibrar.js): "juntos" (um cômodo do robô com dois ou mais
// da planta) e "repartidos" (um da planta em dois ou mais do robô). Puro (sem HA); o editor executa pelo Co-Vacuum.

// divisa entre dois cômodos da planta: o trecho em que as bordas dos dois correm lado a lado (a parede ou o vão entre
// eles, até 40 cm de distância). Devolve [[x1, y1], [x2, y2]] em cm (a linha do meio), ou null se não encostam.
export function divisa(A, B) {
  let melhor = null;
  const lados = (p) => p.map((a, i) => [a, p[(i + 1) % p.length]]);
  for (const [a1, a2] of lados(A.pontos)) for (const [b1, b2] of lados(B.pontos)) {
    const dx = a2[0] - a1[0], dy = a2[1] - a1[1], la = Math.hypot(dx, dy);
    if (la < 20) continue;
    const ux = dx / la, uy = dy / la;
    const ex = b2[0] - b1[0], ey = b2[1] - b1[1], lb = Math.hypot(ex, ey);
    if (lb < 20 || Math.abs(ux * ey - uy * ex) / lb > 0.09) continue; // não paralelos (> ~5°)
    const dist = Math.abs(-(b1[0] - a1[0]) * uy + (b1[1] - a1[1]) * ux);
    if (dist > 40) continue;
    const s1 = (b1[0] - a1[0]) * ux + (b1[1] - a1[1]) * uy, s2 = (b2[0] - a1[0]) * ux + (b2[1] - a1[1]) * uy;
    const ini = Math.max(0, Math.min(s1, s2)), fim = Math.min(la, Math.max(s1, s2));
    if (fim - ini < 30) continue;
    const nx = -uy * (dist / 2) * Math.sign(-(b1[0] - a1[0]) * uy + (b1[1] - a1[1]) * ux || 1), ny = ux * (dist / 2) * Math.sign(-(b1[0] - a1[0]) * uy + (b1[1] - a1[1]) * ux || 1);
    const seg = [[a1[0] + ux * ini + nx, a1[1] + uy * ini + ny], [a1[0] + ux * fim + nx, a1[1] + uy * fim + ny]];
    if (!melhor || fim - ini > melhor.l) melhor = { l: fim - ini, seg };
  }
  return melhor ? melhor.seg : null;
}

function estender([p, q], cm) {
  const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
  return [[p[0] - (dx / l) * cm, p[1] - (dy / l) * cm], [q[0] + (dx / l) * cm, q[1] + (dy / l) * cm]];
}

// 1.0.6: o robô só aceita corte que atravessa o cômodo DELE de ponta a ponta. A divisa da planta pode acabar antes
// (sala aberta que continua pelo corredor): estica cada ponta, pelo mapa do robô (cal.salaEm), até sair do cômodo.
function estenderNaSala(d, sala, cal) {
  if (!cal.salaEm) return estender(d, 40);
  const [p, q] = d, dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  const ponta = (o, sx, sy) => {
    let dentro = 0, fora = 0;
    for (let s = 5; s <= 600 && fora < 40; s += 5) {
      const [rx, ry] = cal.paraRobo(o[0] + sx * s, o[1] + sy * s);
      if (cal.salaEm(rx, ry) === sala) { dentro = s; fora = 0; } else fora += 5;
    }
    return Math.max(40, dentro + 20);
  };
  const ea = ponta(p, -ux, -uy), eb = ponta(q, ux, uy);
  return [[p[0] - ux * ea, p[1] - uy * ea], [q[0] + ux * eb, q[1] + uy * eb]];
}

// Próximo passo, ou null se já bate. tentados = chaves de passos que o robô recusou (para não repetir).
//   { tipo: "cortar", sala, a, b, texto }   a/b em coordenadas do robô
//   { tipo: "juntar", salas, texto }
export function proximoPasso(cal, comodos, tentados = new Set()) {
  const porNome = Object.fromEntries(comodos.map((c) => [c.nome, c]));
  // 1) um cômodo do robô com vários da planta: cortar na divisa entre dois deles
  for (const j of cal.juntos) {
    const nomes = j.comodos.filter((n) => porNome[n]);
    for (let i = 0; i < nomes.length; i++) for (let k = i + 1; k < nomes.length; k++) {
      const d = divisa(porNome[nomes[i]], porNome[nomes[k]]);
      if (!d) continue;
      const chave = `cortar:${j.sala}:${nomes[i]}|${nomes[k]}`;
      if (tentados.has(chave)) {
        // 1.0.6: recusado com a linha comprida = tenta com a linha só na divisa (a ponta pode cortar um canto vizinho)
        const chaveC = `${chave}:curto`;
        if (!tentados.has(chaveC)) {
          const [pa, pb] = estender(d, 5);
          return { tipo: "cortar", sala: j.sala, a: cal.paraRobo(...pa).map(Math.round), b: cal.paraRobo(...pb).map(Math.round), chave: chaveC, texto: `cortar de novo o cômodo ${j.sala} entre ${nomes[i]} e ${nomes[k]}, com a linha mais curta` };
        }
        // o robô recusou (sobraria um pedaço pequeno): junta antes com o cômodo do robô que já tem o outro lado
        const outro = cal.salas[nomes[k]] !== j.sala ? cal.salas[nomes[k]] : cal.salas[nomes[i]] !== j.sala ? cal.salas[nomes[i]] : null;
        const chaveJ = `juntar:${j.sala}+${outro}`;
        if (outro != null && !tentados.has(chaveJ)) return { tipo: "juntar", salas: [j.sala, outro].sort((a, b) => a - b), chave: chaveJ, texto: `juntar ${j.sala} e ${outro} (para depois cortar ${nomes[i]} | ${nomes[k]})` };
        // 1.0.6: sobras de cortes anteriores (pedaços dos mesmos cômodos da planta em outro número): junta de volta e
        // o corte seguinte esquece as recusas (o cômodo mudou)
        const sobras = cal.repartidos.filter((r) => nomes.includes(r.comodo)).flatMap((r) => r.salas).filter((s) => s !== j.sala && !cal.juntos.some((q) => q.sala === s));
        for (const s of [...new Set(sobras)]) {
          const chaveS = `juntar:${Math.min(j.sala, s)}+${Math.max(j.sala, s)}`;
          if (!tentados.has(chaveS)) return { tipo: "juntar", salas: [j.sala, s].sort((a, b) => a - b), chave: chaveS, esquecer: [chave, chaveC], texto: `juntar o pedaço ${s} de volta no ${j.sala} (sobra de um corte anterior)` };
        }
        continue;
      }
      const [pa, pb] = estenderNaSala(d, j.sala, cal); // atravessa o cômodo do robô inteiro e passa um pouco das paredes
      return { tipo: "cortar", sala: j.sala, a: cal.paraRobo(...pa).map(Math.round), b: cal.paraRobo(...pb).map(Math.round), chave, texto: `cortar o cômodo ${j.sala} entre ${nomes[i]} e ${nomes[k]}` };
    }
  }
  // 2) um da planta repartido em vários do robô (que já são só dele): juntar
  for (const r of cal.repartidos) {
    const so = r.salas.filter((s) => !cal.juntos.some((j) => j.sala === s));
    const chave = `juntar:${so.join("+")}`;
    if (so.length > 1 && !tentados.has(chave)) return { tipo: "juntar", salas: so.sort((a, b) => a - b), chave, texto: `juntar ${so.join(" e ")} (${r.comodo})` };
  }
  return null;
}

// Prévia (Co-House 1.0.6): TUDO o que o ajuste pretende fazer, para mostrar na planta antes de mexer no robô.
// Não manda nada. Os cortes são as divisas da planta (cm do Sweet Home); a ordem real depende do robô aceitar cada passo.
//   [{ tipo: "cortar", sala, nomes: [a, b], seg: [[x, y], [x, y]] }, { tipo: "juntar", salas, comodo }]
export function previa(cal, comodos) {
  const porNome = Object.fromEntries(comodos.map((c) => [c.nome, c]));
  const itens = [], vistos = new Set();
  for (const j of cal.juntos) {
    const nomes = j.comodos.filter((n) => porNome[n]);
    for (let i = 0; i < nomes.length; i++) for (let k = i + 1; k < nomes.length; k++) {
      const par = [nomes[i], nomes[k]].sort().join("|");
      if (vistos.has(par)) continue; // o mesmo par em dois cômodos do robô (divisa torta): uma linha só
      const d = divisa(porNome[nomes[i]], porNome[nomes[k]]);
      if (d) { vistos.add(par); itens.push({ tipo: "cortar", sala: j.sala, nomes: [nomes[i], nomes[k]], seg: d }); }
    }
  }
  for (const r of cal.repartidos) {
    const so = r.salas.filter((s) => !cal.juntos.some((j) => j.sala === s));
    if (so.length > 1) itens.push({ tipo: "juntar", salas: [...so].sort((a, b) => a - b), comodo: r.comodo });
  }
  return itens;
}
