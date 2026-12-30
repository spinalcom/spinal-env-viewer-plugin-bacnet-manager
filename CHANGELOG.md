# Changelog

## 2.5.0

### Recherche par expression régulière
- Bouton « .* » dans tous les champs de recherche de l'assistant et du panneau « Indicator details ». Casse et accents ignorés, en texte comme en regex.
- La regex est essayée champ par champ : « ^ » et « $ » désignent le début et la fin d'un nom. Une expression invalide est signalée et n'affiche aucune ligne.

## 2.4.0

### En-tête
- Le nom de l'organ (et du sous-réseau d'ouverture) passe dans la barre de titre du panneau, ce qui laisse plus de place aux onglets.

### Journal des événements
- Onglet « Alarmes » : alarmes apparues ou disparues et automates perdus ou revenus, notés par l'organ, avec leur durée. Filtre et export CSV. Demande l'organ 3.9.0.

### Accès au service BACnet
- Onglet « Organ », santé : mode de la clé partagée, programmes connectés sans la clé, et moment où elle peut être exigée.

## 2.3.0

### Variables non créées
- Onglet « Automates & points » : les objets que l'automate annonce mais que l'organ n'a pas pu créer sont listés avec leur motif, et signalés dans la liste des automates et à la fin d'une lecture. Demande l'organ 3.8.0.

## 2.2.1

### Onglet Alarmes
- La coche verte n'apparaît que si l'état est confirmé : alarmes supervisées par le profil et automate qui a répondu récemment (15 min, ou trois fois la fréquence la plus rapide de ses alarmes), ou relues depuis moins de 15 min.
- Sinon un avertissement en donne la raison par automate : supervision arrêtée, alarmes non supervisées, valeurs anciennes. Colonne « Supervisées » et repère « état non confirmé » sur les alarmes concernées.

## 2.2.0

### Onglet Alarmes
- Alarmes actives de tous les automates, avec l'heure d'apparition d'après l'historique du Hub (sinon la date du constat). Reconnues par le nom et la valeur des points tout ou rien, même quand l'automate ne lève pas « en alarme » (Status_Flags).
- « Relire sur les automates » : l'organ relit valeur et état de toutes les alarmes, en lecture seule (organ 3.7.0 et service 1.4.0). Les alarmes de synthèse sont masquées quand l'alarme détaillée est affichée. Export CSV.

### Profil type
- CTA Swegon GOLD : bouton « Modèle CTA Swegon GOLD » dans l'éditeur de profil, qui propose une fréquence par point d'après son nom.

### Réseau et versions
- Santé : automates dont le réseau perd les grandes réponses (lus en paquets de 1024 octets), et service BACnet plus ancien que la version attendue par l'organ.
- Commissioning : constats pour les alarmes actives et pour les grandes réponses perdues ; point de contrôle « Aucune alarme active ».

## 2.1.0

### État réel des points
- Fiche d'un point : en alarme, en défaut (avec la raison), forcé localement, hors service, lu sur l'automate à l'ouverture.
- Onglet Points : bouton « État » pour lire tous les points de l'automate, repère sur les lignes concernées, filtre « En anomalie ».
- Commissioning (lecture en direct cochée) : jusqu'à 200 points par automate vérifiés ; anomalies dans les constats, la vue par automate et le rapport imprimé.

### Libellés des états
- Binaires et multi-états affichés et pilotés avec les textes de l'automate (« Confort (2) », « Marche »). Lus par l'organ avec les objets, ou avec l'état du point.

### Commandes temporaires et journal
- Pilotage : durée au choix (sans limite, 15 min à 7 jours) ; l'organ relâche la priorité à la fin. L'échéance est affichée dans les priorités.
- Journal tenu par l'organ (date, utilisateur, valeur, priorité, résultat), commun à tous les postes : onglet Supervision (filtre, échecs seulement, export CSV) et fiche du point. Journal de la session avec un organ ancien.

