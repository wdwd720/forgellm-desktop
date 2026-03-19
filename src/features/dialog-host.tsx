import { useEffect, useState, type ReactNode } from 'react';

import { FilePlus2, FolderPlus, Sparkles } from 'lucide-react';

import { workspaceEnvironment } from '@/app/environment/workspace';
import { useForgeStore, useSelectedAssistant } from '@/app/store/forge-store';
import { useUIStore } from '@/app/store/ui-store';
import { releaseNotes } from '@/data/mock-data';
import {
  getActiveVersion,
  getAssistantDisplayName,
  getAssistantStatus,
  getNextVersionLabel,
  hasPendingDraftChanges,
} from '@/lib/mvp';

import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';

const Field = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) => (
  <label className="block space-y-1.5">
    <div className="text-[0.8rem] font-medium text-[var(--text-secondary)]">{label}</div>
    {hint ? <div className="text-[0.74rem] text-[var(--text-muted)]">{hint}</div> : null}
    {children}
  </label>
);

const InspectSourceModal = ({
  open,
  sourceId,
  onClose,
}: {
  open: boolean;
  sourceId: string | null;
  onClose: () => void;
}) => {
  const workspace = useForgeStore((state) => state.workspace);
  const source = useForgeStore((state) => state.sources.find((s) => s.id === sourceId));
  const [chunks, setChunks] = useState<string[] | null>(null);

  useEffect(() => {
    if (!open || !sourceId) {
      setChunks(null);
      return;
    }

    let cancelled = false;
    void workspaceEnvironment.readPreparedSource(workspace, sourceId).then((result) => {
      if (!cancelled) setChunks(result?.chunks ?? []);
    });

    return () => {
      cancelled = true;
    };
  }, [open, sourceId, workspace]);

  return (
    <Modal
      onClose={onClose}
      open={open}
      size="lg"
      title={source ? `Inspect: ${source.displayName}` : 'Inspect source'}
      description="Review extracted segments for this source."
    >
      <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
        {!chunks ? (
          <div className="text-[0.84rem] text-[var(--text-muted)] animate-pulse">Loading prepared context...</div>
        ) : chunks.length === 0 ? (
          <div className="text-[0.84rem] text-[var(--text-muted)]">No extractable text found.</div>
        ) : (
          chunks.map((chunk, index) => (
            <div key={index} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.02)] p-4 text-[0.82rem] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
              {chunk}
            </div>
          ))
        )}
      </div>
      <div className="mt-5 flex justify-end">
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
    </Modal>
  );
};

