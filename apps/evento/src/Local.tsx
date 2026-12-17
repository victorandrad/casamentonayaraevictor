import { useState } from 'react';
import { locais, MapsLink, salvarConsentimento, SectionHeader, useConsentimento, useConvite } from '@nv/shared';
import './evento.css';

export default function Local() {
  // The Google embed sets Google's cookies: it only loads once the guest allows it.
  const consentimento = useConsentimento();
  // Only invites marked for the reception get its address; everyone else sees the ceremony.
  const recepcao = useConvite()?.recepcao ?? null;
  // With both venues, the guest switches the map between them (the reception first: the church is easy to find).
  const [verCerimonia, setVerCerimonia] = useState(false);
  const mapa = recepcao && !verCerimonia ? recepcao : locais.cerimonia;
  return (
    <section id="local" className="nv-section">
      <div className="nv-container">
        <SectionHeader eyebrow="Como chegar" title="Local" />
        <div className="local-grid">
          <div>
            {recepcao && (
              <div className="local-abas" role="group" aria-label="Mostrar no mapa">
                {(
                  [
                    [true, 'Cerimônia'],
                    [false, 'Recepção'],
                  ] as const
                ).map(([cerimonia, rotulo]) => (
                  <button
                    key={rotulo}
                    type="button"
                    className={verCerimonia === cerimonia ? 'local-abas__btn is-active' : 'local-abas__btn'}
                    aria-pressed={verCerimonia === cerimonia}
                    onClick={() => setVerCerimonia(cerimonia)}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
            )}
            {consentimento?.mapa ? (
              <iframe
                title={`${mapa.nome} no mapa`}
                src={mapa.embed}
                className="local-map"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            ) : (
              <div className="local-map local-map--bloqueado">
                <p>O mapa é carregado do Google, que pode usar cookies próprios.</p>
                <button className="nv-btn-outline" onClick={() => salvarConsentimento({ ...consentimento, mapa: true })}>
                  Permitir e mostrar o mapa
                </button>
              </div>
            )}
          </div>
          <div>
            <h3 className="local-title">Cerimônia</h3>
            <p className="local-text">{locais.cerimonia.descricao}</p>
            {recepcao && (
              <>
                <h3 className="local-title">Recepção</h3>
                <p className="local-text">{recepcao.descricao}</p>
              </>
            )}
            <div className="local-links">
              <MapsLink href={locais.cerimonia.maps}>Cerimônia</MapsLink>
              {recepcao && <MapsLink href={recepcao.maps}>Recepção</MapsLink>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
