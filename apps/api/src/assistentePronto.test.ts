import assert from 'node:assert/strict';
import { test } from 'node:test';
import { locais, perguntasDoAssistente } from '@nv/shared/config';
import { conferirResposta } from './assistentePrompt.ts';
import { respostaPronta } from './assistentePronto.ts';

test('toda sugestão da conversa tem resposta pronta, que passa pelo filtro da recepção', () => {
  for (const pergunta of perguntasDoAssistente) {
    const pronta = respostaPronta(pergunta);
    assert.ok(pronta, pergunta);
    assert.equal(conferirResposta(pronta.texto, null), pronta.texto);
    assert.doesNotMatch(pronta.texto, /recep|festa|jantar/i);
  }
  assert.ok(respostaPronta('como chego a igreja')!.texto.includes(locais.cerimonia.maps));
});

test('acento, maiúscula e pontuação não mudam nada; pergunta diferente vai para o modelo', () => {
  assert.equal(respostaPronta('  QUAL E O TRAJE '), respostaPronta('Qual é o traje?'));
  for (const outra of ['Qual é o traje dos padrinhos?', 'Onde é a festa?', 'Quero confirmar presença só para mim', '?']) {
    assert.equal(respostaPronta(outra), null, outra);
  }
});
