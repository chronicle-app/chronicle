import { Record, RunLog } from './types.js';
import { Extractor } from './extractor.js';
import { Transformer } from './transformer.js';
import { Loader } from './loader.js';
import {
  Logger,
  createLogger,
  describeError,
  isReported,
  markReported,
  type RunContext,
  type Sink,
} from '@chronicle.app/logging';
import { ActionAndChildrenSchema } from '@chronicle.app/schema';
import { RunReport, type RunStats } from './report.js';

export interface RunnerConfig {
  streamExtraction?: boolean;
  quiet?: boolean;
  verbose?: boolean;
  validateSchema?: boolean;
  /**
   * Keep only these record kinds — the `--type` filter, applied to whatever the
   * extractor yields. Undefined keeps everything, which is what a `--type`-less
   * run means: process every kind the extractor emits.
   */
  recordTypes?: string[];
  /**
   * Cap on records AFTER the type filter. Set only when the extractor emits
   * kinds the run didn't ask for, in which case the extractor is handed no
   * limit of its own — otherwise it would stop counting discarded records.
   */
  limit?: number | null;
  /**
   * With a `limit`, read one record past it to learn whether the limit cut the
   * run short ({@link Runner.truncated}). The extra record is never yielded.
   * The extractor must be allowed at least `limit + 1`.
   */
  peek?: boolean;
  /**
   * The host's sink. The runner hands it to the extractor and transformers,
   * so their events render the host's way, tagged with `run`.
   */
  sink?: Sink;
  run?: RunContext;
  /**
   * Called for each record `setup()` reads in ahead of the run (buffered
   * mode only), with the count so far: how a host shows a slow read.
   */
  onRead?: (record: Record, read: number) => void;
  /** What the run reads, for its progress and summary. Default `<source> · <strategy>`. */
  title?: string;
  /** Where the records go, when that's a file, for the summary. */
  output?: string;
  /**
   * Wait this many milliseconds before each extracted record: a slow source,
   * on demand, for watching progress and output while debugging.
   */
  delay?: number;
}

/** How long a run goes without giving timers and signals a turn. */
const TURN_MS = 50;

export class Runner {
  public numRecords: null | number = null;
  /** Whether `limit` left records unread: known once extraction ends, with `peek` set. */
  public truncated?: boolean;
  private report?: RunReport;
  /** Set when `run()` went through every record, so the run gets a summary. */
  private completed = false;

  private extractor!: Extractor;
  private transformers: Transformer[] = [];
  private loaders: Loader[] = [];
  private config: RunnerConfig;
  private extractedRecords: Record[] = [];
  private validateSchema: boolean = false;
  private logger: Logger;

  private setupStarted = false;
  private ready = false;
  private tornDown = false;
  private loadersTornDown = false;
  private initializedLoaders: Loader[] = [];

  constructor(config: RunnerConfig = { streamExtraction: false }) {
    this.config = config;
    this.validateSchema = config.validateSchema ?? true;
    this.logger = createLogger({
      scope: 'runner',
      quiet: config.quiet,
      verbose: config.verbose,
      sink: config.sink,
      run: config.run,
    });
  }

  /**
   * The run's totals so far. The runner reports them itself: `progress` while
   * it reads and processes records, a keyed `error` for each failed record
   * operation, and a `summary` once a completed run is torn down.
   */
  get stats(): RunStats {
    return this.report?.stats ?? { counts: {}, processed: 0, written: 0, skipped: 0, failed: 0 };
  }

  // chainable
  addExtractor(extractor: Extractor): Runner {
    this.extractor = extractor;
    return this;
  }

  addTransformer(transformer: Transformer): Runner {
    this.transformers.push(transformer);
    return this;
  }

  addLoader(loader: Loader): Runner {
    this.loaders.push(loader);
    return this;
  }

  async setup(): Promise<void> {
    try {
      await this.prepare();
    } catch (error) {
      this.fail(error);
    }
  }

