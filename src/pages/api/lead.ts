import type { APIRoute } from 'astro';
import { waLink } from '../../data/site';

import { env } from '../../lib/env';

export const prerender = false;

interface Lead {
  name?: string;
  phone?: string;
  activity?: string;
  concept?: string;
  message?: string;
  submittedAt?: string;
  page?: string;
}

const propre = (v: unknown, max = 2000): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;

function messageWhatsApp(lead: Lead): string {
  let t = `Bonjour WindTech, je suis ${lead.name || 'un visiteur'}.`;
  if (lead.activity) t += ` Mon activité : ${lead.activity}.`;
  if (lead.concept) t += ` Le concept qui m'intéresse : ${lead.concept}.`;
  if (lead.message) t += ` ${lead.message}`;
  return t;
}

/**
 * Notification par courriel via Resend.
 *
 * Volontairement optionnelle : sans clé, la fonction répond quand même 201 et
 * journalise la demande. Un visiteur ne doit jamais être bloqué parce qu'un
 * service tiers n'est pas configuré. En contrepartie, tant que RESEND_API_KEY
 * n'est pas renseignée, les demandes ne sont conservées nulle part de durable.
 */
async function notifier(lead: Lead, recu: string): Promise<'envoye' | 'ignore' | 'echec'> {
  const cle = env('RESEND_API_KEY');
  const vers = env('LEAD_EMAIL_TO');
  const depuis =
    env('LEAD_EMAIL_FROM', 'onboarding@resend.dev');

  if (!cle || !vers) return 'ignore';

  const lignes = [
    `Nom       : ${lead.name}`,
    `Téléphone : ${lead.phone}`,
    `Activité  : ${lead.activity || '—'}`,
    `Concept   : ${lead.concept || '—'}`,
    `Page      : ${lead.page || '—'}`,
    `Reçu le   : ${recu}`,
    '',
    lead.message || '(aucun message)',
    '',
    `Répondre sur WhatsApp : https://wa.me/${lead.phone}`,
  ].join('\n');

  try {
    const reponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cle}` },
      body: JSON.stringify({
        from: `WindTech <${depuis}>`,
        to: [vers],
        reply_to: vers,
        subject: `Nouvelle demande — ${lead.name}${lead.concept ? ` (${lead.concept})` : ''}`,
        text: lignes,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!reponse.ok) {
      console.error('[lead] Resend a refusé l’envoi', reponse.status, await reponse.text());
      return 'echec';
    }
    return 'envoye';
  } catch (erreur) {
    console.error('[lead] Resend injoignable', erreur);
    return 'echec';
  }
}

export const POST: APIRoute = async ({ request }) => {
  const typeContenu = request.headers.get('content-type') || '';
  const viaFetch = typeContenu.includes('application/json');

  let brut: Record<string, unknown>;
  try {
    brut = viaFetch
      ? await request.json()
      : Object.fromEntries((await request.formData()).entries());
  } catch {
    return new Response(JSON.stringify({ erreur: 'Corps de requête illisible.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Piège à robots : on répond normalement pour ne rien apprendre au script.
  if (propre(brut.website)) {
    return viaFetch
      ? new Response(JSON.stringify({ ok: true }), { status: 200 })
      : new Response(null, { status: 303, headers: { Location: '/' } });
  }

  const lead: Lead = {
    name: propre(brut.name, 120),
    phone: propre(brut.phone, 40),
    activity: propre(brut.activity, 200),
    concept: propre(brut.concept, 80),
    message: propre(brut.message),
    submittedAt: propre(brut.submittedAt, 40) || new Date().toISOString(),
    page: propre(brut.page, 200),
  };

  if (!lead.name || !lead.phone) {
    return new Response(
      JSON.stringify({ erreur: 'Le nom et le numéro sont obligatoires.' }),
      { status: 422, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const recu = new Date().toISOString();
  const etat = await notifier(lead, recu);
  if (etat !== 'envoye') {
    // Filet minimal : visible dans les journaux de l'hébergeur, non durable.
    console.log('[lead]', JSON.stringify({ ...lead, recu, notification: etat }));
  }

  // Sans JavaScript, le navigateur a fait un POST classique : on le renvoie
  // vers WhatsApp avec le message déjà rédigé.
  if (!viaFetch) {
    return new Response(null, {
      status: 303,
      headers: { Location: waLink(messageWhatsApp(lead)) },
    });
  }

  return new Response(JSON.stringify({ ok: true, notification: etat }), {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
  });
};
