import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CodeComponent } from '@ferrlabs/ui-ng/markdown';
import { CODE_CLOSE, CODE_OPEN, codeTerm } from '../i18n/code-term';

@Component({
  selector: 'flr-quick-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CodeComponent],
  templateUrl: './quick-start.component.html',
  styleUrl: './quick-start.component.css',
})
export class QuickStartComponent {
  protected readonly run = [
    'docker run -d --name lfsx \\',
    '  -p 8080:8080 \\',
    '  -v lfsx-data:/var/lib/lfsx \\',
    '  -e LFSX_PUBLIC_URL=https://lfs.example.com \\',
    '  ghcr.io/ferrlabs/lfsx:latest',
  ].join('\n');

  protected readonly lfsconfig = ['[lfs]', '\turl = https://lfs.example.com/my-org/my-project'].join(
    '\n',
  );

  protected readonly push = [
    'git lfs install',
    'git lfs track "*.psd"',
    'git add .lfsconfig .gitattributes assets/hero.psd',
    'git commit -m "add hero artwork"',
    'git push',
  ].join('\n');

  protected readonly doctor = [
    'npm install -g @ferrlabs/lfsx',
    'lfsx --url https://lfs.example.com doctor --repo my-org/my-project',
  ].join('\n');

  protected readonly doctorOutput = [
    'ok   the server is up',
    'ok   the storage root is writable',
    'ok   negotiation succeeds for my-org/my-project',
    'ok   transfers are advertised at http://localhost:8480',
  ].join('\n');

  protected readonly steps = {
    runTitle: $localize`:@@landing.quickstart.run.title:Run the server`,
    runBody: codeTerm(
      $localize`:@@landing.quickstart.run.body:The volume holds every object. ${CODE_OPEN}:START_TAG_CODE:LFSX_PUBLIC_URL${CODE_CLOSE}:CLOSE_TAG_CODE: is the address clients reconnect to for each transfer, so it has to be the one they can reach.`,
    ),
    pointTitle: $localize`:@@landing.quickstart.point.title:Point a repository at it`,
    pointBody: codeTerm(
      $localize`:@@landing.quickstart.point.body:Commit this as ${CODE_OPEN}:START_TAG_CODE:.lfsconfig${CODE_CLOSE}:CLOSE_TAG_CODE: at the root of the repository. The last two path segments are the organisation and the project, and together they scope the storage.`,
    ),
    useTitle: $localize`:@@landing.quickstart.use.title:Use Git LFS as usual`,
    useNote: codeTerm(
      $localize`:@@landing.quickstart.use.note:Run ${CODE_OPEN}:START_TAG_CODE:git lfs install${CODE_CLOSE}:CLOSE_TAG_CODE: before cloning. Without it, files arrive as 130-byte pointer stubs, and the tools that read them, Unity, Unreal and image editors, fail in confusing ways.`,
    ),
    verifyTitle: $localize`:@@landing.quickstart.verify.title:Check that it works`,
    verifyBody: $localize`:@@landing.quickstart.verify.body:The doctor checks that the server is up, that its storage is writable, that your token is accepted, and that the URL it advertises for transfers is the one you reached it on.`,
    verifyCaption: $localize`:@@landing.quickstart.verify.caption:Real output, captured against a local test server, which is why the last line names localhost.`,
  };

  protected readonly labels = {
    copy: $localize`:@@landing.code.copy:Copy`,
    copied: $localize`:@@landing.code.copied:Copied`,
    copyCode: $localize`:@@landing.code.copy-code:Copy code`,
    copyOutput: $localize`:@@landing.code.copy-output:Copy output`,
    copyFailed: $localize`:@@landing.code.copy-failed:Copy failed`,
    copiedToClipboard: $localize`:@@landing.code.copied-to-clipboard:Copied to clipboard`,
    output: $localize`:@@landing.code.output:Output`,
    outputRegion: $localize`:@@landing.code.output-region:Command output`,
    codeRegion: (language: string) => $localize`:@@landing.code.region:${language}:language: code`,
  };
}
