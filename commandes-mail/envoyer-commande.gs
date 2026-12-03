/* ═══════════ Envoi des commandes fournisseurs par mail ═══════════
   Avant, l'appli ouvrait l'appli mail du téléphone et marquait la commande
   « envoyée » sans savoir si le mail partait : le 23/09/2026, la commande DS est
   restée coincée plus de 24 h sur le téléphone. Ici, c'est la boîte du restaurant
   qui envoie, et la commande ne passe en « envoyée » que si Gmail a accepté le mail.

   Les destinataires sont lus dans la base, jamais dans la requête : ce script ne
   peut écrire qu'aux fournisseurs enregistrés, et à Samier (PDF du planning).

   Installation (compte braiseandcobiganos) : script.google.com → Nouveau projet →
   coller ce fichier → Déployer → Nouveau déploiement → Application Web,
   exécuter en tant que « Moi », accès « Tout le monde » → copier l'URL /exec
   dans CUI_MAIL_URL (boissons/cuisine.js). */

const CM_SB_URL = 'https://ugyrrnqpapeagpuocwob.supabase.co';
// Clé publique de l'appli ; remplacée par la clé service dès qu'elle est posée
// dans les propriétés du script (bascule sécurité)
const CM_SB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVneXJybnFwYXBlYWdwdW9jd29iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI5OTU0OTAsImV4cCI6MjA4ODU3MTQ5MH0.QNK7DQM0UZTiA3jxN-Z7k58u64LrTU1dOK1oZlKH0Go';
const CM_RESTO = 'braiseandcobiganos@gmail.com';
// Comptable (cabinet Groupe ECE) : seul destinataire possible des PDF du planning
const CM_SAMIER = 'J.Samier@groupe-ece.com';
// Même texte que CUI_RAPPEL (boissons/cuisine.js)
const CM_RAPPEL = 'RAPPEL : livraison au plus tard à 10h30 dans notre local livraison (clé à votre disposition ; sans clé, appelez-nous pour convenir d\'un rendez-vous). ' +
  'BL laissé dans le local pour une livraison avant 8h30, remis en main propre à un employé après 8h30. ' +
  'Toute rupture, tout produit manquant ou tout retard doit nous être signalé AVANT la livraison au 06 60 74 78 21. ' +
  'Aucun remplacement ni produit hors commande sans notre accord.';

function doPost(e) {
  let id = '', essai = false;
  try {
    const req = JSON.parse(e.postData.contents);
    if (req.samier) return cmSamier(req.samier);
    if (req.scan) return cmScan(req.scan, req.jeton, req.cle);
    id = req.id; essai = !!req.essai;
    if (!id) return cmRep({ ok: false, error: 'id manquant' });
    const o = cmSb('cmd_commandes?id=eq.' + encodeURIComponent(id) + '&select=*,lignes:cmd_commande_lignes(*),f:cmd_fournisseurs(*)')[0];
    if (!o) return cmRep({ ok: false, error: 'Commande introuvable' });
    const s = o.f;
    if (!s.email) return cmRep({ ok: false, error: "Pas d'e-mail pour ce fournisseur" });
    if (req.reclamation) {
      if (!o.date_reception || !req.reclamation.texte) return cmRep({ ok: false, error: 'Réclamation sans réception ou sans texte' });
      GmailApp.sendEmail(s.email, String(req.reclamation.sujet || 'Réclamation livraison — Braise & Co'), String(req.reclamation.texte), { cc: [CM_RESTO, s.email_cc].filter(Boolean).join(','), name: 'Braise & Co Biganos' });
      return cmRep({ ok: true, commande: o });
    }
    if (!o.lignes.length) return cmRep({ ok: false, error: 'Commande sans produit' });

    const cc = essai ? '' : [CM_RESTO, s.email_cc].filter(Boolean).join(',');
    GmailApp.sendEmail(essai ? CM_RESTO : s.email, (essai ? '[ESSAI] ' : '') + 'Commande Braise & Co Biganos', cmTexte(o, s), { cc: cc, name: 'Braise & Co Biganos' });
    if (essai) return cmRep({ ok: true, essai: true });

    const now = new Date().toISOString();
    const patch = { mail_envoye_le: now, mail_erreur: null, updated_at: now };
    if (o.statut === 'brouillon') { patch.statut = 'envoyee'; patch.date_commande = now; }
    const row = cmSb('cmd_commandes?id=eq.' + o.id, 'patch', patch)[0];
    return cmRep({ ok: true, commande: row });
  } catch (err) {
    const msg = String(err && err.message || err).slice(0, 500);
    if (id && !essai) { try { cmSb('cmd_commandes?id=eq.' + encodeURIComponent(id), 'patch', { mail_erreur: msg }); } catch (e2) {} }
    return cmRep({ ok: false, error: msg });
  }
}