export const DialogHost = () => {
  const activeModal = useUIStore((state) => state.activeModal);
  const inspectSourceId = useUIStore((state) => state.inspectSourceId);
  const closeModal = useUIStore((state) => state.closeModal);
  const addToast = useUIStore((state) => state.addToast);
  const createAssistant = useForgeStore((state) => state.createAssistant);
  const workspace = useForgeStore((state) => state.workspace);
  const updateAssistantIdentity = useForgeStore((state) => state.updateAssistantIdentity);
  const importWorkspaceSources = useForgeStore((state) => state.importWorkspaceSources);
  const activateAssistant = useForgeStore((state) => state.activateAssistant);
  const resetDraftToActive = useForgeStore((state) => state.resetDraftToActive);
  const selectedAssistant = useSelectedAssistant();

  const selectedAssistantName = selectedAssistant ? getAssistantDisplayName(selectedAssistant) : 'Selected assistant';
  const activeVersion = selectedAssistant ? getActiveVersion(selectedAssistant) : null;
  const pendingChanges = selectedAssistant ? hasPendingDraftChanges(selectedAssistant) : false;
  const nextVersionLabel = selectedAssistant ? getNextVersionLabel(selectedAssistant) : 'v1.0';

  const [assistantName, setAssistantName] = useState('Field Service Resolver');
  const [assistantPurpose, setAssistantPurpose] = useState('Guide technicians through diagnosis using trusted knowledge and bounded actions.');
  const [assistantDomain, setAssistantDomain] = useState('Industrial service');

  const importKnowledge = async (mode: 'files' | 'folder') => {
    try {
      const imported = mode === 'files'
        ? await workspaceEnvironment.importFiles(workspace)
        : await workspaceEnvironment.importFolder(workspace);
      if (!imported.length) return;
      importWorkspaceSources(imported);
      addToast({
        title: mode === 'files' ? 'Files imported' : 'Folder imported',
        message: `${imported.length} source${imported.length > 1 ? 's' : ''} ready.`,
        tone: 'stable',
      });
      closeModal();
    } catch {
      addToast({ title: 'Import failed', message: 'Could not import sources.', tone: 'critical' });
    }
  };

  return (
    <>
      {/* Create assistant */}
      <Modal
        description="Create a new assistant draft."
        onClose={closeModal}
        open={activeModal === 'create-assistant'}
        title="New assistant"
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name">
              <Input value={assistantName} onChange={(e) => setAssistantName(e.target.value)} />
            </Field>
            <Field label="Domain">
              <Input value={assistantDomain} onChange={(e) => setAssistantDomain(e.target.value)} />
            </Field>
          </div>
          <Field label="Purpose">
            <Textarea value={assistantPurpose} onChange={(e) => setAssistantPurpose(e.target.value)} />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={closeModal}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              const name = assistantName.trim() || 'New assistant';
              const id = createAssistant(name);
              updateAssistantIdentity(id, {
                purpose: assistantPurpose.trim(),
                domain: assistantDomain.trim() || 'General',
              });
              addToast({ title: 'Created', message: `${name} ready for setup.`, tone: 'stable' });
              closeModal();
            }}
          >
            Create
          </Button>
        </div>
      </Modal>

      {/* Import knowledge */}
      <Modal
        description="Import sources into the workspace library."
        onClose={closeModal}
        open={activeModal === 'add-knowledge'}
        title="Import knowledge"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4 text-left transition hover:border-[var(--border-medium)]"
            onClick={() => void importKnowledge('files')}
          >
            <FilePlus2 className="h-5 w-5 text-[var(--text-muted)] mb-3" />
            <div className="text-[0.86rem] font-medium">Import files</div>
            <div className="mt-1 text-[0.76rem] text-[var(--text-muted)]">Add local documents to the workspace.</div>
          </button>
          <button
            className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4 text-left transition hover:border-[var(--border-medium)]"
            onClick={() => void importKnowledge('folder')}
          >
            <FolderPlus className="h-5 w-5 text-[var(--text-muted)] mb-3" />
            <div className="text-[0.86rem] font-medium">Import folder</div>
            <div className="mt-1 text-[0.76rem] text-[var(--text-muted)]">Bring in a folder as one managed source.</div>
          </button>
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" onClick={closeModal}>Close</Button>
        </div>
      </Modal>

      {/* Release notes */}
      <Modal
        onClose={closeModal}
        open={activeModal === 'release-notes'}
        size="lg"
        title="Release notes"
      >
        <div className="space-y-4">
          {releaseNotes.map((note) => (
            <div key={note.id}>
              <div className="text-[0.88rem] font-semibold">{note.title}</div>
              <div className="mt-1 text-[0.82rem] text-[var(--text-secondary)]">{note.summary}</div>
            </div>
          ))}
        </div>
      </Modal>

      {/* Confirm activate */}
      <Modal
        onClose={closeModal}
        open={activeModal === 'confirm-activate'}
        title={activeVersion ? 'Activate new version' : 'Activate assistant'}
      >
        <div className="space-y-4">
          <div className="text-[0.84rem] text-[var(--text-secondary)] leading-relaxed">
            {selectedAssistant ? (
              activeVersion
                ? `${selectedAssistantName} is on ${activeVersion.label}. Activating promotes the draft to ${nextVersionLabel}.`
                : `${selectedAssistantName} has no live version. Activating creates ${nextVersionLabel}.`
            ) : 'No assistant selected.'}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={closeModal}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!selectedAssistant) return;
                const success = activateAssistant(selectedAssistant.id);
                addToast({
                  title: success ? 'Activated' : 'Blocked',
                  message: success ? `${selectedAssistantName} is live as ${nextVersionLabel}.` : 'Validate first.',
                  tone: success ? 'stable' : 'attention',
                });
                closeModal();
              }}
              disabled={!selectedAssistant || Boolean(activeVersion && !pendingChanges)}
            >
              Activate
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm reset draft */}
      <Modal
        onClose={closeModal}
        open={activeModal === 'confirm-reset-draft'}
        title="Reset draft"
      >
        <div className="space-y-4">
          <div className="text-[0.84rem] text-[var(--text-secondary)] leading-relaxed">
            {selectedAssistant && activeVersion
              ? `Discard unpublished changes for ${selectedAssistantName} and restore ${activeVersion.label}.`
              : 'No live version to restore.'}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={closeModal}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!selectedAssistant || !pendingChanges) return;
                const success = resetDraftToActive(selectedAssistant.id);
                addToast({
                  title: success ? 'Draft reset' : 'Nothing to reset',
                  message: success ? 'Draft now matches the live version.' : 'No changes to discard.',
                  tone: success ? 'attention' : 'muted',
                });
                closeModal();
              }}
              disabled={!selectedAssistant || !activeVersion || !pendingChanges}
            >
              Reset
            </Button>
          </div>
        </div>
      </Modal>

      {/* Inspect source */}
      <InspectSourceModal
        open={activeModal === 'inspect-source'}
        sourceId={inspectSourceId}
        onClose={closeModal}
      />
    </>
  );
};