  /**
   * Report an error that ends the run as an `error` event, with its code,
   * exit code, and hint (see ExtractorError), then rethrow it marked as
   * reported, so a host doesn't print it again.
   */
  private fail(error: unknown): never {
    if (!isReported(error)) {
      const { message, code, exitCode, hint, fields, stack } = describeError(error);
      this.logger.emit({
        level: 'error',
        kind: 'error',
        message,
        // A typed error says what it is; only an unexpected one needs its stack.
        error: { code, exitCode, ...(code === 'internal' && stack && { stack }) },
        ...(hint && { hint: { action: hint } }),
        ...(fields && { fields, sensitive: Object.keys(fields) }),
      });
      markReported(error);
    }
    throw error;
  }

  private async prepare(): Promise<void> {
    if (!this.extractor) throw new Error('Runner requires an extractor');
    if (this.setupStarted) throw new Error('Runner instances can only be set up once');
    if (
      this.config.limit !== null &&
      this.config.limit !== undefined &&
      (!Number.isInteger(this.config.limit) || this.config.limit < 0)
    ) {
      throw new Error('Runner limit must be a nonnegative integer');
    }
    this.setupStarted = true;
    const { sink, run } = this.config;
    if (sink) {
      // A plugin built against an older etl may not have the hook.
      this.extractor.useOutput?.(sink, run);
      for (const transformer of this.transformers) transformer.useOutput?.(sink, run);
    }
    const cls = this.extractor.constructor as typeof Extractor;
    // Named by what it reads, not how it reads it: `github · commits`. A run of
    // several kinds is just the source, and its summary lists each kind.
    const kinds = cls.recordTypes ?? [];
    const title =
      this.config.title ?? (kinds.length === 1 ? `${cls.source} · ${kinds[0]}` : cls.source);
    this.report = new RunReport(this.logger, String(title), this.config.output);
    this.report.progress();
    await this.extractor.setup();

    for (const loader of this.loaders) {
      this.initializedLoaders.push(loader);
      await loader.setup();
    }

    if (this.config.streamExtraction) {
      this.numRecords = await this.extractor.determineCount();
      if (this.numRecords !== null) {
        this.logVerboseStep(`Determined ${this.numRecords} records to extract`);
      }
    } else {
      this.logVerboseStep('Pre-extracting all records');
      for await (const record of this.extractRecords()) {
        this.extractedRecords.push(record);
        this.report.readAhead(record);
        this.config.onRead?.(record, this.extractedRecords.length);
      }

      this.numRecords = this.extractedRecords.length;
      this.logVerboseStep(`Pre-extracted ${this.numRecords} records`);
    }
    this.ready = true;
    this.report.loading(this.expected());
  }

  /**
   * Records this run will load, when the source said how many it has: its
   * count, capped by the limits the runner and the extractor keep.
   */
  private expected(): number {
    const total = this.numRecords ?? 0;
    const limits = [this.config.limit ?? 0, this.extractor.recordLimit?.() ?? 0].filter(n => n > 0);
    return total > 0 && limits.length > 0 ? Math.min(total, ...limits) : total;
  }

  /** Narrow by record kind, then apply the runner's post-filter limit. */
  private async *extractRecords(): AsyncGenerator<Record> {
    const wanted = this.config.recordTypes;
    const limit = this.config.limit ?? null;
    let kept = 0;

    const capped = limit !== null && limit > 0;
    let turn = performance.now();
    for await (const record of this.extractor.performExtract()) {
      if (this.config.delay) await new Promise(resolve => setTimeout(resolve, this.config.delay));
      // A database is read and loaded without ever waiting, which would leave
      // the host's progress undrawn and its Ctrl-C unheard until the end.
      if (performance.now() - turn > TURN_MS) {
        await new Promise(resolve => setImmediate(resolve));
        turn = performance.now();
      }
      if (wanted && !wanted.includes(record.extraction.recordType ?? '')) continue;
      if (capped && kept >= limit) {
        // Only a peek gets here: one record past the limit, read and dropped.
        this.truncated = true;
        return;
      }
      yield record;
      kept += 1;
      if (capped && kept >= limit && !this.config.peek) return;
    }
    if (this.config.peek) this.truncated = false;
  }

