# WindTech — site

Site vitrine et assistant IA. Astro, thème clair/sombre, déployé sur Vercel.

## Démarrer

```bash
npm install
cp .env.example .env    # puis remplir AI_API_KEY
npm run dev             # http://localhost:4321
```

Le site fonctionne sans `.env`. Seule la page assistant affichera alors un
message expliquant qu'elle n'est pas configurée.

## Mettre en ligne

```bash
npx vercel --prod
```

Une commande, depuis ce dossier. **Pas besoin de GitHub.** À la première
exécution, Vercel pose trois questions (compte, nom du projet, dossier) et
détecte Astro tout seul.

Ensuite, dans le tableau de bord Vercel → *Settings → Environment Variables* :

| Variable | Obligatoire | Valeur |
|---|---|---|
| `AI_PROVIDER` | oui | `openrouter`, `gemini`, `openai` ou `anthropic` |
| `AI_API_KEY` | oui | la clé du fournisseur choisi |
| `AI_MODEL` | non | forcer un modèle précis |
| `SITE_URL` | non | attribution OpenRouter uniquement |
| `RESEND_API_KEY` | non | pour recevoir les demandes par courriel |
| `LEAD_EMAIL_TO` | non | votre adresse de réception |

Redéployer après ajout : `npx vercel --prod`.

### Où prendre une clé

- **OpenRouter** — https://openrouter.ai/keys — une seule clé donne accès à des
  centaines de modèles de tous les fournisseurs, dont des modèles gratuits, sans
  carte bancaire. Les clés commencent par `sk-or-v1-`.
- **Gemini** — https://aistudio.google.com/apikey — palier gratuit, sans carte.
- **OpenAI** — https://platform.openai.com/api-keys — paiement dès le premier appel.
- **Anthropic** — https://console.anthropic.com/settings/keys — idem.

Changer de fournisseur ne demande aucune modification de code : deux variables
suffisent.

### Choix du modèle avec OpenRouter

Par défaut, `AI_MODEL` vide fait viser `openrouter/free` : le routeur choisit
lui-même un modèle gratuit disponible. C'est volontaire — la liste des modèles
gratuits change régulièrement, et viser un modèle nommé expose à le voir
disparaître sans préavis.

Pour fixer un modèle précis, renseigner son identifiant complet, par exemple
`openai/gpt-4o-mini` ou `google/gemini-2.0-flash`.

**Limite à connaître** : les modèles gratuits d'OpenRouter sont plafonnés à
environ 20 requêtes par minute et quelques dizaines par jour tant qu'aucun
crédit n'est ajouté au compte. Pour un site vitrine à faible trafic, c'est
suffisant. Si l'assistant est réellement utilisé, ce plafond sera atteint : il
faudra alors créditer le compte ou basculer sur un modèle payant, ce qui se fait
en changeant `AI_MODEL`. L'endpoint renvoie déjà un message clair au visiteur
quand le quota est atteint.

## L'assistant dit qu'il n'est pas configuré

Ouvrir **`/api/diagnostic`** dans le navigateur. Cet endpoint indique ce que le
serveur voit réellement : présence de la clé, sa longueur, son préfixe de
format, et la cause probable si quelque chose cloche. Il ne renvoie jamais la
valeur de la clé.

Les causes, par fréquence décroissante :

1. **Le serveur n'a pas été relancé.** Le fichier `.env` est lu au démarrage.
   Arrêter avec Ctrl+C et refaire `npm run dev`.
2. **Le fichier s'appelle `.env.txt`.** Sous Windows, l'Explorateur masque les
   extensions et le Bloc-notes en ajoute une. Vérifier avec `dir /a` dans une
   invite de commandes : le nom doit être exactement `.env`.
3. **Le fichier n'est pas à la racine**, à côté de `package.json`.
4. **Le nom de la variable est faux** : c'est `AI_API_KEY`, pas `API_KEY`.
5. **Des guillemets entourent la valeur.** Écrire `AI_API_KEY=sk-or-v1-...`
   sans guillemets.
