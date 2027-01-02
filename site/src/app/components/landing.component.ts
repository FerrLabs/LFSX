import { ChangeDetectionStrategy, Component, LOCALE_ID, inject } from '@angular/core';
import { ButtonComponent } from '@ferrlabs/ui-ng';
import { localizePath } from '../i18n/localize-path';
import { QuickStartComponent } from './quick-start.component';

interface Measure {
  readonly key: string;
  readonly name: string;
  readonly result: string;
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
  protected readonly quickstartHref = '/docs/quickstart';
  protected readonly clientsHref = '/docs/clients';
  protected readonly authenticationHref = '/docs/authentication';
  protected readonly storageHref = '/docs/storage-layout';

  protected readonly measures: readonly Measure[] = [
    {
      key: 'memory',
      name: $localize`:@@landing.measures.memory.name:Resident memory, at rest then while a 1 GiB object moves through`,
      result: $localize`:@@landing.measures.memory.result:7 MiB, then 8 MiB at most`,
      source: $localize`:@@landing.measures.memory.source:How it was measured`,
      href: '/docs/performance',
    },
    {
      key: 'image',
      name: $localize`:@@landing.measures.image.name:Published image, compressed: one static binary, no database`,
      result: $localize`:@@landing.measures.image.result:4.5 MB`,
      source: $localize`:@@landing.measures.image.source:Why it is built this way`,
      href: '/docs/why',
    },
    {
      key: 'compression',
      name: $localize`:@@landing.measures.compression.name:Disk space with zstd on, against the same objects stored as they are`,
      result: $localize`:@@landing.measures.compression.result:71% smaller`,
      source: $localize`:@@landing.measures.compression.source:What compression costs`,
      href: '/docs/compression',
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
