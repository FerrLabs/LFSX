import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { injectContent, MarkdownComponent } from '@analogjs/content';
import { DocsPageComponent } from '../../docs/docs-page.component';
import { localizeDocLinks } from '../../i18n/localize-path';
import NotFoundPage from '../[...not-found].page';

interface DocAttributes {
  readonly title: string;
  readonly description: string;
}

@Component({
  selector: 'flr-docs-route',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DocsPageComponent, MarkdownComponent, NotFoundPage],
  template: `
    @if (post(); as post) {
      @if (post.slug) {
        <flr-docs-page
          [slug]="post.slug"
          [title]="post.attributes.title"
          [description]="post.attributes.description"
        >
          <analog-markdown [content]="body()" />
        </flr-docs-page>
      } @else {
        <flr-not-found />
      }
    }
  `,
})
export default class DocsRoutePage {
  private readonly locale = inject(LOCALE_ID);

  protected readonly post = toSignal(
    injectContent<DocAttributes>({ param: 'slug', subdirectory: 'docs-en' }),
  );

  protected readonly body = computed(() => {
    const content = this.post()?.content;
    return typeof content === 'string' ? localizeDocLinks(content, this.locale) : '';
  });
}
