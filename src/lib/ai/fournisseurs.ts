/**
 * Adaptateurs de fournisseurs d'IA.
 *
 * Les trois grands fournisseurs n'ont ni la même URL, ni le même format de
 * requête, ni la même façon de nommer les rôles. Ce module absorbe ces écarts
 * pour que le reste du site n'en connaisse aucun : la page assistant appelle
 * `/api/chat`, l'endpoint appelle `repondre()`, et le choix se fait par une
 * variable d'environnement.
 *
 * Changer de fournisseur = changer AI_PROVIDER et AI_API_KEY. Rien d'autre.
 */

export type Role = 'user' | 'assistant';

export interface Message {
  role: Role;
  content: string;
}

export interface Reponse {
  texte: string;
}

export class ErreurIA extends Error {
  /** Code HTTP à renvoyer au navigateur. */
  statut: number;
  /** Une panne passagère mérite un nouvel essai ; une clé invalide, non. */
  reessayable: boolean;

  constructor(message: string, statut = 502, reessayable = false) {
    super(message);
    this.name = 'ErreurIA';
    this.statut = statut;
    this.reessayable = reessayable;
  }
}

interface Config {
  cle: string;
  modele?: string;
  /** Utilise par OpenRouter pour l'attribution. Sans effet ailleurs. */
  siteUrl?: string;
}

const MODELES_DEFAUT = {
  gemini: 'gemini-2.0-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-5',
  // Routeur qui choisit parmi les modeles gratuits disponibles. Les modeles
  // gratuits d'OpenRouter tournent sans preavis : pointer un routeur plutot
  // qu'un modele precis evite que le site tombe quand l'un d'eux disparait.
  openrouter: 'openrouter/free',
} as const;

export type Fournisseur = keyof typeof MODELES_DEFAUT;

export function estFournisseurValide(v: string): v is Fournisseur {
  return v in MODELES_DEFAUT;
}

/** Traduit une erreur HTTP du fournisseur en message exploitable. */
function analyserEchec(statut: number, corps: string): ErreurIA {
  if (statut === 401 || statut === 403) {
    return new ErreurIA(
      "La clé API est refusée par le fournisseur. Vérifiez AI_API_KEY et que la clé correspond bien à AI_PROVIDER.",
      500,
      false,
    );
  }
  if (statut === 429) {
    return new ErreurIA(
      "Quota atteint chez le fournisseur. Réessayez dans quelques instants.",
      429,
      true,
    );
  }
  if (statut >= 500) {
    return new ErreurIA("Le fournisseur d'IA est momentanément indisponible.", 503, true);
  }
  return new ErreurIA(`Requête refusée par le fournisseur (${statut}) : ${corps.slice(0, 300)}`, 502, false);
}

