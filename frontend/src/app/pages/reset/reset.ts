import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { errorText } from '../../core/models';
import { ToastService } from '../../core/toast.service';

/** /forgot-password asks for the email; /reset-password?uid&token sets the new password. */
@Component({
  selector: 'app-reset',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="wrap">
      <a routerLink="/login" class="brand"><span class="mark"><i class="fa-solid fa-book-open"></i></span> Smart Study</a>

      @if (!isConfirm()) {
        <form class="card panel" (ngSubmit)="request()">
          @if (!sent()) {
            <h1>Forgot your password?</h1>
            <p class="sub">Enter the email you signed up with. We’ll send you a link to choose a new password.</p>
            <label class="field"><span>Email</span>
              <input class="input" type="email" name="email" autocomplete="email" [(ngModel)]="email" autofocus>
            </label>
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            <button class="btn primary big" type="submit" [disabled]="loading()">
              @if (loading()) { <i class="fa-solid fa-spinner fa-spin"></i> } Send reset link
            </button>
          } @else {
            <div class="done"><i class="fa-regular fa-envelope-open"></i></div>
            <h1>Check your email</h1>
            <p class="sub">If an account uses <strong>{{ email }}</strong>, a reset link is on its way. It works for 2 hours.
              Don’t see it? Look in the spam folder.</p>
            <button class="btn" type="button" (click)="sent.set(false)">Use a different email</button>
          }
          <a routerLink="/login" class="back"><i class="fa-solid fa-arrow-left"></i> Back to log in</a>
        </form>
      } @else {
        <form class="card panel" (ngSubmit)="confirm()">
          <h1>Choose a new password</h1>
          <p class="sub">At least 8 characters. After saving you’ll be logged in.</p>
          <label class="field"><span>New password</span>
            <input class="input" type="password" name="p1" autocomplete="new-password" [(ngModel)]="password" autofocus>
          </label>
          <label class="field"><span>Repeat new password</span>
            <input class="input" type="password" name="p2" autocomplete="new-password" [(ngModel)]="repeat">
          </label>
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <button class="btn primary big" type="submit" [disabled]="loading()">
            @if (loading()) { <i class="fa-solid fa-spinner fa-spin"></i> } Save new password
          </button>
          <a routerLink="/forgot-password" class="back">Link expired? Ask for a new one</a>
        </form>
      }
    </div>
  `,
  styles: `
    .wrap { min-height: 100vh; display: grid; place-items: center; padding: 90px 20px 40px; position: relative; }
    .brand { position: absolute; top: 34px; left: 6vw; display: inline-flex; align-items: center; gap: 11px; text-decoration: none; font-family: var(--font-display); font-weight: 800; font-size: 20px; }
    .mark { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; background: var(--violet); color: var(--on-accent); font-size: 15px; }
    .card { width: min(440px, 100%); padding: 34px; display: flex; flex-direction: column; gap: 16px; }
    h1 { font-size: var(--fs-xl); }
    .sub { color: var(--text-2); font-size: var(--fs-sm); margin-top: -6px; }
    .big { height: 48px; font-size: var(--fs-md); }
    .error { color: var(--rose); font-size: var(--fs-sm); font-weight: 600; }
    .back { align-self: center; font-size: var(--fs-sm); color: var(--accent-ink); font-weight: 600; text-decoration: none; display: inline-flex; gap: 8px; align-items: center; }
    .done { width: 64px; height: 64px; border-radius: 20px; display: grid; place-items: center; font-size: 26px; background: color-mix(in srgb, var(--lamp) 18%, transparent); color: var(--lamp-ink); }
  `,
})
export class ResetComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  mode = input<'request' | 'confirm'>('request');
  uid = input<string>();
  token = input<string>();
  isConfirm = computed(() => this.mode() === 'confirm');

  email = '';
  password = '';
  repeat = '';
  loading = signal(false);
  sent = signal(false);
  error = signal('');

  request() {
    this.error.set('');
    if (!/^\S+@\S+\.\S+$/.test(this.email.trim())) { this.error.set('Enter a valid email address.'); return; }
    this.loading.set(true);
    this.auth.requestPasswordReset(this.email.trim()).subscribe({
      next: () => { this.loading.set(false); this.sent.set(true); },
      error: e => { this.loading.set(false); this.error.set(errorText(e)); },
    });
  }

  confirm() {
    this.error.set('');
    if (!this.uid() || !this.token()) { this.error.set('This link is incomplete. Open the link from the email again.'); return; }
    if (this.password.length < 8) { this.error.set('The password needs at least 8 characters.'); return; }
    if (this.password !== this.repeat) { this.error.set('The two passwords don’t match.'); return; }
    this.loading.set(true);
    this.auth.confirmPasswordReset(this.uid()!, this.token()!, this.password).subscribe({
      next: () => { this.loading.set(false); this.toast.show('Password changed. You’re logged in.'); this.router.navigate(['/']); },
      error: e => { this.loading.set(false); this.error.set(errorText(e)); },
    });
  }
}
