import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { hojeSaoPaulo } from '../formato';
import { useProdutos } from '../useCarregar';

type Props = { irParaCatalogo: () => void };

export function RegistrarVendas({ irParaCatalogo }: Props) {
  const { estado, recarregar } = useProdutos();
  const [data, setData] = useState(hojeSaoPaulo());
  const [quantidades, setQuantidades] = useState<Record<number, string>>({});
  const [errosPorProduto, setErrosPorProduto] = useState<Record<number, string>>({});
  const [erroGeral, setErroGeral] = useState('');
  const [total, setTotal] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent, produtoIds: number[]) {
    e.preventDefault();
    setTotal(null);
    setErroGeral('');
    const erros: Record<number, string> = {};
    const itens: { produto_id: number; quantidade: number }[] = [];

    // Campo em branco = sem registro; 0 é um registro com zero (RN2).
    for (const id of produtoIds) {
      const texto = (quantidades[id] ?? '').trim();
      if (texto === '') continue;
      if (!/^\d+$/.test(texto)) erros[id] = 'Use um número inteiro, como 12.';
      else if (Number(texto) > 100000) erros[id] = 'No máximo 100000.';
      else itens.push({ produto_id: id, quantidade: Number(texto) });
    }
    setErrosPorProduto(erros);
    if (Object.keys(erros).length > 0) return;
    if (itens.length === 0) return setErroGeral('Informe a quantidade de pelo menos um produto.');
    if (!itens.some((i) => i.quantidade > 0)) return setErroGeral('Informe ao menos uma quantidade maior que zero.');
    if (!data) return setErroGeral('Escolha a data das vendas.');

    setSalvando(true);
    try {
      const resposta = await api.registrarVendas({ data, itens });
      setTotal(resposta.total_itens);
    } catch (erro) {
      // O servidor aponta o item com problema (itens.N.quantidade); mostra junto do campo.
      const campos = (erro as { campos?: Record<string, string> }).campos ?? {};
      const doServidor: Record<number, string> = {};
      for (const [chave, mensagem] of Object.entries(campos)) {
        const m = /^itens\.(\d+)\./.exec(chave);
        const item = m ? itens[Number(m[1])] : undefined;
        if (item) doServidor[item.produto_id] = mensagem;
      }
      setErrosPorProduto(doServidor);
      if (Object.keys(doServidor).length === 0) setErroGeral((erro as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const hoje = hojeSaoPaulo();

  return (
    <section>
      <h2>Registrar Vendas</h2>
      {estado.situacao === 'carregando' && <p role="status">Carregando produtos…</p>}
      {estado.situacao === 'erro' && (
        <div className="caixa-erro-linha" role="alert">
          <IconeAviso />
          <p>{estado.mensagem}</p>
          <button type="button" onClick={recarregar}>Tentar de novo</button>
        </div>
      )}
      {estado.situacao === 'pronto' && estado.produtos.length === 0 && (
        <p className="vazio">
          Você ainda não tem produtos para registrar vendas.{' '}
          <button type="button" className="link" onClick={irParaCatalogo}>Cadastre o primeiro no Catálogo</button>.
        </p>
      )}
      {estado.situacao === 'pronto' && estado.produtos.length > 0 && (
        <form
          onSubmit={(e) => salvar(e, estado.produtos.map((p) => p.id))}
          noValidate
          className="cartao"
        >
          <div className="campo">
            <label htmlFor="data">Data</label>
            <div className="campo-data">
              <input id="data" type="date" value={data} max={hoje} aria-describedby="legenda-data"
                onChange={(e) => { setData(e.target.value); setTotal(null); }} />
              <IconeCalendario />
            </div>
            <p className="data-hoje" id="legenda-data">
              {data === hoje ? 'Data de hoje. Não aceitamos datas futuras.' : 'Não aceitamos datas futuras.'}
            </p>
          </div>
          <div className="caixa-info">
            <IconeInfo />
            <span>
              <strong>Em branco</strong> = sem registro / <strong>0</strong> = venda com zero
            </span>
          </div>
          {estado.produtos.map((p) => (
            <div className="campo" key={p.id}>
              <div className="venda-linha">
                <label htmlFor={`qtd-${p.id}`}>{p.nome}</label>
                <input
                  id={`qtd-${p.id}`}
                  value={quantidades[p.id] ?? ''}
                  onChange={(e) => setQuantidades({ ...quantidades, [p.id]: e.target.value })}
                  inputMode="numeric"
                  placeholder="Quantidade"
                  autoComplete="off"
                  aria-invalid={!!errosPorProduto[p.id]}
                  aria-describedby={errosPorProduto[p.id] ? `erro-qtd-${p.id}` : undefined}
                />
              </div>
              {errosPorProduto[p.id] && (
                <p className="erro-campo" id={`erro-qtd-${p.id}`}>
                  <IconeAviso />
                  <span>{errosPorProduto[p.id]}</span>
                </p>
              )}
            </div>
          ))}
          {erroGeral && (
            <div className="caixa-erro-linha" role="alert">
              <IconeAviso />
              <p>{erroGeral}</p>
            </div>
          )}
          {total !== null && <p className="sucesso" role="status">Total de itens registrados: {total}</p>}
          <button type="submit" className="primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar Dia'}
          </button>
        </form>
      )}
    </section>
  );
}

// Ícones decorativos (SVG inline, escondidos dos leitores de tela).
function IconeAviso() {
  return (
    <svg className="icone icone-aviso" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path d="M12 2.5 22.5 21h-21z" fill="currentColor" />
      <path d="M12 9.5v5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="17.6" r="1.3" fill="#fff" />
    </svg>
  );
}

function IconeInfo() {
  return (
    <svg className="icone icone-info" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 11v6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="7.4" r="1.3" fill="currentColor" />
    </svg>
  );
}

function IconeCalendario() {
  return (
    <svg className="icone icone-calendario" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <rect x="3" y="5" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
