import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { PomodoroService } from '../core/pomodoro.service';
import { SoundService } from '../core/sound.service';
import { BACKDROPS, PALETTES, ThemeService } from '../core/theme.service';
import { CommandPaletteService } from './command-palette';
import { AppearancePickerComponent } from './appearance-picker';
import { FloatingWidgetsComponent } from './floating-widgets';
import { environment } from '../../environments/environment';

interface NavItem { path: string; label: string; icon: string; exact?: boolean; }

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AppearancePickerComponent, FloatingWidgetsComponent],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
})
export class ShellComponent {
  auth = inject(AuthService);
  theme = inject(ThemeService);
  timer = inject(PomodoroService);
  sound = inject(SoundService);
  private router = inject(Router);

  demo = environment.demoMode;
  palette = inject(CommandPaletteService);
  backdrops = BACKDROPS;
  palettes = PALETTES;
  isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  nav: NavItem[] = [
    { path: '/', label: 'Today', icon: 'fa-solid fa-sun', exact: true },
    { path: '/tasks', label: 'Tasks', icon: 'fa-solid fa-list-check' },
    { path: '/notes', label: 'Notes', icon: 'fa-solid fa-note-sticky' },
    { path: '/calendar', label: 'Calendar', icon: 'fa-regular fa-calendar' },
    { path: '/focus', label: 'Focus', icon: 'fa-solid fa-stopwatch' },
    { path: '/sounds', label: 'Sounds', icon: 'fa-solid fa-headphones' },
    { path: '/courses', label: 'Courses', icon: 'fa-solid fa-graduation-cap' },
    { path: '/analytics', label: 'Analytics', icon: 'fa-solid fa-chart-line' },
  ];

  menuOpen = signal(false);
  bgOpen = signal(false);

  private url = toSignal(this.router.events.pipe(
    filter(e => e instanceof NavigationEnd), map(e => (e as NavigationEnd).urlAfterRedirects)),
    { initialValue: this.router.url });

  showMiniTimer = computed(() => this.timer.active() && !this.url().startsWith('/focus'));
  showMiniSound = computed(() => this.sound.playing() && !this.url().startsWith('/sounds'));
  initial = computed(() => this.auth.name().charAt(0).toUpperCase());

  constructor() {
    this.auth.loadMe().subscribe({ error: () => {} });
  }

  @HostListener('document:keydown.escape')
  closeMenus() { this.menuOpen.set(false); this.bgOpen.set(false); }

  pickBackdrop(id: string) { this.theme.setBackdrop(id); }

  logout() {
    this.timer.pause();
    this.sound.stop();
    this.auth.logout();
  }
}
