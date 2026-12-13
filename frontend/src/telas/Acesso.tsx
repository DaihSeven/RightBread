import { useRef, useState, type FormEvent } from 'react';
import { api, ErroDeApi, type Usuario } from '../api';
import {
  IconeAviso,
  IconeCadeado,
  IconeEntrar,
  IconeEnvelope,
  IconeNovaConta,
  IconeOlho,
  IconeTrigo,
} from '../icones';
import { IlustracaoCestaAcesso, IlustracaoOndas, IlustracaoTrigoAcesso } from '../ilustracoes-acesso';

type Modo = 'entrar' | 'criar';
type Credenciais = { email: string; senha: string };
type ErrosCampo = { email?: string; senha?: string };
type ErroGeral = { mensagem: string; podeTentarDeNovo: boolean };

const SENHA_MIN = 8;
const SENHA_MAX = 128;
// Formato básico (algo@dominio.ext, sem espaços); a validação de verdade é a do servidor.
const EMAIL_BASICO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TEXTOS: Record<Modo, { aba: string; titulo: string; frase: string; botao: string; enviando: string }> = {
  entrar: {
    aba: 'Entrar',
    titulo: 'Boas-vindas ao PãoCerto!',
    frase: 'Entre para gerenciar seu catálogo, registrar vendas e prever a próxima semana.',
    botao: 'Entrar',
    enviando: 'Entrando...',
  },
  criar: {
    aba: 'Criar conta',
    titulo: 'Crie sua conta',
    frase: 'Comece a cadastrar seus produtos e a prever a produção da semana.',
    botao: 'Criar conta',
    enviando: 'Criando conta...',
  },
};

// Mensagens fixas da seção 5.0 (item 4), pelo código do erro.
const MENSAGENS: Record<string, string> = {
  credenciais_invalidas: 'E-mail ou senha incorretos.',
  email_ja_cadastrado: 'Este e-mail já está cadastrado.',
  limite_de_uso: 'Muitas tentativas. Tente de novo em alguns minutos.',
  servico_indisponivel: 'Serviço indisponível no momento. Tente de novo.',
};

type Props = {
  // "Sua sessão expirou. Entre de novo." quando o App chegou aqui por um 401 nao_autenticado (5.0, item 7).
  aviso?: string;
  aoEntrar: (usuario: Usuario) => void;
};

