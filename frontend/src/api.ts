// O frontend chama só a API da própria origem (sem CORS, sem chaves).

export class ErroDeApi extends Error {
  constructor(
    mensagem: string,
    readonly campos: Record<string, string> = {},
    readonly codigo?: string,
  ) {
    super(mensagem);
  }
}

export type Produto = { id: number; nome: string; custo_unitario: number; preco_venda: number };
export type Usuario = { id: number; email: string };

// Ponto único da sessão expirada (seção 5.0, item 7): o App registra aqui o que fazer quando uma chamada
// protegida responde 401 nao_autenticado. As rotas /auth/* não disparam o aviso: o 401 de /auth/eu no
// carregamento é só um visitante sem sessão, e o 401 do login é credenciais_invalidas.
let aoExpirarSessao: (() => void) | null = null;
export function registrarSessaoExpirada(callback: (() => void) | null): void {
  aoExpirarSessao = callback;
}

// Geração da sessão: cada chamada protegida guarda a geração ao iniciar, e um 401 só vale se a geração ainda for
// a mesma. Assim a resposta atrasada de uma sessão antiga (já saída ou expirada) não derruba a sessão nova.
// O App chama novaGeracaoDeSessao() em cada login, logout e expiração.
let geracaoDaSessao = 0;
export function novaGeracaoDeSessao(): void {
  geracaoDaSessao += 1;
}

async function chamar<T>(caminho: string, init?: RequestInit, protegida = true): Promise<T> {
  const geracaoAoIniciar = geracaoDaSessao;
  let resposta: Response;
  try {
    resposta = await fetch(caminho, init);
  } catch {
    throw new ErroDeApi('Não foi possível conectar ao servidor. Verifique sua conexão e tente de novo.');
  }
  const corpo = (await resposta.json().catch(() => null)) as {
    erro?: { mensagem?: string; campos?: Record<string, string>; codigo?: string };
  } | null;
  if (!resposta.ok) {
    if (
      protegida &&
      resposta.status === 401 &&
      corpo?.erro?.codigo === 'nao_autenticado' &&
      geracaoAoIniciar === geracaoDaSessao
    ) {
      aoExpirarSessao?.();
    }
    throw new ErroDeApi(
      corpo?.erro?.mensagem ?? 'Algo deu errado. Tente de novo.',
      corpo?.erro?.campos,
      corpo?.erro?.codigo,
    );
  }
  return corpo as T;
}

function enviarJson(corpo: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) };
}

export type ItemBase = { produto_id: number; produto: string; base_semana: number };
export type BasePrevisao = {
  semana_alvo: string;
  dias_com_registro: number;
  historico_suficiente: boolean;
  itens: ItemBase[];
  totais: { base: number };
};

export type ItemPrevisao = {
  produto_id: number;
  produto: string;
  base_semana: number;
  quantidade_sugerida: number;
  variacao_unidades: number;
  variacao_percentual: number;
  custo_estimado: number;
  receita_potencial: number;
  justificativa: string | null;
};

export type Previsao = {
  previsao_id: number;
  semana_alvo: string;
  status: 'pendente' | 'aprovado';
  evento: { descricao: string | null; efeito: string; percentual: number | null };
  confianca_geral: 'baixa' | 'media' | 'alta' | null;
  itens: ItemPrevisao[];
  totais: {
    base: number;
    sugerido: number;
    variacao_unidades: number;
    variacao_percentual: number;
    custo_estimado: number;
    receita_potencial: number;
  };
};

// Rotas de acesso. O corpo (e-mail e senha) nunca vai para log; a sessão é só o cookie httpOnly, que o
// navegador envia sozinho por ser a mesma origem (nada em localStorage nem sessionStorage).
function acesso<T>(caminho: string, init?: RequestInit): Promise<T> {
  return chamar<T>(caminho, init, false);
}

export const api = {
  eu: () => acesso<{ usuario: Usuario }>('/auth/eu'),
  entrar: (credenciais: { email: string; senha: string }) =>
    acesso<{ usuario: Usuario }>('/auth/login', enviarJson(credenciais)),
  cadastrar: (credenciais: { email: string; senha: string }) =>
    acesso<{ usuario: Usuario }>('/auth/cadastro', enviarJson(credenciais)),
  // 204 sem corpo: chamar() devolve null.
  sair: () => acesso<null>('/auth/logout', { method: 'POST' }),
  listarProdutos: () => chamar<Produto[]>('/produtos'),
  criarProduto: (produto: { nome: string; custo_unitario: number; preco_venda: number }) =>
    chamar<Produto>('/produtos', enviarJson(produto)),
  registrarVendas: (lote: { data: string; itens: { produto_id: number; quantidade: number }[] }) =>
    chamar<{ data: string; total_itens: number }>('/vendas', enviarJson(lote)),
  buscarBase: () => chamar<BasePrevisao>('/previsao/base'),
  gerarPrevisao: (evento: { descricao?: string; efeito?: string; percentual?: number }) =>
    chamar<Previsao>('/previsao', enviarJson({ evento })),
  aprovarPrevisao: (id: number) =>
    chamar<{ previsao_id: number; status: string }>(`/previsoes/${id}/aprovar`, { method: 'PATCH' }),
};
