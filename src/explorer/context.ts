import type { CityAnalysis } from '../analysis/cityAnalysis.ts';
import type { ProvidedReport } from '../analysis/architecture/provider.ts';
import type { TreeFile } from '../github/types.ts';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { ActivityData } from '../model/activity.ts';
import type { CityModel } from '../model/cityModel.ts';

/** The city the explorer describes: everything already loaded for it. */
export interface ExplorerCity {
  readonly repo: string;
  /** When the data was captured (a snapshot's date, or when the city was loaded). */
  readonly date: number;
  readonly snapshot: boolean;
  readonly model: CityModel;
  readonly layout: CityLayout;
  readonly files: readonly TreeFile[];
  readonly analysis: CityAnalysis | null;
  readonly activity: ActivityData | null;
}

/** What the explorer may ask of the 3D city around it. */
export interface ExplorerHost {
  /** Fly to a file's building and select it. */
  selectFile(path: string): void;
  /** Fly over a folder's district. */
  focusFolder(path: string): void;
  /** Single out files (and draw import links between them) in the city. */
  showInCity(paths: readonly string[], links: readonly (readonly [string, string])[]): void;
  /** Remove any spotlight and route. */
  clearCity(): void;
  /** Colour the city by a lens (RGB per building), or by language again (null). */
  setLens(colors: Float32Array | null): void;
  close(): void;
}

export interface ExplorerContext {
  readonly city: ExplorerCity;
  readonly report: ProvidedReport;
  readonly host: ExplorerHost;
}
