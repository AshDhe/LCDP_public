/* LCDP — contrôle unique des ouvertures.
 * Emplacement cible : OBJET/JSBASE/04-controle-ouverture.js (LCDP_public).
 * Charger avant les gestionnaires de clic. Aucun CSS, aucune écriture métier
 * (hors déconnexion ou annulation du panier explicitement confirmées), aucun contrôle de verrouillage.
 * Les Workers et les contrôles défensifs des destinations restent obligatoires.
 *
 * Contrat d'intégration :
 * - ouvrir({fonctionnalite, origine, destination, ...}) au clic, sans autre spinner.
 * - Pour une vue locale : ouvrir({fonctionnalite, afficher: async contexte => {
 *     // construire la vue; appeler contexte.onAffiche() seulement une fois visible
 *   }}). Le callback ne doit ni naviguer ni effectuer un nouveau contrôle d'ouverture.
 * - Pour une page : le masque source subsiste jusqu'à pagehide. Le document cible
 *   doit conserver son masque initial, ou appeler commencerDestination() dès son
 *   initialisation, puis terminer() après affichage effectif (ou erreur/annulation).
 *   Un JS source ne peut pas recouvrir un nouveau document avant son chargement.
 * - Les appels de lecture et les adaptateurs reçoivent un AbortSignal.
 * - Une fermeture de dialogue ne déclenche ni lecture, ni navigation, ni attente.
 * - Les vérifications défensives utilisent les mêmes méthodes de calcul.
 */
