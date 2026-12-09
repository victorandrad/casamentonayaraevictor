import { Icon, Imagem } from '@nv/shared';
import type { Foto } from './fotos';

// The real photo when `src` is set, otherwise a soft placeholder with the caption.
// `carregar="eager"` where the photo is on screen right away (the album viewer).
export function FotoImagem({ foto, className = '', carregar = 'lazy' }: { foto: Foto; className?: string; carregar?: 'lazy' | 'eager' }) {
  return foto.src ? (
    <Imagem className={className} src={foto.src} alt={foto.alt ?? foto.legenda} loading={carregar} draggable={false} />
  ) : (
    <div className={`${className} galeria-placeholder`} role="img" aria-label={foto.legenda}>
      <Icon name="camera" size={30} />
      <span>{foto.legenda}</span>
    </div>
  );
}
