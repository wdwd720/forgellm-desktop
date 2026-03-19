import { useMemo, useState } from 'react';

import { motion } from 'framer-motion';
import { ArrowRight, Check, FolderTree, ShieldCheck, Sparkles } from 'lucide-react';

import { useDesktopEnvironment } from '@/app/environment/desktop';
import { onboardingStyleOptions, useForgeStore } from '@/app/store/forge-store';
import { useUIStore } from '@/app/store/ui-store';
import { workspaceChoices } from '@/data/mock-data';
import { cn } from '@/lib/utils';
import type { BuilderStyle } from '@/types/mvp';

import { DesktopWindow } from '@/components/layout/desktop-window';
import { TitleBar } from '@/components/layout/title-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';

const steps = ['Welcome', 'Workspace', 'Build style', 'First assistant'];

export const OnboardingPage = () => {
  const environment = useDesktopEnvironment();
  const addToast = useUIStore((state) => state.addToast);
  const onboardingStep = useForgeStore((state) => state.onboardingStep);
  const setOnboardingStep = useForgeStore((state) => state.setOnboardingStep);
  const completeOnboarding = useForgeStore((state) => state.completeOnboarding);
  const workspace = useForgeStore((state) => state.workspace);
  const updateWorkspace = useForgeStore((state) => state.updateWorkspace);
  const builderStyle = useForgeStore((state) => state.builderStyle);
  const setBuilderStyle = useForgeStore((state) => state.setBuilderStyle);
  const createAssistant = useForgeStore((state) => state.createAssistant);
  const setLastRoute = useForgeStore((state) => state.setLastRoute);

  const [workspaceId, setWorkspaceId] = useState(workspaceChoices[0].id);
  const [workspaceName, setWorkspaceName] = useState(workspace.name);
  const [workspacePath, setWorkspacePath] = useState(workspace.path);
  const [workspaceSummary, setWorkspaceSummary] = useState(workspace.summary);
  const [assistantName, setAssistantName] = useState('Operations review assistant');
  const [assistantPurpose, setAssistantPurpose] = useState('Review trusted knowledge, answer within defined boundaries, and stay ready for in-app runtime use.');

  const selectedStyle = useMemo(
    () => onboardingStyleOptions.find((option) => option.id === builderStyle) ?? onboardingStyleOptions[0],
    [builderStyle],
  );

  const finish = (target: '/assistants' | '/build', shouldCreateAssistant: boolean) => {
    updateWorkspace({ name: workspaceName, path: workspacePath, summary: workspaceSummary });
    if (shouldCreateAssistant && assistantName.trim()) {
      const assistantId = createAssistant(assistantName.trim());
      useForgeStore.getState().updateAssistantIdentity(assistantId, { purpose: assistantPurpose.trim() });
    }
    setLastRoute(target);
    completeOnboarding();
    addToast({
      title: 'Workspace ready',
      message: shouldCreateAssistant ? 'Your first assistant draft is ready in Build.' : 'The assistant library is ready.',
      tone: 'stable',
    });
  };

  return (
    <DesktopWindow>
      <div className="relative flex h-full flex-col overflow-hidden">
        <TitleBar />
        <div className="relative flex flex-1 overflow-hidden">
          <div className="hidden w-[34%] border-r glass-divider p-8 xl:flex xl:flex-col xl:justify-between">
            <div>
              <div className="text-kicker">ForgeLLM Desktop</div>
              <h1 className="mt-4 max-w-sm text-[2.7rem] font-semibold leading-[1.02] tracking-[-0.06em]">
                Create assistants that live inside the app.
              </h1>
              <p className="mt-5 max-w-md text-[0.98rem] leading-8 text-[var(--text-secondary)]">
                ForgeLLM Desktop is a workspace for building, validating, activating, and running specialized assistants without leaving the product shell.
              </p>
            </div>

            <div className="space-y-4">
              {[
                'The assistant is the core object, not a project wrapper.',
                'Build flows move toward activation and in-app runtime.',
                'Local persistence keeps the MVP usable without backend complexity.',
              ].map((line) => (
                <div key={line} className="flex items-start gap-3 rounded-[18px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-4">
                  <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-[12px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.05)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--accent-amber)]" />
                  </div>
                  <p className="text-[0.84rem] leading-6 text-[var(--text-secondary)]">{line}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-1 flex-col p-6 lg:p-8">
            <div className="mb-8 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {steps.map((step, index) => (
                  <div key={step} className="flex items-center gap-3">
                    <div
                      className={cn(
                        'flex h-10 w-10 items-center justify-center rounded-full border text-[0.84rem] font-semibold',
                        onboardingStep >= index
                          ? 'border-[rgba(212,168,93,0.4)] bg-[rgba(212,168,93,0.14)] text-[var(--text-primary)]'
                          : 'border-[rgba(255,255,255,0.08)] text-[var(--text-secondary)]',
                      )}
                    >
                      {onboardingStep > index ? <Check className="h-4 w-4" /> : index + 1}
                    </div>
                    <div className="text-[0.83rem] text-[var(--text-secondary)]">{step}</div>
                  </div>
                ))}
              </div>
              <Button
                variant="ghost"
                onClick={() => {
                  setLastRoute('/home');
                  completeOnboarding();
                  addToast({
                    title: 'Preview shell ready',
                    message: 'ForgeLLM Desktop opened with the current workspace state.',
                    tone: 'stable',
                  });
                }}
              >
                Skip for now
              </Button>
            </div>

            <div className="flex-1 overflow-hidden">
              <motion.div key={onboardingStep} animate={{ opacity: 1, y: 0 }} className="h-full" initial={{ opacity: 0, y: 12 }} transition={{ duration: 0.2 }}>
                {onboardingStep === 0 ? (
                  <div className="grid h-full gap-6 xl:grid-cols-[1.1fr_0.9fr]">
                    <div className="rounded-[28px] border border-[rgba(255,255,255,0.08)] bg-[linear-gradient(155deg,rgba(255,255,255,0.06),rgba(255,255,255,0.03))] p-8">
                      <Badge tone="attention">Assistant-centric MVP</Badge>
                      {environment.isPreview ? (
                        <div className="mt-4 rounded-[16px] border border-[rgba(102,182,216,0.18)] bg-[rgba(102,182,216,0.08)] px-4 py-3 text-[0.8rem] leading-6 text-[rgba(205,237,248,0.92)]">
                          Browser preview is active. Desktop chrome is simulated so the renderer can be reviewed even when Electron is unavailable here.
                        </div>
                      ) : null}
                      <h2 className="mt-5 text-[2.1rem] font-semibold tracking-[-0.05em]">One product, one flow.</h2>
                      <p className="mt-4 max-w-2xl text-[0.95rem] leading-8 text-[var(--text-secondary)]">
                        Create a workspace, choose how you want to build, create an assistant, then move it through Build, Activate, and Run inside ForgeLLM Desktop.
                      </p>
                      <div className="mt-8 grid gap-4 lg:grid-cols-3">
                        {[
                          ['Assistants', 'The library for drafts, active versions, and quick continuation.'],
                          ['Build', 'A guided construction flow for identity, knowledge, model, capability, and validation.'],
                          ['Run', 'The in-app runtime where activated assistants become real.'],
                        ].map(([title, copy]) => (
                          <div key={title} className="rounded-[20px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-5">
                            <div className="text-[0.95rem] font-semibold">{title}</div>
                            <div className="mt-2 text-[0.82rem] leading-6 text-[var(--text-secondary)]">{copy}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-4">
                      <div className="rounded-[24px] border border-[rgba(212,168,93,0.16)] bg-[linear-gradient(180deg,rgba(212,168,93,0.12),rgba(255,255,255,0.04))] p-6">
                        <div className="flex items-center gap-3">
                          <Sparkles className="h-5 w-5 text-[var(--accent-amber)]" />
                          <div className="text-[1rem] font-semibold">MVP flow</div>
                        </div>
                        <div className="mt-4 space-y-3 text-[0.84rem] leading-6 text-[var(--text-secondary)]">
                          <div>1. Create workspace</div>
                          <div>2. Create assistant</div>
                          <div>3. Build and validate</div>
                          <div>4. Activate and run</div>
                        </div>
                      </div>
                      <div className="rounded-[24px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-6">
                        <div className="flex items-center gap-3">
                          <FolderTree className="h-5 w-5 text-[var(--accent-cyan)]" />
                          <div className="text-[1rem] font-semibold">What persists locally</div>
                        </div>
                        <div className="mt-4 text-[0.84rem] leading-7 text-[var(--text-secondary)]">
                          Workspace details, assistant drafts, build state, runtime sessions, activity, and settings survive reloads in browser preview.
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}

                {onboardingStep === 1 ? (
                  <div className="space-y-6">
                    <div>
                      <div className="text-kicker">Workspace</div>
                      <h2 className="mt-3 text-[2rem] font-semibold tracking-[-0.05em]">Choose where ForgeLLM Desktop should live.</h2>
                    </div>

                    <div className="grid gap-4 xl:grid-cols-3">
                      {workspaceChoices.map((choice) => (
                        <button
                          key={choice.id}
                          className={cn(
                            'rounded-[24px] border p-6 text-left transition',
                            workspaceId === choice.id
                              ? 'border-[rgba(212,168,93,0.3)] bg-[linear-gradient(180deg,rgba(212,168,93,0.12),rgba(255,255,255,0.04))]'
                              : 'border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] hover:border-[rgba(255,255,255,0.14)]',
                          )}
                          onClick={() => {
                            setWorkspaceId(choice.id);
                            setWorkspaceName(choice.name);
                            setWorkspacePath(choice.path);
                            setWorkspaceSummary(choice.description);
                          }}
                        >
                          <div className="text-kicker">{choice.label}</div>
                          <div className="mt-3 text-[1.05rem] font-semibold">{choice.name}</div>
                          <div className="mt-2 text-[0.82rem] leading-6 text-[var(--text-secondary)]">{choice.description}</div>
                        </button>
                      ))}
                    </div>

                    <div className="grid gap-4 xl:grid-cols-2">
                      <label className="space-y-2">
                        <div className="text-[0.84rem] font-medium">Workspace name</div>
                        <Input value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} />
                      </label>
                      <label className="space-y-2">
                        <div className="text-[0.84rem] font-medium">Workspace path</div>
                        <Input value={workspacePath} onChange={(event) => setWorkspacePath(event.target.value)} />
                      </label>
                      <label className="space-y-2 xl:col-span-2">
                        <div className="text-[0.84rem] font-medium">Summary</div>
                        <Textarea value={workspaceSummary} onChange={(event) => setWorkspaceSummary(event.target.value)} />
                      </label>
                    </div>
                  </div>
                ) : null}

                {onboardingStep === 2 ? (
                  <div className="grid h-full gap-6 xl:grid-cols-[1fr_1fr]">
                    <div>
                      <div className="text-kicker">Build style</div>
                      <h2 className="mt-3 text-[2rem] font-semibold tracking-[-0.05em]">Choose the perspective this workspace should favor.</h2>
                      <div className="mt-6 space-y-4">
                        {onboardingStyleOptions.map((option) => (
                          <button
                            key={option.id}
                            className={cn(
                              'w-full rounded-[22px] border p-5 text-left transition',
                              option.id === builderStyle
                                ? 'border-[rgba(102,182,216,0.32)] bg-[linear-gradient(180deg,rgba(102,182,216,0.12),rgba(255,255,255,0.04))]'
                                : 'border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] hover:border-[rgba(255,255,255,0.14)]',
                            )}
                            onClick={() => setBuilderStyle(option.id as BuilderStyle)}
                          >
                            <div className="text-[1rem] font-semibold">{option.title}</div>
                            <div className="mt-2 text-[0.84rem] leading-6 text-[var(--text-secondary)]">{option.summary}</div>
                            <div className="mt-4 flex flex-wrap gap-2">
                              {option.focus.map((item) => (
                                <Badge key={item} tone="muted">
                                  {item}
                                </Badge>
                              ))}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-[28px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-7">
                      <div className="text-kicker">Current posture</div>
                      <h3 className="mt-3 text-[1.4rem] font-semibold tracking-[-0.04em]">{selectedStyle.title}</h3>
                      <p className="mt-3 text-[0.84rem] leading-7 text-[var(--text-secondary)]">{selectedStyle.summary}</p>
                      <div className="mt-6 flex flex-wrap gap-2">
                        {selectedStyle.focus.map((item) => (
                          <Badge key={item} tone="active">
                            {item}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}

                {onboardingStep === 3 ? (
                  <div className="grid h-full gap-6 xl:grid-cols-[1fr_1fr]">
                    <div className="space-y-4">
                      <div className="text-kicker">First assistant</div>
                      <h2 className="text-[2rem] font-semibold tracking-[-0.05em]">Create the first assistant, or continue to the library.</h2>
                      <label className="space-y-2">
                        <div className="text-[0.84rem] font-medium">Assistant name</div>
                        <Input value={assistantName} onChange={(event) => setAssistantName(event.target.value)} />
                      </label>
                      <label className="space-y-2">
                        <div className="text-[0.84rem] font-medium">Purpose</div>
                        <Textarea value={assistantPurpose} onChange={(event) => setAssistantPurpose(event.target.value)} />
                      </label>
                    </div>

                    <div className="rounded-[28px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-7">
                      <div className="text-kicker">What happens next</div>
                      <div className="mt-4 space-y-4 text-[0.84rem] leading-7 text-[var(--text-secondary)]">
                        <div>If you create an assistant now, ForgeLLM Desktop will open directly into Build.</div>
                        <div>If you skip, the assistant library remains the main object library for the workspace.</div>
                        <div>Activation later makes the assistant available inside Run.</div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </motion.div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t glass-divider pt-5">
              <div className="text-[0.82rem] text-[var(--text-secondary)]">This flow is UI-first, persisted locally, and designed around assistants as the core object.</div>
              <div className="flex items-center gap-3">
                <Button disabled={onboardingStep === 0} variant="ghost" onClick={() => setOnboardingStep(Math.max(onboardingStep - 1, 0))}>
                  Back
                </Button>
                {onboardingStep < 3 ? (
                  <Button
                    iconRight={<ArrowRight className="h-4 w-4" />}
                    variant="primary"
                    onClick={() => {
                      if (onboardingStep === 1) {
                        updateWorkspace({ name: workspaceName, path: workspacePath, summary: workspaceSummary });
                      }
                      setOnboardingStep(onboardingStep + 1);
                    }}
                  >
                    Continue
                  </Button>
                ) : (
                  <>
                    <Button variant="secondary" onClick={() => finish('/assistants', false)}>
                      Continue to library
                    </Button>
                    <Button iconRight={<ArrowRight className="h-4 w-4" />} variant="primary" onClick={() => finish('/build', true)}>
                      Create and open Build
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </DesktopWindow>
  );
};
