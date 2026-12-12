import { useState } from 'react';
import { IconeTrigo } from './icones';
import { Rodape } from './Rodape';
import { Catalogo } from './telas/Catalogo';
import { PreverSemana } from './telas/PreverSemana';
import { RegistrarVendas } from './telas/RegistrarVendas';

const ABAS = [
  { id: 'catalogo', rotulo: 'Catálogo' },
  { id: 'vendas', rotulo: 'Registrar Vendas' },
  { id: 'previsao', rotulo: 'Prever Próxima Semana' },
] as const;

type IdAba = (typeof ABAS)[number]['id'];

export function App() {
  const [aba, setAba] = useState<IdAba>('catalogo');

  return (
    <div className="app">
      <header className="topo">
        <div className="topo-conteudo">
          <IconeTrigo />
          <div className="logo-titulo">
            <h1>PãoCerto</h1>
            <p>Sua padaria, no controle</p>
          </div>
        </div>
        <svg className="topo-onda" viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="topo-onda-borda" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="56">
              <stop offset="0" stopColor="#68301A" />
              <stop offset="1" stopColor="#7B2D1B" />
            </linearGradient>
            <filter id="topo-onda-sombra" x="-5%" y="-20%" width="110%" height="170%">
              <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#C61F1C" floodOpacity="0.22" />
            </filter>
          </defs>
          <path d="M0 42C150 2 330 -2 480 30 620 58 720 54 800 14V60H0z" fill="currentColor" />
          <path d="M0 42C150 2 330 -2 480 30 620 58 720 54 800 14V0H0z" fill="url(#topo-onda-borda)" filter="url(#topo-onda-sombra)" />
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
