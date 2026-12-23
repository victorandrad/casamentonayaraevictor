import { lazy, useEffect, useState } from 'react';
import { useCaminho } from '@nv/shared';
import { RemoteSlot } from './RemoteSlot';
import { Nav } from './components/Nav';
import { Hero } from './components/Hero';
import { Countdown } from './components/Countdown';
import { Verse } from './components/Verse';
import { Petals } from './components/Petals';
import { Footer } from './components/Footer';
import { MapaMaroto } from './components/MapaMaroto';
import { Assistente } from './components/Assistente';
import { AvisoCookies } from './components/AvisoCookies';
import { LembretePresenca } from './components/LembretePresenca';
import { ancorarAoCarregar, abreNumaSecao, linksDeSecaoSemHash } from './ancora';

const Evento = lazy(() => import('evento/Evento'));
const Traje = lazy(() => import('evento/Traje'));
const Local = lazy(() => import('evento/Local'));
const Rsvp = lazy(() => import('rsvp/Rsvp'));
const Portaria = lazy(() => import('rsvp/Portaria'));
const Presentes = lazy(() => import('presentes/Presentes'));
const Presentear = lazy(() => import('presentes/Presentear'));
const Galeria = lazy(() => import('mural/Galeria'));
const Recados = lazy(() => import('mural/Recados'));
const FotosConvidados = lazy(() => import('mural/FotosConvidados'));
const PreviaFotosConvidados = lazy(() => import('mural/PreviaFotosConvidados'));
const Painel = lazy(() => import('painel/Painel'));

const MAPA_VISTO = 'nv_mapa_visto';

// The map opening shows on the first visit to the home page only: not for links that go straight to
// something (invite, check-in, a section, the return from payment). #mapa forces it.
function mostrarMapa(): boolean {
  if (location.hash === '#mapa') return true;
  if (location.pathname.replace(/\/+$/, '') !== '' || location.hash || abreNumaSecao || new URLSearchParams(location.search).has('pedido')) return false;
  try {
    return localStorage.getItem(MAPA_VISTO) !== '1';
  } catch {
    return false;
  }
}

export function App() {
  const [mapa, setMapa] = useState(mostrarMapa);
  const caminho = useCaminho().replace(/\/+$/, '');

  // A link to #mapa while the site is open plays the opening again.
  useEffect(() => {
    const aoMudar = () => {
      if (location.hash === '#mapa') {
        window.scrollTo({ top: 0, behavior: 'instant' });
        setMapa(true);
      }
    };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);
  // Sections stay out of the address: a link with #section (or a reload) lands in the right place even
  // though the remotes load after it, and in-page links scroll without writing #section.
  useEffect(() => (caminho === '' ? ancorarAoCarregar() : undefined), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(linksDeSecaoSemHash, []);

  // The couple's panel lives at /painel and replaces the public site.
  if (caminho === '/painel') {
    return <RemoteSlot name="painel/Painel" component={Painel} />;
  }
  // The gift checkout: its own pages (cart, details, payment, the order), without the site's menu.
  if (caminho === '/presentear' || caminho.startsWith('/presentear/')) {
    return (
      <>
        <RemoteSlot name="presentes/Presentear" component={Presentear} />
        <AvisoCookies />
      </>
    );
  }

  // Guests' photos from the party (QR code on the tables): its own page, like the checkout.
  if (caminho === '/fotos') {
    return (
      <>
        <RemoteSlot name="mural/FotosConvidados" component={FotosConvidados} />
        <AvisoCookies />
      </>
    );
  }

  const fecharMapa = () => {
    try {
      localStorage.setItem(MAPA_VISTO, '1');
    } catch {
      // storage blocked: it just shows again next time
    }
    if (location.hash === '#mapa') history.replaceState(null, '', location.pathname + location.search);
    setMapa(false);
  };

  const reverMapa = () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setMapa(true);
  };

  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Countdown />
        <Verse />
        <RemoteSlot name="evento/Evento" component={Evento} />
        <RemoteSlot name="rsvp/Rsvp" component={Rsvp} />
        <RemoteSlot name="presentes/Presentes" component={Presentes} />
        <RemoteSlot name="mural/Galeria" component={Galeria} />
        <RemoteSlot name="mural/PreviaFotosConvidados" component={PreviaFotosConvidados} />
        <RemoteSlot name="evento/Traje" component={Traje} />
        <RemoteSlot name="mural/Recados" component={Recados} />
        <RemoteSlot name="evento/Local" component={Local} />
      </main>
      <Footer onReverMapa={reverMapa} />
      <Petals />
      <RemoteSlot name="rsvp/Portaria" component={Portaria} />
      <AvisoCookies />
      {!mapa && <LembretePresenca />}
      {!mapa && <Assistente />}
      {mapa && <MapaMaroto onFim={fecharMapa} />}
    </>
  );
}
