import { Router } from 'express';
import type pg from 'pg';

// GET /health (seções 7.2 e 7.5): verificação de saúde da plataforma. Pública, e a resposta não traz
// configuração, versão nem segredo. Foge do formato de erro da 7.3 de propósito: quem lê é a plataforma.
export const TEMPO_LIMITE_SAUDE_MS = 5_000;

// Pega uma conexão e roda `select 1`, com um prazo que vale para as duas etapas. Se o prazo expirar,
// a conexão da sondagem é descartada (não volta ao pool), o que também derruba a consulta presa;
// uma conexão que só chega depois do prazo é descartada sem uso. Assim a sondagem nunca segura vagas do pool.
export async function sondarBanco(pool: pg.Pool, tempoLimiteMs: number): Promise<void> {
  let cliente: pg.PoolClient | undefined;
  let liberado = false;
  let expirou = false;
  const liberar = (descartar: boolean) => {
    if (!cliente || liberado) return;
    liberado = true;
    cliente.release(descartar);
  };

  let relogio: NodeJS.Timeout | undefined;
  const prazo = new Promise<never>((_resolver, rejeitar) => {
    relogio = setTimeout(() => {
      expirou = true;
      liberar(true);
      rejeitar(new Error('o banco não respondeu a tempo'));
    }, tempoLimiteMs);
  });

  const consulta = (async () => {
    cliente = await pool.connect();
    if (expirou) {
      liberar(true);
      return;
    }
    try {
      await cliente.query('select 1');
      liberar(false);
    } catch (erro) {
      liberar(true);
      throw erro;
    }
  })();
  // Depois do prazo ninguém mais espera a consulta; a falha dela não pode virar rejeição sem tratamento.
  consulta.catch(() => undefined);

  try {
    await Promise.race([consulta, prazo]);
  } finally {
    clearTimeout(relogio);
  }
}

export function rotaSaude(pool: pg.Pool, tempoLimiteMs = TEMPO_LIMITE_SAUDE_MS): Router {
  const rotas = Router();

  rotas.get('/health', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await sondarBanco(pool, tempoLimiteMs);
      res.json({ status: 'ok' });
    } catch (erro) {
      // Só a mensagem: nada da string de conexão.
      console.error('health: banco indisponível:', erro instanceof Error ? erro.message : String(erro));
      res.status(503).json({ status: 'banco_indisponivel' });
    }
  });

  return rotas;
}
