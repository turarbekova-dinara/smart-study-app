import { Component, inject } from '@angular/core';
import { ToastService } from '../core/toast.service';

@Component({
  selector: 'app-toasts',
  template: `
    <div class="stack" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast" [class]="t.kind" role="status">
          <i [class]="t.kind === 'error' ? 'fa-solid fa-circle-exclamation' : t.kind === 'info' ? 'fa-solid fa-bell' : 'fa-solid fa-check'"></i>
          <span>{{ t.text }}</span>
          @if (t.action; as a) {
            <button class="act" (click)="a.run(); toast.dismiss(t.id)">{{ a.label }}</button>
          }
          <button class="x" aria-label="Dismiss" (click)="toast.dismiss(t.id)"><i class="fa-solid fa-xmark"></i></button>
        </div>
      }
    </div>
  `,
  styles: `
    .stack { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 300; display: flex; flex-direction: column; gap: 8px; align-items: center; width: min(520px, calc(100% - 24px)); }
    .toast { display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 16px; width: 100%;
      background: var(--panel-solid); color: var(--text); border: 1px solid var(--line-2); border-radius: 14px;
      box-shadow: 0 18px 40px -16px rgba(0,0,0,.6); font-size: var(--fs-sm); animation: up .3s var(--ease); }
    .toast span { flex: 1; }
    .toast.ok > i { color: var(--mint); }
    .toast.error > i { color: var(--rose); }
    .toast.info > i { color: var(--lamp); }
    .act { background: none; border: 0; color: var(--violet-soft); font-weight: 700; cursor: pointer; padding: 4px 8px; }
    .x { background: none; border: 0; color: var(--text-3); cursor: pointer; width: 28px; height: 28px; border-radius: 8px; }
    .x:hover { background: var(--panel-2); color: var(--text); }
    @keyframes up { from { opacity: 0; transform: translateY(12px); } }
  `,
})
export class ToastsComponent {
  toast = inject(ToastService);
}
