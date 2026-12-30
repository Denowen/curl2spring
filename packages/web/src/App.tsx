import { useEffect, useMemo, useState } from 'react';
import {
  convertCurl,
  type SecretMode,
  type TargetClient,
  type TargetLanguage,
} from '@curl2spring/core';
import { CURL_EXAMPLES } from './examples';
import { decodeStateFromHash, encodeStateToHash } from './share';
import { Header } from './components/Header';
import { Toolbar } from './components/Toolbar';
import { CurlEditor } from './components/CurlEditor';
import { CodeOutput } from './components/CodeOutput';
import { DiagnosticsBar } from './components/DiagnosticsBar';

function getInitialTheme(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'dark';
  const stored = window.localStorage.getItem('curl2spring-theme');
  return stored === 'light' ? 'light' : 'dark';
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy fallback
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function App() {
  const initialHash = useMemo(
    () => (typeof window !== 'undefined' ? decodeStateFromHash(window.location.hash) : null),
    [],
  );

  const [curl, setCurl] = useState(initialHash?.curl ?? CURL_EXAMPLES[0]!.curl);
  const [activeExampleId, setActiveExampleId] = useState<string | null>(
    initialHash?.curl ? null : CURL_EXAMPLES[0]!.id,
  );
  const [target, setTarget] = useState<TargetClient>(initialHash?.target ?? 'rest-client');
  const [language, setLanguage] = useState<TargetLanguage>(initialHash?.language ?? 'java');
  const [generateDto, setGenerateDto] = useState(initialHash?.generateDto ?? true);
  const [secretMode, setSecretMode] = useState<SecretMode>(initialHash?.secretMode ?? 'env');
  const [includeImports, setIncludeImports] = useState(initialHash?.includeImports ?? true);
  const [includeBeanConfig, setIncludeBeanConfig] = useState(initialHash?.includeBeanConfig ?? true);
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);

  const [copied, setCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [cliCopied, setCliCopied] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('curl2spring-theme', theme);
  }, [theme]);

  const result = useMemo(
    () =>
      convertCurl(curl, {
        target,
        language,
        generateDto,
        secretMode,
        includeImports,
        includeBeanConfig,
      }),
    [curl, target, language, generateDto, secretMode, includeImports, includeBeanConfig],
  );

  const cliCommand = useMemo(() => {
    const parts = ['npx curl2spring', `--target ${target}`, `--lang ${language}`];
    if (!generateDto) parts.push('--no-dto');
    if (secretMode !== 'env') parts.push(`--secrets ${secretMode}`);
    if (!includeImports) parts.push('--no-imports');
    if (target === 'http-exchange' && !includeBeanConfig) parts.push('--no-bean');
    return `pbpaste | ${parts.join(' ')}`;
  }, [target, language, generateDto, secretMode, includeImports, includeBeanConfig]);

  const flashFlag = (setter: (v: boolean) => void) => {
    setter(true);
    window.setTimeout(() => setter(false), 1800);
  };

  const handleCopy = async () => {
    if (!result.code) return;
    if (await copyTextToClipboard(result.code)) {
      flashFlag(setCopied);
    }
  };

  const handleCopyCli = async () => {
    if (await copyTextToClipboard(cliCommand)) {
      flashFlag(setCliCopied);
    }
  };

  const handleShare = async () => {
    const hash = encodeStateToHash({
      curl,
      target,
      language,
      generateDto,
      secretMode,
      includeImports,
      includeBeanConfig,
    });
    window.history.replaceState(null, '', hash);
    const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    if (await copyTextToClipboard(fullUrl)) {
      flashFlag(setShareCopied);
    }
  };

  const handleDownload = () => {
    if (!result.code) return;
    const blob = new Blob([result.code + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.suggestedFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app-shell">
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onShare={handleShare}
        shareCopied={shareCopied}
      />

      <main className="workspace">
        <div className="left-column">
          <CurlEditor
            value={curl}
            onChange={(val) => {
              setCurl(val);
              setActiveExampleId(null);
            }}
            activeExampleId={activeExampleId}
            onSelectExample={(id, exampleCurl) => {
              setCurl(exampleCurl);
              setActiveExampleId(id);
            }}
            parsed={result.request}
          />
          <DiagnosticsBar diagnostics={result.diagnostics} />
        </div>

        <section className="pane pane-output">
          <Toolbar
            target={target}
            onTargetChange={setTarget}
            language={language}
            onLanguageChange={setLanguage}
            generateDto={generateDto}
            onGenerateDtoChange={setGenerateDto}
            secretMode={secretMode}
            onSecretModeChange={setSecretMode}
            includeImports={includeImports}
            onIncludeImportsChange={setIncludeImports}
            includeBeanConfig={includeBeanConfig}
            onIncludeBeanConfigChange={setIncludeBeanConfig}
          />
          <CodeOutput
            code={result.code}
            fileName={result.suggestedFileName}
            dtoCount={generateDto ? result.dtos.length : 0}
            copied={copied}
            onCopy={handleCopy}
            onDownload={handleDownload}
            cliCommand={cliCommand}
            onCopyCli={handleCopyCli}
            cliCopied={cliCopied}
          />
        </section>
      </main>

      <footer className="app-footer">
        <span>
          Open source under <strong>MIT License</strong> · Spring Boot 3.2+ / 4.x compatible
        </span>
        <span>
          Zero telemetry · All parsing &amp; code generation runs locally in your browser
        </span>
      </footer>
    </div>
  );
}
