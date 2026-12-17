import { useMemo, useState, type FormEvent } from 'react';
import { EstadoVazio } from '@nv/shared';
import { errorMessage } from '@nv/shared/api';
import type { ConvidadoAdmin, IntegranteInput } from '@nv/shared/types';
import { adminApi, copyText, formatarTelefone, formatDate, inviteLink, whatsappLink } from '../adminApi';
import { useLoad } from '../useLoad';
import { Paginacao, usePaginacao } from '../Paginacao';
import { QrConviteModal } from '../QrConvite';
import { ImpressosModal } from '../Impressos';
import { ConfirmarModal, Modal } from '../Modal';
import { ListaSkeleton } from '../Esqueletos';

const carregar = () => adminApi<ConvidadoAdmin[]>('/admin/convidados');
const MAX_INTEGRANTES = 11;

type Filtro = 'todos' | 'sim' | 'nao' | 'pendente' | 'naoEnviado';
const filtros: Array<[Filtro, string]> = [
  ['todos', 'Todos'],
  ['sim', 'Confirmados'],
  ['pendente', 'Pendentes'],
  ['nao', 'Não vão'],
  ['naoEnviado', 'Não enviados'],
];
const passaNoFiltro = (c: ConvidadoAdmin, filtro: Filtro) =>
  filtro === 'todos' || (filtro === 'naoEnviado' ? !c.enviadoEm : statusDe(c) === filtro);

const statusDe = (c: ConvidadoAdmin): 'sim' | 'nao' | 'pendente' => c.resposta?.status ?? 'pendente';
const statusLabel = { sim: 'Confirmado', nao: 'Não vai', pendente: 'Pendente' };
const byNome = (a: ConvidadoAdmin, b: ConvidadoAdmin) => a.nome.localeCompare(b.nome, 'pt-BR');

function exportarCsv(convidados: ConvidadoAdmin[]) {
  const linhas = [
    ['Família', 'Código', 'Link', 'WhatsApp', 'Enviado em', 'Integrantes', 'Pessoas no convite', 'Recepção', 'Resposta', 'Vão', 'Não vão', 'Pessoas confirmadas', 'Recado', 'Respondido em'],
    ...convidados.map((c) => [
      c.nome,
      c.codigo,
      inviteLink(c.codigo),
      c.telefone ? formatarTelefone(c.telefone) : '',
      c.enviadoEm ? formatDate(c.enviadoEm) : '',
      c.integrantes.map((i) => i.nome).join(', '),
      String(c.integrantes.length),
      c.recepcao ? 'Sim' : 'Não',
      statusLabel[statusDe(c)],
      c.integrantes.filter((i) => i.vai).map((i) => i.nome).join(', '),
      c.integrantes.filter((i) => i.vai === false).map((i) => i.nome).join(', '),
      c.resposta ? String(c.integrantes.filter((i) => i.vai).length) : '',
      c.resposta?.mensagem ?? '',
      c.resposta ? formatDate(c.resposta.respondidoEm) : '',
    ]),
  ];
  const csv = linhas.map((l) => l.map((v) => `"${v.replace(/"/g, '""')}"`).join(';')).join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'convidados-nayara-victor.csv' });
  a.click();
  URL.revokeObjectURL(url);
}

// One row per family member. Open members ("Filho 1") keep a label here and the family types the
// name when confirming. `chave` only identifies the row while editing.
type Linha = IntegranteInput & { chave: number; digitadoPelaFamilia?: string };
let proximaChave = 1;
const novaLinha = (dados: Partial<IntegranteInput> = {}): Linha => ({ chave: proximaChave++, nome: '', livre: false, ...dados });

function linhasDe(c: ConvidadoAdmin | null): Linha[] {
  if (!c) return [novaLinha()];
  return c.integrantes.map((i) =>
    novaLinha({
      id: i.id,
      nome: i.livre ? (i.rotulo ?? i.nome) : i.nome,
      livre: i.livre,
      ...(i.livre && i.nome !== i.rotulo ? { digitadoPelaFamilia: i.nome } : {}),
    }),
  );
}

