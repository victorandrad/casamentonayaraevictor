import type { FastifyInstance } from 'fastify';
import type { ChatInput } from '@nv/shared/types';
import { AssistenteIndisponivel, disponivel, LimiteDoDia, responder } from '../assistente.ts';
import { rateLimiter } from '../auth.ts';
import * as repo from '../repo.ts';

// Per address: a family on the same Wi-Fi fits, a script doesn't.
const perguntasLimiter = rateLimiter(30, 60 * 60_000);

export async function chatRoutes(app: FastifyInstance) {
  app.get('/chat', async () => ({ disponivel: await disponivel() }));

  app.post<{ Body: ChatInput }>(
    '/chat',
    {
      schema: {
        body: {
          type: 'object',
          required: ['mensagens'],
          additionalProperties: false,
          properties: {
            codigo: { type: 'string', minLength: 3, maxLength: 20 },
            mensagens: {
              type: 'array',
              minItems: 1,
              maxItems: 11,
              items: {
                type: 'object',
                required: ['de', 'texto'],
                additionalProperties: false,
                properties: {
                  de: { enum: ['convidado', 'assistente'] },
                  texto: { type: 'string', minLength: 1, maxLength: 2000, pattern: '\\S' },
                  acao: {
                    type: 'object',
                    required: ['tipo', 'feito'],
                    additionalProperties: false,
                    properties: { tipo: { enum: ['presenca', 'recado', 'carrinho'] }, feito: { type: 'boolean' } },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      const { codigo, mensagens } = req.body;
      // Question, answer, question…: starts and ends with the guest.
      const alternadas = mensagens.every((m, i) => m.de === (i % 2 === 0 ? 'convidado' : 'assistente')) && mensagens.length % 2 === 1;
      if (!alternadas) return reply.code(400).send({ erro: 'Conversa inválida. Comece de novo.' });
      if (mensagens.some((m) => m.de === 'convidado' && m.texto.length > 500)) {
        return reply.code(400).send({ erro: 'Escreva uma pergunta mais curta, com até 500 caracteres.' });
      }
      if (perguntasLimiter.hit(req.ip)) {
        return reply.code(429).send({ erro: 'Foram muitas perguntas seguidas. Tente de novo daqui a pouco.' });
      }
      // The invite comes from the database, never from the browser: it decides what the assistant knows.
      const convite = codigo ? await repo.findConvite(codigo) : null;
      try {
        return await responder(mensagens, convite);
      } catch (error) {
        if (error instanceof LimiteDoDia) {
          return reply.code(429).send({ erro: 'O assistente já respondeu muita gente hoje. Tente amanhã ou fale com os noivos.' });
        }
        if (error instanceof AssistenteIndisponivel) {
          req.log.warn({ motivo: error.message }, 'assistente indisponível');
          return reply.code(503).send({ erro: 'O assistente não está disponível agora. Tente mais tarde ou fale com os noivos.' });
        }
        throw error;
      }
    },
  );
}
