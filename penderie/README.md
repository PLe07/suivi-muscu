# Penderie

Un dressing à deux : l'une ajoute ses vêtements, l'autre compose, et la tenue se voit portée d'un geste.
En ligne : **https://ple07.github.io/suivi-muscu/penderie/** (bouton « Essayer la démo », mannequin fictif).

Aucun ordinateur à laisser allumé, aucun abonnement : tout tient dans l'offre gratuite de Cloudflare.

## Comment ça marche

| Où | Quoi |
|---|---|
| L'appli (ce dossier) | HTML, CSS et JavaScript sans compilation, installable sur l'iPhone, utilisable hors ligne. |
| Le coffre (`serveur/`) | Un Worker Cloudflare et son objet durable SQLite (créé tout seul à l'installation). Photos, vêtements et tenues y arrivent déjà chiffrés (AES-256-GCM) ; la clé ne quitte pas les deux téléphones. |
| L'essayage | Le téléphone recadre la photo et la pièce (moins de 512 px), le Worker les passe à FLUX.2 klein 4B (Workers AI) et rend l'image. Rien n'est écrit là-bas. |
| La découpe (`js/moteur.js`) | Dans le téléphone : chaque rendu devient un calque. L'appli les empile, donc toute combinaison s'affiche sans attendre, hors ligne compris. |

Chaque photo de vêtement devient aussi une photo de catalogue : le Worker la décrit (Gemma), puis FLUX.2 klein la redessine seule, défroissée, sur fond blanc. L'originale reste gardée, se remontre d'un geste. L'essayage part de la photo de catalogue : sur une photo froissée, le moteur prend une capuche pour un col. Une version dont la couleur s'éloigne de la vraie est jetée. Une photo d'étiquette remplit la marque, la référence et le prix ; un lien de boutique (`js/boutique.js`) apporte en plus la photo officielle, quand le site accepte d'être lu.

Une pièce se calcule une fois, sur le téléphone qui a l'appli ouverte (`js/essayeur.js`) ; l'autre reçoit le résultat. Offre gratuite : 10 000 neurones par jour, soit une cinquantaine d'essayages, ou environ 25 pièces avec leur photo de catalogue. Au-delà, la file reprend le lendemain, sans facture. Un rendu infidèle se recommence depuis la fiche (« Refaire l'essayage »).

## Règles à garder

- Seule la personne photographiée ajoute, change ou efface sa photo, après avoir confirmé sa majorité et son accord. Sans cet accord, rien n'est calculé.
- La photo de base est habillée ; les autres sont refusées.
- Dessous, chaussettes, nuit et bain ne sont jamais rendus sur la photo. Ils ont leur place dans le dressing et dans les tenues, à plat. Le serveur vérifie chaque pièce avant de la rendre : mal rangée, elle reste à plat.
- Un dessous ou un maillot porté par quelqu'un sur la photo n'est jamais redessiné : le serveur refuse, l'appli demande une photo à plat.
- Aucune photo ni aucun prénom dans ce dépôt public.

## Mettre en route

1. Ouvrir un compte Cloudflare gratuit.
2. [Installer le coffre](https://deploy.workers.cloudflare.com/?url=https://github.com/PLe07/suivi-muscu/tree/main/penderie/serveur), puis copier son adresse en `.workers.dev`.
3. Dans l'appli : « Créer notre dressing », coller l'adresse, envoyer l'invitation à l'autre téléphone.

Le premier téléphone qui se présente devient propriétaire du coffre ; ensuite, sans le code, rien ne répond.

## Composants

Dans le téléphone : onnxruntime-web (MIT), U²-Net « u2netp » (Apache 2.0) pour le détourage hors ligne, FASHN Human Parser (licence NVIDIA SegFormer, usage personnel non commercial). En ligne : FLUX.2 klein 4B, Gemma 4 pour reconnaître les vêtements, Cloudflare Images pour le détourage. Images de la démo générées avec FLUX.2 klein : personne et vêtements fictifs.
