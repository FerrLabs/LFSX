import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  BannerComponent,
  ButtonComponent,
  CardComponent,
  ErrorStateComponent,
  FieldComponent,
  ModalComponent,
  SelectComponent,
  SkeletonComponent,
  SwitchComponent,
  TextareaComponent,
  ToastService,
} from '@ferrlabs/ui-ng';

import { Subject, catchError, map, of, switchMap } from 'rxjs';

import { Access, AccessChange, Api } from '../../../api';
import { Feed } from '../../../feed';
import { lines, unreadableIn } from './access-lines';

const SAVE_FAILED = 'The server did not save the change. Try again.';
const LOAD_FAILED = 'The server could not be reached or answered with an error.';

type Fetched = { readonly access: Access } | { readonly error: unknown };

function refusal(refused: readonly string[]): string | null {
  return refused.length > 0 ? `These lines are not valid: ${refused.join(', ')}. Use org/repo, org/prefix-* or org/*.` : null;
}

@Component({
  selector: 'lfsx-access-form',
  imports: [
    FormsModule,
    BannerComponent,
    ButtonComponent,
    CardComponent,
    ErrorStateComponent,
    FieldComponent,
    ModalComponent,
    SelectComponent,
    SkeletonComponent,
    SwitchComponent,
    TextareaComponent,
  ],
  templateUrl: './access-form.html',
  styleUrl: './access-form.css',
})
export class AccessForm implements OnInit {
  private readonly api = inject(Api);
  private readonly feed = inject(Feed);
  private readonly toasts = inject(ToastService);

  readonly forges = input<readonly string[]>([]);

  private readonly selected = new Subject<string | null>();

  protected readonly forge = signal<string | null>(null);
  protected readonly current = signal<Access | null>(null);
  protected readonly limited = signal(false);
  protected readonly allowed = signal('');
  protected readonly restricted = signal('');
  protected readonly anonymous = signal(false);

  protected readonly saving = signal(false);
  protected readonly confirming = signal(false);
  protected readonly loadProblem = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  private readonly unreadable = signal<readonly string[]>([]);

  protected readonly allowedError = computed(() =>
    refusal(unreadableIn(this.allowed(), this.unreadable())),
  );
  protected readonly restrictedError = computed(() =>
    refusal(unreadableIn(this.restricted(), this.unreadable())),
  );

  protected readonly change = computed<AccessChange>(() => ({
    anonymous_read: this.anonymous(),
    restricted: lines(this.restricted()),
    allowed: this.limited() ? lines(this.allowed()) : null,
  }));

  protected readonly dirty = computed(() => {
    const current = this.current();
    if (!current) {
      return false;
    }
    const change = this.change();
    return (
      change.anonymous_read !== current.anonymous_read ||
      change.restricted.join('\n') !== current.restricted.join('\n') ||
      (change.allowed === null) !== (current.allowed === null) ||
      (change.allowed ?? []).join('\n') !== (current.allowed ?? []).join('\n')
    );
  });

  constructor() {
    this.selected
      .pipe(
        switchMap((forge) =>
          this.api.access(forge).pipe(
            map((access): Fetched => ({ access })),
            catchError((error: unknown) => of<Fetched>({ error })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((fetched) => {
        if ('access' in fetched) {
          this.load(fetched.access);
        } else {
          this.loadProblem.set(this.explain(fetched.error, LOAD_FAILED));
        }
      });
  }

  ngOnInit(): void {
    this.selected.next(this.forge());
  }

  protected choose(forge: string): void {
    this.forge.set(forge === '' ? null : forge);
    this.fetch();
  }

  protected fetch(): void {
    this.current.set(null);
    this.loadProblem.set(null);
    this.clearProblems();
    this.selected.next(this.forge());
  }

  protected save(): void {
    this.saving.set(true);
    this.clearProblems();
    const forge = this.forge();
    this.api.saveAccess(this.change(), forge).subscribe({
      next: (access) => {
        if (this.forge() !== forge) {
          return;
        }
        this.load(access);
        this.toasts.show({
          variant: 'success',
          title: 'Saved',
          message: 'The server now uses these settings.',
        });
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  protected discard(): void {
    const current = this.current();
    if (current) {
      this.clearProblems();
      this.load(current);
    }
  }

  protected reset(): void {
    this.confirming.set(false);
    this.saving.set(true);
    this.clearProblems();
    const forge = this.forge();
    this.api.resetAccess(forge).subscribe({
      next: (access) => {
        if (this.forge() !== forge) {
          return;
        }
        this.load(access);
        this.toasts.show({
          variant: 'success',
          title: 'Reset',
          message: 'The server is back on its environment variables.',
        });
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  private load(access: Access): void {
    this.current.set(access);
    this.limited.set(access.allowed !== null);
    this.allowed.set((access.allowed ?? []).join('\n'));
    this.restricted.set(access.restricted.join('\n'));
    this.anonymous.set(access.anonymous_read);
    this.saving.set(false);
  }

  private clearProblems(): void {
    this.problem.set(null);
    this.unreadable.set([]);
  }

  private fail(error: unknown): void {
    this.saving.set(false);
    if (error instanceof HttpErrorResponse && error.status === 422) {
      this.unreadable.set((error.error?.unreadable ?? []) as string[]);
      if (!this.allowedError() && !this.restrictedError()) {
        this.problem.set(SAVE_FAILED);
      }
      return;
    }
    this.problem.set(this.explain(error, SAVE_FAILED));
  }

  private explain(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
      this.feed.start();
      return 'Your session no longer has admin rights. Sign in again.';
    }
    return fallback;
  }
}
