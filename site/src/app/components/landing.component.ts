import { ChangeDetectionStrategy, Component, LOCALE_ID, inject } from '@angular/core';
import { ButtonComponent } from '@ferrlabs/ui-ng';
import { localizePath } from '../i18n/localize-path';
import { QuickStartComponent } from './quick-start.component';

interface Figure {
  readonly key: string;
  readonly value: string;
  readonly caption: string;
  readonly source: string;
  readonly href: string;
}

interface Question {
  readonly key: string;
  readonly asked: string;
  readonly answered: string;
}

@Component({
  selector: 'flr-landing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, QuickStartComponent],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css',
})
export class LandingComponent {
  private readonly locale = inject(LOCALE_ID);

  protected readonly startHref = localizePath('/#quickstart', this.locale);
  protected readonly quickstartHref = localizePath('/docs/quickstart', this.locale);
  protected readonly clientsHref = localizePath('/docs/clients', this.locale);
  protected readonly authenticationHref = localizePath('/docs/authentication', this.locale);
  protected readonly storageHref = localizePath('/docs/storage-layout', this.locale);

  protected readonly figures: readonly Figure[] = [
    {
      key: 'memory',
      value: $localize`:@@landing.proof.memory.value:7 MiB`,
      caption: $localize`:@@landing.proof.memory.caption:of resident memory at rest, and at most 1 MiB more while a 1 GiB object moves through`,
      source: $localize`:@@landing.proof.memory.source:How it was measured`,
      href: localizePath('/docs/performance', this.locale),
    },
    {
      key: 'image',
      value: $localize`:@@landing.proof.image.value:4.5 MB`,
      caption: $localize`:@@landing.proof.image.caption:for the published image, compressed: one static binary, no database`,
      source: $localize`:@@landing.proof.image.source:Why it is built this way`,
      href: localizePath('/docs/why', this.locale),
    },
    {
      key: 'compression',
      value: $localize`:@@landing.proof.compression.value:71%`,
      caption: $localize`:@@landing.proof.compression.caption:smaller on disk with zstd, measured on two real Unity projects`,
      source: $localize`:@@landing.proof.compression.source:What compression costs`,
      href: localizePath('/docs/compression', this.locale),
    },
    {
      key: 'call',
      value: $localize`:@@landing.proof.call.value:1 call`,
      caption: $localize`:@@landing.proof.call.caption:to the forge API for a push of two hundred objects`,
      source: $localize`:@@landing.proof.call.source:How answers are cached`,
      href: localizePath('/docs/authentication', this.locale),
    },
  ];

  protected readonly questions: readonly Question[] = [
    {
      key: 'migrate',
      asked: $localize`:@@landing.faq.migrate.asked:Can I move a repository that already uses GitHub or GitLab LFS?`,
      answered: $localize`:@@landing.faq.migrate.answered:Yes. Fetch every object from the old endpoint with git lfs fetch --all, commit the .lfsconfig, then push them to the new server with git lfs push --all. The quick start has the exact commands, and says what stays behind: tags created before the .lfsconfig commit still resolve to the old endpoint.`,
    },
    {
      key: 'plugin',
      asked: $localize`:@@landing.faq.plugin.asked:Do my clients need a plugin?`,
      answered: $localize`:@@landing.faq.plugin.answered:No. Git LFS 3.0.2 and later are exercised on Linux, macOS and Windows, including the copies bundled by Git for Windows, GitHub Desktop, Sourcetree, Rider and Unity.`,
    },
    {
      key: 'forges',
      asked: $localize`:@@landing.faq.forges.asked:Which forges are supported?`,
      answered: $localize`:@@landing.faq.forges.answered:GitHub, GitLab, and Gitea together with Forgejo, including Enterprise and self-managed instances through their API URL. GitLab grants inherited from a group count the same as ones set on the project.`,
    },
    {
      key: 'proxy',
      asked: $localize`:@@landing.faq.proxy.asked:Can authentication live in the proxy?`,
      answered: $localize`:@@landing.faq.proxy.answered:No, and this rules out the approach most people reach for first. Behind an authenticating proxy, git-lfs calls the transfer URLs with no credentials at all and retries in a loop. LFSX never claims a transfer through itself is pre-authenticated, so the client authenticates each one.`,
    },
    {
      key: 'locks',
      asked: $localize`:@@landing.faq.locks.asked:Does it handle file locks?`,
      answered: $localize`:@@landing.faq.locks.answered:Yes, for the assets that cannot be merged, with force-open reserved for the levels a forge treats as administrative: admin on GitHub and Gitea, Maintainer or Owner on GitLab. In a bucket the server checks at startup that the store really refuses a conditional write, and gives locking up rather than hand the same lock to two people.`,
    },
  ];
}
