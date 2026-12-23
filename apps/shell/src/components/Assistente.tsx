import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Icon, locais, useConvite } from '@nv/shared';
import { api, errorMessage } from '@nv/shared/api';
import type { ChatInput, MensagemChat } from '@nv/shared/types';
import './assistente.css';

const SUGESTOES = ['Que horas é a cerimônia?', 'Como chego à igreja?', 'Qual é o traje?', 'Como confirmo a presença?'];
const MAX_PERGUNTA = 500;
// How many messages go along with each question (odd: starts and ends with the guest).
const MAX_CONTEXTO = 11;

const comMouse = () => matchMedia('(pointer: fine)').matches;

// Map addresses become a short link; any other address stays as plain text.
const MAPA = /(https:\/\/www\.google\.com\/maps\/[^\s)]*[^\s).,;])/;

function Texto({ texto }: { texto: string }) {
  return texto
    .replaceAll('**', '')
    .split(MAPA)
    .map((parte, i) =>
      i % 2 === 1 ? (
        <a key={i} href={parte} target="_blank" rel="noopener noreferrer">
          {parte === locais.cerimonia.maps ? 'Abrir o mapa da igreja' : 'Abrir o mapa'}
        </a>
      ) : (
        parte
      ),
    );
}

// The assistant: a floating button that opens a small conversation. It only shows when the couple has it
// on. Nothing is stored: the conversation lives in this component and starts over when another invite is
// opened, because the answers may hold what only that invite may know.
export function Assistente() {
  const convite = useConvite();
  const [disponivel, setDisponivel] = useState(false);
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    const controle = new AbortController();
    api<{ disponivel: boolean }>('/public/chat', { signal: controle.signal })
      .then((r) => setDisponivel(r.disponivel))
      .catch(() => {}); // unreachable: the site simply goes without it
    return () => controle.abort();
  }, []);

  if (!disponivel || /checkin=|scanner/.test(location.hash)) return null;
  return <Conversa key={convite?.codigo ?? ''} codigo={convite?.codigo} aberto={aberto} onAbrir={setAberto} />;
}

function Conversa({ codigo, aberto, onAbrir }: { codigo?: string; aberto: boolean; onAbrir: (aberto: boolean) => void }) {
  const [mensagens, setMensagens] = useState<MensagemChat[]>([]);
  const [texto, setTexto] = useState('');
  const [esperando, setEsperando] = useState(false);
  const [erro, setErro] = useState('');
  const botao = useRef<HTMLButtonElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const janela = useRef<HTMLElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const pedido = useRef<AbortController | null>(null);

  // Another invite opened (this component is replaced): an answer on its way belongs to the old one.
  useEffect(() => () => pedido.current?.abort(), []);
  // On a phone, focusing the field would open the keyboard over the suggestions: the window gets it instead.
  useEffect(() => {
    if (aberto) (comMouse() ? campo : janela).current?.focus({ preventScroll: true });
  }, [aberto]);
  // Phone keyboards cover the page instead of shrinking it: the window sits above them.
  useEffect(() => {
    const visivel = window.visualViewport;
    if (!aberto || !visivel) return;
    const ajustar = () => {
      const teclado = visivel.scale > 1 ? 0 : Math.max(0, window.innerHeight - visivel.height - visivel.offsetTop);
      janela.current?.style.setProperty('--teclado', `${Math.round(teclado)}px`);
    };
    ajustar();
    visivel.addEventListener('resize', ajustar);
    visivel.addEventListener('scroll', ajustar);
    return () => {
      visivel.removeEventListener('resize', ajustar);
      visivel.removeEventListener('scroll', ajustar);
    };
  }, [aberto]);
  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight });
  }, [mensagens, esperando, erro, aberto]);

  const fechar = () => {
    onAbrir(false);
    // The button is back only after this render.
    requestAnimationFrame(() => botao.current?.focus({ preventScroll: true }));
  };

  const perguntar = async (pergunta: string) => {
    const limpa = pergunta.trim();
    if (!limpa || esperando) return;
    const conversa: MensagemChat[] = [...mensagens, { de: 'convidado', texto: limpa }];
    setMensagens(conversa);
    setTexto('');
    setErro('');
    setEsperando(true);
    const controle = new AbortController();
    pedido.current = controle;
    try {
      const body: ChatInput = { codigo, mensagens: conversa.slice(-MAX_CONTEXTO).map((m) => ({ ...m, texto: m.texto.slice(0, 2000) })) };
      const resposta = await api<{ texto: string }>('/public/chat', { method: 'POST', body, signal: controle.signal });
      setMensagens([...conversa, { de: 'assistente', texto: resposta.texto }]);
    } catch (error) {
      if (controle.signal.aborted) return;
      // The question goes back to the field, so trying again is one tap.
      setMensagens(mensagens);
      setTexto(limpa);
      setErro(errorMessage(error));
    }
    setEsperando(false);
    if (comMouse()) campo.current?.focus({ preventScroll: true });
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    perguntar(texto);
  };
  const aoTeclar = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      perguntar(texto);
    }
  };

  if (!aberto) {
    return (
      <button ref={botao} type="button" className="assistente-botao" onClick={() => onAbrir(true)}>
        <Icon name="chat" size={22} />
        <span>Dúvidas?</span>
      </button>
    );
  }

  return (
    <section
      ref={janela}
      className="assistente"
      role="dialog"
      aria-labelledby="assistente-titulo"
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Escape' && fechar()}
    >
      <header className="assistente__topo">
        <div>
          <h2 id="assistente-titulo">Tire suas dúvidas</h2>
          <p>Respostas por inteligência artificial</p>
        </div>
        <button type="button" className="assistente__fechar" onClick={fechar} aria-label="Fechar o assistente">
          <Icon name="close" size={20} />
        </button>
      </header>

      <div ref={lista} className="assistente__lista" role="log" aria-live="polite" tabIndex={0} aria-label="Conversa">
        <p className="assistente__fala">Olá! Posso ajudar com o horário, o endereço, o traje, os presentes e a confirmação de presença.</p>
        {mensagens.length === 0 && !esperando && (
          <div className="assistente__sugestoes">
            {SUGESTOES.map((s) => (
              <button key={s} type="button" onClick={() => perguntar(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {mensagens.map((m, i) => (
          <p key={i} className={m.de === 'convidado' ? 'assistente__fala assistente__fala--convidado' : 'assistente__fala'}>
            <span className="nv-sr-only">{m.de === 'convidado' ? 'Você: ' : 'Assistente: '}</span>
            {m.de === 'assistente' ? <Texto texto={m.texto} /> : m.texto}
          </p>
        ))}
        {esperando && (
          <p className="assistente__fala assistente__escrevendo">
            <span className="nv-sr-only">Escrevendo a resposta…</span>
            <i aria-hidden />
            <i aria-hidden />
            <i aria-hidden />
          </p>
        )}
        {erro && (
          <p className="assistente__erro" role="alert">
            {erro}
          </p>
        )}
      </div>

      <form className="assistente__form" onSubmit={enviar}>
        <textarea
          ref={campo}
          className="nv-input"
          rows={1}
          maxLength={MAX_PERGUNTA}
          placeholder="Escreva a sua pergunta"
          aria-label="Sua pergunta"
          enterKeyHint="send"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={aoTeclar}
        />
        <button type="submit" className="assistente__enviar" disabled={!texto.trim() || esperando} aria-label="Enviar pergunta">
          <Icon name="plane" size={20} />
        </button>
      </form>
      <p className="assistente__nota">Pode errar: na dúvida, fale com os noivos. Não escreva dados pessoais.</p>
    </section>
  );
}
