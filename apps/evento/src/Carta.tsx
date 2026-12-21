import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { casamento, locais, manterNaSecao, nomesDoConvite } from '@nv/shared';
import type { ConvitePublico, LocalEvento } from '@nv/shared/types';
import './carta.css';

// Every invite arrives as a letter delivered by owl: a few envelopes fly across the screen, one
// lands, the guest breaks the wax seal and reads it. Shown once per invite on each device (and again
// from "Rever a carta" in O grande dia). Ceremony-only letters never mention the reception: those
// guests must not learn of it.
const VISTA = 'nv_carta_vista_';

export function cartaJaVista(codigo: string): boolean {
  try {
    return localStorage.getItem(VISTA + codigo) === '1';
  } catch {
    return true;
  }
}

function marcarVista(codigo: string) {
  try {
    localStorage.setItem(VISTA + codigo, '1');
  } catch {
    // storage blocked: the letter may show again next time, which is harmless
  }
}

type Fase = 'chegando' | 'fechada' | 'virada' | 'abrindo' | 'aberta';

const endereco = (local: LocalEvento) => local.linhas.join(' · ');

export function Carta({ convite, onFechar }: { convite: ConvitePublico; onFechar: () => void }) {
  const recepcao = convite.recepcao;
  const calma = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [fase, setFase] = useState<Fase>(calma ? 'fechada' : 'chegando');

  useEffect(() => {
    marcarVista(convite.codigo);
    const anterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => {
      document.body.style.overflow = anterior;
      window.removeEventListener('keydown', esc);
    };
  }, [convite.codigo, onFechar]);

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
      {(fase !== 'aberta' || !calma) && (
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
              <div className="carta__bolso" aria-hidden />
              <div className="carta__aba" aria-hidden />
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
