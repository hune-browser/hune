// Explainer diagrams for posts, original SVG. Text is real HTML/SVG text so it is readable by screen readers.
const choose = [
  ['1', 'Tabs', 'A vertical list, spaces or folders?'],
  ['2', 'Moving over', 'Bookmarks, history, passwords.'],
  ['3', 'Who is behind it', 'Engine, company, what it sends.'],
  ['4', 'Where it runs', 'Every system you use.'],
];

export function BlogDiagram({ name }) {
  if (name === 'choose') {
    return (
      <ol className="b-steps" aria-label="Four questions to ask">
        {choose.map(([n, h, t]) => (
          <li key={n}><span className="b-step-n" aria-hidden="true">{n}</span><strong>{h}</strong><span>{t}</span></li>
        ))}
      </ol>
    );
  }
  if (name === 'spaces') {
    return (
      <figure className="b-diagram">
        <svg viewBox="0 0 640 300" role="img" aria-label="Two spaces, Work and Home, each holding folders of tabs. A row of essentials sits across both.">
          <rect className="b-d-essential" x="40" y="24" width="560" height="40" rx="14" />
          <text className="b-d-label" x="60" y="49">Essentials, in every space</text>
          <g>
            <rect className="b-d-space" x="40" y="88" width="270" height="188" rx="20" />
            <text className="b-d-title" x="62" y="120">Space: Work</text>
            <rect className="b-d-folder" x="62" y="136" width="226" height="30" rx="10" /><text className="b-d-label" x="76" y="156">Folder: Project</text>
            <rect className="b-d-tab" x="82" y="174" width="206" height="24" rx="8" />
            <rect className="b-d-tab" x="82" y="204" width="206" height="24" rx="8" />
            <rect className="b-d-folder" x="62" y="236" width="226" height="28" rx="10" /><text className="b-d-label" x="76" y="255">Folder: Reading</text>
          </g>
          <g>
            <rect className="b-d-space b-d-space-2" x="330" y="88" width="270" height="188" rx="20" />
            <text className="b-d-title" x="352" y="120">Space: Home</text>
            <rect className="b-d-folder" x="352" y="136" width="226" height="30" rx="10" /><text className="b-d-label" x="366" y="156">Folder: Trip</text>
            <rect className="b-d-tab" x="372" y="174" width="206" height="24" rx="8" />
            <rect className="b-d-tab" x="352" y="210" width="226" height="24" rx="8" />
            <rect className="b-d-tab" x="352" y="240" width="226" height="24" rx="8" />
          </g>
        </svg>
        <figcaption>Folder and space names here are examples.</figcaption>
      </figure>
    );
  }
  if (name === 'private') {
    const rows = [['Trackers', 'Blocked by default'], ['Usage data', 'None sent'], ['Account', 'None needed'], ['Sync service', 'None']];
    return (
      <ul className="b-checks" aria-label="Privacy defaults">
        {rows.map(([k, v]) => (
          <li key={k}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M7.5 12.5l3 3 6-7" /></svg>
            <span>{k}</span><strong>{v}</strong>
          </li>
        ))}
      </ul>
    );
  }
  return null;
}
