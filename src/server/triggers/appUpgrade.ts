export function handleAppUpgrade(input: unknown): void {
  console.log(
    '[Lighthouse] AppUpgrade',
    JSON.stringify({
      type: readString(input, 'type'),
    }),
  );
}

function readString(input: unknown, key: string): string | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const value = input[key];
  return typeof value === 'string' ? value : undefined;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null;
}
