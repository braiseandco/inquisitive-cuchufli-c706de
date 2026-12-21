/* ═══════════ Photos de bons de livraison → Drive ═══════════
   Deux sources, un seul dossier d'arrivée.

   1. Le bouton « Photographier le BL » de l'appli dépose la photo dans le
      stockage Supabase. recupererPhotosAppli() la recopie dans Drive.
   2. Une photo envoyée par mail à la boîte du restaurant : rangerLesBl() la
      récupère depuis Gmail.

   Tout atterrit dans Drive / BL / AAAA-MM-JJ. Le PC lit ensuite ce dossier comme
   n'importe quel dossier local : la session qui enregistre la réception n'a
   aucune clé à manipuler, aucun téléchargement à faire. C'est voulu — elle
   tourne sans personne devant elle.

   Installation : script.google.com → Nouveau projet → coller ce fichier →
   lancer installerDeclencheur() une fois. */

const BL_REQUETE  = 'has:attachment newer_than:14d subject:(BL OR "bon de livraison" OR "bons de livraison" OR "bons de livraisons")';
const BL_LABEL    = 'BL rangé';
const BL_RACINE   = 'BL';
const BL_TYPES_OK = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];

// Gmail rate de temps en temps la lecture d'une pièce jointe. Un mail rangé en entier n'est donc
// plus relu, et un mail illisible est repris au passage suivant sans bloquer les autres.
const BL_ESSAIS_MAX = 4; // soit une heure : au-delà, l'exécution échoue pour que la panne se voie

function rangerLesBl() {
  const label = GmailApp.getUserLabelByName(BL_LABEL) || GmailApp.createLabel(BL_LABEL);
  const props = PropertiesService.getScriptProperties();
  const faits = JSON.parse(props.getProperty('BL_MAILS_FAITS') || '[]');
  const essais = JSON.parse(props.getProperty('BL_MAILS_ESSAIS') || '{}');
  const rates = {};
  let rangees = 0;

  GmailApp.search(BL_REQUETE, 0, 50).forEach(function (fil) {
    let posees = 0;
    fil.getMessages().forEach(function (msg) {
      const id = msg.getId();
      if (faits.indexOf(id) !== -1) return;
      try {
        posees += blRangerMail(msg);
        faits.push(id);
      } catch (e) {
        rates[id] = (essais[id] || 0) + 1;
        console.warn('Mail ' + id + ' illisible, essai ' + rates[id] + ' : ' + e);
      }
    });
    if (posees) { fil.addLabel(label); rangees += posees; }
  });

  props.setProperty('BL_MAILS_FAITS', JSON.stringify(faits.slice(-300)));
  props.setProperty('BL_MAILS_ESSAIS', JSON.stringify(rates));
  console.log(rangees + ' photo(s) rangée(s)');

  const bloques = Object.keys(rates).filter(function (id) { return rates[id] >= BL_ESSAIS_MAX; });
  if (bloques.length) throw new Error('BL toujours illisible après ' + BL_ESSAIS_MAX + ' essais, mail(s) : ' + bloques.join(', '));
}

function blRangerMail(msg) {
  // Dès qu'il y a une vraie pièce jointe, les images collées dans le mail sont les
  // logos de la signature (DS : 5 par mail). Sans pièce jointe, une photo collée
  // peut être le BL : on la garde. L'index i vient de la liste complète pour que
  // les noms des fichiers déjà rangés ne changent pas.
  const jointes = msg.getAttachments({ includeInlineImages: false })
    .filter(function (pj) { return BL_TYPES_OK.indexOf(pj.getContentType()) !== -1; })
    .map(blPjCle);
  let posees = 0;
  msg.getAttachments().forEach(function (pj, i) {
    if (BL_TYPES_OK.indexOf(pj.getContentType()) === -1) return;
    if (jointes.length && jointes.indexOf(blPjCle(pj)) === -1) return;
    const dossier = blDossierDuJour(msg.getDate());
    const nom = blNomFichier(msg, pj, i);
    // Le nom porte l'identifiant du mail : relancer le script ne crée jamais
    // de doublon, et on peut toujours remonter du fichier au mail d'origine.
    if (dossier.getFilesByName(nom).hasNext()) return;
    dossier.createFile(pj.copyBlob()).setName(nom);
    posees++;
  });
  return posees;
}

