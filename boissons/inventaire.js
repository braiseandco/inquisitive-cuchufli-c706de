/* ═══════════════ INVENTAIRE VALORISÉ (espace patron) ═══════════════
   Stock compté × prix catalogue (cmd_produits), par fournisseur, PDF à la charte maison.
   Le comptage en cours est en base (cmd_inventaires, statut en_cours) : on peut compter sur
   plusieurs appareils ou en plusieurs fois. lignes = { produit_id: { q, p } }, p = prix saisi
   à la main quand le catalogue n'en a pas (ou pour le corriger). */

const INV = { row: null, sup: 'all', timer: null, achats: {} };

// Le Bihan : fûts au prix du litre, cartons au prix de la bouteille → on compte dans l'unité du prix
// Caisse, carton ou pack « de 24 » : prix de l'appli à la bouteille (cf. facParCarton), compté en caisses + bouteilles.
// « carton de 24 × 50 » (serviettes) est un prix au carton, pas concerné.
function invParCaisse(p) {
  if (/^paquet/i.test(p.conditionnement || '')) return 0; // éponges « Paquet de 10 » : prix au paquet, pas à la bouteille
  const m = /caisse|carton|pack/i.test(p.unite || '') && /de (\d+)(?![\d\s]*[×x])/i.exec(p.conditionnement || '');
  return m ? +m[1] : 0;
}
// Comptés à la pièce dans l'inventaire seulement : la fiche, les commandes et les factures restent au colis
const INV_PIECES = {
  'e8c3ac92-0c13-4e7e-9c8c-65044895b6a7': 24, // Gaufre de Bruxelles, carton de 24
  '83a4c8f7-d8b6-40a2-b7c9-290b2cf0876b': 10, // Tarte tatin, boîte de 10
  '585d968a-1a40-4afd-bb19-577112e9699a': 27  // Moelleux au chocolat, carton de 27
};
const invParPiece = p => INV_PIECES[p.id] || 0;
// Comptés au filet mais au prix du kilo (affiché et saisi au kilo) : poids moyen d'un filet, en kg
const INV_FILETS = { '341d2362-5369-4e9b-9cbd-e344be0e1e6a': 0.45 }; // Filet de canard DS, calibre 400/500 g
const invFilet = p => INV_FILETS[p.id] || 0;
// Absents de l'inventaire, mais toujours commandables
const INV_HORS = [
  '28d871f4-f6ec-486a-8e8f-5498ae8abd35', // Cailles
  '79850589-99c0-4c2f-ab78-64417748bf28', // Sirop Grenadine Momento : doublon, compté sur la ligne ci-dessous
  '8c2971d6-dc75-44b8-bd4a-810de68c3054', // Sirop Pêche Momento : idem
  '84c0d214-8b17-4d2f-bdc0-16e25380dadb', // Purée Framboise, remplacée par la Purée Fraise
  // Gamme Coca, remplacée par Pepsi, 7up et Lipton
  'b8b91f2f-9729-4660-9523-c47cac9f7069', // Coca Cola
  'f1f38eac-66a3-4f5a-b603-3a3fcc0be20e', // Coca Cola Sans Sucre
  'a33888b0-d962-4b1a-89ec-06ed0ba52afa', // Coca Cola Cherry
  'b6d6b82e-08e5-4758-a02e-64fa433dc75c', // Sprite
  '2a51f2e9-2747-4888-80cc-9dba350420b5', // Fanta Orange
  'e1069fd2-c9ca-4e13-b3e4-8f1aac43c2b0', // Fuzetea, devenu Lipton Ice Tea
  '5c6dc978-fc9e-4e8f-bb47-cca1c8e1eff3'  // Tropico
];
// Sirops : Le Bihan livre du Momento à la place du Fuego des fiches. Même ligne (quantités gardées),
// nom Momento et dernier prix facturé de la référence Momento.
const INV_MOMENTO = {
  'd0aafda1-6a56-4613-9dd5-6a50dbd8f9cf': '708459', // Sucre de canne
  '0e503721-010b-4b9f-b8cc-8a7ea2fcd1c9': '708453', // Menthe verte
  'a58fa11f-c5e1-41f4-8b56-a4032bb6611b': '708447', // Citron
  '949f7a69-c003-4bd8-bcde-8bcde01315c7': '708448', // Fraise
  'ac36f807-cf3a-430e-8dea-321ad590ed62': '708450', // Grenadine
  '1677a96b-1c27-4130-a76f-b6e46404ed34': '708458'  // Pêche
};
// Thés et tisanes : boîtes pleines + sachets de la boîte entamée (l.s), valorisés en fraction de boîte
const INV_SACHETS = {
  '16d06e47-c218-482d-bca6-bb75b8113007': 40, // Darjeeling
  '3cb10940-342f-460e-ba10-82a7850c2ef3': 40, // Earl Grey
  '56f769c7-6ef4-450d-9933-abf5342a882b': 40, // Verveine
  '5aef3106-736c-494d-a9d5-ede1b34ebf0f': 40  // Thé vert menthe
};
const invSachets = p => INV_SACHETS[p.id] || 0;
// Nom affiché dans l'inventaire seulement : la fiche et les commandes gardent le leur
const INV_NOMS = { '353f01b9-425a-47d0-9162-39339429c390': 'Perles assorties (Chatine)' };
const invNom = p => INV_NOMS[p.id] || (INV_MOMENTO[p.id] ? p.nom.replace('Fuego', 'Momento') : p.nom);
// Boissons et saucissons Keesbo : comptés en cave puis au bar. l.c + l.b (caisses + bouteilles) ou l.v = cave, l.r = bar, l.s = sachets, l.q = total
const INV_BAR = ['Le Bihan', 'Les Platins', 'Carniato', 'Cocktails Express', 'Café Richard', 'Keesbo'];
const invBar = p => INV_BAR.includes((CUI.sups.find(s => s.id === p.fournisseur_id) || {}).nom);
function invUnite(p) {
  if (invFilet(p)) return 'filet(s)';
  if (invParPiece(p)) return 'pièce(s)';
  if (invParCaisse(p)) return 'bouteille(s)';
  const c = (p.conditionnement || '').toLowerCase();
  if (c.includes('prix au litre')) return 'L';
  if (c.includes('prix à la bouteille')) return 'bouteille(s)';
  return p.unite || '';
}
function invProds() {
  const ordreCat = id => (CUI.cats.find(c => c.id === id) || {}).ordre ?? 999;
  return CUI.prods.filter(p => p.fournisseur_id && !INV_HORS.includes(p.id))
    .sort((a, b) => ordreCat(a.categorie_id) - ordreCat(b.categorie_id) || (a.ordre ?? 0) - (b.ordre ?? 0) || a.nom.localeCompare(b.nom));
}
function invSups() {
  const ids = new Set(CUI.prods.map(p => p.fournisseur_id));
  return CUI.sups.filter(s => ids.has(s.id)).sort((a, b) => a.nom.localeCompare(b.nom));
}
const invLigne = id => INV.row.lignes[id] || {};
// Dernier prix facturé (cmd_achats, à l'unité de base : kg, L, pièce) ramené à l'unité du prix catalogue :
// on garde le facteur (1, poids de la pièce, « 5 kg », « carton de 6 »…) qui retombe le plus près du catalogue.
function invAchat(p) {
  const a = INV.achats[p.id], cat = p.prix != null ? +p.prix : null;
  if (!a || !cat) return null;
  if (INV_MOMENTO[p.id]) return { prix: Math.round(a.prix_base * 1000) / 1000, date: a.date_livraison };
  const t = p.nom + ' ' + (p.conditionnement || ''), fs = [1, +p.poids_kg, +p.facture_qte];
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:kg|l|pces?|pi[eè]ces)\b/gi)) fs.push(+m[1].replace(',', '.'));
  for (const m of t.matchAll(/\b(\d)k(\d)\b/gi)) fs.push(+(m[1] + '.' + m[2]));
  const n = /de (\d+)/.exec(p.conditionnement || ''); if (n) fs.push(+n[1]);
  const f = fs.filter(x => x > 0).sort((x, y) => Math.abs(Math.log(cat / (a.prix_base * x))) - Math.abs(Math.log(cat / (a.prix_base * y))))[0];
  const prix = Math.round(a.prix_base * f * 1000) / 1000;
  return prix / cat > 0.7 && prix / cat < 1.43 ? { prix, date: a.date_livraison } : { douteux: a };
}
const invPrix = p => { const pr = invPrixSaisi(p); return pr != null && invFilet(p) ? Math.round(pr * invFilet(p) * 10000) / 10000 : pr; };
const invPrixSaisi = p => {
  const l = invLigne(p.id), a = invAchat(p); if (l.p != null) return l.p;
  const pr = a && a.prix ? a.prix : (p.prix != null ? +p.prix : null), n = invParPiece(p);
  return pr != null && n ? Math.round(pr / n * 10000) / 10000 : pr;
};
const invChange = p => { if (INV_MOMENTO[p.id]) return null; const a = invAchat(p); return a && (a.douteux || Math.abs(a.prix - p.prix) > p.prix * 0.01) ? a : null; };
const invValeur = p => { const q = invLigne(p.id).q, pr = invPrix(p); return q && pr != null ? q * pr : 0; };
const invValTxt = p => invLigne(p.id).q && invPrix(p) != null ? '= ' + cuiEur(invValeur(p)) : '';
const invTotal = prods => prods.reduce((t, p) => t + invValeur(p), 0);
const invDuSup = id => invProds().filter(p => p.fournisseur_id === id);

