// Ilustrações decorativas da tela de acesso: SVG inline próprio, com degradês, sem imagem e sem biblioteca.
// Os ids dos degradês são únicos por instância (useId), então a mesma ilustração pode aparecer mais de uma vez.
// São decorativas: aria-hidden, sem foco e sem captura de clique (pointer-events: none).

import { useId } from 'react';

type Props = { className?: string };

// useId devolve caracteres que não servem em url(#...) em todos os navegadores; fica só o que é seguro.
function usarPrefixo(): string {
  return `il${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

const ESTILO_DECORATIVO = { pointerEvents: 'none' } as const;

// ── Ondas ── três camadas sobrepostas (bege dourado, bege claro e creme) de ponta a ponta da janela.
// A camada da frente termina em #FBEFD6 (--creme-rodape), a mesma cor da faixa de base da tela.
export function IlustracaoOndas({ className }: Props) {
  const p = usarPrefixo();
  return (
    <svg
      className={className}
      style={ESTILO_DECORATIVO}
      viewBox="0 0 1440 240"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${p}-dourada`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E6C17E" />
          <stop offset="1" stopColor="#F0D6A2" />
        </linearGradient>
        <linearGradient id={`${p}-bege`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F1DCB1" />
          <stop offset="1" stopColor="#F7E7C6" />
        </linearGradient>
        <linearGradient id={`${p}-creme`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FCF2DD" />
          <stop offset="1" stopColor="#FBEFD6" />
        </linearGradient>
      </defs>
      <path
        d="M0 86C160 26 330 22 520 66 720 112 900 118 1090 70 1240 34 1350 38 1440 66V240H0z"
        fill={`url(#${p}-dourada)`}
      />
      <path
        d="M0 128C190 76 370 88 560 120 760 154 950 150 1140 110 1270 86 1370 90 1440 106V240H0z"
        fill={`url(#${p}-bege)`}
      />
      <path
        d="M0 128C190 76 370 88 560 120 760 154 950 150 1140 110 1270 86 1370 90 1440 106"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.55"
        strokeWidth="3"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M0 170C220 132 400 144 600 168 800 192 980 186 1170 158 1290 142 1380 146 1440 156V240H0z"
        fill={`url(#${p}-creme)`}
      />
    </svg>
  );
}

// ── Cesta ── vime trançado (fitas alternadas sobre montantes), aro torcido, quatro pães artesanais com cortes
// (pestana, quadriculado e talhos) e um pano de linho listrado caindo pela frente, à esquerda.

// Corte de pão: o miolo claro que se abre (traço grosso) e a borda escura da crosta logo abaixo (traço fino).
function Corte({ d, largura = 5, id }: { d: string; largura?: number; id: string }) {
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke="#8E4E1A" strokeOpacity="0.45" strokeWidth={largura + 1.6} transform="translate(0 1.4)" />
      <path d={d} stroke={`url(#${id}-miolo)`} strokeWidth={largura} />
    </g>
  );
}

