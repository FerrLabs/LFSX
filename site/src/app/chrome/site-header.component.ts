import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  LOCALE_ID,
  booleanAttribute,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { localizePath, stripLocale } from '../i18n/localize-path';
import { docsLinkCurrent } from './docs-link-current';

interface LanguageLink {
  readonly code: string;
  readonly name: string;
  readonly href: string;
  readonly current: boolean;
}

interface SectionLink {
  readonly key: string;
  readonly label: string;
  readonly href: string;
}

const DOCS_PATH = '/docs/quickstart';

@Component({
  selector: 'flr-site-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './site-header.component.html',
  styleUrl: './site-header.component.css',
  host: { '(document:click)': 'onDocumentClick($event)' },
})
export class SiteHeaderComponent {
  readonly languageSwitch = input(true, { transform: booleanAttribute });

  private readonly router = inject(Router);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  private readonly locale = inject(LOCALE_ID);
  protected readonly isFrench = this.locale.startsWith('fr');

  protected readonly sections: readonly SectionLink[] = [
    {
      key: 'how',
      label: $localize`:@@nav.how:How it works`,
      href: localizePath('/#how', this.locale),
    },
    {
      key: 'quickstart',
      label: $localize`:@@nav.quickstart:Quick start`,
      href: localizePath('/#quickstart', this.locale),
    },
    {
      key: 'storage',
      label: $localize`:@@nav.storage:Storage`,
      href: localizePath('/#storage', this.locale),
    },
    { key: 'faq', label: 'FAQ', href: localizePath('/#faq', this.locale) },
  ];

  protected readonly homeHref = localizePath('/', this.locale);
  protected readonly docsHref = DOCS_PATH;

  // The path with no locale prefix and no fragment, which is the identity the
  // two language links agree on: each points at the same page under its own
  // prefix, wherever the visitor is standing.
  private readonly bare = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  private readonly stripped = computed(() => stripLocale(this.bare().split('#')[0].split('?')[0]));

  protected readonly docsCurrent = computed(() => docsLinkCurrent(this.stripped(), DOCS_PATH));

  protected readonly languages = computed<readonly LanguageLink[]>(() => [
    { code: 'en', name: 'English', href: this.stripped(), current: !this.isFrench },
    {
      code: 'fr',
      name: 'Français',
      href: localizePath(this.stripped(), 'fr'),
      current: this.isFrench,
    },
  ]);

  protected readonly languageLabel = $localize`:@@nav.language:Language: English`;

  protected readonly languagesOpen = signal(false);

  protected closeLanguages(trigger: HTMLElement): void {
    if (!this.languagesOpen()) return;
    this.languagesOpen.set(false);
    trigger.focus();
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    const picker = event.currentTarget as HTMLElement;
    if (next instanceof Node && !picker.contains(next)) this.languagesOpen.set(false);
  }

  protected onDocumentClick(event: Event): void {
    if (!this.languagesOpen()) return;
    const picker = this.host.nativeElement.querySelector('.header__lang');
    if (event.target instanceof Node && !picker?.contains(event.target)) {
      this.languagesOpen.set(false);
    }
  }
}