(() => {
  'use strict';
  if (window.LCDP_controleOuverture) return;

  const API = Object.freeze({
    index: ['workerIndexMembreUrl', 'WORKER_INDEX_MEMBRE_URL', 'index-membre-api'],
    panier: ['workerAboRezaUrl', 'WORKER_ABOREZA_URL', 'aboreza-api'],
    rezabo: ['workerRezaboUrl', 'WORKER_REZABO_URL', 'rezabo-api'],
    da: ['workerDaMembreUrl', 'WORKER_DA_MEMBRE_URL', 'da-membre-api'],
    dfa: ['workerDfaUrl', 'WORKER_DFA_URL', 'dfa-api'],
    duo: ['workerMonCompteMembreUrl', 'WORKER_MON_COMPTE_MEMBRE_URL', 'mon-compte-membre-api'],
    alertes: ['workerAlertePlanifierUrl', 'WORKER_ALERTE_PLANIFIER_URL', 'alerte-planifier-api'],
    cle: ['workerLaCleDuParcUrl', 'WORKER_LA_CLE_DU_PARC_URL', 'la-cle-du-parc-api'],
    planning: ['workerPlanningMembreUrl', 'WORKER_PLANNING_MEMBRE_URL', 'planning-membre-api'],
    deconnexion: ['workerDeconnexionMembreUrl', 'WORKER_DECONNEXION_MEMBRE_URL', 'deconnexion-membre-api']
  });
  const FONCTIONS = Object.freeze([
    'abonnement', 'dfa', 'da', 'duo-actif', 'recherche-nouvelle',
    'recherche-modification', 'geolocalisation', 'ma-cle', 'planifier',
    'planifier-ia', 'mes-acces', 'mon-compte', 'commande'
  ]);
  const MINUTE = 60000;
  const cfg = () => window.SITE_CONFIG || {};
  const normaliser = v => String(v ?? '').trim().toLowerCase();
  const vrai = v => [true, 1, 'true', '1'].includes(typeof v === 'string' ? normaliser(v) : v);
  const boolAbonne = v => vrai(v) || normaliser(v) === 'oui' ? true :
    [false, 0, 'false', '0', 'non'].includes(typeof v === 'string' ? normaliser(v) : v) ? false : null;
  const refus = (titre, message, code, extra = {}) => ({ profil: 'information', titre, message, code, ...extra });
  const erreur = message => new Error(message);
  const aborter = () => new DOMException('Ouverture annulée.', 'AbortError');
  function verifierSignal(signal) { if (signal?.aborted) throw signal.reason || aborter(); }

  function urlSite(espace, chemin) {
    const nom = 'LCDP_url' + espace[0].toUpperCase() + espace.slice(1);
    const f = window[nom];
    const c = cfg();
    if (typeof f === 'function') return f(chemin);
    if (typeof c[espace + 'Url'] === 'function') return c[espace + 'Url'](chemin);
    throw erreur('Adresse du service indisponible.');
  }
  function endpoint(nom) {
    const c = cfg();
    const [moderne, legacy, domaine] = API[nom];
    const alias = nom === 'index' ? c.W_INDEX_MEMBRE_URL : nom === 'deconnexion' ? c.W_DECONNEXION_URL : '';
    const base = c[moderne] || c[legacy] || alias || (typeof c.apiUrl === 'function' ? c.apiUrl(domaine) : '');
    if (!base) throw erreur('Le service de vérification des droits n’est pas configuré.');
    return String(base).replace(/\/+$/, '');
  }
  async function requete(nom, chemin, signal, { methode = 'GET', delai = 15000, corps } = {}) {
    verifierSignal(signal);
    const controleur = new AbortController();
    const relayer = () => controleur.abort(signal.reason || aborter());
    signal?.addEventListener('abort', relayer, { once: true });
    const timer = setTimeout(() => controleur.abort(erreur('Le service ne répond pas. Veuillez réessayer.')), delai);
    try {
      const reponse = await fetch(endpoint(nom) + chemin, {
        method: methode, credentials: 'include', cache: 'no-store',
        headers: { Accept: 'application/json', ...(corps!==undefined?{'Content-Type':'application/json'}:{}) },
        body: corps===undefined?undefined:JSON.stringify(corps), signal: controleur.signal
      });
      const data = await reponse.json().catch(() => null);
      verifierSignal(signal);
      verifierSignal(controleur.signal);
      if (reponse.status === 401 || (nom==='index' && reponse.ok && data?.success===true && data?.connected===false)) throw Object.assign(erreur('Votre session membre doit être renouvelée.'), { code: 'SESSION_INACTIVE' });
      return { reponse, data };
    } catch (e) {
      verifierSignal(signal);
      if (controleur.signal.aborted) throw controleur.signal.reason;
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', relayer);
    }
  }
  function donneesValides(resultat, message, validation = d => d?.ok === true) {
    if (!resultat.reponse.ok || !validation(resultat.data)) throw erreur(resultat.data?.message || message);
    return resultat.data;
  }
  async function lireIndex(signal) {
    return donneesValides(await requete('index', '/index', signal), 'Impossible de vérifier l’état de votre compte.',
      d => d?.sessionConfirmee === true || (d?.success === true && d?.connected === true));
  }
  // Reprise du contrôle historique ; aucune absence de données n'autorise une écriture.
  function situation(etat) {
    if (!(etat?.sessionConfirmee === true || (etat?.connected === true && etat?.success === true))) return 'inconnu';
    const causes = etat.causesSuspension;
    const paiement = etat.paiementSuspension || etat.paiementRegularisation;
    const echeances = (Array.isArray(paiement?.echeances) && paiement.echeances.some(e => Number(e?.numero || e?.echeance) >= 1)) || Boolean(paiement?.echeance);
    if (Array.isArray(causes) && causes.includes('fermeture_volontaire')) return 'compte-ferme';
    if (vrai(etat.suspension) || normaliser(etat.statutCompte) === 'suspension' || normaliser(etat.statutcompte) === 'suspension' ||
        (Array.isArray(causes) && causes.some(c => c !== 'impaye'))) return 'compte-suspendu';
    if ((Array.isArray(causes) && causes.includes('impaye')) || vrai(etat.abonnementSuspendu) || vrai(etat.suspendu) || echeances) return 'impaye';
    if (etat.compteSuspendu === true || etat.statutCompte === 'suspendu') return 'compte-suspendu';
    if (etat.statutCompte !== 'actif' || etat.ecritureAutorisee !== true || !Array.isArray(causes)) return 'inconnu';
    return 'actif';
  }
  function presentation(type) {
    if (type === 'impaye') return { profil: 'abonnement-impaye', titre: 'Abonnement impayé', message: null, libelleAction: 'Payer', valeurAction: 'payer' };
    if (type === 'compte-ferme') return { profil: 'compte-ferme', titre: 'Compte en cours de fermeture', message: null, libelleAction: 'Réouvrir', valeurAction: 'rouvrir' };
    return refus(type === 'compte-suspendu' ? 'Compte suspendu' : 'Information',
      type === 'compte-suspendu' ? 'Votre compte est actuellement suspendu. Cette fonctionnalité n’est pas disponible.' :
        'Impossible de vérifier que votre compte permet d’accéder à cette fonctionnalité.', 'COMPTE_' + type.toUpperCase());
  }
  function estPermanent(etat) {
    return ['1A', '11M', '10M'].includes(String(etat?.typeabo || etat?.abonnementEnCours?.typeabo || etat?.abonnementEnCours?.typeaboPrix || '').trim().toUpperCase());
  }
  const MESSAGE_DA_REQUIS = 'Un droit d’abonnement (DA) valide est nécessaire pour s’abonner.';
  function refusFonctionnalite(etat, fonctionnalite) {
    if (fonctionnalite === 'abonnement') {
      const connue = etat?.statudaConnue === true || (etat?.statudaConnue === undefined && Object.hasOwn(etat || {}, 'statuda'));
      if (!connue) return refus('Abonnement', 'Impossible de vérifier le statut de votre DA.', 'DA_INCONNUE');
      if (normaliser(etat.statuda) !== 'oui') return refus('Abonnement', MESSAGE_DA_REQUIS, 'DA_INVALIDE');
    }
    if (fonctionnalite === 'recherche-nouvelle') {
      if (boolAbonne(etat?.abonne) !== true) return refus('Recherche enregistrée', 'Un abonnement est nécessaire.', 'ABONNEMENT_REQUIS');
    }
    if (fonctionnalite === 'planifier-ia' && (boolAbonne(etat?.abonne) !== true || !estPermanent(etat) || vrai(etat?.abonnementAnnuleNonPaye))) {
      return refus('PLANIFIER', 'La recherche IA est réservée aux membres disposant d’un abonnement permanent.', 'IA_ABONNEMENT');
    }
    return null;
  }
  function refusQuotaRecherche(alertes, permanent) {
    if (!Array.isArray(alertes)) throw erreur('Vérification des recherches indisponible.');
    return alertes.length >= (permanent ? 2 : 1) ? refus('Recherche enregistrée',
      'Le quota de recherches enregistrées est atteint. Modifiez-les depuis MON COMPTE.', 'RECHERCHE_QUOTA') : null;
  }
  function situationOuvertureDa(data) {
    if (!data || !Object.hasOwn(data, 'statuda') || !Object.hasOwn(data, 'daactive')) return 'inconnu';
    const statut = normaliser(data.statuda);
    if (!['', 'oui', 'non', 'encours'].includes(statut) || ![true, false, null].includes(data.daactive)) return 'inconnu';
    if (statut === 'oui') return 'validee';
    if (statut === 'encours' || data.daactive === true) return 'encours';
    if (data.daactive === false) return data.datenext && Date.parse(data.datenext) <= Date.now() ? 'renouvelable' : 'refusee';
    if (statut === 'non') return 'refusee';
    return 'absente';
  }
  function refusDuoActif(data, etat) {
    if (data?.habilitation?.eligible !== true) {
      if (data?.habilitation?.eligible !== false) throw erreur('Impossible de vérifier votre habilitation DUO ACTIF. Veuillez réessayer.');
      return data.habilitation.reason === 'majority_required' ? refus('DUO ACTIF', 'Duo Actif nécessite une majorité attestée ou vérifiée.', 'DUO_MAJORITE') :
        refus('DUO ACTIF', "Pour utiliser Duo Actif, vous devez avoir déjà effectué un accès complet en tant qu'invité(e) : check-in, présence et check-out avec Ma Clé.", 'DUO_HABILITATION');
    }
    const abonne = boolAbonne(etat?.abonne);
    if (abonne === true) return refus('DUO ACTIF', 'Duo Actif est réservé aux membres sans abonnement en cours.', 'DUO_ABONNEMENT');
    if (abonne === null) throw erreur('Impossible de vérifier votre abonnement.');
    if (!Array.isArray(data.demandes)) throw erreur('Impossible de vérifier le nombre de demandes DUO ACTIF en cours.');
    const maintenant = Date.now();
    const actives = data.demandes.filter(d => d && d.actif !== false && (!d.dateexpiration || !Number.isFinite(Date.parse(d.dateexpiration)) || Date.parse(d.dateexpiration) > maintenant));
    const brut = data.quota?.encours;
    const quota = brut === undefined || brut === null || brut === '' ? NaN : Number(brut);
    if (Math.max(actives.length, Number.isInteger(quota) && quota >= 0 ? quota : 0) >= 2) return refus('DUO ACTIF', "Vous avez déjà deux demandes d'actif en cours.", 'DUO_QUOTA');
    const mois = data.moisAutorises;
    if (!Array.isArray(mois) || mois.length !== 3 || new Set(mois).size !== 3 || !mois.every(m => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m))) throw erreur('Le service DUO ACTIF est en cours de mise à jour.');
    return null;
  }
  const dateDebut = r => Date.parse(String(r?.datebookd || ''));
  function dateFin(r) {
    const t = Date.parse(String(r?.datebookf || r?.endsAt || r?.dateFin || r?.datefin || ''));
    return Number.isFinite(t) && t > dateDebut(r) ? t : NaN;
  }
  const hh = t => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(t)).replace(':', ' h ');
  // Identité locale du navigateur : reprise de la préparation déjà utilisée par l'accueil.
  function preparerNavigateurCle() {
    if (!/iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent || '')) return;
    const nom = 'lcdp_navigateur_proprietaire';
    const lire = () => (document.cookie.split(';').map(v=>v.trim()).find(v=>v.startsWith(nom+'=')) || '').slice(nom.length+1);
    let secret = lire();
    if (!/^[a-f0-9]{64}$/.test(secret)) secret = Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
    const domaine = /(^|\.)lacleduparc\.fr$/i.test(location.hostname) ? '; Domain=.lacleduparc.fr' : '';
    const secure = location.protocol==='https:' ? '; Secure' : '';
    document.cookie=nom+'='+secret+'; Path=/; Max-Age=34560000; SameSite=Lax'+domaine+secure;
    if(lire()!==secret)throw erreur('Autorisez les cookies de l’application pour utiliser Ma clé.');
  }
  async function verifierMaCle(etat, options, signal) {
    preparerNavigateurCle();
    const rep = donneesValides(await requete('cle', '/access', signal), 'Impossible de vérifier votre clé.', d => d && typeof d.allowed === 'boolean');
    if (rep.allowed === true) return { data: rep };
    const motif = normaliser(rep.reason);
    if (motif === 'browser_not_owner') return { refus: refus('Ouvrir MA CLÉ', 'Ce navigateur n’est pas votre navigateur propriétaire. Utilisez votre navigateur autorisé pour accéder à Ma clé.', 'NAVIGATEUR_NON_PROPRIETAIRE', { proposerTransfert: typeof options.ouvrirTransfert === 'function' }) };
    if (motif === 'subscription_unpaid') return { refus: presentation('impaye') };
    if (motif === 'suspension') return { refus: presentation('compte-suspendu') };
    if (rep.success === false || !['no_current_access','no_reservation','no_invitation','key_inactive','too_early','too_late','sponsor_not_checked_in'].includes(motif)) throw erreur(rep.message || 'Impossible de vérifier votre clé. Merci de réessayer.');
    const planning = donneesValides(await requete('planning', '/mes-reservations', signal), 'Le planning ne peut pas être vérifié.', d => (d?.ok === true || d?.success === true) && Array.isArray(d.reservations));
    const resas = planning.reservations.filter(r => normaliser(r?.statut) === 'bookd' && r.droitExercable !== false && Number.isFinite(dateDebut(r)));
    const now = Date.now();
    const proche = resas.filter(r => dateDebut(r)-30*MINUTE <= now && now < dateDebut(r)-15*MINUTE).sort((a,b)=>dateDebut(a)-dateDebut(b))[0];
    let message;
    if (proche) {
      message = 'Votre clé est active à partir de ' + hh(dateDebut(proche)-15*MINUTE) + (Number.isFinite(dateFin(proche)) ? ' jusqu’à '+hh(dateFin(proche)+30*MINUTE) : '') + ' pour l’accès planifié.';
      if (vrai(proche.invitation)) message += ' Votre invitant doit d’abord valider son checkin sans valider le vôtre.';
    } else {
      const pendant = resas.filter(r=>Number.isFinite(dateFin(r)) && dateDebut(r)-15*MINUTE<=now && now<=dateFin(r)+30*MINUTE).sort((a,b)=>dateDebut(a)-dateDebut(b))[0];
      if (motif === 'sponsor_not_checked_in' && pendant && vrai(pendant.invitation)) message = 'Votre clé est active jusqu’à '+hh(dateFin(pendant)+30*MINUTE)+' lorsque votre invitant valide son checkin sans valider le vôtre.';
      else if (resas.some(r=>Number.isFinite(dateFin(r)) && dateFin(r)+30*MINUTE<now)) message = 'Votre clé n’est plus active pour l’accès planifié.';
      else if (pendant && !['no_current_access','no_reservation','no_invitation'].includes(motif)) message = rep.message || 'Votre clé n’est pas active actuellement.';
      else return { refus: refus('Ouvrir MA CLÉ', "Vous n'avez pas d'accès en cours.\nPlanifier un nouvel accès ou une demande d'invitation.", 'CLE_SANS_ACCES', { proposerPlanifier: true, proposerAbonnement: normaliser(etat.statuda)==='oui' && boolAbonne(etat.abonne)===false }) };
    }
    return { refus: refus('Ouvrir MA CLÉ', message, 'CLE_INACTIVE') };
  }
  // Le panier est lu sur le serveur avant toute autorisation d'ouverture du tunnel.
  function natureCommande(options) {
    if(options.fonctionnalite==='abonnement')return 'abonnement';
    if(options.fonctionnalite==='commande' && options.destination){
      const u=new URL(options.destination,location.href);
      if(u.pathname.endsWith('/reserver-membre.html')&&u.searchParams.get('mode')==='aboreza'&&u.searchParams.get('vue')==='dfa')return 'bienfaiteur';
    }
    return null;
  }
  async function lirePanierCommande(signal) {
    const rep=await requete('panier','/panier',signal);
    if(!rep.reponse.ok||rep.data?.ok!==true||!Object.hasOwn(rep.data,'panier'))throw erreur('Impossible de vérifier votre panier. Veuillez réessayer.');
    const panier=rep.data.panier;
    if(panier===null)return null;
    if(!panier||typeof panier!=='object'||Array.isArray(panier)||!String(panier.idpanier??'').trim()||!String(panier.statut??'').trim())throw erreur('Impossible de vérifier votre panier. Veuillez réessayer.');
    return panier;
  }
  async function verifierReprisePanier(panier, contexte) {
    if(panier.origine==='bienfaiteur'||!['en_cours','pret_paiement'].includes(panier.statut))return 'reprendre_panier';
    const actuel=await lirePanierCommande(contexte.signal);
    if(!actuel||String(actuel.idpanier)!==String(panier.idpanier))throw erreur('Votre panier a changé. Vérifiez votre situation avant de poursuivre.');
    if(!['en_cours','pret_paiement'].includes(actuel.statut))throw erreur('Votre panier a changé. Vérifiez votre situation avant de poursuivre.');
    // Un bon numéroté ne redevient jamais un brouillon de garantie d'accès.
    if(actuel.commandeBon){
      const bon=actuel.commandeBon;
      const expiration=Date.parse(bon.expireLe||'');
      if(bon.idpanier!==actuel.idpanier||!Number.isFinite(expiration))
        throw erreur('Impossible de vérifier votre bon de commande.');
      if(actuel.statut!=='pret_paiement'||expiration<=Date.now()){
        return afficherDialogue({
          profil:'erreur',titre:'Bon de commande expiré',
          message:'Votre bon de commande n’est plus valable.\nVous devez annuler ce bon avant de recommencer.',
          panierCommande:actuel,sansResumePanier:true,
          actionsPanier:[{label:'Annuler mon panier',valeur:'annuler_panier'},{label:'Fermer',valeur:'fermer'}]
        },contexte);
      }
    }
    const regle=donneesValides(await requete('rezabo','/droits',contexte.signal),'Impossible de vérifier la date de votre panier.').droitsPlanning?.accpDl;
    const iso=/^\d{4}-\d{2}-\d{2}$/;
    if(!iso.test(String(regle?.dateParis||'')) || !iso.test(String(regle?.premiereDatePlanifiable||'')) || !iso.test(String(actuel.dateDebut||'')))
      throw erreur('Impossible de vérifier la date de votre panier.');
    const caduc=actuel.dateDebut<regle.dateParis;
    const garantie=actuel.formule==='1J' && actuel.complet===false && actuel.dateDebut<regle.premiereDatePlanifiable;
    if(!caduc&&!garantie)return 'reprendre_panier';
    return afficherDialogue({
      profil:'erreur',titre:caduc?'Panier expiré':'Garantie d’accès',
      message:caduc?'La date de finalisation de votre panier est dépassée.\nVous devez annuler ce panier.':regle.message+'\nIl ne vous est plus possible de finaliser votre abonnement.\nVous devez annuler votre panier.',
      panierCommande:actuel,sansResumePanier:true,
      actionsPanier:[{label:'Annuler mon panier',valeur:'annuler_panier'},{label:'Fermer',valeur:'fermer'}]
    },contexte);
  }
  function dialoguePanier(panier,nature) {
    const bienfaiteur=nature==='bienfaiteur', panierBienfaiteur=panier.origine==='bienfaiteur';
    const compatible=bienfaiteur===panierBienfaiteur;
    const annulable=['en_cours','pret_paiement'].includes(panier.statut);
    const actions=[];
    if(compatible)actions.push({label:panier.statut==='transmis_paiement'?'Reprendre le paiement':'Reprendre',valeur:'reprendre_panier'});
    if(annulable)actions.push({label:'Annuler le panier',valeur:'annuler_panier'});
    // Conserver l'exception métier déjà appliquée aux commandes bienfaiteur.
    if(!compatible&&!annulable&&bienfaiteur)actions.push({label:'Continuer',valeur:'continuer_panier'});
    actions.push({label:'Fermer',valeur:'fermer'});
    let message='Un panier est déjà en cours sur votre compte.\nReprenez-le ou annulez-le.';
    if(compatible&&!annulable)message='Un panier est déjà en cours sur votre compte.\nReprenez-le.';
    if(!compatible)message=panierBienfaiteur
      ? 'Une commande membre bienfaiteur est en cours sur votre compte.\nReprenez-la depuis la rubrique Devenir membre bienfaiteur.'+(annulable?' Vous pouvez aussi l’annuler.':'')
      : 'Un abonnement est en cours de commande sur votre compte.\n'+(annulable?'Vous pouvez annuler cette commande.':'Vous pouvez reprendre votre démarche de membre bienfaiteur.');
    if(panier.statut==='transmis_paiement')message='Une commande est en attente de paiement sur votre compte.';
    return refus('Commande en cours',message,'PANIER_DEJA_OUVERT',{profil:'erreur',panierCommande:panier,actionsPanier:actions});
  }
  function suitePanier(presentation,choix) {
    if(!presentation.actionsPanier.some(a=>a.valeur===choix))return 'stop';
    return choix==='reprendre_panier'?'reprendre':choix==='annuler_panier'?'annulation_confirmee':choix==='continuer_panier'?'nouvelle':'stop';
  }
  // Confirmation sur la page source : NON restaure le dialogue, OUI annule sans navigation.
  async function choisirActionPanier(p,contexte) {
    while(true){
      let choix=await afficherDialogue(p,contexte);
      verifierSignal(contexte.signal);
      if(choix==='reprendre_panier')return verifierReprisePanier(p.panierCommande,contexte);
      if(choix!=='annuler_panier')return choix;
      const confirmation=await afficherDialogue({profil:'suppression',titre:'Annuler le panier',
        message:'Les accès planifiés dans le cadre de ce panier sont également annulés.',
        libelleAction:'Oui, annuler le panier',libelleAnnuler:'Conserver le panier',valeurAction:'supprimer'},contexte);
      verifierSignal(contexte.signal);
      if(confirmation==='supprimer')return choix;
    }
  }
  async function annulerPanierConfirme(panier,op) {
    const signal=op.controleur.signal;
    op.phase='verification';
    op.terminer=commencerAttente('Annulation de votre panier');
    const actuel=await lirePanierCommande(signal);
    if(!actuel||String(actuel.idpanier)!==String(panier.idpanier)||!['en_cours','pret_paiement'].includes(actuel.statut))
      throw erreur('Votre panier a changé. Vérifiez votre commande avant de poursuivre.');
    const rep=await requete('panier','/annuler',signal,{methode:'POST',corps:{idpanier:actuel.idpanier}});
    if(!rep.reponse.ok||rep.data?.ok!==true)throw erreur('L’annulation de votre panier n’est pas confirmée.');
    const restant=await lirePanierCommande(signal);
    if(restant&&String(restant.idpanier)===String(actuel.idpanier))throw erreur('L’annulation de votre panier n’est pas confirmée.');
    window.dispatchEvent(new CustomEvent('lcdp:panier-annule',{detail:{idpanier:actuel.idpanier}}));
  }
  // A l'arrivée ou pour une ouverture locale, relire le panier. L'intention
  // transmise n'est jamais un droit : elle doit correspondre au panier courant.
  async function controlerPanierCommande({bienfaiteur=false,intention=null,onAffiche,attenteLocale=false}={}) {
    if(operation)return {suite:'stop'};
    const c=new AbortController();
    const nature=bienfaiteur?'bienfaiteur':'abonnement';
    const terminer=attenteLocale===true?()=>{}:commencerAttente('Vérification de votre panier');
    const op={controleur:c,phase:'verification',terminer,focus:document.activeElement};
    operation=op;
    const visible=()=>{op.phase='refus';terminer();onAffiche?.();};
    try {
      const panier=await lirePanierCommande(c.signal);
      if(!panier){
        if(!intention)return {suite:'nouvelle',panier:null};
        await afficherDialogue(refus('Commande','Ce panier n’est plus en cours sur votre compte.','PANIER_ABSENT'),{signal:c.signal,onAffiche:visible,focus:document.activeElement});
        return {suite:'stop'};
      }
      const p=dialoguePanier(panier,nature);
      let choix=null;
      if(intention&&intention.action!=='annuler_panier'&&String(panier.idpanier)===String(intention.idpanier)&&p.actionsPanier.some(a=>a.valeur===intention.action))choix=intention.action;
      const contexte={signal:c.signal,onAffiche:visible,focus:document.activeElement};
      if(choix==='reprendre_panier')choix=await verifierReprisePanier(panier,contexte);
      else if(!choix)choix=await choisirActionPanier(p,contexte);
      const suite=suitePanier(p,choix);
      if(suite==='annulation_confirmee'){await annulerPanierConfirme(panier,op);return {suite:'annule'};}
      return {suite,panier};
    } catch(e) {
      if(c.signal.aborted||e?.name==='AbortError')return {suite:'stop'};
      throw e;
    } finally { c.abort(); liberer(op); }
  }

  async function evaluer(options, signal) {
    const f = options.fonctionnalite;
    if (!FONCTIONS.includes(f)) throw erreur('Fonctionnalité non référencée : ouverture non autorisée.');
    const etat = await lireIndex(signal);
    const type = situation(etat);
    // La consultation de Mon compte reste accessible pour régulariser ou rouvrir le compte.
    if (f === 'mon-compte') return { etat, data: null };
    // Ma Clé : le Worker /access décide pour un droit indépendant d'un abonnement impayé.
    if (type !== 'actif' && !(f === 'ma-cle' && type === 'impaye')) return { refus: presentation(type) };
    const r = refusFonctionnalite(etat, f);
    if (f==='abonnement' && (r || options.verifierContexteDa===true)) {
      if(r?.code==='DA_INCONNUE')return {refus:r};
      const contexte=donneesValides(await requete('da','/contexte',signal,{delai:20000}),'Impossible de vérifier le droit d’abonnement.',d=>d?.ok===true||d?.success===true);
      const statut=situationOuvertureDa(contexte);
      if(statut==='inconnu'||(statut==='validee'&&r))return {refus:refus('Droit d’abonnement','Le droit d’abonnement ne peut pas être vérifié. Veuillez réessayer.','DA_INCONNUE')};
      if(statut==='absente'||statut==='renouvelable')return {refus:refus('Droit d’abonnement (DA) nécessaire',MESSAGE_DA_REQUIS,'DA_INVALIDE',{proposerDa:true})};
      if(statut==='encours')return {refus:refus('Demande de DA en cours','Votre demande de DA est à l’étude.','DA_EN_COURS')};
      if(statut==='refusee'){const date=Date.parse(contexte.datenext);return {refus:refus('Droit d’abonnement non accordé',Number.isFinite(date)?'Vous pouvez faire une nouvelle demande à partir du '+new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris'}).format(new Date(date))+'.':'Vous ne pouvez pas faire de nouvelle demande actuellement.','DA_REFUSEE')};}
    }
    if (r) return { refus: r };
    const nature=natureCommande(options);
    if(nature){
      const panier=await lirePanierCommande(signal);
      if(panier)return {refus:dialoguePanier(panier,nature)};
    }
    let data = null;
    if (f === 'dfa') {
      const resultat = await requete('dfa', '/contexte', signal);
      if (!resultat.reponse.ok || resultat.data?.ok !== true) {
        const message = String(resultat.data?.message || 'Impossible de vérifier l’accès à la DFA.').replace(/Une DA validée est nécessaire/gi, 'Un DA valide est nécessaire');
        if (['DFA_DA_INVALIDE','DA_INVALIDE'].includes(resultat.data?.code)) return { refus: refus('Information', MESSAGE_DA_REQUIS, resultat.data.code) };
        if (resultat.data?.code === 'DFA_IDENTITE_INCOMPLETE') return { refus: refus('Information', message, resultat.data.code) };
        throw erreur(message);
      }
      data = resultat.data;
    } else if (f === 'da') {
      data = donneesValides(await requete('da','/contexte',signal,{delai:20000}), 'Impossible de préparer votre demande de DA.', d=>d?.ok===true||d?.success===true);
      const s = situationOuvertureDa(data);
      if (s === 'inconnu') throw erreur('Votre droit d’abonnement ne peut pas être vérifié. Veuillez réessayer.');
      if (s === 'validee') return { etat, data, destination: urlSite('membre','/ESPACE-MEMBRE/abonnement-membre.html') };
      if (s === 'encours') return { refus: refus('DA', 'Vous avez une demande de DA en cours.', 'DA_EN_COURS') };
      if (s === 'refusee') {
        const date = Date.parse(data.datenext);
        const message = Number.isFinite(date) ? 'Vous êtes membre invité. Vous pouvez faire une demande de DA à partir du '+new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris'}).format(new Date(date))+'.' : 'Votre demande de DA n’a pas été accordée. Vous ne pouvez pas faire de nouvelle demande actuellement.';
        return { refus: refus('DA', message, 'DA_REFUSEE') };
      }
    } else if (f === 'duo-actif') {
      data = donneesValides(await requete('duo','/duoactif',signal), 'Service Duo Actif indisponible.');
      const blocage = refusDuoActif(data,etat);
      if (blocage) return { refus: blocage };
    } else if (f === 'recherche-nouvelle' || f === 'recherche-modification') {
      data = donneesValides(await requete('alertes','/alertes',signal), 'Service de recherches enregistrées indisponible.');
      if (!Array.isArray(data.alertes)) throw erreur('Vérification des recherches indisponible.');
      const blocage = f === 'recherche-nouvelle' ? refusQuotaRecherche(data.alertes,estPermanent(etat)) :
        options.idalerte != null && data.alertes.some(a=>String(a.idalerte)===String(options.idalerte)) ? null : refus('Recherche enregistrée','Recherche enregistrée introuvable.','RECHERCHE_ABSENTE');
      if (blocage) return { refus: blocage };
    } else if (f === 'ma-cle' && options.defensifMaCle!==true) {
      const rep = await verifierMaCle(etat,options,signal);
      if (rep.refus) return rep;
      data = rep.data;
    }
    return { etat, data };
  }

  // Un seul masque par document, exclusivement avec les classes du CSS de référence.
  const attentes = new Map();
  let masque = null, pageInerte = null;
  function commencerAttente(libelle='Vérification des conditions d’ouverture',{bloquerInteractions=true}={}) {
    const jeton={};
    attentes.set(jeton,bloquerInteractions);
    if(!masque){
      masque=document.createElement('div');masque.className='lcdp-attente-plein-ecran';masque.setAttribute('role','status');
      const roue=document.createElement('span');roue.className='lcdp-attente-indicateur';roue.setAttribute('aria-hidden','true');masque.append(roue);(document.querySelector('.lcdp-app-wrapper') || document.body).append(masque);
    }
    const actualiser=()=>{
      const bloquer=[...attentes.values()].some(Boolean);
      if(bloquer&&!pageInerte){const page=document.querySelector('.lcdp-site-page');if(page){pageInerte=[page,page.inert];page.inert=true;}}
      if(!bloquer&&pageInerte){pageInerte[0].inert=pageInerte[1];pageInerte=null;}
      if(!attentes.size){masque?.remove();masque=null;}
    };
    masque.setAttribute('aria-label',libelle);actualiser();
    return ()=>{if(attentes.delete(jeton))actualiser();};
  }
  function commencerDestination(libelle='Chargement de la fonctionnalité',options={}) {
    return commencerAttente(libelle,options);
  }
  // Réutiliser la carte abonnement de référence, limitée au contrat et au début prévu.
  function resumePanierCommande(panier) {
    const formule=String(panier?.formule??'').trim().toUpperCase();
    const abonnement=({'1J':'1 jour','1M':'1 mois','3M':'3 mois','5M':'5 mois','10M':'10 mois','11M':'11 mois','12M':'1 an','1A':'1 an'})[formule]||'Non disponible';
    const iso=String(panier?.dateDebut??'');
    const date=/^\d{4}-\d{2}-\d{2}$/.test(iso)?new Date(iso+'T12:00:00Z'):null;
    const debut=date&&Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso
      ?new Intl.DateTimeFormat('fr-FR',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'}).format(date)
      :'Non disponible';
    return {abonnement,debut};
  }
  async function chargerResumePanier(panier,signal) {
    const chargerCss=window.LCDP_chargerCssProprietaireUneFois;
    if(typeof chargerCss==='function')await Promise.all([
      chargerCss(urlSite('objet','/CSSBASE/lcdp-objets-specifiques.css')),
      chargerCss(urlSite('objet','/CSSBASE/lcdp-box-texte.css'))
    ]);
    verifierSignal(signal);
    const rep=await fetch(urlSite('objet','/HTMLBASE/04-card-abonnement.html'),{
      credentials:'omit',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])
    });
    if(!rep.ok)throw erreur('Le récapitulatif de votre panier est indisponible.');
    const modele=document.createElement('template');
    modele.innerHTML=(await rep.text()).trim();
    verifierSignal(signal);
    const carte=modele.content.querySelector('[data-lcdp-box-card-abonnement]');
    const ligne=carte?.querySelector('.lcdp-box-card-abonnement__row--main');
    const nom=ligne?.querySelector('[data-lcdp-card-abonnement-type]');
    const debut=ligne?.querySelector('[data-lcdp-card-abonnement-debut]');
    const labelNom=nom?.parentElement?.querySelector('.lcdp-box-card-abonnement__label');
    const labelDate=debut?.parentElement?.querySelector('.lcdp-box-card-abonnement__label');
    if(!carte||!ligne||!nom||!debut||!labelNom||!labelDate)throw erreur('Le récapitulatif de votre panier est indisponible.');
    const resume=resumePanierCommande(panier);
    labelNom.textContent='Abonnement';
    labelDate.textContent='Date de début';
    nom.textContent=resume.abonnement;
    debut.textContent=resume.debut;
    ligne.querySelector('[data-lcdp-card-abonnement-invites]')?.remove();
    carte.replaceChildren(ligne);
    carte.classList.add('lcdp-box-card-abonnement--resume');
    carte.setAttribute('aria-label','Abonnement en cours de commande');
    return carte;
  }
  async function chargerDialogue(p, signal) {
    const profil = p.profil || 'information';
    if (!['information','erreur','abonnement-impaye','compte-ferme','choix','suppression'].includes(profil)) throw erreur('Profil de dialogue indisponible.');
    const css=urlSite('objet','/CSSBASE/lcdp-boite-dialogue.css');
    if(typeof window.LCDP_chargerCssDialogueUneFois==='function')await window.LCDP_chargerCssDialogueUneFois(css);
    else if(![...document.querySelectorAll('link[rel="stylesheet"]')].some(l=>l.href===new URL(css,location.href).href)){
      await new Promise((resolve,reject)=>{const l=document.createElement('link');l.rel='stylesheet';l.href=css;const t=setTimeout(()=>{l.remove();reject(erreur('Styles du dialogue indisponibles.'));},12000);l.onload=()=>{clearTimeout(t);resolve();};l.onerror=()=>{clearTimeout(t);l.remove();reject(erreur('Styles du dialogue indisponibles.'));};document.head.append(l);});
    }
    verifierSignal(signal);
    const chemin = profil === 'choix' ? '/HTMLBASE/02-dialogue-question-choix.html' : '/HTMLBASE/02-dialogue-reference-'+profil+'.html';
    const rep = await fetch(urlSite('objet',chemin), { credentials:'omit',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]) });
    if (!rep.ok) throw erreur('Dialogue de référence indisponible.');
    const template = document.createElement('template');
    template.innerHTML = (await rep.text()).trim();
    verifierSignal(signal);
    const boite = template.content.querySelector('[data-lcdp-dialogue-reference="'+profil+'"]');
    const titre = boite?.querySelector('[data-lcdp-dialogue-titre]');
    const message = boite?.querySelector('[data-lcdp-dialogue-message]');
    const bouton = boite?.querySelector(profil==='suppression'?'[data-lcdp-dialogue-action="supprimer"]':profil==='choix'?'[data-lcdp-dialogue-action="confirmer"]':profil==='erreur'?'[data-lcdp-dialogue-action="fermer"]':'[data-lcdp-dialogue-action="compris"]');
    const annuler = profil==='suppression' ? boite?.querySelector('[data-lcdp-dialogue-action="conserver"]') : profil==='choix' ? boite?.querySelector('[data-lcdp-dialogue-action="annuler"]') : null;
    if (!boite || !titre || !message || !bouton || (['choix','suppression'].includes(profil)&&!annuler)) throw erreur('Structure du dialogue de référence indisponible.');
    boite.dataset.lcdpDialogueContext = 'conteneur';
    if (p.titre) titre.textContent=p.titre;
    if (p.message != null) {
      if(p.actionsPanier)message.replaceChildren(...String(p.message).split('\n').flatMap((ligne,i)=>i?[document.createElement('br'),document.createTextNode(ligne)]:[document.createTextNode(ligne)]));
      else message.textContent=p.message;
    }
    if (p.libelleAction) bouton.textContent=p.libelleAction;
    if (annuler && p.libelleAnnuler) annuler.textContent=p.libelleAnnuler;
    const actions = [[bouton,p.valeurAction || 'fermer']];
    if (annuler) actions.push([annuler,'fermer']);
    if(p.actionsPanier){
      const zone=boite.querySelector('.lcdp-dialogue-ref__actions');
      if(!zone)throw erreur('Actions du dialogue indisponibles.');
      if(!p.sansResumePanier){
        const resume=await chargerResumePanier(p.panierCommande,signal);
        zone.before(resume);
      }
      zone.replaceChildren();
      actions.length=0;
      for(const [i,a] of p.actionsPanier.entries()){
        const b=bouton.cloneNode(false);
        b.removeAttribute('id');b.removeAttribute('data-lcdp-dialogue-action');
        b.className='lcdp-dialogue-ref__bouton lcdp-button--compact '+(i===0&&['reprendre_panier','continuer_panier'].includes(a.valeur)?'lcdp-dialogue-ref__bouton--principal lcdp-button--foret':'lcdp-dialogue-ref__bouton--secondaire lcdp-button--neutre');
        if(a.valeur==='annuler_panier')b.classList.add('lcdp-button--destructif-discret');
        if(p.sansResumePanier&&a.valeur==='annuler_panier')b.className='lcdp-dialogue-ref__bouton lcdp-dialogue-ref__bouton--principal lcdp-button--compact lcdp-button--foret';
        b.textContent=a.label;zone.append(b);actions.push([b,a.valeur]);
      }
    }
    if (p.proposerPlanifier || p.proposerAbonnement || p.proposerTransfert || p.proposerDa) {
      const zone=boite.querySelector('.lcdp-dialogue-ref__actions');
      if (!zone) throw erreur('Actions du dialogue indisponibles.');
      for (const [proposer,label,valeur] of [[p.proposerPlanifier,'PLANIFIER','planifier'],[p.proposerAbonnement,'M’abonner','abonnement'],[p.proposerTransfert,'Utiliser ce navigateur à la place','transfert'],[p.proposerDa,'Faire ma demande','da']]) {
        if (!proposer) continue;
        const b=bouton.cloneNode(false); b.removeAttribute('id'); b.removeAttribute('data-lcdp-dialogue-action');
        if (valeur==='da') {
          b.className='lcdp-dialogue-ref__bouton lcdp-dialogue-ref__bouton--principal lcdp-button--compact lcdp-button--foret';
          b.textContent=label;
          bouton.className='lcdp-dialogue-ref__bouton lcdp-dialogue-ref__bouton--secondaire lcdp-button--compact lcdp-button--neutre';
          bouton.textContent='Fermer';
          zone.prepend(b); actions.unshift([b,valeur]);
        } else {
          b.className='lcdp-dialogue-ref__bouton lcdp-dialogue-ref__bouton--secondaire'; b.textContent=label; zone.append(b); actions.push([b,valeur]);
        }
      }
    }
    return {boite,titre,actions};
  }
  async function afficherDialogue(p, contexte) {
    const {signal,onAffiche} = contexte;
    const slot = document.getElementById('lcdp-lightbox-slot');
    if (!slot || slot.childElementCount) throw erreur('Emplacement du dialogue indisponible.');
    const {boite,titre,actions} = await chargerDialogue(p,signal);
    verifierSignal(signal);
    if (slot.childElementCount) throw erreur('Un autre dialogue est ouvert.');
    const avant = contexte.focus || document.activeElement;
    return new Promise(resolve => {
      let fini=false, etats=[];
      const clore = valeur => {
        if(fini)return; fini=true;
        document.removeEventListener('keydown',clavier,true);
        signal.removeEventListener('abort',annulation);
        boite.remove(); etats.forEach(([e,v])=>{e.inert=v;});
        if(avant?.isConnected)avant.focus({preventScroll:true});
        resolve(valeur);
      };
      const annulation=()=>clore('fermer');
      const clavier=e=>{
        if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();clore('fermer');}
        if(e.key==='Tab'){
          e.preventDefault();
          const i=actions.findIndex(([b])=>b===document.activeElement);
          const suivant=i<0?(e.shiftKey?actions.length-1:0):(i+(e.shiftKey?-1:1)+actions.length)%actions.length;
          actions[suivant][0].focus();
        }
      };
      for(const [b,valeur] of actions)b.addEventListener('click',()=>clore(valeur),{once:true});
      boite.addEventListener('click',e=>{if(e.target===boite)clore('fermer');});
      slot.append(boite);
      onAffiche();
      // Après retrait du masque, neutraliser seulement les éléments hors du dialogue.
      let noeud=slot;
      while(noeud && noeud!==document.body){
        for(const e of noeud.parentElement?.children||[])if(e!==noeud){etats.push([e,e.inert]);e.inert=true;}
        noeud=noeud.parentElement;
      }
      document.addEventListener('keydown',clavier,true);
      signal.addEventListener('abort',annulation,{once:true});
      titre.tabIndex=-1;titre.focus({preventScroll:true});
      if(signal.aborted)annulation();
    });
  }
  let operation=null;
  const routes = Object.freeze({
    abonnement:'/ESPACE-MEMBRE/reserver-membre.html?mode=aboreza',
    dfa:'/ESPACE-MEMBRE/dfa-membre.html?vue=versement',
    'duo-actif':'/ESPACE-MEMBRE/reserver-membre.html?mode=duo-actif',
    'recherche-nouvelle':'/ESPACE-MEMBRE/reserver-membre.html?mode=recherche-enregistree',
    'recherche-modification':'/ESPACE-MEMBRE/reserver-membre.html?mode=recherche-enregistree',
    'ma-cle':'/ESPACE-MEMBRE/lacleduparc.html',
    planifier:'/ESPACE-MEMBRE/reserver-membre.html',
    'planifier-ia':'/ESPACE-MEMBRE/reserver-membre.html?mode=ia',
    'mes-acces':'/ESPACE-MEMBRE/planning-membre.html',
    'mon-compte':'/ESPACE-MEMBRE/mes-informations.html'
  });
  function destinationParDefaut(options) {
    const chemin=routes[options.fonctionnalite];
    if(!chemin)return null;
    const url=new URL(urlSite('membre',chemin),location.href);
    if(options.origine && ['abonnement','dfa','duo-actif','recherche-nouvelle','recherche-modification'].includes(options.fonctionnalite))url.searchParams.set('origine',options.origine);
    if(options.fonctionnalite==='recherche-modification')url.searchParams.set('idalerte',String(options.idalerte));
    return url.href;
  }
  function verifierRouteMetier(destination, fonctionnalite) {
    const u=new URL(destination,location.href), mode=u.searchParams.get('mode');
    const page=u.pathname.split('/').pop();
    let requise=null;
    if(page==='dfa-membre.html')requise='dfa';
    else if(page==='reserver-membre.html' && mode==='aboreza' && u.searchParams.get('vue')==='dfa')requise='commande';
    else if(page==='reserver-membre.html' && mode==='aboreza')requise='abonnement';
    else if(page==='reserver-membre.html' && mode==='recherche-enregistree')requise=u.searchParams.has('idalerte')?'recherche-modification':'recherche-nouvelle';
    else if(page==='reserver-membre.html' && mode==='ia')requise='planifier-ia';
    else if(page==='reserver-membre.html' && mode==='duo-actif')requise='duo-actif';
    else if(page==='lacleduparc.html')requise='ma-cle';
    if(requise && requise!==fonctionnalite)throw erreur('Le contrôle métier ne correspond pas à la destination.');
  }
  function urlNavigation(destination) {
    const u=new URL(destination,location.href);
    const origines=new Set([location.origin]);
    for(const espace of ['membre','public']){try{origines.add(new URL(urlSite(espace,'/'),location.href).origin);}catch{}}
    if(!['https:','http:'].includes(u.protocol)||!origines.has(u.origin)||u.username||u.password)throw erreur('Destination non autorisée.');
    return u.href;
  }
  function liberer(op) {
    clearTimeout(op.timer); op.terminer();
    op.signalExterne?.removeEventListener('abort',op.relayer);
    if(operation===op)operation=null;
  }
  function naviguer(op,destination,remplacer=false) {
    verifierSignal(op.controleur.signal);
    const url=urlNavigation(destination);
    const cible=new URL(url),source=new URL(location.href);
    if(cible.origin===source.origin&&cible.pathname===source.pathname&&cible.search===source.search)throw erreur('La fonctionnalité est déjà ouverte. Utilisez un affichage local.');
    op.phase='navigation';
    // Ne jamais retirer le masque dans un finally immédiatement après location.assign.
    op.timer=setTimeout(()=>{
      if(operation!==op)return;
      op.phase='erreur';
      op.terminer();
      window.alert('La navigation n’a pas abouti. Veuillez réessayer.');
      liberer(op);
    },20000);
    if(remplacer)location.replace(url);else location.assign(url);
  }
  function annuler() {
    if(!operation || operation.phase==='navigation' || operation.phase==='deconnexion')return false;
    operation.controleur.abort(aborter());return true;
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && operation && ['verification','affichage'].includes(operation.phase)){e.preventDefault();e.stopImmediatePropagation();annuler();}},true);
  // En navigation, conserver le masque sur la dernière image du document source.
  // pagehide précède parfois le premier rendu du document de destination.
  // La destruction du document libère ses ressources ; le BFCache les libère au retour.
  window.addEventListener('pagehide',()=>{
    const op=operation;
    if(!op)return;
    if(op.phase==='navigation'){
      clearTimeout(op.timer);
      op.timer=null;
      return;
    }
    op.controleur.abort(aborter());
    liberer(op);
  });
  window.addEventListener('pageshow',e=>{
    if(e.persisted && operation){
      operation.controleur.abort(aborter());
      liberer(operation);
    }
  });
  function attendreAffichage(signal, afficher, contexte, onVisible) {
    return new Promise((resolve,reject)=>{
      let fini=false;
      const achever=(f,v)=>{if(fini)return;fini=true;clearTimeout(timer);signal.removeEventListener('abort',annulation);f(v);};
      const annulation=()=>{rendu.abort(signal.reason||aborter());achever(reject,signal.reason||aborter());};
      const rendu=new AbortController();
      const timer=setTimeout(()=>{const e=erreur('L’affichage de la fonctionnalité n’a pas été confirmé.');rendu.abort(e);achever(reject,e);},20000);
      signal.addEventListener('abort',annulation,{once:true});
      Promise.resolve().then(()=>{verifierSignal(signal);return afficher({...contexte,signal:rendu.signal,onAffiche:()=>{if(!fini){onVisible();achever(resolve,true);}}});})
        .then(r=>{if(r===false || r?.annule===true)achever(resolve,false);},e=>achever(reject,e));
    });
  }
  async function ouvrir(options={}) {
    if(operation)return 'en_cours';
    if(options.signal?.aborted)return 'annule';
    const controleur=new AbortController();
    const signal=controleur.signal;
    // Le dialogue appelant peut porter le spinner officiel jusqu'à onAffiche.
    // Les contrôles et les verrouillages métier restent identiques.
    const op={controleur,phase:'verification',focus:document.activeElement,terminer:options.attenteLocale===true?()=>{}:commencerAttente(),signalExterne:options.signal};
    operation=op;
    op.relayer=()=>{if(op.phase!=='navigation'&&op.phase!=='deconnexion')controleur.abort(aborter());};
    options.signal?.addEventListener('abort',op.relayer,{once:true});
    let afficheNotifie=false;
    const onAffiche=()=>{op.terminer();if(!afficheNotifie){afficheNotifie=true;options.onAffiche?.();}};
    const contexte={signal,onAffiche,focus:op.focus};
    try {
      const resultat=await evaluer(options,signal);
      verifierSignal(signal);
      if(!resultat.refus && typeof options.verificationComplementaire==='function') {
        const blocage=await options.verificationComplementaire(resultat.etat,signal);
        if(blocage)resultat.refus=typeof blocage==='string'?presentation(blocage):blocage;
      }
      if(resultat.refus){
        op.phase='refus';
        const choix=await (resultat.refus.actionsPanier?choisirActionPanier(resultat.refus,contexte):afficherDialogue(resultat.refus,contexte));
        verifierSignal(signal);
        // Une reprise explicite ouvre directement le panier choisi, jamais une seconde boîte récapitulative.
        if(resultat.refus.actionsPanier){
          const suite=suitePanier(resultat.refus,choix);
          if(suite==='stop')return 'bloque';
          if(suite==='annulation_confirmee'){await annulerPanierConfirme(resultat.refus.panierCommande,op);return 'bloque';}
          const destination=options.destination||destinationParDefaut(options);
          if(!destination)throw erreur('La page de commande est indisponible.');
          verifierRouteMetier(destination,options.fonctionnalite);
          const cible=new URL(destination,location.href);
          cible.searchParams.set('actionPanier',choix);
          cible.searchParams.set('panierControle',String(resultat.refus.panierCommande.idpanier));
          op.terminer=commencerAttente('Chargement de votre commande');
          naviguer(op,cible.href);return 'autorise';
        }
        // Le simple bouton Fermer/Échap ne fait strictement rien après retrait du dialogue.
        if(choix==='payer'||choix==='rouvrir'){
          op.terminer=commencerAttente('Chargement de la page');
          const chemin=choix==='rouvrir'?'/ESPACE-MEMBRE/mes-informations.html?mode=rouvrir':'/ESPACE-MEMBRE/paiements-en-attente.html?origine='+encodeURIComponent(options.origine||'mon-compte');
          naviguer(op,urlSite('membre',chemin),true);return 'navigation_sortie';
        }
        if(choix==='transfert' && typeof options.ouvrirTransfert==='function'){
          op.phase='transfert';
          // Le parcours CODA existant reste propriétaire de son affichage et de ses écritures.
          // L'adaptateur doit rester en attente jusqu'à la fermeture du parcours.
          await options.ouvrirTransfert({signal});
          return 'bloque';
        }
        if(choix==='da'){
          const sourceMembre = new URL(urlSite('membre','/'),location.href).origin===location.origin && location.pathname.includes('/ESPACE-MEMBRE/') && document.querySelector('.lcdp-site-page .lcdp-site-main');
          if (sourceMembre) {
            const terminer=commencerAttente('Chargement de la demande de DA');
            liberer(op);
            op.phase='affiche';
            try {
              if (typeof options.ouvrirDa==='function') {
                await options.ouvrirDa(terminer);
              } else {
                if(typeof window.LCDP_ouvrirPremiereDaMembre!=='function') {
                  await new Promise((resolve,reject)=>{
                    const script=document.createElement('script');
                    script.src=urlSite('membre','/ESPACE-MEMBRE/da-membre.js');
                    const timer=setTimeout(()=>{script.remove();reject(erreur('Module DA indisponible.'));},12000);
                    script.onload=()=>{clearTimeout(timer);resolve();};
                    script.onerror=()=>{clearTimeout(timer);script.remove();reject(erreur('Module DA indisponible.'));};
                    document.body.append(script);
                  });
                }
                if(typeof window.LCDP_ouvrirPremiereDaMembre!=='function')throw erreur('Module DA indisponible.');
                await window.LCDP_ouvrirPremiereDaMembre({origine:options.origine,onAffiche:terminer});
              }
              return 'bloque';
            } finally { terminer(); }
          }
          liberer(op);return ouvrir({fonctionnalite:'da',origine:options.origine,destination:urlSite('membre','/ESPACE-MEMBRE/abonnement-membre.html?mode=da')});
        }
        if(choix==='planifier'||choix==='abonnement'){
          // Une nouvelle demande explicite passe par un nouveau contrôle complet.
          liberer(op);return ouvrir({fonctionnalite:choix,origine:options.origine});
        }
        return 'bloque';
      }
      if(options.fonctionnalite==='geolocalisation'){
        op.phase='confirmation';
        const choix=await afficherDialogue({profil:'choix',titre:'Mettre à jour votre autorisation de géolocalisation ?',message:'Cette opération vous déconnectera.',libelleAnnuler:'Annuler',libelleAction:'Modifier',valeurAction:'modifier'},contexte);
        verifierSignal(signal);
        if(choix!=='modifier')return 'annule';
        op.phase='deconnexion';
        op.terminer=commencerAttente('Mise à jour de la géolocalisation');
        const destination=urlNavigation(urlSite('public','/ESPACE-PUBLIC/preparer-acces-parc.html?mode=actualisation'));
        donneesValides(await requete('deconnexion','/deconnexion',signal,{methode:'POST'}),'La déconnexion n’a pas été confirmée. Réessayez.',d=>d?.success===true);
        naviguer(op,destination);return 'autorise';
      }
      if(!resultat.destination && typeof options.afficher==='function'){
        op.phase='affichage';
        const affiche=await attendreAffichage(signal,options.afficher,{etat:resultat.etat,data:resultat.data,signal},onAffiche);
        verifierSignal(signal);
        if(!affiche)return 'annule';
        op.phase='affiche';onAffiche();return 'autorise';
      }
      const destination=resultat.destination||(typeof options.preparerDestination==='function'?await options.preparerDestination({etat:resultat.etat,data:resultat.data,signal}):null)||options.destination||destinationParDefaut(options);
      verifierSignal(signal);
      if(!destination)throw erreur('Aucune destination ni vue à afficher n’est définie.');
      verifierRouteMetier(destination,options.fonctionnalite);
      if(options.fonctionnalite==='recherche-modification' && String(new URL(destination,location.href).searchParams.get('idalerte'))!==String(options.idalerte))throw erreur('La recherche à ouvrir ne correspond pas à la recherche vérifiée.');
      naviguer(op,destination);return 'autorise';
    } catch(e) {
      if(signal.aborted || e?.name==='AbortError')return 'annule';
      if(e?.code==='SESSION_INACTIVE' && options.retourSessionInactive===true){
        if(typeof options.afficherSessionInactive==='function'){
          op.phase='refus';
          await options.afficherSessionInactive(onAffiche);
          op.phase='affiche';
        }
        onAffiche();return 'non_connecte';
      }
      op.phase='erreur';clearTimeout(op.timer);
      console.error('Contrôle d’ouverture LCDP :',e);
      try{await afficherDialogue({profil:'erreur',titre:'Une erreur est survenue',message:e?.message||'Impossible de vérifier les conditions d’ouverture.'},contexte);}
      catch(dialogueErreur){onAffiche();if(!signal.aborted)window.alert(e?.message||'Impossible de vérifier les conditions d’ouverture.');}
      return 'erreur';
    } finally {
      if(op.phase!=='navigation'){
        controleur.abort(aborter());liberer(op);
        if(op.phase!=='affiche' && op.focus?.isConnected && !operation)op.focus.focus({preventScroll:true});
      }
    }
  }
  // Vérification défensive à destination ; aucune navigation et aucun dialogue implicites.
  async function verifier(options={}) {
    const signal=options.signal||new AbortController().signal;
    const resultat=await evaluer(options,signal);
    if(!resultat.refus && typeof options.verificationComplementaire==='function') {
      const blocage=await options.verificationComplementaire(resultat.etat,signal);
      if(blocage)resultat.refus=typeof blocage==='string'?presentation(blocage):blocage;
    }
    return resultat;
  }
  // Déduction des routes historiques : la règle métier reste définie ici.
  function fonctionnaliteDestination(destination){
    const u=new URL(destination,location.href), mode=u.searchParams.get('mode'), page=u.pathname.split('/').pop();
    if(page==='dfa-membre.html')return 'dfa';
    if(page==='reserver-membre.html'){
      if(mode==='aboreza')return u.searchParams.get('vue')==='dfa'?'commande':'abonnement';
      if(mode==='recherche-enregistree')return u.searchParams.has('idalerte')?'recherche-modification':'recherche-nouvelle';
      if(mode==='ia')return 'planifier-ia';
      if(mode==='duo-actif')return 'duo-actif';
      return 'planifier';
    }
    if(page==='lacleduparc.html')return 'ma-cle';
    if(page==='planning-membre.html')return 'mes-acces';
    if(page==='mes-informations.html')return 'mon-compte';
    return 'commande';
  }
  function ouvrirDestination(destination,options={}){
    const url=new URL(destination,location.href);
    const fonctionnalite=options.fonctionnalite||fonctionnaliteDestination(url.href);
    return ouvrir({...options,fonctionnalite,destination:url.href,
      idalerte:options.idalerte??url.searchParams.get('idalerte')});
  }
  // Adaptation des contrôles défensifs des documents déjà chargés.
  // Le voile d'arrivée reste propriétaire de sa fermeture sur autorisation.
  async function afficherInformation(type,onAffiche){
    const c=new AbortController();
    try{return await afficherDialogue(typeof type==='object'?type:presentation(type),
      {signal:c.signal,onAffiche:()=>onAffiche?.(),focus:document.activeElement});}
    finally{c.abort();}
  }
  async function verifierOuverture(options={}){
    if(operation)return 'en_cours';
    const c=new AbortController();
    const terminer=options.attente===true?commencerAttente():()=>{};
    const op={controleur:c,phase:'verification',terminer,focus:document.activeElement};
    operation=op;
    const onAffiche=()=>{terminer();options.onAffiche?.();};
    try{
      const resultat=await verifier({...options,fonctionnalite:options.fonctionnalite||'commande',signal:c.signal});
      if(!resultat.refus)return 'autorise';
      op.phase='refus';
      const choix=await afficherDialogue(resultat.refus,{signal:c.signal,onAffiche,focus:op.focus});
      if(choix!=='payer'&&choix!=='rouvrir')return 'bloque';
      op.terminer=commencerAttente('Chargement de la page');
      const chemin=choix==='rouvrir'?'/ESPACE-MEMBRE/mes-informations.html?mode=rouvrir':'/ESPACE-MEMBRE/paiements-en-attente.html?origine='+encodeURIComponent(options.origine||'mon-compte');
      naviguer(op,urlSite('membre',chemin),true);return 'navigation_sortie';
    }catch(e){
      if(c.signal.aborted||e?.name==='AbortError')return 'annule';
      try{await afficherDialogue({profil:'erreur',titre:'Une erreur est survenue',message:e.message||'Contrôle indisponible.'},{signal:c.signal,onAffiche,focus:op.focus});}
      catch(_e){onAffiche();window.alert(e.message||'Contrôle indisponible.');}
      return 'erreur';
    }finally{if(op.phase!=='navigation'){c.abort();liberer(op);}}
  }
  async function verifierDuoActif(options={}){
    const resultat=await verifier({...options,fonctionnalite:'duo-actif'});
    if(resultat.refus)throw Object.assign(erreur(resultat.refus.message||'Votre compte ne permet pas cette demande DUO ACTIF.'),{...resultat.refus,profil:'information'});
    return resultat.data;
  }
  async function pendantVerification(operation,libelle){
    const terminer=commencerAttente(libelle);
    try{return await operation();}finally{terminer();}
  }
  window.LCDP_controleOuverture=Object.freeze({ouvrir,ouvrirDestination,annuler,verifier,verifierOuverture,afficherInformation,verifierDuoActif,pendantVerification,commencerDestination,situation,lireIndex,controlerPanierCommande,presentation,refusFonctionnalite,refusQuotaRecherche,estPermanent,situationOuvertureDa,refusDuoActif,fonctionnaliteDestination});
})();
