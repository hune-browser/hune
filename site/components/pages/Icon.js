// Small line icons of the inner pages, drawn on a 24 grid
const paths = {
  device: 'M5 5h14v10H5zM3 19h18M10 15v4M14 15v4',
  engine: 'm12 4 8 4.2-8 4.2-8-4.2zM4 12.2l8 4.2 8-4.2M4 16l8 4 8-4',
  code: 'm9 8-4 4 4 4M15 8l4 4-4 4M13 6l-2 12',
  choice: 'M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2zM8.5 12l2.5 2.5 4.5-5',
  shield: 'M12 3.5 19 6v5.5c0 4.3-2.9 7.4-7 9-4.1-1.6-7-4.7-7-9V6zM9 12l2.2 2.2L15.2 10',
  door: 'M13 4.5H6.5v15H13M10 12h10M16.5 8.5 20 12l-3.5 3.5',
  arrow: 'M5 12h13M13 7l5 5-5 5',
  out: 'M8 16 16 8M9.5 8H16v6.5',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  check: 'm5.5 12.5 4 4 9-9.5',
};

export const Icon = ({ name, className = 'p-i' }) => <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
