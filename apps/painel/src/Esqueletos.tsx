import { Carregando, Skeleton } from '@nv/shared';

// Loading placeholders for the panel, in the shape of what each tab shows.

// List rows (guests, messages, orders, gifts, accounts): optional thumbnail, title, meta line, actions.
export function ListaSkeleton({ linhas = 5, foto = false, rotulo = 'Carregando…' }: { linhas?: number; foto?: boolean; rotulo?: string }) {
  return (
    <Carregando rotulo={rotulo} className="painel-list">
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="painel-item painel-item--skeleton">
          {foto && <Skeleton className="painel-skeleton__foto" />}
          <div className="painel-item__main">
            <Skeleton className="painel-skeleton__titulo" style={{ width: `${[46, 58, 38, 52, 42][i % 5]}%` }} />
            <Skeleton className="painel-skeleton__meta" style={{ width: `${[64, 48, 70, 56, 60][i % 5]}%` }} />
          </div>
          <div className="painel-item__actions">
            <Skeleton className="painel-skeleton__acao" />
            <Skeleton className="painel-skeleton__acao" />
          </div>
        </div>
      ))}
    </Carregando>
  );
}

// Photo grids (gallery, guests' photos).
export function GradeSkeleton({ itens = 8 }: { itens?: number }) {
  return (
    <Carregando rotulo="Carregando fotos…" className="painel-grade-skeleton">
      {Array.from({ length: itens }, (_, i) => (
        <Skeleton key={i} className="painel-grade-skeleton__item" />
      ))}
    </Carregando>
  );
}

// Summary tab: four number cards and the progress bar.
export function ResumoSkeleton() {
  return (
    <Carregando rotulo="Carregando o resumo…">
      <Skeleton className="painel-skeleton__h2" />
      <div className="painel-stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={i ? 'painel-stat' : 'painel-stat painel-stat--destaque'}>
            <Skeleton className="painel-skeleton__valor" />
            <Skeleton className="painel-skeleton__meta" style={{ width: '70%' }} />
          </div>
        ))}
      </div>
      <Skeleton className="painel-skeleton__barra" />
    </Carregando>
  );
}

// Whole panel while the session is checked: header, tab row and a list.
export function PainelSkeleton() {
  return (
    <div className="painel">
      <div className="painel-header">
        <Skeleton className="painel-skeleton__marca" />
        <Skeleton className="painel-skeleton__botao" />
      </div>
      <div className="painel-tabs painel-tabs--skeleton">
        {[90, 110, 80, 100, 130].map((w, i) => (
          <Skeleton key={i} className="painel-skeleton__aba" style={{ width: w }} />
        ))}
      </div>
      <main className="painel-main">
        <ListaSkeleton rotulo="Abrindo o painel…" />
      </main>
    </div>
  );
}
