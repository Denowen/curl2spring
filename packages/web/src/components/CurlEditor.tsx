import { useState, type DragEvent } from 'react';
import type { ParsedCurlRequest } from '@curl2spring/core';
import { CURL_EXAMPLES } from '../examples';

interface CurlEditorProps {
  value: string;
  onChange: (value: string) => void;
  activeExampleId: string | null;
  onSelectExample: (id: string, curl: string) => void;
  parsed: ParsedCurlRequest;
}

export function CurlEditor({
  value,
  onChange,
  activeExampleId,
  onSelectExample,
  parsed,
}: CurlEditorProps) {
  const [isDragging, setIsDragging] = useState(false);
  const hasUrl = Boolean(parsed.rawUrl);
  const methodClass = `method-pill method-${parsed.method.toLowerCase()}`;

  const handlePaste = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const text = await navigator.clipboard.readText();
        if (text) {
          onChange(text);
        }
      }
    } catch {
      // Clipboard read may be blocked by browser permission
    }
  };

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      const content = await file.text();
      if (content) {
        onChange(content);
      }
      return;
    }
    const text = e.dataTransfer.getData('text/plain');
    if (text) {
      onChange(text);
    }
  };

  return (
    <section
      className={`pane pane-input ${isDragging ? 'pane-dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="pane-header">
        <div className="pane-title-group">
          <span className="pane-title">cURL Command</span>
          {hasUrl && (
            <div className="request-summary">
              <span className={methodClass}>{parsed.method}</span>
              <span className="summary-pill" title="Body type">
                {parsed.bodyKind === 'none' ? 'No body' : parsed.bodyKind.toUpperCase()}
              </span>
              {parsed.headers.length > 0 && (
                <span className="summary-pill">{parsed.headers.length} headers</span>
              )}
              {parsed.queryParams.length > 0 && (
                <span className="summary-pill">{parsed.queryParams.length} params</span>
              )}
              {parsed.cookies.length > 0 && (
                <span className="summary-pill">{parsed.cookies.length} cookies</span>
              )}
              {parsed.bearerToken !== undefined && (
                <span className="summary-pill pill-auth">Bearer</span>
              )}
              {parsed.basicAuth && <span className="summary-pill pill-auth">Basic</span>}
            </div>
          )}
        </div>
        <div className="pane-header-actions">
          <button type="button" className="btn-link" onClick={handlePaste}>
            Paste
          </button>
          <button
            type="button"
            className="btn-link"
            onClick={() => onChange('')}
            disabled={!value}
          >
            Clear
          </button>
        </div>
      </div>

      <div className="examples-bar" aria-label="Preset examples">
        {CURL_EXAMPLES.map((ex) => (
          <button
            key={ex.id}
            type="button"
            className={`example-chip ${activeExampleId === ex.id ? 'active' : ''}`}
            onClick={() => onSelectExample(ex.id, ex.curl)}
          >
            {ex.label}
          </button>
        ))}
      </div>

      <textarea
        className="curl-textarea"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Paste or drop a .sh/.txt cURL command here (bash, PowerShell, or CMD)..."
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
      />
    </section>
  );
}