export function IlustracaoCestaAcesso({ className }: Props) {
  const p = usarPrefixo();
  const fileiras = [0, 1, 2, 3, 4, 5, 6];
  const colunas = Array.from({ length: 15 }, (_, i) => i);
  const voltas = Array.from({ length: 23 }, (_, i) => i);
  const farinha = [
    [150, 84],
    [158, 80],
    [176, 78],
    [186, 83],
    [96, 72],
    [104, 68],
    [222, 54],
  ];
  return (
    <svg
      className={className}
      style={ESTILO_DECORATIVO}
      viewBox="0 0 320 210"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={`${p}-sombra`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#5F3014" stopOpacity="0.34" />
          <stop offset="1" stopColor="#5F3014" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${p}-crosta`} cx="38%" cy="26%" r="85%">
          <stop offset="0" stopColor="#FADF98" />
          <stop offset="0.42" stopColor="#E6A94F" />
          <stop offset="0.8" stopColor="#B86B24" />
          <stop offset="1" stopColor="#8E4E1A" />
        </radialGradient>
        <radialGradient id={`${p}-crosta-escura`} cx="40%" cy="28%" r="85%">
          <stop offset="0" stopColor="#EDBF6E" />
          <stop offset="0.5" stopColor="#C9853A" />
          <stop offset="1" stopColor="#7E4316" />
        </radialGradient>
        <linearGradient id={`${p}-miolo`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF4D6" />
          <stop offset="1" stopColor="#F2CB80" />
        </linearGradient>
        <linearGradient id={`${p}-vime`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#A9692B" />
          <stop offset="1" stopColor="#6E3A12" />
        </linearGradient>
        <linearGradient id={`${p}-fita`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F3CF8E" />
          <stop offset="0.5" stopColor="#D69B50" />
          <stop offset="1" stopColor="#A9682A" />
        </linearGradient>
        <linearGradient id={`${p}-lateral`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#5F3014" stopOpacity="0.4" />
          <stop offset="0.3" stopColor="#5F3014" stopOpacity="0" />
          <stop offset="0.7" stopColor="#5F3014" stopOpacity="0" />
          <stop offset="1" stopColor="#5F3014" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={`${p}-aro`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F6D597" />
          <stop offset="1" stopColor="#B87A35" />
        </linearGradient>
        <linearGradient id={`${p}-pano`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FAF0DC" />
          <stop offset="0.55" stopColor="#E8D6B0" />
          <stop offset="1" stopColor="#C8AB78" />
        </linearGradient>
        <clipPath id={`${p}-corpo`}>
          <path d="M28 116H292C290 156 272 190 232 200H88C48 190 30 156 28 116Z" />
        </clipPath>
      </defs>

      <ellipse cx="160" cy="200" rx="150" ry="10" fill={`url(#${p}-sombra)`} />

      {/* pão comprido (bâtard) ao fundo, com talhos diagonais */}
      <g transform="rotate(-16 214 66)">
        <ellipse cx="214" cy="66" rx="68" ry="25" fill={`url(#${p}-crosta-escura)`} />
        {[-40, -16, 8, 32].map((dx) => (
          <Corte key={dx} id={p} largura={4.5} d={`M${200 + dx} 76Q${208 + dx} 64 ${220 + dx} 56`} />
        ))}
        <ellipse cx="196" cy="54" rx="26" ry="6" fill="#fff" fillOpacity="0.22" />
      </g>

      {/* pão redondo à esquerda, com corte quadriculado */}
      <g>
        <ellipse cx="94" cy="92" rx="48" ry="38" fill={`url(#${p}-crosta)`} />
        <Corte id={p} largura={3.6} d="M64 80Q94 72 124 82" />
        <Corte id={p} largura={3.6} d="M66 102Q96 94 124 104" />
        <Corte id={p} largura={3.6} d="M80 62Q74 92 82 122" />
        <Corte id={p} largura={3.6} d="M106 60Q102 92 108 122" />
        <ellipse cx="78" cy="70" rx="16" ry="7" transform="rotate(-18 78 70)" fill="#fff" fillOpacity="0.3" />
      </g>

      {/* pão de fermentação natural, o maior, com a pestana (orelha) aberta */}
      <g>
        <ellipse cx="170" cy="100" rx="60" ry="43" fill={`url(#${p}-crosta)`} />
        <path d="M126 98C150 72 194 70 216 90C192 82 152 86 126 98Z" fill={`url(#${p}-miolo)`} />
        <path d="M126 98C152 86 192 82 216 90" fill="none" stroke="#8E4E1A" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
        <path d="M132 92C152 76 186 74 206 86" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
        <ellipse cx="146" cy="74" rx="20" ry="7" transform="rotate(-14 146 74)" fill="#fff" fillOpacity="0.26" />
        {farinha.slice(0, 4).map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="#fff" fillOpacity="0.6" />
        ))}
      </g>

      {/* pãozinho à direita, com três talhos */}
      <g transform="rotate(10 250 108)">
        <ellipse cx="250" cy="108" rx="36" ry="24" fill={`url(#${p}-crosta-escura)`} />
        {[-14, 0, 14].map((dx) => (
          <Corte key={dx} id={p} largura={3.4} d={`M${244 + dx} 118Q${248 + dx} 106 ${254 + dx} 98`} />
        ))}
        <ellipse cx="240" cy="96" rx="12" ry="4.5" fill="#fff" fillOpacity="0.25" />
      </g>
      {farinha.slice(4).map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="#fff" fillOpacity="0.55" />
      ))}

      {/* corpo da cesta: fundo escuro (montantes) e fitas de vime alternadas por cima, como num trançado */}
      <path d="M28 116H292C290 156 272 190 232 200H88C48 190 30 156 28 116Z" fill={`url(#${p}-vime)`} />
      <g clipPath={`url(#${p}-corpo)`}>
        {fileiras.map((f) =>
          colunas.map((c) => (
            <rect
              key={`${f}-${c}`}
              x={12 + c * 22 + (f % 2 ? 11 : 0)}
              y={122 + f * 12.5}
              width="19"
              height="9.5"
              rx="4.75"
              fill={`url(#${p}-fita)`}
            />
          )),
        )}
        <rect x="20" y="110" width="280" height="96" fill={`url(#${p}-lateral)`} />
        <rect x="20" y="116" width="280" height="8" fill="#5F3014" fillOpacity="0.28" />
        <ellipse cx="130" cy="140" rx="90" ry="12" fill="#fff" fillOpacity="0.12" />
      </g>

      {/* aro torcido */}
      <rect x="20" y="106" width="280" height="18" rx="9" fill={`url(#${p}-aro)`} />
      {voltas.map((i) => (
        <ellipse
          key={i}
          cx={28 + i * 12}
          cy="115"
          rx="8"
          ry="5"
          transform={`rotate(-35 ${28 + i * 12} 115)`}
          fill={i % 2 ? '#D69B50' : '#EFC57F'}
          stroke="#7A4515"
          strokeOpacity="0.35"
          strokeWidth="0.8"
        />
      ))}
      <path d="M28 109H292" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />

      {/* pano de linho listrado caindo pela frente, à esquerda */}
      <path
        d="M6 108C34 96 76 100 106 116C102 136 100 156 96 172C86 168 74 172 64 186C54 174 40 176 30 182C24 172 16 170 10 172C16 150 12 128 6 108Z"
        fill={`url(#${p}-pano)`}
      />
      <path d="M12 154C34 160 52 162 70 160C80 158 90 156 98 152" fill="none" stroke="#A0522D" strokeOpacity="0.55" strokeWidth="3" />
      <path d="M12 162C34 168 52 170 70 168C80 166 90 164 97 160" fill="none" stroke="#A0522D" strokeOpacity="0.4" strokeWidth="1.6" />
      <path d="M64 186C62 174 66 164 74 158" fill="none" stroke="#9C7F4F" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M20 118C30 130 36 146 38 170M44 112C50 128 54 146 56 172M72 112C76 128 80 146 82 166"
        fill="none"
        stroke="#9C7F4F"
        strokeOpacity="0.35"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M8 110C34 100 72 102 102 116" fill="none" stroke="#fff" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// ── Trigo ── uma espiga com a origem no pé da haste: a haste sobe e os grãos saem em pares até a ponta,
