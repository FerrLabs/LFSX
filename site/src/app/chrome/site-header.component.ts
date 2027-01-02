import {
  ChangeDetectionStrategy,
  Component,
  LOCALE_ID,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import {
  SiteLocalePickerComponent,
  localeEntry,
  resolveLocale,
  type SiteLocaleOption,
} from '@ferrlabs/ui-ng';
import { filter, map } from 'rxjs';
import { LOCALES } from '../i18n/locales';
import { localizePath, stripLocale } from '../i18n/localize-path';
import { docsLinkCurrent } from './docs-link-current';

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
  imports: [SiteLocalePickerComponent],
})
export class SiteHeaderComponent {
  readonly languageSwitch = input(true, { transform: booleanAttribute });

  private readonly router = inject(Router);

  private readonly locale = inject(LOCALE_ID);
  protected readonly currentLocale = resolveLocale(this.locale);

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

  protected readonly sectionsLabel = $localize`:@@nav.sections:Sections`;
  protected readonly docsLabel = $localize`:@@nav.docs:Docs`;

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

  protected readonly languages = computed<readonly SiteLocaleOption[]>(() =>
    LOCALES.map((code) => ({
      code,
      endonym: localeEntry(code).endonym,
      href: localizePath(this.stripped(), code),
    })),
  );

  protected readonly languageLabel = localeEntry(this.currentLocale).language;
}
