import { useEffect, useState } from 'react';
import { api } from './api';
import type { ConvitePublico } from './types';

// The guest's own invite, opened in the RSVP (personal link or typed code). Its code stays in
// localStorage so the rest of the site (the reception address, in evento) knows who is visiting on
// later visits too. The RSVP broadcasts it with a window event, since every microfrontend has its
// own copy of this module.
const CHAVE = 'nv_convite';
const ABRIU = 'nv:convite';
const LER_QR = 'nv:ler-convite';
const CARTA = 'nv:abrir-carta';

export function lembrarConvite(convite: ConvitePublico) {
  try {
    localStorage.setItem(CHAVE, convite.codigo);
  } catch {
    // storage blocked: the invite still counts for this visit
  }
  window.dispatchEvent(new CustomEvent<ConvitePublico>(ABRIU, { detail: convite }));
}

// Looks an invite up by its code (typed or read from the QR) and shares it with the whole site.
export async function abrirConvitePorCodigo(codigo: string): Promise<ConvitePublico> {
  const convite = await api<ConvitePublico>(`/public/convites/${encodeURIComponent(codigo.trim().toUpperCase())}`);
  lembrarConvite(convite);
  return convite;
}

// "Not my invite": forgets it on this device, so the site shows only what is public again.
export function esquecerConvite() {
  try {
    localStorage.removeItem(CHAVE);
  } catch {
    // storage blocked: nothing was kept
  }
  if (/convite=/.test(location.hash)) history.replaceState(null, '', `${location.pathname}${location.search}`);
  window.dispatchEvent(new CustomEvent<ConvitePublico | null>(ABRIU, { detail: null }));
}

// Any section can open or forget the invite; the others follow along.
export function aoMudarConvite(fn: (convite: ConvitePublico | null) => void): () => void {
  const ouvir = (e: Event) => fn((e as CustomEvent<ConvitePublico | null>).detail);
  window.addEventListener(ABRIU, ouvir);
  return () => window.removeEventListener(ABRIU, ouvir);
}

// The QR reader lives in the RSVP microfrontend: other sections ask it to open.
export const pedirLeituraDoQr = () => window.dispatchEvent(new Event(LER_QR));
export function aoPedirLeituraDoQr(fn: () => void): () => void {
  window.addEventListener(LER_QR, fn);
  return () => window.removeEventListener(LER_QR, fn);
}

// The guest just opened their invite (typed the code or read the QR): the letter shows every time,
// not only the first time on this device. It lives in evento; the RSVP asks for it.
export const pedirCarta = () => window.dispatchEvent(new Event(CARTA));
export function aoPedirCarta(fn: () => void): () => void {
  window.addEventListener(CARTA, fn);
  return () => window.removeEventListener(CARTA, fn);
}

function codigoLembrado(): string | null {
  const doLink = location.hash.match(/convite=([A-Za-z0-9-]+)/)?.[1];
  if (doLink) return doLink;
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}

export function useConvite(): ConvitePublico | null {
  const [convite, setConvite] = useState<ConvitePublico | null>(null);
  useEffect(() => {
    const parar = aoMudarConvite(setConvite);
    const codigo = codigoLembrado();
    const controle = new AbortController();
    if (codigo) {
      api<ConvitePublico>(`/public/convites/${encodeURIComponent(codigo)}`, { signal: controle.signal })
        .then((c) => setConvite((atual) => atual ?? c))
        .catch(() => {
          // deleted invite or offline: show only what is public
        });
    }
    return () => {
      parar();
      controle.abort();
    };
  }, []);
  return convite;
}

// How to greet the invite's people: their names ("Maria, João e Miguel"), leaving out members whose
// name the family hasn't typed yet; the invite title when there are none.
export function nomesDoConvite(convite: Pick<ConvitePublico, 'nome' | 'integrantes'>): string {
  const nomes = convite.integrantes.filter((i) => !i.livre || i.nome !== i.rotulo).map((i) => i.nome);
  return nomes.length ? new Intl.ListFormat('pt-BR', { style: 'long', type: 'conjunction' }).format(nomes) : convite.nome;
}