6. **La configuration a été faite sur Vercel mais on teste en local**, ou
   l'inverse. Les deux environnements sont indépendants.

## Modifier le contenu

**Un concept** : éditer un fichier de `src/content/concepts/`. Le format est
vérifié à la compilation — une clé manquante arrête le build avec un message
précis. Le concept apparaît alors automatiquement au catalogue, dans le
sélecteur du formulaire, dans le sitemap, dans les données structurées et dans
les connaissances de l'assistant IA.

**Coordonnées, numéro WhatsApp, menu** : `src/data/site.ts`, un seul endroit.

**Couleurs, thèmes** : le bloc en haut de `src/styles/global.css`. Les valeurs
sous `:root` gouvernent le thème clair, celles sous `.dark` le thème sombre.
Aucun composant n'écrit de variante `dark:` — tout passe par ces tokens.

## Structure

```
src/
├── data/site.ts              Coordonnées, navigation
├── content/concepts/*.md     Les 10 concepts, un fichier chacun
├── styles/global.css         Tokens clair/sombre, composants, animations
├── layouts/Base.astro        <head>, métadonnées, anti-scintillement
├── components/               Logo, Entete, PiedDePage, BasculeTheme, CarteConcept…
├── lib/
│   ├── env.ts                Lecture d'environnement, tous contextes
│   └── ai/fournisseurs.ts    Gemini, OpenAI et Anthropic derrière une interface
└── pages/
    ├── index, concepts/, assistant, contact, equipe, processus, mentions-legales
    └── api/
        ├── chat.ts           Assistant. Détient la clé, côté serveur uniquement.
        └── lead.ts           Réception des demandes de contact.
```

## Points de conception à connaître

**La clé API ne touche jamais le navigateur.** Les pages sont pré-générées en
HTML statique, mais `src/pages/api/*` déclare `prerender = false` et s'exécute
côté serveur. C'est la seule façon de tenir une clé secrète sur un site public.

**Le thème clair est le défaut.** Le sombre ne s'active que sur choix explicite
du visiteur, mémorisé. Un script court et en ligne dans le `<head>` applique ce
choix avant le premier rendu, ce qui évite l'éclair blanc au chargement.

**Les animations d'apparition ne coûtent aucun JavaScript** : elles utilisent
les animations pilotées par le défilement. Les navigateurs qui ne les gèrent pas
affichent le contenu normalement, sans décalage de mise en page.
`prefers-reduced-motion` est respecté partout.

**Le formulaire ne perd jamais une demande.** Il enregistre avant de rediriger
vers WhatsApp. Si l'endpoint est injoignable, la demande est mise en file dans
le navigateur et rejouée à la visite suivante.

**L'assistant est bridé volontairement.** Il ne donne ni prix, ni délai, ni
engagement de périmètre, conformément aux mentions légales : ces éléments sont
fixés après audit et signature.

## Limites connues

- Sans `RESEND_API_KEY`, les demandes ne sont écrites que dans les journaux
  Vercel, qui ne sont pas durables. Brancher l'envoi avant de compter dessus.
- L'assistant répond d'un bloc, sans affichage progressif. Une réponse longue
  prend quelques secondes avant d'apparaître.
- Il n'y a pas de limitation de débit sur `/api/chat`. Sur un site à faible
  trafic ce n'est pas critique, mais c'est à ajouter si l'usage décolle.

## Règle sur les clés

Une clé d'API ne doit exister qu'à deux endroits : le fichier `.env` local, qui
n'est jamais versionné, et le tableau de bord de l'hébergeur. Jamais dans le
code, jamais dans un message, jamais dans une capture d'écran. Une clé qui a
circulé ailleurs doit être révoquée et régénérée — l'opération prend quelques
secondes depuis la console du fournisseur.
# WindtechX1
# WindtechX1
