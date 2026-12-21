import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  aoMudarConvite,
  casamento,
  codigoLembrado,
  esquecerConvite,
  Icon,
  lembrarConvite,
  nomesDoConvite,
  pedirCarta,
  SectionHeader,
} from '@nv/shared';
import { ApiError, errorMessage } from '@nv/shared/api';
import type { ConvitePublico } from '@nv/shared/types';
import { buscarConvite, hashParam, responderConvite } from './storage';
import { InviteQr } from './InviteQr';
import { LeitorConvite } from './LeitorConvite';
import './rsvp.css';

// Each member of the family is marked as going or not; open members ("Filho 1") get their name typed.
type Pessoa = { vai: boolean | null; nome: string };
type Form = { pessoas: Record<number, Pessoa>; mensagem: string };

const formVazio: Form = { pessoas: {}, mensagem: '' };
function formDe(c: ConvitePublico | null): Form {
  if (!c) return formVazio;
  return {
    pessoas: Object.fromEntries(
      c.integrantes.map((i) => [i.id, { vai: c.resposta ? i.vai : null, nome: i.livre && i.nome !== i.rotulo ? i.nome : '' }]),
    ),
    mensagem: c.resposta?.mensagem ?? '',
  };
}

// Scrolls to the RSVP section and keeps it aligned for a moment, since the
// sections above it (other microfrontends) may still be loading and push it
// down. Stops as soon as the guest scrolls or taps on their own.
function levarAteRsvp() {
  const secao = document.getElementById('presenca');
  if (!secao) return;
  let interagiu = false;
  const parar = () => (interagiu = true);
  const eventos = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
  eventos.forEach((ev) => window.addEventListener(ev, parar, { once: true, passive: true }));

  const alinhar = (comportamento: ScrollBehavior) => {
    if (!interagiu) secao.scrollIntoView({ behavior: comportamento, block: 'start' });
  };
  alinhar('smooth');
  // Re-align instantly if the page above changed height while loading. 'instant'
  // (not 'auto') so the site's CSS smooth scrolling doesn't turn it into an
  // animation that ends in the wrong place.
  [700, 1500, 2500].forEach((ms) => setTimeout(() => alinhar('instant'), ms));
  setTimeout(() => eventos.forEach((ev) => window.removeEventListener(ev, parar)), 3000);
}

