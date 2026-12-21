/* ═══════════ Sauvegarde hebdomadaire — Braise & Co ═══════════
   Projet Apps Script « Braise & Co - Sauvegarde Hebdomadaire » (compte braiseandcobiganos).
   Déclencheur : sauvegarderDonnees, le dimanche soir. Envoie les tables en CSV par mail. */

var SUPABASE_URL = "https://ugyrrnqpapeagpuocwob.supabase.co";
// Clé service_role dans les propriétés du script, sinon la clé publique de l'appli
var SUPABASE_KEY = PropertiesService.getScriptProperties().getProperty('SB_SERVICE_ROLE') || "sb_publishable_42K8PYF3PRqxWGXiUmhC5g_2hHhlH8X";
var EMAIL_SAUVEGARDE = "alex.farge@gmail.com";
var LOT = 1000;

// ordre : se termine par une colonne unique, sinon une ligne peut manquer entre deux lots
var TABLES = [
  { nom: 'Réservations',  table: 'reservations',      ordre: 'date.desc,heure.asc,id.asc' },
  { nom: 'Caisse',        table: 'caisse_journaliere', fichier: 'caisse', ordre: 'date.desc,id.asc' },
  { nom: 'Plan de salle', table: 'tables_salle',      ordre: 'numero.asc,id.asc' },
  { nom: 'Email imports', table: 'email_imports',     ordre: 'imported_at.desc,message_id.asc' }
];

function sauvegarderDonnees() {
  var dateStr = Utilities.formatDate(new Date(), "Europe/Paris", "dd/MM/yyyy HH:mm");
  var jour = Utilities.formatDate(new Date(), "Europe/Paris", "yyyy-MM-dd");
  var fichiers = [], erreurs = 0;
  var resume = "=== SAUVEGARDE BRAISE & CO — " + dateStr + " ===\n\n";

  TABLES.forEach(function (t) {
    try {
      var lignes = lireTable(t.table, t.ordre);
      if (!lignes.length) throw new Error("aucune donnée");
      fichiers.push(Utilities.newBlob('\uFEFF' + genererCSV(lignes), 'text/csv', (t.fichier || t.table) + '_' + jour + '.csv'));
      resume += "✅ " + t.nom + " : " + lignes.length + " lignes, tout est là\n";
    } catch (e) {
      erreurs++;
      resume += "❌ " + t.nom + " : erreur — " + e + "\n";
    }
  });

  resume += "\n" + fichiers.length + " fichier(s) CSV en pièce jointe.\n";
  resume += "En cas de perte de données, ces fichiers servent à la restauration.\n\nBraise & Co — Sauvegarde automatique";
  Logger.log(resume);
  GmailApp.sendEmail(EMAIL_SAUVEGARDE,
    (erreurs ? "⚠️ Sauvegarde INCOMPLÈTE" : "🔒 Sauvegarde") + " Braise & Co — " + dateStr,
    resume, { attachments: fichiers, name: "Braise & Co — Sauvegarde" });
}

// Supabase ne rend que 1 000 lignes par appel : on lit par lots, puis on compare au total annoncé
function lireTable(table, ordre) {
  var lignes = [], total = 0;
  do {
    var rep = UrlFetchApp.fetch(SUPABASE_URL + "/rest/v1/" + table + "?select=*&order=" + ordre + "&limit=" + LOT + "&offset=" + lignes.length, {
      headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY, Prefer: "count=exact" },
      muteHttpExceptions: true
    });
    var code = rep.getResponseCode();
    if (code !== 200 && code !== 206) throw new Error("HTTP " + code + " — " + rep.getContentText().slice(0, 100));
    var entetes = rep.getHeaders();
    total = Number(String(entetes['Content-Range'] || entetes['content-range']).split('/')[1]);
    if (isNaN(total)) throw new Error("total inconnu");
    var lot = JSON.parse(rep.getContentText());
    lignes = lignes.concat(lot);
  } while (lot.length && lignes.length < total);
  if (lignes.length < total) throw new Error(lignes.length + " lignes lues sur " + total);
  return lignes;
}

// Toutes les colonnes de la table, y compris celles ajoutées plus tard
function genererCSV(lignes) {
  var colonnes = Object.keys(lignes[0]);
  return [colonnes.join(';')].concat(lignes.map(function (l) {
    return colonnes.map(function (c) {
      var v = l[c];
      if (v === null || v === undefined) return '';
      v = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(';');
  })).join('\n');
}
