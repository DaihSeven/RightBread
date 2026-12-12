import pg from 'pg';

// Prazo para obter uma conexão (abrir uma nova ou esperar vaga no pool). Sem ele, um banco que aceita o TCP
// e não completa o handshake deixaria a aquisição pendente para sempre, ocupando vagas do pool.
// 10 s: folga para o Neon acordar da suspensão (centenas de milissegundos) sem derrubar db:migrate, db:seed
// ou a leitura da previsão já gravada. O GET /health tem prazo próprio, menor, e descarta conexões tardias.
export const TEMPO_LIMITE_CONEXAO_MS = 10_000;

// Neon exige SSL. O sslmode da URL é removido e o SSL é configurado explicitamente,
// porque o pg dá prioridade ao que vem na string de conexão.
export function criarPool(url: string, extras: pg.PoolConfig = {}): pg.Pool {
  const conexao = new URL(url);
  const usaSsl = conexao.searchParams.get('sslmode') === 'require';
  conexao.searchParams.delete('sslmode');
  conexao.searchParams.delete('channel_binding');
  const pool = new pg.Pool({
    connectionString: conexao.toString(),
    ssl: usaSsl ? { rejectUnauthorized: true } : undefined,
    max: 10,
    connectionTimeoutMillis: TEMPO_LIMITE_CONEXAO_MS,
    ...extras,
  });
  // O Neon derruba conexões ociosas. Sem este listener, o 'error' do pool derrubaria o processo.
  // O pool descarta a conexão caída e abre outra na próxima consulta. Só a mensagem vai para o log,
  // nunca a string de conexão.
  pool.on('error', (erro) => {
    console.error('conexão ociosa do banco caiu:', erro.message);
  });
  return pool;
}

export function lerDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não definida.');
  return url;
}
