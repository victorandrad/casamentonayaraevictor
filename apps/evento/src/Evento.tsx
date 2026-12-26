import { useCallback, useEffect, useState } from 'react';
import {
  Icon,
  locais,
  MapsLink,
  SectionHeader,
  useConvite,
  type IconName,
} from '@nv/shared';
import type { LocalEvento } from '@nv/shared/types';
import { Carta } from './Carta';
import './evento.css';

// Google Maps route from the church to the reception, for guests invited to both.
const endereco = (local: LocalEvento) => encodeURIComponent(local.linhas.join(', ').replaceAll(' · ', ', '));
const rota = (de: LocalEvento, para: LocalEvento) =>
  `https://www.google.com/maps/dir/?api=1&origin=${endereco(de)}&destination=${endereco(para)}&travelmode=driving`;

export default function Evento() {
  // The reception only shows up for invites marked for it (the API sends its address with the invite).
  // The invite is opened in the RSVP; without one, this section never hints that there is more to see.
  const convite = useConvite();
  const recepcao = convite?.recepcao ?? null;
  // Guests whose invite is for the ceremony only get a note about when to greet the couple.
  const soCerimonia = convite != null && recepcao == null;
  // The letter opens by itself only the first time an invite is opened (the API remembers); after that, from
  // its little envelope here. Answering the RSVP updates the same invite and doesn't reopen or close it.
  const [carta, setCarta] = useState<'nova' | 'reler' | null>(null);
  const codigo = convite?.codigo;
  const vista = convite?.cartaVista;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `vista` counts only at the moment the invite opens
  useEffect(() => setCarta(codigo === undefined || vista ? null : 'nova'), [codigo]);
  const fecharCarta = useCallback(() => setCarta(null), []);
  const cards: Array<{ icon: IconName; titulo: string; local: LocalEvento }> = [
    { icon: 'church', titulo: 'Cerimônia', local: locais.cerimonia },
    ...(recepcao ? [{ icon: 'cheers' as const, titulo: 'Recepção', local: recepcao }] : []),
  ];

  return (
    <section id="evento" className="nv-section">
      <div className="nv-container">
        <SectionHeader eyebrow="O grande dia" title={recepcao ? 'Cerimônia & Recepção' : 'Cerimônia'} />

        {convite && (
          <button type="button" className="evento-convite nv-fade-up" onClick={() => setCarta('reler')}>
            <span className="evento-convite__envelope" aria-hidden />
            <span className="evento-convite__texto">
              <span>Convite de</span>
              <strong>{convite.nome}</strong>
              <span className="evento-convite__ler">Ler a carta de novo</span>
            </span>
          </button>
        )}

        <div className={cards.length === 1 ? 'evento-grid evento-grid--um' : 'evento-grid evento-grid--roteiro'}>
          {cards.map(({ icon, titulo, local }, i) => (
            <div key={titulo} className="nv-card nv-arch evento-card nv-reveal">
              {cards.length > 1 && <span className="evento-card__passo">{i + 1}</span>}
              <div className="evento-card__icon">
                <Icon name={icon} size={34} />
              </div>
              <h3 className="evento-card__title">{titulo}</h3>
              <p className="evento-card__time">{local.horario}</p>
              <p className="evento-card__address">
                {local.linhas.map((linha) => (
                  <span key={linha}>{linha}</span>
                ))}
              </p>
              <MapsLink href={local.maps}>Como chegar</MapsLink>
            </div>
          ))}
        </div>

        {recepcao && (
          <p className="evento-rota nv-reveal">
            Ao fim da cerimônia, siga para a recepção.{' '}
            <a href={rota(locais.cerimonia, recepcao)} target="_blank" rel="noopener">
              Ver o caminho da igreja até a recepção
            </a>
          </p>
        )}
        {soCerimonia && <p className="evento-aviso nv-reveal">Os noivos receberão os cumprimentos após a cerimônia.</p>}
        {carta && convite && <Carta convite={convite} reler={carta === 'reler'} onFechar={fecharCarta} />}
      </div>
    </section>
  );
}
