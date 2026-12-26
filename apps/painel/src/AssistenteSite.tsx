import { useState, type FormEvent } from 'react';
import { errorMessage } from '@nv/shared/api';
import type { AjustesAssistente, AssistenteAdmin } from '@nv/shared/types';
import { adminApi } from './adminApi';
import { useLoad } from './useLoad';

const carregar = () => adminApi<AssistenteAdmin>('/admin/assistente');

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// The site's assistant: the couple's Claude API key (checked and encrypted by the API, never shown
// again), on/off and how much it is being used.
export function AssistenteSite() {
  const { data, setData, erro, setErro } = useLoad(carregar);
  const [chave, setChave] = useState('');
  const [trocando, setTrocando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const executar = async (acao: () => Promise<AssistenteAdmin>) => {
    setOcupado(true);
    setErro('');
    try {
      setData(await acao());
      return true;
    } catch (error) {
      setErro(errorMessage(error));
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const salvou = await executar(() => adminApi<AssistenteAdmin>('/admin/assistente/chave', { method: 'PUT', body: { chave: chave.trim() } }));
    if (!salvou) return;
    setChave('');
    setTrocando(false);
  };
  const ajustar = (body: AjustesAssistente) => executar(() => adminApi<AssistenteAdmin>('/admin/assistente', { method: 'PATCH', body }));
  const remover = () => {
    if (!confirm('Remover a chave? O assistente some do site na hora.')) return;
    executar(() => adminApi<AssistenteAdmin>('/admin/assistente', { method: 'DELETE' }));
  };

  const pedindoChave = data && (!data.chave || trocando);

  return (
    <div className="painel-card painel-narrow">
      <h3 className="painel-h3">Assistente do site</h3>
      <p className="painel-hint">
        Uma janela de conversa que tira dúvidas dos convidados: data, horário, endereço, traje, presentes e confirmação. Também
        prepara a resposta de presença, um recado para o mural e presentes no carrinho, que só são enviados quando a pessoa toca no botão. A
        recepção só é citada para quem abriu um convite que a inclui. As conversas não ficam guardadas no
        site. Quem responde é o Claude Haiku 5.5, menos de US$ 0,001 por pergunta; as mais comuns têm
        resposta pronta e não gastam nada.
      </p>
      {erro && (
        <p className="painel-alert" role="alert">
          {erro}
        </p>
      )}

      {data?.chave && (
        <>
          <label className="painel-checkbox">
            <input type="checkbox" checked={data.ligado} disabled={ocupado} onChange={(e) => ajustar({ ligado: e.target.checked })} />
            <span>
              Mostrar o assistente no site
              <small>
                {data.perguntasHoje} de {data.limiteDiario} perguntas hoje · {data.perguntasMes} neste mês. Ao chegar no limite
                do dia, ele volta no dia seguinte.
              </small>
            </span>
          </label>
          {data.ultimoErro && (
            <p className="painel-alert" role="status">
              Última falha em {dataHora(data.ultimoErro.quando)}: {data.ultimoErro.mensagem}
            </p>
          )}
          {!trocando && (
            <p className="painel-mp__aplicacao">
              Chave terminada em <code>{data.chave.final}</code>, salva em {dataHora(data.chave.salvaEm)} ·{' '}
              <button type="button" className="painel-link" onClick={() => setTrocando(true)}>
                Trocar
              </button>{' '}
              ·{' '}
              <button type="button" className="painel-link painel-link--danger" disabled={ocupado} onClick={remover}>
                Remover
              </button>
            </p>
          )}
        </>
      )}

      {pedindoChave && (
        <form className="painel-mp__form" onSubmit={salvar}>
          <p className="painel-hint">
            Crie a chave em{' '}
            <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">
              Claude Console › API keys
            </a>{' '}
            e cole aqui. Ela é conferida com a Anthropic, guardada cifrada e não aparece de novo.
          </p>
          <div className="painel-form-row">
            <div className="painel-field">
              <label className="nv-label" htmlFor="assistente-chave">
                Chave da API
              </label>
              <input
                id="assistente-chave"
                className="nv-input"
                type="password"
                autoComplete="off"
                placeholder="sk-ant-…"
                value={chave}
                onChange={(e) => setChave(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="nv-btn" disabled={ocupado || !chave.trim()}>
              {ocupado ? 'Conferindo…' : 'Salvar chave'}
            </button>
            {trocando && (
              <button type="button" className="nv-btn-ghost" onClick={() => setTrocando(false)}>
                Cancelar
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
