export const site = {
  name: 'WindTech',
  tagline: "L'excellence numérique sur mesure à Douala",
  whatsappNumber: '237671027866',
  phoneDisplay: '+237 671 027 866',
  city: 'Douala, Cameroun',
  founders: ['Anass Fadhil', 'Fabiola Gladice'],
  school: 'IUT de Douala',
} as const;

/** Construit un lien wa.me. Appelé au build : le href final est dans le HTML. */
export function waLink(message: string): string {
  return `https://wa.me/${site.whatsappNumber}?text=${encodeURIComponent(message)}`;
}

export const nav = [
  { href: '/', label: 'Accueil' },
  { href: '/concepts', label: 'Catalogue' },
  { href: '/assistant', label: 'Assistant IA' },
  { href: '/processus', label: 'Processus' },
  { href: '/equipe', label: 'Équipe' },
  { href: '/contact', label: 'Contact' },
] as const;
