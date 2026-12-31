import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CodeComponent } from '@ferrlabs/ui-ng/markdown';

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
