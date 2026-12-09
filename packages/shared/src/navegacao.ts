import { useEffect, useState } from 'react';

// Moving between the site's own pages (the gift checkout at /presentear, the home page) without
// reloading: the address changes with history.pushState and every part of the site listening (the
// shell and the microfrontends, each with its own copy of this module) hears it through a window
// event, the same one the browser's back/forward buttons fire.
const NAVEGOU = 'nv:navegou';

// The site's sections (#presentes, #galeria…) are places on the page, not part of the address: links
// to them scroll there and leave the URL clean. Hashes that carry something (#convite=NV-…, #scanner,
// #mapa) are not sections and stay as they are.
export function ehSecao(hash: string): boolean {
  return /^#[a-z][a-z0-9-]*$/i.test(hash) && hash !== '#mapa' && hash !== '#scanner';
}

// `rolar: false` only rewrites the address (e.g. the checkout's link after the cart changed).
export function navegar(destino: string, { substituir = false, rolar = true } = {}) {
  const url = new URL(destino, location.href);
  const secao = ehSecao(url.hash) ? url.hash.slice(1) : '';
  if (secao) url.hash = '';
  if (substituir) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  window.dispatchEvent(new Event(NAVEGOU));
  // A new page starts at the top, or at the section asked for (navegar('/#presentes')).
  if (!rolar) return;
  if (secao) manterNaSecao(secao);
  else if (url.hash) manterNaSecao(url.hash.slice(1));
  else window.scrollTo({ top: 0, behavior: 'instant' });
}

// Takes the page to a section and keeps it there while the layout settles: the sections are
// microfrontends that load after the page, and each one that arrives above pushes the rest down.
// Stops as soon as the visitor scrolls, taps or types, or after 10 s. `alem` is how far past the
// section's top to stop (a reload going back to the middle of the gift list); without it, the
// section's own top (with its scroll-margin, under the menu). Returns a function that stops it.
export function manterNaSecao(id: string, { alem }: { alem?: number } = {}): () => void {
  const restauracao = history.scrollRestoration;
  history.scrollRestoration = 'manual';
  const rolar = () => {
    const el = document.getElementById(id);
    if (!el) return;
    if (alem === undefined) el.scrollIntoView({ behavior: 'instant', block: 'start' });
    else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + alem, behavior: 'instant' });
  };
  const observador = new ResizeObserver(rolar);
  observador.observe(document.body);
  rolar();

  const eventos = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
  const parar = () => {
    observador.disconnect();
    clearTimeout(limite);
    eventos.forEach((e) => window.removeEventListener(e, parar));
    history.scrollRestoration = restauracao;
  };
  const limite = setTimeout(parar, 10000);
  eventos.forEach((e) => window.addEventListener(e, parar, { passive: true }));
  return parar;
}

export function useCaminho(): string {
  return useEndereco().caminho;
}

// The path and the query string (?c=… on the checkout), updated on every navigation.
export function useEndereco(): { caminho: string; busca: URLSearchParams } {
  const [endereco, setEndereco] = useState(() => location.pathname + location.search);
  useEffect(() => {
    const aoMudar = () => setEndereco(location.pathname + location.search);
    window.addEventListener('popstate', aoMudar);
    window.addEventListener(NAVEGOU, aoMudar);
    return () => {
      window.removeEventListener('popstate', aoMudar);
      window.removeEventListener(NAVEGOU, aoMudar);
    };
  }, []);
  const [caminho, busca = ''] = endereco.split('?');
  return { caminho, busca: new URLSearchParams(busca) };
}