  async *runExtraction(): AsyncGenerator<Record> {
    if (!this.ready || this.tornDown)
      throw new Error('Call setup() before running a live pipeline');
    if (this.config.streamExtraction) {
      yield* this.extractRecords();
    } else if (this.extractedRecords.length > 0) {
      for (const record of this.extractedRecords) {
        yield record;
      }
    }
  }

  async *run(): AsyncGenerator<RunLog> {
    try {
      for await (const extractedRecord of this.runExtraction()) {
        const log = await this.processRecord(extractedRecord);
        this.report?.record(log);
        yield log;
      }
    } catch (error) {
      this.fail(error);
    }
    this.completed = true;
  }

  /** Flush loaders before releasing transformer and extractor resources.
   * Call from a finally block, including when setup or extraction fails.
   */
  async teardown(): Promise<void> {
    if (this.tornDown) return;
    this.tornDown = true;
    const errors: unknown[] = [];
    if (this.completed) this.report?.writing();
    try {
      await this.teardownLoaders();
    } catch (error) {
      errors.push(error);
    }
    for (const transformer of this.transformers) {
      try {
        await transformer.teardown();
      } catch (error) {
        errors.push(error);
      }
    }
    if (this.setupStarted) {
      try {
        await this.extractor.teardown();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, 'Pipeline teardown failed');
    if (this.completed) this.report?.summary();
  }

  async teardownLoaders(): Promise<void> {
    if (this.loadersTornDown) return;
    this.loadersTornDown = true;
    const errors: unknown[] = [];
    for (const loader of this.initializedLoaders) {
      try {
        await loader.teardown();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, 'Loader teardown failed');
  }

  private async processRecord(record: Record): Promise<RunLog> {
    const log: RunLog = { record, results: [] };
    let transformedRecords: Record[];
    try {
      transformedRecords = await this.applyTransformations(record);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error = message;
      return log;
    }

    if (transformedRecords.length === 0) {
      // The blessed filtering idiom: a transformer returning [] drops the
      // record by design. Observable, and distinct from dropped-with-error.
      log.filtered = true;
      return log;
    }

    for (const transformedRecord of transformedRecords) {
      // Validate Chronicle schema records if validation is enabled
      if (this.validateSchema && this.isChronicleSchemaRecord(transformedRecord)) {
        const validationResult = this.validateChronicleRecord(transformedRecord);
        if (!validationResult.success) {
          (log.validationErrors ??= []).push(validationResult.error ?? 'validation failed');
          continue; // Skip to the next record
        }
      }

      for (const loader of this.loaders) {
        const loadResult = await loader.performLoad(transformedRecord);
        log.results.push(loadResult);
      }
    }

    return log;
  }

  /**
   * Log verbose runner steps (only in verbose mode)
   * @param message The verbose step message
   */
  private logVerboseStep(message: string): void {
    this.logger.verboseInfo(message);
  }

  private async applyTransformations(record: Record): Promise<Record[]> {
    let transformedRecords: Record[] = [record];

    for (const transformer of this.transformers) {
      const newTransformedRecords: Record[] = [];
      for (const transformedRecord of transformedRecords) {
        const transformation = await transformer.performTransform(transformedRecord);
        newTransformedRecords.push(...transformation);
      }

      transformedRecords = newTransformedRecords;
    }

    return transformedRecords;
  }

  private isChronicleSchemaRecord(record: Record): boolean {
    return (
      record.schema === 'chronicle' ||
      record.schema.startsWith('https://schema.chronicle.app/') ||
      record.schema.startsWith('https://ontology.chronicle.app/') ||
      record.schema.startsWith('chronicle:')
    );
  }

  private validateChronicleRecord(record: Record): { success: boolean; error?: string } {
    try {
      const parseResult = ActionAndChildrenSchema.safeParse(record.data);
      if (!parseResult.success) {
        return {
          success: false,
          error: `Schema validation error: ${parseResult.error.message}`,
        };
      }
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: `Validation error: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}
