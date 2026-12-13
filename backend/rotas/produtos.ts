import { Router } from 'express';
import type pg from 'pg';
import { exigirLogin, usuarioDaSessao } from '../auth/middleware';
import { ErroApi } from '../erros';
import { produtoSchema, validar } from '../validacao';

type LinhaProduto = { id: number; nome: string; custo_unitario: string; preco_venda: string };

// numeric(8,2) volta do pg como texto; a API entrega número.
function paraApi(l: LinhaProduto) {
  return { id: l.id, nome: l.nome, custo_unitario: Number(l.custo_unitario), preco_venda: Number(l.preco_venda) };
}

export function rotasProdutos(pool: pg.Pool): Router {
  const rotas = Router();

  rotas.get('/produtos', exigirLogin, async (req, res) => {
    const { rows } = await pool.query<LinhaProduto>(
      'select id, nome, custo_unitario, preco_venda from produtos where usuario_id = $1 order by lower(nome), id',
      [usuarioDaSessao(req)],
    );
    res.json(rows.map(paraApi));
  });

  rotas.post('/produtos', exigirLogin, async (req, res) => {
    const usuarioId = usuarioDaSessao(req);
    const produto = validar(produtoSchema, req.body);
    try {
      const { rows } = await pool.query<LinhaProduto>(
        `insert into produtos (usuario_id, nome, custo_unitario, preco_venda) values ($1, $2, $3, $4)
         returning id, nome, custo_unitario, preco_venda`,
        [usuarioId, produto.nome, produto.custo_unitario, produto.preco_venda],
      );
      res.status(201).json(paraApi(rows[0]!));
    } catch (erro) {
      const violacao = erro as { code?: string; constraint?: string };
      if (violacao.code === '23505' && violacao.constraint === 'produtos_nome_uq') {
        const mensagem = 'Já existe um produto com esse nome.';
        throw new ErroApi('validacao', mensagem, { nome: mensagem });
      }
      throw erro;
    }
  });

  return rotas;
}
