import {
  afterNextRender,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  output,
  resource,
  viewChild,
} from '@angular/core';

import {
  findUnreadableShare,
  getContrast,
  minimumCursorContrast,
  minimumTextContrast,
} from '../../../shared/note-colors';
import {
  type AppearanceSetting,
  defaultSettings,
  type NoteColors,
  type NumberLimits,
  settingLimits,
  type Settings,
} from '../../../shared/settings';
import { createFontFamilyValue, NoteAppearance } from '../appearance/note-appearance';
import { PictureLoader } from '../appearance/picture-loader';
import { Icon } from '../icon/icon';
import { FolderPath } from '../library/folder-path';
import { LibraryChange } from '../library/library-change';
import { LibraryState } from '../library/library-state';
import { CurrentNote } from '../note-editor/current-note';
import { ColorField } from './color-field';
import { InstalledFonts } from './installed-fonts';
import { NumberField } from './number-field';
import { PictureChooser } from './picture-chooser';
import { PictureField } from './picture-field';
import { SettingRow } from './setting-row';
import { SettingsState } from './settings-state';

const appearances: { value: AppearanceSetting; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const colorRows: { name: keyof NoteColors; label: string }[] = [
  { name: 'text', label: 'Text' },
  { name: 'background', label: 'Background' },
  { name: 'cursor', label: 'Cursor' },
];

/** A few dark or light spots do not matter. */
const smallestReportedShare = 0.05;

const { autosaveDelayMilliseconds: delayLimits } = settingLimits;

/** Every change applies at once. The note next to the panel shows how it looks. */
@Component({
  selector: 'app-settings-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ColorField, FolderPath, Icon, NumberField, PictureField, SettingRow],
  templateUrl: './settings-panel.html',
  styleUrl: './settings-panel.css',
  host: {
    role: 'region',
    'aria-labelledby': 'settings-title',
    '(keydown.escape)': 'closeWithKey($event)',
  },
})
export class SettingsPanel {
  readonly closed = output();

  private readonly applicationRef = inject(ApplicationRef);
  private readonly settingsState = inject(SettingsState);
  private readonly noteAppearance = inject(NoteAppearance);
  private readonly installedFonts = inject(InstalledFonts);
  private readonly libraryChange = inject(LibraryChange);
  private readonly closeButton = viewChild.required<ElementRef<HTMLElement>>('closeButton');
  private readonly fontList = viewChild.required<ElementRef<HTMLElement>>('fontList');
  private readonly libraryButton = viewChild.required<ElementRef<HTMLElement>>('libraryButton');

  protected readonly appearances = appearances;
  protected readonly colorRows = colorRows;
  protected readonly defaults = defaultSettings;
  protected readonly limits = settingLimits;
  protected readonly delayLimitsInSeconds: NumberLimits = {
    minimum: delayLimits.minimum / 1000,
    maximum: delayLimits.maximum / 1000,
  };

  protected readonly settings = this.settingsState.settings;
  protected readonly isNoteShown = computed(() => this.currentNote() !== null);
  private readonly currentNote = inject(CurrentNote).note;

  protected readonly appearance = this.noteAppearance.appearance;
  protected readonly colors = this.noteAppearance.colors;
  protected readonly chosenColors = computed(
    () => this.settings()[this.noteAppearance.settingNames().colors],
  );

  private readonly pictureChooser = inject(PictureChooser);
  protected readonly isPictureBroken = this.noteAppearance.isPictureBroken;
  protected readonly isPictureChoosing = this.pictureChooser.isChoosing;
  protected readonly picture = computed(
    () => this.settings()[this.noteAppearance.settingNames().picture],
  );
  protected readonly pictureStrength = this.noteAppearance.pictureStrength;
  protected readonly isPictureShown = computed(() => this.noteAppearance.shownPicture() !== null);

  private readonly pictureLoader = inject(PictureLoader);
  private readonly pictureSample = resource({
    params: () => this.noteAppearance.shownPicture()?.fileName,
    loader: ({ params: fileName }) => this.pictureLoader.readSample(fileName),
  });

  /** For which part of the picture the text has too little contrast. */
  private readonly unreadableShare = computed(() => {
    const sample = this.pictureSample.value();

    return sample
      ? findUnreadableShare(this.colors(), sample.partColors, this.pictureStrength())
      : 0;
  });

  /** What the user has chosen badly. */
  protected readonly contrastProblems = computed(() => {
    const { text, cursor, surface } = this.colors();
    const textContrast = getContrast(text, surface);
    const problems: string[] = [];

    if (this.isPictureShown()) {
      const unreadableShare = this.unreadableShare();

      if (unreadableShare >= smallestReportedShare) {
        problems.push(
          `The text is hard to read on ${formatShare(unreadableShare)} of the picture. Make the picture weaker, or choose another color of the text.`,
        );
      }
    } else if (textContrast < minimumTextContrast) {
      problems.push(
        `The text is hard to read on this background. Its contrast is ${formatContrast(textContrast)}, and comfortable reading needs ${minimumTextContrast} or more.`,
      );
    }

    if (getContrast(cursor, surface) < minimumCursorContrast) {
      problems.push('The cursor is hard to notice on this background.');
    }

    return problems;
  });

  /** The chosen font is in the list even if it is not installed on this computer. */
  protected readonly fonts = computed(() => {
    const names = this.installedFonts.names();
    const { fontFamily } = this.settings();

    return fontFamily === null || names.includes(fontFamily) ? names : [fontFamily, ...names];
  });

  private readonly libraryState = inject(LibraryState);
  protected readonly libraryPath = computed(() => this.libraryState.folderPath() ?? '');
  protected readonly isLibraryOpening = this.libraryChange.isOpening;

  constructor() {
    // Any other control could be changed by the next key press by accident.
    afterNextRender(() => this.closeButton().nativeElement.focus());
    void this.installedFonts.load();
  }

  protected change(changes: Partial<Settings>): void {
    void this.settingsState.change(changes);
  }

  protected changeColor(name: keyof NoteColors, color: string | null): void {
    this.change({
      [this.noteAppearance.settingNames().colors]: { ...this.chosenColors(), [name]: color },
    });
  }

  protected choosePicture(): void {
    void this.pictureChooser.choose();
  }

  protected removePicture(): void {
    const { picture, pictureStrength } = this.noteAppearance.settingNames();
    // The next picture starts from the beginning.
    this.change({ [picture]: null, [pictureStrength]: defaultSettings[pictureStrength] });
  }

  protected changePictureStrength(strength: number): void {
    this.change({ [this.noteAppearance.settingNames().pictureStrength]: strength });
  }

  /** The color that is used when the user has not chosen one. */
  protected getDefaultColor(name: keyof NoteColors): string {
    return this.noteAppearance.resolveColors({ ...this.chosenColors(), [name]: null })[name];
  }

  protected changeFont(fontFamily: string): void {
    this.change({ fontFamily: fontFamily === '' ? null : fontFamily });
  }

  protected getFontPreview(fontFamily: string): string {
    return createFontFamilyValue(fontFamily);
  }

  protected changeAutosaveDelay(seconds: number): void {
    this.change({ autosaveDelayMilliseconds: Math.round(seconds * 1000) });
  }

  protected async chooseLibrary(): Promise<void> {
    await this.libraryChange.chooseFolder();
    // The panel could not have the focus in the meantime. It is unlocked by drawing.
    this.applicationRef.tick();
    this.libraryButton().nativeElement.focus();
  }

  protected closeWithKey(event: Event): void {
    // An open list of fonts closes first.
    if (!this.fontList().nativeElement.matches(':open')) {
      event.preventDefault();
      this.closed.emit();
    }
  }
}

function formatShare(share: number): string {
  return share > 0.95 ? 'most' : `about ${Math.round(share * 20) * 5} %`;
}

function formatContrast(contrast: number): string {
  return contrast.toFixed(1);
}
