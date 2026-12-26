#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/19b05b846f2e9fd7704f2e587fd425952fd0e38ce1ffc7e96c48f13faafd9548/contract';
import startContract from '../../snapshots/19b05b846f2e9fd7704f2e587fd425952fd0e38ce1ffc7e96c48f13faafd9548/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/bd23f53635c40136f852e6de5262bbb902fc3b404d3b535da6da651c79b805f5/contract';
import endContract from '../../snapshots/bd23f53635c40136f852e6de5262bbb902fc3b404d3b535da6da651c79b805f5/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Automation',
        column: col('progressJson', 'text', {
          notNull: true,
          default: lit('{}'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'GitHubAccount',
        column: col('syncStateJson', 'text', {
          notNull: true,
          default: lit('{}'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