function Integrantes({ linhas, onChange }: { linhas: Linha[]; onChange: (linhas: Linha[]) => void }) {
  const mudar = (chave: number, dados: Partial<Linha>) => onChange(linhas.map((l) => (l.chave === chave ? { ...l, ...dados } : l)));
  return (
    <div className="painel-integrantes">
      <ol>
        {linhas.map((l, n) => (
          <li key={l.chave}>
            <input
              className="nv-input"
              aria-label={`Integrante ${n + 1}`}
              placeholder={l.livre ? 'Rótulo, ex.: Filho 1' : 'Nome'}
              value={l.nome}
              maxLength={80}
              onChange={(e) => mudar(l.chave, { nome: e.target.value })}
            />
            <label className="painel-integrantes__livre" title="O nome ainda não é conhecido: a família escreve ao confirmar.">
              <input type="checkbox" checked={l.livre} onChange={(e) => mudar(l.chave, { livre: e.target.checked })} />
              família preenche
            </label>
            <button
              type="button"
              className="painel-link painel-link--danger"
              onClick={() => onChange(linhas.filter((x) => x.chave !== l.chave))}
              disabled={linhas.length === 1}
              aria-label={`Remover ${l.nome || `integrante ${n + 1}`}`}
            >
              Remover
            </button>
            {l.livre && l.digitadoPelaFamilia && <small>A família escreveu: {l.digitadoPelaFamilia}</small>}
          </li>
        ))}
      </ol>
      {linhas.length < MAX_INTEGRANTES && (
        <button type="button" className="nv-btn-ghost painel-integrantes__mais" onClick={() => onChange([...linhas, novaLinha()])}>
          + Adicionar pessoa
        </button>
      )}
    </div>
  );
}

// Create / edit a guest invitation in a modal.
function ConvidadoModal({
  convidado,
  onSalvo,
  onFechar,
}: {
  convidado: ConvidadoAdmin | null; // null = new invitation
  onSalvo: (c: ConvidadoAdmin) => void;
  onFechar: () => void;
}) {
  const [dados, setDados] = useState({
    nome: convidado?.nome ?? '',
    recepcao: convidado?.recepcao ?? false,
    telefone: convidado?.telefone ? formatarTelefone(convidado.telefone) : '',
  });
  const [linhas, setLinhas] = useState<Linha[]>(() => linhasDe(convidado));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!dados.nome.trim()) return setErro('Informe o nome que vai no convite.');
    if (linhas.some((l) => !l.nome.trim())) return setErro('Escreva o nome (ou o rótulo, como “Filho 1”) de cada pessoa, ou remova a linha vazia.');
    const digitos = dados.telefone.replace(/\D/g, '').length;
    if (digitos > 0 && (digitos < 10 || digitos > 15)) return setErro('Escreva o WhatsApp com o DDD, ex.: (11) 98765-4321.');
    setSalvando(true);
    setErro('');
    try {
      const salvo = await adminApi<ConvidadoAdmin>(convidado ? `/admin/convidados/${convidado.id}` : '/admin/convidados', {
        method: convidado ? 'PUT' : 'POST',
        body: {
          ...dados,
          nome: dados.nome.trim(),
          integrantes: linhas.map(({ id, nome, livre }) => ({ ...(id ? { id } : {}), nome: nome.trim(), livre })),
        },
      });
      onSalvo(salvo);
      onFechar();
    } catch (error) {
      setErro(errorMessage(error));
      setSalvando(false);
    }
  };

  return (
    <Modal
      titulo={convidado ? 'Editar convite' : 'Novo convite'}
      subtitulo={convidado ? `Código ${convidado.codigo}` : 'O código do convite é gerado automaticamente.'}
      onFechar={onFechar}
      onSubmit={salvar}
      bloqueado={salvando}
      rodape={
        <>
          <button type="button" className="nv-btn-ghost" onClick={onFechar} disabled={salvando}>
            Cancelar
          </button>
          <button type="submit" className="nv-btn" disabled={salvando}>
            {salvando ? 'Salvando…' : convidado ? 'Salvar alterações' : 'Criar convite'}
          </button>
        </>
      }
    >
      <label className="nv-label" htmlFor="convite-nome">
        Nome no convite
      </label>
      <input
        id="convite-nome"
        className="nv-input"
        placeholder="Ex.: Família Oliveira"
        value={dados.nome}
        maxLength={120}
        onChange={(e) => setDados({ ...dados, nome: e.target.value })}
      />
      <span className="nv-label">Quem está no convite</span>
      <p className="painel-hint painel-hint--topo">
        Cada pessoa confirma presença separadamente. Marque “família preenche” para quem ainda não tem nome (ex.: Filho 1).
      </p>
      <Integrantes linhas={linhas} onChange={setLinhas} />
      <label className="nv-label" htmlFor="convite-telefone">
        WhatsApp da família (opcional)
      </label>
      <input
        id="convite-telefone"
        className="nv-input"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        placeholder="(11) 98765-4321"
        value={dados.telefone}
        maxLength={30}
        onChange={(e) => setDados({ ...dados, telefone: e.target.value })}
      />
      <p className="painel-hint painel-hint--campo">Com o número, o botão WhatsApp abre a conversa da família com o convite pronto.</p>
      <label className="painel-checkbox">
        <input type="checkbox" checked={dados.recepcao} onChange={(e) => setDados({ ...dados, recepcao: e.target.checked })} />
        <span>
          Convidado também para a recepção
          <small>Só quem tem esta opção vê o endereço da recepção no site, ao abrir o link ou digitar o código do convite.</small>
        </span>
      </label>
      {erro && (
        <p className="painel-alert" role="alert">
          {erro}
        </p>
      )}
    </Modal>
  );
}

