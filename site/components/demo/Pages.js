import { Logo } from '../Logo';

// The sample sites of the preview: small originals drawn in HTML and SVG. `--k` orders the pieces as a page comes in.
const k = (n) => ({ '--k': n });

const Journal = () => (
  <>
    <p className="lp-eye" style={k(0)}>Journal, day 12</p>
    <h3 className="lp-h" style={k(1)}>Wind moves a dune a hand’s width a day</h3>
    <p className="lp-p" style={k(2)}>The ridge held its line all morning. By the afternoon the crest had slid toward the east, and the shadow on the lee side was a shade deeper.</p>
    <div className="lp-cards">
      {[['Dawn', 'Cold, still'], ['Noon', 'Bright, dry'], ['Dusk', 'Wind from the west']].map(([a, b], i) => (
        <div key={a} className="lp-card" style={k(3 + i)}><b>{a}</b><span>{b}</span></div>
      ))}
    </div>
    <svg className="lp-fig lp-ridges" style={k(6)} viewBox="0 0 600 130" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 74C90 70 140 28 232 34s150 58 368 22v74H0z" /><path d="M0 104c120-6 170-46 300-34s190 26 300 2v58H0z" />
    </svg>
  </>
);

const News = () => (
  <>
    <div className="lp-mast" style={k(0)}><b>The Evening Dune</b><span>Late edition</span></div>
    <div className="lp-news">
      <div>
        <svg className="lp-fig" style={k(1)} viewBox="0 0 320 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="320" height="170" className="f1" /><circle cx="226" cy="70" r="26" className="f2" />
          <path d="M0 112c60-26 98-34 150-14s98 24 170-8v80H0z" className="f3" /><path d="M0 142c80-22 150-14 214-4s74 4 106-6v38H0z" className="f4" />
        </svg>
        <h3 className="lp-h" style={k(2)}>The last caravan is in before the wind</h3>
        <p className="lp-p" style={k(3)}>Forty camels, two dogs and one very late piano reached the wells at sunset.</p>
      </div>
      <ul className="lp-side">
        {['Well three is sweet again', 'Lanterns: the long night list', 'A letter from the coast', 'Chess, move 31'].map((t, i) => <li key={t} style={k(3 + i)}>{t}</li>)}
      </ul>
    </div>
  </>
);

const Route = () => (
  <>
    <p className="lp-eye" style={k(0)}>Route</p>
    <h3 className="lp-h" style={k(1)}>Ridge loop, 14 km</h3>
    <svg className="lp-fig lp-route" style={k(2)} viewBox="0 0 600 230" aria-hidden="true">
      {[0, 26, 52, 78].map((d) => <path key={d} className="iso" d={`M-10 ${196 - d}c110-${70 - d / 2} 170-${20 + d / 3} 268-${44 - d / 4}s150-${90 - d} 352-${52 - d / 3}`} />)}
      <path className="way" pathLength="1" d="M34 186C96 104 158 116 232 138s112-18 152-62 108-48 176 6" />
      <circle cx="34" cy="186" r="8" className="dot" /><circle cx="560" cy="82" r="8" className="dot end" />
    </svg>
    <p className="lp-p" style={k(4)}>Start at the lower gate, finish at the old well.</p>
  </>
);

const Tides = () => (
  <>
    <p className="lp-eye" style={k(0)}>West bay, today</p>
    <h3 className="lp-h" style={k(1)}>High water at 18:42</h3>
    <svg className="lp-fig lp-tide" style={k(2)} viewBox="0 0 600 170" preserveAspectRatio="none" aria-hidden="true">
      <path className="sea" d="M0 96C50 30 100 30 150 96s100 66 150 0 100-66 150 0 100 66 150 0v74H0z" />
      <path className="line" pathLength="1" d="M0 96C50 30 100 30 150 96s100 66 150 0 100-66 150 0 100 66 150 0" />
    </svg>
    <div className="lp-cards">
      {[['06:18', 'High, 4.1 m'], ['12:31', 'Low, 0.9 m'], ['18:42', 'High, 4.3 m']].map(([a, b], i) => <div key={a} className="lp-card" style={k(3 + i)}><b>{a}</b><span>{b}</span></div>)}
    </div>
  </>
);

