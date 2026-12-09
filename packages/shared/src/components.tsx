import { useLayoutEffect, useRef, useState, type CSSProperties, type ImgHTMLAttributes, type ReactNode } from 'react';
import { Icon, Ornament, type IconName } from './ornaments';

export function SectionHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="nv-section-header">
      <p className="nv-script-eyebrow">{eyebrow}</p>
      <h2 className="nv-title">{title}</h2>
      <Ornament className="nv-ornament" />
      {children}
    </div>
  );
}

export function MapsLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="nv-btn-outline" href={href} target="_blank" rel="noopener">
      <Icon name="pin" size={15} /> {children}
    </a>
  );
}

export function Placeholder({ label, className = '' }: { label: string; className?: string }) {
  return <div className={`nv-placeholder ${className}`}>{label}</div>;
}

// Empty-list message: soft icon, a short title, an explanation and an optional
// action (e.g. "create the first one" or "clear filters").
export function EstadoVazio({
  icon = 'heart',
  titulo,
  children,
  acao,
  compacto,
}: {
  icon?: IconName;
  titulo: string;
  children?: ReactNode;
  acao?: ReactNode;
  compacto?: boolean;
}) {
  return (
    <div className={compacto ? 'nv-vazio nv-vazio--compacto' : 'nv-vazio'} role="status">
      <span className="nv-vazio__icone">
        <Icon name={icon} size={compacto ? 22 : 30} />
      </span>
      <p className="nv-vazio__titulo">{titulo}</p>
      {children && <p className="nv-vazio__texto">{children}</p>}
      {acao && <div className="nv-vazio__acao">{acao}</div>}
    </div>
  );
}

// Loading placeholders: grey shapes in the layout of what is coming, with a soft shimmer
// (still for prefers-reduced-motion). Screen readers hear the label once, not the shapes.
export function Skeleton({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return <span className={`nv-skeleton ${className}`} style={style} aria-hidden="true" />;
}

export function Carregando({ rotulo = 'Carregando…', className = '', children }: { rotulo?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className} role="status" aria-live="polite" aria-busy="true">
      <span className="nv-sr-only">{rotulo}</span>
      {children}
    </div>
  );
}

// A section still downloading (a microfrontend): eyebrow, title, two lines of text and a block.
export function SecaoSkeleton() {
  return (
    <Carregando className="nv-skeleton-secao">
      <Skeleton className="nv-skeleton-secao__eyebrow" />
      <Skeleton className="nv-skeleton-secao__titulo" />
      <Skeleton className="nv-skeleton-secao__linha" />
      <Skeleton className="nv-skeleton-secao__linha nv-skeleton-secao__linha--curta" />
      <Skeleton className="nv-skeleton-secao__bloco" />
    </Carregando>
  );
}

// An <img> that shows the skeleton shimmer in its own box until the picture arrives, then fades it in.
// Used where photos change in place (gift list pages, galleries, the photo viewer), so a slow image
// is a soft placeholder instead of an empty square. Same props as <img>.
// A picture already in the cache shows at once, with no shimmer and no fade: components that remount
// their images (the album's turning pages) would otherwise flash, and in Safari the fade's own layer
// is drawn over 3D-transformed siblings.
type EstadoImagem = 'carregando' | 'entrando' | 'pronta';
export function Imagem({ className = '', onLoad, onError, src, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const ref = useRef<HTMLImageElement>(null);
  const [estado, setEstado] = useState<EstadoImagem>('carregando');

  // Before paint: a new src starts over, unless the browser already has it decoded.
  useLayoutEffect(() => {
    const img = ref.current;
    setEstado(img && img.complete && img.naturalWidth > 0 ? 'pronta' : 'carregando');
  }, [src]);

  const chegou = () => setEstado((e) => (e === 'carregando' ? 'entrando' : e));
  return (
    <img
      ref={ref}
      src={src}
      {...props}
      className={`${className} nv-imagem is-${estado}`}
      onLoad={(e) => {
        chegou();
        onLoad?.(e);
      }}
      onError={(e) => {
        chegou();
        onError?.(e);
      }}
    />
  );
}
