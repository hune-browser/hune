// Original post illustrations, drawn with CSS variables so day and night both work. No third-party assets.
export function BlogVisual({ kind }) {
  return (
    <svg className="b-art" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect className="b-art-sky" width="640" height="360" />
      {kind === 'arc' && (
        <>
          <circle className="b-art-sun" cx="320" cy="210" r="70" />
          <path className="b-art-line" d="M60 250 C 180 60, 460 60, 580 250" />
          <path className="b-art-line b-art-line-2" d="M110 250 C 210 120, 430 120, 530 250" />
        </>
      )}
      {kind === 'mast' && (
        <>
          <path className="b-art-line" d="M320 40 V300" />
          <path className="b-art-line" d="M320 70 L470 250 H320" />
          <path className="b-art-line b-art-line-2" d="M320 110 L220 250 H320" />
        </>
      )}
      {kind === 'gauge' && (
        <>
          <path className="b-art-track" d="M110 270 A 210 210 0 0 1 530 270" />
          <path className="b-art-line" d="M110 270 A 210 210 0 0 1 400 74" />
          <circle className="b-art-sun" cx="400" cy="74" r="12" />
        </>
      )}
      {kind === 'spaces' && (
        <>
          <rect className="b-art-card" x="90" y="70" width="200" height="190" rx="24" />
          <rect className="b-art-card b-art-card-2" x="350" y="70" width="200" height="190" rx="24" />
          <path className="b-art-line" d="M125 120 H255 M125 160 H225 M125 200 H245" />
          <path className="b-art-line b-art-line-2" d="M385 120 H515 M385 160 H485 M385 200 H505" />
        </>
      )}
      {kind === 'shield' && (
        <>
          <path className="b-art-shield" d="M320 50 L440 92 V190 C440 245 385 285 320 310 C255 285 200 245 200 190 V92 Z" />
          <path className="b-art-line b-art-line-2" d="M270 180 L308 218 L372 140" />
        </>
      )}
      <path className="b-art-dune" d="M0 300 C 150 280 250 330 380 300 S 560 280 640 300 V360 H0Z" />
    </svg>
  );
}
