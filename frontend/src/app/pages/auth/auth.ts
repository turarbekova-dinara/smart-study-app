import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { errorText } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-auth',
  imports: [FormsModule, RouterLink],
  templateUrl: './auth.html',
  styleUrl: './auth.css',
})
export class AuthComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  /** 'login' | 'register' - comes from the route's data. */
  mode = input<'login' | 'register'>('login');
  isRegister = computed(() => this.mode() === 'register');

  username = '';
  email = '';
  password = '';
  confirm = '';
  showDemo = environment.showDemoLogin;
  demoMode = environment.demoMode;
  showPassword = signal(false);
  loading = signal(false);
  error = signal('');

  features = [
    { icon: 'fa-solid fa-list-check', text: 'Tasks with subjects, priorities and due dates' },
    { icon: 'fa-solid fa-stopwatch', text: 'Pomodoro timer that logs your focus time' },
    { icon: 'fa-regular fa-calendar', text: 'Calendar for classes, exams and deadlines' },
    { icon: 'fa-solid fa-headphones', text: 'Rain, lo-fi and ocean sounds to study to' },
  ];

  submit() {
    this.error.set('');
    const username = this.username.trim();
    if (!username || !this.password) { this.error.set('Enter your username and password.'); return; }
    if (this.isRegister()) {
      if (username.length < 3) { this.error.set('Username needs at least 3 characters.'); return; }
      if (!/^\S+@\S+\.\S+$/.test(this.email.trim())) { this.error.set('Enter your email - you’ll need it if you forget your password.'); return; }
      if (this.password.length < 8) { this.error.set('Password needs at least 8 characters.'); return; }
      if (this.password !== this.confirm) { this.error.set('The two passwords don’t match.'); return; }
    }

    this.loading.set(true);
    const req = this.isRegister()
      ? this.auth.register(username, this.password, this.email.trim())
      : this.auth.login(username, this.password);

    req.subscribe({
      next: () => {
        this.loading.set(false);
        this.toast.show(this.isRegister() ? `Account created. Welcome, ${username}!` : `Welcome back, ${this.auth.name()}.`);
        this.router.navigate(['/']);
      },
      error: err => { this.loading.set(false); this.error.set(errorText(err)); },
    });
  }

  useDemo() {
    this.username = 'demo';
    this.password = 'demo12345';
    this.submit();
  }
}
