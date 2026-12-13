import type { ReactNode } from 'react';

// Ícones decorativos compartilhados (SVG inline próprio, sem biblioteca e sem imagem).
// Todos são escondidos dos leitores de tela (aria-hidden); o sentido vem do texto ao lado.

type Props = { className?: string; tamanho?: number };

// Aviso (triângulo com exclamação): erros de campo e caixas de erro.
export function IconeAviso({ className = 'icone icone-aviso', tamanho = 18 }: Props) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={tamanho} height={tamanho} aria-hidden="true" focusable="false">
      <path d="M12 2.5 22.5 21h-21z" fill="currentColor" />
      <path d="M12 9.5v5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="17.6" r="1.3" fill="#fff" />
    </svg>
  );
}

// Calendário em contorno (dentro do campo de data).
export function IconeCalendario({ className = 'icone icone-calendario', tamanho = 20 }: Props) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={tamanho} height={tamanho} aria-hidden="true" focusable="false">
      <rect x="3" y="5" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// Ícones dos títulos das telas: marrom chapado (currentColor), sem contorno nem emoji.
export function IconePao({ className = 'icone icone-titulo', tamanho = 40 }: Props) {
  return (
    <svg className={className} viewBox="0 0 32 32" width={tamanho} height={tamanho} aria-hidden="true" focusable="false">
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M4.5 21.5C2.5 20.6 2 18.3 3.3 16.5 5.3 13.4 10.6 9 16 9c5.4 0 10.7 4.4 12.7 7.5 1.3 1.8.8 4.1-1.2 5-.9.4-2 .5-3.3.5H7.8c-1.3 0-2.4-.1-3.3-.5zM10.6 13.4l2.6 4.9 2-.9-2.6-4.9zM15.6 12.3l2.6 4.9 2-.9-2.6-4.9zM20.6 13.4l2.4 4.5 1.9-.9-2.4-4.5z"
      />
      <path fill="currentColor" d="M6 24h20c1 0 1.6.6 1.6 1.4S27 27 26 27H6c-1 0-1.6-.8-1.6-1.6S5 24 6 24z" />
    </svg>
  );
}

export function IconeCalendarioTitulo({ className = 'icone icone-titulo', tamanho = 40 }: Props) {
  return (
    <svg className={className} viewBox="0 0 32 32" width={tamanho} height={tamanho} aria-hidden="true" focusable="false">
      <rect x="9" y="3" width="3.2" height="7" rx="1.4" fill="currentColor" />
      <rect x="19.8" y="3" width="3.2" height="7" rx="1.4" fill="currentColor" />
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M6 6.5h20a3 3 0 0 1 3 3V26a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9.5a3 3 0 0 1 3-3zM6 12v13.5c0 .3.2.5.5.5h19c.3 0 .5-.2.5-.5V12zM8.5 14.5h3v3h-3zM14.5 14.5h3v3h-3zM20.5 14.5h3v3h-3zM8.5 20h3v3h-3zM14.5 20h3v3h-3zM20.5 20h3v3h-3z"
      />
    </svg>
  );
}

export function IconeGrafico({ className = 'icone icone-titulo', tamanho = 40 }: Props) {
  return (
    <svg className={className} viewBox="0 0 32 32" width={tamanho} height={tamanho} aria-hidden="true" focusable="false">
      <rect x="3.5" y="17" width="6.5" height="11" rx="1.4" fill="currentColor" />
      <rect x="12.7" y="10.5" width="6.5" height="17.5" rx="1.4" fill="currentColor" />
      <rect x="21.9" y="4" width="6.5" height="24" rx="1.4" fill="currentColor" />
    </svg>
  );
}

// Espiga de trigo dourada do cabeçalho (sem círculo atrás).
export function IconeTrigo({ className = 'logo-icone' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d="M16 63 Q19 59 20.5 57 L27.6 45.0" fill="none" stroke="var(--laranja)" strokeWidth="2.8" strokeLinecap="round" />
      <g fill="var(--dourado)" stroke="#E39A12" strokeWidth="0.6">
      <ellipse cx="21.0" cy="42.8" rx="3.90" ry="8.80" transform="rotate(-9.6 21.0 42.8)" />
      <ellipse cx="33.0" cy="49.2" rx="3.90" ry="8.80" transform="rotate(66.4 33.0 49.2)" />
      <ellipse cx="24.8" cy="37.0" rx="3.55" ry="8.01" transform="rotate(-9.6 24.8 37.0)" />
      <ellipse cx="35.8" cy="43.0" rx="3.55" ry="8.01" transform="rotate(66.4 35.8 43.0)" />
      <ellipse cx="28.5" cy="31.3" rx="3.20" ry="7.22" transform="rotate(-9.6 28.5 31.3)" />
      <ellipse cx="38.5" cy="36.7" rx="3.20" ry="7.22" transform="rotate(66.4 38.5 36.7)" />
      <ellipse cx="32.2" cy="25.5" rx="2.85" ry="6.42" transform="rotate(-9.6 32.2 25.5)" />
      <ellipse cx="41.3" cy="30.5" rx="2.85" ry="6.42" transform="rotate(66.4 41.3 30.5)" />
      <ellipse cx="35.9" cy="19.8" rx="2.50" ry="5.63" transform="rotate(-9.6 35.9 19.8)" />
      <ellipse cx="44.1" cy="24.2" rx="2.50" ry="5.63" transform="rotate(66.4 44.1 24.2)" />
      <ellipse cx="39.6" cy="14.1" rx="2.15" ry="4.84" transform="rotate(-9.6 39.6 14.1)" />
      <ellipse cx="46.8" cy="17.9" rx="2.15" ry="4.84" transform="rotate(66.4 46.8 17.9)" />
      <ellipse cx="46.6" cy="9.8" rx="3.1" ry="7.6" transform="rotate(28.4 46.6 9.8)" />
      </g>
    </svg>
  );
}

// ── Tela de acesso (seção 5.0) ── ícones de traço em currentColor, no tom do texto ao lado.
function Traco({ className, tamanho, children }: Required<Props> & { children: ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={tamanho}
      height={tamanho}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function IconeEnvelope({ className = 'icone icone-rotulo', tamanho = 20 }: Props) {
  return (
    <Traco className={className} tamanho={tamanho}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 6.5 8.5 7 8.5-7" />
    </Traco>
  );
}

export function IconeCadeado({ className = 'icone icone-rotulo', tamanho = 20 }: Props) {
  return (
    <Traco className={className} tamanho={tamanho}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2" />
    </Traco>
  );
}

// Olho aberto (senha oculta: clicar mostra) e olho cortado (senha visível: clicar oculta).
export function IconeOlho({ className = 'icone', tamanho = 20, cortado = false }: Props & { cortado?: boolean }) {
  return (
    <Traco className={className} tamanho={tamanho}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {cortado && <path d="M4 4l16 16" />}
    </Traco>
  );
}

export function IconeEntrar({ className = 'icone', tamanho = 20 }: Props) {
  return (
    <Traco className={className} tamanho={tamanho}>
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M3 12h11M10 8l4 4-4 4" />
    </Traco>
  );
}

export function IconeNovaConta({ className = 'icone', tamanho = 20 }: Props) {
  return (
    <Traco className={className} tamanho={tamanho}>
      <circle cx="9.5" cy="8" r="3.5" />
      <path d="M3 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M19 8v6M16 11h6" />
    </Traco>
  );
}

export function IconeSair({ className = 'icone', tamanho = 18 }: Props) {
  return (
    <Traco className={className} tamanho={tamanho}>
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M10 12h11M17 8l4 4-4 4" />
    </Traco>
  );
}
