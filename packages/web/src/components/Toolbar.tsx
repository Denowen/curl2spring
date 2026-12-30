import type { SecretMode, TargetClient, TargetLanguage } from '@curl2spring/core';

interface ToolbarProps {
  target: TargetClient;
  onTargetChange: (t: TargetClient) => void;
  language: TargetLanguage;
  onLanguageChange: (l: TargetLanguage) => void;
  generateDto: boolean;
  onGenerateDtoChange: (v: boolean) => void;
  secretMode: SecretMode;
  onSecretModeChange: (m: SecretMode) => void;
  includeImports: boolean;
  onIncludeImportsChange: (v: boolean) => void;
  includeBeanConfig: boolean;
  onIncludeBeanConfigChange: (v: boolean) => void;
}

const TARGET_TABS: Array<{ id: TargetClient; label: string }> = [
  { id: 'rest-client', label: 'RestClient' },
  { id: 'web-client', label: 'WebClient' },
  { id: 'http-exchange', label: '@HttpExchange' },
];

export function Toolbar({
  target,
  onTargetChange,
  language,
  onLanguageChange,
  generateDto,
  onGenerateDtoChange,
  secretMode,
  onSecretModeChange,
  includeImports,
  onIncludeImportsChange,
  includeBeanConfig,
  onIncludeBeanConfigChange,
}: ToolbarProps) {
  return (
    <div className="output-toolbar">
      <div className="toolbar-row">
        <div className="segmented" role="tablist" aria-label="Spring target client">
          {TARGET_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={target === tab.id}
              className={`seg-btn ${target === tab.id ? 'active' : ''}`}
              onClick={() => onTargetChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="segmented" role="group" aria-label="Language">
          <button
            type="button"
            className={`seg-btn ${language === 'java' ? 'active' : ''}`}
            onClick={() => onLanguageChange('java')}
          >
            Java
          </button>
          <button
            type="button"
            className={`seg-btn ${language === 'kotlin' ? 'active' : ''}`}
            onClick={() => onLanguageChange('kotlin')}
          >
            Kotlin
          </button>
        </div>
      </div>

      <div className="toolbar-row toolbar-options">
        <label className="toggle-chip">
          <input
            type="checkbox"
            checked={generateDto}
            onChange={(e) => onGenerateDtoChange(e.target.checked)}
          />
          <span>{language === 'java' ? 'Record DTO' : 'Data Class DTO'}</span>
        </label>

        <label className="toggle-chip">
          <input
            type="checkbox"
            checked={includeImports}
            onChange={(e) => onIncludeImportsChange(e.target.checked)}
          />
          <span>Imports</span>
        </label>

        {target === 'http-exchange' && (
          <label className="toggle-chip">
            <input
              type="checkbox"
              checked={includeBeanConfig}
              onChange={(e) => onIncludeBeanConfigChange(e.target.checked)}
            />
            <span>@Bean Config</span>
          </label>
        )}

        <label className="select-chip">
          <span>Secrets:</span>
          <select
            value={secretMode}
            onChange={(e) => onSecretModeChange(e.target.value as SecretMode)}
          >
            <option value="env">Env Var</option>
            <option value="spring-value">@Value</option>
            <option value="none">Raw</option>
          </select>
        </label>
      </div>
    </div>
  );
}
