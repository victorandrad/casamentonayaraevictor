export const POR_PAGINA = 12;

// Category and page are kept in the tab (sessionStorage), not in the address: a reload opens the
// same page, and the URL stays clean. An old link with ?categoria=2&pagina=3 still opens that page
// once, and those parameters are then taken out of the address.
export type Filtro = { categoria: number | null; pagina: number };
const CHAVE = 'nv_presentes_filtro';

function validar(categoria: unknown, pagina: unknown): Filtro {
  const c = Number(categoria);
  const p = Math.floor(Number(pagina));
  return { categoria: Number.isInteger(c) && c > 0 ? c : null, pagina: p > 1 ? p : 1 };
}

// Read once per page load: the old ?pagina= link is consumed (and taken out of the address) on the
// first read, so a second read (React's StrictMode, a remount) must get the same answer.
let lido: Filtro | null = null;
export function lerFiltro(): Filtro {
  lido ??= lerFiltroAgora();
  return lido;
}

function lerFiltroAgora(): Filtro {
  const params = new URLSearchParams(location.search);
  if (params.has('categoria') || params.has('pagina')) {
    const filtro = validar(params.get('categoria'), params.get('pagina'));
    const url = new URL(location.href);
    url.searchParams.delete('categoria');
    url.searchParams.delete('pagina');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    return filtro;
  }
  try {
    const salvo = JSON.parse(sessionStorage.getItem(CHAVE) ?? 'null') as Partial<Filtro> | null;
    return salvo ? validar(salvo.categoria, salvo.pagina) : validar(null, 1);
  } catch {
    return validar(null, 1);
  }
}

export function gravarFiltro(filtro: Filtro) {
  lido = filtro;
  try {
    if (filtro.categoria === null && filtro.pagina === 1) sessionStorage.removeItem(CHAVE);
    else sessionStorage.setItem(CHAVE, JSON.stringify(filtro));
  } catch {
    // storage blocked: the list just opens on page 1 after a reload
  }
}

// Page numbers with ellipses: 1 … 4 5 6 … 12
function numeros(pagina: number, total: number): Array<number | '…'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const meio = [pagina - 1, pagina, pagina + 1].filter((n) => n > 1 && n < total);
  return [1, ...(meio[0] > 2 ? ['…' as const] : []), ...meio, ...(meio[meio.length - 1] < total - 1 ? ['…' as const] : []), total];
}

type Props = { pagina: number; totalPaginas: number; total: number; onPagina: (n: number) => void };

function Seta({ lado }: { lado: 'esquerda' | 'direita' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={lado === 'esquerda' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  );
}

// On a computer: Anterior · 1 2 3 4 … 11 · Próxima. On a phone the numbers don't fit in one row, so
// the middle becomes "Página 3 de 11", a native picker to jump to any page.
export function Paginacao({ pagina, totalPaginas, total, onPagina }: Props) {
  if (totalPaginas <= 1) return null;
  const inicio = (pagina - 1) * POR_PAGINA + 1;
  const fim = Math.min(pagina * POR_PAGINA, total);

  return (
    <nav className="presentes-paginacao" aria-label="Páginas da lista de presentes">
      <div className="presentes-paginacao__nav">
        <button className="presentes-paginacao__seta" onClick={() => onPagina(pagina - 1)} disabled={pagina === 1} aria-label="Página anterior">
          <Seta lado="esquerda" />
          <span className="presentes-paginacao__rotulo">Anterior</span>
        </button>
        <div className="presentes-paginacao__numeros">
          {numeros(pagina, totalPaginas).map((n, i) =>
            n === '…' ? (
              <span key={`e${i}`} className="presentes-paginacao__gap" aria-hidden>
                …
              </span>
            ) : (
              <button
                key={n}
                className={n === pagina ? 'is-active' : ''}
                aria-current={n === pagina ? 'page' : undefined}
                aria-label={`Página ${n}`}
                onClick={() => n !== pagina && onPagina(n)}
              >
                {n}
              </button>
            ),
          )}
        </div>
        <label className="presentes-paginacao__escolha">
          <span>
            Página {pagina} <small>de {totalPaginas}</small>
          </span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
          <select value={pagina} onChange={(e) => onPagina(Number(e.target.value))} aria-label="Ir para a página">
            {Array.from({ length: totalPaginas }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                Página {i + 1} de {totalPaginas}
              </option>
            ))}
          </select>
        </label>
        <button className="presentes-paginacao__seta" onClick={() => onPagina(pagina + 1)} disabled={pagina === totalPaginas} aria-label="Próxima página">
          <span className="presentes-paginacao__rotulo">Próxima</span>
          <Seta lado="direita" />
        </button>
      </div>
      <span className="presentes-paginacao__info" aria-live="polite">
        {inicio}–{fim} de {total} presentes
      </span>
    </nav>
  );
}
