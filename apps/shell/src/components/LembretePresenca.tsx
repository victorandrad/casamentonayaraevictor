import { useEffect, useState } from 'react';
import { Icon, nomesDoConvite, useConsentimento, useConvite } from '@nv/shared';

// Reminder to answer the RSVP: it stays until the invite has an answer (going or not), with no way to
// dismiss it. It waits for the cookie notice and steps aside while the RSVP section is on screen; the
// opening map and the invite letter sit above it.
export function LembretePresenca() {
  const convite = useConvite();
  const consentimento = useConsentimento();
  const [pronto, setPronto] = useState(false);
  const [noRsvp, setNoRsvp] = useState(false);

  // A moment after arriving, so it doesn't jump at the guest with the page.
  useEffect(() => {
    const t = window.setTimeout(() => setPronto(true), 4000);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    let observador: IntersectionObserver | null = null;
    const ligar = () => {
      const secao = document.getElementById('presenca');
      if (!secao) return false;
      observador = new IntersectionObserver(([e]) => setNoRsvp(e.isIntersecting), { threshold: 0.15 });
      observador.observe(secao);
      return true;
    };
    // The RSVP is a remote and may not be on the page yet.
    const espera = ligar() ? null : window.setInterval(() => ligar() && espera !== null && window.clearInterval(espera), 1000);
    return () => {
      if (espera !== null) window.clearInterval(espera);
      observador?.disconnect();
    };
  }, []);

  const portaria = /checkin=|scanner/.test(location.hash);
  if (!pronto || noRsvp || portaria || consentimento === null || convite?.resposta) return null;

  const varios = (convite?.integrantes.length ?? 0) > 1;
  return (
    <aside className="shell-lembrete" role="status" aria-labelledby="shell-lembrete-titulo">
      <span className="shell-lembrete__icone" aria-hidden>
        <Icon name="envelope" size={20} />
      </span>
      <div>
        <p id="shell-lembrete-titulo" className="shell-lembrete__titulo">
          {convite ? `${nomesDoConvite(convite)}, ${varios ? 'vocês vêm' : 'você vem'}?` : 'Já confirmou sua presença?'}
        </p>
        <p className="shell-lembrete__texto">
          {convite
            ? varios
              ? 'Ainda falta a sua resposta. Conte para a gente quem vai e quem não poderá ir.'
              : 'Ainda falta a sua resposta. Conte para a gente se você vem.'
            : 'Abra o seu convite com o código impresso e conte para a gente se você vem.'}
        </p>
        <div className="shell-lembrete__acoes">
          <a href="#presenca" className="nv-btn" onClick={() => setNoRsvp(true)}>
            Confirmar presença
          </a>
        </div>
      </div>
    </aside>
  );
}
