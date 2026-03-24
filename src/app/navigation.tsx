import type { LucideIcon } from 'lucide-react';
import { Bot, Globe, Hammer, House, Play, ScrollText, Settings2 } from 'lucide-react';

export interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
  summary: string;
}

export interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

export const navigationGroups: NavigationGroup[] = [
  {
    label: 'Workspace',
    items: [
      {
        label: 'Home',
        path: '/home',
        icon: House,
        summary: 'Continue the current assistant and review what needs attention.',
      },
      {
        label: 'Assistants',
        path: '/assistants',
        icon: Bot,
        summary: 'Manage assistant drafts, active versions, and build status.',
      },
      {
        label: 'Build',
        path: '/build',
        icon: Hammer,
        summary: 'Guide the selected assistant from identity through activation.',
      },
      {
        label: 'Run',
        path: '/run',
        icon: Play,
        summary: 'Use the active assistant inside ForgeLLM Desktop.',
      },
      {
        label: 'Activity',
        path: '/activity',
        icon: ScrollText,
        summary: 'Review build, validation, activation, and runtime history.',
      },

    ],
  },
  {
    label: 'Preferences',
    items: [
      {
        label: 'Settings',
        path: '/settings',
        icon: Settings2,
        summary: 'Workspace, appearance, privacy, and runtime preferences.',
      },
      {
        label: 'Browser',
        path: '/browser',
        icon: Globe,
        summary: 'Embedded browser for manual web browsing.',
      },
    ],
  },
];

export const routeMeta = Object.fromEntries(
  navigationGroups
    .flatMap((group) => group.items)
    .map((item) => [
      item.path,
      {
        title: item.label,
        summary: item.summary,
      },
    ]),
);

const legacyRouteMap: Record<string, string> = {
  '/browser': '/home',
  '/overview': '/home',
  '/projects': '/assistants',
  '/datasets': '/build',
  '/builder': '/build',
  '/capabilities': '/build',
  '/train': '/build',
  '/evaluate': '/build',
  '/package': '/build',
  '/runtime': '/run',
};

export const normalizeRoute = (route: string) => legacyRouteMap[route] ?? route;
