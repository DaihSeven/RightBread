import { useState } from 'react';
import { IconeTrigo } from './icones';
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
        <IconeTrigo />
        <div className="logo-titulo">
          <h1>PãoCerto</h1>
          <p>Sua padaria, no controle</p>
        </div>
        <svg className="topo-onda" viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path d="M0 42C150 2 330 -2 480 30 620 58 720 54 800 14V60H0z" fill="currentColor" />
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
    </div>
  );
}
