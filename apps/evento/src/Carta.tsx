import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { casamento, locais, manterNaSecao, nomesDoConvite } from '@nv/shared';
import { api } from '@nv/shared/api';
import type { ConvitePublico, LocalEvento } from '@nv/shared/types';
import './carta.css';

// Every invite arrives as a letter delivered by owl: a few envelopes fly across the screen, one
// lands, the guest breaks the wax seal and reads it. The text opens with every invite, but the owl and the
// envelope play only once per invite (the API remembers): after that, and with `reler` (the little letter in O grande dia), it goes
// straight to the text. Ceremony-only letters never mention the reception: those guests must not learn of it.
type Fase = 'chegando' | 'fechada' | 'virada' | 'abrindo' | 'aberta';

const endereco = (local: LocalEvento) => local.linhas.join(' · ');

// The back of the envelope, drawn at its own 440 × 275 proportion. The side flaps start at the top corners and
// meet under the top flap, which reaches lower than they do: closed, nothing inside can be seen.
const Bolso = () => (
  <svg className="carta__bolso" viewBox="0 0 440 275" aria-hidden>
    <defs>
      <linearGradient id="carta-lateral-e" x1="0" x2="1">
        <stop offset="0" stopColor="#eadcb9" />
        <stop offset="1" stopColor="#dccaa0" />
      </linearGradient>
      <linearGradient id="carta-lateral-d" x1="1" x2="0">
        <stop offset="0" stopColor="#e6d7b2" />
        <stop offset="1" stopColor="#d8c59a" />
      </linearGradient>
      <linearGradient id="carta-base" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#f0e5c9" />
        <stop offset="1" stopColor="#e4d4af" />
      </linearGradient>
    </defs>
    <path fill="url(#carta-lateral-e)" d="M0 0 L224 150 L224 275 H6 Q0 275 0 269 Z" />
    <path fill="url(#carta-lateral-d)" d="M440 0 L216 150 L216 275 H434 Q440 275 440 269 Z" />
    <path
      className="carta__dobra"
      fill="url(#carta-base)"
      d="M1.5 273 L208 159 Q220 152 232 159 L438.5 273 Q437 275 434 275 H6 Q3 275 1.5 273 Z"
    />
  </svg>
);

const Aba = () => (
  <svg className="carta__aba" viewBox="0 0 440 182" aria-hidden>
    <defs>
      <linearGradient id="carta-aba" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#f5ebd3" />
        <stop offset="1" stopColor="#e3d2ab" />
      </linearGradient>
    </defs>
    <path fill="url(#carta-aba)" d="M6 0 H434 Q440 0 439 4 L234 173 Q220 184 206 173 L1 4 Q0 0 6 0 Z" />
    <path fill="none" stroke="rgba(140, 108, 60, 0.28)" d="M28 9 H412 L230 159 Q220 167 210 159 Z" />
  </svg>
);

