import { onboardingStyleOptions, useForgeStore } from '@/app/store/forge-store';

import { Input, Textarea } from '@/components/ui/input';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SegmentedControl } from '@/components/ui/segmented-control';

export const SettingsPage = () => {
  const workspace = useForgeStore((state) => state.workspace);
  const settings = useForgeStore((state) => state.settings);
  const updateWorkspace = useForgeStore((state) => state.updateWorkspace);
  const setBuilderStyle = useForgeStore((state) => state.setBuilderStyle);
  const updateSettings = useForgeStore((state) => state.updateSettings);

  return (
    <div>
      <ScreenHeader title="Settings" />

      <div className="max-w-xl space-y-8">
        {/* Workspace */}
        <section className="space-y-4">
          <h3 className="text-[0.88rem] font-semibold">Workspace</h3>

          <label className="block space-y-1.5">
            <div className="text-[0.8rem] font-medium text-[var(--text-secondary)]">Name</div>
            <Input value={workspace.name} onChange={(e) => updateWorkspace({ name: e.target.value })} />
          </label>

          <label className="block space-y-1.5">
            <div className="text-[0.8rem] font-medium text-[var(--text-secondary)]">Path</div>
            <Input value={workspace.path} onChange={(e) => updateWorkspace({ path: e.target.value })} />
          </label>

          <label className="block space-y-1.5">
            <div className="text-[0.8rem] font-medium text-[var(--text-secondary)]">Summary</div>
            <Textarea value={workspace.summary} onChange={(e) => updateWorkspace({ summary: e.target.value })} />
          </label>

          <div className="space-y-1.5">
            <div className="text-[0.8rem] font-medium text-[var(--text-secondary)]">Build style</div>
            <SegmentedControl
              options={onboardingStyleOptions.map((opt) => ({ label: opt.title.split(' ')[0], value: opt.id }))}
              value={workspace.builderStyle}
              onChange={(value) => setBuilderStyle(value as typeof workspace.builderStyle)}
            />
          </div>
        </section>

        {/* Preferences */}
        <section className="space-y-4 border-t border-[var(--border-subtle)] pt-8">
          <h3 className="text-[0.88rem] font-semibold">Preferences</h3>

          <div className="space-y-1.5">
            <div className="text-[0.8rem] font-medium text-[var(--text-secondary)]">Update channel</div>
            <SegmentedControl
              options={[
                { label: 'Preview', value: 'Preview' },
                { label: 'Stable', value: 'Stable' },
              ]}
              value={settings.updateChannel}
              onChange={(value) => updateSettings({ updateChannel: value as typeof settings.updateChannel })}
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[0.8rem] font-medium text-[var(--text-secondary)]">Privacy</div>
            <SegmentedControl
              options={[
                { label: 'Local only', value: 'Local only' },
                { label: 'Connected', value: 'Connected later' },
              ]}
              value={settings.privacyMode}
              onChange={(value) => updateSettings({ privacyMode: value as typeof settings.privacyMode })}
            />
          </div>

          <div className="flex items-center gap-6">
            <button
              className={`flex items-center gap-2 text-[0.82rem] ${settings.commandHints ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}
              onClick={() => updateSettings({ commandHints: !settings.commandHints })}
            >
              <span className={`h-3.5 w-3.5 rounded-[3px] border ${settings.commandHints ? 'border-[var(--accent-info)] bg-[var(--accent-info)]' : 'border-[var(--border-medium)]'}`} />
              Command hints
            </button>

            <button
              className={`flex items-center gap-2 text-[0.82rem] ${settings.launchToRun ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}
              onClick={() => updateSettings({ launchToRun: !settings.launchToRun })}
            >
              <span className={`h-3.5 w-3.5 rounded-[3px] border ${settings.launchToRun ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]' : 'border-[var(--border-medium)]'}`} />
              Launch into Run
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