async function appeler(url: string, init: RequestInit): Promise<any> {
  let reponse: Response;
  try {
    // Sans limite de temps, une requête bloquée fait expirer la fonction
    // serverless et le visiteur reste sur un écran figé.
    reponse = await fetch(url, { ...init, signal: AbortSignal.timeout(28_000) });
  } catch (erreur) {
    const expire = erreur instanceof Error && erreur.name === 'TimeoutError';
    throw new ErreurIA(
      expire ? "Le fournisseur d'IA n'a pas répondu à temps." : "Impossible de joindre le fournisseur d'IA.",
      504,
      true,
    );
  }

  if (!reponse.ok) {
    throw analyserEchec(reponse.status, await reponse.text().catch(() => ''));
  }
  return reponse.json();
}

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------
async function gemini(config: Config, systeme: string, messages: Message[]): Promise<Reponse> {
  const modele = config.modele || MODELES_DEFAUT.gemini;
  const donnees = await appeler(
    `https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.cle },
      body: JSON.stringify({
        // Gemini nomme le rôle de l'assistant « model ».
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        systemInstruction: { parts: [{ text: systeme }] },
        generationConfig: { temperature: 0.7, maxOutputTokens: 900 },
      }),
    },
  );

  const texte = (donnees?.candidates?.[0]?.content?.parts ?? [])
    .map((p: any) => p?.text ?? '')
    .join('')
    .trim();

  if (!texte) {
    const raison = donnees?.candidates?.[0]?.finishReason;
    throw new ErreurIA(
      raison === 'SAFETY'
        ? "La réponse a été bloquée par les filtres du fournisseur. Reformulez la question."
        : "Le fournisseur a renvoyé une réponse vide.",
      502,
      raison !== 'SAFETY',
    );
  }
  return { texte };
}

// ---------------------------------------------------------------------------
// OpenAI, et tout service qui en reprend le format
// ---------------------------------------------------------------------------
/**
 * Format « chat completions ». Utilisé tel quel par OpenAI, et repris à
 * l'identique par OpenRouter — seules l'URL et quelques en-têtes changent.
 */
async function compatibleOpenAI(
  url: string,
  entetes: Record<string, string>,
  config: Config,
  modeleDefaut: string,
  systeme: string,
  messages: Message[],
): Promise<Reponse> {
  const donnees = await appeler(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...entetes },
    body: JSON.stringify({
      model: config.modele || modeleDefaut,
      // Ici la consigne système est un message comme les autres.
      messages: [{ role: 'system', content: systeme }, ...messages],
      temperature: 0.7,
      max_tokens: 900,
    }),
  });

  // OpenRouter peut renvoyer une erreur dans un corps par ailleurs valide.
  if (donnees?.error) {
    throw new ErreurIA(
      `Le routeur a refusé la requête : ${String(donnees.error.message ?? donnees.error).slice(0, 250)}`,
      502,
      false,
    );
  }

  const texte = (donnees?.choices?.[0]?.message?.content ?? '').trim();
  if (!texte) throw new ErreurIA("Le fournisseur a renvoyé une réponse vide.", 502, true);
  return { texte };
}

async function openai(config: Config, systeme: string, messages: Message[]): Promise<Reponse> {
  return compatibleOpenAI(
    'https://api.openai.com/v1/chat/completions',
    { Authorization: `Bearer ${config.cle}` },
    config,
    MODELES_DEFAUT.openai,
    systeme,
    messages,
  );
}

async function openrouter(config: Config, systeme: string, messages: Message[]): Promise<Reponse> {
  return compatibleOpenAI(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      Authorization: `Bearer ${config.cle}`,
      // Facultatif : sert uniquement à l'attribution sur les classements
      // publics d'OpenRouter. Sans effet sur le fonctionnement.
      ...(config.siteUrl ? { 'HTTP-Referer': config.siteUrl } : {}),
      'X-OpenRouter-Title': 'WindTech',
    },
    config,
    MODELES_DEFAUT.openrouter,
    systeme,
    messages,
  );
}

// ---------------------------------------------------------------------------
// Anthropic
// ---------------------------------------------------------------------------
async function anthropic(config: Config, systeme: string, messages: Message[]): Promise<Reponse> {
  const donnees = await appeler('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.cle,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.modele || MODELES_DEFAUT.anthropic,
      // Ici la consigne système est un paramètre distinct, pas un message.
      system: systeme,
      messages,
      max_tokens: 900,
      temperature: 0.7,
    }),
  });

  const texte = (donnees?.content ?? [])
    .filter((b: any) => b?.type === 'text')
    .map((b: any) => b.text)
    .join('')
    .trim();

  if (!texte) throw new ErreurIA("Le fournisseur a renvoyé une réponse vide.", 502, true);
  return { texte };
}

const ADAPTATEURS = { gemini, openai, anthropic, openrouter } as const;

export async function repondre(
  fournisseur: Fournisseur,
  config: Config,
  systeme: string,
  messages: Message[],
): Promise<Reponse> {
  return ADAPTATEURS[fournisseur](config, systeme, messages);
}
