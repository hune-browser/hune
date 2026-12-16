import { download } from '../content/site';
import { repo } from './links';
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

// One download button per desktop OS. macOS and Linux builds are not published yet: their
// buttons point at the releases page until their files are there.
export function PlatformButtons({ small = false }) {
  const { href, disabled } = downloadAction();
  if (disabled || !href) return <DownloadButton small={small} />;
  const platforms = [
    { id: 'windows', label: 'Windows', href },
    { id: 'macos', label: 'macOS', href: `${repo}/releases` },
    { id: 'linux', label: 'Linux', href: `${repo}/releases` },
  ];
  return (
    <div className="platforms">
      {platforms.map(({ id, label, href }) => {
        const cls = `btn${small ? ' btn-small' : ''}${id === 'windows' ? '' : ' btn-soft'}`;
        const Icon = id === 'windows' ? WindowsIcon : id === 'macos' ? AppleIcon : LinuxIcon;
        return (
          <a key={id} className={cls} href={href} aria-label={`Download Hune for ${label}`}>
            <Icon />{label}
          </a>
        );
      })}
    </div>
  );
}
