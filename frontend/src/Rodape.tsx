import { IlustracaoCesta, IlustracaoTrigo } from './ilustracoes';

// Rodapé ilustrado de largura total: onda creme e dourada no topo, cesta à esquerda, trigo à direita
// e o texto ao centro (em telas estreitas o texto vai em cima, em duas linhas, e as ilustrações embaixo).
// Fica no fluxo normal da página (não é fixo), então nunca cobre campo nem botão.
export function Rodape() {
  return (
    <footer className="rodape">
      <svg className="rodape-onda" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="rodape-onda-dourada" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#F1D9A6" />
            <stop offset="1" stopColor="#F6E3BF" />
          </linearGradient>
        </defs>
        <path d="M0 58C180 6 330 20 520 56 720 94 900 92 1090 48 1230 16 1340 22 1440 52V120H0z" fill="url(#rodape-onda-dourada)" />
        <path d="M0 84C200 40 360 56 560 84 760 112 940 104 1130 72 1260 50 1360 56 1440 76V120H0z" fill="#FBEFD6" />
      </svg>
      <div className="rodape-corpo">
        <div className="rodape-conteudo">
          <IlustracaoCesta className="rodape-cesta" />
          <p className="rodape-texto">
            <span className="rodape-nome">PãoCerto</span>
            <span className="rodape-sep"> · </span>
            <span className="rodape-slogan">Sua padaria, no controle</span>
          </p>
          <IlustracaoTrigo className="rodape-trigo" />
        </div>
      </div>
    </footer>
  );
}
