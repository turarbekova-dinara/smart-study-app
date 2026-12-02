import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'error' | 'info';
  action?: { label: string; run: () => void };
}

export interface Notice {
  id: number;
  title: string;
  body: string;
  icon: string;
  tone: 'focus' | 'break' | 'info';
  actions: { label: string; run: () => void; primary?: boolean }[];
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  /** Letter-style cards in the bottom-right corner (timer alerts). */
  readonly notices = signal<Notice[]>([]);
  private seq = 0;

  notice(n: Omit<Notice, 'id'>, ms = 15000) {
    const id = ++this.seq;
    this.notices.update(list => [...list.slice(-2), { ...n, id }]);
    if (ms) setTimeout(() => this.dismissNotice(id), ms);
  }

  dismissNotice(id: number) {
    this.notices.update(list => list.filter(n => n.id !== id));
  }

  show(text: string, kind: Toast['kind'] = 'ok', action?: Toast['action'], ms = 3800) {
    const id = ++this.seq;
    this.toasts.update(list => [...list.slice(-3), { id, text, kind, action }]);
    setTimeout(() => this.dismiss(id), ms);
  }

  error(text: string) { this.show(text, 'error', undefined, 5200); }

  dismiss(id: number) {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }
}