// « BL / 2026-09-22 » — la date du mail, donc celle de la réception
function blDossierDuJour(date) {
  return blDossier(Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd'));
}
function blRacine() { return blSousDossier(DriveApp.getRootFolder(), BL_RACINE); }
function blDossier(jour) { return blSousDossier(blRacine(), jour); }

function blSousDossier(parent, nom) {
  const trouve = parent.getFoldersByName(nom);
  return trouve.hasNext() ? trouve.next() : parent.createFolder(nom);
}

function blPjCle(pj) { return pj.getName() + '|' + pj.getSize(); }

function blNomFichier(msg, pj, i) {
  const h = Utilities.formatDate(msg.getDate(), Session.getScriptTimeZone(), 'yyyy-MM-dd_HHmm');
  const ext = pj.getName().split('.').pop().toLowerCase();
  return h + '_' + msg.getId() + (i ? '_' + i : '') + '.' + ext;
}

/* ─── Photos prises depuis l'appli ─── */

const BL_SB_URL = 'https://ugyrrnqpapeagpuocwob.supabase.co';
// Clé publique de l'appli : déjà servie en clair dans boissons/index.html sur
// app.braiseandco.fr. Elle cesse d'ouvrir le bucket `factures` à la bascule sécurité
// (plan du 27/09/2026). D'ici là, poser la clé service_role dans les propriétés du
// script (⚙ Paramètres du projet → Propriétés du script → SB_SERVICE_ROLE) : elle est
// prise en priorité, et la bascule passe sans que le script s'arrête. Jamais dans ce
// fichier : le dépôt est public.
const BL_SB_KEY_PUBLIQUE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVneXJybnFwYXBlYWdwdW9jd29iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI5OTU0OTAsImV4cCI6MjA4ODU3MTQ5MH0.QNK7DQM0UZTiA3jxN-Z7k58u64LrTU1dOK1oZlKH0Go';

function blCle() {
  return PropertiesService.getScriptProperties().getProperty('SB_SERVICE_ROLE') || BL_SB_KEY_PUBLIQUE;
}

// À lancer une fois après avoir posé la propriété : dit quelle clé sert, et si elle ouvre le bucket.
function verifierAcces() {
  const service = !!PropertiesService.getScriptProperties().getProperty('SB_SERVICE_ROLE');
  const r = UrlFetchApp.fetch(BL_SB_URL + '/storage/v1/object/list/factures', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: blCle(), Authorization: 'Bearer ' + blCle() },
    payload: JSON.stringify({ prefix: 'bl/', limit: 1 }) });
  console.log('Clé utilisée : ' + (service ? 'service_role (propriété du script)' : 'publique — à remplacer avant la bascule')
    + ' · accès au stockage : ' + (r.getResponseCode() === 200 ? 'OK' : 'REFUSÉ (' + r.getResponseCode() + ')'));
}

function recupererPhotosAppli() {
  // Après la bascule, la clé publique ne renverra pas d'erreur sur la liste : les règles
  // d'accès la vident, et le script copierait « 0 photo » sans rien dire.
  if (blCle() === BL_SB_KEY_PUBLIQUE) console.warn('Clé publique utilisée : poser SB_SERVICE_ROLE avant la bascule sécurité.');
  const entetes = { apikey: blCle(), Authorization: 'Bearer ' + blCle() };
  const liste = UrlFetchApp.fetch(
    BL_SB_URL + '/rest/v1/cmd_bl_photos?select=path,created_at&order=created_at.desc&limit=100',
    { headers: entetes, muteHttpExceptions: true });
  if (liste.getResponseCode() !== 200) {
    console.log('Liste des photos indisponible (' + liste.getResponseCode() + ')');
    return 0;
  }

  let copiees = 0;
  JSON.parse(liste.getContentText()).forEach(function (ph) {
    if (!ph.path) return;
    const bouts = ph.path.split('/');
    const nom = bouts[bouts.length - 1];
    const jour = bouts.length >= 2 ? bouts[bouts.length - 2]
      : Utilities.formatDate(new Date(ph.created_at), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    const dossier = blDossier(jour);
    // Déjà là, ou déjà traitée et rangée : on ne la ramène pas une seconde fois.
    if (dossier.getFilesByName(nom).hasNext()) return;
    if (blSousDossier(blRacine(), 'traités').getFilesByName(nom).hasNext()) return;

    const fichier = UrlFetchApp.fetch(
      BL_SB_URL + '/storage/v1/object/authenticated/factures/' + encodeURI(ph.path),
      { headers: entetes, muteHttpExceptions: true });
    if (fichier.getResponseCode() !== 200) {
      console.log('Photo illisible : ' + ph.path + ' (' + fichier.getResponseCode() + ')');
      return;
    }
    dossier.createFile(fichier.getBlob()).setName(nom);
    copiees++;
  });

  console.log(copiees + ' photo(s) de l\'appli recopiée(s)');
  return copiees;
}

// Le déclencheur appelle celle-ci : les deux sources, dans la foulée.
function rangerTout() {
  recupererPhotosAppli();
  rangerLesBl();
}

// Toutes les 15 minutes : une livraison photographiée à 7 h est dans Drive avant 7 h 15.
function installerDeclencheur() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['rangerLesBl', 'rangerTout'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('rangerTout').timeBased().everyMinutes(15).create();
  console.log('Déclencheur installé — toutes les 15 minutes.');
}
