import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import {
  ErreurIA,
  estFournisseurValide,
  repondre,
  type Message,
} from '../../lib/ai/fournisseurs';

// Cette route s'exécute sur le serveur. C'est la condition pour que la clé API
// n'atteigne jamais le navigateur.
import { env } from '../../lib/env';

export const prerender = false;

const MAX_MESSAGES = 24;
const MAX_CARACTERES = 4000;

/** Construit la consigne système à partir du vrai catalogue, pas d'une copie figée. */
async function consigneSysteme(): Promise<string> {
  const concepts = (await getCollection('concepts')).sort((a, b) => a.data.order - b.data.order);

  const catalogue = concepts
    .map(
      (c) =>
        `- ${c.data.name} (${c.data.audience}, ${c.data.sector}) : ${c.data.title}. ${c.data.summary} Page : /concepts/${c.id}`,
    )
    .join('\n');

  return `Tu es l'assistant de WindTech, un collectif de deux étudiants en génie logiciel à l'IUT de Douala, au Cameroun, qui conçoit des logiciels sur mesure pour les PME et le grand public camerounais.

Tu as deux rôles, et tu passes de l'un à l'autre selon ce que demande la personne :

1. CONSEIL. Quand quelqu'un décrit son activité ou un problème d'organisation, tu l'aides à identifier lequel des dix concepts ci-dessous correspond, et tu expliques pourquoi. Tu peux poser une ou deux questions de clarification avant de te prononcer. Si aucun concept ne convient, dis-le franchement et suggère d'en parler directement à l'équipe.

2. DISCUSSION LIBRE. Sur tout autre sujet, réponds normalement et utilement.

Catalogue des dix concepts :
${catalogue}

Règles de conduite :
- Réponds en français, sur un ton direct et concret, sans jargon commercial.
- Sois bref : quelques phrases suffisent le plus souvent. Pas de listes à puces sauf si la question en appelle vraiment une.
- Ne promets jamais de prix, de délai ni de fonctionnalité précise. La tarification et le périmètre sont fixés après un audit et la signature d'un contrat. Si on insiste, renvoie vers le formulaire de contact ou WhatsApp.
- Les concepts sont des points de départ, pas des logiciels prêts à installer. Ne laisse pas croire le contraire.
- Quand tu cites un concept, mentionne le chemin de sa page pour que la personne puisse aller lire.
- Tu ne prends pas de rendez-vous et tu n'enregistres rien. Pour être recontacté, la personne doit passer par la page contact.`;
}

/** Une seule forme de réponse d'erreur, pour que le client n'ait qu'un cas à gérer. */
const echec = (message: string, statut: number, reessayable = false) =>
  new Response(JSON.stringify({ erreur: message, reessayable }), {
    status: statut,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });

export const POST: APIRoute = async ({ request }) => {
  const fournisseurBrut = env('AI_PROVIDER', 'gemini');
  const cle = env('AI_API_KEY');
  const modele = env('AI_MODEL');
  const siteUrl = env('SITE_URL');

  if (!cle) {
    return echec(
      "L'assistant n'est pas encore configuré : la variable AI_API_KEY est absente.",
      503,
    );
  }
  if (!estFournisseurValide(fournisseurBrut)) {
    return echec(
      `Fournisseur inconnu : « ${fournisseurBrut} ». Valeurs acceptées : gemini, openrouter, openai, anthropic.`,
      500,
    );
  }

  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return echec('Corps de requête illisible.', 400);
  }

  const brut = (corps as any)?.messages;
  if (!Array.isArray(brut) || brut.length === 0) {
    return echec('Aucun message fourni.', 400);
  }

  // On ne fait confiance à rien de ce qui vient du navigateur : les rôles sont
  // normalisés, la longueur bornée, l'historique tronqué. Sans cela, n'importe
  // qui peut transformer l'endpoint en proxy gratuit vers le fournisseur.
  const messages: Message[] = brut
    .slice(-MAX_MESSAGES)
    .filter((m: any) => typeof m?.content === 'string' && m.content.trim())
    .map((m: any) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content).slice(0, MAX_CARACTERES),
    }));

  if (messages.length === 0) return echec('Aucun message exploitable.', 400);
  if (messages.at(-1)?.role !== 'user') {
    return echec('Le dernier message doit venir du visiteur.', 400);
  }

  try {
    const { texte } = await repondre(fournisseurBrut, { cle, modele, siteUrl }, await consigneSysteme(), messages);
    return new Response(JSON.stringify({ reponse: texte }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (erreur) {
    if (erreur instanceof ErreurIA) {
      // Le détail va dans les journaux du serveur, pas dans la réponse.
      console.error('[chat]', erreur.message);
      return echec(erreur.message, erreur.statut, erreur.reessayable);
    }
    console.error('[chat] erreur inattendue', erreur);
    return echec("Une erreur inattendue est survenue.", 500, true);
  }
};

export const GET: APIRoute = () =>
  echec('Utilisez POST avec un corps JSON { messages: [...] }.', 405);
