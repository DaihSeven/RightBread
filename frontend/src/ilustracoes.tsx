// Ilustrações decorativas do PãoCerto: SVG inline próprio, com degradês, sem imagem e sem biblioteca.
// Cada componente é independente e reutilizável (rodapé, tela de login): os ids dos degradês são únicos
// por instância (useId), então dá para renderizar a mesma ilustração mais de uma vez na página.
// São decorativas: aria-hidden, sem foco e sem captura de clique (pointer-events: none).

import { useId } from 'react';

type Props = { className?: string };

// useId devolve caracteres que não servem em url(#...) em todos os navegadores; fica só o que é seguro.
function usarPrefixo(): string {
  return `il${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

const ESTILO_DECORATIVO = { pointerEvents: 'none' } as const;

// Cesta de vime com três pães e um pano de linho dobrado sobre a borda esquerda.
export function IlustracaoCesta({ className }: Props) {
  const p = usarPrefixo();
  return (
    <svg
      className={className}
      style={ESTILO_DECORATIVO}
      viewBox="0 0 260 170"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={`${p}-sombra`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#5F3014" stopOpacity="0.32" />
          <stop offset="1" stopColor="#5F3014" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${p}-vime`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E3B16A" />
          <stop offset="0.55" stopColor="#C98B43" />
          <stop offset="1" stopColor="#9A5E25" />
        </linearGradient>
        <linearGradient id={`${p}-borda`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F0C984" />
          <stop offset="1" stopColor="#B87A35" />
        </linearGradient>
        <radialGradient id={`${p}-crosta`} cx="42%" cy="30%" r="80%">
          <stop offset="0" stopColor="#F8D98B" />
          <stop offset="0.5" stopColor="#E0A044" />
          <stop offset="1" stopColor="#A9601E" />
        </radialGradient>
        <linearGradient id={`${p}-miolo`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF1CC" />
          <stop offset="1" stopColor="#F4CE84" />
        </linearGradient>
        <linearGradient id={`${p}-pano`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F1E2C2" />
          <stop offset="0.6" stopColor="#D9C196" />
          <stop offset="1" stopColor="#BFA170" />
        </linearGradient>
        <pattern id={`${p}-trama`} width="14" height="12" patternUnits="userSpaceOnUse">
          <path d="M0 6h14" stroke="#7A4515" strokeOpacity="0.38" strokeWidth="1.6" />
          <path d="M3.5 0v6M10.5 6v6" stroke="#F6D79B" strokeOpacity="0.45" strokeWidth="1.6" />
        </pattern>
        <clipPath id={`${p}-corte`}>
          <path d="M26 92h208c0 34-20 62-54 64H80c-34-2-54-30-54-64z" />
        </clipPath>
      </defs>

      <ellipse cx="132" cy="160" rx="112" ry="9" fill={`url(#${p}-sombra)`} />

      {/* pães (atrás da frente da cesta) */}
      <g>
        <ellipse cx="82" cy="78" rx="42" ry="26" transform="rotate(-14 82 78)" fill={`url(#${p}-crosta)`} />
        <path d="M60 66c6-5 12-4 17 2M76 60c6-5 12-4 17 2M92 58c6-4 12-3 17 3" fill="none" stroke={`url(#${p}-miolo)`} strokeWidth="5" strokeLinecap="round" />
        <ellipse cx="70" cy="68" rx="14" ry="6" transform="rotate(-22 70 68)" fill="#fff" fillOpacity="0.3" />
      </g>
      <g>
        <ellipse cx="184" cy="78" rx="40" ry="25" transform="rotate(12 184 78)" fill={`url(#${p}-crosta)`} />
        <path d="M162 70c6-5 12-4 17 2M178 66c6-5 12-4 17 2M194 66c6-4 12-3 17 3" fill="none" stroke={`url(#${p}-miolo)`} strokeWidth="5" strokeLinecap="round" />
        <ellipse cx="172" cy="68" rx="13" ry="5.5" transform="rotate(10 172 68)" fill="#fff" fillOpacity="0.28" />
      </g>
      <g>
        <ellipse cx="132" cy="64" rx="48" ry="30" fill={`url(#${p}-crosta)`} />
        <path d="M104 52c8-7 16-6 22 2M124 46c8-7 16-6 22 2M144 46c8-6 16-5 22 3" fill="none" stroke={`url(#${p}-miolo)`} strokeWidth="6" strokeLinecap="round" />
        <path d="M108 50c8-7 16-6 22 2" fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="116" cy="50" rx="18" ry="7" transform="rotate(-12 116 50)" fill="#fff" fillOpacity="0.3" />
      </g>

      {/* corpo da cesta */}
      <path d="M26 92h208c0 34-20 62-54 64H80c-34-2-54-30-54-64z" fill={`url(#${p}-vime)`} />
      <g clipPath={`url(#${p}-corte)`}>
        <rect x="20" y="88" width="220" height="74" fill={`url(#${p}-trama)`} />
        <ellipse cx="96" cy="104" rx="70" ry="10" fill="#fff" fillOpacity="0.14" />
      </g>
      {/* borda trançada */}
      <rect x="18" y="82" width="224" height="16" rx="8" fill={`url(#${p}-borda)`} />
      <path d="M26 87h208" stroke="#fff" strokeOpacity="0.4" strokeWidth="2" strokeLinecap="round" />
      <path d="M24 94h212" stroke="#7A4515" strokeOpacity="0.25" strokeWidth="1.5" />

      {/* pano de linho sobre a borda esquerda */}
      <path d="M2 86c22-12 56-8 82 10l-6 52c-24 10-52 8-72-8z" fill={`url(#${p}-pano)`} />
      <path d="M12 96c18 4 40 14 56 38M30 90c10 14 22 34 26 52M48 92c6 14 12 30 14 46" fill="none" stroke="#8A6A3A" strokeOpacity="0.3" strokeWidth="2" strokeLinecap="round" />
      <path d="M6 90c20-8 46-6 66 6" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// Uma espiga com a origem no pé da haste: a haste sobe e os grãos saem em pares até a ponta, com barbas finas.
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
          </g>
        );
      })}
      <ellipse cx="0" cy="-226" rx="5" ry="11" fill={`url(#${id}-grao)`} />
      <path d="M0 -234V-268M-5 -228L-15 -258M5 -228L15 -258M-9 -212L-24 -238M9 -212L24 -238" fill="none" stroke="#D9A04A" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  );
}

// Ramo com três espigas de trigo, com uma folha ao pé.
export function IlustracaoTrigo({ className }: Props) {
  const p = usarPrefixo();
  return (
    <svg
      className={className}
      style={ESTILO_DECORATIVO}
      viewBox="0 0 150 250"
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
          <stop offset="0" stopColor="#D9A04A" />
          <stop offset="1" stopColor="#A86A24" />
        </linearGradient>
        <radialGradient id={`${p}-sombra`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#5F3014" stopOpacity="0.28" />
          <stop offset="1" stopColor="#5F3014" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="78" cy="242" rx="52" ry="6" fill={`url(#${p}-sombra)`} />
      <path d="M76 244C62 226 40 216 16 214c14 12 36 22 60 30zM76 244C90 228 110 220 134 220c-14 10-34 18-58 24z" fill="#D9A04A" fillOpacity="0.6" />
      <Espiga id={p} x={76} y={244} angulo={-17} escala={0.8} />
      <Espiga id={p} x={76} y={244} angulo={17} escala={0.84} />
      <Espiga id={p} x={76} y={244} angulo={0} escala={0.92} />
    </svg>
  );
}