async function invShow() {
  cuiCloseModal(); switchTab('cuisine');
  if (!CUI.loaded) await cuiLoad(true);
  try {
    const r = await cuiGET('cmd_inventaires?statut=eq.en_cours&order=created_at.desc&limit=1');
    INV.row = r[0] || (await cuiPOST('cmd_inventaires', {}))[0];
    INV.achats = {};
    for (let o = 0; ; o += 1000) {
      const rows = await cuiGET(`cmd_achats?type=eq.produit&produit_id=not.is.null&prix_base=gt.0&select=produit_id,designation,date_livraison,prix_base,unite_base&order=date_livraison.desc,created_at.desc&limit=1000&offset=${o}`);
      // Bouteilles offertes : la facture ne porte que les droits (0,16 € la Desperados), ce n'est pas un prix
      rows.filter(a => !/gratuit/i.test(a.designation || '')).forEach(a => { if (!INV.achats[a.produit_id]) INV.achats[a.produit_id] = a; });
      if (rows.length < 1000) break;
    }
    const mom = await cuiGET(`cmd_achats?type=eq.produit&fournisseur_id=eq.53f147da-e52d-4709-8555-36a606167d79&reference=in.(${Object.values(INV_MOMENTO).join(',')})&prix_base=gt.0&select=reference,designation,date_livraison,prix_base&order=date_livraison.desc`);
    for (const id in INV_MOMENTO) { const a = mom.find(x => x.reference === INV_MOMENTO[id] && !/gratuit/i.test(x.designation || '')); if (a) INV.achats[id] = a; }
  } catch (e) { console.error(e); return cuiToast('Inventaire : erreur de connexion'); }
  ['cui-home', 'cui-sup', 'cui-hist', 'cui-fact'].forEach(id => cui$(id).classList.add('hidden'));
  cui$('cui-inv').classList.remove('hidden');
  CUI.supId = null; cuiRenderBar(); invRender();
}
function invHide() { cui$('cui-inv').classList.add('hidden'); cuiShowHome(); }

