import { useState, type FormEvent, type ReactNode } from 'react';
import { avisarRecado, definirConvite, navegar, pedirPresentesNoCarrinho, useConvite } from '@nv/shared';
import { api, errorMessage, formatBRL } from '@nv/shared/api';
import type { AcaoAssistente, ConvitePublico, Recado, RecadoInput, RespostaInput } from '@nv/shared/types';

type Props = { acao: AcaoAssistente; feito: boolean; codigoCitado: string; onFeito: () => void; onConvite: (convite: ConvitePublico) => void };

// The card the assistant leaves in the conversation. Nothing happens until the guest taps its button, and
// then it goes through the same routes as the site's own forms.
export function AcaoDoAssistente({ acao, feito, codigoCitado, onFeito, onConvite }: Props) {
  const convite = useConvite();
  if (acao.tipo === 'recado') return <CartaoRecado inicial={acao} feito={feito} onFeito={onFeito} />;
  if (acao.tipo === 'carrinho') return <CartaoCarrinho itens={acao.itens} feito={feito} onFeito={onFeito} />;
  if (!convite) return <CartaoConvite inicial={codigoCitado} onConvite={onConvite} />;
  return <CartaoPresenca convite={convite} vai={acao.vai} feito={feito} onFeito={onFeito} />;
}

// One request at a time, with its error under the fields.
function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const enviar = async (acao: () => Promise<void>) => {
    setEnviando(true);
    setErro('');
    try {
      await acao();
    } catch (error) {
      setErro(errorMessage(error));
    } finally {
      setEnviando(false);
    }
  };
  return { enviando, erro, setErro, enviar };
}

function Cartao({ titulo, erro, onSubmit, children }: { titulo: string; erro: string; onSubmit: () => void; children: ReactNode }) {
  return (
    <form
      className="assistente-cartao"
      aria-label={titulo}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h3>{titulo}</h3>
      {children}
      {erro && (
        <p className="assistente__erro" role="alert">
          {erro}
        </p>
      )}
    </form>
  );
}

const Feito = ({ children }: { children: ReactNode }) => (
  <div className="assistente-cartao assistente-cartao--feito" role="status">
    {children}
  </div>
);

function CartaoConvite({ inicial, onConvite }: { inicial: string; onConvite: (convite: ConvitePublico) => void }) {
  const [codigo, setCodigo] = useState(inicial);
  const { enviando, erro, enviar } = useEnvio();
  return (
    <Cartao
      titulo="Abra o seu convite"
      erro={erro}
      onSubmit={() => enviar(async () => onConvite(await api<ConvitePublico>(`/public/convites/${encodeURIComponent(codigo.trim())}`)))}
    >
      <input
        className="nv-input"
        aria-label="Código do convite"
        placeholder="NV-A1B2"
        autoCapitalize="characters"
        autoComplete="off"
        minLength={3}
        maxLength={20}
        required
        value={codigo}
        onChange={(e) => setCodigo(e.target.value)}
      />
      <button type="submit" className="nv-btn" disabled={enviando || !codigo.trim()}>
        {enviando ? 'Abrindo…' : 'Abrir convite'}
      </button>
    </Cartao>
  );
}