// Tela de acesso (seção 5.0): Entrar e Criar conta, alternadas por abas ou pelo botão secundário.
// Os erros vêm do servidor, que é quem decide. No cliente só se confere campo vazio, o formato básico do e-mail e,
// ao criar conta, o tamanho da senha (8 a 128, RN13). Ao entrar a senha não é conferida: a resposta é sempre a genérica.
export function Acesso({ aviso, aoEntrar }: Props) {
  const [modo, setModo] = useState<Modo>('entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errosCampo, setErrosCampo] = useState<ErrosCampo>({});
  const [erroGeral, setErroGeral] = useState<ErroGeral | null>(null);
  // Só para o "Tentar de novo" do 503 ou da falha de rede: fica em memória e some ao trocar de aba ou ao entrar.
  const ultimaTentativa = useRef<{ modo: Modo; credenciais: Credenciais } | null>(null);

  const textos = TEXTOS[modo];

  function trocarModo(novo: Modo) {
    if (enviando || novo === modo) return;
    setModo(novo);
    setSenha('');
    setMostrarSenha(false);
    setErrosCampo({});
    setErroGeral(null);
    ultimaTentativa.current = null;
  }

  async function enviar(modoEnvio: Modo, credenciais: Credenciais) {
    setEnviando(true);
    setErrosCampo({});
    setErroGeral(null);
    try {
      const { usuario } = await (modoEnvio === 'entrar' ? api.entrar(credenciais) : api.cadastrar(credenciais));
      ultimaTentativa.current = null;
      aoEntrar(usuario);
      return;
    } catch (erro) {
      const codigo = erro instanceof ErroDeApi ? erro.codigo : undefined;
      const campos = erro instanceof ErroDeApi ? erro.campos : {};
      if (codigo === 'validacao' && (campos.email || campos.senha)) {
        setErrosCampo({ email: campos.email, senha: campos.senha });
      } else if (codigo === 'email_ja_cadastrado') {
        setErrosCampo({ email: MENSAGENS.email_ja_cadastrado });
      } else {
        // Sem código: falha de rede (a mensagem de chamar() já orienta) ou resposta inesperada.
        const podeTentarDeNovo = codigo === 'servico_indisponivel' || codigo === undefined;
        const mensagem = (codigo && MENSAGENS[codigo]) ?? (erro as Error).message;
        setErroGeral({ mensagem, podeTentarDeNovo });
        ultimaTentativa.current = podeTentarDeNovo ? { modo: modoEnvio, credenciais } : null;
      }
      // Depois de um erro o e-mail fica e a senha é limpa (o "Tentar de novo" usa a cópia em memória).
      setSenha('');
    }
    setEnviando(false);
  }

  function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const credenciais = { email: email.trim(), senha };
    const vazios: ErrosCampo = {};
    if (!credenciais.email) vazios.email = 'Informe o e-mail.';
    else if (!EMAIL_BASICO.test(credenciais.email)) vazios.email = 'Informe um e-mail válido.';
    if (!credenciais.senha) vazios.senha = 'Informe a senha.';
    else if (modo === 'criar' && (credenciais.senha.length < SENHA_MIN || credenciais.senha.length > SENHA_MAX)) {
      vazios.senha = `A senha deve ter de ${SENHA_MIN} a ${SENHA_MAX} caracteres.`;
    }
    if (vazios.email || vazios.senha) {
      setErrosCampo(vazios);
      setErroGeral(null);
      return;
    }
    void enviar(modo, credenciais);
  }

  function tentarDeNovo() {
    const tentativa = ultimaTentativa.current;
    if (tentativa && !enviando) void enviar(tentativa.modo, tentativa.credenciais);
  }

  const descricaoSenha = [modo === 'criar' ? 'dica-senha' : '', errosCampo.senha ? 'erro-senha' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div className="acesso-fundo">
      {/* Ondas sobrepostas presas à base da janela, atrás do cartão, de ponta a ponta. */}
      <IlustracaoOndas className="acesso-onda" />
      <div className="acesso-palco">
        <main className="acesso" aria-labelledby="acesso-titulo">
          <div className="acesso-marca">
            <IconeTrigo className="acesso-trigo" />
            <div>
              <h1 className="acesso-nome">PãoCerto</h1>
              <p className="acesso-slogan">Sua padaria, no controle</p>
            </div>
          </div>
    
          {aviso && (
            <p className="caixa-info acesso-aviso" role="status">
              <IconeAviso className="icone icone-info" />
              {aviso}
            </p>
          )}
    
          <div role="tablist" aria-label="Forma de acesso" className="acesso-abas">
            {(['entrar', 'criar'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                id={`aba-${m}`}
                aria-selected={modo === m}
                aria-controls="acesso-painel"
                className={modo === m ? 'aba ativa' : 'aba'}
                onClick={() => trocarModo(m)}
                disabled={enviando && modo !== m}
              >
                {m === 'entrar' ? <IconeEntrar /> : <IconeNovaConta />}
                {TEXTOS[m].aba}
              </button>
            ))}
          </div>
    
          <section id="acesso-painel" role="tabpanel" aria-labelledby={`aba-${modo}`} className="acesso-painel">
            <h2 id="acesso-titulo" className="acesso-titulo">{textos.titulo}</h2>
            <p className="acesso-frase">{textos.frase}</p>
    
            <form noValidate onSubmit={aoEnviar}>
              <div className="campo">
                <label htmlFor="acesso-email" className="rotulo-icone">
                  <IconeEnvelope />
                  E-mail
                </label>
                <input
                  id="acesso-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="nome@exemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={errosCampo.email ? true : undefined}
                  aria-describedby={errosCampo.email ? 'erro-email' : undefined}
                />
                {errosCampo.email && (
                  <p id="erro-email" className="erro-campo" role="alert">
                    <IconeAviso tamanho={16} />
                    {errosCampo.email}
                  </p>
                )}
              </div>
    
              <div className="campo">
                <label htmlFor="acesso-senha" className="rotulo-icone">
                  <IconeCadeado />
                  Senha
                </label>
                <div className="campo-senha">
                  <input
                    id="acesso-senha"
                    type={mostrarSenha ? 'text' : 'password'}
                    name="senha"
                    autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
                    placeholder="Digite sua senha"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    aria-invalid={errosCampo.senha ? true : undefined}
                    aria-describedby={descricaoSenha || undefined}
                  />
                  <button
                    type="button"
                    className="mostrar-senha"
                    aria-pressed={mostrarSenha}
                    aria-controls="acesso-senha"
                    aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                    onClick={() => setMostrarSenha((v) => !v)}
                  >
                    <IconeOlho cortado={mostrarSenha} />
                  </button>
                </div>
                {modo === 'criar' && (
                  <p id="dica-senha" className="dica-senha">
                    {SENHA_MIN} a {SENHA_MAX} caracteres
                  </p>
                )}
                {errosCampo.senha && (
                  <p id="erro-senha" className="erro-campo" role="alert">
                    <IconeAviso tamanho={16} />
                    {errosCampo.senha}
                  </p>
                )}
              </div>
    
              {erroGeral && (
                <div className="caixa-erro-linha" role="alert">
                  <IconeAviso />
                  <p>{erroGeral.mensagem}</p>
                  {erroGeral.podeTentarDeNovo && (
                    <button type="button" onClick={tentarDeNovo} disabled={enviando}>
                      Tentar de novo
                    </button>
                  )}
                </div>
              )}
    
              <button type="submit" className="primario primario-marrom" disabled={enviando} aria-busy={enviando}>
                {enviando ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    {textos.enviando}
                  </>
                ) : (
                  <>
                    {modo === 'entrar' ? <IconeEntrar /> : <IconeNovaConta />}
                    {textos.botao}
                  </>
                )}
              </button>
            </form>
    
            <div className="separador-ou" aria-hidden="true">
              <span>ou</span>
            </div>
    
            {modo === 'entrar' ? (
              <button type="button" className="secundario-largo" onClick={() => trocarModo('criar')} disabled={enviando}>
                <IconeNovaConta />
                Criar conta
              </button>
            ) : (
              <button type="button" className="secundario-largo" onClick={() => trocarModo('entrar')} disabled={enviando}>
                <IconeEntrar />
                Já tenho conta
              </button>
            )}
          </section>
        </main>
        {/* Decoração em SVG inline (aria-hidden, sem clique): cesta e trigo encostados nos cantos de baixo do cartão. */}
        <IlustracaoCestaAcesso className="acesso-cesta" />
        <IlustracaoTrigoAcesso className="acesso-ramo" />
      </div>
    </div>
  );
}
