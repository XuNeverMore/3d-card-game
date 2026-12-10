export function PanelTabs<T extends string>({ label, tabs, value, onChange }: {
  label: string;
  tabs: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return <div className="sim-panel-tabs" role="tablist" aria-label={label}>
    {tabs.map((tab, index) => <button key={tab} type="button" role="tab" aria-selected={value === tab}
      tabIndex={value === tab ? 0 : -1} onClick={() => onChange(tab)} onKeyDown={event => {
        const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length,
          Home: 0, End: tabs.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        (event.currentTarget.parentElement?.children[next] as HTMLElement)?.focus();
        onChange(tabs[next]);
      }}>{tab}</button>)}
  </div>;
}