function CartaoPresenca({ convite, vai, feito, onFeito }: { convite: ConvitePublico; vai: boolean | null; feito: boolean; onFeito: () => void }) {
  const [pessoas, setPessoas] = useState(() =>
    convite.integrantes.map((i) => ({ ...i, vai: vai ?? (convite.resposta ? i.vai : null), nome: i.livre && i.nome === i.rotulo ? '' : i.nome })),
  );
  const { enviando, erro, setErro, enviar } = useEnvio();

  if (feito) {
    const vao = pessoas.filter((p) => p.vai).length;
    return <Feito>{vao === 0 ? '✓ Resposta enviada. Obrigado por avisar.' : `✓ Presença confirmada para ${vao} ${vao === 1 ? 'pessoa' : 'pessoas'}.`}</Feito>;
  }

  const mudar = (id: number, dados: { vai?: boolean; nome?: string }) => {
    setErro('');
    setPessoas((ps) => ps.map((p) => (p.id === id ? { ...p, ...dados } : p)));
  };
  const confirmar = () => {
    if (pessoas.some((p) => p.vai === null)) return setErro(pessoas.length === 1 ? 'Diga se você vai.' : 'Marque quem vai e quem não vai.');
    const semNome = pessoas.find((p) => p.livre && p.vai && !p.nome.trim());
    if (semNome) return setErro(`Escreva o nome de quem vai no lugar de “${semNome.rotulo}”.`);
    enviar(async () => {
      const body: RespostaInput = {
        integrantes: pessoas.map((p) => ({ id: p.id, vai: !!p.vai, ...(p.livre && p.nome.trim() ? { nome: p.nome.trim() } : {}) })),
        mensagem: convite.resposta?.mensagem ?? '', // the note left with an earlier answer stays
      };
      const novo = await api<ConvitePublico>(`/public/convites/${encodeURIComponent(convite.codigo)}/resposta`, { method: 'PUT', body });
      onFeito();
      definirConvite(novo);
    });
  };

  return (
    <Cartao titulo="Quem vem?" erro={erro} onSubmit={confirmar}>
      <ul className="assistente-cartao__pessoas">
        {pessoas.map((p) => {
          const nome = p.nome.trim() || p.rotulo || 'Convidado';
          return (
            <li key={p.id}>
              <span>{p.livre ? p.rotulo : nome}</span>
              <span className="assistente-cartao__opcoes" role="group" aria-label={`${nome} vai?`}>
                <button type="button" aria-pressed={p.vai === true} onClick={() => mudar(p.id, { vai: true })}>
                  Vai
                </button>
                <button type="button" aria-pressed={p.vai === false} onClick={() => mudar(p.id, { vai: false })}>
                  Não vai
                </button>
              </span>
              {p.livre && p.vai && (
                <input
                  className="nv-input"
                  aria-label={`Nome de quem vai no lugar de ${p.rotulo}`}
                  placeholder="Nome"
                  maxLength={80}
                  value={p.nome}
                  onChange={(e) => mudar(p.id, { nome: e.target.value })}
                />
              )}
            </li>
          );
        })}
      </ul>
      <button type="submit" className="nv-btn" disabled={enviando}>
        {enviando ? 'Enviando…' : 'Enviar resposta'}
      </button>
    </Cartao>
  );
}

function CartaoRecado({ inicial, feito, onFeito }: { inicial: { nome: string; mensagem: string }; feito: boolean; onFeito: () => void }) {
  const [nome, setNome] = useState(inicial.nome);
  const [mensagem, setMensagem] = useState(inicial.mensagem);
  const { enviando, erro, enviar } = useEnvio();
  if (feito) {
    return (
      <Feito>
        ✓ Recado publicado. <a href="#recados">Ver no mural</a>
      </Feito>
    );
  }
  const publicar = () =>
    enviar(async () => {
      const body: RecadoInput = { nome: nome.trim(), mensagem: mensagem.trim() };
      avisarRecado(await api<Recado>('/public/recados', { method: 'POST', body }));
      onFeito();
    });
  return (
    <Cartao titulo="Recado para o mural" erro={erro} onSubmit={publicar}>
      <textarea className="nv-input" aria-label="Recado" rows={3} maxLength={600} required value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
      <input className="nv-input" aria-label="Seu nome" placeholder="Seu nome" maxLength={80} required value={nome} onChange={(e) => setNome(e.target.value)} />
      <button type="submit" className="nv-btn" disabled={enviando || !nome.trim() || !mensagem.trim()}>
        {enviando ? 'Publicando…' : 'Publicar no mural'}
      </button>
    </Cartao>
  );
}

function CartaoCarrinho({ itens, feito, onFeito }: { itens: Extract<AcaoAssistente, { tipo: 'carrinho' }>['itens']; feito: boolean; onFeito: () => void }) {
  const [erro, setErro] = useState('');
  if (feito) {
    return (
      <Feito>
        ✓ No carrinho.{' '}
        <button type="button" onClick={() => navegar('/presentear')}>
          Ver o carrinho
        </button>
      </Feito>
    );
  }
  const adicionar = () => {
    const adicionados = pedirPresentesNoCarrinho(itens.map(({ id, quantidade }) => ({ id, quantidade })));
    if (adicionados === null) setErro('Não consegui adicionar agora. Tente pela seção Presentes.');
    else if (adicionados === 0) setErro('Esses presentes já estão no seu carrinho ou acabaram de ser escolhidos por outra pessoa.');
    else onFeito();
  };
  return (
    <Cartao titulo="Adicionar ao carrinho" erro={erro} onSubmit={adicionar}>
      <ul className="assistente-cartao__itens">
        {itens.map((i) => (
          <li key={i.id}>
            <span>
              {i.quantidade > 1 && `${i.quantidade}× `}
              {i.nome}
            </span>
            <strong>{formatBRL(i.valorCentavos * i.quantidade)}</strong>
          </li>
        ))}
      </ul>
      <button type="submit" className="nv-btn">
        Pôr no carrinho
      </button>
    </Cartao>
  );
}
