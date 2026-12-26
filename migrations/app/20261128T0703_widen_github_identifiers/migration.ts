#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/002e97d9cf585b0ab6803f6c43af77d8a139d9bd8df8f46f453d6e1a96fd6edf/contract';
import endContract from '../../snapshots/002e97d9cf585b0ab6803f6c43af77d8a139d9bd8df8f46f453d6e1a96fd6edf/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/6e319e905a7ebe73b03488d07643189032db2ce64d5a46da171ff10333ba9b3c/contract';
import startContract from '../../snapshots/6e319e905a7ebe73b03488d07643189032db2ce64d5a46da171ff10333ba9b3c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.alterColumnType({
        schema: 'public',
        table: 'GitHubAccount',
        column: 'githubUserId',
        type: 'int8',
        operationClass: 'widening',
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'GitHubInstallation',
        column: 'installationId',
        type: 'int8',
        operationClass: 'widening',
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'Issue',
        column: 'githubIssueId',
        type: 'int8',
        operationClass: 'widening',
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'PullRequest',
        column: 'githubPrId',
        type: 'int8',
        operationClass: 'widening',
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'PullRequestReview',
        column: 'githubReviewId',
        type: 'int8',
        operationClass: 'widening',
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'Repository',
        column: 'githubRepoId',
        type: 'int8',
        operationClass: 'widening',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
