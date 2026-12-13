import type { RequestHandler } from 'express';
import { ErroApi } from '../erros';
import { lerCookie, NOME_COOKIE, verificarToken } from './sessao';
import './tipos';

// Exige sessão válida (RN14): lê o cookie, injeta usuarioId no req (nunca do corpo, da query, da URL ou do LLM)
// e responde 401 nao_autenticado sem sessão válida. Todas as rotas de negócio o usam (seção 7.2); só /health e
// /auth/* ficam de fora.
export const exigirLogin: RequestHandler = (req, _res, next) => {
  const token = lerCookie(req, NOME_COOKIE);
  const sessao = token ? verificarToken(token) : null;
  if (!sessao) {
    next(new ErroApi('nao_autenticado', 'Sem sessão válida.'));
    return;
  }
  req.usuarioId = sessao.usuarioId;
  next();
};

// O padeiro da sessão, para as rotas atrás de exigirLogin. Falha alto se uma rota esquecer o middleware, em vez de
// consultar o banco sem dono (RN15).
export function usuarioDaSessao(req: { usuarioId?: number }): number {
  if (req.usuarioId === undefined) throw new Error('rota de negócio sem exigirLogin: usuarioId ausente');
  return req.usuarioId;
}
