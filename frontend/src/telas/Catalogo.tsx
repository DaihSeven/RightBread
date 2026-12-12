import { useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../api';
import { lerDinheiro, moeda } from '../formato';
import { useProdutos } from '../useCarregar';

type Campos = { nome?: string; custo?: string; preco?: string };

// Nomes dos campos na API -> nomes dos campos no formulário.
const CAMPO_DA_API: Record<string, keyof Campos> = { nome: 'nome', custo_unitario: 'custo', preco_venda: 'preco' };

export function Catalogo() {
  const { estado, recarregar } = useProdutos();
  const [nome, setNome] = useState('');
  const [custo, setCusto] = useState('');
  const [preco, setPreco] = useState('');
  const [erros, setErros] = useState<Campos>({});
  const [erroGeral, setErroGeral] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function cadastrar(e: FormEvent) {
    e.preventDefault();
    setSucesso('');
    setErroGeral('');

    const novosErros: Campos = {};
    const nomeLimpo = nome.trim();
    if (!nomeLimpo) novosErros.nome = 'Informe o nome do produto.';
    else if (nomeLimpo.length > 60) novosErros.nome = 'O nome deve ter no máximo 60 caracteres.';
    const custoNumero = lerDinheiro(custo);
    const precoNumero = lerDinheiro(preco);
    if (Number.isNaN(custoNumero)) novosErros.custo = 'Informe um valor válido, como 3,50.';
    else if (custoNumero > 9999.99) novosErros.custo = 'O custo deve ser no máximo 9.999,99.';
    if (Number.isNaN(precoNumero)) novosErros.preco = 'Informe um valor válido, como 7,00.';
    else if (precoNumero > 9999.99) novosErros.preco = 'O preço deve ser no máximo 9.999,99.';
    setErros(novosErros);
    if (Object.keys(novosErros).length > 0) return;

    setEnviando(true);
    try {
      const criado = await api.criarProduto({ nome: nomeLimpo, custo_unitario: custoNumero, preco_venda: precoNumero });
      setNome('');
      setCusto('');
      setPreco('');
      setSucesso(`"${criado.nome}" cadastrado.`);
      recarregar();
    } catch (erro) {
      const doServidor: Campos = {};
      const campos = (erro as { campos?: Record<string, string> }).campos ?? {};
      for (const [campoApi, mensagem] of Object.entries(campos)) {
        const campo = CAMPO_DA_API[campoApi];
        if (campo) doServidor[campo] = mensagem;
      }
      setErros(doServidor);
      if (Object.keys(doServidor).length === 0) setErroGeral((erro as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  // ✓ verde (só visual): o texto digitado já passa nas mesmas regras do envio e o campo não tem erro.
  const nomeLimpo = nome.trim();
  const custoLido = lerDinheiro(custo);
  const precoLido = lerDinheiro(preco);
  const valido = {
    nome: !erros.nome && nomeLimpo.length > 0 && nomeLimpo.length <= 60,
    custo: !erros.custo && !Number.isNaN(custoLido) && custoLido <= 9999.99,
    preco: !erros.preco && !Number.isNaN(precoLido) && precoLido <= 9999.99,
  };

  return (
    <section>
      <h2>Catálogo</h2>

      <h3>Seus produtos</h3>
      {estado.situacao === 'carregando' && <p role="status">Carregando produtos…</p>}
      {estado.situacao === 'erro' && (
        <div className="caixa-erro-linha" role="alert">
          <IconeAviso />
          <p>{estado.mensagem}</p>
          <button type="button" onClick={recarregar}>Tentar de novo</button>
        </div>
      )}
      {estado.situacao === 'pronto' && estado.produtos.length === 0 && (
        <p className="vazio">Você ainda não tem produtos. Cadastre o primeiro no formulário abaixo.</p>
      )}
      {estado.situacao === 'pronto' && estado.produtos.length > 0 && (
        <ul className="lista-produtos">
          {estado.produtos.map((p) => (
            <li key={p.id} className="produto-cartao">
              <span className="produto-nome">{p.nome}</span>
              <span className="produto-valor">
                <span className="produto-rotulo">Custo:</span> {moeda(p.custo_unitario)}
              </span>
              <span className="produto-valor">
                <span className="produto-rotulo">Preço:</span> {moeda(p.preco_venda)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={cadastrar} noValidate className="cartao">
        <h3 className="novo-produto-titulo">
          <IconeMais /> Novo produto
        </h3>
        <Campo id="nome" rotulo="Nome" erro={erros.nome} valido={valido.nome}>
          <input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoComplete="off"
            aria-invalid={!!erros.nome} aria-describedby={erros.nome ? 'erro-nome' : undefined} />
        </Campo>
        <Campo id="custo" rotulo="Custo unitário (R$)" erro={erros.custo} valido={valido.custo}>
          <input id="custo" value={custo} onChange={(e) => setCusto(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off"
            aria-invalid={!!erros.custo} aria-describedby={erros.custo ? 'erro-custo' : undefined} />
        </Campo>
        <Campo id="preco" rotulo="Preço de venda (R$)" erro={erros.preco} valido={valido.preco}>
          <input id="preco" value={preco} onChange={(e) => setPreco(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off"
            aria-invalid={!!erros.preco} aria-describedby={erros.preco ? 'erro-preco' : undefined} />
        </Campo>
        {erroGeral && (
          <div className="caixa-erro-linha" role="alert">
            <IconeAviso />
            <p>{erroGeral}</p>
          </div>
        )}
        {sucesso && <p className="sucesso" role="status">{sucesso}</p>}
        <button type="submit" className="primario" disabled={enviando}>
          {enviando ? 'Cadastrando…' : 'Cadastrar'}
        </button>
      </form>

      {estado.situacao === 'pronto' && estado.produtos.length === 0 && (
        <p className="dica-box">
          <span>
            <strong>Dica:</strong> cadastre seu primeiro produto para começar a registrar vendas e prever a próxima semana.
          </span>
        </p>
      )}
    </section>
  );
}

function Campo(props: { id: string; rotulo: string; erro?: string; valido?: boolean; children: ReactNode }) {
  return (
    <div className="campo">
      <label htmlFor={props.id}>{props.rotulo}</label>
      <div className="campo-entrada">
        {props.children}
        {props.valido && <span className="campo-ok" aria-hidden="true">✓</span>}
      </div>
      {props.erro && (
        <p className="erro-campo" id={`erro-${props.id}`}>
          <IconeAviso />
          <span>{props.erro}</span>
        </p>
      )}
    </div>
  );
}

// Ícones decorativos (SVG inline, escondidos dos leitores de tela).
function IconeMais() {
  return (
    <svg className="icone icone-mais" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <path d="M12 6.5v11M6.5 12h11" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function IconeAviso() {
  return (
    <svg className="icone icone-aviso" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path d="M12 2.5 22.5 21h-21z" fill="currentColor" />
      <path d="M12 9.5v5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="17.6" r="1.3" fill="#fff" />
    </svg>
  );
}
