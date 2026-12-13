import { useCallback, useEffect, useState } from 'react';
import { api, ErroDeApi, registrarSessaoExpirada, type Usuario } from './api';
import { IconeAviso, IconeSair, IconeTrigo } from './icones';
import { Rodape } from './Rodape';
import { Acesso } from './telas/Acesso';
import { Catalogo } from './telas/Catalogo';
import { PreverSemana } from './telas/PreverSemana';
import { RegistrarVendas } from './telas/RegistrarVendas';

const ABAS = [
  { id: 'catalogo', rotulo: 'Catálogo' },
  { id: 'vendas', rotulo: 'Registrar Vendas' },
  { id: 'previsao', rotulo: 'Prever Próxima Semana' },
] as const;

type IdAba = (typeof ABAS)[number]['id'];

// Estado de sessão (seção 5.0): o app começa conferindo GET /auth/eu e só mostra as abas com sessão.
type Sessao =
  | { situacao: 'verificando' }
  | { situacao: 'falha'; mensagem: string }
  | { situacao: 'anonimo'; aviso?: string }
  | { situacao: 'logado'; usuario: Usuario };

const AVISO_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre de novo.';

export function App() {
  const [sessao, setSessao] = useState<Sessao>({ situacao: 'verificando' });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    api
      .eu()
      .then(({ usuario }) => ativo && setSessao({ situacao: 'logado', usuario }))
      .catch((erro: Error) => {
        if (!ativo) return;
        // 401 no carregamento é um visitante sem sessão: tela de acesso SEM o aviso de sessão expirada.
        if (erro instanceof ErroDeApi && erro.codigo === 'nao_autenticado') setSessao({ situacao: 'anonimo' });
        else setSessao({ situacao: 'falha', mensagem: erro.message });
      });
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  // Ponto único: qualquer chamada protegida com 401 nao_autenticado volta à tela de acesso com o aviso.
  useEffect(() => {
    registrarSessaoExpirada(() =>
      setSessao((atual) => (atual.situacao === 'logado' ? { situacao: 'anonimo', aviso: AVISO_SESSAO_EXPIRADA } : atual)),
    );
    return () => registrarSessaoExpirada(null);
  }, []);

  const sair = useCallback(async () => {
    // Volta à tela de acesso mesmo se o logout falhar na rede; o estado das telas some porque elas desmontam.
    await api.sair().catch(() => undefined);
    setSessao({ situacao: 'anonimo' });
  }, []);

  if (sessao.situacao === 'verificando') {
    return (
      <div className="app app-centro">
        <p className="carregando-sessao" role="status">
          <span className="spinner spinner-marrom" aria-hidden="true" />
          Carregando...
        </p>
      </div>
    );
  }

  if (sessao.situacao === 'falha') {
    return (
      <div className="app app-centro">
        <div className="caixa-erro-linha falha-sessao" role="alert">
          <IconeAviso />
          <p>{sessao.mensagem}</p>
          <button
            type="button"
            onClick={() => {
              setSessao({ situacao: 'verificando' });
              setTentativa((n) => n + 1);
            }}
          >
            Tentar de novo
          </button>
        </div>
      </div>
    );
  }

  if (sessao.situacao === 'anonimo') {
    return (
      <div className="app">
        <Acesso aviso={sessao.aviso} aoEntrar={(usuario) => setSessao({ situacao: 'logado', usuario })} />
      </div>
    );
  }

  // key: trocar de padeiro (ou sair e entrar de novo) remonta tudo, sem sobrar produto nem previsão em memória.
  return <AreaLogada key={sessao.usuario.id} usuario={sessao.usuario} aoSair={sair} />;
}

function AreaLogada({ usuario, aoSair }: { usuario: Usuario; aoSair: () => Promise<void> }) {
  const [aba, setAba] = useState<IdAba>('catalogo');
  const [saindo, setSaindo] = useState(false);

  return (
    <div className="app">
      <header className="topo">
        <div className="topo-conteudo">
          <IconeTrigo />
          <div className="logo-titulo">
            <h1>PãoCerto</h1>
            <p>Sua padaria, no controle</p>
          </div>
          <div className="topo-sessao">
            <span className="topo-email" title={usuario.email}>
              {usuario.email}
            </span>
            <button
              type="button"
              className="botao-sair"
              disabled={saindo}
              onClick={() => {
                setSaindo(true);
                void aoSair();
              }}
            >
              <IconeSair />
              Sair
            </button>
          </div>
        </div>
        <svg className="topo-onda" viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="topo-onda-borda" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="30">
              <stop offset="0" stopColor="#68301A" />
              <stop offset="1" stopColor="#7B2D1B" />
            </linearGradient>
            <linearGradient id="topo-onda-bege" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#F3E3C8" />
              <stop offset="1" stopColor="#F6E3BF" />
            </linearGradient>
            <filter id="topo-onda-sombra" x="-5%" y="-20%" width="110%" height="170%">
              <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#C61F1C" floodOpacity="0.22" />
            </filter>
          </defs>
          <path d="M0 22C120 6 260 4 400 18 540 32 680 30 800 20V60H0z" fill="url(#topo-onda-bege)" />
          <path d="M0 29C130 13 270 9 410 23 550 37 690 38 800 27V60H0z" fill="currentColor" />
          <path d="M0 22C120 6 260 4 400 18 540 32 680 30 800 20V0H0z" fill="url(#topo-onda-borda)" filter="url(#topo-onda-sombra)" />
        </svg>
      </header>
      <nav role="tablist" aria-label="Seções" className="abas">
        {ABAS.map((a) => (
          <button
            key={a.id}
            role="tab"
            id={`aba-${a.id}`}
            aria-selected={aba === a.id}
            aria-controls="painel"
            className={aba === a.id ? 'aba ativa' : 'aba'}
            onClick={() => setAba(a.id)}
          >
            {a.rotulo}
          </button>
        ))}
      </nav>
      <main id="painel" role="tabpanel" aria-labelledby={`aba-${aba}`}>
        {aba === 'catalogo' && <Catalogo />}
        {aba === 'vendas' && <RegistrarVendas irParaCatalogo={() => setAba('catalogo')} />}
        {aba === 'previsao' && <PreverSemana irParaVendas={() => setAba('vendas')} />}
      </main>
      <Rodape />
    </div>
  );
}
