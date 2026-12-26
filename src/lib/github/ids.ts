/** Convert Octokit IDs only when the source value still has exact integer precision. */
export function githubIdToBigInt(id: number | string): bigint {
  if (typeof id === "number" && !Number.isSafeInteger(id)) {
    throw new RangeError("GitHub returned an identifier outside JavaScript's safe integer range");
  }
  if (typeof id === "string" && !/^\d+$/.test(id)) {
    throw new TypeError("GitHub identifier must be a decimal integer");
  }
  return BigInt(id);
}
