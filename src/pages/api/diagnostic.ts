import type { APIRoute } from 'astro';
import { env } from '../../lib/env';

export const prerender = false;

/**
 * Dit ce que le serveur voit réellement dans son environnement, sans jamais
 * révéler la moindre valeur secrète : uniquement présence, longueur et préfixe
 * de format. Assez pour diagnostiquer, inutile pour un attaquant.
 *
 * Ouvrir /api/diagnostic dans le navigateur.
 */

const PREFIXES: Record<string, string> = {
  openrouter: 'sk-or-',
  openai: 'sk-',
  anthropic: 'sk-ant-',
  gemini: 'AIza',
};

export const GET: APIRoute = () => {
  const fournisseur = env('AI_PROVIDER', 'gemini');
  const cle = env('AI_API_KEY');
  const attendu = PREFIXES[fournisseur];

  const remarques: string[] = [];

  if (!cle) {
    remarques.push(
      "AI_API_KEY est vide ou absente. Causes les plus fréquentes : le fichier s'appelle .env.txt au lieu de .env, il n'est pas à la racine du projet (à côté de package.json), ou le serveur n'a pas été relancé depuis sa création.",
    );
  } else {
    if (cle.startsWith('"') || cle.startsWith("'")) {
      remarques.push(
        "La clé commence par un guillemet. Dans un fichier .env, la valeur s'écrit sans guillemets : AI_API_KEY=sk-or-v1-...",
      );
    }
    if (attendu && !cle.startsWith(attendu)) {
      remarques.push(
        `La clé ne commence pas par « ${attendu} », ce qui est attendu pour AI_PROVIDER=${fournisseur}. Vérifiez que le fournisseur et la clé correspondent.`,
      );
    }
    if (cle.length < 20) {
      remarques.push('La clé paraît trop courte. Elle a peut-être été tronquée à la copie.');
    }
  }

  if (!PREFIXES[fournisseur]) {
    remarques.push(
      `AI_PROVIDER vaut « ${fournisseur} », qui n'est pas reconnu. Valeurs acceptées : openrouter, gemini, openai, anthropic.`,
    );
  }

  if (remarques.length === 0) {
    remarques.push(
      "La configuration paraît correcte. Si l'assistant échoue quand même, l'erreur vient du fournisseur lui-même : clé révoquée, quota atteint, ou compte sans crédit.",
    );
  }

  return new Response(
    JSON.stringify(
      {
        fournisseur,
        cle: {
          presente: Boolean(cle),
          longueur: cle.length,
          // Le préfixe de format n'est pas un secret : il identifie le type de
          // clé, pas sa valeur. Le reste n'est jamais renvoyé.
          debut: cle ? cle.slice(0, 8) + '…' : null,
          prefixeAttendu: attendu ?? null,
        },
        autres: {
          AI_MODEL: env('AI_MODEL') || '(vide, valeur par défaut du fournisseur)',
          SITE_URL: env('SITE_URL') || '(vide)',
          RESEND_API_KEY: env('RESEND_API_KEY') ? 'présente' : '(vide)',
        },
        remarques,
      },
      null,
      2,
    ),
    { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
};
