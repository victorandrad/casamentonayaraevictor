import { SectionHeader, paletaTraje } from '@nv/shared';
import './evento.css';

export default function Traje() {
  return (
    <section id="traje" className="nv-section">
      <div className="nv-container--narrow traje">
        <SectionHeader eyebrow="Dress code" title="Traje" />
        <p className="nv-italic traje__style">Esporte fino</p>
        <p className="traje__text">
          Pedimos que reservem o tom branco e off-white para a noiva. Uma paleta em tons suaves e terrosos combina
          lindamente com a nossa celebração.
        </p>
        <div className="traje__palette">
          {paletaTraje.map(([cor, borda]) => (
            <span key={cor} style={{ background: cor, borderColor: borda }} />
          ))}
        </div>
      </div>
    </section>
  );
}