function invRender() {
  cui$('cui-inv-date').value = INV.row.date_inventaire;
  const all = invProds(), sups = invSups(), q = cuiNorm(cui$('cui-inv-search').value);
  cui$('cui-inv-chips').innerHTML = [{ id: 'all', nom: 'Tous' }, ...sups].map(s => {
    const ps = s.id === 'all' ? all : all.filter(p => p.fournisseur_id === s.id);
    const n = ps.filter(p => invLigne(p.id).q != null).length;
    return `<button class="cui-chip ${INV.sup === s.id ? 'on' : ''}" onclick="INV.sup='${s.id}';invRender()">${cuiEsc(s.nom)} · ${n}/${ps.length}</button>`;
  }).join('');
  let prods = INV.sup === 'all' ? all : all.filter(p => p.fournisseur_id === INV.sup);
  if (q) prods = prods.filter(p => cuiNorm(invNom(p) + ' ' + (p.reference || '')).includes(q));
  cui$('cui-inv-list').innerHTML = sups.filter(s => prods.some(p => p.fournisseur_id === s.id)).map(s =>
    `<div class="cat-label" style="display:flex;justify-content:space-between">${cuiEsc(s.nom)}<span id="inv-st-${s.id}">${cuiEur(invTotal(invDuSup(s.id)))}</span></div>` +
    prods.filter(p => p.fournisseur_id === s.id).map(invRow).join('')
  ).join('') || '<div class="empty-state">Aucun produit ne correspond.</div>';
  invRenderTotal();
}
function invRow(p) {
  const l = invLigne(p.id), pr = invPrix(p), u = cuiEsc(invUnite(p));
  const ch = l.p == null && invChange(p);
  const prix = pr != null ? `<span onclick="invEditPrix('${p.id}')" style="text-decoration:underline dotted;cursor:pointer${ch ? ';color:var(--orange)' : ''}">${invFilet(p) ? cuiEur(invPrixSaisi(p)) + ' / kg × ' + invFilet(p) * 1000 + ' g = ' : ''}${cuiEur(pr)} / ${u}</span>` : '<span style="color:var(--warn)">prix manquant</span>';
  const jour = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR');
  const note = !ch ? '' : `<div class="prod-meta" style="color:var(--${ch.douteux ? 'warn' : 'orange'})">${ch.douteux
    ? `Prix à vérifier : facture du ${jour(ch.douteux.date_livraison)} à ${cuiEur(ch.douteux.prix_base)} / ${cuiEsc(ch.douteux.unite_base || '')}`
    : `Facture du ${jour(ch.date)} · catalogue ${cuiEur(+p.prix)}`}</div>`;
  return `<div class="prod-row ${l.q ? 'has-qty' : ''} ${invBar(p) ? 'inv-cb' : ''}" id="inv-r-${p.id}">
    <div class="prod-info"><div class="prod-name">${cuiEsc(invNom(p))}</div>
      <div class="prod-meta">${p.conditionnement ? cuiEsc(p.conditionnement) + ' · ' : ''}${prix} <b id="inv-v-${p.id}" style="color:var(--text)">${invValTxt(p)}</b></div>${note}</div>
    ${pr == null || l.p != null ? `<input class="inv-in" type="number" min="0" step="any" inputmode="decimal" placeholder="prix €${invFilet(p) ? '/kg' : ''}" value="${l.p ?? ''}" onchange="invSet('${p.id}','p',this.value)">` : ''}
    ${invBar(p) ? invCasesBar(p, l, u) : invParCaisse(p) ? invCase(p, 'c', l.c, (/(caisse|carton|pack)/i.exec(p.unite) || ['caisse'])[0].toLowerCase() + 's') + invCase(p, 'b', l.c == null && l.b == null ? l.q : l.b, 'bouteilles')
      : invCase(p, 'q', l.q, u)}
  </div>`;
}
function invCasesBar(p, l, u) {
  const nc = invParCaisse(p), seul = l.c == null && l.b == null && l.v == null && l.r == null && l.s == null; // compté avant la case bar : tout en cave
  const caisses = (/(caisse|carton|pack)/i.exec(p.unite) || ['caisse'])[0].toLowerCase() + 's';
  return (nc ? invCase(p, 'c', l.c, caisses, 'Cave') + invCase(p, 'b', seul ? l.q : l.b, 'bouteilles', 'Cave') : invCase(p, 'v', seul ? l.q : l.v, u, 'Cave'))
    + invCase(p, 'r', l.r, nc ? 'bouteilles' : u, 'Bar') + (invSachets(p) ? invCase(p, 's', l.s, 'sachets', 'Bar') : '');
}
function invCase(p, k, v, u, lieu) {
  return `<div style="text-align:center">${lieu ? `<div class="inv-lieu ${lieu === 'Bar' ? 'bar' : ''}">${lieu}</div>` : ''}<input class="inv-in" type="number" min="0" step="any" inputmode="decimal" placeholder="0" value="${v ?? ''}" oninput="invSet('${p.id}','${k}',this.value)"><div class="inv-u">${u}</div></div>`;
}
function invEditPrix(id) {
  const p = CUI.prods.find(x => x.id === id);
  (INV.row.lignes[id] = INV.row.lignes[id] || {}).p = invPrixSaisi(p);
  cui$('inv-r-' + id).outerHTML = invRow(p);
  cui$('inv-r-' + id).querySelector('.inv-in').focus();
}
function invSet(id, k, v) {
  const l = INV.row.lignes[id] = INV.row.lignes[id] || {};
  const n = parseFloat(String(v).replace(',', '.'));
  const p = CUI.prods.find(x => x.id === id), nc = invParCaisse(p), cases = ['c', 'b', 'v', 'r', 's'];
  if (cases.includes(k) && l.q != null && cases.every(x => l[x] == null)) l[nc ? 'b' : 'v'] = l.q;
  if (isNaN(n)) delete l[k]; else l[k] = n;
  if (cases.includes(k)) {
    if (cases.every(x => l[x] == null)) delete l.q;
    else l.q = Math.round(((l.c || 0) * nc + (l.b || 0) + (l.v || 0) + (l.r || 0) + (l.s && invSachets(p) ? l.s / invSachets(p) : 0)) * 1000) / 1000;
  }
  if (l.q == null && l.p == null) delete INV.row.lignes[id];
  if (k === 'p') cui$('inv-r-' + id).outerHTML = invRow(p);
  else { cui$('inv-r-' + id).classList.toggle('has-qty', !!l.q); cui$('inv-v-' + id).textContent = invValTxt(p); }
  const st = cui$('inv-st-' + p.fournisseur_id); if (st) st.textContent = cuiEur(invTotal(invDuSup(p.fournisseur_id)));
  invRenderTotal(); invSave();
}
function invSetDate(v) { if (v) { INV.row.date_inventaire = v; invSave(); } }
function invRenderTotal() {
  const all = invProds(), n = all.filter(p => invLigne(p.id).q).length;
  cui$('cui-inv-total').textContent = `${n} produit${n > 1 ? 's' : ''} · ${cuiEur(invTotal(all)) || '0,00 €'} HT`;
}
function invSave() {
  clearTimeout(INV.timer);
  INV.timer = setTimeout(() => cuiPATCH('cmd_inventaires?id=eq.' + INV.row.id,
    { lignes: INV.row.lignes, date_inventaire: INV.row.date_inventaire, total_ht: Math.round(invTotal(invProds()) * 100) / 100, updated_at: new Date().toISOString() })
    .catch(() => cuiToast('Inventaire non enregistré — vérifiez la connexion')), 700);
}
async function invCloturer() {
  if (!confirm('Clôturer cet inventaire ? Le prochain repartira de zéro.')) return;
  clearTimeout(INV.timer);
  try {
    await cuiPATCH('cmd_inventaires?id=eq.' + INV.row.id, { lignes: INV.row.lignes, date_inventaire: INV.row.date_inventaire, statut: 'cloture', total_ht: Math.round(invTotal(invProds()) * 100) / 100 });
    cuiToast('Inventaire clôturé'); invHide();
  } catch (e) { cuiToast('Erreur de connexion'); }
}