export function Carta({ convite, reler, onFechar }: { convite: ConvitePublico; reler: boolean; onFechar: () => void }) {
  const recepcao = convite.recepcao;
  const calma = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Decided on opening, so nothing that changes meanwhile cuts the envelope's own ending short.
  const [soTexto] = useState(reler || convite.cartaVista);
  const [fase, setFase] = useState<Fase>(soTexto ? 'aberta' : calma ? 'fechada' : 'chegando');

  useEffect(() => {
    const anterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => {
      document.body.style.overflow = anterior;
      window.removeEventListener('keydown', esc);
    };
  }, [onFechar]);

  useEffect(() => {
    if (fase === 'chegando') {
      const t = setTimeout(() => setFase('fechada'), 2600);
      return () => clearTimeout(t);
    }
    if (fase === 'abrindo') {
      const t = setTimeout(() => setFase('aberta'), calma ? 0 : 1750);
      return () => clearTimeout(t);
    }
  }, [fase, calma]);

  // Read for the first time. If this fails, the animation just plays once more next time.
  const { codigo } = convite;
  useEffect(() => {
    if (fase !== 'aberta' || soTexto) return;
    api(`/public/convites/${encodeURIComponent(codigo)}/carta-vista`, { method: 'PUT' }).catch(() => {});
  }, [fase, soTexto, codigo]);

  const ir = (secao: string) => {
    onFechar();
    manterNaSecao(secao);
  };

  return createPortal(
    <div className={`carta carta--${fase}`} role="dialog" aria-modal="true" aria-label="Sua carta de convite">
      <button type="button" className="carta__fechar" onClick={onFechar} aria-label="Fechar a carta">
        ×
      </button>

      {fase === 'chegando' && (
        <div className="carta__revoada" aria-hidden>
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} className={`carta__voando carta__voando--${i + 1}`} />
          ))}
        </div>
      )}

      {/* Stays mounted while the letter unfolds, so the envelope can fall away behind it. */}
      {!soTexto && (fase !== 'aberta' || !calma) && (
        <div className="carta__cena" aria-hidden={fase === 'aberta'}>
          <div className="carta__envelope">
            <button
              type="button"
              className="carta__frente"
              onClick={() => setFase('virada')}
              disabled={fase !== 'fechada'}
              aria-label="Virar a carta"
            >
              <span className="carta__selo-postal" aria-hidden>
                <span>28</span>
                <span>08</span>
              </span>
              <span className="carta__sobrescrito">
                <span className="carta__para">{convite.nome}</span>
                <span>Na sala, com o celular na mão</span>
                <span>Rua dos Alfeneiros, nº 4</span>
                <span>Little Whinging · Surrey</span>
              </span>
            </button>
            <div className="carta__verso">
              <div className="carta__papel carta__papel--saindo" aria-hidden>
                <span>N &amp; V</span>
              </div>
              <Bolso />
              <Aba />
              <button
                type="button"
                className="carta__selo"
                onClick={() => setFase('abrindo')}
                disabled={fase !== 'virada'}
                aria-label="Romper o selo e abrir a carta"
              >
                N<i>&amp;</i>V
              </button>
            </div>
          </div>
          <p className="carta__dica" aria-live="polite">
            {fase === 'fechada' ? 'Toque na carta para virar' : fase === 'virada' ? 'Toque no selo para abrir' : ''}
          </p>
        </div>
      )}

      {fase === 'aberta' && (
        <article className="carta__papel carta__leitura">
          <header className="carta__brasao">
            <span className="carta__monograma">N &amp; V</span>
            <p>Casamento de {casamento.noiva} &amp; {casamento.noivo}</p>
          </header>

          <p className="carta__saudacao">{nomesDoConvite(convite)},</p>
          {recepcao ? (
            <p>
              temos o prazer de informar que o seu convite inclui a nossa <strong>recepção</strong>, logo depois da
              cerimônia. Seu lugar já está reservado.
            </p>
          ) : (
            <p>
              temos o prazer de informar que há {convite.integrantes.length > 1 ? 'lugares reservados para vocês' : 'um lugar reservado para você'}{' '}
              na <strong>cerimônia</strong> do nosso casamento, em {casamento.dataExtenso}.
            </p>
          )}

          <div className="carta__locais">
            <p>
              <em>Cerimônia · {locais.cerimonia.horario}</em>
              {endereco(locais.cerimonia)}
            </p>
            {recepcao && (
              <p>
                <em>Recepção · {recepcao.horario.toLowerCase()}</em>
                {endereco(recepcao)}
              </p>
            )}
          </div>

          <p className="carta__lista-titulo">{convite.integrantes.length > 1 ? 'Vocês vão' : 'Você vai'} precisar de:</p>
          <ul className="carta__lista">
            <li>traje esporte fino, em tons suaves e terrosos</li>
            <li>um lenço para as lágrimas de alegria</li>
            <li>o QR Code do convite, para a entrada</li>
            <li>muito carinho para celebrar com a gente</li>
          </ul>

          {convite.resposta ? (
            <p>Sua coruja já chegou: recebemos a resposta. Se algo mudar, dá para editá-la até <strong>{casamento.rsvpAte}</strong>.</p>
          ) : (
            <p>
              Aguardamos sua coruja — ou a confirmação aqui no site — até <strong>{casamento.rsvpAte}</strong>.
            </p>
          )}
          <p className="carta__assinatura">
            Com carinho,
            <span>
              {casamento.noiva} &amp; {casamento.noivo}
            </span>
          </p>

          <div className="carta__acoes">
            <button type="button" className="nv-btn" onClick={() => ir('presenca')}>
              {convite.resposta ? 'Ver minha resposta' : 'Confirmar presença'}
            </button>
            <button type="button" className="nv-btn-outline" onClick={() => ir('evento')}>
              Ver o roteiro
            </button>
          </div>
        </article>
      )}
    </div>,
    document.body,
  );
}
