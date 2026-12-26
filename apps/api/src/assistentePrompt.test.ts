import assert from 'node:assert/strict';
import { test } from 'node:test';
import { locais } from '@nv/shared/config';
import type { Integrante, Resposta } from '@nv/shared/types';
import { comMapas, conferirResposta, REGRAS_E_FATOS, SEM_INFORMACAO, semMapas, situacaoAtual } from './assistentePrompt.ts';
import { recepcao } from './recepcao.ts';

const integrantes = [
  { id: 1, nome: 'Fulana', vai: true },
  { id: 2, nome: 'Beltrano', vai: false },
] as unknown as Integrante[];
const agora = new Date('2026-12-23T12:00:00-03:00');
const completo = (convite: Parameters<typeof situacaoAtual>[0]['convite'], presentear = true) =>
  `${REGRAS_E_FATOS}\n${situacaoAtual({ convite, presentear, agora })}`;

// Anything that names the reception, its place or its town, or hints there is a party.
const PISTAS = /recep|festa|jantar|espelho|recanto|salto|itagua[cç]u|domingos|13323|após a cerimônia|buffet/i;

test('sem convite: nada sobre a recepção', () => {
  assert.doesNotMatch(completo(null), PISTAS);
  assert.doesNotMatch(completo(null, false), PISTAS);
});

test('convite só da cerimônia: nada sobre a recepção, com ou sem resposta', () => {
  for (const status of [null, 'sim', 'nao']) {
    const resposta = status && ({ status } as Resposta);
    assert.doesNotMatch(completo({ integrantes, resposta: resposta || null, recepcao: null }), PISTAS);
  }
});

test('convite com recepção: endereço e mapa entram', () => {
  const texto = completo({ integrantes, resposta: null, recepcao });
  assert.match(texto, /Recanto Espelho da Lua/);
  assert.ok(texto.includes('[mapa2]'));
});

test('a parte em cache é igual para todos e não leva nomes de convidados', () => {
  const texto = completo({ integrantes, resposta: { status: 'sim' } as Resposta, recepcao });
  assert.doesNotMatch(texto, /Fulana|Beltrano/);
  assert.match(texto, /Já confirmou: 1 de 2/);
  assert.doesNotMatch(REGRAS_E_FATOS, /Hoje é/);
});

test('o assistente não recebe nenhum endereço da administração', () => {
  assert.doesNotMatch(completo({ integrantes, resposta: null, recepcao }), /\/painel|\/api|\/admin|localhost|casamentonayaraevictor/i);
});

test('resposta com o local da recepção só sai para convite que a inclui', () => {
  for (const linha of [...recepcao.linhas.slice(0, 2), recepcao.descricao, recepcao.maps]) {
    assert.equal(conferirResposta(`Fica aqui: ${linha}`, null), SEM_INFORMACAO, linha);
    assert.equal(conferirResposta(`Fica aqui: ${linha}`, { recepcao: null }), SEM_INFORMACAO, linha);
    assert.equal(conferirResposta(`Fica aqui: ${linha}`, { recepcao }), `Fica aqui: ${linha}`);
  }
});

test('resposta com a administração do site não sai para ninguém', () => {
  for (const texto of ['Entre em casamentonayaraevictor.com.br/painel', 'Use o painel dos noivos', 'GET /api/admin/resumo']) {
    assert.equal(conferirResposta(texto, { recepcao }), SEM_INFORMACAO, texto);
  }
});

test('respostas comuns passam sem mudança', () => {
  const texto = 'A cerimônia é às 16h00, na Paróquia São José, em Itu.';
  assert.equal(conferirResposta(texto, null), texto);
});

test('mapas: o link entra na saída e volta como marca, e o da recepção só com o convite dela', () => {
  assert.equal(comMapas('Fica em Itu. [mapa]', null), `Fica em Itu. ${locais.cerimonia.maps}`);
  assert.equal(comMapas('Aqui: [mapa2]', { recepcao: null }), 'Aqui:');
  assert.equal(comMapas('Aqui: [mapa2]', { recepcao }), `Aqui: ${recepcao.maps}`);
  assert.equal(semMapas(`${locais.cerimonia.maps} e ${recepcao.maps}`), '[mapa] e [mapa2]');
});
