#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/19b05b846f2e9fd7704f2e587fd425952fd0e38ce1ffc7e96c48f13faafd9548/contract';
import endContract from '../../snapshots/19b05b846f2e9fd7704f2e587fd425952fd0e38ce1ffc7e96c48f13faafd9548/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/99891c83fd37acdff8822e0ccd4b4b8a2db9d0772977ef8b9e4891086793adeb/contract';
import startContract from '../../snapshots/99891c83fd37acdff8822e0ccd4b4b8a2db9d0772977ef8b9e4891086793adeb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Repository',
        column: col('parentFullName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Repository',
        column: col('parentUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Repository',
        column: col('sourceFullName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Repository',
        column: col('sourceUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
