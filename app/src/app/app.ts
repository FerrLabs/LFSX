import { Location } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { icons } from '@ferrlabs/ui-foundation/icons';
import {
  ShellComponent,
  ShellNavGroup,
  SidebarItemComponent,
  ToastContainerComponent,
} from '@ferrlabs/ui-ng';
import { filter, map } from 'rxjs';

import { Logo } from './logo/logo';
import { Session } from './session';
import { Theme } from './theme';

const COLLAPSED = 'lfsx.dashboard.collapsed';

function wasCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED) === 'true';
  } catch {
    return false;
  }
}

@Component({
  selector: 'lfsx-root',
  imports: [RouterOutlet, Logo, ShellComponent, SidebarItemComponent, ToastContainerComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly session = inject(Session);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly theme = inject(Theme);

  protected readonly collapsed = signal(wasCollapsed());

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly current = computed(() => this.url().split(/[/?#]/)[1] ?? '');
  protected readonly currentPath = computed(() => this.location.prepareExternalUrl(this.url()));

  protected readonly sections: readonly ShellNavGroup[] = [
    {
      items: [
        {
          id: 'overview',
          label: 'Overview',
          icon: icons.overview,
          href: this.location.prepareExternalUrl('/overview'),
        },
        {
          id: 'settings',
          label: 'Settings',
          icon: icons.settings,
          href: this.location.prepareExternalUrl('/settings'),
        },
      ],
    },
  ];

  protected readonly sun = this.sanitizer.bypassSecurityTrustHtml(icons.sun);
  protected readonly moon = this.sanitizer.bypassSecurityTrustHtml(icons.moon);
  protected readonly leave = this.sanitizer.bypassSecurityTrustHtml(icons.signOut);

  protected collapse(collapsed: boolean): void {
    this.collapsed.set(collapsed);
    try {
      localStorage.setItem(COLLAPSED, String(collapsed));
    } catch {
      return;
    }
  }

  protected go(href: string): void {
    void this.router.navigateByUrl(this.location.normalize(href));
  }

  protected signOut(): void {
    this.session.signOut().subscribe({
      complete: () => void this.router.navigate(['sign-in']),
      error: () => void this.router.navigate(['sign-in']),
    });
  }
}