// PDF par employé de l'appli Planning (bouton « Envoyer à Samier »)
function cmSamier(m) {
  if (!m.pdf || !/\.pdf$/.test(m.nom || '')) return cmRep({ ok: false, error: 'PDF manquant' });
  if (m.pdf.length > 15000000) return cmRep({ ok: false, error: 'PDF trop lourd' });
  const pj = Utilities.newBlob(Utilities.base64Decode(m.pdf), 'application/pdf', String(m.nom).slice(0, 100));
  GmailApp.sendEmail(CM_SAMIER, String(m.sujet || 'Planning Braise & Co').slice(0, 200), String(m.texte || '').slice(0, 2000),
    { attachments: [pj], name: 'Braise & Co Biganos' });
  return cmRep({ ok: true });
}

// Appli Scanner (/scan/) : PDF envoyé à l'adresse choisie et rangé dans Drive /Scans/AAAA-MM,
// synchronisé sur le PC. Destinataire libre, donc réservé aux appareils connectés :
// sans ce contrôle, quiconque lit l'URL dans le dépôt public enverrait des mails au nom du resto.
// L'appli Android (scan/android) envoie à la place une clé, posée dans les propriétés du script (SCAN_CLE).
function cmScan(m, jeton, cle) {
  const cleOk = !!cle && cle === PropertiesService.getScriptProperties().getProperty('SCAN_CLE');
  if (!cleOk) {
    const key = 'sb_publishable_42K8PYF3PRqxWGXiUmhC5g_2hHhlH8X';
    const u = UrlFetchApp.fetch(CM_SB_URL + '/auth/v1/user', { muteHttpExceptions: true, headers: { apikey: key, Authorization: 'Bearer ' + (jeton || '') } });
    if (u.getResponseCode() !== 200) return cmRep({ ok: false, error: 'Appareil non connecté' });
  }
  const dest = String(m.dest || '').trim();
  if (!/^[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}$/i.test(dest)) return cmRep({ ok: false, error: 'Adresse mail invalide' });
  if (!m.pdf || m.pdf.length > 25000000) return cmRep({ ok: false, error: 'PDF manquant ou trop lourd' });

  const tz = 'Europe/Paris', now = new Date();
  const titre = String(m.titre || 'Scan').replace(/[\\/:*?"<>|]/g, '-').trim().slice(0, 80) || 'Scan';
  const nom = Utilities.formatDate(now, tz, "yyyy-MM-dd HH'h'mm") + ' - ' + titre + '.pdf';
  const pdf = Utilities.newBlob(Utilities.base64Decode(m.pdf), 'application/pdf', nom);

  const racine = cmDossier(DriveApp.getRootFolder(), 'Scans');
  const fichier = cmDossier(racine, Utilities.formatDate(now, tz, 'yyyy-MM')).createFile(pdf);
  // Lu par importerScans (script Import Factures) : une facture déjà envoyée à M. Mailles ne lui est pas renvoyée
  fichier.setDescription('dest: ' + dest);
  GmailApp.sendEmail(dest, titre + ' — Braise & Co', (String(m.texte || '').slice(0, 2000) || 'Bonjour,\n\nVeuillez trouver le document en pièce jointe.') +
    '\n\nBraise & Co\n174 av. de la Côte d\'Argent, 33380 Biganos', { attachments: [pdf], name: 'Braise & Co Biganos' });
  return cmRep({ ok: true, nom: nom, drive: fichier.getUrl() });
}

function cmDossier(parent, nom) {
  const it = parent.getFoldersByName(nom);
  return it.hasNext() ? it.next() : parent.createFolder(nom);
}

function cmTexte(o, s) {
  const lignes = o.lignes.slice().sort(function (a, b) { return (a.ordre || 0) - (b.ordre || 0); }).map(function (l) {
    return '• ' + String(Math.round(l.quantite * 100) / 100).replace('.', ',') + ' ' + (/^kilo/i.test(l.unite || '') ? 'kg' : (l.unite || '')) + ' — ' + l.nom + (l.reference ? ' (réf. ' + l.reference + ')' : '');
  }).join('\n');
  return 'Bonjour,\n\nCommande Braise & Co Biganos' + (s.numero_client ? ' (client ' + s.numero_client + ')' : '') +
    '\n\n' + CM_RAPPEL + '\n\n' + lignes + '\n' +
    (o.note ? '\nNote : ' + o.note + '\n' : '') + '\nMerci,\n' + (o.commande_par || '') + ' — Braise & Co\n174 av. de la Côte d\'Argent, 33380 Biganos';
}

function cmSb(path, method, body) {
  const key = PropertiesService.getScriptProperties().getProperty('SB_SERVICE_ROLE') || CM_SB_ANON;
  const opts = { method: method || 'get', muteHttpExceptions: true, contentType: 'application/json',
    headers: { apikey: key, Authorization: 'Bearer ' + key, Prefer: 'return=representation' } };
  if (body) opts.payload = JSON.stringify(body);
  const r = UrlFetchApp.fetch(CM_SB_URL + '/rest/v1/' + path, opts);
  if (r.getResponseCode() >= 300) throw new Error('Supabase ' + r.getResponseCode() + ' : ' + r.getContentText());
  return JSON.parse(r.getContentText() || '[]');
}

function cmRep(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ─── Relance BL : chaque lundi, livraisons d'au moins 2 jours toujours sans BL ───
   bl_a_demander() (Supabase) écarte les commandes reçues, celles dont une photo attend la
   routine et celles dont le BL est déjà arrivé par mail. Un mail par fournisseur, une seule
   fois par commande (bl_demande_le). Le mot « BL » dans l'objet compte : la réponse avec
   pièce jointe est rangée dans Drive / BL par rangerLesBl (bl-photos/gmail-vers-drive.gs),
   où la routine du PC la lit comme une photo. */
function relancerBl(essai) {
  const tz = 'Europe/Paris', jour = function (d) { return Utilities.formatDate(new Date(d), tz, 'EEEE dd/MM').replace(/^\w+/, function (j) { return CM_JOURS[j] || j; }); };
  const parFournisseur = {};
  cmSb('rpc/bl_a_demander', 'post', {}).forEach(function (c) { (parFournisseur[c.email] = parFournisseur[c.email] || []).push(c); });
  Object.keys(parFournisseur).forEach(function (email) {
    const cs = parFournisseur[email], f = cs[0];
    const liste = cs.map(function (c) {
      return '• livraison prévue le ' + jour(c.date_livraison + 'T12:00:00') + (c.date_commande ? ' (commande envoyée le ' + jour(c.date_commande) + ')' : '');
    }).join('\n');
    const texte = 'Bonjour,\n\nNous ne retrouvons pas le bon de livraison ' + (cs.length > 1 ? 'des livraisons suivantes' : 'de la livraison suivante') +
      (f.numero_client ? ' (client ' + f.numero_client + ')' : '') + ' :\n\n' + liste +
      '\n\nPourriez-vous nous en renvoyer une copie (PDF ou photo) en réponse à ce mail ?\n' +
      'Si une livraison n\'a pas eu lieu, merci de nous le dire en réponse.\n\nMerci,\nBraise & Co\n174 av. de la Côte d\'Argent, 33380 Biganos';
    const sujet = 'Demande de copie de BL — Braise & Co Biganos';
    if (essai) {
      GmailApp.sendEmail(CM_RESTO, '[ESSAI] ' + sujet + ' (pour ' + f.fournisseur + ', ' + email + ')', texte, { name: 'Braise & Co Biganos' });
      return;
    }
    GmailApp.sendEmail(email, sujet, texte, { cc: [CM_RESTO, f.email_cc].filter(Boolean).join(','), name: 'Braise & Co Biganos' });
    const ids = cs.map(function (c) { return c.id; }).join(',');
    cmSb('cmd_commandes?id=in.(' + ids + ')', 'patch', { bl_demande_le: new Date().toISOString() });
  });
  console.log(Object.keys(parFournisseur).length + ' fournisseur(s) ' + (essai ? '(essai, rien marqué)' : 'relancé(s)'));
}
const CM_JOURS = { Monday: 'lundi', Tuesday: 'mardi', Wednesday: 'mercredi', Thursday: 'jeudi', Friday: 'vendredi', Saturday: 'samedi', Sunday: 'dimanche' };

function essaiRelanceBl() { relancerBl(true); }

// Une fois : déclencheur quotidien 9h ; la relance ne part que le lundi (testé dans la fonction)
function installerRelanceBl() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'relanceBlDuJour') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('relanceBlDuJour').timeBased().everyDays(1).atHour(9).inTimezone('Europe/Paris').create();
}
function relanceBlDuJour() { if (new Date().getDay() === 1) relancerBl(false); }

// À lancer une fois depuis l'éditeur : autorise Gmail + UrlFetch et envoie un essai à la boîte du restaurant
function essai() {
  const o = cmSb('cmd_commandes?statut=neq.brouillon&select=id&order=date_commande.desc&limit=1')[0];
  Logger.log(doPost({ postData: { contents: JSON.stringify({ id: o.id, essai: true }) } }).getContent());
}
