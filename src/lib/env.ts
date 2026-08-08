/**
 * Lecture d'une variable d'environnement, quel que soit le contexte.
 *
 * `import.meta.env` est injecté par Vite et n'existe pas partout ; `process.env`
 * est renseigné à l'exécution sur Vercel. Passer par les deux évite un plantage
 * selon l'endroit d'où le module est appelé, et rend les endpoints testables
 * hors du serveur Astro.
 */
export function env(cle: string, defaut = ''): string {
  let valeur: string | undefined;
  try {
    valeur = (import.meta as any)?.env?.[cle];
  } catch {
    valeur = undefined;
  }
  if (!valeur && typeof process !== 'undefined') {
    valeur = process.env?.[cle];
  }
  return (valeur ?? defaut).trim();
}
