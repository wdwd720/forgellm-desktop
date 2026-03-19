import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const formatRelativeTime = (isoDate: string) => {
  const then = new Date(isoDate).getTime();
  const now = Date.now();
  const deltaMs = then - now;
  const deltaMinutes = Math.round(deltaMs / 60000);

  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

  if (Math.abs(deltaMinutes) < 60) {
    return formatter.format(deltaMinutes, 'minute');
  }

  const deltaHours = Math.round(deltaMinutes / 60);
  if (Math.abs(deltaHours) < 24) {
    return formatter.format(deltaHours, 'hour');
  }

  const deltaDays = Math.round(deltaHours / 24);
  return formatter.format(deltaDays, 'day');
};

export const percentageLabel = (value: number) => `${Math.round(value * 100)}%`;

export const formatNumber = (value: number) => new Intl.NumberFormat('en-US').format(value);
