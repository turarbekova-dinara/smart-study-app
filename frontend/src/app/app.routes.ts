import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards';
import { ShellComponent } from './layout/shell';

export const routes: Routes = [
  {
    path: 'login', canActivate: [guestGuard], data: { mode: 'login' }, title: 'Log in - Smart Study',
    loadComponent: () => import('./pages/auth/auth').then(m => m.AuthComponent),
  },
  {
    path: 'register', canActivate: [guestGuard], data: { mode: 'register' }, title: 'Create account - Smart Study',
    loadComponent: () => import('./pages/auth/auth').then(m => m.AuthComponent),
  },
  {
    path: 'forgot-password', canActivate: [guestGuard], data: { mode: 'request' }, title: 'Reset password - Smart Study',
    loadComponent: () => import('./pages/reset/reset').then(m => m.ResetComponent),
  },
  {
    // reachable while logged in too: the link from the email always works
    path: 'reset-password', data: { mode: 'confirm' }, title: 'Choose a new password - Smart Study',
    loadComponent: () => import('./pages/reset/reset').then(m => m.ResetComponent),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', title: 'Today - Smart Study', loadComponent: () => import('./pages/home/home').then(m => m.HomeComponent) },
      { path: 'tasks', title: 'Tasks - Smart Study', loadComponent: () => import('./pages/tasks/tasks').then(m => m.TasksComponent) },
      { path: 'notes', title: 'Notes - Smart Study', loadComponent: () => import('./pages/notes/notes').then(m => m.NotesComponent) },
      { path: 'calendar', title: 'Calendar - Smart Study', loadComponent: () => import('./pages/calendar/calendar').then(m => m.CalendarComponent) },
      { path: 'focus', title: 'Focus - Smart Study', loadComponent: () => import('./pages/pomodoro/pomodoro.component').then(m => m.PomodoroComponent) },
      { path: 'sounds', title: 'Sounds - Smart Study', loadComponent: () => import('./pages/music/music').then(m => m.MusicComponent) },
      { path: 'courses', title: 'Courses - Smart Study', loadComponent: () => import('./pages/courses/courses.component').then(m => m.CoursesComponent) },
      { path: 'analytics', title: 'Analytics - Smart Study', loadComponent: () => import('./pages/analytics/analytics').then(m => m.AnalyticsComponent) },
      { path: 'settings', title: 'Settings - Smart Study', loadComponent: () => import('./pages/settings/settings').then(m => m.SettingsComponent) },
      // old URLs from the first version of the app
      { path: 'dashboard', redirectTo: '', pathMatch: 'full' },
      { path: 'dashboard/todo', redirectTo: 'tasks' },
      { path: 'dashboard/pomodoro', redirectTo: 'focus' },
      { path: 'dashboard/music', redirectTo: 'sounds' },
      { path: 'dashboard/:page', redirectTo: ':page' },
    ],
  },
  { path: '**', redirectTo: '' },
];
