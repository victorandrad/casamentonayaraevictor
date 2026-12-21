import { useEffect, useState } from 'react';
import type { ConvitePublico } from './types';

// The invite open right now, in the RSVP (personal link, QR or typed code). It lives only in this page's
// memory: the same phone may answer for several invites, so a reload always starts with none. It sits on
// `window` and is broadcast with an event because every microfrontend has its own copy of this module,
// and some load after the invite is already open.
const MUDOU = 'nv:convite';
type ComConvite = Window & { __nvConvite?: ConvitePublico | null };

const conviteAberto = () => (window as ComConvite).__nvConvite ?? null;

// Opens an invite for the whole site, or closes it (null). The code also leaves the address, or a reload
// would open it again.
export function definirConvite(convite: ConvitePublico | null) {
  (window as ComConvite).__nvConvite = convite;
  if (/convite=/.test(location.hash)) history.replaceState(null, '', `${location.pathname}${location.search}`);
  window.dispatchEvent(new Event(MUDOU));
}

export function useConvite(): ConvitePublico | null {
  const [convite, setConvite] = useState(conviteAberto);
  useEffect(() => {
    const atualizar = () => setConvite(conviteAberto());
    atualizar();
    window.addEventListener(MUDOU, atualizar);
    return () => window.removeEventListener(MUDOU, atualizar);
  }, []);
  return convite;
}

// Earlier versions kept the invite and the letters already seen on the device: clears what they left.
export function limparConvitesGuardados() {
  try {
    Object.keys(localStorage)
      .filter((chave) => chave === 'nv_convite' || chave.startsWith('nv_carta_vista_'))
      .forEach((chave) => localStorage.removeItem(chave));
  } catch {
    // storage blocked: nothing was kept
  }
}

// How to greet the invite's people: their names ("Maria, João e Miguel"), leaving out members whose
// name the family hasn't typed yet; the invite title when there are none.
export function nomesDoConvite(convite: Pick<ConvitePublico, 'nome' | 'integrantes'>): string {
  const nomes = convite.integrantes.filter((i) => !i.livre || i.nome !== i.rotulo).map((i) => i.nome);
  return nomes.length ? new Intl.ListFormat('pt-BR', { style: 'long', type: 'conjunction' }).format(nomes) : convite.nome;
}
