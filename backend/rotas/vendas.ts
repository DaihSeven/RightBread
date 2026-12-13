import { Router } from 'express';
import type pg from 'pg';
import { exigirLogin, usuarioDaSessao } from '../auth/middleware';
import { hojeSaoPaulo } from '../datas';
import { ErroApi } from '../erros';
import { validar, vendasSchema } from '../validacao';

export function rotasVendas(pool: pg.Pool, agora: () => Date): Router {
  const rotas = Router();

  // RN2: grava o lote de um dia. Upsert por (produto_id, data): substitui os produtos enviados
  // e deixa como estavam os não enviados. Tudo ou nada, numa transação. Todo produto do lote precisa ser do padeiro
  // da sessão (RN15): produto de outro padeiro é igual a inexistente e nada do lote é gravado.
  rotas.post('/vendas', exigirLogin, async (req, res) => {
    const usuarioId = usuarioDaSessao(req);
    const { data, itens } = validar(vendasSchema(hojeSaoPaulo(agora())), req.body);
    const ids = itens.map((i) => i.produto_id);
    const quantidades = itens.map((i) => i.quantidade);

    const client = await pool.connect();
    try {
      await client.query('begin');
      const { rows } = await client.query<{ id: number }>(
        'select id from produtos where usuario_id = $1 and id = any($2::int[])',
        [usuarioId, ids],
      );
      const existentes = new Set(rows.map((r) => r.id));
      const faltando = ids.filter((id) => !existentes.has(id));
      if (faltando.length > 0) {
        throw new ErroApi('nao_encontrado', `Produto não encontrado: ${faltando.join(', ')}.`);
      }
      await client.query(
        `insert into vendas (usuario_id, produto_id, data, quantidade)
         select $4, p, $3::date, q from unnest($1::int[], $2::int[]) as t(p, q)
         on conflict (produto_id, data) do update set quantidade = excluded.quantidade
         where vendas.usuario_id = excluded.usuario_id`,
        [ids, quantidades, data, usuarioId],
      );
      await client.query('commit');
    } catch (erro) {
      await client.query('rollback').catch(() => undefined);
      throw erro;
    } finally {
      client.release();
    }

    res.json({ data, total_itens: itens.length });
  });

  return rotas;
}
