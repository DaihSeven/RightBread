import { Router } from 'express';
import type pg from 'pg';
import { exigirLogin } from '../auth/middleware';
import { compararSenha, gerarHash, hashFalso } from '../auth/senha';
import { encerrarSessao, iniciarSessao } from '../auth/sessao';
import { ErroApi } from '../erros';
import { credenciaisSchema, loginSchema, validar } from '../validacao';

type LinhaUsuario = { id: number; email: string; senha_hash: string };

const paraApi = (u: { id: number; email: string }) => ({ usuario: { id: u.id, email: u.email } });

// Rotas de acesso (RN13, RN14, ADR 0005). O corpo de /auth/* nunca vai para log, nem em erro (seção 10.4).
export function rotasAuth(pool: pg.Pool): Router {
  const rotas = Router();

  rotas.post('/auth/cadastro', async (req, res) => {
    const { email, senha } = validar(credenciaisSchema, req.body);
    const hash = await gerarHash(senha);
    try {
      const { rows } = await pool.query<{ id: number; email: string }>(
        'insert into usuarios (email, senha_hash) values ($1, $2) returning id, email',
        [email, hash],
      );
      iniciarSessao(res, rows[0]!.id);
      res.status(201).json(paraApi(rows[0]!));
    } catch (erro) {
      const violacao = erro as { code?: string; constraint?: string };
      if (violacao.code === '23505' && violacao.constraint === 'usuarios_email_uq') {
        throw new ErroApi('email_ja_cadastrado', 'Este e-mail já está cadastrado.');
      }
      throw erro;
    }
  });

  rotas.post('/auth/login', async (req, res) => {
    const { email, senha } = validar(loginSchema, req.body);
    // Byte nulo não vai para o SQL (o Postgres o rejeita com 22021, e isso viraria 503): pula a consulta e segue como
    // e-mail inexistente, com a mesma conferência de hash. A senha não vai ao SQL, só ao scrypt.
    const { rows } = email.includes('\u0000')
      ? { rows: [] as LinhaUsuario[] }
      : await pool.query<LinhaUsuario>('select id, email, senha_hash from usuarios where lower(email) = $1', [email]);
    const usuario = rows[0];
    // E-mail inexistente também gasta a conferência de um hash, para o tempo de resposta não revelar o caso (RN13).
    const confere = await compararSenha(senha, usuario?.senha_hash ?? (await hashFalso()));
    if (!usuario || !confere) throw new ErroApi('credenciais_invalidas', 'E-mail ou senha incorretos.');
    iniciarSessao(res, usuario.id);
    res.json(paraApi(usuario));
  });

  // Responde 204 mesmo sem sessão válida (seção 7.2).
  rotas.post('/auth/logout', (_req, res) => {
    encerrarSessao(res);
    res.status(204).end();
  });

  rotas.get('/auth/eu', exigirLogin, async (req, res) => {
    const { rows } = await pool.query<{ id: number; email: string }>('select id, email from usuarios where id = $1', [
      req.usuarioId,
    ]);
    // A conta pode ter sido removida depois que o token foi emitido; trata como sessão inválida (RN14).
    if (!rows[0]) throw new ErroApi('nao_autenticado', 'Sem sessão válida.');
    res.json(paraApi(rows[0]));
  });

  return rotas;
}