// com barbas finas. O ângulo inclina a espiga (negativo = para a esquerda, em direção ao cartão).
function Espiga({ id, x, y, angulo, escala }: { id: string; x: number; y: number; angulo: number; escala: number }) {
  const pares = [0, 1, 2, 3, 4, 5, 6];
  return (
    <g transform={`translate(${x} ${y}) rotate(${angulo}) scale(${escala})`}>
      <path d="M0 0C-2 -34 -2 -72 0 -110" fill="none" stroke={`url(#${id}-haste)`} strokeWidth="3.4" strokeLinecap="round" />
      {pares.map((i) => {
        const gy = -104 - i * 17;
        const w = 1 - i * 0.045;
        return (
          <g key={i}>
            <ellipse cx={-7 * w} cy={gy - 4} rx="5.2" ry="11" transform={`rotate(-28 ${-7 * w} ${gy - 4})`} fill={`url(#${id}-grao)`} />
            <ellipse cx={7 * w} cy={gy - 4} rx="5.2" ry="11" transform={`rotate(28 ${7 * w} ${gy - 4})`} fill={`url(#${id}-grao)`} />
            <ellipse cx={-8.4 * w} cy={gy - 8} rx="1.4" ry="4" transform={`rotate(-28 ${-8.4 * w} ${gy - 8})`} fill="#fff" fillOpacity="0.45" />
            <path d={`M${-9 * w} ${gy - 12}l-9 -14M${9 * w} ${gy - 12}l9 -14`} stroke="#D9A04A" strokeWidth="1" strokeLinecap="round" />
          </g>
        );
      })}
      <ellipse cx="0" cy="-226" rx="5" ry="11" fill={`url(#${id}-grao)`} />
      <path d="M0 -234V-268M-5 -228L-15 -258M5 -228L15 -258" fill="none" stroke="#D9A04A" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  );
}

