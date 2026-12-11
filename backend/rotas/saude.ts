import { Router } from 'express';
import type pg from 'pg';

// GET /health (seções 7.2 e 7.5): verificação de saúde da plataforma. Pública, e a resposta não traz
// configuração, versão nem segredo. Foge do formato de erro da 7.3 de propósito: quem lê é a plataforma.
export const TEMPO_LIMITE_SAUDE_MS = 5_000;

export function rotaSaude(pool: pg.Pool, tempoLimiteMs = TEMPO_LIMITE_SAUDE_MS): Router {
  const rotas = Router();

  rotas.get('/health', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    let relogio: NodeJS.Timeout | undefined;
    const esgotou = new Promise<never>((_resolver, rejeitar) => {
      relogio = setTimeout(() => rejeitar(new Error('o banco não respondeu a tempo')), tempoLimiteMs);
    });
    try {
      await Promise.race([pool.query('select 1'), esgotou]);
      res.json({ status: 'ok' });
    } catch (erro) {
      // Só a mensagem: nada da string de conexão.
      console.error('health: banco indisponível:', erro instanceof Error ? erro.message : String(erro));
      res.status(503).json({ status: 'banco_indisponivel' });
    } finally {
      clearTimeout(relogio);
    }
  });

  return rotas;
}