/* ─── PDF ─── */
function invDetail(p) {
  const l = invLigne(p.id), nc = invParCaisse(p);
  if (l.r || l.s) {
    const cave = nc && l.c ? `${cuiQty(l.c)} × ${nc}${l.b ? ' + ' + cuiQty(l.b) : ''}` : cuiQty(l.b || l.v || 0);
    return `<div class="m">cave ${cave} · bar ${cuiQty(l.r || 0)}${l.s ? ' + ' + cuiQty(l.s) + ' sachet' + (l.s > 1 ? 's' : '') : ''}</div>`;
  }
  return invParCaisse(p) && l.c ? `<div class="m">${cuiQty(l.c)} × ${invParCaisse(p)}${l.b ? ' + ' + cuiQty(l.b) : ''}</div>` : '';
}
// Pages composées ligne par ligne : le découpage de html2pdf dérivait et coupait les lignes au milieu
function invPaginer(doc) {
  const max = Math.floor(718 * 273 / 190), pages = [];
  let page, corps;
  const nouvelle = () => { page = doc.createElement('div'); page.className = 'page'; doc.body.appendChild(page); pages.push(page); };
  const deborde = () => page.getBoundingClientRect().height > max;
  const ouvre = (table, entete) => {
    const t = table.cloneNode(false); corps = doc.createElement('tbody');
    corps.appendChild(entete.cloneNode(true)); t.appendChild(corps); page.appendChild(t);
    return t;
  };
  const blocs = [...doc.body.children];
  nouvelle();
  let titre = null;
  blocs.forEach(el => {
    if (el.tagName !== 'TABLE') {
      page.appendChild(el);
      if (el.tagName === 'H2') titre = el;
      else if (deborde()) { nouvelle(); page.appendChild(el); }
      return;
    }
    const [entete, ...lignes] = el.rows, groupes = lignes.map(l => [l]);
    // Le sous-total reste avec la dernière ligne, le titre du fournisseur avec la première
    if (groupes.length > 1) groupes.push(groupes.splice(-2).flat());
    let t = ouvre(el, entete);
    groupes.forEach((g, i) => {
      g.forEach(l => corps.appendChild(l));
      if (!deborde()) return;
      g.forEach(l => l.remove());
      if (!i) t.remove();
      nouvelle();
      if (!i && titre) page.appendChild(titre);
      t = ouvre(el, entete);
      g.forEach(l => corps.appendChild(l));
    });
    el.remove(); titre = null;
  });
  return pages;
}
async function invPdf() {
  const all = invProds(), total = invTotal(all);
  const blocs = invSups().map(s => ({ s, ps: all.filter(p => p.fournisseur_id === s.id && invLigne(p.id).q) })).filter(b => b.ps.length);
  if (!blocs.length) return cuiToast('Aucun stock renseigné');
  const date = new Date(INV.row.date_inventaire + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const titre = 'Inventaire au ' + date;
  const sansPrix = all.filter(p => invLigne(p.id).q && invPrix(p) == null).length;
  const eur = n => cuiEur(n).replace(/ | /g, ' ');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; } body { margin: 0; width: 718px; font-family: "Segoe UI", Arial, sans-serif; font-size: 8.5pt; color: #222; background: #fff; }
    .head { display: flex; justify-content: space-between; align-items: center; padding-bottom: 9px; border-bottom: 1.6px solid #ff6b00; }
    .head img { width: 72px; } .co { text-align: right; font-size: 8.3pt; color: #555; line-height: 1.6; } .co b { color: #222; }
    .eyebrow { text-align: center; color: #ff6b00; font-weight: 700; font-size: 7.8pt; letter-spacing: .32em; margin: 8px 0 0; }
    h1 { text-align: center; font-size: 20pt; margin: 0; } .sub { text-align: center; font-size: 8.3pt; color: #555; margin: 1px 0 10px; }
    .objet { border-left: 3px solid #ff6b00; background: #fff6ef; padding: 7px 11px; margin: 0 0 10px; font-size: 10pt; display: flex; justify-content: space-between; }
    .objet span { color: #ff6b00; font-weight: 700; font-size: 7.8pt; letter-spacing: .22em; } .objet b { font-size: 12pt; }
    h2 { font-size: 10pt; margin: 12px 0 4px; padding-bottom: 3px; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; }
    h2 small { color: #ff6b00; font-size: 7.8pt; letter-spacing: .22em; margin-right: 8px; }
    table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 7.3pt; color: #777; font-weight: 600; letter-spacing: .05em; padding: 3px 4px; border-bottom: 1px solid #ddd; }
    td { padding: 3px 4px; border-bottom: 1px solid #f0f0f0; vertical-align: top; } .page { display: flow-root; width: 718px; background: #fff; } .page > h2:first-child { margin-top: 0; }
    .det { table-layout: fixed; } .det th:nth-child(1) { width: 48%; } .det th:nth-child(2) { width: 24%; }
    .r { text-align: right; white-space: nowrap; } .m { color: #888; font-size: 7.5pt; } .tot td { font-weight: 700; border-top: 1px solid #ccc; border-bottom: 0; }
    .warn { color: #c25400; }
  </style></head><body>
    <div class="head"><img src="${location.origin}/boissons/logo-doc.png" alt="Braise &amp; Co"><div class="co"><b>ARP BIGANOS</b> · Restaurant Braise &amp; Co<br>174 Avenue de la Côte d'Argent<br>33380 BIGANOS<br>SIRET 81990125700017 · APE 5610A</div></div>
    <div class="eyebrow">INVENTAIRE DES STOCKS</div><h1>${cuiEsc(titre)}</h1>
    <div class="sub">Valorisation au dernier prix facturé HT · Biganos, le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
    <div class="objet"><div><span>VALEUR DU STOCK</span>&nbsp; ${blocs.length} fournisseur${blocs.length > 1 ? 's' : ''}</div><b>${eur(total)} HT</b></div>
    <table><tr><th>Fournisseur</th><th class="r">Produits</th><th class="r">Valeur HT</th></tr>
      ${blocs.map(b => `<tr><td>${cuiEsc(b.s.nom)}</td><td class="r">${b.ps.length}</td><td class="r">${eur(invTotal(b.ps))}</td></tr>`).join('')}
      <tr class="tot"><td>Total</td><td class="r">${blocs.reduce((n, b) => n + b.ps.length, 0)}</td><td class="r">${eur(total)}</td></tr></table>
    ${sansPrix ? `<p class="warn">${sansPrix} produit${sansPrix > 1 ? 's' : ''} compté${sansPrix > 1 ? 's' : ''} sans prix : non valorisé${sansPrix > 1 ? 's' : ''}.</p>` : ''}
    ${blocs.map((b, i) => `<h2><span><small>${String(i + 1).padStart(2, '0')}</small>${cuiEsc(b.s.nom)}</span><span>${eur(invTotal(b.ps))} HT</span></h2>
      <table class="det"><tr><th>Produit</th><th class="r">Quantité</th><th class="r">Prix unitaire HT</th><th class="r">Valeur HT</th></tr>
      ${b.ps.map(p => { const pr = invPrix(p); return `<tr><td>${cuiEsc(invNom(p))}${p.conditionnement ? `<div class="m">${cuiEsc(p.conditionnement)}${invFilet(p) ? ` · ${eur(invPrixSaisi(p))} / kg × ${invFilet(p) * 1000} g` : ''}</div>` : ''}</td><td class="r">${cuiQty(invLigne(p.id).q)} ${cuiEsc(invUnite(p))}${invDetail(p)}</td><td class="r">${pr != null ? eur(pr) : '<span class="warn">—</span>'}</td><td class="r">${pr != null ? eur(invValeur(p)) : ''}</td></tr>`; }).join('')}
      <tr class="tot"><td colspan="3">Sous-total ${cuiEsc(b.s.nom)}</td><td class="r">${eur(invTotal(b.ps))}</td></tr></table>`).join('')}
  </body></html>`;

  cuiToast('Création du PDF…');
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;left:-10000px;top:0;width:740px;height:1100px;border:0';
  document.body.appendChild(f);
  try {
    const doc = f.contentDocument; doc.open(); doc.write(html); doc.close();
    const charge = src => new Promise((ok, ko) => {
      const s = doc.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/' + src;
      s.onload = ok; s.onerror = () => ko(new Error('bibliothèque PDF injoignable'));
      doc.head.appendChild(s);
    });
    await Promise.all([charge('html2canvas@1.4.1/dist/html2canvas.min.js'), charge('jspdf@2.5.1/dist/jspdf.umd.min.js')]);
    await Promise.all([...doc.images].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
    const win = f.contentWindow, pages = invPaginer(doc), n = pages.length;
    const pdf = new win.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    for (let i = 0; i < n; i++) {
      const c = await win.html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff' });
      if (i) pdf.addPage();
      pdf.addImage(c.toDataURL('image/jpeg', 0.95), 'JPEG', 10, 10, 190, 190 * c.height / c.width);
      pdf.setFontSize(7.5); pdf.setTextColor(52);
      pdf.text('ARP BIGANOS · ' + titre, 10, 289); pdf.text(`Page ${i + 1} / ${n}`, 200, 289, { align: 'right' });
    }
    const blob = pdf.output('blob');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `inventaire-${INV.row.date_inventaire}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    cuiToast('PDF créé'); invSave();
  } catch (e) { console.error(e); cuiToast('PDF non créé : ' + e.message); }
  finally { setTimeout(() => f.remove(), 1000); }
}
