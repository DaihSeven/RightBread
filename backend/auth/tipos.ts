// Aumenta o Request do Express com o usuarioId que exigirLogin injeta (RN15: nunca do corpo, da query ou da URL).
// `namespace` é a única forma de aumentar os tipos do Express (padrão do próprio @types/express).
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      usuarioId?: number;
    }
  }
}

export {};
