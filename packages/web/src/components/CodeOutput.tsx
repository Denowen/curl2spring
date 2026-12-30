import { useMemo } from 'react';
import { tokenizeCode } from '../highlight';

interface CodeOutputProps {
  code: string;
  fileName: string;
  dtoCount: number;
  copied: boolean;
  onCopy: () => void;
  onDownload: () => void;
  cliCommand: string;
  onCopyCli: () => void;
  cliCopied: boolean;
}

export function CodeOutput({
  code,
  fileName,
  dtoCount,
  copied,
  onCopy,
  onDownload,
  cliCommand,
  onCopyCli,
  cliCopied,
}: CodeOutputProps) {
  const tokens = useMemo(() => tokenizeCode(code), [code]);
  const lineCount = useMemo(() => (code ? code.split('\n').length : 0), [code]);

  return (
    <div className="code-output-wrap">
      <div className="code-meta-bar">
        <div className="file-meta">
          <span className="file-name">{fileName}</span>
          {dtoCount > 0 && (
            <span className="dto-badge">
              {dtoCount} DTO{dtoCount > 1 ? 's' : ''}
            </span>
          )}
        </div>
        <div className="code-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onDownload}
            disabled={!code}
          >
            Download
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onCopy}
            disabled={!code}
          >
            {copied ? 'Copied!' : 'Copy Code'}
          </button>
        </div>
      </div>

      <div className="code-viewer">
        {code ? (
          <div className="code-scroll">
            <div className="line-numbers" aria-hidden="true">
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <pre className="code-pre">
              <code>
                {tokens.map((tok, i) => (
                  <span key={i} className={`tok-${tok.kind}`}>
                    {tok.text}
                  </span>
                ))}
              </code>
            </pre>
          </div>
        ) : (
          <div className="code-empty">
            Fix the input error on the left or choose an example preset to generate Spring code.
          </div>
        )}
      </div>

      <div className="cli-bar">
        <span className="cli-label">CLI</span>
        <code className="cli-cmd">{cliCommand}</code>
        <button type="button" className="btn-link" onClick={onCopyCli}>
          {cliCopied ? 'Copied!' : 'Copy'}
        </button>
      </div>
    </div>
  );
}
