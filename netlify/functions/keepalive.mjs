// Galleria OS - battito cardiaco notturno: tiene attivo il database Supabase
// (il piano gratuito mette in pausa i progetti dopo 7 giorni senza richieste)
const URL = 'https://qtfyjkctpmebpwpzbzax.supabase.co/rest/v1/projects?select=id&limit=1';
const KEY = 'sb_publishable_Jm5K9Lp-92j7G5mhY5VYmQ_02ZAjno6';

export default async () => {
  const r = await fetch(URL, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
  return new Response('keepalive ' + r.status + ' ' + new Date().toISOString());
};

export const config = { schedule: '0 3 * * *' };
