import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SiteFrameComponent } from '../chrome/site-frame.component';

@Component({
  selector: 'flr-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SiteFrameComponent],
  template: `
    <flr-site-frame [title]="title" [description]="description" docFooter>
      <section class="not-found">
        <h1>{{ heading }}</h1>
        <p>{{ body }}</p>
        <a [href]="docsHref">{{ link }}</a>
      </section>
    </flr-site-frame>
  `,
  styles: `
    .not-found {
      max-width: 36rem;
      margin: 0 auto;
      padding: 6rem 1.5rem;
      text-align: center;
    }
  `,
})
export default class NotFoundPage {
  protected readonly docsHref = '/docs/quickstart';
  protected readonly heading = $localize`:@@notfound.title:That page is not here`;
  protected readonly body = $localize`:@@notfound.body:It may have moved with a release. The documentation index is the fastest way back.`;
  protected readonly link = $localize`:@@notfound.link:Go to the docs`;
  protected readonly title = $localize`:@@notfound.meta.title:Not found: LFSX`;
  protected readonly description = $localize`:@@notfound.meta.description:That page is not here.`;
}
