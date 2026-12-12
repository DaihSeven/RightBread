import type { RequestHandler } from 'express';
import { ErroApi } from '../erros';
import { lerCookie, NOME_COOKIE, verificarToken } from './sessao';
import './tipos';

// Exige sessão válida (RN14): lê o cookie, injeta usuarioId no req (nunca do corpo, da query, da URL ou do LLM)
// e responde 401 nao_autenticado sem sessão válida. Não é usado nas rotas de negócio ainda (PR de isolamento).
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
