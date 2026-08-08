import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const concepts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/concepts' }),
  schema: z.object({
    name: z.string(),
    title: z.string(),
    summary: z.string(),
    audience: z.enum(['PME', 'Grand public']),
    icon: z.string(),
    order: z.number(),
    sector: z.string(),
    features: z.array(z.string()).min(3),
  }),
});

export const collections = { concepts };
