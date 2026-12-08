// Opening (or reloading) the site with #presentes, #rsvp… in the URL: the browser jumps to the anchor
// once, while the sections are still skeletons, then the remotes load above it and push it out of view.
// Keep the anchored section at the top while the layout settles, until the visitor scrolls themselves.
export function manterAncoraAoCarregar(): () => void {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id || id === 'mapa') return () => {};

  const restauracao = history.scrollRestoration;
  history.scrollRestoration = 'manual';

  const rolar = () => document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' });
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
  // Slow connections: past this the page is as loaded as it will get.
  const limite = setTimeout(parar, 10000);
  eventos.forEach((e) => window.addEventListener(e, parar, { passive: true }));
  return parar;
}
