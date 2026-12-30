interface HeaderProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onShare: () => void;
  shareCopied: boolean;
}

export function Header({ theme, onToggleTheme, onShare, shareCopied }: HeaderProps) {
  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-icon" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="28" height="28" fill="none">
            <rect width="64" height="64" rx="14" fill="currentColor" className="brand-icon-bg" />
            <path
              d="M16 23L26 32L16 41"
              stroke="#6DB33F"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M32 41H48" stroke="#6DB33F" strokeWidth="5" strokeLinecap="round" />
            <path
              d="M44 16C40 16 36 19 36 24C36 26 37 28 38 29C42 29 47 26 48 20C48.5 17.5 47 16 44 16Z"
              fill="#86EFAC"
            />
          </svg>
        </div>
        <div>
          <h1 className="brand-title">
            curl<span className="brand-accent">2</span>spring
          </h1>
          <p className="brand-subtitle">
            cURL &rarr; Spring RestClient, WebClient &amp; @HttpExchange
          </p>
        </div>
      </div>

      <div className="header-actions">
        <span className="privacy-badge" title="No backend, no tracking — runs locally in your browser">
          <span className="privacy-dot" />
          100% Client-Side
        </span>
        <button type="button" className="btn btn-secondary" onClick={onShare}>
          {shareCopied ? 'Link Copied!' : 'Share URL'}
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? '☀' : '☾'}
        </button>
        <a
          className="btn btn-secondary"
          href="https://github.com/Denowen/curl2spring"
          target="_blank"
          rel="noreferrer"
        >
          GitHub
        </a>
      </div>
    </header>
  );
}
