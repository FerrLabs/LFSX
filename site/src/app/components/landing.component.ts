import { ChangeDetectionStrategy, Component, LOCALE_ID, inject } from '@angular/core';
import { ButtonComponent } from '@ferrlabs/ui-ng';
import { CODE_CLOSE, CODE_OPEN, codeTerm } from '../i18n/code-term';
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

  protected readonly hero = {
    title: $localize`:@@landing.h1:Git LFS on a disk you own.`,
    sub: $localize`:@@landing.sub:LFSX is a self-hosted Git LFS server. Your repository stays on GitHub, GitLab or Gitea, and one committed file sends its large files to your server, so they never touch your host's LFS quota.`,
    start: $localize`:@@landing.cta:Start in four steps`,
    docs: $localize`:@@landing.docs:Read the docs`,
    shotAlt: $localize`:@@landing.shot.alt:The LFSX dashboard overview: 363.4 MiB stored on local disk in 39 objects, a chart of uploads by object size, and counters for uploads, downloads, requests and server errors.`,
    shotCaption: $localize`:@@landing.shot.caption:The built-in dashboard of a local test server, after pushing 39 demo files through it. The dashboard is optional and off by default.`,
  };

  protected readonly how = {
    title: $localize`:@@landing.how.title:Your repository stays where it is`,
    lead: $localize`:@@landing.how.lead:GitHub bills LFS storage and bandwidth separately from your plan, and a Unity or Unreal project burns through the free tier in a single push. LFSX redirects only the LFS transfer, so the cost becomes a disk you already own.`,
    fileTitle: $localize`:@@landing.how.file.title:One committed file`,
    fileBody: codeTerm(
      $localize`:@@landing.how.file.body:A ${CODE_OPEN}:START_TAG_CODE:.lfsconfig${CODE_CLOSE}:CLOSE_TAG_CODE: at the root of the repository points every clone at your server. Nothing else changes for the people who push and pull, and no client needs a plugin.`,
    ),
    fileLink: $localize`:@@landing.how.file.link:Clients that are tested`,
    accessTitle: $localize`:@@landing.how.access.title:The forge still decides access`,
    accessBody: $localize`:@@landing.how.access.body:A client presents the token it would use to clone over HTTPS, and LFSX asks GitHub, GitLab, Gitea or Forgejo what that token may do. There are no accounts to manage, and revoking someone on the forge revokes them here. Answers are cached, so a push of two hundred objects costs one call to the forge API.`,
    accessLink: $localize`:@@landing.how.access.link:How access is decided`,
    storeTitle: $localize`:@@landing.how.store.title:Each object is written once`,
    storeBody: $localize`:@@landing.how.store.body:Objects are stored by digest on your filesystem, or in an S3-compatible bucket, Azure Blob Storage or Google Cloud Storage. Every upload is checked against its SHA-256 before it is accepted.`,
    storeLink: $localize`:@@landing.how.store.link:Where the bytes live`,
  };

  protected readonly measuresCopy = {
    title: $localize`:@@landing.measures.title:What the server costs to run`,
    lead: $localize`:@@landing.measures.lead:Memory comes from the benchmark script in the repository, run on a GitHub-hosted runner with 4 cores. Compression was measured on two real Unity projects. Each row links to its method.`,
    measureColumn: $localize`:@@landing.measures.col.measure:Measure`,
    resultColumn: $localize`:@@landing.measures.col.result:Result`,
    methodColumn: $localize`:@@landing.measures.col.method:Method`,
  };

  protected readonly quickStart = {
    heading: $localize`:@@landing.quickstart.heading:Running in four steps`,
    more: $localize`:@@landing.quickstart.more:Other ways to install, and moving an existing repository off GitHub or GitLab LFS:`,
    moreLink: $localize`:@@landing.quickstart.more.link:Read the full quick start`,
  };

  protected readonly faqTitle = $localize`:@@landing.faq.title:Questions before you switch`;

  protected readonly closing = {
    title: $localize`:@@landing.cta.title:Self-hosting removes the meter`,
    source: $localize`:@@landing.cta.source:View the source on GitHub`,
  };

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