// Feixe de seis espigas presas por um barbante, com as cabeças abertas em leque e inclinadas para a esquerda.
const ESPIGAS_DO_FEIXE = [
  { angulo: -36, escala: 0.74 },
  { angulo: 12, escala: 0.7 },
  { angulo: -26, escala: 0.86 },
  { angulo: 3, escala: 0.8 },
  { angulo: -16, escala: 0.8 },
  { angulo: -6, escala: 0.92 },
];

export function IlustracaoTrigoAcesso({ className }: Props) {
  const p = usarPrefixo();
  const base = { x: 142, y: 262 };
  return (
    <svg
      className={className}
      style={ESTILO_DECORATIVO}
      viewBox="0 0 200 300"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${p}-grao`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FBDD8A" />
          <stop offset="0.55" stopColor="#E8A93D" />
          <stop offset="1" stopColor="#B9701F" />
        </linearGradient>
        <linearGradient id={`${p}-haste`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#DDA853" />
          <stop offset="1" stopColor="#A86A24" />
        </linearGradient>
        <linearGradient id={`${p}-folha`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#EDCB86" />
          <stop offset="1" stopColor="#C38A3A" />
        </linearGradient>
        <radialGradient id={`${p}-sombra`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#5F3014" stopOpacity="0.3" />
          <stop offset="1" stopColor="#5F3014" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={base.x} cy="294" rx="54" ry="6" fill={`url(#${p}-sombra)`} />

      {/* folhas longas saindo do pé do feixe */}
      <path d={`M${base.x} ${base.y}C112 236 80 228 50 232C76 242 108 252 ${base.x} ${base.y}Z`} fill={`url(#${p}-folha)`} />
      <path d={`M${base.x} ${base.y}C152 230 170 214 194 206C178 224 162 244 ${base.x} ${base.y}Z`} fill={`url(#${p}-folha)`} fillOpacity="0.85" />

      {ESPIGAS_DO_FEIXE.map((e, i) => (
        <Espiga key={i} id={p} x={base.x} y={base.y} angulo={e.angulo} escala={e.escala} />
      ))}

      {/* hastes abertas abaixo do barbante, com as pontas cortadas */}
      <g stroke={`url(#${p}-haste)`} strokeWidth="2.6" strokeLinecap="round">
        {[-14, -8, -3, 2, 7, 12].map((dx) => (
          <path key={dx} d={`M${base.x} ${base.y}L${base.x + dx} 292`} />
        ))}
      </g>

      {/* barbante */}
      <path
        d={`M${base.x - 13} 254Q${base.x} 260 ${base.x + 13} 254L${base.x + 13} 263Q${base.x} 269 ${base.x - 13} 263Z`}
        fill="#8A5A2B"
      />
      <path d={`M${base.x - 12} 258Q${base.x} 264 ${base.x + 12} 258`} fill="none" stroke="#C99A5E" strokeWidth="1.2" />
      <path
        d={`M${base.x + 10} 262C${base.x + 22} 270 ${base.x + 26} 280 ${base.x + 20} 288M${base.x + 10} 262C${base.x + 18} 272 ${base.x + 14} 282 ${base.x + 8} 286`}
        fill="none"
        stroke="#8A5A2B"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
