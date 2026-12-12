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
