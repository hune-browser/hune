// The desert behind the drawn scenes: sky, a sun or moon, three dunes. `behind` stands between the sky and the first dune. Same hand as the home page's preview (demo.css).
export function Land({ children, behind, className = '', ...rest }) {
  return (
    <div className={`p-land ${className}`} {...rest}>
      <div className="p-sky" aria-hidden="true">
        <span className="p-stars" /><span className="p-orb" />
        {behind}
        <svg viewBox="0 0 1200 600" preserveAspectRatio="none"><path d="M0 330C160 262 300 232 470 268s260 112 430 62 210-92 300-74v344H0z" /></svg>
        <svg viewBox="0 0 1200 600" preserveAspectRatio="none"><path d="M0 420c190 30 300-92 520-84s290 128 460 104 160-60 220-52v212H0z" /></svg>
        <svg viewBox="0 0 1200 600" preserveAspectRatio="none"><path d="M0 500c140-44 290-64 460-26s330 62 500 10 180-30 240-14v130H0z" /></svg>
      </div>
      {children}
    </div>
  );
}
