# Penderie

Un dressing à deux : l'une ajoute ses vêtements, l'autre compose, et la tenue se voit portée d'un geste.
En ligne : **https://ple07.github.io/suivi-muscu/penderie/** (bouton « Essayer la démo », mannequin fictif).

## Comment ça marche

- **L'appli** (ce dossier) : HTML, CSS et JavaScript sans compilation, installable sur l'iPhone, utilisable hors ligne.
- **Le stockage** : un dépôt GitHub privé. Photos, vêtements et tenues y arrivent déjà chiffrés (AES-256-GCM) ; la clé reste dans les deux téléphones et dans l'atelier. Effacer une photo réécrit l'historique du dépôt (GitHub peut garder un temps les anciens morceaux, chiffrés et hors de l'historique).
- **L'atelier** (`atelier/`) : un programme qui tourne sur le Mac. Il rend chaque pièce une seule fois sur la photo de base avec FLUX.2 klein 4B (Apache 2.0, 4 bits), puis la découpe en calque : vêtements, chaussures, sac, écharpe, bonnet, lunettes. L'appli empile les calques : n'importe quelle combinaison s'affiche sans attendre, téléphone hors ligne compris. Un rendu infidèle se recommence depuis la fiche du vêtement (« Refaire l'essayage »).

## Règles à garder

- Seule la personne photographiée ajoute, change ou efface sa photo, après avoir confirmé sa majorité et son accord. L'atelier refuse de travailler sans cet accord.
- La photo de base est habillée ; l'atelier refuse les autres.
- Dessous, chaussettes, nuit et bain ne sont jamais rendus sur la photo. Ils ont leur place dans le dressing et dans les tenues, à plat. Une pièce de ce type rangée ailleurs est reconnue et reste à plat.
- Aucune photo ni aucun prénom dans ce dépôt public.

## Mettre en route

1. Créer un jeton GitHub limité au dépôt privé (lien prérempli dans l'appli), l'entrer dans « Créer notre dressing ».
2. Envoyer l'invitation à l'autre téléphone.
3. Sur le Mac : `bash atelier/installer.sh`, puis coller le code d'invitation.

## Composants

Dans le téléphone : onnxruntime-web (MIT) et U²-Net « u2netp » (Apache 2.0) pour le détourage. Dans l'atelier : FLUX.2 klein 4B via mflux (Apache 2.0, MIT), BiRefNet (MIT), Real-ESRGAN (BSD-3), FashionCLIP (MIT) et FASHN Human Parser (licence NVIDIA SegFormer, usage personnel non commercial). Images de la démo générées avec FLUX.2 klein : personne et vêtements fictifs.