export function Convidados() {
  const { data: convidados, setData, erro } = useLoad(carregar);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  // Which modal is open: create, edit a guest, or confirm deleting one
  const [formulario, setFormulario] = useState<{ convidado: ConvidadoAdmin | null } | null>(null);
  const [excluindo, setExcluindo] = useState<ConvidadoAdmin | null>(null);
  const [copiado, setCopiado] = useState<number | null>(null);
  const [qrDe, setQrDe] = useState<ConvidadoAdmin | null>(null);
  const [imprimindo, setImprimindo] = useState(false);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (convidados ?? []).filter(
      (c) =>
        passaNoFiltro(c, filtro) &&
        (!termo ||
          c.nome.toLowerCase().includes(termo) ||
          c.codigo.toLowerCase().includes(termo) ||
          c.integrantes.some((i) => i.nome.toLowerCase().includes(termo))),
    );
  }, [convidados, busca, filtro]);

  const paginacao = usePaginacao(visiveis, { reiniciarQuando: [busca, filtro] });

  // Opening WhatsApp counts as sent (the message is ready there; sending it is one tap).
  const marcarEnviado = (c: ConvidadoAdmin) => {
    adminApi<ConvidadoAdmin>(`/admin/convidados/${c.id}/enviado`, { method: 'POST' })
      .then((salvo) => setData((list) => (list ?? []).map((x) => (x.id === salvo.id ? salvo : x))))
      .catch(() => {
        // not recorded: the button stays "Enviar", nothing else breaks
      });
  };

  const aoSalvar = (salvo: ConvidadoAdmin) =>
    setData((list) => {
      const atual = list ?? [];
      const existe = atual.some((c) => c.id === salvo.id);
      return (existe ? atual.map((c) => (c.id === salvo.id ? salvo : c)) : [...atual, salvo]).sort(byNome);
    });

  const excluir = async (c: ConvidadoAdmin) => {
    await adminApi(`/admin/convidados/${c.id}`, { method: 'DELETE' });
    setData((list) => (list ?? []).filter((x) => x.id !== c.id));
  };

  const copiar = async (c: ConvidadoAdmin) => {
    if (await copyText(inviteLink(c.codigo))) {
      setCopiado(c.id);
      setTimeout(() => setCopiado((id) => (id === c.id ? null : id)), 2000);
    } else {
      window.prompt('Copie o link do convite:', inviteLink(c.codigo));
    }
  };

  return (
    <section>
      <div className="painel-section-head">
        <h2 className="painel-h2">Convidados</h2>
        <div className="painel-head-acoes">
          {convidados && convidados.length > 0 && (
            <>
              <button className="nv-btn-ghost" onClick={() => setImprimindo(true)}>
                Imprimir convites e envelopes
              </button>
              <button className="nv-btn-ghost" onClick={() => exportarCsv(visiveis)}>
                Exportar planilha
              </button>
            </>
          )}
          <button className="nv-btn" onClick={() => setFormulario({ convidado: null })}>
            + Novo convite
          </button>
        </div>
      </div>

      {erro && (
        <p className="painel-alert" role="alert">
          {erro}
        </p>
      )}

      <div className="painel-toolbar">
        <input
          className="nv-input painel-search"
          type="search"
          placeholder="Buscar por família, pessoa ou código"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <div className="painel-chips" role="group" aria-label="Filtrar por resposta ou envio">
          {filtros.map(([id, label]) => (
            <button
              key={id}
              className={filtro === id ? 'painel-chip is-active' : 'painel-chip'}
              aria-pressed={filtro === id}
              onClick={() => setFiltro(id)}
            >
              {label}
              {convidados && ` · ${convidados.filter((c) => passaNoFiltro(c, id)).length}`}
            </button>
          ))}
        </div>
      </div>

      {!convidados && !erro && <ListaSkeleton rotulo="Carregando convidados…" linhas={6} />}
      {convidados?.length === 0 && (
        <EstadoVazio
          icon="envelope"
          titulo="Nenhum convite criado ainda"
          acao={
            <button className="nv-btn" onClick={() => setFormulario({ convidado: null })}>
              Criar o primeiro convite
            </button>
          }
        >
          Cada convite gera um código e um QR Code para o convidado confirmar presença no site.
        </EstadoVazio>
      )}
      {convidados && convidados.length > 0 && visiveis.length === 0 && (
        <EstadoVazio
          icon="search"
          titulo="Nenhum convite encontrado"
          acao={
            <button
              className="nv-btn-ghost"
              onClick={() => {
                setBusca('');
                setFiltro('todos');
              }}
            >
              Limpar busca e filtros
            </button>
          }
        >
          {busca.trim() ? `Nada corresponde a “${busca.trim()}”` : 'Nenhum convite com essa resposta'}
          {busca.trim() && filtro !== 'todos' ? ' com esse filtro.' : '.'}
        </EstadoVazio>
      )}

      <ul className="painel-list">
        {paginacao.visiveis.map((c) => {
          const status = statusDe(c);
          return (
            <li key={c.id} className="painel-item">
              <div className="painel-item__main">
                <div className="painel-item__title">
                  <strong>{c.nome}</strong>
                  <span className={`painel-badge painel-badge--${status}`}>{statusLabel[status]}</span>
                </div>
                <div className="painel-item__meta">
                  <code>{c.codigo}</code>
                  <span>
                    {c.integrantes.length} pessoa{c.integrantes.length > 1 ? 's' : ''}
                  </span>
                  <span>{c.recepcao ? 'cerimônia e recepção' : 'só cerimônia'}</span>
                  {c.resposta && (
                    <span className="painel-item__people">
                      {c.integrantes.filter((i) => i.vai).length} de {c.integrantes.length} vão
                    </span>
                  )}
                  {c.resposta && <span>respondeu em {formatDate(c.resposta.respondidoEm)}</span>}
                  {c.telefone && <span>WhatsApp {formatarTelefone(c.telefone)}</span>}
                  <span className={c.enviadoEm ? 'painel-item__enviado' : 'painel-item__nao-enviado'}>
                    {c.enviadoEm ? `enviado em ${formatDate(c.enviadoEm)}` : 'convite não enviado'}
                  </span>
                </div>
                <p className="painel-item__integrantes">
                  {c.integrantes.map((i) => (
                    <span
                      key={i.id}
                      className={i.vai ? 'is-vai' : i.vai === false ? 'is-nao' : undefined}
                      title={i.vai ? 'Vai' : i.vai === false ? 'Não vai' : 'Sem resposta'}
                    >
                      {i.vai ? '✓ ' : i.vai === false ? '✕ ' : ''}
                      {i.nome}
                      {i.livre && i.nome === i.rotulo && <em> (a família preenche)</em>}
                    </span>
                  ))}
                </p>
                {c.resposta?.mensagem && <p className="painel-item__msg">“{c.resposta.mensagem}”</p>}
              </div>
              <div className="painel-item__actions">
                <button className="painel-link" onClick={() => setQrDe(c)}>
                  QR Code
                </button>
                <button className="painel-link" onClick={() => copiar(c)}>
                  {copiado === c.id ? '✓ Link copiado' : 'Copiar link'}
                </button>
                <a
                  className="painel-link"
                  href={whatsappLink(c)}
                  target="_blank"
                  rel="noopener"
                  title={c.telefone ? `Abrir a conversa com ${formatarTelefone(c.telefone)}` : 'Escolher o contato no WhatsApp'}
                  onClick={() => marcarEnviado(c)}
                >
                  {c.enviadoEm ? 'Reenviar no WhatsApp' : 'Enviar no WhatsApp'}
                </a>
                <button className="painel-link" onClick={() => setFormulario({ convidado: c })}>
                  Editar
                </button>
                <button className="painel-link painel-link--danger" onClick={() => setExcluindo(c)}>
                  Excluir
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <Paginacao {...paginacao} rotulo="convites" />

      {formulario && <ConvidadoModal convidado={formulario.convidado} onSalvo={aoSalvar} onFechar={() => setFormulario(null)} />}
      {excluindo && (
        <ConfirmarModal
          titulo="Excluir convite"
          mensagem={
            <>
              Excluir o convite de <strong>{excluindo.nome}</strong> ({excluindo.codigo})?
              {excluindo.resposta && ' A resposta de presença dele também será apagada.'} Isso não pode ser desfeito.
            </>
          }
          confirmar="Excluir convite"
          onConfirmar={() => excluir(excluindo)}
          onFechar={() => setExcluindo(null)}
        />
      )}
      {qrDe && <QrConviteModal convidado={qrDe} onFechar={() => setQrDe(null)} />}
      {imprimindo && (
        <ImpressosModal convidados={visiveis} filtrado={visiveis.length !== (convidados?.length ?? 0)} onFechar={() => setImprimindo(false)} />
      )}
    </section>
  );
}
