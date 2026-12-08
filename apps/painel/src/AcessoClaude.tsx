import { useState, type FormEvent } from 'react';
import { errorMessage } from '@nv/shared/api';
import type { TokenClaude, TokenClaudeCriado } from '@nv/shared/types';
import { adminApi, copyText } from './adminApi';
import { useLoad } from './useLoad';

const carregar = () => adminApi<TokenClaude[]>('/admin/tokens');

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// Tokens for the site's MCP server (/api/mcp): with one, Claude registers gifts, categories and
// guests and moderates messages, as the user who created it. It never reaches the account, the panel's
// users, Mercado Pago or these tokens. The value is shown only once.
export function AcessoClaude() {
  const { data, setData, erro, setErro } = useLoad(carregar);
  const [nome, setNome] = useState('');
  const [criado, setCriado] = useState<TokenClaudeCriado | null>(null);
  const [copiado, setCopiado] = useState(false);

  const criar = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const novo = await adminApi<TokenClaudeCriado>('/admin/tokens', { method: 'POST', body: { nome: nome.trim() } });
      setCriado(novo);
      setCopiado(false);
      setNome('');
      setData([novo.token, ...(data ?? [])]);
      setErro('');
    } catch (error) {
      setErro(errorMessage(error));
    }
  };

  const revogar = async (token: TokenClaude) => {
    if (!confirm(`Revogar o acesso “${token.nome}”? O Claude que usa este token para de funcionar na hora.`)) return;
    try {
      await adminApi(`/admin/tokens/${token.id}`, { method: 'DELETE' });
      setData((data ?? []).filter((t) => t.id !== token.id));
      if (criado?.token.id === token.id) setCriado(null);
      setErro('');
    } catch (error) {
      setErro(errorMessage(error));
    }
  };

  return (
    <div className="painel-card painel-narrow">
      <h3 className="painel-h3">Acesso do Claude</h3>
      <p className="painel-hint">
        Com um token, o Claude cadastra e edita presentes, categorias e convidados, modera recados, consulta os presentes
        recebidos e liga ou desliga os botões de presentear, conversando com vocês. Ele não alcança a sua conta, os
        usuários do painel, o Mercado Pago nem estes tokens.
      </p>
      <p className="painel-hint">
        No Claude Code: <code>claude mcp add --transport http casamento {location.origin}/api/mcp</code> e, em{' '}
        <code>/mcp</code>, <em>Authenticate</em>: o navegador abre o site, vocês clicam em Permitir e o acesso aparece
        aqui sozinho. No Claude.ai e no Claude Desktop, o mesmo endereço em Settings › Connectors. Criar um token à mão
        só é preciso para outros programas.
      </p>
      {erro && (
        <p className="painel-alert" role="alert">
          {erro}
        </p>
      )}

      {criado && (
        <div className="painel-token-novo" role="status">
          <p>
            Token de <strong>{criado.token.nome}</strong>. Copie agora: ele não aparece de novo.
          </p>
          <code>{criado.valor}</code>
          <button
            type="button"
            className="painel-link"
            onClick={async () => setCopiado(await copyText(criado.valor))}
          >
            {copiado ? '✓ Copiado' : 'Copiar'}
          </button>
        </div>
      )}

      <form className="painel-form-row" onSubmit={criar}>
        <div className="painel-field">
          <label className="nv-label" htmlFor="token-nome">
            Nome do acesso
          </label>
          <input
            id="token-nome"
            className="nv-input"
            maxLength={60}
            placeholder="Ex.: Claude do Victor"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </div>
        <button type="submit" className="nv-btn" disabled={!nome.trim()}>
          Criar token
        </button>
      </form>

      {data && data.length > 0 && (
        <ul className="painel-csp">
          {data.map((t) => (
            <li key={t.id}>
              <strong>{t.nome}</strong>
              <button type="button" className="painel-link painel-link--danger" onClick={() => revogar(t)}>
                Revogar
              </button>
              <span>
                Criado em {dataHora(t.criadoEm)} · {t.usadoEm ? `usado por último em ${dataHora(t.usadoEm)}` : 'ainda não usado'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
