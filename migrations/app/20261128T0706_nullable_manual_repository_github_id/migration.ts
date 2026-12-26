#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/002e97d9cf585b0ab6803f6c43af77d8a139d9bd8df8f46f453d6e1a96fd6edf/contract';
import startContract from '../../snapshots/002e97d9cf585b0ab6803f6c43af77d8a139d9bd8df8f46f453d6e1a96fd6edf/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/99891c83fd37acdff8822e0ccd4b4b8a2db9d0772977ef8b9e4891086793adeb/contract';
import endContract from '../../snapshots/99891c83fd37acdff8822e0ccd4b4b8a2db9d0772977ef8b9e4891086793adeb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropNotNull({ schema: 'public', table: 'Repository', column: 'githubRepoId' })];
  }
}

MigrationCLI.run(import.meta.url, M);
