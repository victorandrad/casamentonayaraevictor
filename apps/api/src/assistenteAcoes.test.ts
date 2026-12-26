import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Presente } from '@nv/shared/types';
import { acaoDaFerramenta, falaDePresentes, ferramentas, listaDePresentes, paraOModelo } from './assistenteAcoes.ts';
import { recepcao } from './recepcao.ts';

const taxa = { percentual: 0, fixoCentavos: 0 };
const presente = (id: string, nome: string, disponivel: number | null) => ({ id, nome, valorCentavos: 10000, disponivel }) as Presente;
const presentes = [presente('a', 'Panela', 1), presente('b', 'Toalha', 0), presente('c', 'Lua de mel', null)];
const contexto = { presentear: true, presentes, taxa };

test('carrinho só existe com os botões de presentear ligados', () => {
  assert.ok(ferramentas(true).some((f) => f.name === 'adicionar_ao_carrinho'));
  assert.ok(!ferramentas(false).some((f) => f.name === 'adicionar_ao_carrinho'));
  const itens = { itens: [{ numero: 1, quantidade: 1 }] };
  assert.equal(acaoDaFerramenta('adicionar_ao_carrinho', itens, { ...contexto, presentear: false }), null);
});

test('carrinho: números da lista viram presentes, sem os esgotados e no limite do que resta', () => {
  assert.doesNotMatch(listaDePresentes(presentes, taxa), /Toalha/);
  const acao = acaoDaFerramenta('adicionar_ao_carrinho', { itens: [{ numero: 1, quantidade: 5 }, { numero: 2, quantidade: 3 }, { numero: 9, quantidade: 1 }] }, contexto);
  assert.deepEqual(acao, {
    tipo: 'carrinho',
    itens: [
      { id: 'a', nome: 'Panela', valorCentavos: 10000, quantidade: 1 },
      { id: 'c', nome: 'Lua de mel', valorCentavos: 10000, quantidade: 3 },
    ],
  });
});

test('recado: precisa de texto e não leva o local da recepção para o mural público', () => {
  assert.deepEqual(acaoDaFerramenta('deixar_recado', { mensagem: ' Felicidades! ', nome: 'Ana' }, contexto), { tipo: 'recado', nome: 'Ana', mensagem: 'Felicidades!' });
  assert.equal(acaoDaFerramenta('deixar_recado', { mensagem: ' ', nome: '' }, contexto), null);
  assert.equal(acaoDaFerramenta('deixar_recado', { mensagem: `Até já no ${recepcao.nome}!`, nome: 'Ana' }, contexto), null);
});

test('presença: na dúvida, a pessoa escolhe', () => {
  assert.deepEqual(acaoDaFerramenta('confirmar_presenca', { resposta: 'todos_vao' }, contexto), { tipo: 'presenca', vai: true });
  assert.deepEqual(acaoDaFerramenta('confirmar_presenca', {}, contexto), { tipo: 'presenca', vai: null });
});

test('o modelo fica sabendo se o cartão foi concluído', () => {
  const conversa = paraOModelo([
    { de: 'convidado', texto: 'vamos sim' },
    { de: 'assistente', texto: 'Confira.', acao: { tipo: 'presenca', feito: true } },
    { de: 'convidado', texto: 'pronto?' },
  ]);
  assert.match(String(conversa[2].content), /presença: a pessoa concluiu.*\npronto\?/);
  assert.equal(conversa[0].content, 'vamos sim');
});

test('a lista de presentes só acompanha conversas sobre presentes', () => {
  const fala = (texto: string) => falaDePresentes([{ de: 'convidado', texto }], presentes);
  for (const texto of ['quero dar um presente', 'tem panelas?', 'o que custa até 200 reais?', 'aceita pix?']) assert.ok(fala(texto), texto);
  for (const texto of ['que horas começa?', 'vamos todos', 'tem estacionamento?']) assert.ok(!fala(texto), texto);
});
