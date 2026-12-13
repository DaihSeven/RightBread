import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { gerarHash, SENHA_MAX, SENHA_MIN } from '../auth/senha';
import { hojeSaoPaulo, somarDias } from '../datas';
import { criarPool, lerDatabaseUrl } from './pool';

const DIAS_DE_VENDAS = 45;

// Precisa bater com o e-mail que a migration 003 reserva para a conta de demonstração (backend/db/migrations/003_usuarios.sql).
export const DEMO_EMAIL = 'demo@paocerto.app.br';

// Produtos fictícios. media = média de unidades por dia; fimDeSemana = multiplicador de sáb/dom.
const PRODUTOS = [
  { nome: 'Pão francês', custo: 0.45, preco: 0.9, media: 120, fimDeSemana: 1.3 },
  { nome: 'Pão de queijo', custo: 1.2, preco: 3.5, media: 45, fimDeSemana: 1.4 },
  { nome: 'Bolo de cenoura', custo: 5.5, preco: 12, media: 10, fimDeSemana: 1.2 },
  { nome: 'Broa de milho', custo: 1.1, preco: 2.8, media: 25, fimDeSemana: 0.9 },
  { nome: 'Sonho de creme', custo: 2.3, preco: 6.5, media: 18, fimDeSemana: 1.5 },
  { nome: 'Pão de forma', custo: 4.8, preco: 9.9, media: 8, fimDeSemana: 1.1 },
];

// Gerador pseudoaleatório determinístico: o seed produz sempre os mesmos números.
function gerador(semente: number): () => number {
  let estado = semente;
  return () => {
    estado = (estado * 1664525 + 1013904223) % 4294967296;
    return estado / 4294967296;
  };
}

function ehFimDeSemana(data: string): boolean {
  const dia = new Date(`${data}T12:00:00Z`).getUTCDay();
  return dia === 0 || dia === 6;
}

// Cria ou atualiza a conta de demonstração com o hash real de DEMO_SENHA (RN13, ADR 0005); sem a variável
// definida, não mexe na conta (nunca há senha padrão no código). Independente do catálogo estar vazio ou não:
// roda toda vez que o seed roda, inclusive na inicialização do deploy (seção 7.5).
export async function garantirContaDemo(pool: pg.Pool, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const senha = env.DEMO_SENHA;
  // O trim só detecta valor vazio ou só espaços; a senha gravada é o valor original, como veio.
  if (!senha || !senha.trim()) return;
  // Inválida: não lança (o deploy roda "db:migrate && db:seed && npm start" e um erro impediria o start); avisa
  // citando só o NOME da variável e o motivo, nunca o valor, e preserva o hash existente.
  if (senha.length < SENHA_MIN || senha.length > SENHA_MAX) {
    console.warn(`db:seed: DEMO_SENHA ignorada, precisa ter de ${SENHA_MIN} a ${SENHA_MAX} caracteres; a conta demo não foi alterada.`);
    return;
  }
  const hash = await gerarHash(senha);
  await pool.query(
    `insert into usuarios (email, senha_hash) values ($1, $2)
       on conflict (lower(email)) do update set senha_hash = excluded.senha_hash`,
    [DEMO_EMAIL, hash],
  );
}

// Só insere o catálogo se a conta de demonstração não tiver produtos (RN15: o catálogo é dela; uma conta nova nasce
// sem produtos). Devolve true se inseriu.
export async function semear(pool: pg.Pool, hoje: string = hojeSaoPaulo()): Promise<boolean> {
  await garantirContaDemo(pool);
  const { rows: contas } = await pool.query<{ id: number }>('select id from usuarios where lower(email) = lower($1)', [DEMO_EMAIL]);
  const demoId = contas[0]?.id;
  if (demoId === undefined) {
    // A migration 003 sempre reserva a conta; sem ela não há dono para o catálogo, e semear sem dono é proibido.
    console.warn('db:seed: conta de demonstração inexistente, catálogo não semeado.');
    return false;
  }

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('lock table produtos in exclusive mode');
    const { rows } = await client.query<{ total: string }>('select count(*) as total from produtos where usuario_id = $1', [demoId]);
    if (Number(rows[0]?.total) > 0) {
      await client.query('rollback');
      return false;
    }

    const aleatorio = gerador(42);
    const produtoIds: number[] = [];
    const datas: string[] = [];
    const quantidades: number[] = [];

    for (const p of PRODUTOS) {
      const { rows: criado } = await client.query<{ id: number }>(
        'insert into produtos (usuario_id, nome, custo_unitario, preco_venda) values ($1, $2, $3, $4) returning id',
        [demoId, p.nome, p.custo, p.preco],
      );
      const id = criado[0]!.id;
      for (let i = DIAS_DE_VENDAS - 1; i >= 0; i--) {
        const data = somarDias(hoje, -i);
        const fator = ehFimDeSemana(data) ? p.fimDeSemana : 1;
        const ruido = 0.8 + aleatorio() * 0.4;
        produtoIds.push(id);
        datas.push(data);
        quantidades.push(Math.max(1, Math.round(p.media * fator * ruido)));
      }
    }

    await client.query(
      `insert into vendas (usuario_id, produto_id, data, quantidade)
       select $4, * from unnest($1::int[], $2::date[], $3::int[])`,
      [produtoIds, datas, quantidades, demoId],
    );
    await client.query('commit');
    return true;
  } catch (erro) {
    await client.query('rollback');
    throw erro;
  } finally {
    client.release();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const pool = criarPool(lerDatabaseUrl());
  try {
    const inseriu = await semear(pool);
    console.log(
      inseriu
        ? `db:seed: ${PRODUTOS.length} produtos e ${DIAS_DE_VENDAS} dias de vendas inseridos`
        : 'db:seed: a conta de demonstração já tem produtos, nada inserido',
    );
  } catch (erro) {
    console.error('db:seed falhou:', erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
