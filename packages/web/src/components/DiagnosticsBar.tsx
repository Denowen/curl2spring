import type { Diagnostic } from '@curl2spring/core';

interface DiagnosticsBarProps {
  diagnostics: Diagnostic[];
}

export function DiagnosticsBar({ diagnostics }: DiagnosticsBarProps) {
  if (diagnostics.length === 0) return null;

  return (
    <div className="diagnostics-list" role="status" aria-live="polite">
      {diagnostics.map((d, idx) => (
        <div key={idx} className={`diag-item diag-${d.severity}`}>
          <span className="diag-badge">{d.severity.toUpperCase()}</span>
          <span>{d.message}</span>
        </div>
      ))}
    </div>
  );
}
