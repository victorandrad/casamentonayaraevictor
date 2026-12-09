import { ehSecao, manterNaSecao } from '@nv/shared';

// The sections (#presentes, #galeria…) never show in the address: links to them scroll there, a link
// that arrives with one (a shared /#presentes, a notification) lands there and the hash is taken out,
// and a reload goes back to where the visitor was (saved in the tab when the page goes away).
const ONDE_ESTAVA = 'nv_onde_estava';

type Posicao = { id: string; alem: number };

// The section at the top of the screen, and how far into it the visitor had scrolled.
function posicaoAtual(): Posicao | null {
  const topo = 80; // just under the fixed menu
  let atual: HTMLElement | null = null;
  for (const secao of document.querySelectorAll<HTMLElement>('main section[id]')) {
    if (secao.getBoundingClientRect().top <= topo) atual = secao;
  }
  return atual ? { id: atual.id, alem: Math.round(-atual.getBoundingClientRect().top) } : null;
}

function recarregou(): boolean {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === 'reload';
}

// Where the page should open, decided once when the site loads (before React, so a StrictMode re-run
// or a remount doesn't lose it after the hash has been taken out of the address).
type Alvo = { id: string; alem?: number } | null;
function lerAlvoInicial(): Alvo {
  if (ehSecao(location.hash)) {
    const id = location.hash.slice(1);
    history.replaceState(history.state, '', location.pathname + location.search);
    return { id };
  }
  if (location.hash || !recarregou()) return null;
  try {
    const salvo = JSON.parse(sessionStorage.getItem(ONDE_ESTAVA) ?? 'null') as Posicao | null;
    return salvo?.id ? { id: salvo.id, alem: salvo.alem } : null;
  } catch {
    return null;
  }
}
const alvoInicial = lerAlvoInicial();

// The page opens somewhere other than the top (a link to a section, or a reload in the middle of the
// page): the opening map is skipped, as for any link that goes straight to something.
export const abreNumaSecao = alvoInicial !== null;

export function ancorarAoCarregar(): () => void {
  const salvar = () => {
    try {
      const posicao = window.scrollY > 0 ? posicaoAtual() : null;
      if (posicao) sessionStorage.setItem(ONDE_ESTAVA, JSON.stringify(posicao));
      else sessionStorage.removeItem(ONDE_ESTAVA);
    } catch {
      // storage blocked: a reload just starts at the top
    }
  };
  window.addEventListener('pagehide', salvar);

  const parar = alvoInicial ? manterNaSecao(alvoInicial.id, { alem: alvoInicial.alem }) : () => {};

  return () => {
    window.removeEventListener('pagehide', salvar);
    parar();
  };
}

// Links like <a href="#presentes">: scroll to the section without writing it in the address.
// The href stays on the links (keyboard, screen readers, open in new tab).
export function linksDeSecaoSemHash(): () => void {
  const aoClicar = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element | null)?.closest?.('a[href^="#"]');
    const hash = link?.getAttribute('href') ?? '';
    if (!ehSecao(hash)) return;
    const alvo = document.getElementById(hash.slice(1));
    if (!alvo) return;
    e.preventDefault();
    const suave = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    alvo.scrollIntoView({ behavior: suave ? 'smooth' : 'instant', block: 'start' });
  };
  // A #section typed in the address (or a link the click above didn't catch) while the site is open.
  const aoMudarHash = () => {
    if (!ehSecao(location.hash)) return;
    const id = location.hash.slice(1);
    history.replaceState(history.state, '', location.pathname + location.search);
    document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' });
  };
  document.addEventListener('click', aoClicar);
  window.addEventListener('hashchange', aoMudarHash);
  return () => {
    document.removeEventListener('click', aoClicar);
    window.removeEventListener('hashchange', aoMudarHash);
  };
}
