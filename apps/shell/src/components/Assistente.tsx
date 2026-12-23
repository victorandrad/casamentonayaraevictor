import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { definirConvite, Icon, locais, useConvite } from '@nv/shared';
import { api, errorMessage } from '@nv/shared/api';
import type { AcaoAssistente, ChatInput, ConvitePublico, RespostaChat } from '@nv/shared/types';
import { AcaoDoAssistente } from './AcaoDoAssistente';
import './assistente.css';

const SUGESTOES = ['Que horas é a cerimônia?', 'Como chego à igreja?', 'Qual é o traje?', 'Quero confirmar presença', 'Quero deixar um recado'];
const MAX_PERGUNTA = 500;
// How many messages go along with each question (odd: starts and ends with the guest).
const MAX_CONTEXTO = 11;

type Mensagem = { de: 'convidado' | 'assistente'; texto: string; acao?: AcaoAssistente; feito?: boolean };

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
  // An invite opened by the assistant's own card: its new conversation starts at the answer.
  const [peloCartao, setPeloCartao] = useState<string | null>(null);

  useEffect(() => {
    const controle = new AbortController();
    api<{ disponivel: boolean }>('/public/chat', { signal: controle.signal })
      .then((r) => setDisponivel(r.disponivel))
      .catch(() => {}); // unreachable: the site simply goes without it
    return () => controle.abort();
  }, []);

  if (!disponivel || /checkin=|scanner/.test(location.hash)) return null;
  const abrirConvite = (novo: ConvitePublico) => {
    setPeloCartao(novo.codigo);
    definirConvite(novo);
  };
  return (
    <Conversa
      key={convite?.codigo ?? ''}
      codigo={convite?.codigo}
      inicio={convite && convite.codigo === peloCartao ? CONVITE_ABERTO : []}
      aberto={aberto}
      onAbrir={setAberto}
      onConvite={abrirConvite}
    />
  );
}

const CONVITE_ABERTO: Mensagem[] = [{ de: 'assistente', texto: 'Abri o seu convite. Quem vem?', acao: { tipo: 'presenca', vai: null } }];

type ConversaProps = {
  codigo?: string;
  inicio: Mensagem[];
  aberto: boolean;
  onAbrir: (aberto: boolean) => void;
  onConvite: (convite: ConvitePublico) => void;
};

// The last messages as the API takes them: from a guest's one on, and of a card only what became of it.
function paraEnviar(conversa: Mensagem[]): ChatInput['mensagens'] {
  const ultimas = conversa.slice(-MAX_CONTEXTO);
  return ultimas
    .slice(ultimas.findIndex((m) => m.de === 'convidado'))
    .map(({ de, texto, acao, feito }) => ({ de, texto: texto.slice(0, 2000), ...(acao ? { acao: { tipo: acao.tipo, feito: !!feito } } : {}) }));
}

function Conversa({ codigo, inicio, aberto, onAbrir, onConvite }: ConversaProps) {
  const [mensagens, setMensagens] = useState<Mensagem[]>(inicio);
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
    const conversa: Mensagem[] = [...mensagens, { de: 'convidado', texto: limpa }];
    setMensagens(conversa);
    setTexto('');
    setErro('');
    setEsperando(true);
    const controle = new AbortController();
    pedido.current = controle;
    try {
      const body: ChatInput = { codigo, mensagens: paraEnviar(conversa) };
      const resposta = await api<RespostaChat>('/public/chat', { method: 'POST', body, signal: controle.signal });
      setMensagens((ms) => [...ms, { de: 'assistente', ...resposta }]);
    } catch (error) {
      if (controle.signal.aborted) return;
      // The question goes back to the field, so trying again is one tap.
      setMensagens((ms) => ms.slice(0, -1));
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

      <div
        ref={lista}
        className="assistente__lista"
        role="log"
        aria-live="polite"
        tabIndex={0}
        aria-label="Conversa"
        // On a phone the window covers the section a link leads to.
        onClick={(e) => !comMouse() && (e.target as Element).closest('a[href^="#"]') && onAbrir(false)}
      >
        <p className="assistente__fala">Olá! Posso tirar dúvidas sobre o casamento, confirmar a sua presença e deixar um recado no mural.</p>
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
          <Fragment key={i}>
            <p className={m.de === 'convidado' ? 'assistente__fala assistente__fala--convidado' : 'assistente__fala'}>
              <span className="nv-sr-only">{m.de === 'convidado' ? 'Você: ' : 'Assistente: '}</span>
              {m.de === 'assistente' ? <Texto texto={m.texto} /> : m.texto}
            </p>
            {m.acao && (
              <AcaoDoAssistente
                acao={m.acao}
                feito={!!m.feito}
                codigoCitado={mensagens[i - 1]?.texto.match(/\bNV-?[A-Z0-9]{4}\b/i)?.[0] ?? ''}
                onFeito={() => setMensagens((ms) => ms.map((outra, n) => (n === i ? { ...outra, feito: true } : outra)))}
                onConvite={onConvite}
              />
            )}
          </Fragment>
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
      <p className="assistente__nota">Pode errar: na dúvida, fale com os noivos.</p>
    </section>
  );
}