const COLS = [['Next', ['Pack the lanterns', 'Water for nine', 'Name the new well']], ['Doing', ['Mend the west tent', 'Chart the ridge']], ['Done', ['Oil the wheels', 'Count the stars', 'Feed the dogs']]];
const Board = () => (
  <>
    <h3 className="lp-h" style={k(0)}>Sprint 9</h3>
    <div className="lp-board">
      {COLS.map(([name, items], c) => (
        <div key={name}>
          <p style={k(1 + c)}>{name}<i>{items.length}</i></p>
          {items.map((t, i) => <span key={t} style={k(2 + c + i)}>{t}</span>)}
        </div>
      ))}
    </div>
  </>
);

const Text = ({ eye, title, lines }) => (
  <>
    <p className="lp-eye" style={k(0)}>{eye}</p>
    <h3 className="lp-h" style={k(1)}>{title}</h3>
    {lines.map((t, i) => <p key={t} className="lp-p" style={k(2 + i)}>{t}</p>)}
  </>
);

const List = () => (
  <>
    <h3 className="lp-h" style={k(0)}>Waiting for you</h3>
    <ul className="lp-list">
      {[['Shorter shadows at noon', 'two comments'], ['Wells: fill from the left', 'ready'], ['Rename “sand” to “sand”', 'needs a second look'], ['Teach the owl to knock', 'ready']].map(([a, b], i) => <li key={a} style={k(1 + i)}><b>{a}</b><span>{b}</span></li>)}
    </ul>
  </>
);

const STARS = [[70, 120], [150, 62], [236, 92], [300, 158], [402, 128], [470, 54], [540, 96]];
const DUST = [[30, 40], [112, 176], [196, 28], [264, 34], [344, 66], [360, 196], [446, 180], [512, 160], [572, 40], [92, 84], [420, 86], [220, 170]];
const Stars = () => (
  <>
    <p className="lp-eye" style={k(0)}>Summer sky, looking south</p>
    <h3 className="lp-h" style={k(1)}>The Caravan</h3>
    <svg className="lp-fig lp-stars" style={k(2)} viewBox="0 0 600 220" aria-hidden="true">
      {DUST.map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.6" className="dust" />)}
      <path pathLength="1" d={`M${STARS.map((p) => p.join(' ')).join('L')}`} />
      {STARS.map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i === 3 ? 7 : 4.5} style={k(i)} className="star" />)}
    </svg>
    <p className="lp-p" style={k(4)}>Seven stars in a line. The bright one is the lantern.</p>
  </>
);

const NewTab = () => (
  <div className="lp-new">
    <span className="lp-logo" style={k(0)}><Logo /></span>
    <h3 className="lp-h" style={k(1)}>Where to?</h3>
    <p className="lp-p" style={k(2)}>Type in the address bar above.</p>
  </div>
);

const Go = ({ tab }) => (
  <div className="lp-new">
    <span className="lp-logo" style={k(0)}><Logo /></span>
    <h3 className="lp-h" style={k(1)}>{tab.title}</h3>
    <p className="lp-p" style={k(2)}>This is a preview, so the trip ends here. In Hune, Enter takes you there.</p>
  </div>
);

const pages = {
  journal: Journal, news: News, route: Route, tides: Tides, board: Board, list: List, stars: Stars, new: NewTab, go: Go,
  brief: () => <Text eye="Draft 3" title="Leave before the heat" lines={['We go at first light with half the load. The rest follows once the wells are checked.', 'Two lanterns per tent. One map per group. No pianos.']} />,
  essay: () => <Text eye="Essay, page 1" title="On wind" lines={['You never see it. You see the flag, the sand, the door that will not stay shut.', 'A thing known only by what it moves is still a thing.']} />,
};

export function Page({ tab }) {
  const P = pages[tab?.page] || NewTab;
  return <P tab={tab} />;
}
