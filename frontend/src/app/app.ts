import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { BackdropComponent } from './layout/backdrop';
import { ToastsComponent } from './layout/toasts';
import { ThemeService } from './core/theme.service';
import { installInteractions } from './core/interactions';
import { CommandPaletteComponent } from './layout/command-palette';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, BackdropComponent, ToastsComponent, CommandPaletteComponent],
  template: `
    <app-backdrop />
    <router-outlet />
    <app-toasts />
    <app-command-palette />
  `,
})
export class AppComponent {
  // instantiate early so the theme is applied on every page
  private theme = inject(ThemeService);

  constructor() { installInteractions(); }
}
