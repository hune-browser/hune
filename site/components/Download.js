import { download } from '../content/site';
import { AppleIcon, LinuxIcon, WindowsIcon } from './OsIcons';

// What the call to action says and where it goes, for the state set in content/site.js
export function downloadAction() {
  const { state } = download;
  if (state === 'disabled') return { label: download.disabled.label, href: null, disabled: true, windows: false };
  const { label, href } = download[state];
  return { label, href, disabled: false, windows: state === 'early' || state === 'live' };
}

export function DownloadButton({ small = false, className = '', onClick }) {
  const { label, href, disabled, windows } = downloadAction();
  const cls = `btn${small ? ' btn-small' : ''}${disabled ? ' btn-disabled' : ''}${className ? ` ${className}` : ''}`;
  if (disabled) return <span className={cls} role="link" aria-disabled="true">{label}</span>;
  return (
    <a className={cls} href={href} onClick={onClick} aria-label={windows ? `${label} for Windows` : undefined}>
      {windows && <WindowsIcon />}{label}
    </a>
  );
}

// One download button per desktop OS. macOS and Linux builds are not published yet:
// their buttons are shown greyed out and cannot be clicked until their files are there.
// `only` keeps a single one (the hero shows Windows alone).
export function PlatformButtons({ small = false, only }) {
  const { href, disabled } = downloadAction();
  if (disabled || !href) return <DownloadButton small={small} />;
  const platforms = [
    { id: 'windows', label: 'Windows', href },
    { id: 'macos', label: 'macOS', disabled: true },
    { id: 'linux', label: 'Linux', disabled: true },
  ].filter((p) => !only || p.id === only);
  return (
    <div className="platforms">
      {platforms.map(({ id, label, href, disabled }) => {
        const cls = `btn${small ? ' btn-small' : ''}${id === 'windows' ? '' : ' btn-soft'}${disabled ? ' btn-disabled' : ''}`;
        const Icon = id === 'windows' ? WindowsIcon : id === 'macos' ? AppleIcon : LinuxIcon;
        const labelText = `Download Hune for ${label}${disabled ? ' (coming soon)' : ''}`;
        if (disabled) return <span key={id} className={cls} role="link" aria-disabled="true" aria-label={labelText} title="Coming soon"><Icon />{label}</span>;
        return <a key={id} className={cls} href={href} aria-label={labelText}><Icon />{label}</a>;
      })}
    </div>
  );
}