### Historique et santé
- Seuil de variation de l'historique « Sur changement », par automate (menu ⋯ de l'automate) ou sur une sélection (Supervision, « Plus »).
- Onglet Organ : carte « Santé » (version, mémoire, service BACnet, files d'attente).

### Nettoyage et tests automatiques
- Retirés, car plus rien ne les ouvrait : boutons `resume`, `stop`, `editTimeInterval`, `linkDeviceToBim`, dialogues `modifyTimeIntervalDialog` et `linkToBimAutomateDialog`, composant `discover.vue`.
- GitHub Actions : tests à chaque push et pull request ; `npm test` ne dépend plus du Studio.

### Fiche d'un point : priorités et pilotage des points non commandables
- « Voir les priorités » lit le tableau de priorités de n'importe quel point ; « Piloter quand même » ouvre l'écriture sur une entrée (AI, BI, MI). L'ouverture vaut pour ce point, tant que l'assistant est ouvert.
- Avertissement, repris dans la confirmation, si l'objet n'a pas de priorités : l'écriture remplace directement la valeur et ne peut pas être relâchée.
- Raison du refus affichée en clair (lecture seule, pas de tableau de priorités, hors plage…), avec un organ à jour.

### Règles de supervision : expressions régulières
- Pour chaque règle, le nom du point est filtré par « contient » (textes séparés par des virgules) ou « regex » (casse et accents ignorés). Une expression invalide est signalée sous le champ et bloque l'enregistrement.
- Appliqué par l'organ (à mettre à jour) et par « Règles du site » dans l'éditeur de profil.

### Commissioning : analyse complète (lecture en direct, test d'écriture non intrusif), rapport par automate
- Options de l'analyse : « Lecture en direct » (cochée ; l'organ relit jusqu'à 20 points par automate, types variés) et « Test d'écriture non intrusif » (à cocher, avec confirmation ; jusqu'à 5 points pilotables par automate, valeur actuelle réécrite en P16, relue, relâchée). Un automate à la fois ; test d'écriture sauté pour un automate muet en lecture. Options grisées si l'organ est trop ancien.
- Nouveaux constats : automate sans réponse en lecture directe (critique), lectures directes en échec, réponse lente, écriture refusée, priorité 16 non relâchée (critique, ouvre la fiche du point), test non réalisé. La lecture directe compte dans la communication, un test d'écriture réussi compte comme commande testée.
- Vue « Par automate » : état, points, profil, communication, lecture directe (réussites, temps moyen), écriture, constats, et détail des tests et des valeurs suspectes.
- Rapport imprimé : tableau des automates avec les résultats des tests et une section détaillée par automate.
- Le rapport est enregistré dans l'organ (Hub, attribut `commissioningReport`) et rechargé à l'ouverture de l'assistant, depuis n'importe quel poste.

### Commissioning : analyse plus complète et score explicable
- Nouveaux contrôles : valeurs suspectes (codes de défaut capteur, hors plage min/max déclarée, température improbable), noms de points en double (liaison BIM ambiguë), points analogiques sans unité, adresse partagée par plusieurs automates, supervision sans historique, indicateurs de communication absents, commandes testées sur chaque automate pilotable, points laissés forcés après un test de la session.
- Score : moyenne pondérée de 7 domaines (identification, inventaire, valeurs, profils, supervision, communication, commandes), affichés en barres ; plafonné à 69 tant qu'il reste un constat critique.
- Constats : action conseillée pour chacun, filtres par niveau et recherche, automate cliquable (ouvre l'automate, ou la fiche du point forcé).
- Points de contrôle : seuls ceux en échec sont affichés par défaut (« voir tout »). L'onglet défile en entier.
- Rapport imprimé : conformité par domaine, actions conseillées, cadre de validation (réalisé par / validé par). Export CSV des constats avec l'action.
- Analyse sortie dans `commissioning.js`, testée (`tools/tests/commissioning.test.js`).

### Récupération des points : plus d'échec silencieux
- Onglet en arrière-plan ou navigateur occupé : le Studio ne déclare plus l'organ « sans nouvelles » sur des nouvelles simplement reçues en retard (le délai repart de zéro quand sa propre minuterie a été ralentie).
- « Sans nouvelles » : échec affiché, mais la demande n'est plus retirée du Hub et reste suivie ; si l'organ termine la lecture, l'automate repasse en « objets lus », ses points sont chargés et un message le signale.
- Fin d'un lot de lectures : message récapitulant les échecs et leurs motifs (auparavant visibles seulement dans l'infobulle « échec »).

### Liste des points : valeurs plus lisibles
- Valeurs en bleu clair (Actif en vert, Inactif en gris), unité courte en plus petit (`liters_per_second` → l/s, `parts_per_million` → ppm… ; noms d'unité BACnet avec « _ » reconnus), colonne plus large, fond du tableau opaque au-dessus de la maquette 3D.

### Profil : un seul bouton « Enregistrer », en haut du tableau
- « Enregistrer et démarrer » est retiré : la supervision se démarre depuis l'onglet Supervision (ou lors du partage aux automates identiques).
- « Enregistrer » (ou « Créer et lier le profil ») est placé en haut de la carte Points, avec la progression et les erreurs juste en dessous.

### Onglet « IP surveillées »
- Nouvel onglet, à côté de « Découverte », qui regroupe les IP de découverte sans réponse : filtres (muettes, surveillées, répondent, créées), recherche, dates de première absence et de dernier essai, état.
- La surveillance n'est plus automatique : « surveiller » (par IP ou pour toutes les IP affichées) demande à l'organ une sonde immédiate puis toutes les 5 min ; « arrêter » l'interrompt ; « oublier » et « Retirer les créées » nettoient la liste.
- IP qui répond : pastille sur l'onglet, message, et « préparer sa découverte » (onglet Découverte pré-rempli en unicast).
- La carte de la Découverte et la section du rapport de commissioning n'affichent plus qu'un résumé, avec un lien vers l'onglet ; les constats et le rapport imprimé gardent le détail.

### Commissioning : analyse sans gel, gardée entre onglets, IP sans réponse
- Analyse sur un gros site : plus de gel du navigateur. Les onglets et la liste des automates comptaient les points en relisant toutes les listes (≈ 10 ms à chaque changement, répétés pour chaque automate) ; ils utilisent les décomptes, les points sont indexés, et la supervision / communication sont appliquées par lots (pause maximale mesurée : 260 ms → 81 ms sur 64 automates / 24 000 points).
- L'analyse continue quand on change d'onglet (état gardé par l'assistant) ; message à la fin si l'onglet a été quitté.
- Rapport : section « IP de découverte sans réponse » (IP, réseau, Device ID attendu, depuis, essais, état muette / répond / créé dans Spinal, « oublier »), constats, point de contrôle « Toutes les IP de découverte ont répondu », et dans le rapport imprimé.
- Quand une IP suivie répond : message dans l'assistant (en direct ou à l'ouverture), pastille sur l'onglet Découverte et carte « N IP répondent maintenant » avec « Préparer leur découverte » (mode unicast pré-rempli).
- Cibles : les adresses issues d'une plage ou d'un sous-réseau sont marquées (`range`), l'organ ne les suit pas.

### Détail d'une variable : priorités de pilotage
- Carte « Priorités de pilotage » sur les objets commandables : tableau Priority_Array lu sur l'automate via l'organ (lecture seule), priorité active, priorités masquées, valeur de repli (Relinquish_Default) ; les 16 priorités sur demande.
- Relue automatiquement à l'ouverture et après une écriture ; « relire » à la demande.
- Bouton « relâcher » sur chaque priorité occupée (sauf P6, Minimum On/Off, gérée par l'automate) : confirmation qui annonce la valeur qui s'appliquera ensuite, tableau relu renvoyé par l'organ, commande inscrite au journal de la session.
- Nécessite un organ à jour : un ancien organ refuse la demande sans rien écrire (message « organ trop ancien »).

### Supervision : détail des valeurs de communication
- Colonne « Communication » : état traduit (en ligne, dégradée, hors ligne, arrêtée, en attente) au lieu du code brut publié par l'organ, état du ping, points en échec ou temps de réponse.
- Clic sur l'état : détail par automate (valeur publiée, signification) — dernière réponse, temps de réponse, points lus / en échec, taux de réussite, ping.
- Légende « Correspondance des valeurs de communication » sous le tableau (codes BACnet 1 / 2 / 0 / -1 / -2, ping 1 / 0 / -1).
- Corrigé : l'état « dégradée » (code 2) apparaissait comme inconnu ; la date de dernière réponse était écrasée par les taux de réussite / d'échec (points d'indicateurs désormais reconnus par leur identifiant).

### Automates & points allégé
- En-tête de l'automate sur une ligne : nom, « #id · IP » (description en info-bulle), état « Supervisé / Arrêté » avec ▶/■, menu « ⋯ » (historique, indicateurs BACnet/Ping, redémarrage), bouton « Relire » discret.
- Sous-onglet « Profil (partagé) » à la place du lien vers le profil et de l'icône de partage.
- Tableau : colonne « Groupe » retirée (dans l'info-bulle du nom et la fiche du point), « cmd » devenu une icône, fréquence seule (« 30 s ») avec « Famille » en info-bulle, icône historique au survol.
- Réglage groupé des fréquences retiré de la barre d'outils (il reste dans l'onglet Profil) ; pied de tableau seulement quand un filtre masque des points ; seul un échec de lecture reste affiché en permanence.
- Liste des automates : « tout lire » et « lire les non chargés » dans un menu « ⋯ » au survol du réseau.

### Page de découverte plus claire
- Volet de gauche en trois étapes (Réseau, Méthode, Lancer) ; le bouton « Découvrir » reste visible en bas, avec la raison s'il est grisé.
- Import Excel et glisser-déposer uniquement sous « Liste d'adresses » ; l'explication des colonnes passe dans une info-bulle.
- Résumé cliquable au-dessus des résultats : « Tous / Nouveaux / Déjà dans Spinal » (remplace la case « Masquer »).
- Constructeur en clair pour les fabricants courants (« Siemens (7) »), « #id » sinon ; recherche aussi sur le constructeur.
- Tri en cliquant sur les en-têtes (Device ID, Nom, Adresse dans l'ordre numérique, Constructeur).
- Derniers réglages (méthode, cibles, options du client) retenus par réseau dans le navigateur et repris à la sélection du réseau.

### Profil partagé entre automates identiques, règles de supervision du site
- **Automates identiques** (mêmes objets, mêmes noms, d'après la signature posée par l'organ) : carte dans l'éditeur de profil.
  - « Appliquer ce profil à ces automates… » : liste à cocher (« déjà lié », « remplace … »), démarrage de la supervision en option. Les automates sont liés au même profil : un réglage s'applique à tous.
  - Après l'enregistrement d'un profil : bouton « Appliquer aux N automate(s) identique(s)… ».
  - Case « Modèle pour les automates identiques » : l'organ lie ce profil aux automates identiques qu'il lira plus tard.
- **Règles de supervision du site** (onglet Organ) : nom contenant des textes, type de points, fréquence ; ordre modifiable ; règles proposées pour démarrer. L'organ les applique aux nouveaux points des profils automatiques.
- Éditeur de profil : bouton « Règles du site », qui donne aux points sélectionnés (ou affichés) la fréquence des règles, à vérifier puis enregistrer.
- Même logique des règles côté Studio et organ (`supervisionRules.js` / `supervisionRules.ts`), tests dans les deux.


### Automates & points : supervision et profil de l'automate sur place
- Bandeau de supervision sous le nom de l'automate :
  - état, ▶ / ■, historique (menu : appliqué tout de suite si l'automate a déjà été supervisé, sinon au démarrage ; « Redémarrer » pendant la supervision) ;
  - indicateurs BACnet et Ping, et lien vers son profil.
  - Sans profil : « aucun profil · créer ».
- Sous-onglets « Points » et « Profil ». « Profil » affiche l'éditeur de profil sur place, au lieu du tiroir. Après l'enregistrement : « Voir les points » ou « Modifier à nouveau ». Le bouton « Profil » de l'en-tête est retiré.
- Liste des automates : un point de couleur indique la supervision (vert : en cours, gris : arrêtée, cercle orange : aucun profil).
- L'onglet Supervision reste la vue d'ensemble de tous les automates. Son menu ⋯ ouvre toujours l'éditeur en tiroir.
- Historique et indicateurs : libellés communs dans `prefs.js` (`timeSeriesShort`, `INDICATORS`).

### Interface allégée et plus fluide
- Supervision :
  - Les cinq cartes de chiffres et la liste « Tous / Supervisés… » sont remplacées par une ligne de filtres-compteurs cliquables. Les filtres à 0 sont masqués.
  - Les actions groupées n'apparaissent qu'avec des automates cochés : Démarrer, Arrêter, et « Plus » (Redémarrer, historique, indicateurs).
  - « Tout démarrer » n'apparaît que s'il y a des automates à démarrer. Son menu ▾ choisit l'historique.
  - Par ligne : ▶ ou ■ selon l'état, plus un menu ⋯ (profil, redémarrer, historique des indicateurs, historique). L'historique s'affiche en texte à côté de l'état.
  - La colonne Réseau n'apparaît qu'avec plusieurs réseaux. Le journal des commandes n'apparaît qu'une fois une commande envoyée.
- Automates & points :
  - « Types à récupérer » passe dans le menu ▾ de « Récupérer les variables ».
  - Le profil partagé est signalé par une icône avec une info-bulle, au lieu d'une ligne d'alerte. L'export CSV devient une icône.
  - La fréquence de chaque point s'affiche en texte et devient une liste au survol.
  - « Profil » n'apparaît qu'une fois les objets lus.
- Commissioning : les boutons d'export n'apparaissent qu'une fois le rapport fait.
- Fluidité de la table des points :
  - Elle est dans son propre composant (`PointTable.vue`) : le défilement ne redessine plus tout l'onglet.
  - Les lignes sont dessinées par paquets de 10, donc la plupart des crans de molette ne redessinent rien.
  - Mesure sur 2 100 points : 4 à 10 ms par cran de molette en moyenne, contre 37 ms avant.
- Nouveau composant `BxaMenu.vue` : menu déroulant en position fixe (jamais coupé par un tableau qui défile), fermé par Échap ou un clic à côté.

### Découverte broadcast sur toutes les interfaces
- « Adresse de broadcast » est vide par défaut : le Who-Is part sur toutes les interfaces réseau de la machine de l'organ (spinal-bacnet-service récent). Une interface ou une adresse saisie limite la découverte à celle-ci.

### Ouverture depuis un sous-réseau, réseaux repliables
- Ouvert depuis un sous-réseau, l'assistant n'affiche que lui et ses automates, dans tous les onglets (son nom est rappelé à côté de l'organ). Ouvert depuis l'organ, il affiche tous les réseaux, comme avant.
- Dans ce cas, la découverte crée les automates dans ce sous-réseau (nom non modifiable) ; un automate déjà présent dans un autre réseau de l'organ reste signalé « déjà dans … ».
- Automates & points : un clic sur le nom d'un réseau replie ou déplie ses automates. L'état est retenu d'une ouverture à l'autre ; une recherche affiche toujours les automates trouvés.
- Test : `tools/tests/networkScope.test.js`.

### Supervision : indicateurs activés automate par automate
- Nouvelle colonne « Indicateurs » : deux boutons par automate, « BACnet » (statut de communication, taux de réussite, temps de réponse, dernier échange) et « Ping » (joignabilité et temps de réponse ICMP). Un clic active ou désactive ; l'organ applique le changement sans redémarrer.
- Action groupée « Indicateurs » dans la barre de sélection : activer ou désactiver une famille d'indicateurs sur les automates sélectionnés.
- Le réglage est porté par le modèle de supervision de l'automate (`communicationIndicators`, `pingIndicators`) : il faut avoir démarré sa supervision au moins une fois. Il remplace les variables `ADD_BACNET_INDICATORS` et `ADD_PING_INDICATORS` du `.env` de l'organ.

### Fiche d'un point : historique du Hub
- La courbe de la fiche d'un point (clic sur une ligne de « Automates & points ») ne montrait que les changements de valeur reçus depuis l'ouverture de l'assistant : une variable stable n'y affichait rien, alors que l'organ enregistre bien son historique. Elle lit maintenant les séries temporelles du Hub sur les dernières 24 h (`spinal-model-timeseries`, `hub.loadHistory`), complétées par les valeurs reçues ensuite, avec le nombre de valeurs, l'heure de la dernière, un bouton « actualiser » et une explication quand rien n'est enregistré.
- Courbe lisible : tracé en paliers jusqu'à maintenant (une valeur constante s'affiche en ligne au milieu au lieu de se confondre avec le bord du cadre), bornes min/max, heure de début, curseur au survol avec l'heure et la valeur.
- Bouton « historique » (icône courbe) sur chaque ligne de « Automates & points » et bouton « Ouvrir l'historique complet » dans la fiche : ouvrent la variable dans le panneau « Endpoint Chart viewer » (`spinal-env-viewer-plugin-endpoint_chart_viewer`, panneau `endpoint_chart_viewer`) avec ses périodes 1 h / 24 h / 7 j / personnalisée. Message d'erreur si le panneau n'est pas installé.
- Dépendance : `spinal-model-timeseries` (déjà présent dans le viewer, 1.0.20).

### Lancer la supervision en moins de clics
- Supervision : bouton **« Tout démarrer (N) »** : démarre en un clic tous les automates affichés qui ont un profil et ne sont pas supervisés, avec l'historique choisi dans la barre. Plus besoin de tout sélectionner.
- « Démarrer » et « Redémarrer » appliquent directement l'historique choisi : « Appliquer » ne sert plus qu'à changer l'historique sans démarrer.
- L'historique choisi et le dernier onglet utilisé sont retenus d'une ouverture à l'autre (`localStorage`, `prefs.js`) : l'assistant rouvre par exemple directement l'onglet Supervision.

### Créer un profil en moins de clics
- L'éditeur de profil s'ouvre aussi depuis l'onglet Supervision : bouton profil sur chaque ligne, et « aucun profil · créer » sur les automates sans profil.
- **« Créer, lier et démarrer »** (ou « Enregistrer et démarrer ») : enregistre le profil, le lie à l'automate et démarre la supervision avec l'historique retenu, en un clic. « Enregistrer » seul reste disponible.
- Sans sélection, les fréquences (1 min, 5 min, COV, Non supervisé, Autre…, personnalisé) s'appliquent à tous les points affichés : filtrer par type (ex. « Entrées ») puis cliquer « 1 min » suffit.

### Supervision : historique « Sur changement »
- Choisir « Sur changement » (action groupée ou liste d'un automate) affichait toujours « Tout enregistrer » et l'organ enregistrait toutes les valeurs : `saveTimeSeries` est créé booléen par `SpinalListenerModel`, et y écrire `"onChange"` le convertissait en `true`. L'attribut est maintenant remplacé quand le type change (`setListenerTimeSeries`, `js/timeSeriesModes.js`). Même correction dans l'ancien panneau de supervision (`devicemonitor.vue`).
- Test : `tools/tests/timeSeriesModes.test.js` (vrais modèles spinal-core).

### Maintenance
- `store.js` découpé : types BACnet (`bacnetTypes.js`), cibles de découverte et import Excel (`targets.js`), formatage et export CSV (`format.js`). `store.js` les réexporte : aucun changement pour les composants.
- Tests du plugin : `npm test` (15 tests sur les profils, cibles, import Excel, formatage). Les modules ES sont regroupés avec l'esbuild de `tools/panel-preview` (`npm install` une fois dans ce dossier).
- Nom du fichier compilé : le build du viewer utilise `--no-content-hash`, le nom du plugin compilé ne change donc jamais et les navigateurs gardent l'ancienne version (Ctrl+Shift+R nécessaire). Le retrait de l'option est bloqué : sans le cache de Parcel, le build échoue sur `node_modules/spinal-env-viewer-plugin-control-endpoint/src/vue/dialogs/linkControlPointDialog.vue` (paquet tiers installé le 3 décembre). À corriger dans ce paquet avant de retirer l'option ; d'ici là, ne pas vider `.parcel-cache`.

### Automates & points : chargement des points
- Indicateur de chargement avec progression (« 900 / 2011 points ») à l'ouverture d'un automate dont les points ne sont pas encore chargés.
- Les points sont lus par lots de 100 et le navigateur reprend la main entre deux lots : la page ne gèle plus pendant le chargement.
- Un même automate n'est plus chargé deux fois en parallèle.
- Table des points : colonnes « Tendance » et « Mise à jour » retirées ; la valeur suit en temps réel les changements reçus du Hub (elle clignote quand elle change).
- Types d'objets à lire : liste déroulante à choix multiples « Types à récupérer » (AI, AO, AV…) au lieu des cases à cocher.
- Bouton « Lire les objets » renommé « Récupérer les variables » (et libellés associés dans les autres onglets).
- Retrait du sélecteur de mode et du bouton « Tout lire » en haut de la liste des automates (le lien « tout lire » par réseau et « N non chargé(s) » restent).

### Éditeur de profil : plus de famille, table rapide, actions groupées
- La fréquence par famille disparaît de l'éditeur, en création comme en modification. Un profil qui en avait est repris point par point (fréquence réelle de chaque point, avec un avertissement), puis enregistré sans famille.
- Table des points de l'éditeur **virtualisée** : seules les lignes visibles sont dessinées (une trentaine, quel que soit le nombre de points, testé avec 2 110).
- **Sélection** séparée de la supervision :
  - case par ligne, clic sur la ligne, Maj + clic pour une plage ;
  - case d'en-tête pour tous les points affichés ;
  - filtre « Sélectionnés ».
- **Actions groupées** sur la sélection : 1 min, 5 min, COV, Non supervisé, « Autre… » (10 s, 30 s, 15 min, 1 h), et **intervalle personnalisé** (valeur + s / min / h).
- Les intervalles personnalisés s'affichent « 45 s (personnalisé) » dans l'éditeur et dans la colonne Supervision. `intervalLabel` gère les heures ; nouvelle fonction `intervalOptions`.
- Table « Automates & points » virtualisée elle aussi (lignes de hauteur fixe, description sur la même ligne). Avec 2 110 points, 25 lignes dans la page au lieu de 2 110 (621 éléments au lieu de 37 000), et clics, filtre et défilement en moins de 40 ms. L'affichage progressif par tranches est retiré.

### Création de profil sans notion de famille
- Un profil créé dans l'éditeur n'a plus de fréquence par famille :
  - aucun point n'est coché au départ ;
  - chaque point coché prend la fréquence choisie à côté de « cocher les affichés » (1 min par défaut, COV possible) ;
  - chaque point peut ensuite être réglé un par un.
- Le profil est enregistré avec des familles toutes « non supervisé », et chaque point avec un réglage explicite (`intervalOverride`). Les objets que l'organ ajoute plus tard ne sont donc pas supervisés.
- Pour ces profils, l'option « Famille » n'apparaît ni dans l'éditeur ni dans la colonne Supervision de la table des points (`usesFamilies`). L'organ crée désormais lui aussi ses profils automatiques sans famille. Seuls les anciens profils, ou ceux créés avec `BACNET_AUTO_PROFILE_INTERVALS`, gardent des fréquences par famille.
- Le filtre de l'éditeur s'appelle désormais « Tous les types ».

### Réactivité de « Automates & points » et de l'éditeur de profil
- Clics plus rapides sur les gros automates (mesuré sur 610 points) :
  - chaque ligne de la table des points et de l'éditeur de profil est un composant (`PointRow`, `ProfileRow`) : une valeur ou un réglage ne redessine que sa ligne ;
  - la liste des fréquences n'a qu'une option tant qu'on ne la survole pas (des milliers d'options en moins) ;
  - l'icône de fin de ligne n'est plus un composant ;
  - la table s'affiche par tranches : les 60 premières lignes tout de suite, la suite image par image.
- Valeurs en temps réel : au plus 30 valeurs clignotent par seconde. Des centaines d'animations simultanées faisaient repeindre toute la table en continu.
- Réglage de fréquence dans la table : affiché tout de suite, puis écrit dans le profil. Seule la liste concernée est bloquée pendant l'écriture, et le profil n'est plus relu en entier après chaque réglage.
- `profileWriter` :
  - structure de supervision gardée en cache par profil, invalidée quand l'organ (ou un autre poste) modifie le profil ;
  - écritures sur un même profil exécutées l'une après l'autre, ce qui évite de créer deux fois le même intervalle lors de réglages rapides.

### « Automates & points » : automates non chargés, éditeur de profil
- **Automate non chargé** (aucun objet lu dans le graphe) : étiquette « non chargé » dans la liste, compteur par réseau (un clic lance la lecture de ces automates), et encart explicatif avec un bouton « Lire les objets » à la place de la table vide. Le nombre d'objets est compté sans charger les points (`hub.countPoints`).
- **Éditeur de profil** (bouton « Profil ») :
  - choix du profil : nouveau (nom proposé), ou un profil existant (liste des profils, avec mention lié / automatique / partagé) ;
  - fréquence par famille, pour les profils automatiques ;
  - liste des points : case « supervisé » et fréquence pour chaque point (Famille, Non supervisé, COV, 10 s … 1 h), avec filtres (texte, famille, supervisés ou non) et actions sur les points affichés (cocher, décocher, fréquence).
- **Enregistrement** : crée le profil ou modifie le profil choisi, puis **le lie à l'automate s'il ne l'est pas déjà** (le profil lié est remplacé, avec un avertissement). Un objet absent du profil y est ajouté. Avertissement si le profil est partagé avec d'autres automates. Option « Démarrer la supervision ensuite ».
- Les points non cochés restent dans le profil pour la liaison BIM, mais ne sont pas lus. Dans un profil automatique, chaque choix est mémorisé (`intervalOverride`) et conservé par l'organ ; les objets découverts plus tard suivent la fréquence de leur famille.

### Fréquence de supervision par point
- « Automates & points » : nouvelle colonne **Supervision** dans la table des points. Pour chaque point, on choisit l'intervalle de sa famille (profil automatique), « Non supervisé », « COV (sur changement) », 10 s, 30 s, 1 min, 5 min, 15 min ou 1 h. Le réglage est écrit dans le profil lié, et l'organ relance la supervision de l'automate avec ce profil.
- Une liste dans la barre d'outils applique un réglage à tous les points affichés, filtre compris.
- Avertissement quand le profil, fait à la main, est partagé par plusieurs automates. Lien « générer le profil » quand l'automate n'a pas de profil.
- Correctif : le Studio pouvait créer un second contexte « deviceProfileContext » quand l'organ avait créé le premier après l'ouverture du Studio. Les intervalles et profils créés là n'étaient pas vus par la supervision. Le contexte est désormais retrouvé à partir du profil, ou en cherchant directement dans le graphe.

### Profil automatique
- Le bouton **Profil** (Automates & points) ouvre le tiroir de profil.
  - Si l'automate a un profil automatique (créé et tenu à jour par l'organ à chaque lecture des objets), on y modifie les intervalles par famille. Les objets sont déplacés et la supervision en cours en tient compte.
  - Sinon, le tiroir génère un profil comme avant. Ce profil porte désormais les marqueurs du profil automatique, et l'organ le tiendra donc à jour.
- Un profil lié à la main est signalé comme tel et n'est jamais modifié automatiquement.
- Nouvelle étape affichée pendant les lectures : « met à jour le profil de l'automate ».

### Génération automatique d'un profil
- Nouveau bouton **Générer un profil** dans « Automates & points ». Il crée un profil de supervision à partir d'un automate déjà découvert et de tous ses objets lus. Le profil est créé dans le contexte `deviceProfileContext`, avec la structure lue par l'organ et par le plugin « device profile » : BacnetValues, puis groupes, puis items (`IDX` = instance − 1), et Supervision → Measures → intervalles.
- Un intervalle de supervision se choisit par famille : entrées (1 min par défaut), sorties (1 min), valeurs (5 min) et autres (non supervisé par défaut). Les objets non supervisés restent dans le profil, rattachés à « Not Monitored ».
- Options : lier le profil à l'automate (via `LinkBmsDeviceService`, comme « Link to profile », en remplaçant le profil déjà lié) et démarrer la supervision.
- Les types d'objets non gérés par les profils, comme l'objet Device, sont ignorés et leur nombre est signalé. Le type BitString est nommé `bitstringValue`, ce qui permet à l'organ de le reconnaître.

### Lecture des objets en lot
- Avec un organ récent (`bacnetFeatures` contient `objectReadQueue`), « tout lire » dépose toutes les demandes d'un coup, par paquets de 10. L'organ les traite en parallèle et la lecture continue même si le Studio est fermé.
- Avec un ancien organ, les demandes partent une par une, comme avant.
- Nouveau bouton **Tout lire (tous réseaux)**. Choix du mode :
  - « Nouveaux et modifiés » (recommandé : comparaison de `Database_Revision`) ;
  - « Sans points uniquement » ;
  - « Tous (forcer) ».
  Le bouton « Lire les objets » d'un automate force toujours la relecture.
- **Synthèse du lot** : progression X/Y, en cours, en file, lus, ignorés, échecs. Les échecs du lot ne s'affichent plus un par un en notification, et le bouton **Relancer les échecs** les relance.
- À l'ouverture du panneau, l'assistant reprend le suivi des lectures encore en cours dans l'organ.
- Surveillance : avec un organ récent, une lecture n'est abandonnée qu'après 2 min 30 sans battement de cœur, et une longue file d'attente n'est donc plus prise pour une panne. Avec un ancien organ, les règles précédentes s'appliquent.

### Assistant d'intégration sans toolkit
- L'assistant n'utilise plus `spinal-bacnet-toolkit` : plus de serveur HTTP, de jeton ni d'URL à saisir. Tout passe par le Hub et l'organ (`SpinalDiscoverModel`, `SpinalBacnetValueModel`, `SpinalListenerModel`, `SpinalPilotModel`).
- **Découverte** : broadcast ou liste d'adresses (IP[:port] [deviceId], plages `a.b.c.10-40`, sous-réseaux `/24`, `bbmd`, copier-coller Excel), signalement des automates déjà dans le graphe, création directe dans un réseau nouveau ou existant.
- **Import Excel** des cibles de découverte (bouton ou glisser-déposer sur le champ « Cibles ») : fichier `.xlsx` avec les colonnes « Address » et « Device ID », plus « Port » et « Process/Mode » (`bbmd`) en option ; toutes les feuilles sont lues, casse, espaces et accents des en-têtes ignorés.
- **Automates & points** : automates du graphe par réseau, endpoints avec valeurs en temps réel et mini-tendance, « Lire les objets » (par automate ou par réseau, mis en file), export CSV.
- **Lire les objets** : affiche l'étape réelle de l'organ (prise en charge, liste des objets, détail, création dans le graphe) et l'avancement. La lecture n'attend plus indéfiniment : elle est abandonnée avec un message explicite si l'organ ne prend pas la demande en charge (3 min) ou ne donne plus de nouvelles (5 min). La demande est retirée du graphe à la fin, et la raison d'un échec reste affichée sous l'automate.
- **Pilotage** dans le tiroir d'un point : valeur + priorité BACnet, résultat renvoyé par l'organ, journal de session.
- **Supervision** : profil, état du listener, historisation, démarrage / arrêt / redémarrage en masse, indicateurs de communication publiés par l'organ.
- **Commissioning** : rapport calculé depuis le graphe (score, points de contrôle, constats), exports CSV et version imprimable.
- **Organ** : attributs du modèle, réseaux, redémarrage à distance.
- Supprimés : `src/js/toolkitClient.js`, l'onglet « Alarmes & outils », le bouton « import from assistant » du template unicast et le pré-remplissage `prefillIps` du panneau de découverte.
- Banc de prévisualisation : `tools/panel-preview` remplace `hub.js` par un faux Hub (`mock-hub.js`) et le service Excel par `mock-excel.js`.

## 2.1.0 — 2026-12-15

### Nouveautés
- Bouton contextuel **« Assistant d'intégration BACnet »**, sur l'organ BACnet et sur les réseaux BMS. Il ouvre un panneau natif (Vue / vue-material, thème sombre) avec six onglets : Découverte, Points, Supervision, Alarmes & outils, Commissioning, Réseau.
- Tiroir de détail d'un point : valeur, tendance, pilotage avec priorité, relecture, Priority_Array, relâchement.
- Connexion automatique à l'adresse publiée par l'organ. Le jeton est saisi une fois et gardé dans le navigateur.
- **« Créer dans Spinal »** : ouvre le panneau de découverte existant, pré-rempli (adresse + deviceId) avec les automates validés.
- Panneau de découverte existant : bandeau d'accès à l'assistant. Template unicast : bouton « import from assistant ».
