import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  abrirConvitePorCodigo,
  aoPedirCarta,
  esquecerConvite,
  Icon,
  locais,
  MapsLink,
  pedirCarta,
  pedirLeituraDoQr,
  SectionHeader,
  useConvite,
  type IconName,
} from '@nv/shared';
import { ApiError, errorMessage } from '@nv/shared/api';
import type { LocalEvento } from '@nv/shared/types';
import { Carta, cartaJaVista } from './Carta';
import './evento.css';

// Google Maps route from the church to the reception, for guests invited to both.
const endereco = (local: LocalEvento) => encodeURIComponent(local.linhas.join(', ').replaceAll(' · ', ', '));
const rota = (de: LocalEvento, para: LocalEvento) =>
  `https://www.google.com/maps/dir/?api=1&origin=${endereco(de)}&destination=${endereco(para)}&travelmode=driving`;

// Guests who reach the site without their invite link see only the ceremony. This card lets them
// open their invite (code or QR). It never mentions the reception: guests not invited to it must not learn of it.
function AbrirConvite() {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [buscando, setBuscando] = useState(false);

  const buscar = async (e: FormEvent) => {
    e.preventDefault();
    if (!codigo.trim()) return;
    setBuscando(true);
    setErro('');
    try {
      await abrirConvitePorCodigo(codigo);
      pedirCarta();
    } catch (error) {
      setErro(error instanceof ApiError && error.status === 404 ? 'Código não encontrado. Confira no seu convite.' : errorMessage(error));
    } finally {
      setBuscando(false);
    }
  };

  return (
    <form className="nv-card evento-roteiro nv-reveal" onSubmit={buscar}>
      <div className="evento-roteiro__icon" aria-hidden>
        <Icon name="envelope" size={26} />
      </div>
      <h3 className="evento-roteiro__title">Abra o seu convite</h3>
      <p className="evento-roteiro__text">
        Digite o código impresso no seu convite ou leia o QR Code para ver os detalhes do seu dia.
      </p>
      <div className="evento-roteiro__campo">
        <label className="nv-sr-only" htmlFor="evento-codigo">
          Código do convite
        </label>
        <input
          id="evento-codigo"
          className="nv-input"
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value);
            setErro('');
          }}
          placeholder="Código do convite · Ex: NV-A1B2"
          autoComplete="off"
          autoCapitalize="characters"
        />
        <button type="submit" className="nv-btn" disabled={buscando}>
          {buscando ? 'Abrindo…' : 'Abrir convite'}
        </button>
      </div>
      {erro && (
        <p className="evento-roteiro__erro" role="alert">
          {erro}
        </p>
      )}
      <button type="button" className="nv-btn-ghost evento-roteiro__qr" onClick={pedirLeituraDoQr}>
        <Icon name="camera" size={16} /> Ler o QR Code do convite
      </button>
    </form>
  );
}

export default function Evento() {
  // The reception only shows up for invites marked for it (the API sends its address with the invite).
  const convite = useConvite();
  const recepcao = convite?.recepcao ?? null;
  // Guests whose invite is for the ceremony only get a note about when to greet the couple.
  const soCerimonia = convite != null && recepcao == null;
  // Every invite gets its letter the first time it is opened on this device, and again whenever the
  // guest opens it by code or QR.
  const [carta, setCarta] = useState(false);
  useEffect(() => {
    if (convite && !cartaJaVista(convite.codigo)) setCarta(true);
  }, [convite]);
  useEffect(() => aoPedirCarta(() => setCarta(true)), []);
  const fecharCarta = useCallback(() => setCarta(false), []);
  const cards: Array<{ icon: IconName; titulo: string; local: LocalEvento }> = [
    { icon: 'church', titulo: 'Cerimônia', local: locais.cerimonia },
    ...(recepcao ? [{ icon: 'cheers' as const, titulo: 'Recepção', local: recepcao }] : []),
  ];

  return (
    <section id="evento" className="nv-section">
      <div className="nv-container">
        <SectionHeader eyebrow="O grande dia" title={recepcao ? 'Cerimônia & Recepção' : 'Cerimônia'} />

        {convite && (
          <div className="evento-convite nv-fade-up">
            <p className="evento-convite__nome">
              Convite de <strong>{convite.nome}</strong>
            </p>
            {recepcao && (
              <p className="evento-convite__etapas">
                <span>
                  <Icon name="church" size={15} /> Cerimônia
                </span>
                <span>
                  <Icon name="cheers" size={15} /> Recepção
                </span>
              </p>
            )}
            <button type="button" className="evento-convite__trocar" onClick={() => setCarta(true)}>
              Rever a carta
            </button>
            <button type="button" className="evento-convite__trocar" onClick={esquecerConvite}>
              Não é o seu convite?
            </button>
          </div>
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
        {!convite && <AbrirConvite />}
        {carta && convite && <Carta convite={convite} onFechar={fecharCarta} />}
      </div>
    </section>
  );
}