export default function Rsvp() {
  const [convite, setConvite] = useState<ConvitePublico | null>(null);
  const [form, setForm] = useState<Form>(formVazio);
  const [editando, setEditando] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [lendoQr, setLendoQr] = useState(false);
  // The invite from the link or from an earlier visit is on its way: don't ask for the code meanwhile.
  const [abrindo, setAbrindo] = useState(() => codigoLembrado() !== null);
  const cartao = useRef<HTMLDivElement>(null);

  const aberto = useRef<ConvitePublico | null>(null);
  const mostrarConvite = (c: ConvitePublico | null) => {
    aberto.current = c;
    setConvite(c);
    setForm(formDe(c));
    setEditando(!c?.resposta);
    setErro('');
    if (!c) setCodigo('');
  };
  const abrirConvite = (c: ConvitePublico) => {
    mostrarConvite(c);
    lembrarConvite(c);
  };

  // Follows the invite if another section changes it.
  useEffect(
    () =>
      aoMudarConvite((c) => {
        if (c?.codigo !== aberto.current?.codigo) mostrarConvite(c);
      }),
    [],
  );

  // `carta`: the guest opened it just now (code or QR), so the invite letter shows again.
  const carregar = async (code: string, carta = false) => {
    setCarregando(true);
    setErro('');
    try {
      abrirConvite(await buscarConvite(code));
      if (carta) pedirCarta();
    } catch (error) {
      setErro(error instanceof ApiError && error.status === 404 ? 'Código não encontrado. Confira com os noivos.' : errorMessage(error));
    } finally {
      setCarregando(false);
    }
  };

  // Personal invite links look like https://site/#convite=NV-A1B2. The browser
  // can't jump there on its own (it isn't an element id), so bring the RSVP
  // section into view once the invite is loaded. Guests who opened their invite
  // on an earlier visit find it here already, without being taken anywhere.
  useEffect(() => {
    const doLink = hashParam('convite');
    if (doLink) {
      carregar(doLink)
        .then(levarAteRsvp)
        .finally(() => setAbrindo(false));
      return;
    }
    const lembrado = codigoLembrado();
    if (!lembrado) return;
    buscarConvite(lembrado)
      .then((c) => {
        if (!aberto.current) mostrarConvite(c);
      })
      .catch(() => {
        // deleted invite or offline: ask for the code
      })
      .finally(() => setAbrindo(false));
  }, []);

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    if (codigo.trim()) carregar(codigo, true);
  };

  const confirmar = async (e: FormEvent) => {
    e.preventDefault();
    if (!convite) return;
    const semEscolha = convite.integrantes.filter((i) => form.pessoas[i.id]?.vai == null);
    if (semEscolha.length) {
      return setErro(convite.integrantes.length === 1 ? 'Diga se você vai.' : 'Marque quem vai e quem não vai, para cada pessoa.');
    }
    const semNome = convite.integrantes.find((i) => i.livre && form.pessoas[i.id].vai && !form.pessoas[i.id].nome.trim());
    if (semNome) return setErro(`Escreva o nome de quem vai no lugar de “${semNome.rotulo}”.`);
    setCarregando(true);
    setErro('');
    try {
      const integrantes = convite.integrantes.map((i) => ({
        id: i.id,
        vai: !!form.pessoas[i.id].vai,
        ...(i.livre && form.pessoas[i.id].nome.trim() ? { nome: form.pessoas[i.id].nome.trim() } : {}),
      }));
      abrirConvite(await responderConvite(convite.codigo, { integrantes, mensagem: form.mensagem }));
      // The answer is shorter than the form: without this the guest is left looking at the middle of it.
      requestAnimationFrame(() => cartao.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (error) {
      setErro(errorMessage(error));
    } finally {
      setCarregando(false);
    }
  };

  const setPessoa = (id: number, dados: Partial<Pessoa>) => {
    setErro('');
    setForm((f) => ({ ...f, pessoas: { ...f.pessoas, [id]: { ...f.pessoas[id], ...dados } } }));
  };
  const marcarTodos = (vai: boolean) => {
    setErro('');
    setForm((f) => ({ ...f, pessoas: Object.fromEntries(Object.entries(f.pessoas).map(([id, p]) => [id, { ...p, vai }])) }));
  };
  const vao = convite?.integrantes.filter((i) => i.vai) ?? [];
  const naoVao = convite?.integrantes.filter((i) => i.vai === false) ?? [];
  const respondeu = convite?.resposta && !editando;

  return (
    <section id="presenca" className="nv-section nv-section--alt">
      <div className="nv-container--form rsvp">
        <SectionHeader eyebrow="Confirme sua presença" title="RSVP">
          <p className="nv-lead">
            Sua confirmação nos ajuda muito na organização. Por favor, responda até <strong>{casamento.rsvpAte}</strong>.
          </p>
        </SectionHeader>

        {convite && (
          <div className="rsvp-ola">
            <p className="nv-italic rsvp-greeting">Olá, {nomesDoConvite(convite)}!</p>
            <button type="button" className="rsvp-trocar" onClick={esquecerConvite}>
              Não é o seu convite?
            </button>
          </div>
        )}

        {!convite && abrindo && (
          <div className="nv-card rsvp-abrindo" role="status">
            Abrindo o seu convite…
          </div>
        )}

        {!convite && !abrindo && (
          <form className="nv-card rsvp-card" onSubmit={buscar}>
            <p className="rsvp-help">
              Abra o seu convite para ver todos os detalhes e confirmar a presença. Leia o QR Code impresso nele ou
              digite o código.
            </p>
            <button type="button" className="nv-btn-outline rsvp-qr-btn" onClick={() => setLendoQr(true)}>
              <Icon name="camera" size={18} /> Ler QR Code do convite
            </button>
            <div className="rsvp-ou" aria-hidden>
              <span>ou digite</span>
            </div>
            <label className="nv-label" htmlFor="rsvp-codigo">
              Código do convite
            </label>
            <input
              id="rsvp-codigo"
              className="nv-input rsvp-code-input"
              value={codigo}
              onChange={(e) => {
                setCodigo(e.target.value);
                setErro('');
              }}
              placeholder="Ex: NV-A1B2"
              autoComplete="off"
            />
            {erro && <p className="rsvp-error" role="alert">{erro}</p>}
            <button type="submit" className="nv-btn nv-btn--block" disabled={carregando}>
              {carregando ? 'Abrindo…' : 'Abrir meu convite'}
            </button>
          </form>
        )}

        {lendoQr && (
          <LeitorConvite
            onFechar={() => setLendoQr(false)}
            onCodigo={(code) => {
              setLendoQr(false);
              setCodigo(code);
              // Keep the personal link in the address bar, like opening it directly.
              history.replaceState(null, '', `${location.pathname}${location.search}#convite=${code}`);
              carregar(code, true);
            }}
          />
        )}

        {convite && respondeu && (
          <div ref={cartao} className="nv-card rsvp-done nv-fade-up">
            <div className="rsvp-done__icon">
              <Icon name="envelope" size={34} />
            </div>
            <h3 className="rsvp-done__title">
              {convite.resposta!.status === 'sim' ? 'Presença confirmada!' : 'Resposta recebida'}
            </h3>
            <p className="rsvp-done__text">
              {convite.resposta!.status === 'sim'
                ? `Mal podemos esperar para celebrar com ${vao.length > 1 ? 'vocês' : 'você'}.`
                : 'Sentiremos sua falta. Obrigado por nos avisar com carinho.'}
            </p>
            {convite.integrantes.length > 1 && (
              <div className="rsvp-quem">
                {vao.length > 0 && (
                  <p>
                    <span>{vao.length === 1 ? 'Vai' : `Vão ${vao.length}`}</span>
                    {vao.map((i) => i.nome).join(', ')}
                  </p>
                )}
                {naoVao.length > 0 && (
                  <p>
                    <span>Não {naoVao.length === 1 ? 'vai' : 'vão'}</span>
                    {naoVao.map((i) => i.nome).join(', ')}
                  </p>
                )}
              </div>
            )}
            {convite.resposta!.status === 'sim' && (
              <div className="rsvp-invite">
                <p className="nv-eyebrow">Seu convite digital</p>
                <InviteQr code={convite.codigo} />
                <p className="rsvp-invite__code">{convite.codigo}</p>
                <p className="rsvp-invite__hint">
                  É o mesmo QR Code do seu convite impresso. Na entrada, apresente um dos dois para validar sua presença.
                </p>
              </div>
            )}
            <button className="nv-btn-ghost" onClick={() => setEditando(true)}>
              Editar resposta
            </button>
          </div>
        )}

        {convite && !respondeu && (
          <form className="nv-card rsvp-card" onSubmit={confirmar}>
            <div className="rsvp-quem-vai">
              <span className="nv-label">{convite.integrantes.length === 1 ? 'Você vai comparecer?' : 'Quem vai?'}</span>
              {convite.integrantes.length > 1 && (
                <span className="rsvp-atalhos">
                  <button type="button" onClick={() => marcarTodos(true)}>
                    Todos vão
                  </button>
                  <button type="button" onClick={() => marcarTodos(false)}>
                    Ninguém poderá ir
                  </button>
                </span>
              )}
            </div>
            <ul className="rsvp-pessoas">
              {convite.integrantes.map((i) => {
                const pessoa = form.pessoas[i.id] ?? { vai: null, nome: '' };
                const nome = i.livre ? pessoa.nome.trim() || i.rotulo : i.nome;
                return (
                  <li key={i.id} className={pessoa.vai ? 'rsvp-pessoa is-vai' : pessoa.vai === false ? 'rsvp-pessoa is-nao' : 'rsvp-pessoa'}>
                    <span className="rsvp-pessoa__nome">{nome}</span>
                    <span className="rsvp-pessoa__opcoes" role="group" aria-label={`${nome} vai?`}>
                      {(
                        [
                          [true, 'Vai'],
                          [false, 'Não vai'],
                        ] as const
                      ).map(([vai, rotulo]) => (
                        <button
                          key={rotulo}
                          type="button"
                          className={pessoa.vai === vai ? 'rsvp-choice__btn is-active' : 'rsvp-choice__btn'}
                          aria-pressed={pessoa.vai === vai}
                          onClick={() => setPessoa(i.id, { vai })}
                        >
                          {rotulo}
                        </button>
                      ))}
                    </span>
                    {i.livre && pessoa.vai && (
                      <input
                        className="nv-input rsvp-pessoa__input"
                        aria-label={`Nome de quem vai no lugar de ${i.rotulo}`}
                        placeholder={`Nome (${i.rotulo})`}
                        value={pessoa.nome}
                        maxLength={80}
                        onChange={(e) => setPessoa(i.id, { nome: e.target.value })}
                      />
                    )}
                  </li>
                );
              })}
            </ul>

            <label className="nv-label" htmlFor="rsvp-msg">
              Recado para os noivos (opcional)
            </label>
            <textarea
              id="rsvp-msg"
              className="nv-input"
              value={form.mensagem}
              onChange={(e) => setForm((f) => ({ ...f, mensagem: e.target.value }))}
              placeholder="Deixe uma mensagem carinhosa"
              maxLength={600}
              rows={3}
            />

            {erro && <p className="rsvp-error" role="alert">{erro}</p>}
            <button type="submit" className="nv-btn nv-btn--block" disabled={carregando}>
              {carregando ? 'Enviando…' : 'Confirmar resposta'}
            </button>
            {convite.resposta && (
              <button type="button" className="rsvp-trocar rsvp-trocar--cancelar" onClick={() => mostrarConvite(convite)} disabled={carregando}>
                Cancelar edição
              </button>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
